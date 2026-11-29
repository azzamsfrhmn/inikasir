-- =====================================================================
-- IniKasir migrasi 016: produk terhubung dengan bahan (resep)
-- Jalankan SEKALI di Supabase SQL Editor, setelah 003 dan 012. Aman dijalankan ulang.
--
-- - Pemilik mengatur bahan yang dipakai tiap produk, per 1 produk terjual
--   (contoh: 1 Otak-otak ikan = 0,05 kg ikan tenggiri + 0,02 kg tepung sagu).
-- - Setiap penjualan otomatis mengurangi stok bahan sesuai resep, tercatat di
--   riwayat bahan sebagai "Terjual <no. transaksi>".
-- - Transaksi dibatalkan: bahan yang terpakai dikembalikan persis seperti saat dijual.
-- - Stok bahan boleh minus (penjualan tidak pernah ditolak karena bahan).
-- =====================================================================

create table if not exists public.product_materials (
  product_id  uuid not null references public.products(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  store_id    uuid not null references public.stores(id) on delete cascade,
  qty         numeric(12,3) not null check (qty > 0 and qty <= 100000),
  primary key (product_id, material_id)
);
create index if not exists product_materials_store_idx on public.product_materials(store_id);

alter table public.product_materials enable row level security;
revoke all on public.product_materials from anon, authenticated;
grant select, insert, update, delete on public.product_materials to authenticated;
drop policy if exists pm_select on public.product_materials;
drop policy if exists pm_insert on public.product_materials;
drop policy if exists pm_update on public.product_materials;
drop policy if exists pm_delete on public.product_materials;
create policy pm_select on public.product_materials for select to authenticated using (public.is_member(store_id));
-- produk & bahan harus milik toko yang sama
create policy pm_insert on public.product_materials for insert to authenticated with check (
  public.is_owner(store_id)
  and exists (select 1 from public.products p where p.id = product_id and p.store_id = product_materials.store_id)
  and exists (select 1 from public.materials m where m.id = material_id and m.store_id = product_materials.store_id));
create policy pm_update on public.product_materials for update to authenticated using (public.is_owner(store_id)) with check (
  public.is_owner(store_id)
  and exists (select 1 from public.products p where p.id = product_id and p.store_id = product_materials.store_id)
  and exists (select 1 from public.materials m where m.id = material_id and m.store_id = product_materials.store_id));
create policy pm_delete on public.product_materials for delete to authenticated using (public.is_owner(store_id));

-- riwayat bahan tahu transaksi mana yang memakainya (untuk dikembalikan saat dibatalkan)
alter table public.material_moves add column if not exists tx_id uuid;
create index if not exists material_moves_tx_idx on public.material_moves(tx_id) where tx_id is not null;

create or replace function public._tx_use_materials() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; m materials; v_name text;
begin
  if tg_op = 'INSERT' and not new.voided then
    select device_name into v_name from store_members where store_id = new.store_id and user_id = new.created_by;
    for r in
      select pm.material_id, sum(pm.qty * greatest(coalesce((it ->> 'qty')::numeric, 0), 0)) as used
      from jsonb_array_elements(new.items) it
      join product_materials pm on pm.product_id = public._uuid_or_null(it ->> 'product_id') and pm.store_id = new.store_id
      group by pm.material_id
    loop
      continue when r.used <= 0;
      update materials set stock = stock - round(r.used, 2) where id = r.material_id and store_id = new.store_id returning * into m;
      if found then
        insert into material_moves (store_id, material_id, name, unit, qty, kind, stock_after, note, by_name, created_by, tx_id)
          values (new.store_id, m.id, m.name, m.unit, -round(r.used, 2), 'keluar', m.stock,
                  'Terjual ' || coalesce(new.no, ''), coalesce(v_name, ''), new.created_by, new.id);
      end if;
    end loop;
  elsif tg_op = 'UPDATE' and new.voided and not old.voided then
    for r in select material_id, sum(qty) as q from material_moves
             where tx_id = new.id and kind = 'keluar' and material_id is not null group by material_id
    loop
      update materials set stock = stock - r.q where id = r.material_id returning * into m;
      if found then
        insert into material_moves (store_id, material_id, name, unit, qty, kind, stock_after, note, by_name, tx_id)
          values (new.store_id, m.id, m.name, m.unit, -r.q, 'masuk', m.stock, 'Batal ' || coalesce(new.no, ''), 'Pemilik', new.id);
      end if;
    end loop;
  end if;
  return null;
end $$;
revoke execute on function public._tx_use_materials() from public, anon, authenticated;

drop trigger if exists tx_use_materials on public.transactions;
drop trigger if exists tx_return_materials on public.transactions;
create trigger tx_use_materials after insert on public.transactions for each row execute function public._tx_use_materials();
create trigger tx_return_materials after update of voided on public.transactions for each row execute function public._tx_use_materials();

notify pgrst, 'reload schema';

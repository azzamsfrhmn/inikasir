-- =====================================================================
-- IniKasir migrasi 017: belanja bahan sekaligus tambah stok, harga bahan tercatat
-- Jalankan SEKALI di Supabase SQL Editor, setelah 012. Aman dijalankan ulang.
--
-- - Riwayat bahan menyimpan harga belinya (cost, rupiah untuk jumlah itu), dari
--   form belanja di HP kasir. Pemilik melihat harga terakhir per kg/pcs.
-- - material_add mendapat parameter p_cost (opsional). Aplikasi lama tetap jalan.
-- =====================================================================

alter table public.material_moves add column if not exists cost integer check (cost is null or cost between 0 and 1000000000);

drop function if exists public.material_add(uuid, uuid, numeric, text, timestamptz);
drop function if exists public.material_add(uuid, uuid, numeric, text, timestamptz, integer);
create function public.material_add(p_id uuid, p_material uuid, p_qty numeric, p_note text, p_time timestamptz, p_cost integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m materials; v_time timestamptz;
begin
  if exists (select 1 from material_moves where id = p_id) then
    select * into m from materials where id = p_material;
    return jsonb_build_object('stock', m.stock, 'duplicate', true);
  end if;
  select * into m from materials where id = p_material for update;
  if not found or not public.is_member(m.store_id) then raise exception 'Bahan tidak ditemukan'; end if;
  if p_qty is null or p_qty <= 0 or p_qty > 1000000 then raise exception 'Jumlah tidak valid'; end if;
  if p_cost is not null and (p_cost < 0 or p_cost > 1000000000) then raise exception 'Harga tidak valid'; end if;
  v_time := least(greatest(coalesce(p_time, now()), now() - interval '7 days'), now());
  update materials set stock = stock + round(p_qty, 2) where id = m.id returning * into m;
  insert into material_moves (id, store_id, material_id, name, unit, qty, kind, stock_after, note, by_name, created_at, cost)
    values (p_id, m.store_id, m.id, m.name, m.unit, round(p_qty, 2), 'masuk', m.stock, left(trim(coalesce(p_note, '')), 120),
            public._member_name(m.store_id), v_time, nullif(p_cost, 0));
  return jsonb_build_object('stock', m.stock, 'duplicate', false);
end $$;
revoke execute on function public.material_add(uuid, uuid, numeric, text, timestamptz, integer) from public, anon;
grant execute on function public.material_add(uuid, uuid, numeric, text, timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';

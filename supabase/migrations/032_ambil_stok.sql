-- =====================================================================
-- IniKasir migrasi 032: penjaga "Ambil stok" bahan dari HP kasir
-- Jalankan SEKALI di Supabase SQL Editor, setelah 012. Aman dijalankan ulang.
--
-- Contoh: pemilik menyimpan otak-otak beku / bumbu di gudang; penjaga mengambil
-- sebagian untuk gerobak. Stok bahan di admin langsung berkurang, tercatat sebagai
-- pergerakan "keluar" atas nama penjaga. Tidak ada uang yang keluar (tidak ada harga).
-- p_id dari HP kasir supaya kirim ulang (offline) tidak dobel.
-- =====================================================================

create or replace function public.material_take(p_id uuid, p_material uuid, p_qty numeric, p_time timestamptz default null)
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
  v_time := least(greatest(coalesce(p_time, now()), now() - interval '7 days'), now());
  -- stok boleh jadi minus (catatan offline tetap masuk); pemilik melihatnya merah di admin
  update materials set stock = stock - round(p_qty, 2) where id = m.id returning * into m;
  insert into material_moves (id, store_id, material_id, name, unit, qty, kind, stock_after, note, by_name, created_at)
    values (p_id, m.store_id, m.id, m.name, m.unit, -round(p_qty, 2), 'keluar', m.stock, 'Diambil penjaga',
            public._member_name(m.store_id), v_time);
  return jsonb_build_object('stock', m.stock, 'duplicate', false);
end $$;
revoke execute on function public.material_take(uuid, uuid, numeric, timestamptz) from public, anon;
grant execute on function public.material_take(uuid, uuid, numeric, timestamptz) to authenticated;

notify pgrst, 'reload schema';

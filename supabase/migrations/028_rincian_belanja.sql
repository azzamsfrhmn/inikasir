-- =====================================================================
-- IniKasir migrasi 028: rincian belanja per barang (bawang, cabai, tepung, ...)
-- Jalankan SEKALI di Supabase SQL Editor, setelah 012. Aman dijalankan ulang.
--
-- cashflow.items: [{"name": "Bawang merah", "qty": 0.5, "unit": "kg", "price": 15000}, ...]
--   Barang tidak harus ada di daftar Bahan, jadi bumbu sambal dll. tetap tercatat harganya.
--   Pemilik melihat total modal per barang di admin (Laporan > Modal belanja).
-- record_expense mendapat parameter p_items (opsional); jumlah harga rincian = nominal belanja.
-- =====================================================================

alter table public.cashflow add column if not exists items jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cashflow_items_check') then
    alter table public.cashflow add constraint cashflow_items_check
      check (items is null or (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30 and octet_length(items::text) <= 6000));
  end if;
end $$;

drop function if exists public.record_expense(uuid, uuid, integer, text, text, text, timestamptz);
create or replace function public.record_expense(p_id uuid, p_store uuid, p_amount integer, p_cat text, p_via text, p_note text, p_time timestamptz, p_items jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_time timestamptz; v_row cashflow; v_items jsonb := null; it jsonb; v_sum bigint := 0;
        v_name text; v_price integer; v_qty numeric; v_unit text;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'HP ini tidak terdaftar di toko'; end if;
  select * into v_row from cashflow where id = p_id;
  if found then
    if v_row.store_id <> p_store then raise exception 'Catatan tidak valid'; end if;
    return jsonb_build_object('id', v_row.id, 'duplicate', true);
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'Nominal tidak valid'; end if;
  if p_via not in ('tunai', 'bank') then raise exception 'Cara bayar tidak dikenal'; end if;

  if p_items is not null and jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) > 0 then
    if jsonb_array_length(p_items) > 30 then raise exception 'Rincian belanja terlalu banyak'; end if;
    v_items := '[]'::jsonb;
    for it in select * from jsonb_array_elements(p_items) loop
      v_name := left(trim(coalesce(it ->> 'name', '')), 40);
      if v_name = '' then raise exception 'Nama barang di rincian belanja kosong'; end if;
      begin
        v_price := (it ->> 'price')::integer;
        v_qty := nullif(it ->> 'qty', '')::numeric;
      exception when others then raise exception 'Rincian belanja tidak valid';
      end;
      if v_price is null or v_price < 0 or v_price > 100000000 then raise exception 'Harga % tidak valid', v_name; end if;
      if v_qty is not null and (v_qty <= 0 or v_qty > 1000000) then raise exception 'Jumlah % tidak valid', v_name; end if;
      v_unit := left(trim(coalesce(it ->> 'unit', '')), 15);
      v_sum := v_sum + v_price;
      v_items := v_items || jsonb_strip_nulls(jsonb_build_object('name', v_name, 'price', v_price,
        'qty', round(v_qty, 2), 'unit', nullif(v_unit, '')));
    end loop;
    if v_sum <> p_amount then raise exception 'Jumlah harga rincian (%) tidak sama dengan nominal belanja (%)', v_sum, p_amount; end if;
  end if;

  v_time := least(greatest(coalesce(p_time, now()), now() - interval '7 days'), now());
  insert into cashflow (id, store_id, date, type, amount, cat, via, note, created_at, by_name, items)
  values (p_id, p_store, (v_time at time zone 'Asia/Jakarta')::date, 'keluar', p_amount,
          coalesce(nullif(left(trim(coalesce(p_cat, '')), 40), ''), 'Lainnya'), p_via,
          left(trim(coalesce(p_note, '')), 120), v_time, public._member_name(p_store), v_items);
  return jsonb_build_object('id', p_id, 'duplicate', false);
end $$;
revoke execute on function public.record_expense(uuid, uuid, integer, text, text, text, timestamptz, jsonb) from public, anon;
grant execute on function public.record_expense(uuid, uuid, integer, text, text, text, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';

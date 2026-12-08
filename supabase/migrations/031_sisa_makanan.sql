-- =====================================================================
-- IniKasir migrasi 031: saat tutup toko, penjaga mencatat sisa makanan yang belum laku
-- Jalankan SEKALI di Supabase SQL Editor, setelah 025. Aman dijalankan ulang.
--
-- daily_openings.leftover: [] = tidak ada sisa, null = tidak ditanya (versi lama),
--   [{"product_id": "...", "name": "Otak-otak S", "qty": 5, "price": 10000}, ...]
-- close_today mendapat parameter p_leftover (opsional).
-- =====================================================================

alter table public.daily_openings add column if not exists leftover jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'daily_openings_leftover_check') then
    alter table public.daily_openings add constraint daily_openings_leftover_check
      check (leftover is null or (jsonb_typeof(leftover) = 'array' and jsonb_array_length(leftover) <= 100 and octet_length(leftover::text) <= 12000));
  end if;
end $$;

drop function if exists public.close_today(uuid, integer, integer, text);
create or replace function public.close_today(p_store uuid, p_cash integer default null, p_bank integer default null, p_note text default '', p_leftover jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o daily_openings; n record; v_note text := left(btrim(coalesce(p_note, '')), 300);
        v_left jsonb := null; it jsonb; v_name text; v_qty integer; v_price integer;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  if not public.is_owner(p_store) and (p_cash is null or p_bank is null) then raise exception 'Isi hasil hitung uang laci dan QRIS/transfer dulu'; end if;
  if (p_cash is not null and (p_cash < 0 or p_cash > 1000000000)) or (p_bank is not null and (p_bank < 0 or p_bank > 1000000000)) then
    raise exception 'Jumlah uang tidak wajar';
  end if;
  if p_leftover is not null then
    if jsonb_typeof(p_leftover) <> 'array' or jsonb_array_length(p_leftover) > 100 then raise exception 'Daftar sisa makanan tidak valid'; end if;
    v_left := '[]'::jsonb;
    for it in select * from jsonb_array_elements(p_leftover) loop
      v_name := left(btrim(coalesce(it ->> 'name', '')), 60);
      begin
        v_qty := (it ->> 'qty')::integer;
        v_price := coalesce(nullif(it ->> 'price', '')::integer, 0);
      exception when others then raise exception 'Daftar sisa makanan tidak valid';
      end;
      if v_name = '' then raise exception 'Nama makanan sisa kosong'; end if;
      if v_qty is null or v_qty <= 0 or v_qty > 100000 then raise exception 'Jumlah sisa % tidak valid', v_name; end if;
      if v_price < 0 or v_price > 100000000 then raise exception 'Harga % tidak valid', v_name; end if;
      v_left := v_left || jsonb_strip_nulls(jsonb_build_object('product_id', nullif(it ->> 'product_id', ''), 'name', v_name, 'qty', v_qty, 'price', v_price));
    end loop;
  end if;
  select * into o from daily_openings where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date for update;
  if not found then raise exception 'Toko belum dibuka hari ini'; end if;
  select * into n from public._today_numbers(p_store);
  if p_cash is not null and v_note = '' and (p_cash <> n.cash or p_bank <> n.bank_in) then
    raise exception 'Hasil hitung beda dengan catatan. Tulis catatan penjelasannya dulu';
  end if;
  if o.closed_at is null then
    update daily_openings set closed_at = now(), closed_by = public._member_name(p_store),
        close_cash = p_cash, close_bank = p_bank, exp_cash = n.cash, exp_bank = n.bank_in, close_note = v_note, leftover = v_left
      where store_id = o.store_id and day = o.day returning * into o;
  end if;
  return jsonb_build_object('status', 'tutup', 'closed_at', o.closed_at, 'closed_by', o.closed_by);
end $$;
revoke execute on function public.close_today(uuid, integer, integer, text, jsonb) from public, anon;
grant execute on function public.close_today(uuid, integer, integer, text, jsonb) to authenticated;

notify pgrst, 'reload schema';

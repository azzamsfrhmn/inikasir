-- =====================================================================
-- IniKasir migrasi 030: HP kasir SELALU menghitung uang laci sebelum jualan
-- Jalankan SEKALI di Supabase SQL Editor, setelah 023 dan 029. Aman dijalankan ulang.
--
-- Dulu: kalau pemilik sudah mengisi "uang awal" di admin, HP kasir langsung masuk
-- dashboard tanpa menghitung laci. Sekarang laci dianggap terisi hanya kalau penjaga
-- sudah menghitungnya di HP kasir (daily_openings.cash_by terisi).
-- Hasil hitung penjaga menjadi uang laci awal hari itu; pemilik tetap bisa mengubahnya di admin.
-- =====================================================================

create or replace function public.today_cash(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Asia/Jakarta')::date;
        v_from timestamptz := v_day::timestamp at time zone 'Asia/Jakarta';
        o daily_openings; n record; v_by jsonb;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  select * into o from daily_openings where store_id = p_store and day = v_day;
  select * into n from public._today_numbers(p_store);
  select coalesce(jsonb_object_agg(method, s), '{}'::jsonb) into v_by
    from (select method, sum(total)::bigint s from transactions
          where store_id = p_store and not voided and created_at >= v_from and method not in ('tunai', 'qris')
          group by method) x;
  return jsonb_build_object('set', o.store_id is not null, 'day', v_day,
    'laci_set', o.store_id is not null and o.cash_by <> '',
    'cash', n.cash, 'bank', n.bank, 'bank_in', n.bank_in, 'by_method', v_by);
end $$;
revoke execute on function public.today_cash(uuid) from public, anon;
grant execute on function public.today_cash(uuid) to authenticated;

create or replace function public.set_opening_cash(p_store uuid, p_cash integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o daily_openings;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  if p_cash is null or p_cash < 0 or p_cash > 1000000000 then raise exception 'Uang laci tidak wajar'; end if;
  select * into o from daily_openings where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date for update;
  if not found then raise exception 'Toko belum dibuka hari ini'; end if;
  if o.cash_by <> '' then raise exception 'Uang laci hari ini sudah dihitung. Minta pemilik mengubahnya di admin.'; end if;
  update daily_openings set cash = p_cash, cash_by = public._member_name(p_store)
    where store_id = o.store_id and day = o.day;
  return public.today_cash(p_store);
end $$;
revoke execute on function public.set_opening_cash(uuid, integer) from public, anon;
grant execute on function public.set_opening_cash(uuid, integer) to authenticated;

notify pgrst, 'reload schema';

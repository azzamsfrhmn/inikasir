-- =====================================================================
-- IniKasir migrasi 023: penjaga bisa mengisi uang laci kalau hari ini belum terisi
-- Jalankan SEKALI di Supabase SQL Editor, setelah 021. Aman dijalankan ulang.
--
-- Contoh: toko dibuka lewat "Buka toko lagi", oleh versi lama aplikasi, atau oleh
-- pemilik tanpa uang awal. HP kasir lalu menampilkan "Uang laci awal belum diisi".
-- - today_cash sekarang juga mengirim laci_set (sudah diisi pemilik atau penjaga).
-- - set_opening_cash: penjaga mengisi uang laci SEKALI. Setelah terisi, hanya pemilik
--   yang bisa mengubah (di admin).
-- =====================================================================

create or replace function public.today_cash(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_day  date := (now() at time zone 'Asia/Jakarta')::date;
  v_from timestamptz := v_day::timestamp at time zone 'Asia/Jakarta';
  o daily_openings;
  c_sale int; b_sale int; c_cf int; b_cf int;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  select * into o from daily_openings where store_id = p_store and day = v_day;
  select coalesce(sum(total) filter (where method = 'tunai'), 0), coalesce(sum(total) filter (where method = 'qris'), 0)
    into c_sale, b_sale from transactions where store_id = p_store and not voided and created_at >= v_from;
  select coalesce(sum(case when type = 'masuk' then amount else -amount end) filter (where via = 'tunai'), 0),
         coalesce(sum(case when type = 'masuk' then amount else -amount end) filter (where via = 'bank'), 0)
    into c_cf, b_cf from cashflow where store_id = p_store and date = v_day;
  return jsonb_build_object('set', o.store_id is not null, 'day', v_day,
    'laci_set', o.store_id is not null and (o.amount_set or o.cash_by <> ''),
    'cash', coalesce(o.cash, 0) + c_sale + c_cf, 'bank', coalesce(o.bank, 0) + b_sale + b_cf);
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
  if o.amount_set or o.cash_by <> '' then raise exception 'Uang laci hari ini sudah diisi. Minta pemilik mengubahnya di admin.'; end if;
  update daily_openings set cash = p_cash, cash_by = public._member_name(p_store)
    where store_id = o.store_id and day = o.day;
  return public.today_cash(p_store);
end $$;
revoke execute on function public.set_opening_cash(uuid, integer) from public, anon;
grant execute on function public.set_opening_cash(uuid, integer) to authenticated;

notify pgrst, 'reload schema';

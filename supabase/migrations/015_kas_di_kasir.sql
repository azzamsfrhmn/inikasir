-- =====================================================================
-- IniKasir migrasi 015: HP kasir melihat uang di laci & rekening hari ini
-- Jalankan SEKALI di Supabase SQL Editor, setelah 014. Aman dijalankan ulang.
--
-- Angkanya sama dengan kartu "Kas hari ini" di admin:
--   laci     = uang awal laci + penjualan tunai + uang masuk tunai - uang keluar tunai
--   rekening = saldo awal rekening + penjualan QRIS + uang masuk rekening - uang keluar rekening
-- Hanya total hari ini yang dikirim, bukan rincian catatan keuangan.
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
    'cash', coalesce(o.cash, 0) + c_sale + c_cf, 'bank', coalesce(o.bank, 0) + b_sale + b_cf);
end $$;
revoke execute on function public.today_cash(uuid) from public, anon;
grant execute on function public.today_cash(uuid) to authenticated;

notify pgrst, 'reload schema';

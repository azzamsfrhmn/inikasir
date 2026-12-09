-- =====================================================================
-- IniKasir migrasi 033: penjualan GrabFood, GoFood, ShopeeFood, dll. masuk REKENING
-- Jalankan SEKALI di Supabase SQL Editor, setelah 025. Aman dijalankan ulang.
--
-- Dulu: penjualan lewat metode tambahan (026) dianggap "dipegang aplikasi", tidak masuk
-- laci maupun rekening. Pemilik: uangnya otomatis masuk rekening, jadi dihitung ke
-- rekening (sama seperti QRIS). Laci tetap hanya penjualan tunai.
-- Berlaku untuk today_cash (HP kasir) dan angka "seharusnya" saat tutup toko.
-- =====================================================================

create or replace function public._today_numbers(p_store uuid, out cash int, out bank int, out bank_in int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_day  date := (now() at time zone 'Asia/Jakarta')::date;
  v_from timestamptz := v_day::timestamp at time zone 'Asia/Jakarta';
  o daily_openings; c_sale int; b_sale int; c_cf int; b_cf int;
begin
  select * into o from daily_openings where store_id = p_store and day = v_day;
  select coalesce(sum(total) filter (where method = 'tunai'), 0), coalesce(sum(total) filter (where method <> 'tunai'), 0)
    into c_sale, b_sale from transactions where store_id = p_store and not voided and created_at >= v_from;
  select coalesce(sum(case when type = 'masuk' then amount else -amount end) filter (where via = 'tunai'), 0),
         coalesce(sum(case when type = 'masuk' then amount else -amount end) filter (where via = 'bank'), 0)
    into c_cf, b_cf from cashflow where store_id = p_store and date = v_day;
  cash := coalesce(o.cash, 0) + c_sale + c_cf;
  bank := coalesce(o.bank, 0) + b_sale + b_cf;
  bank_in := b_sale + b_cf;
end $$;
revoke execute on function public._today_numbers(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

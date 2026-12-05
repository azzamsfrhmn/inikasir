-- =====================================================================
-- IniKasir migrasi 029: HP kasir melihat penjualan hari ini per metode bayar tambahan
-- (GrabFood, GoFood, ShopeeFood, ...). Jalankan SEKALI di Supabase SQL Editor,
-- setelah 025 dan 026. Aman dijalankan ulang.
--
-- today_cash sekarang juga mengirim by_method: {"m_xxxxxx": total, ...}
-- (hanya metode tambahan; tunai & QRIS tetap di cash / bank).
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
    'laci_set', o.store_id is not null and (o.amount_set or o.cash_by <> ''),
    'cash', n.cash, 'bank', n.bank, 'bank_in', n.bank_in, 'by_method', v_by);
end $$;
revoke execute on function public.today_cash(uuid) from public, anon;
grant execute on function public.today_cash(uuid) to authenticated;

notify pgrst, 'reload schema';

-- =====================================================================
-- IniKasir migrasi 021: penjaga mengisi uang laci saat buka toko
-- Jalankan SEKALI di Supabase SQL Editor, setelah 020. Aman dijalankan ulang.
--
-- - Saat menekan "Buka toko" di HP kasir, penjaga menghitung lalu mengisi uang
--   tunai di laci. Angka itu jadi uang awal laci hari ini.
-- - Saldo awal rekening tetap diisi pemilik di admin (amount_set = false sampai
--   pemilik menyimpan uang awal). Pemilik juga bisa mengoreksi uang laci.
-- =====================================================================

alter table public.daily_openings add column if not exists cash_by text not null default '';

drop function if exists public.open_today(uuid);
create or replace function public.open_today(p_store uuid, p_cash integer default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Asia/Jakarta')::date; v_name text;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  if p_cash is not null and (p_cash < 0 or p_cash > 1000000000) then raise exception 'Uang laci tidak wajar'; end if;
  v_name := public._member_name(p_store);
  insert into daily_openings (store_id, day, cash, bank, set_at, amount_set, opened_at, opened_by, cash_by)
    values (p_store, v_day, coalesce(p_cash, 0), 0, now(), public.is_owner(p_store), now(), v_name,
            case when p_cash is null then '' else v_name end)
    on conflict (store_id, day) do nothing;
  return public.store_status(p_store);
end $$;
revoke execute on function public.open_today(uuid, integer) from public, anon;
grant execute on function public.open_today(uuid, integer) to authenticated;

notify pgrst, 'reload schema';

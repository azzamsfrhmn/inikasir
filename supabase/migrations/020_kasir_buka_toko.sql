-- =====================================================================
-- IniKasir migrasi 020: penjaga bisa buka toko sendiri dari HP kasir
-- Jalankan SEKALI di Supabase SQL Editor, setelah 018. Aman dijalankan ulang.
--
-- - HP kasir tidak perlu lagi menunggu pemilik mengisi uang awal. Penjaga menekan
--   "Buka toko" lalu langsung jualan.
-- - Uang awal laci & saldo rekening tetap hanya diisi pemilik di admin, kapan saja
--   (sebelum atau sesudah toko dibuka). amount_set = false artinya belum diisi.
-- - Toko yang sudah ditutup hari ini tetap tertutup (buka lagi hanya oleh pemilik).
-- =====================================================================

alter table public.daily_openings add column if not exists amount_set boolean not null default true;
alter table public.daily_openings add column if not exists opened_at timestamptz;
alter table public.daily_openings add column if not exists opened_by text not null default '';

create or replace function public.open_today(p_store uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  insert into daily_openings (store_id, day, cash, bank, set_at, amount_set, opened_at, opened_by)
    values (p_store, v_day, 0, 0, now(), public.is_owner(p_store), now(), public._member_name(p_store))
    on conflict (store_id, day) do nothing;
  return public.store_status(p_store);
end $$;
revoke execute on function public.open_today(uuid) from public, anon;
grant execute on function public.open_today(uuid) to authenticated;

notify pgrst, 'reload schema';

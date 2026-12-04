-- =====================================================================
-- IniKasir migrasi 022: penjaga bisa membuka lagi toko yang sudah ditutup hari ini
-- Jalankan SEKALI di Supabase SQL Editor, setelah 018. Aman dijalankan ulang.
--
-- Dulu hanya pemilik yang bisa "Buka lagi". Sekarang HP kasir juga bisa, misalnya
-- kalau Tutup toko tertekan tidak sengaja atau masih ada pembeli. Uang awal tidak berubah.
-- =====================================================================

create or replace function public.reopen_today(p_store uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  update daily_openings set closed_at = null, closed_by = ''
    where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date;
  return public.store_status(p_store);
end $$;
revoke execute on function public.reopen_today(uuid) from public, anon;
grant execute on function public.reopen_today(uuid) to authenticated;

notify pgrst, 'reload schema';

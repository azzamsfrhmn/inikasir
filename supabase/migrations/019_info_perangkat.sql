-- =====================================================================
-- IniKasir migrasi 019: info perangkat HP kasir
-- Jalankan SEKALI di Supabase SQL Editor, setelah 007. Aman dijalankan ulang.
--
-- HP kasir mengirim jenis perangkatnya (contoh "Redmi Note 8 · Android 11 · Chrome")
-- supaya pemilik tahu HP mana yang tersambung di Admin, Akun, Kasir.
-- =====================================================================

alter table public.store_members add column if not exists device_info text not null default '';

create or replace function public.set_device_info(p_store uuid, p_info text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  update store_members set device_info = left(trim(coalesce(p_info, '')), 80)
    where store_id = p_store and user_id = auth.uid() and role = 'kasir';
end $$;
revoke execute on function public.set_device_info(uuid, text) from public, anon;
grant execute on function public.set_device_info(uuid, text) to authenticated;

notify pgrst, 'reload schema';

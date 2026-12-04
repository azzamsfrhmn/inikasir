-- =====================================================================
-- IniKasir migrasi 027: perubahan pengaturan toko langsung sampai ke HP kasir
-- (contoh: pemilik menambah metode bayar GrabFood -> tombolnya langsung muncul di kasir).
-- Jalankan SEKALI di Supabase SQL Editor. Aman dijalankan ulang.
--
-- Realtime tetap mengikuti RLS: HP kasir hanya menerima baris tokonya sendiri, yang memang
-- sudah boleh ia baca. PIN kasir disimpan di tabel lain (store_secrets), jadi tidak ikut terkirim.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stores') then
    alter publication supabase_realtime add table public.stores;
  end if;
end $$;

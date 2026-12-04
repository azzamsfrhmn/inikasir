-- =====================================================================
-- IniKasir migrasi 024: buka/tutup toko langsung terlihat di admin (realtime)
-- Jalankan SEKALI di Supabase SQL Editor, setelah 018. Aman dijalankan ulang.
--
-- Tabel daily_openings ikut dikirim lewat Supabase Realtime. RLS tetap berlaku:
-- hanya pemilik yang menerima perubahannya (HP kasir tidak bisa membaca tabel ini).
-- Tanpa migrasi ini admin tetap diperbarui, tapi lewat pengecekan tiap 10 detik.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_openings') then
    alter publication supabase_realtime add table public.daily_openings;
  end if;
end $$;

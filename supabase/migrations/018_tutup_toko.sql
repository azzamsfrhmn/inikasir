-- =====================================================================
-- IniKasir migrasi 018: tutup toko harian
-- Jalankan SEKALI di Supabase SQL Editor, setelah 014. Aman dijalankan ulang.
--
-- - Pemilik (admin) atau penjaga (HP kasir) menekan "Tutup toko" di akhir hari.
-- - Setelah tutup: HP kasir terkunci "Toko sudah tutup" sampai besok, dan data
--   hari ini baru muncul di Laporan admin.
-- - Pemilik bisa "Buka lagi" kalau tertutup tidak sengaja.
-- =====================================================================

alter table public.daily_openings add column if not exists closed_at timestamptz;
alter table public.daily_openings add column if not exists closed_by text not null default '';

-- Status toko hari ini untuk semua anggota: 'belum' (uang awal belum diisi), 'buka', 'tutup'
create or replace function public.store_status(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o daily_openings;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  select * into o from daily_openings where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date;
  if not found then return jsonb_build_object('status', 'belum'); end if;
  if o.closed_at is not null then
    return jsonb_build_object('status', 'tutup', 'closed_at', o.closed_at, 'closed_by', o.closed_by);
  end if;
  return jsonb_build_object('status', 'buka');
end $$;

-- Sudah boleh jualan? Sekarang juga "tidak" kalau toko sudah ditutup hari ini.
create or replace function public.is_open_today(p_store uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  return exists (select 1 from daily_openings where store_id = p_store
    and day = (now() at time zone 'Asia/Jakarta')::date and closed_at is null);
end $$;

-- Tutup toko hari ini: pemilik atau HP kasir
create or replace function public.close_today(p_store uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o daily_openings;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  select * into o from daily_openings where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date for update;
  if not found then raise exception 'Toko belum dibuka hari ini'; end if;
  if o.closed_at is null then
    update daily_openings set closed_at = now(), closed_by = public._member_name(p_store)
      where store_id = o.store_id and day = o.day returning * into o;
  end if;
  return jsonb_build_object('status', 'tutup', 'closed_at', o.closed_at, 'closed_by', o.closed_by);
end $$;

-- Buka lagi (tertutup tidak sengaja): pemilik saja
create or replace function public.reopen_today(p_store uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_store is null or not public.is_owner(p_store) then raise exception 'Hanya pemilik toko yang bisa membuka lagi'; end if;
  update daily_openings set closed_at = null, closed_by = ''
    where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date;
  return jsonb_build_object('status', 'buka');
end $$;

revoke execute on function public.store_status(uuid), public.is_open_today(uuid), public.close_today(uuid), public.reopen_today(uuid) from public, anon;
grant execute on function public.store_status(uuid), public.is_open_today(uuid), public.close_today(uuid), public.reopen_today(uuid) to authenticated;

notify pgrst, 'reload schema';

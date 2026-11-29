-- =====================================================================
-- IniKasir migrasi 014: uang awal harian diisi pemilik, kasir menunggu
-- Jalankan SEKALI di Supabase SQL Editor, setelah 012. Aman dijalankan ulang.
--
-- - Uang awal laci & saldo awal rekening disimpan per hari di tabel daily_openings,
--   hanya bisa dibaca/diisi pemilik (dulu di kolom stores yang ikut terbaca HP kasir).
-- - HP kasir hanya bisa bertanya "sudah diisi hari ini?" lewat is_open_today:
--   kalau belum, kasir menunggu sampai pemilik mengisi di admin.
-- =====================================================================

create table if not exists public.daily_openings (
  store_id uuid not null references public.stores(id) on delete cascade,
  day      date not null,
  cash     integer not null default 0 check (cash between 0 and 1000000000),
  bank     integer not null default 0 check (bank between 0 and 1000000000),
  set_at   timestamptz not null default now(),
  primary key (store_id, day)
);
alter table public.daily_openings enable row level security;
revoke all on public.daily_openings from anon, authenticated;
grant select, insert, update, delete on public.daily_openings to authenticated;
drop policy if exists do_select on public.daily_openings;
drop policy if exists do_insert on public.daily_openings;
drop policy if exists do_update on public.daily_openings;
drop policy if exists do_delete on public.daily_openings;
create policy do_select on public.daily_openings for select to authenticated using (public.is_owner(store_id));
create policy do_insert on public.daily_openings for insert to authenticated with check (public.is_owner(store_id));
create policy do_update on public.daily_openings for update to authenticated using (public.is_owner(store_id)) with check (public.is_owner(store_id));
create policy do_delete on public.daily_openings for delete to authenticated using (public.is_owner(store_id));

-- pindahkan isian lama, lalu kosongkan kolom di stores supaya tidak terbaca HP kasir
insert into public.daily_openings (store_id, day, cash, bank)
  select id, opening_date, coalesce(opening_cash, 0), coalesce(opening_bank, 0) from public.stores where opening_date is not null
  on conflict (store_id, day) do nothing;
update public.stores set opening_cash = null, opening_bank = null where opening_cash is not null or opening_bank is not null;
revoke update (opening_cash, opening_bank, opening_date) on public.stores from authenticated;

-- HP kasir: sudah boleh jualan hari ini? (tanpa memperlihatkan angkanya)
create or replace function public.is_open_today(p_store uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  return exists (select 1 from daily_openings where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date);
end $$;
revoke execute on function public.is_open_today(uuid) from public, anon;
grant execute on function public.is_open_today(uuid) to authenticated;

notify pgrst, 'reload schema';

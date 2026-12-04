-- =====================================================================
-- IniKasir migrasi 025: tutup toko dengan hitung uang (validasi keuangan)
-- Jalankan SEKALI di Supabase SQL Editor, setelah 023. Aman dijalankan ulang.
--
-- Saat menutup toko dari HP kasir, penjaga wajib mengisi:
--   - uang tunai di laci hasil hitung,
--   - uang masuk QRIS / transfer hari ini (cek di HP atau aplikasi bank),
--   - catatan (wajib kalau hasil hitung beda dengan catatan aplikasi).
-- Angka "seharusnya" dihitung server saat itu juga dan disimpan, jadi pemilik bisa
-- melihat selisihnya di admin & laporan walau uang awal diubah belakangan.
-- =====================================================================

alter table public.daily_openings add column if not exists close_cash integer;   -- laci hasil hitung
alter table public.daily_openings add column if not exists close_bank integer;   -- QRIS/transfer masuk hari ini menurut penjaga
alter table public.daily_openings add column if not exists exp_cash integer;     -- laci seharusnya (saat tutup)
alter table public.daily_openings add column if not exists exp_bank integer;     -- QRIS/transfer seharusnya (saat tutup)
alter table public.daily_openings add column if not exists close_note text not null default '';

-- Angka hari ini menurut catatan: laci, rekening, dan QRIS/transfer masuk hari ini (tanpa saldo awal)
create or replace function public._today_numbers(p_store uuid, out cash int, out bank int, out bank_in int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_day  date := (now() at time zone 'Asia/Jakarta')::date;
  v_from timestamptz := v_day::timestamp at time zone 'Asia/Jakarta';
  o daily_openings; c_sale int; b_sale int; c_cf int; b_cf int;
begin
  select * into o from daily_openings where store_id = p_store and day = v_day;
  select coalesce(sum(total) filter (where method = 'tunai'), 0), coalesce(sum(total) filter (where method = 'qris'), 0)
    into c_sale, b_sale from transactions where store_id = p_store and not voided and created_at >= v_from;
  select coalesce(sum(case when type = 'masuk' then amount else -amount end) filter (where via = 'tunai'), 0),
         coalesce(sum(case when type = 'masuk' then amount else -amount end) filter (where via = 'bank'), 0)
    into c_cf, b_cf from cashflow where store_id = p_store and date = v_day;
  cash := coalesce(o.cash, 0) + c_sale + c_cf;
  bank := coalesce(o.bank, 0) + b_sale + b_cf;
  bank_in := b_sale + b_cf;
end $$;
revoke execute on function public._today_numbers(uuid) from public, anon, authenticated;

create or replace function public.today_cash(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Asia/Jakarta')::date; o daily_openings; n record;
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  select * into o from daily_openings where store_id = p_store and day = v_day;
  select * into n from public._today_numbers(p_store);
  return jsonb_build_object('set', o.store_id is not null, 'day', v_day,
    'laci_set', o.store_id is not null and (o.amount_set or o.cash_by <> ''),
    'cash', n.cash, 'bank', n.bank, 'bank_in', n.bank_in);
end $$;
revoke execute on function public.today_cash(uuid) from public, anon;
grant execute on function public.today_cash(uuid) to authenticated;

-- Tutup toko + hitung uang. HP kasir wajib mengisi hitungan; pemilik boleh tanpa hitungan.
drop function if exists public.close_today(uuid);
create or replace function public.close_today(p_store uuid, p_cash integer default null, p_bank integer default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare o daily_openings; n record; v_note text := left(btrim(coalesce(p_note, '')), 300);
begin
  if p_store is null or not public.is_member(p_store) then raise exception 'Bukan anggota toko'; end if;
  if not public.is_owner(p_store) and (p_cash is null or p_bank is null) then raise exception 'Isi hasil hitung uang laci dan QRIS/transfer dulu'; end if;
  if (p_cash is not null and (p_cash < 0 or p_cash > 1000000000)) or (p_bank is not null and (p_bank < 0 or p_bank > 1000000000)) then
    raise exception 'Jumlah uang tidak wajar';
  end if;
  select * into o from daily_openings where store_id = p_store and day = (now() at time zone 'Asia/Jakarta')::date for update;
  if not found then raise exception 'Toko belum dibuka hari ini'; end if;
  select * into n from public._today_numbers(p_store);
  if p_cash is not null and v_note = '' and (p_cash <> n.cash or p_bank <> n.bank_in) then
    raise exception 'Hasil hitung beda dengan catatan. Tulis catatan penjelasannya dulu';
  end if;
  if o.closed_at is null then
    update daily_openings set closed_at = now(), closed_by = public._member_name(p_store),
        close_cash = p_cash, close_bank = p_bank, exp_cash = n.cash, exp_bank = n.bank_in, close_note = v_note
      where store_id = o.store_id and day = o.day returning * into o;
  end if;
  return jsonb_build_object('status', 'tutup', 'closed_at', o.closed_at, 'closed_by', o.closed_by);
end $$;
revoke execute on function public.close_today(uuid, integer, integer, text) from public, anon;
grant execute on function public.close_today(uuid, integer, integer, text) to authenticated;

notify pgrst, 'reload schema';

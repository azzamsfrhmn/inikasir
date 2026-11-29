-- =====================================================================
-- IniKasir migrasi 013: login ulang tidak menambah "Kasir N" baru
-- Jalankan SEKALI di Supabase SQL Editor, setelah 007. Aman dijalankan ulang.
--
-- - Tiap HP menyimpan kunci perangkat (device_key). HP yang sama sambung lagi
--   (setelah diputus, sesi hilang, dsb.) memakai nama lamanya, tidak jadi HP baru.
-- - Kalau kunci tidak dikenal (browser baru, mode samaran, data dihapus) dan toko
--   sudah punya HP kasir, server menanyakan dulu "HP ini yang mana?". Penjaga memilih
--   nama yang sudah ada (mengambil alih) atau "HP baru".
-- - Aplikasi lama (tanpa kunci) tetap bekerja seperti sebelumnya.
-- =====================================================================

alter table public.store_members add column if not exists device_key text;

drop function if exists public.join_store(text, text, text);
drop function if exists public.join_store(text, text, text, text, uuid, boolean);

create function public.join_store(p_code text, p_pin text, p_device text,
  p_key text default null, p_take uuid default null, p_new boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store stores;
  v_sec   store_secrets;
  v_name  text;
  v_n     int;
  v_key   text := left(nullif(trim(coalesce(p_key, '')), ''), 64);
  v_old   uuid;
  v_list  jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'Sesi tidak valid, muat ulang halaman'); end if;
  select * into v_store from stores where join_code = upper(trim(p_code));
  if not found then return jsonb_build_object('ok', false, 'error', 'Kode toko tidak ditemukan'); end if;
  select * into v_sec from store_secrets where store_id = v_store.id for update;
  if v_sec.locked_until is not null and v_sec.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'Terlalu banyak PIN salah. Coba lagi 15 menit lagi');
  end if;
  if v_sec.kasir_pin_hash is null then
    return jsonb_build_object('ok', false, 'error', 'Pemilik belum membuat PIN kasir di halaman admin');
  end if;
  if v_sec.kasir_pin_hash <> public._pin_hash(v_store.id, coalesce(p_pin, '')) then
    update store_secrets set
      failed_attempts = case when failed_attempts + 1 >= 8 then 0 else failed_attempts + 1 end,
      locked_until    = case when failed_attempts + 1 >= 8 then now() + interval '15 minutes' else null end
      where store_id = v_store.id;
    return jsonb_build_object('ok', false, 'error', 'PIN kasir salah');
  end if;
  update store_secrets set failed_attempts = 0, locked_until = null where store_id = v_store.id;

  -- 1. sesi yang sama sambung ulang: nama lama dipertahankan
  select device_name into v_name from store_members where store_id = v_store.id and user_id = auth.uid();
  if found then
    update store_members set last_seen = now(), device_key = coalesce(v_key, device_key)
      where store_id = v_store.id and user_id = auth.uid();
    return jsonb_build_object('ok', true, 'store_id', v_store.id, 'device_name', v_name);
  end if;

  -- 2. penjaga memilih nama HP yang sudah ada, atau 3. kunci HP ini dikenali
  if p_take is not null then
    select user_id into v_old from store_members where store_id = v_store.id and user_id = p_take and role = 'kasir';
    if not found then return jsonb_build_object('ok', false, 'error', 'HP itu sudah diputus pemilik. Pilih yang lain atau HP baru'); end if;
  elsif v_key is not null then
    select user_id into v_old from store_members where store_id = v_store.id and role = 'kasir' and device_key = v_key
      order by last_seen desc nulls last limit 1;
  end if;
  if v_old is not null then
    update store_members set user_id = auth.uid(), device_key = coalesce(v_key, device_key), last_seen = now()
      where store_id = v_store.id and user_id = v_old
      returning device_name into v_name;
    return jsonb_build_object('ok', true, 'store_id', v_store.id, 'device_name', v_name);
  end if;

  -- 4. HP tidak dikenal: tanyakan dulu (hanya aplikasi baru yang mengirim kunci)
  if v_key is not null and not coalesce(p_new, false) then
    select jsonb_agg(jsonb_build_object('id', user_id, 'name', device_name, 'last_seen', last_seen) order by device_name)
      into v_list from store_members where store_id = v_store.id and role = 'kasir';
    if v_list is not null then
      return jsonb_build_object('ok', false, 'choose', v_list);
    end if;
  end if;

  -- 5. HP baru: "Kasir N" dengan nomor kosong terkecil
  v_name := left(nullif(trim(coalesce(p_device, '')), ''), 40);   -- aplikasi versi lama masih mengirim nama
  if v_name is null then
    select min(n) into v_n from generate_series(1, 1000) n
      where not exists (select 1 from store_members m where m.store_id = v_store.id and m.device_name = 'Kasir ' || n);
    v_name := 'Kasir ' || coalesce(v_n, 1);
  end if;
  insert into store_members (store_id, user_id, role, device_name, last_seen, device_key)
    values (v_store.id, auth.uid(), 'kasir', v_name, now(), v_key);
  return jsonb_build_object('ok', true, 'store_id', v_store.id, 'device_name', v_name);
end $$;

revoke execute on function public.join_store(text, text, text, text, uuid, boolean) from public, anon;
grant execute on function public.join_store(text, text, text, text, uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

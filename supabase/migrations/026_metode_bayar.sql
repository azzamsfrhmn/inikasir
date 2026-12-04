-- =====================================================================
-- IniKasir migrasi 026: metode pembayaran tambahan (contoh GrabFood, ShopeeFood)
-- Jalankan SEKALI di Supabase SQL Editor. Aman dijalankan ulang.
--
-- stores.pay_methods: [{"id": "m_ab12cd", "name": "GrabFood", "off": false}, ...]
--   Tunai & QRIS selalu ada (tidak disimpan di sini).
--   Metode yang dihapus pemilik hanya ditandai "off": true supaya nama di riwayat lama tetap ada.
-- transactions.method boleh 'tunai', 'qris', atau id metode tambahan ('m_...').
-- Penjualan lewat metode tambahan tidak masuk hitungan uang laci maupun QRIS hari itu
-- (uangnya dibayar aplikasi ojol belakangan).
-- =====================================================================

alter table public.stores add column if not exists pay_methods jsonb not null default '[]'::jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stores_pay_methods_check') then
    alter table public.stores add constraint stores_pay_methods_check
      check (jsonb_typeof(pay_methods) = 'array' and jsonb_array_length(pay_methods) <= 30 and octet_length(pay_methods::text) <= 4000);
  end if;
end $$;
grant update (pay_methods) on public.stores to authenticated;

-- Kolom metode di transaksi: ganti batasan lama (hanya tunai/qris)
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.transactions'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%method%' and conname <> 'transactions_method_ok'
  loop
    execute format('alter table public.transactions drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'transactions_method_ok') then
    alter table public.transactions add constraint transactions_method_ok
      check (method in ('tunai', 'qris') or method ~ '^m_[a-z0-9]{2,16}$');
  end if;
end $$;

-- Metode sah untuk toko ini? (metode yang sudah dimatikan tetap diterima,
-- supaya penjualan offline yang tertunda tidak gagal terkirim)
create or replace function public.pay_method_ok(p_store uuid, p_method text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_method in ('tunai', 'qris') or exists (
    select 1 from stores s, jsonb_array_elements(s.pay_methods) m
    where s.id = p_store and m ->> 'id' = p_method);
$$;
revoke execute on function public.pay_method_ok(uuid, text) from public, anon;
grant execute on function public.pay_method_ok(uuid, text) to authenticated;

-- record_sale (versi skema dasar atau versi 002 yang punya p_shift): ubah pengecekan metodenya saja
do $$
declare f record; def text; n int := 0;
begin
  for f in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname = 'record_sale'
  loop
    def := pg_get_functiondef(f.oid);
    if position('pay_method_ok' in def) > 0 then n := n + 1; continue; end if;
    if position($q$if p_method not in ('tunai', 'qris') then$q$ in def) = 0
       or position($q$case when p_method = 'qris' then v_total$q$ in def) = 0 then
      raise exception 'record_sale tidak dikenali, migrasi 026 dibatalkan';
    end if;
    def := replace(def, $q$if p_method not in ('tunai', 'qris') then$q$, $q$if not public.pay_method_ok(p_store, p_method) then$q$);
    def := replace(def, $q$case when p_method = 'qris' then v_total$q$, $q$case when p_method <> 'tunai' then v_total$q$);
    execute def;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Fungsi record_sale tidak ditemukan'; end if;
end $$;

notify pgrst, 'reload schema';

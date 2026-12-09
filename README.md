# IniKasir

Kasir simpel untuk pedagang jajanan & gerobak: jualan di HP penjaga (bisa offline), laporan, stok, dan kas laci di halaman pemilik.

Rencana menjadikannya produk untuk banyak pedagang ada di [ROADMAP.md](ROADMAP.md).

- **Halaman depan** (`/`): perkenalan singkat dan pilihan masuk sebagai penjaga kasir atau pemilik. Kalau dibuka dari aplikasi yang terpasang, langsung dialihkan ke `/masuk/`; di browser halaman depan selalu tampil.
- **Aplikasi IniKasir** (`/masuk/`, satu manifest `manifest.webmanifest` untuk semua halaman): satu aplikasi di layar utama. Saat dibuka, pilih masuk sebagai **Kasir** atau **Pemilik / Admin**; dari kasir dan admin ada tombol **Ganti peran** untuk kembali ke sini.
- **Halaman kasir** (`/kasir/`): untuk penjaga. Hanya bisa mencatat penjualan, tunai atau QRIS (pembeli scan QRIS yang tercetak di toko). Tetap bisa jualan saat sinyal hilang; penjualan dikirim otomatis begitu online.
- **Halaman admin** (`/admin/`): untuk pemilik. Daftar dan masuk pakai email. Berisi laporan, keuangan, riwayat, produk, dan pengaturan kasir. Bisa dibuka dari HP mana saja.

Data disimpan di [Supabase](https://supabase.com) (paket gratis cukup). Aturan akses ada di database, jadi penjaga benar-benar tidak bisa membaca transaksi atau keuangan, bukan sekadar disembunyikan di tampilan.

## Setup (sekali saja, sekitar 15 menit)

### 1. Buat proyek Supabase
1. Daftar di https://supabase.com, lalu **New project**. Region: **Southeast Asia (Singapore)**. Simpan password database-nya.
2. Tunggu proyek selesai dibuat (1–2 menit).

### 2. Pasang database
1. Buka **SQL Editor** > **New query**.
2. Tempel seluruh isi [`supabase/schema.sql`](supabase/schema.sql), lalu **Run**. Harus muncul "Success. No rows returned".
3. Jalankan juga file di [`supabase/migrations/`](supabase/migrations/) **berurutan**, masing-masing sekali, dengan cara yang sama:
   - `002_karyawan_shift.sql`: akun karyawan, hak akses, shift (kas awal/akhir), absensi. (Opsional, saat ini ditunda.)
   - `003_stok_hpp.sql`: stok barang jadi, harga beli (modal), HPP & laba. Tidak butuh 002.
   - `004_struk.sql`: pengaturan struk (teks atas/bawah, info yang tampil, logo, lebar kertas). Tidak butuh 002/003.
   - `005_kas_harian.sql`: buka & tutup kasir (kas awal/akhir) versi sederhana tanpa karyawan/PIN; selisih kas di menu Keuangan. Tidak butuh 002/003/004.
   - `006_template_usaha.sql`: pilih jenis dagangan saat buat toko (otak-otak, gorengan, jajanan, minuman, kosong) untuk produk contoh. Tidak butuh yang lain.
   - `007_nama_hp.sql`: HP kasir otomatis diberi nama "Kasir 1", "Kasir 2", dst., dan pemilik bisa ganti nama HP di Setelan. Tidak butuh yang lain.
   - `008_realtime.sql`: penjualan & catatan dari HP kasir langsung muncul di admin tanpa muat ulang. Jalankan ulang setelah memasang 003/005 baru. Tidak butuh yang lain.
   - `009_kategori.sql`: pemilik membuat & mengurutkan kategori dulu (Produk > Kategori), lalu memilihnya saat menambah produk. Urutan ikut ke tab kategori di HP kasir. Tidak butuh yang lain.
   - `010_reset_hari_ini.sql`: tombol **Hapus data hari ini** di menu Akun untuk membersihkan hasil coba-coba (penjualan, catatan kas, buka/tutup kasir, pergerakan stok hari ini; stok dikembalikan). Tidak butuh yang lain.
   - `011_reset_periode.sql`: tombol **Hapus data** di menu Akun bisa memilih hari ini, bulan ini, atau tahun ini. Tidak butuh yang lain (010 tidak wajib).
   - `012_karyawan_input.sql`: karyawan mencatat **belanja** (tunai/QRIS kios) dan **menambah stok bahan** dari HP kasir (tidak bisa mengubah/menghapus), pemilik melihat **saldo tunai & rekening**, mengelola **bahan** (tab Produk → Bahan), dan mencatat **kasbon karyawan**. Sudah termasuk isi 011.
   - `013_hp_tetap.sql`: HP kasir yang login ulang **tetap memakai namanya** (tidak menambah Kasir N baru). Browser baru ditanya dulu "HP ini yang mana?".
   - `014_uang_awal_harian.sql`: pemilik mengisi **uang awal laci & saldo rekening** tiap hari di admin (hanya pemilik yang bisa melihat angkanya). HP kasir **menunggu** sampai uang awal hari ini diisi.
   - `015_kas_di_kasir.sql`: HP kasir melihat **uang di laci & di rekening hari ini** (total saja, sama dengan kartu Kas hari ini di admin).
   - `016_resep_bahan.sql`: **produk terhubung dengan bahan** (resep). Atur di Admin, Produk, ubah produk, bagian "Bahan yang dipakai". Setiap penjualan mengurangi stok bahan otomatis; batal transaksi mengembalikannya.
   - `017_harga_bahan.sql`: belanja bahan di HP kasir **sekaligus menambah stok bahan**, dan harga belinya tercatat. Admin melihat **harga terakhir per kg/pcs** tiap bahan.
   - `018_tutup_toko.sql`: **Tutup toko** di akhir hari (dari admin Keuangan atau HP kasir). Setelah tutup HP kasir terkunci sampai besok dan **data hari ini baru muncul di Laporan**. Pemilik bisa Buka lagi.
   - `019_info_perangkat.sql`: daftar HP kasir di Admin, Akun menampilkan **jenis perangkatnya** (contoh Redmi Note 8 · Android 11 · Chrome).
   - `020_kasir_buka_toko.sql`: penjaga bisa **buka toko sendiri** dari HP kasir tanpa menunggu pemilik mengisi uang awal; uang awal tetap diisi pemilik kapan saja.
   - `021_kasir_isi_laci.sql`: saat **Buka toko**, penjaga mengisi **uang di laci**; saldo rekening tetap diisi pemilik, dan pemilik bisa mengoreksi uang laci.
   - `022_kasir_buka_lagi.sql`: toko yang sudah ditutup hari ini bisa **dibuka lagi dari HP kasir** (dulu hanya pemilik).
   - `023_kasir_isi_laci_nanti.sql`: kalau toko sudah buka tapi uang laci awal belum diisi, HP kasir meminta penjaga **mengisinya sekali**; setelah itu hanya pemilik yang bisa mengubah.
   - `024_realtime_buka_tutup.sql`: buka/tutup toko dari HP kasir **langsung terlihat di admin** (tanpa ini tetap diperbarui tiap 10 detik).
   - `025_tutup_hitung_uang.sql`: tutup toko dari HP kasir wajib **hitung uang** (laci & QRIS/transfer) + **catatan** kalau ada selisih; pemilik melihat hasilnya di Keuangan & Laporan.
   - `026_metode_bayar.sql`: pemilik menambah **metode pembayaran** selain Tunai & QRIS (misalnya GrabFood, ShopeeFood) di Keuangan > Pembayaran; tombolnya muncul di HP kasir. Penjualannya tidak dihitung ke uang laci maupun QRIS.
   - `027_realtime_toko.sql`: perubahan pengaturan toko (misalnya metode bayar baru) **langsung muncul di HP kasir** tanpa muat ulang.
   - `028_rincian_belanja.sql`: penjaga menulis **rincian belanja per barang** (bawang, cabai, bumbu sambal, dll., tidak harus ada di daftar Bahan); pemilik melihat **Modal belanja per barang** di Laporan > Uang.
   - `029_kas_per_metode.sql`: kotak kas di HP kasir menampilkan **penjualan hari ini per metode tambahan** (GrabFood, GoFood, ...) secara terpisah.
   - `030_laci_wajib_kasir.sql`: penjaga **selalu** menghitung uang laci di HP kasir sebelum jualan, walau pemilik sudah mengisi uang awal di admin.
   - `031_sisa_makanan.sql`: saat tutup toko, penjaga menjawab **ada sisa makanan yang belum laku?** dan mengisi jumlah per produk; pemilik melihatnya di Keuangan & Laporan.
   - `032_ambil_stok.sql`: penjaga **Ambil stok** bahan dari HP kasir (tab Bahan, tanpa harga); stok bahan di admin langsung berkurang.
   - `033_aplikasi_ke_rekening.sql`: penjualan **GrabFood, GoFood, dll.** dihitung masuk **Rekening** (bukan laci), di HP kasir dan saat tutup toko.

### 3. Atur login
Di **Authentication**:
1. **Sign In / Providers**: nyalakan **Allow anonymous sign-ins** (dipakai HP kasir, yang tidak punya email). Biarkan **Email** tetap menyala.
2. **URL Configuration**:
   - **Site URL**: `https://<alamat-situs>/admin/` (misalnya `https://inikasir.pages.dev/admin/`)
   - **Redirect URLs**: tambahkan `https://<alamat-situs>/admin/`

### Hosting (Cloudflare Pages, gratis)
Di Cloudflare: **Workers & Pages** > **Create** > **Pages** > **Connect to Git**, pilih repo ini, lalu:
- **Build command**: `npm run build`
- **Build output directory**: `dist`

Hanya file aplikasi yang terbit (lihat `scripts/build.mjs`); SQL, uji, dan catatan rencana tidak ikut. Setiap push ke `main` otomatis terbit ulang.

### 4. Sambungkan aplikasi
Buka **Project Settings** > **Data API** (atau **API**). Salin **Project URL** dan **anon public** key ke [`config.js`](config.js):

```js
window.INIKASIR_CONFIG = {
  supabaseUrl: "https://xxxx.supabase.co",
  supabaseAnonKey: "eyJ...",
};
```

Anon key aman ditaruh di sini karena semua akses dijaga aturan di database. **Jangan** pernah menaruh `service_role` key di aplikasi.

### 5. Mulai pakai
1. Pemilik buka `/admin/`, **Daftar**, klik link konfirmasi di email, lalu **Buat toko**.
2. Di **Setelan**: atur **PIN kasir**, lalu cek nama dan harga di **Produk**.
3. Di HP penjaga buka `/masuk/` lalu pilih **Kasir**, masukkan **kode toko** dan **PIN kasir**. Tambahkan ke layar utama lewat menu Chrome.
4. Opsional, di menu **Karyawan**: buat karyawan (nama + PIN + hak akses). Setelah ada karyawan aktif, penjaga harus pilih nama dan ketik PIN untuk **buka shift** (jam masuk + kas awal) dan **tutup shift** (jam pulang + kas akhir). Rekap absensi dan selisih kas ada di halaman yang sama.

Setiap kali menerbitkan perubahan, jalankan dulu:

```
npm run rilis -- "Catatan perubahan 1" "Catatan perubahan 2"
```

Perintah ini menaikkan nomor versi di `version.json` (beserta catatannya), angka `?v=` di ketiga halaman, dan `CACHE` di `sw.js`. Setelah di-push, HP kasir dan admin yang sedang terbuka mendeteksi versi baru dalam 5 menit (atau saat aplikasi dibuka lagi), memuat ulang sendiri ketika keranjang kosong, lalu menampilkan catatan "Yang baru".

## Catatan
- Proyek Supabase gratis dijeda otomatis kalau tidak ada aktivitas sekitar seminggu. Kalau toko tutup lama, buka dashboard Supabase dan tekan **Restore**.
- Email konfirmasi bawaan Supabase dibatasi beberapa email per jam. Untuk satu toko ini cukup.
- Pemilik bisa memutus HP kasir yang hilang dari **Setelan > Penjaga kasir**, dan mengganti kode toko kalau kodenya bocor.

## Pengembangan
- **Uji otomatis:** `npm install` lalu `npm test`. Menjalankan semua uji aturan akses & fungsi database (PGlite) untuk setiap urutan migrasi. GitHub Actions menjalankannya otomatis setiap push.
- Nama merek diatur di `assets/common.js` (`BRAND`) dan bisa ditimpa lewat `config.js` (`brand`). Kunci penyimpanan `inikasir-*` di HP sengaja tidak diganti supaya HP yang sudah tersambung tidak keluar.
- `supabase/schema.sql`: tabel, aturan akses (RLS), dan fungsi `create_store`, `join_store`, `record_sale`, dll.
- `index.html`: halaman kasir. `admin/index.html`: halaman admin. `assets/`: CSS dan kode bersama. `sw.js`: cache untuk mode offline.

// Uji migrasi 031: sisa makanan yang belum laku dicatat saat tutup toko
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("031 sisa makanan saat tutup toko");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const M = ["003_stok_hpp.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql", "018_tutup_toko.sql",
    "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "022_kasir_buka_lagi.sql", "023_kasir_isi_laci_nanti.sql", "025_tutup_hitung_uang.sql", "031_sisa_makanan.sql"];
  const { db, q, as, one, err } = await setup(M, [O, H]);
  await db.exec(readFileSync(sqlFile("031_sisa_makanan.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const row = async () => (await as(O, false, () => q("select * from daily_openings where store_id=$1", [s.id]))).rows[0];
  await K("select open_today($1, 100000)", [s.id]);
  const close = (left) => K("select close_today($1, 100000, 0, '', $2::jsonb)", [s.id, left == null ? null : JSON.stringify(left)]);
  t.ok((await err(() => close([{ name: "Otak S", qty: 0 }]))) !== null, "jumlah 0 ditolak");
  t.ok((await err(() => close([{ name: "", qty: 2 }]))) !== null, "nama kosong ditolak");
  t.ok((await row()).closed_at === null, "gagal validasi: toko belum tertutup");
  await close([{ product_id: "p1", name: "Otak-otak S", qty: 5, price: 10000 }]);
  let r = await row();
  t.ok(r.closed_at && r.leftover.length === 1 && r.leftover[0].qty === 5 && r.leftover[0].price === 10000, "sisa tersimpan");
  await K("select reopen_today($1)", [s.id]);
  await close([]);
  r = await row();
  t.ok(Array.isArray(r.leftover) && r.leftover.length === 0, "tidak ada sisa = daftar kosong");
  await K("select reopen_today($1)", [s.id]);
  await K("select close_today($1, 100000, 0, '')", [s.id]);
  t.ok((await row()).leftover === null, "versi lama (tanpa sisa) tetap bisa menutup");
  return t.done();
}

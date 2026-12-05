// Uji migrasi 030: penjaga tetap wajib menghitung laci walau pemilik sudah isi uang awal
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("030 laci wajib dihitung penjaga");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const M = ["003_stok_hpp.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql", "018_tutup_toko.sql",
    "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "023_kasir_isi_laci_nanti.sql", "025_tutup_hitung_uang.sql", "026_metode_bayar.sql",
    "029_kas_per_metode.sql", "030_laci_wajib_kasir.sql"];
  const { db, q, as, one, err } = await setup(M, [O, H]);
  await db.exec(readFileSync(sqlFile("030_laci_wajib_kasir.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  // pemilik isi uang awal di admin (sama seperti tombol "Isi uang awal")
  await as(O, false, () => q("insert into daily_openings (store_id, day, cash, bank, set_at, amount_set) values ($1, (now() at time zone 'Asia/Jakarta')::date, 50000, 200000, now(), true)", [s.id]));
  let tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
  t.ok(tc.laci_set === false, "uang awal dari pemilik belum dianggap laci terhitung");
  tc = (await K("select set_opening_cash($1, 80000) r", [s.id])).rows[0].r;
  t.ok(tc.laci_set === true && tc.cash === 80000 && tc.by_method !== undefined, "hasil hitung penjaga jadi uang laci");
  t.ok((await err(() => K("select set_opening_cash($1, 1)", [s.id]))) !== null, "penjaga tidak bisa mengisi dua kali");
  t.ok((await K("select today_cash($1) r", [s.id])).rows[0].r.bank === 200000, "saldo rekening dari pemilik tetap");
  return t.done();
}

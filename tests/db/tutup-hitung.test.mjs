// Uji migrasi 025: tutup toko dengan hitung uang laci & QRIS/transfer + catatan
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("025 tutup toko hitung uang");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const M = ["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql",
    "018_tutup_toko.sql", "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "022_kasir_buka_lagi.sql", "023_kasir_isi_laci_nanti.sql", "025_tutup_hitung_uang.sql"];
  const { db, q, as, one, err } = await setup(M, [O, H]);
  await db.exec(readFileSync(sqlFile("025_tutup_hitung_uang.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const OW = (sql, p) => as(O, false, () => q(sql, p));
  const row = async () => (await OW("select * from daily_openings where store_id=$1", [s.id])).rows[0];

  await K("select open_today($1, 100000)", [s.id]);
  // penjualan: tunai 30.000, QRIS 20.000
  await db.query(`insert into transactions (id, store_id, no, created_at, items, total, method, paid, change) values
    (gen_random_uuid(), $1, 'A-1', now(), '[]', 30000, 'tunai', 30000, 0), (gen_random_uuid(), $1, 'A-2', now(), '[]', 20000, 'qris', 20000, 0)`, [s.id]);
  const tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
  t.ok(tc.cash === 130000 && tc.bank_in === 20000, "today_cash: laci 130.000, QRIS masuk hari ini 20.000");

  t.ok((await err(() => K("select close_today($1)", [s.id]))) !== null, "kasir wajib mengisi hitungan uang");
  t.ok((await err(() => K("select close_today($1, 125000, 20000, '')", [s.id]))) !== null, "selisih tanpa catatan ditolak");
  await K("select close_today($1, 125000, 20000, 'Kurang 5.000, dipakai beli plastik lupa dicatat')", [s.id]);
  const r = await row();
  t.ok(r.closed_at && r.close_cash === 125000 && r.exp_cash === 130000 && r.close_bank === 20000 && r.exp_bank === 20000, "hitungan & angka seharusnya tersimpan");
  t.ok(r.close_note.startsWith("Kurang 5.000"), "catatan tersimpan");

  await K("select reopen_today($1)", [s.id]);
  await K("select close_today($1, 130000, 20000, '')", [s.id]);
  t.ok((await row()).close_note === "" && (await row()).close_cash === 130000, "hitungan pas boleh tanpa catatan; tutup ulang memakai hitungan baru");

  await OW("select reopen_today($1)", [s.id]);
  await OW("select close_today($1)", [s.id]);
  t.ok((await row()).closed_by === "Pemilik" && (await row()).close_cash === null, "pemilik boleh menutup tanpa hitungan");
  t.ok((await err(() => K("select * from daily_openings"))) !== null || (await K("select count(*)::int n from daily_openings")).rows[0].n === 0, "kasir tetap tidak bisa membaca tabel");
  return t.done();
}

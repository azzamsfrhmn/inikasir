// Uji migrasi 020: penjaga bisa buka toko sendiri dari HP kasir
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("020-023 kasir buka toko");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111", X = "a2222222-2222-2222-2222-222222222222";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "018_tutup_toko.sql", "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "022_kasir_buka_lagi.sql", "015_kas_di_kasir.sql", "023_kasir_isi_laci_nanti.sql"], [O, H, X]);
  await db.exec(readFileSync(sqlFile("020_kasir_buka_toko.sql"), "utf8") + readFileSync(sqlFile("021_kasir_isi_laci.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const OW = (sql, p) => as(O, false, () => q(sql, p));
  const st = async () => (await K("select store_status($1) r", [s.id])).rows[0].r;
  const row = async () => (await OW("select * from daily_openings where store_id=$1", [s.id])).rows[0];

  t.ok((await st()).status === "belum", "pagi: belum dibuka");
  t.ok((await err(() => K("select open_today($1, -5)", [s.id]))) !== null, "uang laci minus ditolak");
  t.ok((await K("select open_today($1, 150000) r", [s.id])).rows[0].r.status === "buka", "kasir membuka toko dengan uang laci");
  t.ok((await K("select is_open_today($1) r", [s.id])).rows[0].r === true, "kasir langsung bisa jualan");
  let r = await row();
  t.ok(r.amount_set === false && r.cash === 150000 && r.cash_by === "Kasir 1" && r.opened_by === "Kasir 1" && r.opened_at, "uang laci dari kasir tercatat, rekening menunggu pemilik");
  await OW("update daily_openings set cash=150000, bank=20000, amount_set=true where store_id=$1", [s.id]);
  await K("select open_today($1, 999)", [s.id]);
  r = await row();
  t.ok(r.cash === 150000 && r.amount_set === true && r.opened_by === "Kasir 1", "buka dua kali tidak menimpa uang awal pemilik");
  await K("select close_today($1)", [s.id]);
  t.ok((await K("select open_today($1) r", [s.id])).rows[0].r.status === "tutup", "setelah tutup, Buka toko biasa tidak membuka");
  t.ok((await K("select reopen_today($1) r", [s.id])).rows[0].r.status === "buka", "kasir bisa membuka lagi (022)");
  t.ok((await row()).cash === 150000, "buka lagi tidak mengubah uang awal");
  t.ok((await err(() => K("select * from daily_openings"))) !== null || (await K("select count(*)::int n from daily_openings")).rows[0].n === 0, "kasir tetap tidak bisa melihat angka uang awal");
  // 023: toko dibuka tanpa uang laci (mis. versi lama) -> kasir mengisi sekali
  await OW("delete from daily_openings where store_id=$1", [s.id]);
  await K("select open_today($1)", [s.id]);
  let tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
  t.ok(tc.set === true && tc.laci_set === false, "today_cash: laci belum diisi");
  tc = (await K("select set_opening_cash($1, 80000) r", [s.id])).rows[0].r;
  t.ok(tc.laci_set === true && tc.cash === 80000, "kasir mengisi uang laci susulan");
  t.ok((await err(() => K("select set_opening_cash($1, 1)", [s.id]))) !== null, "kasir tidak bisa mengubah lagi setelah terisi");
  t.ok((await row()).cash_by === "Kasir 1", "pengisi laci tercatat");
  t.ok((await err(() => as(X, true, () => q("select open_today($1)", [s.id])))) !== null, "HP yang tidak tersambung ditolak");
  return t.done();
}

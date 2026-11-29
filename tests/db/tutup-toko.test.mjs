// Uji migrasi 018: tutup toko harian
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("018 tutup toko");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111", X = "a2222222-2222-2222-2222-222222222222";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "018_tutup_toko.sql"], [O, H, X]);
  const { readFileSync } = await import("node:fs"); const { sqlFile } = await import("./harness.mjs");
  await db.exec(readFileSync(sqlFile("018_tutup_toko.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const OW = (sql, p) => as(O, false, () => q(sql, p));
  const st = async () => (await K("select store_status($1) r", [s.id])).rows[0].r;

  t.ok((await st()).status === "belum", "pagi: belum dibuka");
  t.ok((await err(() => K("select close_today($1)", [s.id]))) !== null, "belum dibuka tidak bisa ditutup");
  await OW("insert into daily_openings (store_id, day, cash, bank) values ($1, (now() at time zone 'Asia/Jakarta')::date, 100000, 0)", [s.id]);
  t.ok((await st()).status === "buka" && (await K("select is_open_today($1) r", [s.id])).rows[0].r === true, "uang awal diisi: buka");
  const c = (await K("select close_today($1) r", [s.id])).rows[0].r;
  t.ok(c.status === "tutup" && c.closed_by === "Kasir 1", "HP kasir menutup toko, tercatat Kasir 1");
  t.ok((await K("select is_open_today($1) r", [s.id])).rows[0].r === false, "setelah tutup kasir tidak bisa jualan");
  const c2 = (await OW("select close_today($1) r", [s.id])).rows[0].r;
  t.ok(c2.closed_by === "Kasir 1", "tutup dua kali tidak menimpa siapa yang menutup");
  t.ok((await err(() => K("select reopen_today($1)", [s.id]))) !== null, "kasir tidak bisa membuka lagi");
  await OW("select reopen_today($1)", [s.id]);
  t.ok((await st()).status === "buka", "pemilik membuka lagi");
  await OW("select close_today($1)", [s.id]);
  t.ok((await st()).closed_by === "Pemilik", "pemilik juga bisa menutup");
  t.ok((await err(() => as(X, true, () => q("select store_status($1)", [s.id])))) !== null, "HP yang tidak tersambung ditolak");
  return t.done();
}

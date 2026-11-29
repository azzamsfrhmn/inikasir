// Uji migrasi 014: uang awal harian hanya untuk pemilik, kasir hanya tahu sudah/belum
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("014 uang awal harian");
  const O = "11111111-1111-1111-1111-111111111111", O2 = "22222222-2222-2222-2222-222222222222";
  const H = "a1111111-1111-1111-1111-111111111111", X = "a2222222-2222-2222-2222-222222222222";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql"], [O, O2, H, X]);
  const s = await one(O, false, "select * from create_store('Toko A')");
  await one(O2, false, "select * from create_store('Toko B')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  // isian lama (012) dipindahkan
  await as(O, false, () => q("update stores set opening_cash=150000, opening_bank=900000, opening_date=(now() at time zone 'Asia/Jakarta')::date where id=$1", [s.id]));
  const { readFileSync } = await import("node:fs");
  const { sqlFile } = await import("./harness.mjs");
  await db.exec(readFileSync(sqlFile("014_uang_awal_harian.sql"), "utf8"));
  await db.exec(readFileSync(sqlFile("014_uang_awal_harian.sql"), "utf8"));
  const mv = (await q("select cash, bank from daily_openings where store_id=$1", [s.id])).rows[0];
  const st = (await q("select opening_cash, opening_bank from stores where id=$1", [s.id])).rows[0];
  t.ok(mv && mv.cash === 150000 && mv.bank === 900000 && st.opening_cash === null && st.opening_bank === null, "isian lama pindah, kolom di toko dikosongkan (dijalankan 2x aman)");

  const K = (sql, p) => as(H, true, () => q(sql, p));
  t.ok((await K("select is_open_today($1) r", [s.id])).rows[0].r === true, "kasir tahu toko sudah dibuka hari ini");
  t.ok((await K("select count(*)::int n from daily_openings", [])).rows[0].n === 0, "kasir tidak bisa melihat angka uang awal");
  t.ok((await err(() => K("insert into daily_openings (store_id, day) values ($1, current_date + 1)", [s.id]))) !== null, "kasir tidak bisa mengisi uang awal");
  t.ok((await err(() => as(X, true, () => q("select is_open_today($1)", [s.id])))) !== null, "HP yang tidak tersambung ditolak");
  t.ok((await err(() => as(O2, false, () => q("select count(*) from daily_openings where store_id=$1", [s.id]).then((r) => { if (r.rows[0].count > 0) throw new Error("bocor"); })))) === null, "pemilik toko lain tidak melihat");

  await as(O, false, () => q("delete from daily_openings where store_id=$1", [s.id]));
  t.ok((await K("select is_open_today($1) r", [s.id])).rows[0].r === false, "belum diisi hari ini: kasir menunggu");
  await as(O, false, () => q("insert into daily_openings (store_id, day, cash, bank) values ($1, (now() at time zone 'Asia/Jakarta')::date, 100000, 0) on conflict (store_id, day) do update set cash = excluded.cash", [s.id]));
  t.ok((await K("select is_open_today($1) r", [s.id])).rows[0].r === true, "setelah pemilik mengisi, kasir bisa jualan");
  t.ok((await err(() => as(O, false, () => q("update stores set opening_cash=1 where id=$1", [s.id])))) !== null, "kolom lama di toko tidak bisa diisi lagi");
  return t.done();
}

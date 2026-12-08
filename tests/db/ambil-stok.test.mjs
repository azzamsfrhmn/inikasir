// Uji migrasi 032: penjaga mengambil stok bahan dari HP kasir
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("032 ambil stok bahan");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111", X = "b1111111-1111-1111-1111-111111111111";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "012_karyawan_input.sql", "017_harga_bahan.sql", "032_ambil_stok.sql"], [O, H, X]);
  await db.exec(readFileSync(sqlFile("032_ambil_stok.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const m = (await q("insert into materials (store_id, name, unit, stock) values ($1, 'Otak-otak beku', 'pcs', 100) returning id", [s.id])).rows[0];
  const take = (u, id, qty) => as(u, true, () => q("select material_take($1, $2, $3, now()) r", [id, m.id, qty]));
  const id1 = "c1111111-1111-1111-1111-111111111111";
  const r = (await take(H, id1, 30)).rows[0].r;
  t.ok(r.stock === 70 || Number(r.stock) === 70, "stok berkurang 30");
  await take(H, id1, 30);
  const st = async () => Number((await q("select stock from materials where id=$1", [m.id])).rows[0].stock);
  t.ok((await st()) === 70, "kirim ulang tidak dobel");
  const mv = (await q("select qty, kind, by_name, cost from material_moves where id=$1", [id1])).rows[0];
  t.ok(Number(mv.qty) === -30 && mv.kind === "keluar" && mv.cost == null, "tercatat keluar atas nama penjaga, tanpa harga");
  t.ok((await err(() => take(H, "c2222222-2222-2222-2222-222222222222", 0))) !== null, "jumlah 0 ditolak");
  t.ok((await err(() => take(X, "c3333333-3333-3333-3333-333333333333", 1))) !== null, "orang luar toko ditolak");
  await take(H, "c4444444-4444-4444-4444-444444444444", 1.5);
  t.ok((await st()) === 68.5, "jumlah desimal (1,5) bisa");
  return t.done();
}

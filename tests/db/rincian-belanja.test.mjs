// Uji migrasi 028: rincian belanja per barang (bumbu sambal dll.)
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("028 rincian belanja");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "028_rincian_belanja.sql"], [O, H]);
  await db.exec(readFileSync(sqlFile("028_rincian_belanja.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const OW = (sql, p) => as(O, false, () => q(sql, p));
  const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;

  await K("select record_expense($1,$2,5000,'Es batu','tunai','',now())", [id(1), s.id]);
  t.ok((await OW("select items from cashflow where id=$1", [id(1)])).rows[0].items === null, "belanja tanpa rincian tetap bisa (cara lama)");

  const items = JSON.stringify([{ name: "Bawang merah", qty: 0.5, unit: "kg", price: 15000 }, { name: "Cabai rawit", price: 8000 }]);
  await K("select record_expense($1,$2,23000,'Bahan baku','tunai','',now(),$3::jsonb)", [id(2), s.id, items]);
  const r = (await OW("select items, amount from cashflow where id=$1", [id(2)])).rows[0];
  t.ok(r.items.length === 2 && r.items[0].name === "Bawang merah" && Number(r.items[0].qty) === 0.5 && r.items[1].price === 8000 && !("qty" in r.items[1]), "rincian tersimpan");
  t.ok((await err(() => K("select record_expense($1,$2,20000,'Bahan baku','tunai','',now(),$3::jsonb)", [id(3), s.id, items]))) !== null, "jumlah rincian harus sama dengan nominal");
  t.ok((await err(() => K("select record_expense($1,$2,1000,'Bahan baku','tunai','',now(),$3::jsonb)", [id(4), s.id, JSON.stringify([{ name: " ", price: 1000 }])]))) !== null, "nama barang wajib diisi");
  t.ok((await err(() => K("select record_expense($1,$2,1000,'Bahan baku','tunai','',now(),$3::jsonb)", [id(5), s.id, JSON.stringify([{ name: "X", price: "abc" }])]))) !== null, "harga aneh ditolak");
  await K("select record_expense($1,$2,23000,'Bahan baku','tunai','',now(),$3::jsonb)", [id(2), s.id, items]);
  t.ok((await OW("select count(*)::int n from cashflow where store_id=$1", [s.id])).rows[0].n === 2, "kirim ulang (offline) tidak dobel");
  return t.done();
}

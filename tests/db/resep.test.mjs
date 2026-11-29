// Uji migrasi 016: produk terhubung dengan bahan (resep)
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("016 resep: penjualan mengurangi bahan");
  const O = "11111111-1111-1111-1111-111111111111", O2 = "22222222-2222-2222-2222-222222222222", H = "a1111111-1111-1111-1111-111111111111";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "016_resep_bahan.sql"], [O, O2, H]);
  const { readFileSync } = await import("node:fs"); const { sqlFile } = await import("./harness.mjs");
  await db.exec(readFileSync(sqlFile("016_resep_bahan.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  const s2 = await one(O2, false, "select * from create_store('Toko B')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const OW = (sql, p) => as(O, false, () => q(sql, p));
  const p = (await OW("insert into products (store_id,name,price) values ($1,'Otak-otak ikan',2000) returning id", [s.id])).rows[0].id;
  const p2 = (await OW("insert into products (store_id,name,price) values ($1,'Es teh',3000) returning id", [s.id])).rows[0].id;
  const ikan = (await OW("insert into materials (store_id,name,unit) values ($1,'Ikan','kg') returning id", [s.id])).rows[0].id;
  const sagu = (await OW("insert into materials (store_id,name,unit) values ($1,'Sagu','kg') returning id", [s.id])).rows[0].id;
  const lain = (await as(O2, false, () => q("insert into materials (store_id,name,unit) values ($1,'Gula','kg') returning id", [s2.id]))).rows[0].id;
  await OW("select material_change($1,'koreksi',5,'')", [ikan]);
  await OW("select material_change($1,'koreksi',2,'')", [sagu]);
  await OW("insert into product_materials (product_id,material_id,store_id,qty) values ($1,$2,$4,0.05),($1,$3,$4,0.02)", [p, ikan, sagu, s.id]);
  t.ok((await err(() => OW("insert into product_materials (product_id,material_id,store_id,qty) values ($1,$2,$3,1)", [p2, lain, s.id]))) !== null, "bahan toko lain tidak bisa dipakai");
  t.ok((await err(() => as(H, true, () => q("insert into product_materials (product_id,material_id,store_id,qty) values ($1,$2,$3,1)", [p2, ikan, s.id])))) !== null, "kasir tidak bisa mengubah resep");

  const sale = (id, items) => as(H, true, () => q(`select record_sale($1,$2,$3::jsonb,'tunai',0,now())`, [id, s.id, JSON.stringify(items)]));
  const T1 = "d1000000-0000-0000-0000-000000000000";
  await sale(T1, [{ product_id: p, name: "Otak-otak ikan", price: 2000, qty: 10 }, { product_id: p2, name: "Es teh", price: 3000, qty: 2 }]);
  await sale(T1, [{ product_id: p, name: "Otak-otak ikan", price: 2000, qty: 10 }]);   // kirim ulang
  const st = async () => Object.fromEntries((await q("select name, stock::float s from materials where store_id=$1", [s.id])).rows.map((r) => [r.name, r.s]));
  let m = await st();
  t.ok(m.Ikan === 4.5 && m.Sagu === 1.8, `jual 10 otak-otak: ikan ${m.Ikan} kg, sagu ${m.Sagu} kg; kirim ulang tidak dobel`);
  const mv = (await q("select note, by_name, qty::float q from material_moves where tx_id=$1 order by name", [T1])).rows;
  t.ok(mv.length === 2 && mv[0].note.startsWith("Terjual") && mv[0].by_name === "Kasir 1", "riwayat bahan mencatat terjual & nama HP");
  await sale("d2000000-0000-0000-0000-000000000000", [{ product_id: p, name: "Otak-otak ikan", price: 2000, qty: 100 }]);
  m = await st();
  t.ok(m.Ikan === -0.5, `bahan boleh minus, penjualan tetap masuk (${m.Ikan})`);
  await OW("update transactions set voided=true, voided_at=now() where id=$1", [T1]);
  m = await st();
  t.ok(m.Ikan === 0 && Math.abs(m.Sagu - 0) < 1e-9, `batal transaksi mengembalikan bahan (ikan ${m.Ikan}, sagu ${m.Sagu})`);
  await OW("update transactions set voided=true where id=$1", [T1]);
  t.ok((await st()).Ikan === 0, "membatalkan dua kali tidak menambah dobel");
  await OW("delete from product_materials where product_id=$1 and material_id=$2", [p, sagu]);
  await sale("d3000000-0000-0000-0000-000000000000", [{ product_id: p, name: "Otak-otak ikan", price: 2000, qty: 1 }]);
  m = await st();
  t.ok(Math.abs(m.Ikan + 0.05) < 1e-9 && Math.abs(m.Sagu) < 1e-9, "resep diubah: hanya bahan yang tersisa yang berkurang");
  const r = (await OW("select reset_period($1,'today') r", [s.id])).rows[0].r;
  m = await st();
  t.ok(m.Ikan === 0 && m.Sagu === 0 && r.transactions === 3, "hapus data hari ini: stok bahan kembali");
  return t.done();
}

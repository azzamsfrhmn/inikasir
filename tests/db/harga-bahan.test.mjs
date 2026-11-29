// Uji migrasi 017: belanja bahan sekaligus tambah stok, harga tercatat
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("017 harga bahan");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const { db, q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "017_harga_bahan.sql"], [O, H]);
  const { readFileSync } = await import("node:fs"); const { sqlFile } = await import("./harness.mjs");
  await db.exec(readFileSync(sqlFile("017_harga_bahan.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const m = (await as(O, false, () => q("insert into materials (store_id,name,unit) values ($1,'Ikan','kg') returning id", [s.id]))).rows[0].id;
  const K = (sql, p) => as(H, true, () => q(sql, p));
  await K("select material_add('f1000000-0000-0000-0000-000000000000',$1,2,'belanja',now(),120000)", [m]);
  await K("select material_add('f1000000-0000-0000-0000-000000000000',$1,2,'belanja',now(),120000)", [m]);
  const r = (await q("select qty::float q, cost from material_moves where material_id=$1", [m])).rows;
  t.ok(r.length === 1 && r[0].q === 2 && r[0].cost === 120000, "kasir tambah 2 kg ikan seharga Rp120.000, kirim ulang tidak dobel");
  await K("select material_add('f2000000-0000-0000-0000-000000000000',$1,1,'',now())", [m]);
  t.ok((await q("select cost from material_moves where id='f2000000-0000-0000-0000-000000000000'")).rows[0].cost === null, "tanpa harga (aplikasi lama) tetap bisa");
  t.ok((await err(() => K("select material_add('f3000000-0000-0000-0000-000000000000',$1,1,'',now(),-5)", [m]))) !== null, "harga minus ditolak");
  t.ok((await q("select stock::float s from materials where id=$1", [m])).rows[0].s === 3, "stok bahan bertambah 3 kg");
  return t.done();
}

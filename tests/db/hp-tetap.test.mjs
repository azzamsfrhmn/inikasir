// Uji migrasi 013: login ulang tidak menambah "Kasir N" baru
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("013 HP tetap memakai namanya");
  const O = "11111111-1111-1111-1111-111111111111";
  const A = "a1111111-1111-1111-1111-111111111111", B = "a2222222-2222-2222-2222-222222222222",
    C = "a3333333-3333-3333-3333-333333333333", D = "a4444444-4444-4444-4444-444444444444", E = "a5555555-5555-5555-5555-555555555555";
  const { q, as, one } = await setup(["007_nama_hp.sql", "013_hp_tetap.sql"], [O, A, B, C, D, E]);
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  const join = (u, extra = "") => one(u, true, `select join_store($1,$2,''${extra}) r`, [s.join_code, "1234"]).then((x) => x.r);
  const names = async () => (await q("select device_name n from store_members where store_id=$1 and role='kasir' order by 1", [s.id])).rows.map((x) => x.n);

  let r = await join(A, ",'kunci-1'");
  t.ok(r.ok && r.device_name === "Kasir 1", "HP pertama jadi Kasir 1 tanpa ditanya");
  r = await join(B, ",'kunci-1'");
  t.ok(r.ok && r.device_name === "Kasir 1" && (await names()).length === 1, "HP yang sama login ulang (sesi baru) tetap Kasir 1, tidak bertambah");
  t.ok((await q("select count(*)::int n from store_members where user_id=$1", [A])).rows[0].n === 0, "sesi lama HP itu tidak lagi tersambung");
  r = await join(C, ",'kunci-2'");
  t.ok(!r.ok && r.choose && r.choose.length === 1 && r.choose[0].name === "Kasir 1", "HP tidak dikenal ditanya dulu: HP ini yang mana");
  t.ok((await names()).length === 1, "selama belum memilih, tidak ada HP baru");
  r = await join(C, `,'kunci-2',null,true`);
  t.ok(r.ok && r.device_name === "Kasir 2", "pilih HP baru: jadi Kasir 2");
  r = await join(D, `,'kunci-3','${C}'::uuid`);
  t.ok(r.ok && r.device_name === "Kasir 2" && (await names()).join() === "Kasir 1,Kasir 2", "pilih nama yang ada: ambil alih Kasir 2, jumlah tetap 2");
  r = await join(D, ",'kunci-3'");
  t.ok(r.ok && r.device_name === "Kasir 2", "sambung ulang dengan sesi yang sama tetap Kasir 2");
  r = await one(E, true, "select join_store($1,'9999','','kunci-9') r", [s.join_code]).then((x) => x.r);
  t.ok(!r.ok && !r.choose, "PIN salah tidak memperlihatkan daftar HP");
  r = await join(E);
  t.ok(r.ok && r.device_name === "Kasir 3", "aplikasi lama (tanpa kunci) tetap bisa sambung seperti dulu");
  return t.done();
}

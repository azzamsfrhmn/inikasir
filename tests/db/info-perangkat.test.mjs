// Uji migrasi 019: info perangkat HP kasir
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("019 info perangkat");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111", H2 = "a2222222-2222-2222-2222-222222222222";
  const { q, as, one, err } = await setup(["007_nama_hp.sql", "019_info_perangkat.sql"], [O, H, H2]);
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  await one(H2, true, "select join_store($1,'1234','') r", [s.join_code]);
  await as(H, true, () => q("select set_device_info($1,$2)", [s.id, "Redmi Note 8 · Android 11 · Chrome"]));
  const r = (await as(O, false, () => q("select device_name, device_info from store_members where store_id=$1 and role='kasir' order by device_name", [s.id]))).rows;
  t.ok(r[0].device_info === "Redmi Note 8 · Android 11 · Chrome" && r[1].device_info === "", "HP kasir mengisi info perangkatnya sendiri, pemilik bisa melihat");
  await as(H, true, () => q("select set_device_info($1,$2)", [s.id, "x".repeat(200)]));
  t.ok((await q("select length(device_info) n from store_members where user_id=$1", [H])).rows[0].n === 80, "dipotong 80 huruf");
  t.ok((await err(() => as("33333333-3333-3333-3333-333333333333", true, () => q("select set_device_info($1,'x')", [s.id])))) !== null, "HP yang tidak tersambung ditolak");
  return t.done();
}

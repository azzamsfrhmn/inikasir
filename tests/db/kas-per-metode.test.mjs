// Uji migrasi 029: today_cash mengirim total per metode bayar tambahan
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("029 kas per metode di HP kasir");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const M = ["003_stok_hpp.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql", "018_tutup_toko.sql",
    "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "023_kasir_isi_laci_nanti.sql", "025_tutup_hitung_uang.sql", "026_metode_bayar.sql", "029_kas_per_metode.sql"];
  const { db, q, as, one } = await setup(M, [O, H]);
  await db.exec(readFileSync(sqlFile("029_kas_per_metode.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const p = await one(O, false, "insert into products (store_id, name, price) values ($1, 'Otak-otak', 10000) returning id", [s.id]);
  await as(O, false, () => q(`update stores set pay_methods = '[{"id":"m_grab01","name":"GrabFood"},{"id":"m_gofd01","name":"GoFood"}]' where id=$1`, [s.id]));
  await K("select open_today($1, 100000)", [s.id]);
  let tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
  t.ok(JSON.stringify(tc.by_method) === "{}", "belum ada penjualan: by_method kosong");
  const items = JSON.stringify([{ product_id: p.id, qty: 1 }]);
  const sale = (m) => K("select record_sale(gen_random_uuid(), $1, $2::jsonb, $3, null, now()) r", [s.id, items, m]);
  await sale("m_grab01"); await sale("m_grab01"); await sale("m_gofd01"); await K("select record_sale(gen_random_uuid(), $1, $2::jsonb, 'tunai', 10000, now())", [s.id, items]);
  tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
  t.ok(tc.by_method.m_grab01 === 20000 && tc.by_method.m_gofd01 === 10000, "GrabFood dan GoFood terpisah");
  t.ok(!("tunai" in tc.by_method) && tc.cash === 110000, "tunai tetap di laci, tidak di by_method");
  return t.done();
}

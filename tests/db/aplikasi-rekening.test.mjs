// Uji migrasi 033: penjualan GrabFood dll. dihitung masuk rekening, bukan laci
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("033 GrabFood dll. masuk rekening");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  const M = ["003_stok_hpp.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql", "018_tutup_toko.sql",
    "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "023_kasir_isi_laci_nanti.sql", "025_tutup_hitung_uang.sql", "026_metode_bayar.sql",
    "029_kas_per_metode.sql", "030_laci_wajib_kasir.sql", "031_sisa_makanan.sql", "033_aplikasi_ke_rekening.sql"];
  const { db, q, as, one } = await setup(M, [O, H]);
  await db.exec(readFileSync(sqlFile("033_aplikasi_ke_rekening.sql"), "utf8"));   // aman dijalankan ulang
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const p = await one(O, false, "insert into products (store_id, name, price) values ($1, 'Otak-otak', 10000) returning id", [s.id]);
  await as(O, false, () => q(`update stores set pay_methods = '[{"id":"m_grab01","name":"GrabFood"}]' where id=$1`, [s.id]));
  await K("select open_today($1, 150000)", [s.id]);
  const items = JSON.stringify([{ product_id: p.id, qty: 1 }]);
  await K("select record_sale(gen_random_uuid(), $1, $2::jsonb, 'm_grab01', null, now())", [s.id, items]);
  await K("select record_sale(gen_random_uuid(), $1, $2::jsonb, 'qris', null, now())", [s.id, items]);
  await K("select record_sale(gen_random_uuid(), $1, $2::jsonb, 'tunai', 10000, now())", [s.id, items]);
  const tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
  t.ok(tc.cash === 160000, "laci hanya awal + tunai");
  t.ok(tc.bank === 20000 && tc.bank_in === 20000, "rekening = QRIS + GrabFood");
  t.ok(tc.by_method.m_grab01 === 10000, "GrabFood tetap terlihat terpisah");
  await K("select close_today($1, 160000, 20000, '', '[]'::jsonb)", [s.id]);
  const o = (await q("select exp_cash, exp_bank from daily_openings where store_id=$1", [s.id])).rows[0];
  t.ok(o.exp_cash === 160000 && o.exp_bank === 20000, "tutup toko pas tanpa catatan selisih");
  return t.done();
}

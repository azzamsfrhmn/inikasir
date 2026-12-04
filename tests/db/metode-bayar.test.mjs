// Uji migrasi 026: metode pembayaran tambahan (GrabFood, ShopeeFood, ...)
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("026 metode bayar tambahan");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111";
  for (const withShift of [false, true]) {
    const M = [...(withShift ? ["002_karyawan_shift.sql"] : []), "003_stok_hpp.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql",
      "018_tutup_toko.sql", "020_kasir_buka_toko.sql", "021_kasir_isi_laci.sql", "023_kasir_isi_laci_nanti.sql", "025_tutup_hitung_uang.sql", "026_metode_bayar.sql"];
    const tag = withShift ? " (+002)" : "";
    const { db, q, as, one, err } = await setup(M, [O, H]);
    await db.exec(readFileSync(sqlFile("026_metode_bayar.sql"), "utf8"));   // aman dijalankan ulang
    const s = await one(O, false, "select * from create_store('Toko A')");
    await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
    await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
    const K = (sql, p) => as(H, true, () => q(sql, p));
    const OW = (sql, p) => as(O, false, () => q(sql, p));
    const p = await one(O, false, "insert into products (store_id, name, price) values ($1, 'Otak-otak', 2000) returning id", [s.id]);
    const items = JSON.stringify([{ product_id: p.id, qty: 5 }]);
    const sale = (m, paid) => K("select record_sale(gen_random_uuid(), $1, $2::jsonb, $3, $4, now()) r", [s.id, items, m, paid]);

    t.ok((await err(() => sale("m_grab", 10000))) !== null, "metode yang belum dibuat ditolak" + tag);
    t.ok((await err(() => K("update stores set pay_methods = '[{\"id\":\"m_x\",\"name\":\"X\"}]' where id=$1", [s.id]))) !== null
      || (await OW("select pay_methods from stores where id=$1", [s.id])).rows[0].pay_methods.length === 0, "kasir tidak bisa mengubah metode" + tag);
    await OW(`update stores set pay_methods = '[{"id":"m_grab","name":"GrabFood"},{"id":"m_shopee","name":"ShopeeFood","off":true}]' where id=$1`, [s.id]);

    await K("select open_today($1, 100000)", [s.id]);
    const r1 = (await sale("m_grab", 50000)).rows[0].r;
    const tx = (await OW("select method, paid, change, total from transactions where id=$1", [r1.id])).rows[0];
    t.ok(tx.method === "m_grab" && tx.paid === 10000 && tx.change === 0, "penjualan GrabFood tersimpan, dibayar pas tanpa kembalian" + tag);
    t.ok((await sale("m_shopee", null)).rows[0].r.no, "metode yang dimatikan tetap diterima (penjualan offline tertunda)" + tag);
    await sale("tunai", 20000); await sale("qris", null);
    const tc = (await K("select today_cash($1) r", [s.id])).rows[0].r;
    t.ok(tc.cash === 110000 && tc.bank_in === 10000, "GrabFood/ShopeeFood tidak masuk hitungan laci & QRIS" + tag);
    t.ok((await err(() => db.query("insert into transactions (id, store_id, no, items, total, method, paid, change) values (gen_random_uuid(), $1, 'X', '[]', 1, 'gopay!', 1, 0)", [s.id]))) !== null,
      "isi metode aneh ditolak tabel" + tag);
    t.ok((await err(() => OW("update stores set pay_methods = '{}' where id=$1", [s.id]))) !== null, "format daftar metode dijaga" + tag);
  }
  return t.done();
}

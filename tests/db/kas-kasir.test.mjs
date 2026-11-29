// Uji migrasi 015: HP kasir melihat uang di laci & rekening hari ini
import { setup, reporter } from "./harness.mjs";

export default async function () {
  const t = reporter("015 kas hari ini di HP kasir");
  const O = "11111111-1111-1111-1111-111111111111", H = "a1111111-1111-1111-1111-111111111111", X = "a2222222-2222-2222-2222-222222222222";
  const { q, as, one, err } = await setup(["003_stok_hpp.sql", "007_nama_hp.sql", "011_reset_periode.sql", "012_karyawan_input.sql", "014_uang_awal_harian.sql", "015_kas_di_kasir.sql"], [O, H, X]);
  const s = await one(O, false, "select * from create_store('Toko A')");
  await as(O, false, () => q("select set_kasir_pin($1,'1234')", [s.id]));
  await one(H, true, "select join_store($1,'1234','') r", [s.join_code]);
  const K = (sql, p) => as(H, true, () => q(sql, p));
  const cash = async () => (await K("select today_cash($1) r", [s.id])).rows[0].r;

  let r = await cash();
  t.ok(r.set === false && r.cash === 0 && r.bank === 0, "belum ada uang awal: nol");
  await as(O, false, () => q("insert into daily_openings (store_id, day, cash, bank) values ($1, (now() at time zone 'Asia/Jakarta')::date, 100000, 500000)", [s.id]));
  await K(`select record_sale('d1000000-0000-0000-0000-000000000000',$1,'[{"product_id":null,"name":"A","price":20000,"qty":1}]','tunai',20000,now())`, [s.id]);
  await K(`select record_sale('d2000000-0000-0000-0000-000000000000',$1,'[{"product_id":null,"name":"A","price":30000,"qty":1}]','qris',30000,now())`, [s.id]);
  await K("select record_expense('e1000000-0000-0000-0000-000000000000',$1,15000,'Es batu','tunai','',now())", [s.id]);
  await K("select record_expense('e2000000-0000-0000-0000-000000000000',$1,40000,'Bahan','bank','',now())", [s.id]);
  r = await cash();
  t.ok(r.set && r.cash === 105000 && r.bank === 490000, `laci ${r.cash} & rekening ${r.bank} benar`);
  await q("update transactions set voided = true where id='d1000000-0000-0000-0000-000000000000'");
  r = await cash();
  t.ok(r.cash === 85000, "penjualan yang dibatalkan tidak dihitung");
  t.ok((await err(() => as(X, true, () => q("select today_cash($1)", [s.id])))) !== null, "HP yang tidak tersambung ditolak");
  t.ok((await K("select count(*)::int n from daily_openings", [])).rows[0].n === 0, "kasir tetap tidak bisa membaca tabel uang awal");
  return t.done();
}

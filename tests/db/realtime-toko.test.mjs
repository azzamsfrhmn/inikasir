// Uji migrasi 027: tabel stores masuk publikasi realtime, aman dijalankan ulang
import { setup, reporter, sqlFile } from "./harness.mjs";
import { readFileSync } from "node:fs";

export default async function () {
  const t = reporter("027 realtime pengaturan toko");
  const { db, q } = await setup(["008_realtime.sql", "027_realtime_toko.sql"]);
  await db.exec(readFileSync(sqlFile("027_realtime_toko.sql"), "utf8"));   // aman dijalankan ulang
  const n = (await q("select string_agg(tablename, ',' order by tablename) n from pg_publication_tables where pubname='supabase_realtime'")).rows[0].n;
  t.ok(n.split(",").includes("stores"), "stores ikut realtime");
  t.ok(n.split(",").includes("products"), "tabel realtime lama tetap ada");
  return t.done();
}

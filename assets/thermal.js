/* ---------- Cetak struk ke printer thermal ----------
   Tiga cara, dipilih di HP kasir (disimpan di HP itu saja):
   - "bt"     : langsung ke printer Bluetooth (BLE) lewat Chrome Android, tanpa aplikasi lain.
   - "rawbt"  : lewat aplikasi RawBT, untuk printer Bluetooth lama yang tidak muncul di "bt".
   - "system" : dialog cetak bawaan HP / laptop (printer USB, Wi-Fi, layanan cetak pabrikan).
   Struk dikirim sebagai perintah ESC/POS (standar printer thermal 58 mm & 80 mm). */
const Thermal = (() => {
  const KEY = "inikasir-printer";
  // layanan BLE yang umum dipakai printer thermal murah (PT-210, MPT-II, Goojprt, Xprinter, EPPOS, dll.)
  const SERVICES = [
    "000018f0-0000-1000-8000-00805f9b34fb", "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
    "49535343-fe7d-4ae5-8fa9-9fafd205e455", "0000ff00-0000-1000-8000-00805f9b34fb",
    "0000fee7-0000-1000-8000-00805f9b34fb", "0000ae30-0000-1000-8000-00805f9b34fb",
    "0000ffe0-0000-1000-8000-00805f9b34fb", "0000af30-0000-1000-8000-00805f9b34fb",
  ];
  const hasBt = () => !!(navigator.bluetooth && navigator.bluetooth.requestDevice);
  const isAndroid = () => /Android/i.test(navigator.userAgent);
  const defMode = () => (hasBt() ? "bt" : isAndroid() ? "rawbt" : "system");
  function get() {
    let c = {}; try { c = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
    return { mode: c.mode || defMode(), auto: !!c.auto, name: c.name || "", id: c.id || "" };
  }
  function set(patch) { localStorage.setItem(KEY, JSON.stringify({ ...get(), ...patch })); }

  /* ---------- Susun perintah ESC/POS ---------- */
  // printer thermal hanya paham huruf ASCII: buang tanda baca khusus & aksen
  const ascii = (t) => String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[−–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/·/g, "-").replace(/[^\x20-\x7e\n]/g, "");
  const num = (n) => Math.round(n || 0).toLocaleString("id-ID");
  function wrap(text, w) {
    const out = [];
    ascii(text).split("\n").forEach((para) => {
      let line = "";
      para.split(/ +/).forEach((word) => {
        while (word.length > w) { if (line) { out.push(line); line = ""; } out.push(word.slice(0, w)); word = word.slice(w); }
        if (!word) return;
        if (!line) line = word; else if (line.length + 1 + word.length <= w) line += " " + word; else { out.push(line); line = word; }
      });
      out.push(line);
    });
    return out;
  }
  const lr = (a, b, w) => { a = ascii(a); b = ascii(b); const sp = w - a.length - b.length; return sp >= 1 ? a + " ".repeat(sp) + b : a.slice(0, Math.max(0, w - b.length - 1)) + " " + b; };

  class Buf {
    constructor() { this.b = []; }
    raw(...xs) { xs.forEach((x) => (Array.isArray(x) || x instanceof Uint8Array ? this.b.push(...x) : this.b.push(x))); return this; }
    text(t) { for (const ch of ascii(t)) this.b.push(ch.charCodeAt(0)); return this; }
    line(t = "") { return this.text(t).raw(10); }
    align(a) { return this.raw(0x1b, 0x61, a === "c" ? 1 : a === "r" ? 2 : 0); }
    bold(on) { return this.raw(0x1b, 0x45, on ? 1 : 0); }
    size(h2) { return this.raw(0x1d, 0x21, h2 ? 0x01 : 0x00); }   // tinggi 2x, lebar tetap (kolom tidak berkurang)
    bytes() { return new Uint8Array(this.b); }
  }

  // logo (data URL) -> gambar hitam-putih untuk perintah GS v 0
  async function raster(src, maxW) {
    const img = new Image(); img.src = src;
    await img.decode();
    let w = Math.min(maxW, img.naturalWidth), h = Math.round(img.naturalHeight * (w / img.naturalWidth));
    if (h > 160) { w = Math.round(w * (160 / h)); h = 160; }
    w = Math.max(8, Math.ceil(w / 8) * 8);
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    const bw = w / 8, out = new Uint8Array(bw * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {     // dithering Floyd–Steinberg supaya gradasi tetap terbaca
      const i = y * w + x, old = lum[i], v = old < 128 ? 0 : 255, err = old - v;
      if (!v) out[y * bw + (x >> 3)] |= 0x80 >> (x & 7);
      if (x + 1 < w) lum[i + 1] += err * 7 / 16;
      if (y + 1 < h) { if (x) lum[i + w - 1] += err * 3 / 16; lum[i + w] += err * 5 / 16; if (x + 1 < w) lum[i + w + 1] += err / 16; }
    }
    return [0x1d, 0x76, 0x30, 0, bw & 255, bw >> 8, h & 255, h >> 8, ...out];
  }

  // shop & tx sama dengan receiptHTML di common.js
  async function build(shop, tx) {
    const o = receiptOpts(shop), W = o.paper === "80" ? 48 : 32, hr = "-".repeat(W), p = new Buf();
    p.raw(0x1b, 0x40).align("c");
    if (o.logo) { try { p.raw(await raster(o.logo, o.paper === "80" ? 384 : 256)).line(); } catch (e) { /* logo gagal dibaca: lewati */ } }
    // nama toko: huruf besar (2x lebar & tinggi) kalau muat dalam 2 baris, kalau tidak cukup tebal
    const big = wrap(shop.name, W / 2);
    if (big.length <= 2) { p.bold(1).raw(0x1d, 0x21, 0x11); big.forEach((l) => p.line(l)); p.raw(0x1d, 0x21, 0).bold(0); }
    else { p.bold(1); wrap(shop.name, W).forEach((l) => p.line(l)); p.bold(0); }
    if (o.address && shop.address) wrap(shop.address, W).forEach((l) => p.line(l));
    if (o.phone && shop.phone) p.line("WA " + shop.phone);
    if (o.header) wrap(o.header, W).forEach((l) => p.line(l));
    const dbl = "=".repeat(W), d = new Date(tx.time), two = (n) => String(n).padStart(2, "0");
    const kv = (k, v) => p.line(`${k.padEnd(8)}: ${ascii(v)}`.slice(0, W));
    p.align("l").line(dbl);
    if (o.no) kv("No", tx.no || "menyusul");
    kv("Tanggal", `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${fmtTime(tx.time)}`);
    if (o.cashier && tx.employee_name) kv("Kasir", tx.employee_name);
    p.line(hr);
    tx.items.forEach((i) => { wrap(i.name, W).forEach((l) => p.line(l)); p.line(lr(`  ${i.qty} x ${num(i.price)}`, num(i.qty * i.price), W)); });
    p.line(hr);
    const qty = tx.items.reduce((s, i) => s + i.qty, 0);
    // bagian total diberi jarak antarbaris lebih lega (ESC 3 n) dan jeda setelah TOTAL (ESC J n)
    p.raw(0x1b, 0x4a, 8).raw(0x1b, 0x33, 48);
    p.bold(1).line(lr(`TOTAL (${qty} item)`, "Rp" + num(tx.total), W)).bold(0);
    p.raw(0x1b, 0x4a, 10);
    p.line(lr(`Bayar (${tx.method === "qris" ? "QRIS" : "Tunai"})`, "Rp" + num(tx.paid), W));
    if (tx.method === "tunai") p.line(lr("Kembali", "Rp" + num(tx.change), W));
    p.raw(0x1b, 0x32);   // kembali ke jarak baris normal
    if (tx.voided) p.line(hr).align("c").bold(1).line("*** DIBATALKAN ***").bold(0).align("l");
    p.line(dbl).align("c");
    wrap(o.footer, W).forEach((l) => p.line(l));
    p.raw(0x1b, 0x64, 3).raw(0x1d, 0x56, 0x42, 0x00);   // maju kertas lalu potong (printer tanpa pemotong mengabaikannya)
    return p.bytes();
  }

  /* ---------- Bluetooth langsung (Web Bluetooth) ---------- */
  let dev = null, chr = null;
  async function findChar(server) {
    const svcs = await server.getPrimaryServices();
    for (const s of svcs) {
      for (const c of await s.getCharacteristics()) if (c.properties.writeWithoutResponse || c.properties.write) return c;
    }
    throw new Error("Printer tersambung tapi tidak menerima data. Coba cara RawBT.");
  }
  async function connect(d) {
    if (dev && dev !== d) { try { dev.gatt.disconnect(); } catch (e) {} }
    dev = d; chr = null;
    if (!d._ik) { d._ik = 1; d.addEventListener("gattserverdisconnected", () => { if (dev === d) chr = null; }); }
    chr = await findChar(await d.gatt.connect());
    set({ name: d.name || "Printer", id: d.id });
    return d;
  }
  async function choose() {
    const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    return connect(d);
  }
  async function ensure() {
    if (chr && dev && dev.gatt.connected) return;
    if (dev) { try { await connect(dev); return; } catch (e) {} }
    const c = get();
    if (c.id && navigator.bluetooth.getDevices) {        // izin tersimpan dari pemakaian sebelumnya
      try { const d = (await navigator.bluetooth.getDevices()).find((x) => x.id === c.id); if (d) { await connect(d); return; } } catch (e) {}
    }
    await choose();
  }
  async function sendBt(data) {
    await ensure();
    const noResp = !!chr.properties.writeWithoutResponse && chr.writeValueWithoutResponse;
    const size = noResp ? 100 : 180;
    for (let i = 0; i < data.length; i += size) {
      const part = data.slice(i, i + size);
      if (noResp) { await chr.writeValueWithoutResponse(part); await new Promise((r) => setTimeout(r, 25)); }
      else await (chr.writeValueWithResponse ? chr.writeValueWithResponse(part) : chr.writeValue(part));
    }
  }

  /* ---------- RawBT ---------- */
  function sendRawbt(data) {
    let s = ""; for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
    location.href = "intent:base64," + btoa(s) + "#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;";
  }

  function friendly(e) {
    const m = (e && (e.message || e.name)) || "";
    if (/adapter|Bluetooth is (turned )?off|NotAvailable/i.test(m)) return "Bluetooth HP mati. Nyalakan Bluetooth lalu coba lagi.";
    if ((e && e.name === "NotFoundError") || /cancel/i.test(m)) return "";   // pengguna menutup daftar printer
    if (e && e.name === "SecurityError") return "Izin Bluetooth ditolak. Izinkan Bluetooth untuk Chrome lalu coba lagi.";
    if (/GATT|connect|Connection/i.test(m)) return "Printer tidak tersambung. Pastikan printer menyala dan dekat HP, lalu coba lagi.";
    return m || "Gagal mencetak";
  }

  // cetak struk; mengembalikan true kalau terkirim
  async function print(shop, tx) {
    const c = get();
    if (c.mode === "system") { window.print(); return true; }
    try {
      const data = await build(shop, tx);
      if (c.mode === "rawbt") { sendRawbt(data); return true; }
      if (!hasBt()) throw new Error("HP/browser ini tidak mendukung Bluetooth langsung. Pilih cara RawBT atau dialog cetak di Atur printer.");
      await sendBt(data);
      return true;
    } catch (e) {
      const msg = friendly(e); if (msg) toast(msg);
      return false;
    }
  }
  function forget() {
    if (dev) { try { dev.gatt.disconnect(); } catch (e) {} if (dev.forget) dev.forget().catch(() => {}); }
    dev = null; chr = null; set({ name: "", id: "" });
  }
  const connected = () => !!(dev && dev.gatt.connected && chr);

  return { get, set, print, build, choose: async () => { try { await choose(); return true; } catch (e) { const m = friendly(e); if (m) toast(m); return false; } }, forget, connected, hasBt, isAndroid };
})();

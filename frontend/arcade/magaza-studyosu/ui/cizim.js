// Pixel-art çizim: mağaza içi (karo 16 px) ve şehir haritası. Hepsi kodla üretilir; dış görsel yok.
import { KATEGORILER } from '../engine/config.js';

const T = 16;
const TEN = ['#f5d0b5', '#e8b896', '#d49a6a', '#a86b45', '#6e4630'];
const SAC = ['#2b1d16', '#5a3a22', '#8b5a2b', '#d9a441', '#1a1a1a', '#b5542e', '#7a7a7a'];
const GIYSI = ['#e07a5f', '#3d5a80', '#81b29a', '#f2cc8f', '#c75b9b', '#6d597a', '#457b9d', '#e9c46a', '#2a9d8f', '#d62828'];
const MARKA = '#f4b860';

function rnd(i) { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); }

// ---------- statik katman ----------
function statikCiz(m) {
  const y = m.yerlesim;
  const cv = document.createElement('canvas'); cv.width = y.W * T; cv.height = y.H * T;
  const c = cv.getContext('2d');
  // zemin: açık meşe parke
  for (let ty = 0; ty < y.H; ty++) for (let tx = 0; tx < y.W; tx++) {
    const v = rnd(tx * 31 + ty * 7);
    c.fillStyle = (tx + ty) % 2 ? '#d9c4a0' : '#d2bb95';
    c.fillRect(tx * T, ty * T, T, T);
    c.fillStyle = 'rgba(120,90,50,0.10)'; c.fillRect(tx * T, ty * T + 7, T, 1);
    if (v > 0.85) { c.fillStyle = 'rgba(120,90,50,0.18)'; c.fillRect(tx * T + 3, ty * T + 3, 2, 1); }
  }
  // halı yolu (kapıdan içeri)
  c.fillStyle = '#b8574a'; c.fillRect((y.kapi.x - 1) * T + 4, (y.H - 5) * T, T * 3 - 8, T * 4);
  c.fillStyle = '#c96a5b'; c.fillRect((y.kapi.x - 1) * T + 6, (y.H - 5) * T + 2, T * 3 - 12, T * 4 - 4);
  // duvarlar
  c.fillStyle = '#3b3f4a'; c.fillRect(0, 0, y.W * T, 6); c.fillRect(0, 0, 4, y.H * T); c.fillRect(y.W * T - 4, 0, 4, y.H * T);
  c.fillStyle = '#4a5060'; c.fillRect(0, 6, y.W * T, 4);
  // ön cephe cam + kapı
  c.fillStyle = '#2f3440'; c.fillRect(0, (y.H - 1) * T + 8, y.W * T, 8);
  c.fillStyle = '#9fd3e6'; c.fillRect(4, (y.H - 1) * T + 9, y.W * T - 8, 5);
  c.fillStyle = '#d9c4a0'; c.fillRect((y.kapi.x - 1) * T, (y.H - 1) * T + 8, T * 3, 8);
  c.fillStyle = '#6b7280'; c.fillRect((y.kapi.x - 1) * T, (y.H - 1) * T + 8, 2, 8); c.fillRect((y.kapi.x + 2) * T - 2, (y.H - 1) * T + 8, 2, 8);
  // vitrin platformları
  for (const v of y.vitrin) {
    c.fillStyle = '#efe6d6'; c.fillRect(v.x * T, v.y * T + 4, v.w * T, T - 2);
    c.fillStyle = '#cbbfa9'; c.fillRect(v.x * T, v.y * T + T, v.w * T, 2);
  }
  // depo
  const d = y.depo;
  c.fillStyle = '#8a8f98'; c.fillRect(d.x * T + 4, d.y * T + 10, d.w * T - 4, d.h * T - 10);
  c.fillStyle = '#6b7079'; c.fillRect(d.x * T + 4, (d.y + d.h) * T - 2, d.w * T - 4, 2);
  for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#c8a26b' : '#b48c55'; c.fillRect(d.x * T + 8 + (i % 3) * 18, d.y * T + 14 + Math.floor(i / 3) * 14, 14, 11); c.fillStyle = '#8c6a3c'; c.fillRect(d.x * T + 8 + (i % 3) * 18, d.y * T + 19 + Math.floor(i / 3) * 14, 14, 1); }
  c.fillStyle = '#fff'; c.font = 'bold 7px monospace'; c.fillText('DEPO', d.x * T + 10, d.y * T + d.h * T - 6);
  // kabinler
  for (const k of y.kabinler) {
    c.fillStyle = '#5b4a6e'; c.fillRect(k.x * T - 2, k.y * T - 6, T + 4, T + 8);
    c.fillStyle = '#e9e3f0'; c.fillRect(k.x * T, k.y * T - 4, T, T + 2);
  }
  // kasalar
  for (const k of y.kasalar) {
    c.fillStyle = '#5c4033'; c.fillRect(k.x * T - 2, k.y * T + 2, T * 2 + 4, T - 4);
    c.fillStyle = '#7a5a48'; c.fillRect(k.x * T - 2, k.y * T + 2, T * 2 + 4, 3);
    c.fillStyle = '#222'; c.fillRect(k.x * T + 18, k.y * T - 2, 8, 6); c.fillStyle = '#5ec2b7'; c.fillRect(k.x * T + 19, k.y * T - 1, 6, 3);
  }
  // bitkiler
  for (const [px, py] of [[1, y.H - 3], [y.W - 2, y.H - 3]]) { c.fillStyle = '#8b5e3c'; c.fillRect(px * T + 4, py * T + 8, 8, 7); c.fillStyle = '#4c9a5b'; c.fillRect(px * T + 2, py * T, 12, 9); c.fillStyle = '#66b874'; c.fillRect(px * T + 4, py * T + 1, 5, 4); }
  return cv;
}

function rafCiz(c, r, dolu, renk) {
  const x = r.x * T, y = r.y * T;
  const w = r.w * T;
  c.fillStyle = '#9aa0a8'; c.fillRect(x, y + 1, w, 2); // askı borusu
  c.fillStyle = '#6e737b'; c.fillRect(x, y + 1, 1, T - 2); c.fillRect(x + w - 1, y + 1, 1, T - 2);
  const n = Math.round((w - 2) / 2 * dolu);
  for (let i = 0; i < n; i++) {
    const cx = x + 1 + i * 2;
    c.fillStyle = i % 3 === 0 ? shade(renk, -18) : renk;
    c.fillRect(cx, y + 3, 2, 9 + (i % 2));
  }
  if (dolu < 0.12) { c.fillStyle = 'rgba(232,111,104,0.85)'; c.fillRect(x + w / 2 - 2, y - 4, 4, 4); }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

// Kişi sprite'ı (10×14): ten, saç, giysi; personel yakası marka renginde.
function kisiCiz(c, x, y, g, opts = {}) {
  const px = Math.round(x), py = Math.round(y);
  const adim = opts.yuruyor ? (Math.floor(opts.t * 6) % 2) : 0;
  c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(px - 4, py + 6, 9, 2);
  const giysi = opts.personel ? '#2b2d42' : GIYSI[g.giysi % GIYSI.length];
  // bacaklar
  c.fillStyle = opts.personel ? '#1b1d2a' : '#3a3a48';
  c.fillRect(px - 3, py + 2, 2, 4 - adim); c.fillRect(px + 1, py + 2, 2, 4 - (1 - adim));
  // gövde
  c.fillStyle = giysi; c.fillRect(px - 4, py - 5, 8, 8);
  if (g.kadin && !opts.personel) { c.fillRect(px - 5, py, 10, 3); }
  if (opts.personel) { c.fillStyle = MARKA; c.fillRect(px - 4, py - 5, 8, 2); c.fillStyle = '#fff'; c.fillRect(px + 1, py - 2, 2, 2); }
  // kafa
  c.fillStyle = TEN[g.ten % TEN.length]; c.fillRect(px - 3, py - 11, 6, 6);
  c.fillStyle = SAC[g.sac % SAC.length]; c.fillRect(px - 3, py - 12, 6, 2);
  if (g.kadin) { c.fillRect(px - 4, py - 11, 2, 6); c.fillRect(px + 2, py - 11, 2, 6); }
  if (opts.torba) { c.fillStyle = MARKA; c.fillRect(px + 4, py - 1, 4, 5); c.fillStyle = '#a77a2c'; c.fillRect(px + 5, py - 3, 2, 2); }
  if (opts.balon) {
    c.fillStyle = '#fff'; c.fillRect(px - 4, py - 22, 9, 8); c.fillRect(px - 1, py - 14, 2, 2);
    c.fillStyle = opts.balonRenk || '#333'; c.font = 'bold 7px monospace'; c.fillText(opts.balon, px - 2, py - 15);
  }
  if (opts.secili) { c.strokeStyle = '#ffeb3b'; c.lineWidth = 1; c.strokeRect(px - 6, py - 14, 13, 22); }
}

// ---------- Mağaza çizici ----------
export class MagazaCizici {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d');
    this.onbellek = new Map(); this.konum = new Map();
    this.buf = document.createElement('canvas'); this.secili = null; this.sonTick = -1;
    this.popups = []; this.sonIslem = new Map(); this.rafBilgi = [];
  }

  ciz(sim, m, zaman) {
    if (!m || !m.yerlesim) return;
    const y = m.yerlesim;
    const anahtar = `${m.id}|${y.W}x${y.H}|${y.kabinler.length}|${y.kasalar.length}`;
    let st = this.onbellek.get(anahtar);
    if (!st) { st = statikCiz(m); this.onbellek.set(anahtar, st); }
    const b = this.buf; if (b.width !== y.W * T || b.height !== y.H * T) { b.width = y.W * T; b.height = y.H * T; }
    const c = b.getContext('2d');
    c.drawImage(st, 0, 0);
    // Dolu deneme kabinleri: kapalı perde işareti
    for (let i = 0; i < y.kabinler.length; i++) {
      if (i < (m.kabinDolu?.length || 0)) {
        const kb = y.kabinler[i];
        c.fillStyle = '#7e4b73'; c.fillRect(kb.x * T, kb.y * T - 4, T, T + 2);
        c.fillStyle = '#f5b45c'; c.fillRect(kb.x * T + 6, kb.y * T + 2, 4, 3);
      }
    }
    // Ödeme anında kasa üstünde yüzen +£ işareti
    const onceIslem = this.sonIslem.get(m.id);
    if (onceIslem != null && (m.gun?.islem || 0) > onceIslem && y.kasalar.length) {
      const ks = y.kasalar[0];
      this.popups.push({ x: ks.x * T + 18, y: ks.y * T - 6, metin: '+£', omur: 1.1 });
    }
    this.sonIslem.set(m.id, m.gun?.islem || 0);
    // Raflar: doluluk = stok / hedef (hover için rafBilgi saklanır)
    this.rafBilgi = [];
    for (const r of y.raflar) {
      const kat = KATEGORILER.find((k) => k.id === r.kat);
      const s = m.stok[r.kat]; const hedef = Math.max(1, sim.rafKapasite ? sim.rafKapasite(m, r.kat) : (m.tahmin[r.kat] || 1) * sim.ayar.satin_alma.kapsama_gun_hedef);
      rafCiz(c, r, Math.max(0, Math.min(1, s.adet / hedef)), kat.renk);
      this.rafBilgi.push({ x: r.x * T, y: r.y * T, w: r.w * T, h: T, ad: kat.ad, raf: s.adet, depo: s.depo || 0, hedef });
    }
    // Vitrin mankenleri
    for (const v of y.vitrin) for (let i = 0; i < Math.min(3, v.w); i++) {
      const vx = (v.x + 0.5 + i * (v.w / 3)) * T, vy = v.y * T + 10;
      const kat = KATEGORILER[(i + (sim.d.gun >> 4)) % KATEGORILER.length];
      c.fillStyle = '#e8e2d6'; c.fillRect(vx, vy - 12, 4, 4); c.fillStyle = kat.renk; c.fillRect(vx - 2, vy - 8, 8, 8); c.fillStyle = '#999'; c.fillRect(vx + 1, vy, 2, 4);
    }
    const dt = Math.min(0.1, (zaman - (this.sonZaman || zaman)) / 1000); this.sonZaman = zaman;
    const hiz = 60 * dt * (this.hizCarpani || 1);
    const gorunen = new Set();
    const aktorler = [];
    // Müşteriler
    const kuyrukSira = new Map(m.kuyruk.map((id, i) => [id, i]));
    for (const cu of m.musteriler) {
      let hx = cu.hedef.x, hy = cu.hedef.y;
      if (kuyrukSira.has(cu.id)) { const ks = y.kasalar[0]; hx = ks.x + 3 + Math.min(8, kuyrukSira.get(cu.id)); hy = ks.y + 1; }
      const k = this.hareket(cu.id, hx * T + 8, hy * T + 8, hiz, y.kapi.x * T + 8, y.H * T);
      gorunen.add(cu.id);
      aktorler.push({
        y: k.y, x: k.x, g: cu.gorunum,
        opts: {
          yuruyor: k.yuruyor, t: zaman / 1000, torba: cu.durum === 'kasa',
          balon: cu.durum === 'yardim' ? '?' : cu.durum === 'kasa' && cu.bekleme > 6 ? '!' : null,
          balonRenk: cu.durum === 'yardim' ? '#3d5a80' : '#d62828', secili: this.secili === cu.id,
        },
      });
    }
    // Personel
    const vardiyada = new Set(m.anlikPersonel?.vardiyada || []);
    const kasada = m.anlikPersonel?.kasada || [];
    let bosIdx = 0;
    for (const kid of vardiyada) {
      const p = sim.kisi(kid); if (!p) continue;
      let hx, hy;
      const ki = kasada.indexOf(kid);
      if (ki >= 0) { const ks = y.kasalar[ki % y.kasalar.length]; hx = ks.x * T + 12; hy = ks.y * T - 2; }
      else if (p.gorev && p.gorev.startsWith('yardim:')) {
        const hedef = this.konum.get(p.gorev.slice(7));
        if (hedef) { hx = hedef.x + 10; hy = hedef.y; } else { hx = y.W / 2 * T; hy = y.H / 2 * T; }
      } else if (['vitrin', 'koleksiyon', 'indirim'].includes(p.gorev) && y.vitrin.length) {
        // Vitrin / koleksiyon işi: vitrinin iç tarafında çalışır (cam duvar üstüne binmez)
        const v = y.vitrin[parseInt(kid.slice(1)) % y.vitrin.length];
        hx = (v.x + 0.5 + (parseInt(kid.slice(1)) % Math.max(1, v.w))) * T;
        hy = Math.min((y.H - 2) * T - 2, v.y * T - 2);
      } else if (p.gorev === 'raf' && bosIdx % 2 === 0 && y.depo) {
        // Arka depodan rafa: depo kapısı ile raf arasında gidip gelir
        const r = y.raflar[(bosIdx * 3 + parseInt(kid.slice(1))) % y.raflar.length]; bosIdx++;
        const git = Math.floor(zaman / 2600 + parseInt(kid.slice(1))) % 2 === 0;
        hx = git ? y.depo.x * T + 16 : r.x * T + 18; hy = git ? y.depo.y * T + 20 : r.y * T + 22;
      } else {
        const r = y.raflar[(bosIdx * 5 + parseInt(kid.slice(1))) % y.raflar.length]; bosIdx++;
        hx = r.x * T + 8 + ((p.gorev === 'duzen') ? 0 : 10); hy = r.y * T + 22;
      }
      const k = this.hareket(kid, hx, hy, hiz * 1.1, y.depo.x * T + 30, y.depo.y * T + 40);
      gorunen.add(kid);
      const gor = { ten: parseInt(kid.slice(1)) % 5, sac: parseInt(kid.slice(1)) % 7, giysi: 0, kadin: p.cinsiyet === 'K' };
      const gorevBalon = p.rol === 'MM' ? 'M' : p.gorev === 'raf' ? 'R' : ['vitrin', 'koleksiyon', 'indirim'].includes(p.gorev) ? 'V' : p.gorev === 'sayim' ? 'S' : null;
      const gorevRenk = p.rol === 'MM' ? '#b7791f' : p.gorev === 'raf' ? '#0f766e' : p.gorev === 'sayim' ? '#6d28d9' : '#c2410c';
      aktorler.push({ y: k.y, x: k.x, g: gor, opts: { personel: true, yuruyor: k.yuruyor, t: zaman / 1000, secili: this.secili === kid, balon: gorevBalon, balonRenk: gorevRenk } });
    }
    // Y-sıralı derinlik çizimi (ön sıradakiler arkadakilerin üstüne gelir)
    aktorler.sort((a, b2) => a.y - b2.y);
    for (const a of aktorler) kisiCiz(c, a.x, a.y, a.g, a.opts);
    // Yüzen ödeme efektleri
    this.popups = this.popups.filter((p) => (p.omur -= dt) > 0);
    for (const p of this.popups) {
      p.y -= 14 * dt;
      c.save(); c.globalAlpha = Math.max(0, Math.min(1, p.omur));
      c.fillStyle = '#0f766e'; c.font = 'bold 8px monospace'; c.fillText(p.metin, Math.round(p.x), Math.round(p.y));
      c.restore();
    }
    for (const id of this.konum.keys()) if (!gorunen.has(id)) this.konum.delete(id);
    // Ekrana ölçekle (tema uyumlu çerçeve)
    const cv = this.cv; const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const o = this.c; o.setTransform(1, 0, 0, 1, 0, 0); o.imageSmoothingEnabled = false;
    o.fillStyle = document.documentElement.dataset.tema === 'acik' ? '#dde3ed' : '#151820';
    o.fillRect(0, 0, cv.width, cv.height);
    const olcek = Math.max(0.5, Math.floor(Math.min(cv.width / b.width, cv.height / b.height) * 4) / 4);
    const ox = Math.round((cv.width - b.width * olcek) / 2), oy = Math.round((cv.height - b.height * olcek) / 2);
    o.drawImage(b, ox, oy, b.width * olcek, b.height * olcek);
    this.donusum = { ox, oy, olcek, dpr };
  }

  rafBul(ex, ey) {
    if (!this.donusum) return null;
    const { ox, oy, olcek, dpr } = this.donusum;
    const x = (ex * dpr - ox) / olcek, y = (ey * dpr - oy) / olcek;
    return this.rafBilgi.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
  }

  hareket(id, hx, hy, hiz, bx, by) {
    let k = this.konum.get(id);
    if (!k) { k = { x: bx, y: by }; this.konum.set(id, k); }
    const dx = hx - k.x, dy = hy - k.y, d = Math.hypot(dx, dy);
    if (d > 0.5) { const s = Math.min(d, Math.max(0.6, hiz)); k.x += dx / d * s; k.y += dy / d * s; k.yuruyor = true; } else k.yuruyor = false;
    return k;
  }

  // Tıklama → en yakın kişi kimliği
  tikla(ex, ey) {
    if (!this.donusum) return null;
    const { ox, oy, olcek, dpr } = this.donusum;
    const x = (ex * dpr - ox) / olcek, y = (ey * dpr - oy) / olcek;
    let en = null, ed = 14;
    for (const [id, k] of this.konum) { const d = Math.hypot(k.x - x, k.y - 4 - y); if (d < ed) { ed = d; en = id; } }
    this.secili = en; return en;
  }
}

// ---------- Şehir haritası ----------
export class HaritaCizici {
  constructor(cv) { this.cv = cv; this.c = cv.getContext('2d'); this.taban = null; this.secili = null; }

  tabanCiz(sehir) {
    const W = 240, H = 160; const b = document.createElement('canvas'); b.width = W; b.height = H; const c = b.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = rnd(x * 13 + y * 71); c.fillStyle = v > 0.92 ? '#5d9c59' : v > 0.5 ? '#6fae63' : '#68a85e'; c.fillRect(x, y, 1, 1); }
    // nehir
    c.fillStyle = '#4f8fc0';
    for (let x = 0; x < W; x++) { const yy = 92 + Math.sin(x / 18) * 10 + Math.sin(x / 7) * 2; c.fillRect(x, yy, 1, 6); c.fillStyle = '#6aa8d6'; c.fillRect(x, yy + 1, 1, 1); c.fillStyle = '#4f8fc0'; }
    // yollar
    c.fillStyle = '#c9c2b0';
    for (const yy of [30, 72, 120]) c.fillRect(0, yy, W, 3);
    for (const xx of [36, 120, 196]) c.fillRect(xx, 0, 3, H);
    c.fillStyle = '#a8a08c'; c.fillRect(0, 31, W, 1); c.fillRect(0, 73, W, 1); c.fillRect(0, 121, W, 1);
    // köprüler
    for (const xx of [36, 120, 196]) { c.fillStyle = '#8b7355'; c.fillRect(xx - 1, 88, 5, 16); }
    // ilçe binaları
    for (const il of sehir.ilceler) {
      const cx = il.x / 100 * W, cy = il.y / 100 * H;
      const n = Math.round(il.nufus / 9000);
      for (let i = 0; i < n; i++) {
        const a = rnd(i + il.x) * Math.PI * 2, r = 4 + rnd(i * 3 + il.y) * 14;
        const bx = Math.round(cx + Math.cos(a) * r), by = Math.round(cy + Math.sin(a) * r * 0.7);
        const renk = il.gelir > 1.2 ? ['#e8d5b5', '#c9a27e'] : il.gelir < 0.85 ? ['#b0a090', '#8c7c6c'] : ['#d8c3a5', '#b5927a'];
        c.fillStyle = renk[1]; c.fillRect(bx, by - 2, 5, 2); c.fillStyle = renk[0]; c.fillRect(bx, by, 5, 4); c.fillStyle = '#6b8fb3'; c.fillRect(bx + 1, by + 1, 1, 1); c.fillRect(bx + 3, by + 1, 1, 1);
      }
    }
    this.taban = b; this.W = W; this.H = H;
  }

  // Haritadaki sayılar yavaş değişir: panel yazılarıyla aynı aralıkta çizilir, seçim, katman ve boyut değişince hemen.
  // (Her karede baştan çizmek zayıf aygıtlarda bütün sayfayı saniyede 3-5 kareye düşürüyordu.)
  ciz(sim, opts = {}, zaman = performance.now()) {
    const iz = [opts.katman || '', this.secili, this.cv.clientWidth, this.cv.clientHeight, window.devicePixelRatio || 1].join('|');
    if (iz === this.iz && zaman - this.sonCizim < 450) return;
    this.iz = iz; this.sonCizim = zaman;
    const d = sim.d;
    if (!this.taban) this.tabanCiz(d.sehir);
    const cv = this.cv; const dpr = window.devicePixelRatio || 1;
    const Wc = cv.clientWidth, Hc = cv.clientHeight;
    if (cv.width !== Math.round(Wc * dpr) || cv.height !== Math.round(Hc * dpr)) { cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr); }
    const o = this.c; o.setTransform(1, 0, 0, 1, 0, 0); o.imageSmoothingEnabled = false;
    o.clearRect(0, 0, cv.width, cv.height);
    const s = Math.min(cv.width / this.W, cv.height / this.H);
    const ox = (cv.width - this.W * s) / 2, oy = (cv.height - this.H * s) / 2;
    o.drawImage(this.taban, ox, oy, this.W * s, this.H * s);
    this.donusum = { ox, oy, s, dpr };
    const P = (x, y) => [ox + x / 100 * this.W * s, oy + y / 100 * this.H * s];
    // bilinirlik katmanı
    if (opts.katman === 'bilinirlik') for (const il of d.sehir.ilceler) {
      const [x, y] = P(il.x, il.y); const a = d.marka.bilinirlik[il.id];
      const r = (70 + a * 60) * s / 4;
      const g = o.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, `rgba(244,184,96,${0.35 + a * 0.55})`); g.addColorStop(0.6, `rgba(244,184,96,${0.12 + a * 0.25})`); g.addColorStop(1, 'rgba(244,184,96,0)');
      o.fillStyle = g; o.beginPath(); o.arc(x, y, r, 0, Math.PI * 2); o.fill();
    }
    // Huff çekim çizgileri
    if (opts.katman === 'cekim' && d.huff) for (const il of d.sehir.ilceler) {
      const [x, y] = P(il.x, il.y);
      for (const m of sim.aktifMagazalar()) {
        const p = d.huff[il.id][m.id] || 0; if (p < 0.02) continue;
        const yer = sim.yer(m.yer); const [x2, y2] = P(yer.x, yer.y);
        o.strokeStyle = `rgba(244,184,96,${Math.min(0.9, p * 2)})`; o.lineWidth = 1 + p * 12 * dpr; o.beginPath(); o.moveTo(x, y); o.lineTo(x2, y2); o.stroke();
      }
    }
    // ilçe etiketleri
    o.font = `${Math.round(10 * dpr)}px Inter, system-ui, sans-serif`; o.textAlign = 'center';
    for (const il of d.sehir.ilceler) {
      const [x, y] = P(il.x, il.y);
      o.fillStyle = 'rgba(15,18,26,0.65)'; const tw = o.measureText(il.ad).width + 10 * dpr; o.fillRect(x - tw / 2, y - 26 * dpr, tw, 14 * dpr);
      o.fillStyle = '#e8edf3'; o.fillText(il.ad, x, y - 15 * dpr);
      if (opts.katman === 'bilinirlik') { o.fillStyle = '#f4b860'; o.fillText('%' + Math.round(d.marka.bilinirlik[il.id] * 100), x, y + 22 * dpr); }
    }
    // yerler — koyu kontur: açık yazı yeşil zeminde tek başına okunmuyor
    const yaz = (metin, x, y, renk) => { o.lineJoin = 'round'; o.lineWidth = 3 * dpr; o.strokeStyle = 'rgba(12,18,24,.82)'; o.strokeText(metin, x, y); o.fillStyle = renk; o.fillText(metin, x, y); };
    this.isaretler = [];
    for (const yer of d.sehir.yerler) {
      const [x, y] = P(yer.x, yer.y);
      const biz = d.magazalar.find((m) => m.yer === yer.id && m.durum !== 'kapali');
      const rakip = d.rakipler.filter((r) => r.aktif && r.yer === yer.id);
      const r = 7 * dpr * (s / 4);
      if (biz) {
        o.fillStyle = biz.durum === 'kurulum' ? '#8fa8ff' : MARKA; o.fillRect(x - r, y - r, r * 2, r * 2);
        o.fillStyle = '#1b1f27'; o.fillRect(x - r + 2 * dpr, y - r + 2 * dpr, r * 2 - 4 * dpr, 3 * dpr);
        o.fillStyle = '#1b1f27'; o.font = `bold ${Math.round(9 * dpr)}px monospace`; o.fillText(biz.durum === 'kurulum' ? '🔨' : 'A', x, y + 4 * dpr);
      } else {
        o.strokeStyle = 'rgba(255,255,255,0.6)'; o.setLineDash([3 * dpr, 2 * dpr]); o.lineWidth = 1.5 * dpr; o.strokeRect(x - r, y - r, r * 2, r * 2); o.setLineDash([]);
      }
      rakip.forEach((rk, i) => { o.fillStyle = '#5b6170'; o.fillRect(x + r + 2 * dpr + i * 8 * dpr, y - r, 6 * dpr, 6 * dpr); });
      o.font = `600 ${Math.round(11 * dpr)}px Inter, system-ui, sans-serif`;
      yaz(yer.ad, x, y + r + 13 * dpr, biz ? '#ffe3b3' : '#e6ebf2');
      if (biz && biz.durum === 'acik' && opts.ciro) yaz(opts.ciro(biz), x, y + r + 26 * dpr, '#c5f08a');
      if (this.secili === yer.id) { o.strokeStyle = '#ffeb3b'; o.lineWidth = 2 * dpr; o.strokeRect(x - r - 3 * dpr, y - r - 3 * dpr, r * 2 + 6 * dpr, r * 2 + 6 * dpr); }
      this.isaretler.push({ id: yer.id, x, y, r: r + 6 * dpr });
    }
    o.textAlign = 'left';
  }

  tikla(ex, ey) {
    const dpr = window.devicePixelRatio || 1; const x = ex * dpr, y = ey * dpr;
    for (const i of this.isaretler || []) if (Math.abs(i.x - x) < i.r && Math.abs(i.y - y) < i.r) { this.secili = i.id; return i.id; }
    return null;
  }
}

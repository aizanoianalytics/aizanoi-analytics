// Küçük, bağımlılıksız canvas grafikleri: çizgi, çubuk, ısı haritası, huni.
// Renkler CSS değişkenlerinden okunur (koyu/açık tema); çizgi ve çubuk grafiklerinde fareyle değer kutusu.
export const PALET = ['#f5b45c', '#34d3b4', '#f2706a', '#7c9cff', '#c08cff', '#9ccc65', '#ffcb6b', '#4fc3f7'];

function renk() {
  const st = getComputedStyle(document.documentElement);
  const v = (k) => st.getPropertyValue(k).trim();
  return { izgara: v('--cizgi') || 'rgba(255,255,255,.08)', yazi: v('--soluk') || '#8a94a6', guclu: v('--yazi') || '#e6ebf2', zemin: v('--panel-dolu') || '#161b25', kirmizi: v('--kirmizi') || '#f2706a' };
}

function hazirla(cv, h) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || cv.parentElement.clientWidth || 400;
  const hh = h || cv.clientHeight || 190;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, hh);
  c.font = '11px "Segoe UI Variable Text", Inter, "Segoe UI", system-ui, sans-serif';
  return { c, w, h: hh, R: renk() };
}

export const kisaSayi = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1).replace('.', ',') + ' Mn';
  if (a >= 1e4) return Math.round(v / 1e3) + ' bin';
  if (a >= 1e3) return (v / 1e3).toFixed(1).replace('.', ',') + ' bin';
  if (a < 1 && a > 0) return v.toFixed(2).replace('.', ',');
  return Math.round(v).toLocaleString('tr-TR');
};

// Ekran okuyucu için: grafiğin başlığı ve okunabilir özeti (tuval tek başına boş bir kutudur)
function anlat(cv, parcalar) {
  let bas = cv.previousElementSibling; while (bas && bas.tagName !== 'H3') bas = bas.previousElementSibling;
  const ad = (bas?.firstChild?.textContent || '').trim(), ozet = parcalar.filter(Boolean).join(', ');
  const metin = [ad, ozet || 'veri yok'].filter(Boolean).join(': ');
  if (cv.getAttribute('aria-label') === metin) return;
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', metin);
}

const yuvarla = (c, x, y, w, h, r) => { r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)); c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); };
const saydam = (hex, a) => { if (!hex.startsWith('#') || hex.length !== 7) return hex; const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// Monoton kübik yol (aşma yapmayan yumuşak çizgi)
function yol(c, P) {
  if (P.length < 3) { P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); return; }
  const n = P.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / ((P[i + 1][0] - P[i][0]) || 1));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  c.moveTo(P[0][0], P[0][1]);
  for (let i = 0; i < n - 1; i++) {
    const h = (P[i + 1][0] - P[i][0]) / 3;
    c.bezierCurveTo(P[i][0] + h, P[i][1] + m[i] * h, P[i + 1][0] - h, P[i + 1][1] - m[i + 1] * h, P[i + 1][0], P[i + 1][1]);
  }
}

// ---- değer kutusu ----
let kutu = null;
function ipucu(cv, bul) {
  cv._bul = bul;
  if (cv._dinliyor) return;
  cv._dinliyor = true;
  cv.addEventListener('mousemove', (e) => {
    kutu ||= document.getElementById('ipucu-kutu');
    if (!kutu || !cv._bul) return;
    const r = cv.getBoundingClientRect();
    const icerik = cv._bul(e.clientX - r.left, e.clientY - r.top);
    if (!icerik) { kutu.classList.remove('on'); return; }
    kutu.innerHTML = icerik;
    const x = Math.max(8, Math.min(window.innerWidth - kutu.offsetWidth - 10, e.clientX + 14));
    const y = Math.max(8, Math.min(window.innerHeight - kutu.offsetHeight - 10, e.clientY - kutu.offsetHeight - 10));
    kutu.style.left = x + 'px'; kutu.style.top = y + 'px';
    kutu.classList.add('on');
  });
  cv.addEventListener('mouseleave', () => { kutu?.classList.remove('on'); cv._imlec = null; });
}
const satir = (ad, renk, deger) => `<div class="s"><i style="--c:${renk}"></i>${ad}<b>${deger}</b></div>`;

// seriler: [{ad, veri:[sayı], renk}], etiketler: x ekseni metinleri
export function cizgi(cv, seriler, etiketler = [], { h = 190, yBicim = kisaSayi, alan = false, sifirdan = true } = {}) {
  anlat(cv, seriler.map((s) => { const v = s.veri.findLast((x) => x != null && isFinite(x)); return v == null ? '' : `${s.ad || 'Değer'} son ${yBicim(v)}`; }));
  const { c, w, h: H, R } = hazirla(cv, h);
  const pad = { l: 48, r: 12, t: 22, b: 22 };
  const tum = seriler.flatMap((s) => s.veri.filter((v) => v != null && isFinite(v)));
  if (!tum.length) { c.fillStyle = R.yazi; c.fillText('Veri yok — simülasyonu ilerletin', pad.l, H / 2); cv._bul = null; return; }
  let min = sifirdan ? Math.min(0, ...tum) : Math.min(...tum), max = Math.max(...tum);
  if (max === min) max = min + 1;
  const pay = (max - min) * 0.06; max += pay; if (!sifirdan || min < 0) min -= pay;
  const n = Math.max(...seriler.map((s) => s.veri.length));
  const X = (i) => pad.l + (w - pad.l - pad.r) * (n <= 1 ? 0.5 : i / (n - 1));
  const Y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min));
  c.lineWidth = 1; c.fillStyle = R.yazi; c.setLineDash([3, 4]); c.strokeStyle = R.izgara;
  for (let i = 0; i <= 4; i++) { const v = min + (max - min) * i / 4; const y = Math.round(Y(v)) + 0.5; c.beginPath(); c.moveTo(pad.l, y); c.lineTo(w - pad.r, y); c.stroke(); c.fillText(yBicim(v), 4, y + 4); }
  c.setLineDash([]);
  if (min < 0 && max > 0) { c.strokeStyle = R.yazi; c.globalAlpha = 0.35; c.beginPath(); c.moveTo(pad.l, Y(0)); c.lineTo(w - pad.r, Y(0)); c.stroke(); c.globalAlpha = 1; }
  const adim = Math.max(1, Math.ceil(n / 8));
  c.textAlign = 'center';
  for (let i = 0; i < n; i += adim) if (etiketler[i]) c.fillText(etiketler[i], Math.min(w - 24, Math.max(pad.l + 14, X(i))), H - 5);
  c.textAlign = 'left';
  seriler.forEach((s, si) => {
    const rk = s.renk || PALET[si % PALET.length];
    const P = []; s.veri.forEach((v, i) => { if (v != null && isFinite(v)) P.push([X(i), Y(v)]); });
    if (!P.length) return;
    if (alan || si === 0) {
      const g = c.createLinearGradient(0, pad.t, 0, H - pad.b);
      g.addColorStop(0, saydam(rk, alan ? 0.32 : 0.14)); g.addColorStop(1, saydam(rk, 0));
      c.beginPath(); yol(c, P); c.lineTo(P.at(-1)[0], Y(Math.max(min, 0))); c.lineTo(P[0][0], Y(Math.max(min, 0))); c.closePath(); c.fillStyle = g; c.fill();
    }
    c.strokeStyle = rk; c.lineWidth = s.kalin || 2; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); yol(c, P); c.stroke();
    const [ex, ey] = P.at(-1);
    c.fillStyle = saydam(rk, 0.25); c.beginPath(); c.arc(ex, ey, 5, 0, 7); c.fill();
    c.fillStyle = rk; c.beginPath(); c.arc(ex, ey, 2.6, 0, 7); c.fill();
  });
  let lx = pad.l;
  seriler.forEach((s, si) => {
    if (!s.ad) return; const rk = s.renk || PALET[si % PALET.length];
    c.fillStyle = rk; yuvarla(c, lx, 5, 9, 9, 3); c.fill(); c.fillStyle = R.yazi; c.fillText(s.ad, lx + 14, 13); lx += c.measureText(s.ad).width + 30;
  });
  const escG = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  ipucu(cv, (mx) => {
    if (mx < pad.l - 6 || mx > w - pad.r + 6) return null;
    const i = Math.max(0, Math.min(n - 1, Math.round((mx - pad.l) / ((w - pad.l - pad.r) || 1) * (n - 1))));
    const sat = seriler.map((s, si) => (s.veri[i] != null && isFinite(s.veri[i]) ? satir(escG(s.ad || 'Değer'), s.renk || PALET[si % PALET.length], yBicim(s.veri[i])) : '')).join('');
    return sat ? `<div class="t">${escG(etiketler[i] ?? i + 1)}</div>${sat}` : null;
  });
}

export function cubuk(cv, degerler, etiketler, { h = 190, renkler = null, yBicim = kisaSayi, yatay = false } = {}) {
  anlat(cv, yatay ? degerler.map((v, i) => `${etiketler[i]} ${yBicim(v)}`) : degerler.length ? [`${etiketler.at(-1) ?? 'son'} ${yBicim(degerler.at(-1))}`] : []);
  const { c, w, h: H, R } = hazirla(cv, h);
  if (!degerler.length) { c.fillStyle = R.yazi; c.fillText('Veri yok', 10, H / 2); cv._bul = null; return; }
  const rk = (v, i) => (renkler ? renkler[i % renkler.length] : (v < 0 ? R.kirmizi : PALET[0]));
  if (yatay) {
    const pad = { l: 128, r: 64, t: 4, b: 4 };
    const max = Math.max(...degerler.map(Math.abs), 1e-9);
    const bh = (H - pad.t - pad.b) / degerler.length;
    degerler.forEach((v, i) => {
      const y = pad.t + i * bh;
      c.fillStyle = R.yazi; c.fillText(etiketler[i], 4, y + bh / 2 + 4);
      c.fillStyle = R.izgara; yuvarla(c, pad.l, y + bh * 0.22, w - pad.l - pad.r, bh * 0.56, 6); c.fill();
      const ww = Math.max(2, (w - pad.l - pad.r) * Math.abs(v) / max);
      const g = c.createLinearGradient(pad.l, 0, pad.l + ww, 0); const r0 = rk(v, i); g.addColorStop(0, saydam(r0, 0.75)); g.addColorStop(1, r0);
      c.fillStyle = g; yuvarla(c, pad.l, y + bh * 0.22, ww, bh * 0.56, 6); c.fill();
      c.fillStyle = R.guclu; c.fillText(yBicim(v), pad.l + ww + 6, y + bh / 2 + 4);
    });
    ipucu(cv, (mx, my) => { const i = Math.floor((my - pad.t) / bh); return i >= 0 && i < degerler.length ? `<div class="t">${etiketler[i]}</div>${satir('Değer', rk(degerler[i], i), yBicim(degerler[i]))}` : null; });
    return;
  }
  const pad = { l: 48, r: 8, t: 12, b: 22 };
  const min = Math.min(0, ...degerler), max = Math.max(...degerler, 1e-9) * 1.06;
  const Y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min || 1));
  const bw = (w - pad.l - pad.r) / degerler.length;
  c.fillStyle = R.yazi; c.setLineDash([3, 4]); c.strokeStyle = R.izgara;
  for (let i = 0; i <= 4; i++) { const v = min + (max - min) * i / 4; const y = Math.round(Y(v)) + 0.5; c.beginPath(); c.moveTo(pad.l, y); c.lineTo(w - pad.r, y); c.stroke(); c.fillText(yBicim(v), 4, y + 4); }
  c.setLineDash([]);
  const adim = Math.max(1, Math.ceil(degerler.length / 12));
  degerler.forEach((v, i) => {
    const x = pad.l + i * bw; const r0 = rk(v, i);
    const y0 = Y(Math.max(0, v)), y1 = Y(Math.min(0, v));
    const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, r0); g.addColorStop(1, saydam(r0, 0.55));
    c.fillStyle = g; yuvarla(c, x + bw * 0.16, y0, bw * 0.68, Math.max(1.5, y1 - y0), Math.min(6, bw * 0.2)); c.fill();
    if (i % adim === 0 && etiketler[i]) { c.fillStyle = R.yazi; c.textAlign = 'center'; c.fillText(etiketler[i], x + bw / 2, H - 5); c.textAlign = 'left'; }
  });
  ipucu(cv, (mx) => { const i = Math.floor((mx - pad.l) / bw); return i >= 0 && i < degerler.length ? `<div class="t">${etiketler[i] ?? i + 1}</div>${satir('Değer', rk(degerler[i], i), yBicim(degerler[i]))}` : null; });
}

export function isi(cv, matris, satirlar, sutunlar, { h = 180, bicim = (v) => v.toFixed(0) } = {}) {
  anlat(cv, satirlar.map((ad, i) => `${ad} en çok ${bicim(Math.max(0, ...matris[i]))}`));
  const { c, w, h: H, R } = hazirla(cv, h);
  const pad = { l: 72, r: 6, t: 4, b: 18 };
  const tum = matris.flat(); const max = Math.max(...tum, 1e-9);
  const cw = (w - pad.l - pad.r) / sutunlar.length, ch = (H - pad.t - pad.b) / satirlar.length;
  matris.forEach((sat, i) => {
    c.fillStyle = R.yazi; c.fillText(satirlar[i], 4, pad.t + i * ch + ch / 2 + 4);
    sat.forEach((v, j) => {
      const t = v / max;
      c.fillStyle = `rgba(245,180,92,${0.08 + 0.85 * t})`;
      yuvarla(c, pad.l + j * cw + 1.5, pad.t + i * ch + 1.5, cw - 3, ch - 3, 4); c.fill();
      if (cw > 30) { c.fillStyle = t > 0.55 ? '#1a1206' : R.guclu; c.fillText(bicim(v), pad.l + j * cw + 6, pad.t + i * ch + ch / 2 + 4); }
    });
  });
  sutunlar.forEach((s, j) => { if (j % 2 === 0) { c.fillStyle = R.yazi; c.fillText(s, pad.l + j * cw + 2, H - 4); } });
  ipucu(cv, (mx, my) => {
    const j = Math.floor((mx - pad.l) / cw), i = Math.floor((my - pad.t) / ch);
    return matris[i] && matris[i][j] != null ? `<div class="t">${satirlar[i]} · ${sutunlar[j]}</div>${satir('Değer', PALET[0], bicim(matris[i][j]))}` : null;
  });
}

// Huni: [{ad, deger}]
export function huni(cv, adimlar, { h = 230 } = {}) {
  anlat(cv, adimlar.map((a) => `${a.ad} ${a.deger == null ? 'veri yok' : kisaSayi(a.deger)}`));
  const { c, w, h: H, R } = hazirla(cv, h);
  const max = Math.max(...adimlar.map((a) => a.deger ?? 0), 1);
  const bh = (H - 10) / adimlar.length;
  // Yazılara yer ölçülerek ayrılır: dar ekranda sağdaki yüzde kesiliyordu
  const yazilar = adimlar.map((a, i) => {
    if (a.deger == null) return '— veri yok';
    const onceki = adimlar.slice(0, i).findLast((x) => x.deger > 0); // sıfırdan ya da verisiz adımdan yüzde çıkmaz
    return kisaSayi(a.deger) + (onceki ? `  %${(100 * a.deger / onceki.deger).toFixed(0)}` : '');
  });
  const sol = Math.max(...adimlar.map((a) => c.measureText(a.ad).width)) + 16, sag = Math.max(...yazilar.map((y) => c.measureText(y).width)) + 14;
  const gen = Math.max(40, w - sol - sag);
  adimlar.forEach((a, i) => {
    const ww = Math.max(6, gen * Math.sqrt((a.deger ?? 0) / max));
    const x = sol + (gen - ww) / 2, y = 5 + i * bh;
    const rk = PALET[i % PALET.length];
    const g = c.createLinearGradient(x, 0, x + ww, 0); g.addColorStop(0, saydam(rk, 0.6)); g.addColorStop(0.5, rk); g.addColorStop(1, saydam(rk, 0.6));
    c.fillStyle = g; yuvarla(c, x, y + 4, ww, bh - 8, 8); c.fill();
    c.fillStyle = R.yazi; c.fillText(a.ad, 4, y + bh / 2 + 4);
    c.fillStyle = R.guclu;
    c.fillText(yazilar[i], w - sag + 8, y + bh / 2 + 4);
  });
}

// Deney Lab: mevcut durumun kopyasında A/B senaryo karşılaştırması (ortak rastgele sayılar, çok tohum).
import { Simulasyon } from '../engine/sim.js';
import { KATEGORILER } from '../engine/config.js';
import { cizgi, PALET } from './grafik.js';
import { hash32, sayiAl } from '../engine/rng.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MUDAHALELER = [
  { id: 'yeni_magaza', ad: 'Yeni mağaza aç', alanlar: (s) => `Konum <select name="yer">${s.d.sehir.yerler.filter((y) => !s.d.magazalar.some((m) => m.yer === y.id && m.durum !== 'kapali')).map((y) => `<option value="${esc(y.id)}">${esc(y.ad)}</option>`).join('')}</select> m² <input name="m2" type="number" value="220" style="width:70px">`,
    uygula: (s, f) => s.yeniMagazaAc({ yer: f.yer, m2: Number(f.m2), kurulumGun: 45 }) },
  { id: 'kapat', ad: 'Mağaza kapat', alanlar: (s) => magSec(s), uygula: (s, f) => s.magazaKapat(f.mag) },
  { id: 'sd_ekle', ad: 'Satış danışmanı ekle', alanlar: (s) => magSec(s) + ` Kişi <input name="n" type="number" value="1" style="width:50px"> <select name="pt"><option value="false">Tam zamanlı</option><option value="true">Yarı zamanlı</option></select>`,
    uygula: (s, f) => { const m = s.magaza(f.mag); if (!m) return { hata: 'Mağaza yok' }; const n = Math.round(sayiAl(f.n, 1, 1, 20)); const pt = f.pt === 'true'; for (let i = 0; i < n; i++) s.pozisyonAc(m.id, 'SD', pt); if (pt) m.norm.PT += n; else m.norm.SD += n; return { ok: true }; } },
  { id: 'sd_cikar', ad: 'Satış danışmanı çıkar (tam zamanlı)', alanlar: (s) => magSec(s) + ` Kişi <input name="n" type="number" value="1" style="width:50px">`,
    uygula: (s, f) => {
      const m = s.magaza(f.mag); if (!m) return { hata: 'Mağaza yok' };
      const n = Math.round(sayiAl(f.n, 1, 1, 20));
      const sd = s.personel(m).filter((k) => k.rol === 'SD' && k.calisma === 'FT').sort((a, b) => a.satis - b.satis);
      const cikarilan = Math.min(n, sd.length);
      if (!cikarilan) return { hata: `${m.ad} mağazasında çıkarılacak tam zamanlı satış danışmanı yok.` };
      m.norm.SD = Math.max(0, m.norm.SD - cikarilan); // önce normu düşür ki kisiAyril otomatik yerine ilan açmasın
      for (let i = 0; i < cikarilan; i++) s.isten_cikar(sd[i].id, 'Deney: kadro azaltımı');
      return { ok: true };
    } },
  { id: 'mudur_takas', ad: 'Müdürleri takas et', alanlar: (s) => magSec(s, 'a') + ' ⇄ ' + magSec(s, 'b', 1), uygula: (s, f) => s.mudurTakas(f.a, f.b) },
  { id: 'fiyat', ad: 'Genel fiyat konumu', alanlar: () => `Çarpan <input name="v" type="number" step="0.05" value="0.9" style="width:70px">`, uygula: (s, f) => { s.ayar.marka.fiyat_konumu = sayiAl(f.v, s.ayar.marka.fiyat_konumu, 0.3, 3); } },
  { id: 'pazarlama', ad: 'Pazarlama bütçesi çarpanı', alanlar: () => `Çarpan <input name="v" type="number" step="0.25" value="2" style="width:70px">`, uygula: (s, f) => { for (const k in s.ayar.pazarlama) s.ayar.pazarlama[k] *= sayiAl(f.v, 1, 0, 20); } },
  { id: 'ucret', ad: 'Tüm kadroya zam', alanlar: () => `Oran <input name="v" type="number" step="0.05" value="0.15" style="width:70px">`, uygula: (s, f) => { for (const k of Object.values(s.d.kisiler)) k.ucret *= 1 + sayiAl(f.v, 0, -0.9, 5); } },
  { id: 'prim', ad: 'Prim sistemi', alanlar: () => `<select name="v"><option value="ciro_payi">Ciro payı</option><option value="hedef">Hedef</option><option value="yok">Yok</option></select> havuz <input name="o" type="number" step="0.005" value="0.03" style="width:70px">`, uygula: (s, f) => { s.ayar.insan_kaynaklari.prim_sistemi = f.v; s.ayar.insan_kaynaklari.prim_havuzu_orani = sayiAl(f.o, 0.03, 0, 0.5); } },
  { id: 'kampanya', ad: 'İndirim kampanyası', alanlar: () => `%<input name="v" type="number" step="0.05" value="0.25" style="width:60px"> süre <input name="g" type="number" value="10" style="width:50px"> gün`,
    uygula: (s, f) => { const bas = s.d.tarih; const d = new Date(bas + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + Math.round(sayiAl(f.g, 10, 0, 365))); return s.kampanyaEkle({ ad: 'Deney kampanyası', baslangic: bas, bitis: d.toISOString().slice(0, 10), oran: Number(f.v) }); } },
  { id: 'kabin_kasa', ad: 'Kabin / kasa ekle', alanlar: (s) => magSec(s) + ` +kabin <input name="k" type="number" value="2" style="width:50px"> +kasa <input name="c" type="number" value="1" style="width:50px">`,
    uygula: (s, f) => { const m = s.magaza(f.mag); if (!m) return { hata: 'Mağaza yok' }; return s.magazaGuncelle(m.id, { kabin: m.kabin + sayiAl(f.k, 0, 0, 6), kasaSayisi: m.kasaSayisi + sayiAl(f.c, 0, 0, 4) }); } },
  { id: 'vm', ad: 'Mağaza yenileme (dekor)', alanlar: (s) => magSec(s), uygula: (s, f) => s.magazaGuncelle(f.mag, { vmYenile: true }) },
  { id: 'vitrin_dongu', ad: 'Vitrin değişim döngüsü', alanlar: () => `Gün <input name="v" type="number" value="14" style="width:60px">`, uygula: (s, f) => { s.ayar.operasyon.vitrin_degisim_gun = sayiAl(f.v, 14, 1, 365); } },
  { id: 'sgk', ad: 'Yan hak oranı', alanlar: () => `Oran <input name="v" type="number" step="0.05" value="0.2" style="width:60px">`, uygula: (s, f) => { s.ayar.bordro.yan_hak_orani = sayiAl(f.v, 0.2, 0, 2); } },
  { id: 'stok_kapsama', ad: 'Stok kapsama hedefi', alanlar: () => `Gün <input name="v" type="number" value="50" style="width:60px">`, uygula: (s, f) => { s.ayar.satin_alma.kapsama_gun_hedef = sayiAl(f.v, 50, 1, 365); } },
  { id: 'kalite', ad: 'Ürün kalitesi', alanlar: () => `<input name="v" type="number" step="0.05" value="0.8" style="width:60px">`, uygula: (s, f) => { s.ayar.marka.kalite = sayiAl(f.v, s.ayar.marka.kalite, 0.2, 1); } },
  { id: 'rakip', ad: 'Rakip açılır (dış şok)', alanlar: (s) => `Konum <select name="yer">${s.d.sehir.yerler.map((y) => `<option value="${y.id}">${y.ad}</option>`).join('')}</select> çekim <input name="c" type="number" step="0.1" value="1.2" style="width:60px">`, uygula: (s, f) => s.rakipEkle({ yer: f.yer, ad: 'Deney rakibi', cekim: f.c, fiyat: 0.85 }) },
  { id: 'senaryo', ad: 'Stres senaryosu', alanlar: () => `<select name="v"><option value="zorlu">Zorlu pazar</option><option value="durgunluk">18 ay durgunluk</option><option value="belirsiz">Belirsiz konumlar</option></select>`, uygula: (s, f) => s.senaryoUygula(f.v) },
  { id: 'saat', ad: 'Çalışma saatleri', alanlar: () => `Açılış <input name="a" type="number" value="10" style="width:50px"> Kapanış <input name="k" type="number" value="21" style="width:50px">`, uygula: (s, f) => { s.ayar.vardiya.acilis = sayiAl(f.a, 10, 6, 20); s.ayar.vardiya.kapanis = sayiAl(f.k, 21, 7, 24); } },
  { id: 'sadakat_kapat', ad: 'Sadakat programını kapat', alanlar: () => '', uygula: (s) => { s.ayar.sadakat.aktif = false; } },
];

function magSec(s, ad = 'mag', sira = 0) { return `Mağaza <select name="${ad}">${s.aktifMagazalar().map((m, i) => `<option value="${esc(m.id)}" ${i === sira ? 'selected' : ''}>${esc(m.ad)}</option>`).join('')}</select>`; }

export function labKur(el, app) {
  const s = app.sim;
  el.innerHTML = `<div class="izgara g12">
    <div class="kart"><h3>Deney kur</h3>
      <p class="ipucu">Şu anki dünyanın iki kopyası alınır: <b>A</b> = hiçbir şey yapılmaz, <b>B</b> = seçtiğiniz müdahaleler. İki kopya aynı rastgele sayılarla ilerler; fark müdahaleden gelir. Birden çok tekrar, sonucun ne kadar sağlam olduğunu (±) gösterir.</p>
      <div id="l-mud"></div>
      <div class="satir" style="margin:8px 0"><select id="l-ekle-tur">${MUDAHALELER.map((m) => `<option value="${m.id}">${m.ad}</option>`).join('')}</select><button class="btn" id="l-ekle">+ Müdahale ekle</button></div>
      <div class="form"><label>Ufuk<select id="l-ufuk"><option value="90">3 ay</option><option value="180" selected>6 ay</option><option value="365">12 ay</option><option value="730">24 ay</option></select></label>
      <label>Tekrar sayısı<select id="l-tohum"><option>1</option><option selected>3</option><option>5</option><option>8</option></select></label></div>
      <button class="btn ana" id="l-kos" style="margin-top:10px">▶ Deneyi çalıştır</button>
      <h3 style="margin-top:16px">Hazır deneyler</h3><div class="satir" id="l-hazir"></div>
    </div>
    <div class="kart"><h3>Sonuç</h3><div id="l-sonuc"><p class="soluk">Henüz deney çalıştırılmadı.</p></div></div></div>`;
  const liste = [];
  // Yeni müdahale eklerken ya da silerken öbür satırlara yazılmış değerler kaybolmaz
  const formOku = () => liste.forEach((m, i) => { const kutu = el.querySelector(`#l-mud [data-i="${i}"]`); if (!kutu) return; m.form = {}; kutu.querySelectorAll('[name]').forEach((x) => (m.form[x.name] = x.value)); });
  const ciz = () => {
    el.querySelector('#l-mud').innerHTML = liste.length ? liste.map((m, i) => `<div class="kart ic-kart" style="margin-bottom:6px" data-i="${i}"><div class="satir"><b>${m.tanim.ad}</b> ${m.tanim.alanlar(s)} <button class="btn kucuk tehlike" data-sil="${i}" aria-label="Müdahaleyi kaldır">✕</button></div></div>`).join('') : '<p class="soluk">Müdahale ekleyin (ör. yeni mağaza aç, satış danışmanı ekle).</p>';
    el.querySelectorAll('[data-sil]').forEach((b) => b.onclick = () => { formOku(); liste.splice(Number(b.dataset.sil), 1); ciz(); });
    liste.forEach((m, i) => { if (m.form) el.querySelectorAll(`#l-mud [data-i="${i}"] [name]`).forEach((x) => { if (x.name in m.form) x.value = m.form[x.name]; }); });
  };
  el.querySelector('#l-ekle').onclick = () => { formOku(); liste.push({ tanim: MUDAHALELER.find((m) => m.id === el.querySelector('#l-ekle-tur').value) }); ciz(); };
  ciz();
  const HAZIR = [
    ['Tepe saatlere yarı zamanlı ekle', [{ id: 'sd_ekle', f: { mag: s.aktifMagazalar()[0]?.id, n: 2, pt: 'true' } }]],
    ['Fiyatları %10 indir', [{ id: 'fiyat', f: { v: 0.9 } }]],
    ['Pazarlamayı 2 katına çıkar', [{ id: 'pazarlama', f: { v: 2 } }]],
    ['Yakına 4. mağaza (yamyamlık)', [{ id: 'yeni_magaza', f: { yer: 'Y2', m2: 200 } }]],
    ['Uzağa 4. mağaza', [{ id: 'yeni_magaza', f: { yer: 'Y6', m2: 170 } }]],
    ['Herkese %15 zam', [{ id: 'ucret', f: { v: 0.15 } }]],
    ['Müdür takası M1⇄M3', [{ id: 'mudur_takas', f: { a: 'M1', b: 'M3' } }]],
  ];
  el.querySelector('#l-hazir').innerHTML = HAZIR.map((h, i) => `<button class="btn kucuk" data-h="${i}">${h[0]}</button>`).join('');
  el.querySelectorAll('[data-h]').forEach((b) => b.onclick = () => { const h = HAZIR[Number(b.dataset.h)]; calistir(app, el, h[1].map((x) => ({ tanim: MUDAHALELER.find((m) => m.id === x.id), form: x.f })), 365, 3, h[0]); });
  el.querySelector('#l-kos').onclick = () => {
    formOku();
    const formlu = liste.map((m) => ({ tanim: m.tanim, form: { ...m.form } }));
    if (!formlu.length) { app.bildir('Önce bir müdahale ekleyin.'); return; }
    calistir(app, el, formlu, Number(el.querySelector('#l-ufuk').value), Number(el.querySelector('#l-tohum').value), formlu.map((m) => m.tanim.ad).join(' + '));
  };
}

async function calistir(app, el, mudahaleler, ufuk, nTohum, baslik) {
  const s0 = app.sim; const kayit = s0.kaydet();
  const basKasa = s0.d.marka.kasa;
  const basTemettu = s0.d.marka.temettuToplam || 0;
  const hatalar = [];
  const sonuclar = [];
  // Gerçek birikimli nakit/temettü bazlı kâr değişimi (prim, tazminat, izin, lojistik, vm, kira_ciro dahil)
  const nakitKar = (sim) => (sim.d.marka.kasa - basKasa) + ((sim.d.marka.temettuToplam || 0) - basTemettu);
  const ilerle = async function* () {
    for (let t = 0; t < nTohum; t++) {
      const A = Simulasyon.yukle(kayit), B = Simulasyon.yukle(kayit);
      const tohum = t === 0 ? A.ayar.tohum : A.ayar.tohum + '-lab' + t;
      for (const x of [A, B]) { x.ayar.tohum = tohum; x.rng.s = hash32(tohum + ':' + x.d.gun); }
      for (const m of mudahaleler) {
        const res = m.tanim.uygula(B, m.form);
        if (res?.hata && t === 0) hatalar.push(`${m.tanim.ad}: ${res.hata}`);
      }
      const seriA = [], seriB = [];
      for (let g = 0; g < ufuk; g++) {
        A.gunIlerle(1); B.gunIlerle(1);
        seriA.push(nakitKar(A)); seriB.push(nakitKar(B));
        if (g % 10 === 0) yield { oran: (t + g / ufuk) / nTohum, metin: `Deney: tekrar ${t + 1}/${nTohum}, gün ${g}/${ufuk}` };
      }
      sonuclar.push({ A, B, seriA, seriB });
    }
  };
  try { await app.gorevCalistir('Deney çalışıyor', ilerle()); } catch (err) { app.bildir('⚠ Deney yarıda kaldı: ' + (err?.message || 'bilinmeyen hata')); return; }
  const b = app.bicim;
  const tamKar = (sim) => nakitKar(sim);
  const ozet = (sim, gun) => {
    const g = sim.d.seri.gunluk.slice(-gun);
    return {
      ciro: g.reduce((a, x) => a + x.ciro, 0), online: g.reduce((a, x) => a + x.online, 0), kar: tamKar(sim), kasa: sim.d.marka.kasa,
      giren: g.reduce((a, x) => a + x.giren, 0), islem: g.reduce((a, x) => a + x.islem, 0), personel: Object.keys(sim.d.kisiler).length,
      ayrilan: sim.d.eskiKisiler.filter((e) => e.gun >= sim.d.gun - gun).length, bilinirlik: sim.ortalamaBilinirlik(), itibar: sim.d.marka.itibar,
      magaza: Object.fromEntries(sim.d.magazalar.map((m) => [m.id, m.gunluk.slice(-gun).reduce((a, x) => a + x.ciro, 0)])),
    };
  };
  const satirlar = sonuclar.map((r) => ({ a: ozet(r.A, ufuk), b: ozet(r.B, ufuk) }));
  const fark = (f) => { const v = satirlar.map((r) => f(r.b) - f(r.a)); const o = v.reduce((x, y) => x + y, 0) / v.length; const sd = Math.sqrt(v.reduce((x, y) => x + (y - o) ** 2, 0) / Math.max(1, v.length - 1)); return { o, se: v.length > 1 ? sd / Math.sqrt(v.length) : null }; };
  const ortA = (f) => satirlar.reduce((x, r) => x + f(r.a), 0) / satirlar.length;
  const satir = (ad, f, bicim) => { const d = fark(f); const a = ortA(f); return `<tr><td>${esc(ad)}</td><td>${bicim(a)}</td><td>${bicim(a + d.o)}</td><td class="${d.o >= 0 ? 'art' : 'az'}">${d.o >= 0 ? '+' : ''}${bicim(d.o)}${d.se != null ? ` <span class="soluk">±${bicim(1.96 * d.se)}</span>` : ''}</td><td>${a ? b.yuzde(d.o / Math.abs(a)) : '—'}</td></tr>`; };
  const ids = [...new Set(satirlar.flatMap((r) => [...Object.keys(r.a.magaza), ...Object.keys(r.b.magaza)]))];
  const adOf = (id) => sonuclar[0].B.magaza(id)?.ad || id;
  const hataBanner = hatalar.length ? `<div class="icgoru kotu" style="margin-bottom:10px"><b>Bazı müdahaleler uygulanamadı:</b> ${hatalar.map(esc).join(' · ')}</div>` : '';
  el.querySelector('#l-sonuc').innerHTML = `${hataBanner}<div class="satir" style="margin-bottom:8px"><h3 style="text-transform:none;margin:0">${esc(baslik)} · ${ufuk} gün · ${nTohum} tekrar</h3><button class="btn kucuk ana" id="l-uygula-canli" style="margin-left:auto">B'yi canlı oyuna uygula</button></div>
    <table><tr><th>Ölçü</th><th>A (değişiklik yok)</th><th>B (müdahale)</th><th>Fark (±%95)</th><th>%</th></tr>
    ${satir('Mağaza cirosu', (x) => x.ciro, b.para)}${satir('Online ciro', (x) => x.online, b.para)}${satir('Nakit kâr (tüm giderler)', (x) => x.kar, b.para)}${satir('Dönem sonu kasa', (x) => x.kasa, b.para)}
    ${satir('Giren müşteri', (x) => x.giren, (v) => b.sayi(v))}${satir('İşlem', (x) => x.islem, (v) => b.sayi(v))}${satir('Ayrılan çalışan', (x) => x.ayrilan, (v) => b.sayi(v, 1))}${satir('Çalışan (dönem sonu)', (x) => x.personel, (v) => b.sayi(v, 1))}
    ${satir('Bilinirlik', (x) => x.bilinirlik, (v) => b.yuzde(v, 1))}${satir('İtibar', (x) => x.itibar, (v) => b.yuzde(v, 1))}
    ${ids.map((id) => satir('↳ ' + adOf(id) + ' cirosu', (x) => x.magaza[id] || 0, b.para)).join('')}</table>
    <h3 style="margin-top:14px">Kümülatif nakit kâr değişimi (ilk tekrar)</h3><canvas class="grafik" id="l-grafik"></canvas>
    <p class="ipucu">± değeri, tekrarlar arasındaki %95 aralığıdır (en az 2 tekrar gerekir). Nakit kâr; prim, tazminat, izin ücreti, lojistik, vitrin malzemesi, fazla mesai, ciro kirası ve temettü dahil tüm akışları kapsar. Sonuçlar modelin yasalarından doğar; gerçek hayatta aynı sonucu garanti etmez.</p>`;
  const r0 = sonuclar[0];
  cizgi(el.querySelector('#l-grafik'), [{ ad: 'A', veri: r0.seriA, renk: '#8b95a3' }, { ad: 'B', veri: r0.seriB, renk: PALET[0] }], r0.seriA.map((_, i) => (i % 30 === 0 ? i + '. gün' : '')));
  const uygBtn = el.querySelector('#l-uygula-canli');
  if (uygBtn) uygBtn.onclick = () => {
    const uyar = [];
    for (const m of mudahaleler) {
      const res = m.tanim.uygula(app.sim, m.form);
      if (res?.hata) uyar.push(`${m.tanim.ad}: ${res.hata}`);
    }
    app.ustGuncelle();
    app.bildir(uyar.length ? 'Kısmi uygulandı: ' + uyar.join(' · ') : `"${baslik}" canlı oyuna uygulandı.`);
  };
}

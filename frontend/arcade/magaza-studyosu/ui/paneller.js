// Sekme panelleri. Her panel: {id, ad, kur(el, app), guncelle(el, app, zorla), ciz?(app, zaman)}
import { KATEGORILER, ROLLER, KONUM_TURLERI, GIDER_KALEMLERI, GIDER_GRUPLARI } from '../engine/config.js';
import { SEGMENTLER } from '../engine/sim.js';
import { HAVA_AD, GUN_ADLARI, AY_ADLARI, tarihEkle } from '../engine/takvim.js';
import { verim, satisGucu } from '../engine/insan.js';
import { MagazaCizici, HaritaCizici } from './cizim.js';
import { cizgi, cubuk, isi, huni, PALET, kisaSayi } from './grafik.js';
import { adminKur } from './admin.js';
import { labKur } from './lab.js';

const $ = (el, s) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kpi = (ad, deger, ek = '') => `<div class="kpi"><small>${ad}</small><b>${deger}</b>${ek}</div>`;
const degisim = (yeni, eski) => {
  if (!eski || !isFinite(yeni / eski)) return '';
  const p = (yeni - eski) / Math.abs(eski); /* zarardan kâra geçiş artıştır */ return `<i class="${p >= 0 ? 'art' : 'az'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p * 100).toFixed(1).replace('.', ',')}%</i>`;
};
const ayEtiket = (a) => { const [y, m] = a.split('-'); return AY_ADLARI[+m - 1].slice(0, 3) + ' ' + y.slice(2); };
const barHtml = (v, renk) => `<div class="bar"><i style="width:${Math.max(0, Math.min(1, v)) * 100}%;background:${renk || 'var(--yesil)'}"></i></div>`;
const MAG_RENK = ['#f4b860', '#5ec2b7', '#e86f68', '#8fa8ff', '#c792ea', '#9ccc65', '#ffcb6b', '#4fc3f7'];
const magRenk = (sim, id) => MAG_RENK[sim.d.magazalar.findIndex((m) => m.id === id) % MAG_RENK.length];
const sonAylar = (m, n = 12) => m.aylik.slice(-n);
const ort = (dizi, k) => (dizi.length ? dizi.reduce((s, x) => s + (x[k] || 0), 0) / dizi.length : 0);
const top = (dizi, k) => dizi.reduce((s, x) => s + (x[k] || 0), 0);

// Gider kalemlerini gruplara topla (ürün / personel / kira & yer / işletme / diğer)
function gruplar(f) { const g = {}; for (const [k, , gr] of GIDER_KALEMLERI) g[gr] = (g[gr] || 0) + (f?.[k] || 0); return g; }
const GRUP_RENK = { urun: '#8fa8ff', personel: '#5ec2b7', yer: '#f4b860', isletme: '#c792ea', diger: '#9aa3b2' };
// Yığılmış maliyet çubuğu: ciroya göre her grubun payı
function maliyetCubuk(f, b) {
  const ciro = f?.ciro || 0; if (!ciro) return '<p class="soluk">Bu ay henüz ciro yok.</p>';
  const g = gruplar(f); const gider = Object.values(g).reduce((a, x) => a + x, 0); const kar = ciro - gider;
  const parca = Object.entries(g).filter(([, v]) => v > 0).map(([k, v]) => `<i title="${GIDER_GRUPLARI[k]} ${b.para(v)}" style="width:${Math.min(100, v / ciro * 100)}%;background:${GRUP_RENK[k]}"></i>`).join('');
  return `<div class="yigin">${parca}</div><div class="legend kucuk">${Object.entries(g).filter(([, v]) => v > 0).map(([k, v]) => `<span style="--c:${GRUP_RENK[k]}">${GIDER_GRUPLARI[k]} ${b.yuzde(v / ciro, 0)}</span>`).join('')}<span style="--c:${kar >= 0 ? '#9ccc65' : '#e86f68'}">Katkı ${b.yuzde(kar / ciro, 0)}</span></div>`;
}
const IS_AD = { vitrin: 'Vitrin değişimi', koleksiyon: 'Koleksiyon geçişi', sayim: 'Stok sayımı', indirim: 'İndirim hazırlığı (etiket, yerleşim)' };
const CIKIS_AD = { istifa: 'İstifa', deneme: 'Deneme süresi', evlilik: 'Evlilik', askerlik: 'Askerlik', emeklilik: 'Emeklilik', performans: 'Performans feshi', hakli_fesih: 'Haklı fesih (md.25)', kapanis: 'Mağaza kapanışı', yonetim: 'Yönetim kararı', zorunlu: 'Sağlık / zorunlu neden', sozlesme: 'Belirli süreli sözleşme bitti', transfer: 'Transfer / terfi' };

// Son N günün mağaza ölçümleri
function sonGun(m, n = 30) { return m.gunluk.slice(-n); }
function topla(gunler) {
  const t = {}; for (const g of gunler) for (const k in g) if (typeof g[k] === 'number') t[k] = (t[k] || 0) + g[k];
  t.donusum = t.giren ? t.islem / t.giren : 0; t.atv = t.islem ? t.ciro / t.islem : 0; t.upt = t.islem ? t.adet / t.islem : 0; t.splh = t.personelSaat ? t.ciro / t.personelSaat : 0;
  return t;
}

// ================= GENEL BAKIŞ =================
const genel = {
  id: 'genel', ad: '🏙 Genel Bakış',
  kur(el, app) {
    el.innerHTML = `
      <div class="kpi-sira" id="g-kpi"></div>
      <div class="izgara g21">
        <div class="kart"><h3>Kotyaion şehri <span class="sag"><select id="g-katman" aria-label="Harita katmanı"><option value="">Mağazalar</option><option value="bilinirlik">Marka bilinirliği</option><option value="cekim">Müşteri çekimi</option></select></span></h3><canvas class="harita" id="g-harita"></canvas>
          <div class="legend"><span style="--c:#f4b860">Aizanoi mağazası</span><span style="--c:#8fa8ff">Kurulumda</span><span style="--c:#5b6170">Rakip</span><span style="--c:transparent;border:1px dashed #aaa">Boş aday yer (tıkla → aç)</span></div></div>
        <div class="kart"><h3>Son olaylar</h3><div class="kronik" id="g-kronik" style="max-height:430px"></div></div>
      </div>
      <div class="izgara g2" style="margin-top:12px">
        <div class="kart"><h3>Günlük ciro (son 90 gün) <span class="sag soluk">mağaza + online</span></h3><canvas class="grafik" id="g-ciro"></canvas></div>
        <div class="kart"><h3>Aylık mağaza cirosu</h3><canvas class="grafik" id="g-aylik"></canvas></div>
      </div>
      <div class="izgara g4" style="margin-top:12px" id="g-magazalar"></div>`;
    this.harita = new HaritaCizici($(el, '#g-harita'));
    $(el, '#g-harita').onclick = (e) => {
      const r = e.target.getBoundingClientRect(); const id = this.harita.tikla(e.clientX - r.left, e.clientY - r.top);
      if (!id) return;
      const m = app.sim.d.magazalar.find((x) => x.yer === id && x.durum !== 'kapali');
      if (m) { app.seciliMagaza = m.id; app.sekmeAc('magaza'); }
      else { app.adminHedefYer = id; app.sekmeAc('admin'); }
    };
    if (this.katman) $(el, '#g-katman').value = this.katman;
    $(el, '#g-katman').onchange = (e) => { this.katman = e.target.value; };
  },
  ciz(app) { this.harita?.ciz(app.sim, { katman: this.katman, ciro: (m) => kisaSayi(sonAylar(m, 1)[0]?.ciro || m.gun.ciro) + '/ay' }); },
  guncelle(el, app, zorla) {
    const s = app.sim, d = s.d, b = app.bicim;
    const ay = d.seri.aylik; const son = ay[ay.length - 1], once = ay[ay.length - 2];
    const g30 = d.seri.gunluk.slice(-30);
    const ciro30 = top(g30, 'ciro'), online30 = top(g30, 'online');
    $(el, '#g-kpi').innerHTML = [
      kpi('Son 30 gün mağaza cirosu', b.para(ciro30)),
      kpi('Son 30 gün online', b.para(online30)),
      kpi('Geçen ay net kâr', son ? b.para(son.kar) : '—', son && once ? degisim(son.kar, once.kar) : ''),
      kpi('Marka bilinirliği', b.yuzde(s.ortalamaBilinirlik(), 0)),
      kpi('Marka itibarı', b.yuzde(d.marka.itibar, 0)),
      kpi('Sadakat üyesi', b.sayi(d.marka.uyeler)),
      kpi('Çalışan', b.sayi(Object.keys(d.kisiler).length) + (d.acikPozisyonlar.length ? ` <small class="az">${d.acikPozisyonlar.length} açık</small>` : '')),
    ].join('');
    $(el, '#g-kronik').innerHTML = d.kronik.slice(-40).reverse().map((k) => `<div><span class="z">${esc(k.tarih.slice(5))} ${esc(k.saat)}</span><span>${esc(k.metin)}</span></div>`).join('');
    if (zorla || !this.sonGrafik || performance.now() - this.sonGrafik > 1500) {
      this.sonGrafik = performance.now();
      const g = d.seri.gunluk.slice(-90);
      cizgi($(el, '#g-ciro'), [{ ad: 'Mağaza', veri: g.map((x) => x.ciro) }, { ad: 'Online', veri: g.map((x) => x.online), renk: PALET[3] }], g.map((x) => x.tarih.slice(5)), { alan: true });
      const am = ay.slice(-18);
      cizgi($(el, '#g-aylik'), d.magazalar.filter((m) => m.aylik.length).map((m) => ({ ad: m.ad.split(' ')[0], renk: magRenk(s, m.id), veri: am.map((a) => a.magaza[m.id] ?? null) })), am.map((a) => ayEtiket(a.ay)));
    }
    $(el, '#g-magazalar').innerHTML = d.magazalar.filter((m) => m.durum !== 'kapali').map((m) => {
      const t = topla(sonGun(m, 30)); const mud = s.kisi(m.mudur);
      return `<div class="kart mini-magaza" data-m="${esc(m.id)}"><h3><span style="color:${magRenk(s, m.id)}">■</span> <button class="ad-btn" data-git="${esc(m.id)}">${esc(m.ad)}</button> <span class="sag etiket ${m.durum === 'acik' ? 'yesil' : 'vurgu'}">${m.durum === 'acik' ? KONUM_TURLERI[m.tur].ad : 'Kurulum · ' + (m.kurulumBitis - d.gun) + ' gün'}</span></h3>
        ${m.durum === 'acik' ? `<div class="kisi-kart"><dt>30 gün ciro</dt><dd><b>${b.para(t.ciro || 0)}</b></dd><dt>Dönüşüm</dt><dd>${b.yuzde(t.donusum)}</dd><dt>Sepet</dt><dd>${b.para(t.atv)} · ${b.sayi(t.upt, 2)} adet</dd>
        <dt>Şu an içeride</dt><dd>${m.musteriler.length} müşteri · ${m.anlikPersonel?.vardiyada.length || 0} personel</dd><dt>Müdür</dt><dd>${mud ? mud.ad : '<span class="az">boş</span>'}</dd><dt>İtibar</dt><dd>${barHtml(m.itibar)}</dd><dt>Vitrin</dt><dd>${barHtml(m.vitrin ?? m.vm, '#f4b860')}</dd></div>
        <small class="soluk">Bu ay maliyet / ciro</small>${maliyetCubuk(d.finansAy?.magaza[m.id], b)}` : `<p class="soluk">${m.m2} m² · açılış ${tarihEkle(d.tarih, m.kurulumBitis - d.gun)}</p>`}</div>`;
    }).join('');
    el.querySelectorAll('.mini-magaza').forEach((k) => k.onclick = () => { app.seciliMagaza = k.dataset.m; app.sekmeAc('magaza'); });
  },
};

// ================= MAĞAZA (canlı) =================
const magaza = {
  id: 'magaza', ad: '🏬 Mağaza',
  kur(el, app) {
    const s = app.sim;
    if (!s.magaza(app.seciliMagaza) || s.magaza(app.seciliMagaza).durum !== 'acik') app.seciliMagaza = s.aktifMagazalar()[0]?.id;
    el.innerHTML = `
      <div class="satir" style="margin-bottom:10px" id="mg-sec"></div>
      <div class="izgara g31">
        <div class="kart"><h3 id="mg-baslik">Mağaza <span class="sag soluk">Kişiye tıkla → kart · Raf üstündeki kırmızı nokta = stok bitiyor</span></h3><canvas class="magaza" id="mg-cv"></canvas>
          <div class="legend" style="margin-top:6px">${KATEGORILER.map((k) => `<span style="--c:${k.renk}">${k.ad}</span>`).join('')}</div></div>
        <div>
          <div class="kart" id="mg-canli"></div>
          <div class="kart" style="margin-top:12px" id="mg-kisi"><h3>Seçili kişi</h3><p class="soluk">Mağaza görüntüsünde bir kişiye tıklayın.</p></div>
        </div>
      </div>
      <div class="izgara g2" style="margin-top:12px">
        <div class="kart" id="mg-isler"></div>
        <div class="kart" id="mg-maliyet"></div>
      </div>
      <div class="izgara g3" style="margin-top:12px">
        <div class="kart"><h3>Bugün saatlik ciro ve giren müşteri</h3><canvas class="grafik" id="mg-saat"></canvas></div>
        <div class="kart"><h3>Son 60 gün: ciro & dönüşüm</h3><canvas class="grafik" id="mg-60"></canvas></div>
        <div class="kart"><h3>Ortalama doluluk (gün × saat)</h3><canvas class="grafik" id="mg-isi"></canvas></div>
      </div>`;
    this.cizici = new MagazaCizici($(el, '#mg-cv'));
    $(el, '#mg-cv').onclick = (e) => { const r = e.target.getBoundingClientRect(); this.secili = this.cizici.tikla(e.clientX - r.left, e.clientY - r.top); this.kisiKart(el, app); };
    $(el, '#mg-cv').onmousemove = (e) => {
      const kutu = document.getElementById('ipucu-kutu'); if (!kutu) return;
      const r = e.target.getBoundingClientRect();
      const raf = this.cizici.rafBul(e.clientX - r.left, e.clientY - r.top);
      if (!raf) { kutu.classList.remove('on'); return; }
      kutu.innerHTML = `<div class="t">${esc(raf.ad)} rafı</div><div class="s">Rafta <b>${raf.raf} / ${raf.hedef}</b></div><div class="s">Arka depoda <b>${raf.depo}</b></div>`;
      kutu.style.left = Math.max(8, Math.min(window.innerWidth - 180, e.clientX + 14)) + 'px';
      kutu.style.top = Math.max(8, Math.min(window.innerHeight - 90, e.clientY - 70)) + 'px';
      kutu.classList.add('on');
    };
    $(el, '#mg-cv').onmouseleave = () => document.getElementById('ipucu-kutu')?.classList.remove('on');
    this.secButon(el, app);
  },
  secButon(el, app) {
    $(el, '#mg-sec').innerHTML = app.sim.aktifMagazalar().map((m) => `<button class="btn ${m.id === app.seciliMagaza ? 'ana' : ''}" data-m="${m.id}" aria-pressed="${m.id === app.seciliMagaza}">${esc(m.ad)}</button>`).join('');
    el.querySelectorAll('#mg-sec button').forEach((b) => b.onclick = () => { app.seciliMagaza = b.dataset.m; this.secili = null; app.odakKoru(() => { this.secButon(el, app); this.guncelle(el, app, true); }); });
  },
  ciz(app, zaman) { const m = app.sim.magaza(app.seciliMagaza); this.cizici.hizCarpani = Math.min(8, Math.max(1, app.hiz)); this.cizici?.ciz(app.sim, m, zaman); },
  kisiKart(el, app) {
    const s = app.sim, b = app.bicim, id = this.secili; const kutu = $(el, '#mg-kisi');
    if (!id) { kutu.innerHTML = '<h3>Seçili kişi</h3><p class="soluk">Mağaza görüntüsünde bir kişiye tıklayın.</p>'; return; }
    const k = s.kisi(id);
    if (k) { kutu.innerHTML = '<h3>Personel</h3>' + kisiKartHtml(s, k, b); return; }
    const m = s.magaza(app.seciliMagaza); const c = m?.musteriler?.find((x) => x.id === id);
    if (!c) { kutu.innerHTML = '<h3>Seçili kişi</h3><p class="soluk">Müşteri mağazadan ayrıldı.</p>'; return; }
    const DUR = { bakiyor: 'Rafa bakıyor', yardim: 'Yardım bekliyor', kabinKuyruk: 'Kabin sırasında', kabin: 'Kabinde deniyor', kasa: 'Kasa sırasında' };
    kutu.innerHTML = `<h3>Müşteri</h3><dl class="kisi-kart"><dt>Segment</dt><dd>${c.seg.ad}</dd><dt>Ne arıyor</dt><dd>${KATEGORILER.find((x) => x.id === c.kat).ad}</dd><dt>Durum</dt><dd>${DUR[c.durum] || c.durum}</dd>
      <dt>Geliş</dt><dd>${c.hedefli ? 'Bilerek geldi (hedefli)' : 'Vitrinden girdi'}</dd><dt>Üye</dt><dd>${c.uye ? 'Evet' : 'Hayır'}</dd><dt>Yardım</dt><dd>${c.yardimAldi ? 'Aldı (' + (s.kisi(c.yardimci)?.ad || '') + ')' : c.yardimIster ? (c.yardimKacti ? '<span class="az">İstedi, alamadı</span>' : 'İstiyor') : 'İstemiyor'}</dd>
      <dt>Sepet</dt><dd>${c.sepet.length ? c.sepet.length + ' ürün · ' + b.para(c.sepetTutar) : '—'}</dd><dt>İçeride</dt><dd>${c.sure * 5} dk</dd></dl>`;
  },
  guncelle(el, app, zorla) {
    const s = app.sim, b = app.bicim, d = s.d; const m = s.magaza(app.seciliMagaza); if (!m) return;
    const mud = s.kisi(m.mudur);
    $(el, '#mg-baslik').firstChild.textContent = `${m.ad} · ${m.m2} m² · ${KONUM_TURLERI[m.tur].ad} `;
    const g = m.gun; const vard = m.anlikPersonel?.vardiyada || [];
    const bekleyen = m.musteriler.filter((c) => c.durum === 'yardim').length;
    $(el, '#mg-canli').innerHTML = `<h3>Canlı · ${s.saatMetni()}</h3>
      <div class="kpi-sira" style="grid-template-columns:1fr 1fr">${kpi('İçeride', m.musteriler.length)}${kpi('Kasa sırası', m.kuyruk.length)}${kpi('Vardiyada', vard.length + ' / ' + m.personel.length)}${kpi('Yardım bekleyen', bekleyen)}${kpi('Bugün ciro', b.para(g.ciro))}${kpi('Bugün işlem', g.islem)}</div>
      <dl class="kisi-kart"><dt>Önünden geçen</dt><dd>${b.sayi(g.gecen)}</dd><dt>Giren</dt><dd>${g.giren} <span class="soluk">(${g.hedefli} hedefli)</span></dd><dt>Dönüşüm</dt><dd>${b.yuzde(g.giren ? g.islem / g.giren : 0)}</dd>
      <dt>Yardım karşılama</dt><dd>${b.yuzde(g.yardimIstek ? g.yardimAlan / g.yardimIstek : 1, 0)}</dd><dt>Kayıp satış</dt><dd>stok ${g.kayipStok} · kuyruk ${g.kayipKuyruk}</dd>
      <dt>Müdür</dt><dd>${mud ? mud.ad : '<span class="az">Boş!</span>'}</dd><dt>Mağaza düzeni</dt><dd>${barHtml(m.duzen)}</dd><dt>Görsel düzen (VM)</dt><dd>${barHtml(m.vm, '#f4b860')}</dd><dt>NPS</dt><dd>${m.nps != null ? Math.round(m.nps * 100) : '—'}</dd></dl>`;
    // Mağaza işleri: vitrin/dekor durumu, iş kuyruğu, arka depo → raf akışı
    const op = s.op(); const vitrinYas = d.gun - (m.vitrinSonGun ?? d.gun);
    const depo = KATEGORILER.reduce((a, k) => a + (m.stok[k.id].depo || 0), 0), raf = KATEGORILER.reduce((a, k) => a + m.stok[k.id].adet, 0);
    $(el, '#mg-isler').innerHTML = `<h3>Mağaza işleri <span class="sag soluk">vitrini ve rafları personel yapar · otomatik yenileme yok</span></h3>
      <dl class="kisi-kart"><dt>Vitrin tazeliği</dt><dd>${barHtml(m.vitrin ?? 0, '#f4b860')} <span class="soluk">${vitrinYas} gün önce değişti · döngü ${op.vitrin_degisim_gun} gün</span></dd>
      <dt>Dekor / mobilya</dt><dd>${barHtml(m.dekor ?? 0, '#8fa8ff')} <span class="soluk">yenileme: Yönetim sekmesi (yatırım)</span></dd>
      <dt>Raf / arka depo</dt><dd>${b.sayi(raf)} adet rafta · ${b.sayi(depo)} adet depoda</dd>
      <dt>Bugün</dt><dd>${b.sayi(g.rafaDizilen || 0)} adet rafa dizildi · ${b.sayi((g.isDk || 0) / 60, 1)} iş saati · depodan getirilen ${g.depodanGetir || 0}</dd>
      <dt>Rafta yok kaybı</dt><dd class="${(g.kayipRafBos || 0) > 0 ? 'az' : ''}">${g.kayipRafBos || 0} müşteri <span class="soluk">(ürün depoda vardı, rafta yoktu)</span></dd></dl>
      <h3 style="margin-top:10px">İş kuyruğu</h3>${m.isler.length ? m.isler.map((is) => `<div class="is-satir"><span>${IS_AD[is.tur] || is.tur} <span class="soluk">· ${d.gun - is.acilis} gündür · kalan ${b.sayi(is.kalanDk / 60, 1)} sa</span></span>${barHtml(1 - is.kalanDk / Math.max(1, is.toplamDk), (d.gun - is.acilis) >= op.mesaiyle_tamamla_gun - 1 ? '#e86f68' : '#5ec2b7')}</div>`).join('') : '<p class="soluk">Bekleyen iş yok.</p>'}
      <p class="ipucu">Boştaki personel önce rafı en boş kategoriyi depodan doldurur, sonra sıradaki işe geçer. ${op.mesaiyle_tamamla_gun} günde bitmeyen iş kapanıştan sonra fazla mesaiyle tamamlanır (ek maliyet). [Ton 2009; DeHoratius & Raman 2008]</p>`;
    const fm = d.finansAy?.magaza[m.id] || {};
    const satir = GIDER_KALEMLERI.filter(([k]) => fm[k] > 0.5);
    $(el, '#mg-maliyet').innerHTML = `<h3>Bu ayın maliyetleri <span class="sag soluk">${d.finansAy?.ay || ''} · ay içi birikim</span></h3>${maliyetCubuk(fm, b)}
      <table class="sik"><tr><th>Kalem</th><th>Tutar</th><th>Ciroya</th></tr><tr><td><b>Ciro</b></td><td><b>${b.para(fm.ciro || 0)}</b></td><td></td></tr>
      ${satir.map(([k, ad, gr]) => `<tr><td><span class="nokta" style="background:${GRUP_RENK[gr]}"></span>${ad}</td><td>${b.para(fm[k])}</td><td class="soluk">${fm.ciro ? b.yuzde(fm[k] / fm.ciro, 1) : ''}</td></tr>`).join('')}
      </table><p class="ipucu">Prim ve ciro payı kirası ay sonunda yazılır. Personel = brüt ücret + SGK işveren payı + yan haklar (yemek/yol).</p>`;
    if (this.secili) this.kisiKart(el, app);
    if (zorla || !this.sonGrafik || performance.now() - this.sonGrafik > 1200) {
      this.sonGrafik = performance.now();
      const { ac, kp } = s.calismaSaatleri(); // 12 dilim açık saatlere yayılır
      const saatler = Array.from({ length: 12 }, (_, i) => `${ac + Math.floor(i * (kp - ac) / 12)}`);
      cizgi($(el, '#mg-saat'), [{ ad: 'Ciro', veri: g.saatCiro }, { ad: 'Giren ×10', veri: g.saatGiren.map((x) => x * 10), renk: PALET[1] }], saatler);
      const gg = sonGun(m, 60);
      cizgi($(el, '#mg-60'), [{ ad: 'Ciro', veri: gg.map((x) => x.ciro) }, { ad: 'Dönüşüm ×100k', veri: gg.map((x) => x.donusum * 100000), renk: PALET[2] }], gg.map((x) => x.tarih.slice(5)));
      const mat = m.isi.map((r, i) => r.map((v, j) => (m.isiSay[i][j] ? v / m.isiSay[i][j] : 0)));
      isi($(el, '#mg-isi'), [1, 2, 3, 4, 5, 6, 0].map((i) => mat[i]), [1, 2, 3, 4, 5, 6, 0].map((i) => GUN_ADLARI[i]), saatler, { bicim: (v) => v.toFixed(0) });
    }
  },
};

export function kisiKartHtml(s, k, b) {
  const m = s.magaza(k.magaza); const c = s.kisiMaliyet(k); const gun = s.d.gun;
  const deneme = k.kidemGun < (s.ayar.insan_kaynaklari.deneme_suresi_gun ?? 60);
  const durum = [(k.izinBitis || 0) > gun && `<span class="etiket vurgu">yıllık izinde (${k.izinBitis - gun} gün)</span>`, (k.raporBitis || 0) > gun && '<span class="etiket kirmizi">raporlu</span>',
    (k.oryantasyon || 0) > 0 && '<span class="etiket">oryantasyonda</span>', deneme && '<span class="etiket">deneme süresinde</span>'].filter(Boolean).join(' ');
  const cik = s.cikisOnizle?.(k.id);
  return `<dl class="kisi-kart"><dt>Ad</dt><dd><b>${k.ad}</b> <span class="etiket vurgu">${ROLLER[k.rol].ad}</span> <span class="etiket">${k.calisma === 'PT' ? 'yarı zamanlı' : 'tam zamanlı'}</span></dd>
    <dt>Mağaza</dt><dd>${m?.ad || '—'}</dd><dt>Yaş / cinsiyet</dt><dd>${k.yas} · ${k.cinsiyet === 'K' ? 'Kadın' : 'Erkek'} · ${k.ogrenim}</dd>
    <dt>Kıdem</dt><dd>${Math.round(k.kidemGun / 30)} ay (rolde ${Math.round(k.rolGun / 30)} ay) ${durum}</dd><dt>Net ücret</dt><dd>${b.para(k.ucret)}/ay ${k.primAy ? '· son prim ' + b.para(k.primAy) : ''}</dd>
    <dt>İşverene maliyet</dt><dd><b>${b.para(c.toplam)}</b>/ay <span class="soluk">= brüt ${b.para(c.brut)} + SGK ${b.para(c.sgk)} + yan hak ${b.para(c.yanHak)} (net'in ${(c.toplam / Math.max(1, c.net)).toFixed(2).replace('.', ',')} katı)</span></dd>
    <dt>Yıllık izin</dt><dd>${b.sayi(k.izinBakiye || 0, 0)} gün bakiye</dd>
    ${cik ? `<dt>Bugün çıkarılırsa</dt><dd class="${cik.toplam > 0 ? 'az' : ''}">${cik.toplam > 0 ? `${b.para(cik.toplam)} <span class="soluk">(${[cik.kidem > 0 && 'kıdem ' + b.para(cik.kidem), cik.ihbar > 0 && 'ihbar ' + b.para(cik.ihbar), cik.izin > 0 && 'izin ' + b.para(cik.izin)].filter(Boolean).join(' · ')})</span>` : 'tazminatsız'}${deneme ? ' <span class="soluk">deneme süresi</span>' : ''}</dd>` : ''}
    <dt>Satış becerisi</dt><dd>${barHtml(k.satis)}</dd><dt>Liderlik</dt><dd>${barHtml(k.liderlik, '#8fa8ff')}</dd><dt>Süreç disiplini</dt><dd>${barHtml(k.disiplin, '#c792ea')}</dd><dt>Koçluk</dt><dd>${barHtml(k.kocluk, '#9ccc65')}</dd>
    <dt>Moral</dt><dd>${barHtml(k.moral, k.moral < 0.45 ? '#e86f68' : '#5ec2b7')}</dd><dt>Yorgunluk</dt><dd>${barHtml(k.yorgunluk, '#e86f68')}</dd><dt>Verim</dt><dd>${b.yuzde(verim(k), 0)}</dd>
    <dt>Ayrılma riski</dt><dd>${b.yuzde(k.ayrilmaRiski || 0)} / ay</dd><dt>Bu ay</dt><dd>${b.para(k.aySatis)} satış · ${k.ayYardim} yardım · ${b.sayi(k.ayCalisilanSaat)} saat</dd>
    <dt>Vardiya</dt><dd>${k.vardiya ? `${k.vardiya.bas}:00–${k.vardiya.bit}:00` : k.egitimde ? 'Akademide' : 'Bugün yok'} · haftalık izin: ${k.izinGunleri.map((g) => GUN_ADLARI[g].slice(0, 3)).join(', ')}</dd>
    <dt>Eğitim</dt><dd>${k.egitim} modül</dd><dt>Geçmiş</dt><dd>${k.gecmis.slice(-4).map((x) => x.olay).join(' · ') || '—'}</dd></dl>`;
}

// ================= PERSONEL =================
const personel = {
  id: 'personel', ad: '👥 Personel',
  kur(el, app) {
    el.innerHTML = `<div class="kpi-sira" id="p-kpi"></div>
      <div class="izgara g31"><div class="kart"><h3>Kadro <span class="sag"><select id="p-filtre" aria-label="Mağaza süz"><option value="">Tüm mağazalar</option>${app.sim.d.magazalar.filter((m) => m.durum !== 'kapali').map((m) => `<option value="${m.id}">${m.ad}</option>`).join('')}</select></span></h3><div class="tablo-kap" id="p-tablo"></div><p class="ipucu">MM: mağaza müdürü · MY: müdür yardımcısı · SD: satış danışmanı · KS: kasiyer · DP: depo · FT: tam zamanlı · PT: yarı zamanlı</p></div>
      <div><div class="kart" id="p-kart"><h3>Kişi kartı</h3><p class="soluk">Tablodan birini seçin.</p></div><div class="kart" style="margin-top:12px" id="p-islem"></div></div></div>
      <div class="izgara g3" style="margin-top:12px">
        <div class="kart"><h3>Aylık ayrılan kişi (mağaza)</h3><canvas class="grafik" id="p-ayrilma"></canvas></div>
        <div class="kart"><h3>Ayrılma türü ve istifa nedenleri <span class="sag soluk">gerçek veri: istifa %62 · deneme %24 · yasal %9 · sözleşme bitişi %5</span></h3><canvas class="grafik" id="p-sebep"></canvas></div>
        <div class="kart"><h3>Açık pozisyonlar</h3><div id="p-acik" class="tablo-kap" style="max-height:180px"></div></div>
      </div>
      <div class="kart" style="margin-top:12px"><h3>Ayrılanlar (son 40)</h3><div class="tablo-kap" id="p-eski" style="max-height:260px"></div></div>`;
    if (this.filtre) $(el, '#p-filtre').value = this.filtre;
    $(el, '#p-filtre').onchange = (e) => { this.filtre = e.target.value; this.guncelle(el, app, true); };
    this.sirala = 'magaza';
  },
  guncelle(el, app, zorla) {
    const s = app.sim, b = app.bicim, d = s.d;
    const kisiler = Object.values(d.kisiler).filter((k) => !this.filtre || k.magaza === this.filtre);
    const ay = d.seri.aylik.slice(-12);
    const ayrilan12 = s.d.magazalar.reduce((a, m) => a + top(sonAylar(m), 'ayrilan'), 0);
    $(el, '#p-kpi').innerHTML = [kpi('Çalışan', kisiler.length), kpi('Ortalama moral', b.yuzde(ort(kisiler, 'moral'), 0)), kpi('Ort. kıdem', b.sayi(ort(kisiler, 'kidemGun') / 30, 1) + ' ay'),
      kpi('Yıllık ayrılma oranı', b.yuzde(ayrilan12 / Math.max(1, Object.keys(d.kisiler).length) * (12 / Math.max(1, ay.length)), 0)), kpi('Net ücret / işverene maliyet', `${b.para(top(kisiler, 'ucret'))} <small>→ ${b.para(kisiler.reduce((a, k) => a + s.kisiMaliyet(k).toplam, 0))}</small>`), kpi('Açık pozisyon', d.acikPozisyonlar.length),
      kpi('İzinde / raporlu', `${kisiler.filter((k) => (k.izinBitis || 0) > d.gun).length} / ${kisiler.filter((k) => (k.raporBitis || 0) > d.gun).length}`),
      kpi('12 ay tazminat + izin ücreti', b.para(d.eskiKisiler.filter((e) => e.gun > d.gun - 365).reduce((a, e) => a + (e.kidemTaz || 0) + (e.ihbarTaz || 0) + (e.izinUcret || 0), 0))),
      kpi('Riskli (aylık >%8)', kisiler.filter((k) => (k.ayrilmaRiski || 0) > 0.08).length)].join('');
    if (!zorla && performance.now() - (this.son || 0) < 2000) return; this.son = performance.now();
    const sirali = kisiler.sort((a, x) => (a.magaza + Object.keys(ROLLER).indexOf(a.rol)).localeCompare(x.magaza + Object.keys(ROLLER).indexOf(x.rol)));
    const yokMu = (k) => ((k.izinBitis || 0) > d.gun ? 'yıllık izin' : (k.raporBitis || 0) > d.gun ? 'rapor' : (k.oryantasyon || 0) > 0 ? 'oryantasyon' : k.egitimde ? 'eğitim' : 'izin');
    $(el, '#p-tablo').innerHTML = `<table><tr><th>Ad</th><th>Mağaza</th><th>Rol</th><th>Yaş</th><th>Kıdem</th><th title="net ücret → işverene aylık maliyet">Ücret → işverene</th><th>Satış</th><th>Moral</th><th>Risk/ay</th><th>Bu ay satış</th><th>Vardiya</th></tr>
      ${sirali.map((k) => `<tr data-k="${k.id}" class="${this.secili === k.id ? 'secili' : ''}"><td><button class="ad-btn" data-kisi="${k.id}" aria-pressed="${this.secili === k.id}">${esc(k.ad)}</button></td><td>${s.magaza(k.magaza)?.ad.split(' ')[0] || ''}</td><td title="${ROLLER[k.rol].ad}, ${k.calisma === 'PT' ? 'yarı' : 'tam'} zamanlı">${k.rol}<span class="soluk">·${k.calisma}</span></td><td>${k.yas}</td><td>${Math.round(k.kidemGun / 30)} ay${k.kidemGun < (s.ayar.insan_kaynaklari.deneme_suresi_gun ?? 60) ? ' <span class="etiket">deneme</span>' : ''}</td><td>${b.para(k.ucret)} <span class="soluk">→ ${b.para(s.kisiMaliyet(k).toplam)}</span></td>
      <td title="verim ${b.yuzde(verim(k), 0)}">${barHtml(k.satis)}</td><td>${barHtml(k.moral, k.moral < 0.45 ? '#e86f68' : '#5ec2b7')}</td><td class="${(k.ayrilmaRiski || 0) > 0.08 ? 'az' : ''}">${b.yuzde(k.ayrilmaRiski || 0)}</td><td>${b.para(k.aySatis)}</td><td>${k.vardiya ? k.vardiya.bas + '–' + k.vardiya.bit : yokMu(k)}</td></tr>`).join('')}</table>`;
    el.querySelectorAll('#p-tablo tr[data-k]').forEach((tr) => tr.onclick = () => { this.secili = tr.dataset.k; app.panelGuncelle(true); });
    const sk = s.kisi(this.secili);
    if (sk) {
      $(el, '#p-kart').innerHTML = '<h3>Kişi kartı</h3>' + kisiKartHtml(s, sk, b);
      const aktifEl = document.activeElement;
      // İşlem formunda biri seçim yaparken yeniden çizme: açık liste kapanır, yazılan ücret silinirdi
      const formdaMi = !!aktifEl && $(el, '#p-islem').contains(aktifEl);
      if (zorla || this.sonIslemKisi !== sk.id || !formdaMi) {
        this.sonIslemKisi = sk.id;
        const magazalar = s.aktifMagazalar().filter((m) => m.id !== sk.magaza);
        $(el, '#p-islem').innerHTML = `<h3>İşlemler</h3><div class="form">
          <label>Başka mağazaya taşı<select id="pi-tasi"><option value="">—</option>${magazalar.map((m) => `<option value="${esc(m.id)}">${esc(m.ad)}</option>`).join('')}</select></label>
          <label>Rol değiştir / terfi<select id="pi-rol"><option value="">—</option>${Object.entries(ROLLER).filter(([r]) => r !== sk.rol).map(([r, v]) => `<option value="${r}">${v.ad}</option>`).join('')}</select></label>
          <label>Aylık ücret (${s.ayar.para})<input id="pi-ucret" type="number" value="${sk.ucret}"></label>
          <label>&nbsp;<div class="satir"><button class="btn" id="pi-egitim">Akademiye gönder (£60)</button><button class="btn tehlike" id="pi-cikar">İşten çıkar</button></div></label></div>`;
        $(el, '#pi-tasi').onchange = (e) => { if (e.target.value) { s.kisiTasi(sk.id, e.target.value); app.bildir(`${sk.ad} taşındı.`); this.guncelle(el, app, true); } };
        $(el, '#pi-rol').onchange = (e) => { if (e.target.value) { s.terfi(sk.id, e.target.value); app.bildir(`${sk.ad}: yeni rol.`); this.guncelle(el, app, true); } };
        $(el, '#pi-ucret').onchange = (e) => { const u = Number(e.target.value); if (!(u > 0)) { e.target.value = sk.ucret; app.bildir('⚠ Geçerli bir ücret yazın.'); return; } s.ucretDegistir(sk.id, u); app.bildir('Ücret güncellendi.'); };
        $(el, '#pi-egitim').onclick = () => { const r = s.egitimeGonder(sk.id); app.bildir(r.ok ? 'Akademiye gönderildi (2 gün).' : r.hata); };
        $(el, '#pi-cikar').onclick = () => {
          const on = s.cikisOnizle(sk.id); if (!on) { this.secili = null; this.guncelle(el, app, true); return; }
          const detay = on.toplam > 0 ? `Ödenecek: ${b.para(on.toplam)} (kıdem ${b.para(on.kidem)}, ihbar ${b.para(on.ihbar)}, kullanılmamış izin ${b.para(on.izin)}). Ayrıca yerine işe alım ve oryantasyon maliyeti doğar.` : 'Deneme süresinde: tazminat yok.';
          if (confirm(`${sk.ad} işten çıkarılsın mı?\n${detay}`)) { const r = s.isten_cikar(sk.id); app.bildir(`Çıkarıldı. Ödenen ${b.para(r.tazminat)}.`); this.secili = null; this.guncelle(el, app, true); }
        };
      }
    } else if (this.secili || this.sonIslemKisi) {
      this.secili = null; this.sonIslemKisi = null;
      $(el, '#p-kart').innerHTML = '<h3>Kişi kartı</h3><p class="soluk">Tablodan birini seçin.</p>';
      $(el, '#p-islem').innerHTML = '';
    }
    const am = s.d.seri.aylik.slice(-18).map((a) => a.ay);
    cubuk($(el, '#p-ayrilma'), am.map((a) => s.d.magazalar.reduce((t, m) => t + (m.aylik.find((x) => x.ay === a)?.ayrilan || 0), 0)), am.map(ayEtiket), { renkler: ['#e86f68'] });
    // Tür (istifa, deneme, evlilik…) ve istifa içinde neden grubu
    const GRUP_AD = { kisisel: 'İstifa · kişisel', ucret: 'İstifa · ücret', yonetici: 'İstifa · yönetici', is_kosullari: 'İstifa · iş koşulları', kariyer: 'İstifa · kariyer' };
    const seb = {}; for (const e of d.eskiKisiler) { const a = e.tur === 'istifa' && e.grup ? GRUP_AD[e.grup] || 'İstifa' : CIKIS_AD[e.tur] || e.sebep; seb[a] = (seb[a] || 0) + 1; }
    const sebS = Object.entries(seb).sort((a, x) => x[1] - a[1]).slice(0, 9);
    cubuk($(el, '#p-sebep'), sebS.map((x) => x[1]), sebS.map((x) => x[0]), { yatay: true, renkler: PALET });
    $(el, '#p-acik').innerHTML = d.acikPozisyonlar.length ? `<table><tr><th>Mağaza</th><th>Rol</th><th>Tip</th><th>Açık gün</th><th>Tahmini dolum</th></tr>${d.acikPozisyonlar.map((p) => `<tr><td>${s.magaza(p.magaza)?.ad}</td><td>${ROLLER[p.rol].ad}</td><td>${p.pt ? 'Yarı zamanlı' : 'Tam zamanlı'}</td><td>${d.gun - p.acilis}</td><td>${Math.max(0, p.dolum - d.gun)} gün</td></tr>`).join('')}</table>` : '<p class="soluk">Açık pozisyon yok.</p>';
    $(el, '#p-eski').innerHTML = `<table><tr><th>Ad</th><th>Mağaza</th><th>Rol</th><th>Kıdem</th><th>Tür</th><th>Sebep</th><th>Ödenen (kıdem+ihbar+izin)</th><th>Tarih</th></tr>${d.eskiKisiler.slice(-40).reverse().map((e) => { const od = (e.kidemTaz || 0) + (e.ihbarTaz || 0) + (e.izinUcret || 0); return `<tr><td>${e.ad}</td><td>${s.magaza(e.magaza)?.ad || ''}</td><td>${ROLLER[e.rol]?.ad || e.rol}</td><td>${Math.round(e.kidemGun / 30)} ay</td><td>${CIKIS_AD[e.tur] || '—'}${e.istemsiz ? ' <span class="etiket kirmizi">işveren</span>' : ''}</td><td>${e.sebep}</td><td>${od ? b.para(od) : '<span class="soluk">—</span>'}</td><td>${tarihEkle(s.ayar.baslangic, e.gun)}</td></tr>`; }).join('')}</table>`;
  },
};

// ================= STOK & ÜRÜN =================
const stok = {
  id: 'stok', ad: '📦 Stok & Ürün',
  kur(el) {
    el.innerHTML = `<div class="kpi-sira" id="s-kpi"></div>
      <div class="kart"><h3>Mağaza × kategori stok <span class="sag soluk">raf + arka depo / sistem kaydı · kapsama günü · yaş</span></h3><div class="tablo-kap" id="s-tablo"></div>
      <p class="ipucu">Sevkiyat önce arka depoya girer; rafa personel dizer. Sistem kaydı ile fiziksel stok arasındaki fark "hayalet stok"tur (hırsızlık, hasar, okutma hatası); kayıt dolu görünürken raf boş olabilir. Sayım personel işidir ve bunu düzeltir. [DeHoratius & Raman 2008]</p></div>
      <div class="izgara g3" style="margin-top:12px">
        <div class="kart"><h3>Merkez depo</h3><canvas class="grafik" id="s-depo"></canvas><div id="s-yolda" class="ipucu"></div></div>
        <div class="kart"><h3>Kategori satış payı (30 gün)</h3><canvas class="grafik" id="s-kat"></canvas></div>
        <div class="kart"><h3>Stoksuzluk kaybı (günlük, adet)</h3><canvas class="grafik" id="s-kayip"></canvas></div>
      </div>`;
  },
  guncelle(el, app, zorla) {
    if (!zorla && performance.now() - (this.son || 0) < 1500) return; this.son = performance.now();
    const s = app.sim, b = app.bicim, d = s.d;
    let deger = 0, hayalet = 0, adetTop = 0;
    let depoTop = 0;
    for (const m of s.aktifMagazalar()) for (const k of KATEGORILER) { const st = m.stok[k.id]; const fiz = st.adet + (st.depo || 0); deger += fiz * k.fiyat * (1 - k.marj); hayalet += Math.max(0, st.kayit - fiz); adetTop += st.adet; depoTop += st.depo || 0; }
    const depoDeger = KATEGORILER.reduce((a, k) => a + d.depo[k.id] * k.fiyat * (1 - k.marj), 0);
    const g30 = s.aktifMagazalar().flatMap((m) => sonGun(m, 30)); const t30 = topla(g30);
    $(el, '#s-kpi').innerHTML = [kpi('Mağaza stok değeri (maliyet)', b.para(deger)), kpi('Depo stok değeri', b.para(depoDeger)), kpi('Rafta / arka depoda', `${b.sayi(adetTop)} / ${b.sayi(depoTop)}`), kpi('Hayalet stok (kayıt − fiziksel)', b.sayi(hayalet)),
      kpi('30 gün stoksuzluk kaybı', b.para(t30.kayipStokTutar || 0)), kpi('30 gün fire', b.para(t30.fire || 0)), kpi('Ürün yeniliği (koleksiyon)', b.yuzde(d.marka.yenilik, 0))].join('');
    $(el, '#s-tablo').innerHTML = `<table><tr><th>Mağaza</th>${KATEGORILER.map((k) => `<th>${k.ad}</th>`).join('')}<th>Son sayım farkı</th></tr>
      ${s.aktifMagazalar().map((m) => `<tr><td>${m.ad}</td>${KATEGORILER.map((k) => { const st = m.stok[k.id]; const fiz = st.adet + (st.depo || 0); const kap = m.tahmin[k.id] > 0.01 ? fiz / m.tahmin[k.id] : 99; return `<td title="raf ${st.adet} · arka depo ${st.depo || 0} · kayıt ${st.kayit}"><b class="${st.adet <= 0 ? 'az' : ''}">${st.adet}</b><span class="soluk">+${st.depo || 0}/${st.kayit}</span> · ${kap > 98 ? '∞' : Math.round(kap)}g · ${Math.round(st.yas)}g</td>`; }).join('')}<td>${m.sonSayimFark}</td></tr>`).join('')}
      <tr><td><b>Merkez depo</b></td>${KATEGORILER.map((k) => `<td><b>${b.sayi(d.depo[k.id])}</b></td>`).join('')}<td></td></tr></table>`;
    cubuk($(el, '#s-depo'), KATEGORILER.map((k) => d.depo[k.id]), KATEGORILER.map((k) => k.ad.split(' ')[0]), { renkler: KATEGORILER.map((k) => k.renk) });
    const yolda = {}; for (const sp of d.depoSiparis) yolda[sp.kat] = (yolda[sp.kat] || 0) + sp.adet;
    $(el, '#s-yolda').textContent = 'Tedarikçiden yolda: ' + (Object.keys(yolda).length ? Object.entries(yolda).map(([k, v]) => `${KATEGORILER.find((x) => x.id === k).ad} ${v}`).join(', ') : 'yok');
    const katC = {}; for (const m of s.aktifMagazalar()) for (const k in m.ay.katCiro) katC[k] = (katC[k] || 0) + m.ay.katCiro[k];
    cubuk($(el, '#s-kat'), KATEGORILER.map((k) => katC[k.id] || 0), KATEGORILER.map((k) => k.ad), { yatay: true, renkler: KATEGORILER.map((k) => k.renk), yBicim: (v) => b.para(v) });
    const gun = d.seri.gunluk.slice(-90).map((x) => x.gun);
    cizgi($(el, '#s-kayip'), s.aktifMagazalar().map((m) => ({ ad: m.ad.split(' ')[0], renk: magRenk(s, m.id), veri: gun.map((g) => m.gunluk.find((x) => x.gun === g)?.kayipStok ?? null) })), gun.map((g) => tarihEkle(s.ayar.baslangic, g).slice(5)));
  },
};

// ================= PAZARLAMA & MARKA =================
const pazarlama = {
  id: 'pazarlama', ad: '📣 Pazarlama & Marka',
  kur(el, app) {
    el.innerHTML = `<div class="kpi-sira" id="z-kpi"></div>
      <div class="izgara g2"><div class="kart"><h3>İlçelere göre marka bilinirliği</h3><canvas class="harita" id="z-harita" style="height:360px"></canvas></div>
      <div class="kart"><h3>Bilinirlik ve itibar (zaman)</h3><canvas class="grafik" id="z-bil" style="height:150px"></canvas><h3 style="margin-top:10px">Sadakat üyeleri</h3><canvas class="grafik" id="z-uye" style="height:130px"></canvas></div></div>
      <div class="izgara g3" style="margin-top:12px"><div class="kart"><h3>Kanalların birikmiş etkisi</h3><canvas class="grafik" id="z-kanal"></canvas><p class="ipucu">Harcama birikir, günde %4 söner; etkinin getirisi azalır (log). Bütçeleri Admin → Pazarlama'dan değiştirin.</p></div>
      <div class="kart"><h3>Online kanal (aylık)</h3><canvas class="grafik" id="z-online"></canvas></div>
      <div class="kart"><h3>Müşteri segmentleri (bu ay)</h3><canvas class="grafik" id="z-seg"></canvas></div></div>`;
    this.harita = new HaritaCizici($(el, '#z-harita'));
  },
  ciz(app) { this.harita?.ciz(app.sim, { katman: 'bilinirlik' }); },
  guncelle(el, app, zorla) {
    const s = app.sim, b = app.bicim, d = s.d;
    const sonAy = d.seri.aylik[d.seri.aylik.length - 1];
    $(el, '#z-kpi').innerHTML = [kpi('Ortalama bilinirlik', b.yuzde(s.ortalamaBilinirlik(), 0)), kpi('Marka itibarı', b.yuzde(d.marka.itibar, 0)), kpi('Sadakat üyesi', b.sayi(d.marka.uyeler)), kpi('Aylık pazarlama bütçesi', b.para(Object.values(s.ayar.pazarlama).reduce((a, x) => a + x, 0))),
      kpi('Geçen ay online ciro', sonAy ? b.para(sonAy.online) : '—'), kpi('Online iade', sonAy ? b.para(sonAy.onlineIade) : '—'), kpi('Referans fiyat algısı', b.sayi(d.marka.referansFiyat, 2))].join('');
    if (!zorla && performance.now() - (this.son || 0) < 1500) return; this.son = performance.now();
    const g = d.seri.gunluk.slice(-365);
    cizgi($(el, '#z-bil'), [{ ad: 'Bilinirlik', veri: g.map((x) => x.bilinirlik) }, { ad: 'İtibar', veri: g.map((x) => x.itibar), renk: PALET[1] }], g.map((x) => x.tarih.slice(2, 7)), { h: 150, yBicim: (v) => '%' + Math.round(v * 100) });
    cizgi($(el, '#z-uye'), [{ ad: 'Üye', veri: g.map((x) => x.uyeler), renk: PALET[4] }], g.map((x) => x.tarih.slice(2, 7)), { h: 130, alan: true });
    const kan = Object.keys(s.ayar.pazarlama);
    const KAD = { sosyal: 'Sosyal medya', acik_hava: 'Açık hava', influencer: 'Influencer', crm: 'CRM / e-posta', yerel_etkinlik: 'Yerel etkinlik', online_reklam: 'Online reklam' };
    cubuk($(el, '#z-kanal'), kan.map((k) => d.marka.adstock[k] || 0), kan.map((k) => KAD[k]), { yatay: true, renkler: PALET });
    const ay = d.seri.aylik.slice(-18);
    cizgi($(el, '#z-online'), [{ ad: 'Online ciro', veri: ay.map((a) => a.online), renk: PALET[3] }, { ad: 'İade', veri: ay.map((a) => a.onlineIade), renk: PALET[2] }], ay.map((a) => ayEtiket(a.ay)));
    const seg = {}; for (const m of s.aktifMagazalar()) for (const k in m.ay.segment) seg[k] = (seg[k] || 0) + m.ay.segment[k];
    cubuk($(el, '#z-seg'), SEGMENTLER.map((x) => seg[x.id] || 0), SEGMENTLER.map((x) => x.ad), { yatay: true, renkler: PALET });
  },
};

// ================= FİNANS =================
const finans = {
  id: 'finans', ad: '💷 Finans',
  kur(el, app) {
    setTimeout(() => { const sec = $(el, '#f-donem'); if (sec) sec.onchange = () => this.guncelle(el, app, true); });
    el.innerHTML = `<div class="kpi-sira" id="f-kpi"></div>
      <div class="izgara g2"><div class="kart"><h3>Kasa (nakit)</h3><canvas class="grafik" id="f-kasa"></canvas></div><div class="kart"><h3>Aylık net kâr</h3><canvas class="grafik" id="f-kar"></canvas></div></div>
      <div class="kart" style="margin-top:12px"><h3>Mağaza kâr-zarar tablosu <span class="sag"><select id="f-donem" aria-label="Dönem"><option value="son">Son tamamlanan ay</option><option value="12">Son 12 ay toplamı</option><option value="bu">Bu ay (süren)</option></select></span></h3>
        <p class="ipucu" style="margin-top:0">Bantlar: AVM kira+ortak alan/ciro %12–18 · personel (işverene tam maliyet)/ciro %10–16 · giyim brüt marj %50–60. Gerçek veriden yeniden kurulan personel/ciro ≈ %11,9.</p><div class="tablo-kap" id="f-pl" style="max-height:none"></div></div>
      <div class="izgara g2" style="margin-top:12px"><div class="kart"><h3>Zincir maliyet yapısı (son 12 ay, ciroya oran)</h3><canvas class="grafik" id="f-grup"></canvas></div><div class="kart"><h3>Aylık maliyet grupları</h3><canvas class="grafik" id="f-grup-ay"></canvas></div></div>
      <div class="kart" style="margin-top:12px"><h3>Tüm geçmiş: yıllık ciro ve net kâr <span class="sag soluk">10 yıldan eski aylar yıllık özet olarak saklanır</span></h3><canvas class="grafik" id="f-yillik"></canvas></div>
      <div class="kart" style="margin-top:12px"><h3>Zincir aylık özet</h3><div class="tablo-kap" id="f-zincir"></div></div>`;
  },
  guncelle(el, app, zorla) {
    if (!zorla && performance.now() - (this.son || 0) < 2000) return; this.son = performance.now();
    const s = app.sim, b = app.bicim, d = s.d;
    const ay = d.seri.aylik; const son12 = ay.slice(-12);
    $(el, '#f-kpi').innerHTML = [kpi('Kasa', b.para(d.marka.kasa)), kpi('Son 12 ay mağaza cirosu', b.para(top(son12, 'ciro'))), kpi('Son 12 ay online', b.para(top(son12, 'online'))), kpi('Son 12 ay net kâr', b.para(top(son12, 'kar'))),
      kpi('Net kâr marjı', b.yuzde(top(son12, 'kar') / Math.max(1, top(son12, 'ciro') + top(son12, 'online')))), kpi('Dağıtılan temettü', b.para(d.marka.temettuToplam || 0)), kpi('Ekonomi', `×${s.eko().toFixed(2)}${d.ekonomi?.resesyon > 0 ? ' 📉' : ''}`)].join('');
    const yil = {}; for (const y of d.seri.yillik || []) yil[y.yil] = { ciro: y.ciro, kar: y.kar };
    for (const a of ay) { const k = a.ay.slice(0, 4); (yil[k] ||= { ciro: 0, kar: 0 }); if (!(d.seri.yillik || []).some((y) => y.yil === k)) { yil[k].ciro += a.ciro + (a.online || 0); yil[k].kar += a.kar; } }
    const aySay = {}; for (const a of ay) aySay[a.ay.slice(0, 4)] = (aySay[a.ay.slice(0, 4)] || 0) + 1;
    const yk = Object.keys(yil).sort().filter((k) => (d.seri.yillik || []).some((y) => y.yil === k) || aySay[k] === 12); // yalnız tamamlanmış yıllar
    if (yk.length < 3) { const yy = Object.keys(yil).sort(); cubuk($(el, '#f-yillik'), yy.map((k) => yil[k].kar), yy.map((k) => (yk.includes(k) ? `${k} kâr` : `${k} kâr (süren)`))); }
    else cizgi($(el, '#f-yillik'), [{ ad: 'Ciro (mağaza + online)', veri: yk.map((k) => yil[k].ciro), renk: PALET[0] }, { ad: 'Net kâr', veri: yk.map((k) => yil[k].kar), renk: PALET[1] }], yk, { alan: true });
    const g = d.seri.gunluk.slice(-365);
    cizgi($(el, '#f-kasa'), [{ ad: 'Kasa', veri: g.map((x) => x.kasa), renk: PALET[1] }], g.map((x) => x.tarih.slice(2, 7)), { alan: true, sifirdan: false });
    cubuk($(el, '#f-kar'), ay.slice(-18).map((a) => a.kar), ay.slice(-18).map((a) => ayEtiket(a.ay)));
    // Kâr-zarar: GIDER_KALEMLERI'nden, grup ara toplamlarıyla (ilk ayda otomatik 'bu')
    const donemSec = $(el, '#f-donem');
    let donem = donemSec?.value || 'son';
    if (donem === 'son' && !d.seri.aylik.length && d.finansAy) donem = 'bu';
    const mags = d.magazalar.filter((m) => m.aylik.length || (donem === 'bu' && d.finansAy?.magaza[m.id]));
    const veri = (m) => {
      if (donem === 'bu') { const f = d.finansAy?.magaza[m.id] || {}; return { f, kar: (f.ciro || 0) - GIDER_KALEMLERI.reduce((a, [k]) => a + (f[k] || 0), 0), son: m.aylik.at(-1) }; }
      const ar = donem === '12' ? m.aylik.slice(-12) : m.aylik.slice(-1); const f = {};
      for (const a of ar) for (const k in a.finans) if (typeof a.finans[k] === 'number') f[k] = (f[k] || 0) + a.finans[k];
      return { f, kar: ar.reduce((s2, a) => s2 + a.kar, 0), son: m.aylik.at(-1) };
    };
    const V = mags.map(veri);
    const hucre = (v, ciro, kalin) => `<td>${kalin ? '<b>' : ''}${b.para(v)}${kalin ? '</b>' : ''} <span class="soluk">${ciro ? b.yuzde(v / ciro, 1) : ''}</span></td>`;
    let govde = `<tr><td><b>Ciro (KDV hariç, indirim sonrası)</b></td>${V.map((x) => `<td><b>${b.para(x.f.ciro || 0)}</b></td>`).join('')}</tr>`;
    for (const gr of Object.keys(GIDER_GRUPLARI)) {
      const kal = GIDER_KALEMLERI.filter(([k, , g]) => g === gr && V.some((x) => (x.f[k] || 0) > 0.5));
      if (!kal.length) continue;
      govde += `<tr class="grup-satir"><td><span class="nokta" style="background:${GRUP_RENK[gr]}"></span><b>${GIDER_GRUPLARI[gr]}</b></td>${V.map((x) => hucre(gruplar(x.f)[gr], x.f.ciro, true)).join('')}</tr>`;
      govde += kal.map(([k, ad]) => `<tr><td class="girinti">${ad}</td>${V.map((x) => hucre(x.f[k] || 0, x.f.ciro)).join('')}</tr>`).join('');
    }
    govde += `<tr class="grup-satir"><td><b>Mağaza katkısı</b></td>${V.map((x) => `<td><b class="${x.kar < 0 ? 'az' : 'art'}">${b.para(x.kar)}</b> <span class="soluk">${b.yuzde(x.kar / Math.max(1, x.f.ciro || 0))}</span></td>`).join('')}</tr>`;
    govde += `<tr><td>Hedef / gerçekleşme (son ay)</td>${V.map((x) => (x.son ? `<td>${b.para(x.son.hedef)} · <b>${b.yuzde(x.son.hgo, 0)}</b></td>` : '<td>—</td>')).join('')}</tr>`;
    $(el, '#f-pl').innerHTML = `<table class="pl"><tr><th>Kalem</th>${mags.map((m) => `<th>${m.ad}</th>`).join('')}</tr>${govde}</table>`;
    // Zincir maliyet yapısı
    const z = {}; let zc = 0; for (const m of d.magazalar) for (const a of m.aylik.slice(-12)) { zc += a.finans.ciro || 0; const g = gruplar(a.finans); for (const k in g) z[k] = (z[k] || 0) + g[k]; }
    const GK = Object.keys(GIDER_GRUPLARI);
    if (zc) cubuk($(el, '#f-grup'), GK.map((k) => (z[k] || 0) / zc * 100), GK.map((k) => GIDER_GRUPLARI[k]), { yatay: true, renkler: GK.map((k) => GRUP_RENK[k]), yBicim: (v) => '%' + v.toFixed(1) });
    const am = ay.slice(-18);
    const grupAy = (gr) => am.map((a) => d.magazalar.reduce((t, m) => { const r = m.aylik.find((x) => x.ay === a.ay); return t + (r ? gruplar(r.finans)[gr] || 0 : 0); }, 0));
    cizgi($(el, '#f-grup-ay'), GK.map((gr) => ({ ad: GIDER_GRUPLARI[gr], veri: grupAy(gr), renk: GRUP_RENK[gr] })), am.map((a) => ayEtiket(a.ay)));
    $(el, '#f-zincir').innerHTML = `<table><tr><th>Ay</th><th>Mağaza cirosu</th><th>Online</th><th>Merkez gideri</th><th>Pazarlama</th><th>Faiz</th><th>Net kâr</th><th>Kasa</th><th>Bilinirlik</th><th>Üye</th><th>Çalışan</th></tr>
      ${ay.slice(-24).reverse().map((a) => `<tr><td>${ayEtiket(a.ay)}</td><td>${b.para(a.ciro)}</td><td>${b.para(a.online)}</td><td>${b.para(a.merkez.merkez || 0)}</td><td>${b.para(a.merkez.pazarlama || 0)}</td><td>${b.para(a.merkez.faiz || 0)}</td><td class="${a.kar < 0 ? 'az' : 'art'}">${b.para(a.kar)}</td><td>${b.para(a.kasa)}</td><td>${b.yuzde(a.bilinirlik, 0)}</td><td>${b.sayi(a.uyeler)}</td><td>${a.personel}</td></tr>`).join('')}</table>`;
  },
};

// ================= ANALİZ =================
const analiz = {
  id: 'analiz', ad: '🔬 Analiz',
  kur(el, app) {
    el.innerHTML = `<div class="satir" style="margin-bottom:10px">Dönem: <select id="a-donem"><option value="30">Son 30 gün</option><option value="90">Son 90 gün</option><option value="365">Son 365 gün</option></select>
      Mağaza: <select id="a-mag"><option value="">Tüm zincir</option>${app.sim.d.magazalar.filter((m) => m.durum !== 'kapali').map((m) => `<option value="${m.id}">${m.ad}</option>`).join('')}</select></div>
      <div class="izgara g2"><div class="kart"><h3>Satış hunisi</h3><canvas class="grafik" id="a-huni" style="height:230px"></canvas><p class="ipucu" id="a-huni-not"></p></div>
      <div class="kart"><h3>Kayıp satış nedenleri <span class="sag soluk">vazgeçen müşteri sayısı</span></h3><canvas class="grafik" id="a-kayip" style="height:230px"></canvas></div></div>
      <div class="kart" style="margin-top:12px"><h3>Otomatik içgörüler</h3><div id="a-icgoru"></div></div>
      <div class="kart" style="margin-top:12px"><h3>Mağaza karşılaştırma (KPI) <span class="sag soluk">başlığa tıkla → sırala</span></h3><div class="tablo-kap" id="a-tablo"></div></div>
      <div class="izgara g2" style="margin-top:12px"><div class="kart"><h3>Ciro değişiminin kaynağı (son ay / önceki ay)</h3><canvas class="grafik" id="a-ayr"></canvas><p class="ipucu">Ciro = Giren müşteri × Dönüşüm × Sepet. Log ayrıştırma ile her bileşenin payı.</p></div>
      <div class="kart"><h3>Saatlik personel kapsaması vs. trafik (bugün)</h3><canvas class="grafik" id="a-kapsama"></canvas></div></div>
      <div class="kart" style="margin-top:12px"><h3>Pazar payları (ilçe → mağaza) <span class="sag soluk">bir ilçedeki alışverişçinin hangi mağazayı seçtiği</span></h3><div class="tablo-kap" id="a-huff"></div></div>`;
    $(el, '#a-donem').onchange = () => this.guncelle(el, app, true);
    $(el, '#a-mag').onchange = () => this.guncelle(el, app, true);
    this.sirala = 'ciro';
  },
  guncelle(el, app, zorla) {
    if (!zorla && performance.now() - (this.son || 0) < 3000) return; this.son = performance.now();
    const s = app.sim, b = app.bicim, d = s.d;
    const n = Number($(el, '#a-donem').value); const mid = $(el, '#a-mag').value;
    const mags = s.aktifMagazalar().filter((m) => !mid || m.id === mid);
    const gunler = mags.flatMap((m) => sonGun(m, n)); const t = topla(gunler);
    // huni için ay sayaçları yerine gün özetinde olmayan alanlar: yardım/kabin m.ay'dan yaklaşık
    const ham = mags.reduce((a, m) => { for (const k of ['gecen', 'giren', 'yardimIstek', 'yardimAlan', 'kabin', 'islem', 'kayipStok', 'kayipKuyruk', 'kayipFiyat', 'kayipKararsiz', 'yardimKacan', 'kabinKacan']) a[k] = (a[k] || 0) + (m.ay[k] || 0); return a; }, {});
    const olc = (t.giren || 0) / Math.max(1, ham.giren);
    huni($(el, '#a-huni'), [{ ad: 'Önünden geçen', deger: t.gecen || 0 }, { ad: 'İçeri giren', deger: t.giren || 0 }, { ad: 'Kabinde deneyen*', deger: ham.giren ? ham.kabin * olc : null }, { ad: 'Satın alan', deger: t.islem || 0 }], { h: 230 });
    $(el, '#a-huni-not').innerHTML = `Yardım isteyen: <b>${b.yuzde(ham.yardimIstek / Math.max(1, ham.giren), 0)}</b> · bunların karşılanan payı: <b>${b.yuzde(ham.yardimAlan / Math.max(1, ham.yardimIstek), 0)}</b> · giriş oranı: <b>${b.yuzde((t.giren || 0) / Math.max(1, t.gecen || 0))}</b> · dönüşüm: <b>${b.yuzde(t.donusum)}</b>. <span class="soluk">* bu ayın sayaçlarından ölçeklendi</span>`;
    const kay = [['Kararsız / beğenmedi', ham.kayipKararsiz], ['Fiyatı pahalı buldu', ham.kayipFiyat], ['Stok yok (raf boş)', ham.kayipStok], ['Kasa kuyruğu uzun', ham.kayipKuyruk], ['Yardım bulamadı*', ham.yardimKacan], ['Kabin sırası*', ham.kabinKacan]];
    cubuk($(el, '#a-kayip'), kay.map((x) => x[1]), kay.map((x) => x[0]), { yatay: true, renkler: ['#8b95a3', '#e86f68', '#f4b860', '#c792ea', '#8fa8ff', '#5ec2b7'], h: 230 });
    // KPI tablosu
    const satirlar = s.aktifMagazalar().map((m) => {
      const x = topla(sonGun(m, n)); const a = sonAylar(m, 1)[0];
      const mud = s.kisi(m.mudur); const ekip = s.personel(m);
      return { id: m.id, ad: m.ad, ciro: x.ciro, m2: x.ciro / m.m2, gecen: x.gecen, giris: x.gecen ? (x.giren) / x.gecen : 0, donusum: x.donusum, atv: x.atv, upt: x.upt, splh: x.splh, yardim: m.ay.yardimIstek ? m.ay.yardimAlan / m.ay.yardimIstek : 1, kayip: x.kayipStokTutar + x.kayipKuyrukTutar, nps: m.nps, moral: ort(ekip, 'moral'), mudur: mud ? (mud.liderlik + mud.disiplin + mud.kocluk) / 3 : 0, kar: a ? a.kar : 0, marj: a ? a.kar / Math.max(1, a.finans.ciro || 0) : 0 };
    });
    const kol = [['ad', 'Mağaza'], ['ciro', 'Ciro'], ['m2', 'Ciro/m²'], ['gecen', 'Geçen'], ['giris', 'Giriş oranı'], ['donusum', 'Dönüşüm'], ['atv', 'Sepet £'], ['upt', 'Sepette ürün'], ['splh', 'Ciro/personel saati'], ['yardim', 'Yardım karşılama'], ['kayip', 'Kayıp satış £'], ['nps', 'NPS'], ['moral', 'Ekip morali'], ['mudur', 'Müdür skoru'], ['kar', 'Son ay katkı'], ['marj', 'Katkı marjı']];
    satirlar.sort((a, x) => (typeof a[this.sirala] === 'string' ? a[this.sirala].localeCompare(x[this.sirala]) : (x[this.sirala] || 0) - (a[this.sirala] || 0)));
    const f = { ciro: b.para, m2: (v) => b.para(v), gecen: (v) => b.sayi(v), giris: (v) => b.yuzde(v, 1), donusum: (v) => b.yuzde(v, 1), atv: (v) => b.para(v), upt: (v) => b.sayi(v, 2), splh: (v) => b.para(v), yardim: (v) => b.yuzde(v, 0), kayip: b.para, nps: (v) => (v == null ? '—' : Math.round(v * 100)), moral: (v) => b.yuzde(v, 0), mudur: (v) => b.yuzde(v, 0), kar: b.para, marj: (v) => b.yuzde(v, 1) };
    $(el, '#a-tablo').innerHTML = `<table><tr>${kol.map(([k, ad]) => `<th aria-sort="${this.sirala !== k ? 'none' : k === 'ad' ? 'ascending' : 'descending'}"><button class="ad-btn" data-s="${k}">${ad}${this.sirala === k ? ' ▾' : ''}</button></th>`).join('')}</tr>${satirlar.map((r) => `<tr>${kol.map(([k]) => `<td>${k === 'ad' ? r.ad : f[k](r[k])}</td>`).join('')}</tr>`).join('')}</table>`;
    el.querySelectorAll('#a-tablo [data-s]').forEach((th) => th.onclick = () => { this.sirala = th.dataset.s; app.panelGuncelle(true); });
    // İçgörüler
    $(el, '#a-icgoru').innerHTML = icgoruler(s, n, b).map((i) => `<div class="icgoru ${i.tur}">${i.metin}</div>`).join('') || '<p class="soluk">Henüz yeterli veri yok — birkaç gün ilerletin.</p>';
    // Ciro ayrıştırma
    const ref = mid ? s.magaza(mid).aylik : null;
    let A, B;
    if (ref) { A = ref[ref.length - 1]; B = ref[ref.length - 2]; } else { const z = d.seri.aylik; A = z[z.length - 1]?.sayac; B = z[z.length - 2]?.sayac; }
    if (A && B && A.giren && B.giren && A.islem && B.islem) {
      const lt = Math.log(A.giren / B.giren), lc = Math.log(A.donusum / B.donusum), la = Math.log(A.atv / B.atv);
      const toplam = A.ciro - B.ciro; const L = lt + lc + la || 1e-9;
      cubuk($(el, '#a-ayr'), [toplam * lt / L, toplam * lc / L, toplam * la / L, toplam], ['Trafik etkisi', 'Dönüşüm etkisi', 'Sepet etkisi', 'Toplam değişim'], { yatay: true, yBicim: (v) => b.para(v) });
    }
    const mm = mid ? s.magaza(mid) : s.aktifMagazalar()[0];
    if (mm?.gunKapsama) {
      const L = mm.gunKapsama.length;
      cizgi($(el, '#a-kapsama'), [{ ad: `Personel (${mm.ad.split(' ')[0]})`, veri: mm.gunKapsama }, { ad: 'Giren müşteri / 5', veri: Array.from({ length: L }, (_, i) => (mm.gun.saatGiren[Math.floor(i * 12 / L)] || 0) / 5), renk: PALET[2] }], Array.from({ length: L }, (_, i) => `${s.calismaSaatleri().ac + i}:00`));
    }
    if (d.huff) {
      const sec = [...s.aktifMagazalar().map((m) => ({ id: m.id, ad: m.ad.split(' ')[0], biz: true })), ...d.rakipler.filter((r) => r.aktif).map((r) => ({ id: r.id, ad: r.ad + ' (' + s.yer(r.yer).ad.split(' ')[0] + ')' }))];
      $(el, '#a-huff').innerHTML = `<table><tr><th>İlçe</th><th>Nüfus</th><th>Bilinirlik</th>${sec.map((x) => `<th class="${x.biz ? 'huff-biz-bas' : ''}">${esc(x.ad)}</th>`).join('')}<th>Dış seçenek</th></tr>${d.sehir.ilceler.map((il) => { const p = d.huff[il.id]; const ic = sec.reduce((a, x) => a + (p[x.id] || 0), 0); return `<tr><td>${esc(il.ad)}</td><td>${b.sayi(il.nufus)}</td><td>${b.yuzde(d.marka.bilinirlik[il.id], 0)}</td>${sec.map((x) => `<td class="${x.biz ? 'huff-biz' : ''}">${b.yuzde(p[x.id] || 0, 1)}</td>`).join('')}<td class="soluk">${b.yuzde(1 - ic, 0)}</td></tr>`; }).join('')}</table>`;
    }
  },
};

function icgoruler(s, n, b) {
  const out = [];
  const mags = s.aktifMagazalar();
  for (const m of mags) {
    const x = topla(sonGun(m, n)); if (!x.giren) continue;
    const yardim = m.ay.yardimIstek ? m.ay.yardimAlan / m.ay.yardimIstek : 1;
    if (yardim < 0.8) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: yardım isteyen müşterilerin yalnız ${b.yuzde(yardim, 0)}'i karşılanıyor. Tepe saatlere yarı zamanlı satış danışmanı eklemek dönüşümü artırabilir (Admin → Mağazalar → norm; Deney Lab ile sınayın). [Mani vd. 2015: tepe saatte eksik kadro kayıp satışın ~%6'sı]` });
    if (x.kayipStokTutar > x.ciro * 0.04) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: stoksuzluk yüzünden ${b.para(x.kayipStokTutar)} satış kaçtı (cironun ${b.yuzde(x.kayipStokTutar / x.ciro)}). Kapsama günü hedefini artırın veya sayım sıklığını yükseltin.` });
    if (x.kayipKuyrukTutar > x.ciro * 0.01) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: kasa kuyruğundan ${b.para(x.kayipKuyrukTutar)} kaçtı. Kuyruk 7 kişiyi aşınca vazgeçme keskinleşir [Lu vd. 2013]; ek kasa veya kasiyer düşünün.` });
    const ekip = s.personel(m); const mor = ort(ekip, 'moral');
    if (mor < 0.5) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: ekip morali düşük (${b.yuzde(mor, 0)}). Ayrılma riski artar; ücret, iş yükü ve müdür liderliğini kontrol edin.` });
    if (!m.mudur) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: müdür yok! Süreç disiplini düştükçe düzen, fire ve dönüşüm bozulur [Ton & Huckman 2008].` });
    if ((m.dekor ?? 1) < 0.4) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: dekor yıpranmış (${b.yuzde(m.dekor, 0)}). Vitrin ne kadar iyi değişse de mağaza eski görünüyor; zincirler genelde 7–10 yılda bir yenileme yapar (Admin → Mevcut mağazalar → Mağaza yenileme, ${b.para(m.m2 * 45)}).` });
    if ((x.kayipRafBos || 0) > x.islem * 0.03) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: ürün arka depoda bekliyor, raf boş (son ${n} günde ${x.kayipRafBos} müşteri vazgeçti). Kadro rafa dizmeye yetişmiyor; sabah/akşam boş saatlere kişi ekleyin veya norm artırın. [Ton 2009; M&SOM 2020]` });
    if ((m.isler || []).length >= 3) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: ${m.isler.length} mağaza işi kuyrukta (vitrin, koleksiyon, sayım). Bitmeyen iş fazla mesaiyle tamamlanır; kadro yetersiz olabilir.` });
    const a = sonAylar(m, 1)[0];
    if (a && a.kiraOrani > 0.18) out.push({ tur: 'kotu', metin: `<b>${m.ad}</b>: kira/ciro ${b.yuzde(a.kiraOrani)} — sektörde %18 üzeri çıkış eşiği sayılır.` });
    if (a && a.hgo > 1.08) out.push({ tur: 'iyi', metin: `<b>${m.ad}</b> hedefi ${b.yuzde(a.hgo, 0)} tutturdu; katkı marjı ${b.yuzde(a.kar / Math.max(1, a.finans.ciro || 1))}.` });
  }
  if (mags.length > 1) {
    const sir = mags.map((m) => ({ m, x: topla(sonGun(m, n)) })).filter((o) => o.x.giren).sort((a, c) => c.x.donusum - a.x.donusum);
    if (sir.length > 1) out.push({ tur: '', metin: `En yüksek dönüşüm <b>${sir[0].m.ad}</b> (${b.yuzde(sir[0].x.donusum)}), en düşük <b>${sir[sir.length - 1].m.ad}</b> (${b.yuzde(sir[sir.length - 1].x.donusum)}). Fark; yardım karşılama, düzen ve hedefli müşteri payından gelir.` });
  }
  const bos = s.d.sehir.yerler.filter((y) => !s.d.magazalar.some((m) => m.yer === y.id && m.durum !== 'kapali'));
  if (bos.length && s.d.magazalar.filter((m) => m.durum !== 'kapali').length < s.ayar.sim.max_magaza && s.d.marka.kasa > 120000) {
    const huff = s.d.huff; const il = s.d.sehir.ilceler.map((i) => ({ i, pay: s.aktifMagazalar().reduce((a, m) => a + (huff?.[i.id]?.[m.id] || 0), 0) })).sort((a, c) => a.pay - c.pay)[0];
    out.push({ tur: 'iyi', metin: `Kasada ${b.para(s.d.marka.kasa)} var. En zayıf olduğumuz ilçe <b>${il.i.ad}</b> (pazar payı ${b.yuzde(il.pay)}). Yeni mağaza açmadan önce Deney Lab'da sınayın.` });
  }
  return out.slice(0, 9);
}

// ================= KRONİK =================
const OLAY_AD = { acilis: 'Açılış', kapanis: 'Kapanış', ayrilma: 'Ayrılma', ise_alim: 'İşe alım', terfi: 'Terfi', prim: 'Prim', stok: 'Stok', vm: 'Vitrin & işler', koleksiyon: 'Koleksiyon', kampanya: 'Kampanya', yatirim: 'Yatırım', kira: 'Kira', rakip: 'Rakip', semt: 'Semt', ekonomi: 'Ekonomi', finans: 'Finans', ay: 'Ay sonu', personel: 'Personel', sistem: 'Genel' };
const kronik = {
  id: 'kronik', ad: '📜 Kronik',
  kur(el) {
    el.innerHTML = `<div class="kart"><h3>Zincirin günlüğü <span class="sag satir"><input id="k-ara" class="ara" type="search" placeholder="Metinde ara…" aria-label="Günlükte ara" style="width:180px"><select id="k-tur" aria-label="Olay türü"><option value="">Tümü</option><option value="acilis">Açılış</option><option value="kapanis">Kapanış</option><option value="ayrilma">Ayrılma</option><option value="ise_alim">İşe alım</option><option value="terfi">Terfi</option><option value="prim">Prim</option><option value="stok">Stok</option><option value="vm">Vitrin & işler</option><option value="koleksiyon">Koleksiyon</option><option value="kampanya">Kampanya</option><option value="yatirim">Yatırım</option><option value="kira">Kira</option><option value="rakip">Rakip</option><option value="semt">Semt</option><option value="ekonomi">Ekonomi</option><option value="finans">Finans</option><option value="ay">Ay sonu</option></select></span></h3><div class="kronik" id="k-liste" style="max-height:75vh"></div></div>`;
    $(el, '#k-tur').onchange = () => this.guncelle(el, null, true);
    $(el, '#k-ara').oninput = () => this.guncelle(el, null, true);
  },
  guncelle(el, app, zorla) {
    if (!zorla && performance.now() - (this.son || 0) < 1500) return; this.son = performance.now();
    const s = window.app.sim; const tur = $(el, '#k-tur').value; const ara = ($(el, '#k-ara').value || '').trim().toLowerCase();
    const sat = s.d.kronik.filter((k) => (!tur || k.tur === tur) && (!ara || k.metin.toLowerCase().includes(ara))).slice(-400).reverse();
    $(el, '#k-liste').innerHTML = sat.length ? sat.map((k) => `<div><span class="z">${esc(k.tarih)} ${esc(k.saat)}</span><span class="etiket">${esc(OLAY_AD[k.tur] || k.tur)}</span><span>${esc(k.metin)}</span></div>`).join('') : '<p class="soluk">Eşleşen kayıt bulunamadı.</p>';
  },
};

const admin = { id: 'admin', ad: '⚙ Yönetim', kur: (el, app) => adminKur(el, app), guncelle() {}, ileriSonraKur: true };
const lab = { id: 'lab', ad: '🧪 Deney Lab', kur: (el, app) => labKur(el, app), guncelle() {} };

export const PANELLER = [genel, magaza, personel, stok, pazarlama, finans, analiz, lab, admin, kronik];

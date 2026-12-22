// Uygulama kontrolcüsü: simülasyon döngüsü, hız, sekmeler, kayıt.
import { Simulasyon } from '../engine/sim.js';
import { insanTarih, HAVA_AD, HAVA_SIMGE } from '../engine/takvim.js';
import { PANELLER } from './paneller.js';
import { GIDER_KALEMLERI } from '../engine/config.js';

const KAYIT_ANAHTAR = 'magaza-studio-kayit';
// Tarayıcı belleği kapalıyken (gizli mod, engellenmiş site verisi) okumak bile hata fırlatır; oyun yine de açılmalı.
const bellekOku = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

export const app = {
  sim: null, hiz: 1, sekme: 'genel', birikim: 0, sonCiz: 0, sonGuncelle: 0, seciliMagaza: 'M1',
  panel: null,
  bicim: {
    para: (x) => app.sim.para(x ?? 0),
    yuzde: (x, d = 1) => (x == null || !isFinite(x) ? '—' : '%' + (x * 100).toFixed(d).replace('.', ',')),
    sayi: (x, d = 0) => (x == null || !isFinite(x) ? '—' : Number(x).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d })),
  },
  bildir(metin) {
    const el = document.createElement('div'); el.textContent = metin; document.getElementById('bildirim').appendChild(el);
    setTimeout(() => el.remove(), 4200);
  },
  yeniSim(opts) { this.sim = new Simulasyon(opts); this.sonKronikSeq = this.sim.d.kronikSeq || this.sim.d.kronik.length; this.sekmeAc(this.sekme, true); },
  kaydet() {
    const j = this.sim.kaydet();
    try { localStorage.setItem(KAYIT_ANAHTAR, j); this.bildir(`Kaydedildi (tarayıcı belleği, ${(j.length / 1e6).toFixed(1)} MB).`); }
    catch { this.bildir(`Tarayıcı belleği dolu (${(j.length / 1e6).toFixed(1)} MB). Kayıt dosyaya indiriliyor.`); this.dosyaIndir(`magaza-studyosu-${this.sim.d.tarih}.json`, j); }
  },
  yukle() {
    const j = bellekOku(KAYIT_ANAHTAR); if (!j) { this.bildir('Kayıt bulunamadı.'); return; }
    try {
      const s = Simulasyon.yukle(j);
      if (!s.d?.magazalar || !s.d?.ayar) throw new Error('Geçersiz kayıt biçimi');
      this.sim = s;
      this.sonKronikSeq = s.d.kronikSeq || s.d.kronik.length;
      if (!s.magaza(this.seciliMagaza)) this.seciliMagaza = s.aktifMagazalar()[0]?.id || s.d.magazalar[0]?.id || 'M1';
      this.sekmeAc(this.sekme, true);
      this.bildir('Kayıt yüklendi.');
    } catch (err) { this.bildir('Kayıt yüklenemedi: ' + (err?.message || 'bozuk JSON')); }
  },
  dosyaIndir(ad, icerik, tur = 'application/json') {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([icerik], { type: tur })); a.download = ad; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  // Uzun koşuyu parçalara böler (arayüz donmasın)
  async hizliIleri(gun, metin = 'İleri sarılıyor') {
    if (this.mesgul || !(gun >= 1)) return; // odak +1a düğmesinde kalır: Enter ikinci bir koşu başlatmasın
    const hedef = this.sim.d.gun + gun;
    const bitir = this.ilerlemeAc();
    try {
      while (this.sim.d.gun < hedef) {
        const t0 = performance.now();
        while (this.sim.d.gun < hedef && performance.now() - t0 < 40) this.sim.gunIlerle(1);
        this.ilerlemeYaz(1 - (hedef - this.sim.d.gun) / gun, `${metin}… ${insanTarih(this.sim.d.tarih)}`);
        await new Promise((r) => setTimeout(r, 0));
      }
    } catch (err) { this.bildir('⚠ İleri sarma durdu: ' + (err?.message || 'bilinmeyen hata')); } finally { bitir(); }
    if (this.panel?.ileriSonraKur) this.sekmeAc(this.sekme, true); // Admin formu çizildiği anın verisini gösterir; ileri sarınca yeniden çiz
    else this.panelGuncelle(true);
  },
  // İlerleme perdesini açar, simülasyonu durdurur; dönen işlev ikisini de geri alır.
  ilerlemeAc() {
    const el = document.getElementById('ilerleme'), onceki = this.hiz;
    this.mesgul = true; this.hiz = 0; el.classList.remove('gizli'); this.ilerlemeYaz(0, 'Hesaplanıyor…');
    return () => { this.mesgul = false; el.classList.add('gizli'); this.hiz = onceki; this.hizDugmeleri(); };
  },
  ilerlemeYaz(oran, metin) {
    const yuzde = Math.round(Math.max(0, Math.min(1, oran)) * 100);
    document.getElementById('ilerleme-metin').textContent = metin;
    document.getElementById('ilerleme-cubuk').style.width = yuzde + '%';
    document.getElementById('ilerleme-olcer').setAttribute('aria-valuenow', String(yuzde));
  },
  async gorevCalistir(metin, adimlar) {
    // adimlar: async generator, her yield {oran, metin}
    if (this.mesgul) throw new Error('başka bir hesap sürüyor');
    const bitir = this.ilerlemeAc();
    try {
      for await (const a of adimlar) {
        this.ilerlemeYaz(a.oran, a.metin || metin);
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally { bitir(); }
  },
  hizDugmeleri() { document.querySelectorAll('#hiz [data-hiz]').forEach((b) => { const secili = Number(b.dataset.hiz) === this.hiz; b.classList.toggle('aktif', secili); b.setAttribute('aria-pressed', String(secili)); }); },
  sekmeAc(id, zorla = false) {
    if (this.sekme === id && !zorla && this.panel) return;
    this.sekme = id;
    document.querySelectorAll('#sekmeler button').forEach((b) => { b.classList.toggle('aktif', b.dataset.sekme === id); if (b.dataset.sekme === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    // Telefonda sekmeler yana kayar: açık olan görünür kalsın, sayfa kımıldamasın
    const nav = document.getElementById('sekmeler'), acik = nav.querySelector('.aktif');
    if (acik && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = acik.offsetLeft - (nav.clientWidth - acik.offsetWidth) / 2;
    const el = document.getElementById('icerik');
    this.panel = PANELLER.find((p) => p.id === id);
    el.innerHTML = '';
    this.panel.kur(el, this);
    this.panelGuncelle(true);
    location.hash = id;
  },
  panelGuncelle(zorla = false) {
    if (!this.panel) return;
    this.odakKoru((el) => this.panel.guncelle?.(el, this, zorla));
  },
  odakKoru(yaz) {
    // Paneller saniyede birkaç kez baştan yazılır; klavyeyle gezenin odağı aynı düğmede kalmalı
    const el = document.getElementById('icerik'), odak = document.activeElement;
    const iz = odak && el.contains(odak) ? (odak.id ? '#' + odak.id : Object.entries(odak.dataset).slice(0, 1).map(([k, v]) => `[data-${k}="${v}"]`)[0]) : null;
    yaz(el);
    if (iz && !el.contains(document.activeElement)) el.querySelector(iz)?.focus({ preventScroll: true });
  },
  ustGuncelle() {
    const s = this.sim, d = s.d;
    document.getElementById('marka-adi').textContent = s.ayar.marka.ad;
    document.getElementById('tarih').textContent = insanTarih(d.tarih);
    document.getElementById('saat-hava').textContent = `${d.acik ? s.saatMetni() : 'Kapalı'} · ${HAVA_SIMGE[d.hava.tur]} ${HAVA_AD[d.hava.tur]} ${d.hava.sicaklik}°C${d.kampanyaAktif.length ? ' · 📣 ' + d.kampanyaAktif.map((k) => k.ad).join(', ') : ''}${d.ekonomi?.resesyon > 0 ? ' · 📉 Durgunluk' : ''}`;
    const kasa = document.getElementById('k-kasa'); kasa.textContent = this.bicim.para(d.marka.kasa); kasa.className = d.marka.kasa < 0 ? 'az' : '';
    const bugun = s.aktifMagazalar().reduce((a, m) => a + m.gun.ciro, 0);
    document.getElementById('k-bugun').textContent = this.bicim.para(bugun);
    const f = d.finansAy; let kar = 0;
    if (f) { for (const k in f.magaza) { const x = f.magaza[k]; kar += (x.ciro || 0) - GIDER_KALEMLERI.reduce((a, [kk]) => a + (x[kk] || 0), 0); } const mz = f.merkez; kar += (mz.online_ciro || 0) - (mz.online_smm || 0) - (mz.online_kargo || 0) - (mz.pazarlama || 0) - (mz.merkez || 0) - (mz.faiz || 0); }
    const kk = document.getElementById('k-kar'); kk.textContent = this.bicim.para(kar); kk.className = kar < 0 ? 'az' : 'art';
    document.getElementById('k-magaza').textContent = `${s.aktifMagazalar().length} açık${d.magazalar.some((m) => m.durum === 'kurulum') ? ' + 🔨' : ''}`;
    // Yeni önemli kronik → bildirim (3000 kayıt sınırından etkilenmeyen monoton kronikSeq ile)
    const seq = d.kronikSeq ?? d.kronik.length;
    if (seq > (this.sonKronikSeq ?? 0)) {
      const yeni = d.kronik.filter((k) => (k.seq ?? 0) > (this.sonKronikSeq ?? 0));
      for (const k of yeni) if (['acilis', 'kapanis', 'kampanya', 'finans', 'koleksiyon'].includes(k.tur) && this.hiz > 0 && this.hiz <= 16) this.bildir(k.metin);
      this.sonKronikSeq = seq;
    }
  },
  dongu(zaman) {
    requestAnimationFrame((t) => this.dongu(t)); // önce sıraya gir: tek karedeki bir hata oyunu temelli dondurmasın
    const dt = Math.min(250, zaman - (this.sonZaman || zaman)); this.sonZaman = zaman;
    if (this.hiz > 0) {
      // 1× hızda saniyede ~2,5 tik (1 oyun günü ≈ 1 dk); 64× → saniyede ~160 tik
      this.birikim += dt / 1000 * 2.5 * this.hiz;
      let n = Math.floor(this.birikim); this.birikim -= n;
      const t0 = performance.now();
      while (n-- > 0 && performance.now() - t0 < 30) this.sim.adim();
    }
    if (this.panel?.ciz) this.panel.ciz(this, zaman);
    if (zaman - this.sonGuncelle > 450) { this.sonGuncelle = zaman; this.ustGuncelle(); this.panelGuncelle(false); }
  },
  baslat() {
    const nav = document.getElementById('sekmeler');
    const GRUP = { genel: 'Zincir', personel: 'Operasyon', pazarlama: 'Ticari', lab: 'Karar', kronik: 'Kayıt' };
    PANELLER.forEach((p, i) => {
      if (GRUP[p.id]) { const g = document.createElement('div'); g.className = 'baslik'; g.textContent = GRUP[p.id]; nav.appendChild(g); }
      const b = document.createElement('button'); b.dataset.sekme = p.id; b.title = p.ad.replace(/^\S+\s/, ''); b.setAttribute('aria-label', b.title);
      const kisayol = i < 9 ? `${i + 1}` : (i === 9 ? '0' : '');
      b.innerHTML = `${ikon(IKON[p.id])}<span>${b.title}</span>${kisayol ? `<kbd>${kisayol}</kbd>` : ''}`;
      b.onclick = () => this.sekmeAc(p.id); nav.appendChild(b);
    });
    const alt = document.createElement('div'); alt.className = 'alt'; alt.innerHTML = 'Boşluk: duraklat · 1–9/0: sekme<br>Kurgusal marka; veriler toplu istatistik.'; nav.appendChild(alt);
    const tema = document.getElementById('tema');
    const temaUygula = (t) => { document.documentElement.dataset.tema = t; tema.innerHTML = ikon(t === 'acik' ? IKON.ay : IKON.gunes); tema.setAttribute('aria-pressed', String(t === 'acik')); try { localStorage.setItem('ms-tema', t); } catch { /* bellek kapalı: tema yalnız bu ziyarette kalır */ } };
    temaUygula(bellekOku('ms-tema') === 'acik' ? 'acik' : 'koyu');
    tema.onclick = () => { temaUygula(document.documentElement.dataset.tema === 'acik' ? 'koyu' : 'acik'); this.panelGuncelle(true); };
    const hizliKaydet = document.getElementById('hizli-kaydet');
    if (hizliKaydet) hizliKaydet.onclick = () => this.kaydet();
    const yModal = document.getElementById('yardim-modal');
    let yDonus = null;
    const yAcikMi = () => !!yModal && !yModal.classList.contains('gizli');
    const yKapat = () => { if (!yAcikMi()) return; yModal.classList.add('gizli'); yDonus?.focus?.(); yDonus = null; };
    const yAc = () => { if (yAcikMi() || !yModal) return; yDonus = document.activeElement; yModal.classList.remove('gizli'); document.getElementById('yardim-kapat')?.focus(); };
    yModal?.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return; // odak pencerenin içinde döner
      const d = [...yModal.querySelectorAll('button')], i = d.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === d.length - 1) { e.preventDefault(); d[e.shiftKey ? d.length - 1 : 0].focus(); }
    });
    document.getElementById('yardim-btn')?.addEventListener('click', yAc);
    document.getElementById('yardim-kapat')?.addEventListener('click', yKapat);
    document.getElementById('rehber-tamam')?.addEventListener('click', yKapat);
    document.getElementById('rehber-90')?.addEventListener('click', () => { yKapat(); this.hizliIleri(90, 'Örnek 90 gün hazırlanıyor'); });
    yModal?.addEventListener('click', (e) => { if (e.target === yModal) yKapat(); });
    // kaydırıcı dolgusu (CSS --p)
    const dolgu = (r) => r.style.setProperty('--p', `${(100 * (r.value - (r.min || 0))) / ((r.max || 100) - (r.min || 0))}%`);
    document.addEventListener('input', (e) => { if (e.target.type === 'range') dolgu(e.target); });
    new MutationObserver(() => document.querySelectorAll('input[type=range]').forEach(dolgu)).observe(document.getElementById('icerik'), { childList: true, subtree: true });
    document.getElementById('hiz').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.hiz) { this.hiz = Number(b.dataset.hiz); this.hizDugmeleri(); }
      if (b.dataset.ileri) this.hizliIleri(Number(b.dataset.ileri));
    });
    // Fareyle basılan hız düğmesi odakta kalır; Boşluk orada yine duraklatır. Sekmeyle gelinen düğmede ise Boşluk düğmenindir.
    let klavyeyle = false;
    document.addEventListener('pointerdown', () => { klavyeyle = false; }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') klavyeyle = true;
      if (e.key === 'Escape') { yKapat(); return; }
      if (this.mesgul || yAcikMi() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.matches('input, select, textarea')) return;
      if (e.code === 'Space') {
        if (klavyeyle && e.target.closest('button, a, summary, label')) return;
        e.preventDefault(); this.hiz = this.hiz ? 0 : 1; this.hizDugmeleri(); return; }
      if (e.key === '?') { yAc(); return; }
      if (e.key === '0' && PANELLER.length >= 10) { this.sekmeAc(PANELLER[9].id); return; }
      const n = Number(e.key); if (n >= 1 && n <= Math.min(9, PANELLER.length)) this.sekmeAc(PANELLER[n - 1].id);
    });
    const params = new URLSearchParams(location.search);
    const ilk = location.hash.slice(1); // yeniSim genel sekmesini açıp hash'i ezer; önce oku
    this.yeniSim({});
    if ([0, 1, 4, 16, 64].includes(Number(params.get('hiz') ?? NaN))) this.hiz = Number(params.get('hiz'));
    this.hizDugmeleri();
    if (PANELLER.some((p) => p.id === ilk)) this.sekmeAc(ilk, true);
    window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (PANELLER.some((p) => p.id === h)) this.sekmeAc(h); }); // geri/ileri tuşu
    if (params.get('ileri')) this.hizliIleri(Math.min(3650, Math.round(Number(params.get('ileri')) || 0)), 'Geçmiş oluşturuluyor');
    requestAnimationFrame((t) => this.dongu(t));
    window.app = this;
  },
};


// Lucide tarzı çizgi ikonlar (ISC lisanslı tasarımlardan sadeleştirildi)
const IKON = {
  genel: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  magaza: '<path d="M3 9 4.5 4h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/><path d="M3 9h18"/>',
  personel: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.6 3.2-6 6.5-6s6 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14c2 .8 3.2 3 3.5 6"/>',
  stok: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5"/><path d="M12 12v9"/>',
  pazarlama: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19.5 5.5a9 9 0 0 1 0 13"/>',
  finans: '<rect x="2.5" y="6" width="19" height="13" rx="2"/><path d="M2.5 10h19"/><path d="M6.5 15h3"/>',
  analiz: '<circle cx="11" cy="11" r="6.5"/><path d="m20.5 20.5-4.8-4.8"/><path d="M8.5 12.5v-2M11 12.5v-4M13.5 12.5V11"/>',
  lab: '<path d="M9 3h6"/><path d="M10 3v6.5L4.6 18.4A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.6L14 9.5V3"/><path d="M7.5 15h9"/>',
  admin: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  kronik: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M8.5 17h5"/>',
  gunes: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ay: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.5 6.5 0 0 0 11 11z"/>',
};
function ikon(yol) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${yol}</svg>`; }
app.baslat();

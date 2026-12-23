// Mağaza Stüdyosu — ana simülasyon motoru.
// İki katman: (1) Huff tabanlı ilçe talebi + yaya trafiği (günlük), (2) mağaza içi müşteri/personel ajanları (5 dk tik).
// Sonuçlar elle atanmaz; yamyamlık, açılış rampası, kayıp satışlar mekanizmadan doğar ve literatür bantlarıyla doğrulanır.
import { Rng, clamp, logistic, hash32, sayiAl } from './rng.js';
import { KATEGORILER, ROLLER, KONUM_TURLERI, TICK_DAKIKA, varsayilanAyarlar, varsayilanSehir, BASLANGIC_MAGAZALARI, GIDER_KALEMLERI } from './config.js';
import { tarihEkle, tarihBilgi, havaUret, havaTrafik, havaKategori, HAFTA_CARPANI, SAAT_PROFILI, HAVA_AD } from './takvim.js';
import { kisiUret, adKumesi, verim, satisGucu, ayrilmaOlasiligi, moralGuncelle, adaylarUret, izinPlanla, istifaNedeni, denemeFeshiGunluk } from './insan.js';
import { kisiMaliyet, netiMaliyete, cikisMaliyeti, yillikIzinHakki, bordroAyar, CIKIS_TURLERI } from './bordro.js';
import { yerlesimUret } from './yerlesim.js';
import KAL from '../data/kalibrasyon.js';

const SEGMENTLER = [
  { id: 'trend', ad: 'Genç trend', pay: 0.28, fiyatDuy: 1.0, yardim: 0.3, upt: 1.0, sabir: 0.8 },
  { id: 'ofis', ad: 'Çalışan profesyonel', pay: 0.27, fiyatDuy: 0.7, yardim: 0.5, upt: 1.15, sabir: 0.7 },
  { id: 'aile', ad: 'Aile alışverişi', pay: 0.2, fiyatDuy: 1.1, yardim: 0.55, upt: 1.35, sabir: 1.0 },
  { id: 'indirim', ad: 'İndirim avcısı', pay: 0.17, fiyatDuy: 1.8, yardim: 0.25, upt: 1.1, sabir: 1.2 },
  { id: 'sadik', ad: 'Sadık müşteri', pay: 0.08, fiyatDuy: 0.6, yardim: 0.45, upt: 1.25, sabir: 1.1 },
];

const TICK_SAAT = 60 / TICK_DAKIKA;
const SAYAC_ALANLARI = ['gecen', 'giren', 'hedefli', 'yardimIstek', 'yardimAlan', 'yardimKacan', 'kabin', 'kabinKacan', 'alici', 'islem', 'adet', 'ciro', 'smm', 'indirimTutar',
  'kayipStok', 'kayipKuyruk', 'kayipFiyat', 'kayipKararsiz', 'kayipStokTutar', 'kayipKuyrukTutar', 'beklemeToplam', 'npsP', 'npsD', 'npsN', 'personelSaat', 'fazlaMesaiSaat',
  'uyeKazanim', 'uyeAlis', 'iadeZiyaret', 'firePara', 'kayipRafBos', 'depodanGetir', 'isDk', 'rafaDizilen'];
const GIDER_ANAHTAR = GIDER_KALEMLERI.map((g) => g[0]);
const PERSONEL_ANAHTAR = GIDER_KALEMLERI.filter((g) => g[2] === 'personel').map((g) => g[0]);
// Kampanyasız taban mevsim: gerçek aylık endeks sezon sonu indiriminin etkisini zaten içerir. Model indirimi
// (fiyat, hedefli ziyaret, dönüşüm) ayrıca ürettiği için trafik tabanından indirim payı çıkarılır; yoksa Ocak/Temmuz
// çift sayılır. Düzeltme = (gerçek / model)², `node tools/mevsim_olc.mjs` ile ölçüldü (talep ≈ √mevsim).
// Konum karakterine göre mevsim profili (ortalama 1). Kampüs: akademik takvim, yazın öğrenci yok; liman/sahil: yaz gezgini;
// outlet: yaz günübirlik gezisi, Ocak indirim avı; avm: sıcakta serinlik için gelen yaya. [L: AVM ve cadde trafiğinin hava/sezon duyarlılığı farklı; öğrenci bölgeleri akademik takvime bağlı]
const YER_MEVSIM = {
  kampus: [1.05, 0.95, 1.1, 1.1, 1.05, 0.85, 0.65, 0.7, 1.2, 1.2, 1.1, 1.05],
  liman: [0.85, 0.85, 0.9, 0.95, 1.05, 1.15, 1.3, 1.3, 1.05, 0.9, 0.85, 0.85],
  outlet: [1.1, 0.9, 0.9, 0.95, 1.0, 1.05, 1.15, 1.15, 0.95, 0.95, 0.95, 0.95],
  avm_sicak: [0.97, 0.97, 0.97, 0.97, 1.0, 1.05, 1.1, 1.08, 1.0, 0.97, 0.96, 0.96],
};
// Perakende iş piyasası mevsimselliği: gerçek işe giriş ay endeksi [V: magaza-sim işe giriş kayıtları, 12 aylık ortalama = 1]
const IS_PIYASASI = [0.86, 0.65, 0.75, 0.8, 0.9, 1.24, 1.5, 0.99, 1.08, 1.2, 1.03, 1.01];
const MEVSIM_DUZ = { 1: 0.74, 2: 0.84, 3: 1.212, 4: 1.154, 5: 1.183, 6: 1.184, 7: 0.656, 8: 0.89, 9: 1.056, 10: 1.197, 11: 1.228, 12: 1.174 };
const MEVSIM_TABAN = Object.fromEntries(Object.entries(KAL.mevsim_endeksi).map(([a, v]) => [a, v * MEVSIM_DUZ[a] ** 2]));
const OP_VARSAYILAN = { vitrin_degisim_gun: 21, vitrin_malzeme: 90, koleksiyon_malzeme: 220, mesaiyle_tamamla_gun: 5, raf_kapasite_m2: 9, rafa_dizme_dk: 0.6, sayim_dk_m2: 1.6, pos_orani: 0.016, ambalaj_islem: 0.32, ortak_alan_m2: { avm: 3.5, cadde: 0.8, outlet: 2.2 }, enerji_m2: 1.6, dekor_yipranma_yil: 0.045 };

function bosSayac() { const o = {}; for (const k of SAYAC_ALANLARI) o[k] = 0; o.katCiro = {}; o.katAdet = {}; o.saatCiro = new Array(12).fill(0); o.saatGiren = new Array(12).fill(0); o.segment = {}; return o; }
function sayacTopla(a, b) {
  for (const k of SAYAC_ALANLARI) a[k] += b[k];
  for (const k in b.katCiro) a.katCiro[k] = (a.katCiro[k] || 0) + b.katCiro[k];
  for (const k in b.katAdet) a.katAdet[k] = (a.katAdet[k] || 0) + b.katAdet[k];
  for (let i = 0; i < 12; i++) { a.saatCiro[i] += b.saatCiro[i]; a.saatGiren[i] += b.saatGiren[i]; }
  for (const k in b.segment) a.segment[k] = (a.segment[k] || 0) + b.segment[k];
}
const mesafe = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * 0.18; // harita birimi → km (şehir ~18 km)

export class Simulasyon {
  constructor(opts = {}) {
    if (opts.durum) {
      this.d = opts.durum;
      this.rng = new Rng(1);
      this.rng.s = this.d.rngDurum;
      this.idSenkronla();
      this.gocEt();
      adKumesi(() => (this.d ? this.adlar() : null));
      return;
    }
    const ayar = opts.ayarlar || varsayilanAyarlar();
    adKumesi(() => (this.d ? this.adlar() : null));
    const sehir = opts.sehir || varsayilanSehir();
    this.rng = new Rng(ayar.tohum);
    this.d = {
      surum: 1, ayar, sehir,
      gun: 0, tarih: ayar.baslangic, tick: 0, acik: false,
      hava: null,
      marka: {
        kasa: opts.baslangicKasa ?? 250000,
        bilinirlik: Object.fromEntries(sehir.ilceler.map((i) => [i.id, 0.12])),
        itibar: 0.55, adstock: {}, uyeler: 1800, referansFiyat: 1.0, yenilik: 0.7,
        online: { gun: null, ay: null },
      },
      magazalar: [], kisiler: {}, eskiKisiler: [],
      depo: {}, depoSiparis: [], tahmin: {},
      rakipler: sehir.rakipler.map((r) => ({ ...r, aktif: true })),
      kronik: [], kronikSeq: 0, acikPozisyonlar: [], adaylar: {},
      seri: { gunluk: [], aylik: [] },
      onlineSayac: null, aySayac: null, gunSayac: null,
      finansAy: null, ayAnahtar: null,
      kampanyaAktif: [],
      idSayac: 0, rngDurum: 0,
    };
    for (const k of KATEGORILER) { this.d.depo[k.id] = 0; this.d.tahmin[k.id] = 4; }
    for (const b of BASLANGIC_MAGAZALARI.slice(0, opts.magazaSayisi ?? 3)) this.magazaKur(b, { hazir: true });
    // Merkez depo başlangıç stoku: zincir tahmininin depo kapsama günü kadar.
    for (const k of KATEGORILER) this.d.depo[k.id] = Math.round(this.zincirGunlukTahmin(k.id) * (this.d.ayar.satin_alma.depo_kapsama_gun + this.d.ayar.satin_alma.tedarik_suresi_gun));
    this.bilinirlikDengele();
    this.gunBasla();
    this.kronikEkle('sistem', `${ayar.marka.ad} zinciri ${this.d.magazalar.length} mağazayla açılışa hazır.`);
  }

  // Örnek-içi (instance-scoped) kişi kimliği üretici: klonlar/Deney Lab asla çakışmaz.
  idUret() { this.d.idSayac = (this.d.idSayac || 0) + 1; return 'P' + this.d.idSayac; }
  idSenkronla() {
    let maxId = Number(this.d.idSayac) || 0;
    const bak = (id) => { if (typeof id === 'string' && /^P\d+$/.test(id)) maxId = Math.max(maxId, Number(id.slice(1))); };
    for (const id of Object.keys(this.d.kisiler || {})) bak(id);
    for (const e of this.d.eskiKisiler || []) bak(e.id);
    for (const liste of Object.values(this.d.adaylar || {})) for (const a of liste || []) bak(a.id);
    this.d.idSayac = maxId;
  }

  // ---------- yardımcılar ----------
  get ayar() { return this.d.ayar; }
  // Eski kayıtları yeni modele taşı (bordro/operasyon ayarları, arka depo, vitrin/dekor, iş kuyruğu, izin bakiyesi)
  gocEt() {
    const v = varsayilanAyarlar(); const a = this.d.ayar;
    for (const k of ['bordro', 'operasyon']) a[k] = { ...v[k], ...(a[k] || {}) };
    a.vardiya = { ...v.vardiya, ...(a.vardiya || {}) };
    a.insan_kaynaklari = { ...v.insan_kaynaklari, ...a.insan_kaynaklari };
    if (this.d.kronikSeq == null) this.d.kronikSeq = (this.d.kronik || []).length;
    // Eski kayıt eski talep ayarıyla devam eder (yeni varsayılanlar yamyamlık kalibrasyonuyla birlikte değişti)
    if (a.sim.hedefli_katsayi == null) { a.sim.hedefli_katsayi = 0.00092; a.sim.giris_katsayi = 0.029; a.sim.dis_secenek ??= 18; }
    // Konum mevsim profili eski kayıtta yok: varsayılan şehirden kimliğe göre taşı
    const vs = Object.fromEntries(varsayilanSehir().yerler.map((y) => [y.id, y.mevsim]));
    for (const y of this.d.sehir.yerler) if (y.mevsim === undefined && vs[y.id]) y.mevsim = vs[y.id];
    for (const m of this.d.magazalar) {
      m.isler ||= []; m.dekor ??= m.vm ?? 0.6; m.vitrin ??= m.vm ?? 0.6; m.vitrinSonGun ??= this.d.gun;
      for (const k in m.stok || {}) m.stok[k].depo ??= 0;
    }
    for (const k of Object.values(this.d.kisiler)) { k.izinBakiye ??= 0; k.uyum ??= 0.55; k.gorsel ??= 0.5; }
  }
  aktifMagazalar() { return this.d.magazalar.filter((m) => m.durum === 'acik'); }
  magaza(id) { return this.d.magazalar.find((m) => m.id === id); }
  yer(id) { return this.d.sehir.yerler.find((y) => y.id === id); }
  ilce(id) { return this.d.sehir.ilceler.find((i) => i.id === id); }
  kisi(id) { return this.d.kisiler[id]; }
  personel(m) { return m.personel.map((id) => this.d.kisiler[id]).filter(Boolean); }
  kronikEkle(tur, metin, magaza = null, kisi = null) {
    this.d.kronikSeq = (this.d.kronikSeq || 0) + 1;
    this.d.kronik.push({ seq: this.d.kronikSeq, gun: this.d.gun, tarih: this.d.tarih, saat: this.saatMetni(), tur, metin, magaza, kisi });
    if (this.d.kronik.length > 3000) this.d.kronik.splice(0, this.d.kronik.length - 3000);
  }
  saatMetni() {
    const dk = this.calismaSaatleri().ac * 60 + this.d.tick * TICK_DAKIKA;
    return `${String(Math.floor(dk / 60)).padStart(2, '0')}:${String(dk % 60).padStart(2, '0')}`;
  }
  mt() { return this.d.gun * 1000 + this.d.tick; }
  // Tek kaynak: vardiya planı, saat göstergesi ve gün uzunluğu aynı (tam saate yuvarlanmış, sınırlanmış) saatleri kullanır.
  calismaSaatleri() {
    const v = this.ayar.vardiya || {};
    const ac = Math.round(sayiAl(v.acilis, 10, 6, 20));
    return { ac, kp: Math.round(sayiAl(v.kapanis, 22, ac + 1, 24)) };
  }
  gunlukTickSayisi() { const { ac, kp } = this.calismaSaatleri(); return (kp - ac) * TICK_SAAT; }
  zincirGunlukTahmin(katId) {
    return this.d.magazalar.filter((m) => m.durum !== 'kapali').reduce((s, m) => s + (m.tahmin[katId] || 0), 0);
  }
  fiyat(katId, m) {
    const k = KATEGORILER.find((c) => c.id === katId);
    const katCarpan = this.ayar.fiyat?.[katId] ?? 1;
    return k.fiyat * this.ayar.marka.fiyat_konumu * katCarpan;
  }
  indirimOrani(katId, m) {
    let oran = 0;
    for (const kp of this.d.kampanyaAktif) {
      if ((kp.kategoriler?.length ? kp.kategoriler.includes(katId) : true) && (kp.magazalar?.length ? kp.magazalar.includes(m.id) : true)) oran = Math.max(oran, kp.oran);
    }
    return oran;
  }

  op() { return { ...OP_VARSAYILAN, ...(this.ayar.operasyon || {}) }; }
  // Satış alanının kategori kapasitesi: m² × raf yoğunluğu; kategori payı satış tahminine göre (sezonla kayar)
  rafKapasite(m, katId) {
    const top = KATEGORILER.reduce((s2, k) => s2 + (m.tahmin[k.id] || 0), 0) || 1;
    return Math.round(m.m2 * this.op().raf_kapasite_m2 * Math.max(0.04, (m.tahmin[katId] || 0) / top));
  }
  // Kişinin işverene aylık maliyeti (net → brüt + SGK + yan haklar)
  kisiMaliyet(k) { return kisiMaliyet(k, this.ayar); }
  // Müdürün etkin liderlik/disiplini: yeni atanan müdür mağazayı, ekibi ve süreçleri ~4 ayda tanır.
  // [V] MM değişiminde kısa dönem ciro ≈ −%1,5 (magaza-sim beklenen büyüklükler); [L] liderlik devri (succession) literatürü
  mudurEtki(mudur) {
    if (!mudur) return { liderlik: 0.3, disiplin: 0.3, uyum: 0 };
    const g = mudur.mudurBas == null ? 999 : this.d.gun - mudur.mudurBas; const u = 0.45 + 0.55 * Math.min(1, g / 120);
    return { liderlik: 0.3 + (mudur.liderlik - 0.3) * u, disiplin: 0.3 + (mudur.disiplin - 0.3) * u, uyum: u };
  }
  // Mağaza işi (vitrin, koleksiyon geçişi, sayım, indirim hazırlığı): personelin boş zamanından yapılır
  isEkle(m, tur, dk, malzeme = 0, aciklama = '') {
    if (m.isler.some((x) => x.tur === tur)) return;
    m.isler.push({ tur, kalanDk: dk, toplamDk: dk, kaliteDk: 0, acilis: this.d.gun, aciklama });
    if (malzeme > 0) { this.d.marka.kasa -= malzeme; this.finansYaz(m.id, 'vm_malzeme', malzeme); }
  }

  // ---------- mağaza kurma / açma / kapama ----------
  magazaKur(b, { hazir = false } = {}) {
    const yer = this.yer(b.yer);
    const id = 'M' + (this.d.magazalar.length + 1);
    const m = {
      id, ad: yer.ad, yer: yer.id, ilce: yer.ilce, tur: yer.tur,
      m2: b.m2, kabin: b.deneme_kabini, kasaSayisi: b.kasa, vm: b.vm,
      dekor: b.vm, vitrin: 0.85, vitrinSonGun: hazir ? -this.rng.int(0, 18) : 0, isler: [], // dekor: fiziksel düzen (yatırım); vitrin: tazelik (emek)
      durum: hazir ? 'acik' : 'kurulum',
      kurulumBitis: hazir ? 0 : this.d.gun + (b.kurulumGun ?? 60),
      acilisGun: hazir ? -400 : null, kapanisGun: null,
      norm: { MM: 1, MY: 1, SD: b.sd, KS: b.ks ?? 0, DP: b.dp ?? 0, PT: b.pt ?? 1 },
      personel: [], mudur: null,
      stok: {}, siparisler: [], tahmin: {},
      musteriler: [], kuyruk: [], kabinKuyruk: [], kabinDolu: [],
      duzen: 0.8, itibar: 0.55, npsHafiza: [],
      yeniMerak: hazir ? 0 : 1,
      gun: bosSayac(), ay: bosSayac(),
      gunluk: [], aylik: [], isi: Array.from({ length: 7 }, () => new Array(12).fill(0)), isiSay: Array.from({ length: 7 }, () => new Array(12).fill(0)),
      capex: b.m2 * 210 * (0.6 + b.vm * 0.8), depozito: 0,
      kiraAylik: Math.round(b.m2 * yer.kira_m2),
      hedefBuyume: 0.05, magazaPazarlama: 0,
      sayimSonGun: 0, sonSayimFark: 0,
      yerlesim: yerlesimUret(b.m2, b.deneme_kabini, b.kasa, this.rng.fork(id)),
      gunlukZiyaretci: 0, gunlukGecen: 0,
      acilisOncesiHazir: hazir,
    };
    // Başlangıç tahmini: kalibrasyon medyanından (≈ £41 bin/ay) m² ve konuma göre.
    const aylikCiro = KAL.ciro_aylik_gbp.p50 * Math.pow(b.m2 / 240, 0.55) * (this.yerTrafik(yer) / 2600) ** 0.5;
    const gunlukAdet = aylikCiro / 30 / 22;
    const pay = this.kategoriPaylari(tarihBilgi(this.d.tarih).sezon);
    for (const k of KATEGORILER) {
      m.tahmin[k.id] = gunlukAdet * pay[k.id];
      const adet = hazir ? Math.round(m.tahmin[k.id] * this.ayar.satin_alma.kapsama_gun_hedef) : 0;
      m.stok[k.id] = { adet, depo: 0, kayit: adet, yas: hazir ? 40 : 0 };
    }
    // Satış alanına sığmayan kısım arka depoda bekler
    for (const k of KATEGORILER) { const st = m.stok[k.id]; const raf = Math.min(st.adet, this.rafKapasite(m, k.id)); st.depo = st.adet - raf; st.adet = raf; }
    if (!hazir) {
      m.depozito = m.kiraAylik * 3;
      this.d.marka.kasa -= m.capex + m.depozito;
      this.kronikEkle('acilis', `${m.ad} için kira sözleşmesi imzalandı (${b.m2} m², yatırım ${this.para(m.capex)}). Açılış ${b.kurulumGun ?? 60} gün sonra.`, m.id);
    }
    this.d.magazalar.push(m);
    // Kadro
    if (hazir) {
      const ekle = (rol, pt = false) => { const k = kisiUret(this.rng, rol, { magaza: id, pt, ucretCarpani: this.ayar.insan_kaynaklari.piyasa_ucret_carpani, idUret: () => this.idUret(), doluAdlar: this.adlar() }); this.d.kisiler[k.id] = k; m.personel.push(k.id); return k; };
      m.mudur = ekle('MM').id; ekle('MY');
      for (let i = 0; i < b.sd; i++) ekle('SD');
      for (let i = 0; i < (b.pt ?? 0); i++) ekle('SD', true);
      for (let i = 0; i < (b.ks ?? 0); i++) ekle('KS');
    }
    return m;
  }

  yeniMagazaAc({ yer, m2, kabin = 4, kasa = 2, vm = 0.65, sd = 4, pt = 1, kurulumGun = 60, acilisKampanyasi = 3000 }) {
    if (this.d.magazalar.filter((m) => m.durum !== 'kapali').length >= this.ayar.sim.max_magaza) return { hata: `En fazla ${this.ayar.sim.max_magaza} mağaza açabilirsiniz.` };
    if (this.d.magazalar.some((m) => m.yer === yer && m.durum !== 'kapali')) return { hata: 'Bu yerde zaten mağazamız var.' };
    const y = this.yer(yer); if (!y) return { hata: 'Yer bulunamadı.' };
    const m2Temiz = clamp(Math.round(Number(m2) || 200), 60, 1200);
    const kabinTemiz = clamp(Math.round(Number(kabin) || 1), 1, 6);
    const kasaTemiz = clamp(Math.round(Number(kasa) || 1), 1, 4);
    const m = this.magazaKur({ yer, m2: m2Temiz, deneme_kabini: kabinTemiz, kasa: kasaTemiz, vm: clamp(Number(vm) || 0.65, 0.2, 1), sd: clamp(Math.round(Number(sd) || 1), 0, 20), pt: clamp(Math.round(Number(pt) || 0), 0, 12), kurulumGun: clamp(Math.round(Number(kurulumGun) || 30), 1, 365) });
    m.acilisKampanyasi = Math.max(0, Number(acilisKampanyasi) || 0);
    return { ok: true, magaza: m.id };
  }

  magazaKapat(id, { transfer = true } = {}) {
    const m = this.magaza(id); if (!m || m.durum === 'kapali') return { hata: 'Mağaza yok/kapalı.' };
    // Gün ortasında kapanış: o ana kadarki satış gün sonunda deftere yazılır (kapananGunYaz). İçerideki müşterilerin sepeti rafa döner.
    // Gün açık değilse ya da mağaza hiç açılmadıysa sayaçta yazılmamış satış yoktur.
    if (this.d.acik && m.durum === 'acik') { for (const c of m.musteriler) if (c.sepet?.length) this.iadeSepet(m, c); } else m.gun = bosSayac();
    const ceza = m.kiraAylik * 6;
    const depozitoIade = m.depozito || 0;
    this.d.marka.kasa -= ceza - depozitoIade;
    m.depozito = 0;
    this.finansYaz(m.id, 'kira', ceza);
    const hedefler = this.aktifMagazalar().filter((x) => x.id !== id);
    m.durum = 'kapali'; // önce kapat: ayrılan müdürün yerine terfi/ilan zinciri başlamasın
    // Transfer yalnız diğer mağazalardaki açık pozisyonlara (aynı rol, FT/PT): önce en iyi satışçılar yerleşir, kalanlar kanuni
    // tazminatla çıkar. Herkesi taşımak kalan mağazaların kadrosunu şişiriyordu (100 yıllık koşuda kapanış → şişme → zarar → kapanış sarmalı).
    let tasinan = 0, tazminat = 0;
    const kisiler = this.personel(m).sort((a, b) => b.satis - a.satis);
    for (const k of kisiler) {
      const poz = transfer && k.rol !== 'MM' ? this.d.acikPozisyonlar.find((p) => p.magaza !== id && hedefler.some((h) => h.id === p.magaza) && p.rol === k.rol && !!p.pt === (k.calisma === 'PT')) : null;
      if (poz) { this.kisiTasi(k.id, poz.magaza, false); this.d.acikPozisyonlar = this.d.acikPozisyonlar.filter((p) => p !== poz); tasinan++; }
      else tazminat += this.kisiAyril(k, 'mağaza kapandı', 'kapanis').toplam; // kıdem + ihbar + izin (kanuni)
    }
    // Stok depoya geri
    for (const kat in m.stok) { this.d.depo[kat] += m.stok[kat].adet + (m.stok[kat].depo || 0); m.stok[kat].adet = 0; m.stok[kat].depo = 0; m.stok[kat].kayit = 0; }
    for (const sp of m.siparisler) this.d.depo[sp.kat] += sp.adet; // yoldaki sevkiyat da depoya döner
    m.siparisler = [];
    m.durum = 'kapali'; m.kapanisGun = this.d.gun; m.musteriler = []; m.kuyruk = []; m.kabinKuyruk = []; m.kabinDolu = []; m.anlikPersonel = null;
    this.d.acikPozisyonlar = this.d.acikPozisyonlar.filter((p) => p.magaza !== id);
    this.kronikEkle('kapanis', `${m.ad} kapatıldı. Kira cezası ${this.para(ceza)}, tazminat ${this.para(tazminat)}, ${tasinan} kişi diğer mağazalara geçti.`, id);
    return { ok: true };
  }

  para(x) { return (x < 0 ? '-' : '') + this.ayar.para + Math.round(Math.abs(x)).toLocaleString('tr-TR'); }

  // ---------- personel işlemleri ----------
  kisiTasi(kid, hedefId, kronik = true) {
    const k = this.kisi(kid); const h = this.magaza(hedefId);
    if (!k || !h) return { hata: 'Bulunamadı' };
    const eski = this.magaza(k.magaza);
    if (eski) { eski.personel = eski.personel.filter((x) => x !== kid); if (eski.mudur === kid) eski.mudur = null; }
    h.personel.push(kid); k.magaza = hedefId; k.magazaGun = 0;
    if (k.rol === 'MM') {
      if (h.mudur && h.mudur !== kid) { const eskiM = this.kisi(h.mudur); if (eskiM) { eskiM.rol = 'MY'; eskiM.gecmis.push({ gun: this.d.gun, olay: 'Müdür değişikliği ile yardımcılığa geçti' }); } }
      h.mudur = kid;
      k.mudurBas = this.d.gun; // yeni mağazada uyum süreci başlar
    }
    k.moral = clamp(k.moral - 0.05, 0, 1);
    k.gecmis.push({ gun: this.d.gun, olay: `${h.ad} mağazasına taşındı` });
    if (kronik) this.kronikEkle('personel', `${k.ad} (${ROLLER[k.rol].ad}) ${eski ? eski.ad : ''} → ${h.ad} taşındı.`, h.id, kid);
    return { ok: true };
  }
  terfi(kid, rol) {
    const k = this.kisi(kid); if (!k) return { hata: 'Yok' };
    const m = this.magaza(k.magaza);
    const eskiRol = k.rol; k.rol = rol; k.rolGun = 0;
    k.ucret = Math.max(k.ucret, Math.round(ROLLER[rol].ucret * this.ayar.insan_kaynaklari.piyasa_ucret_carpani * (k.calisma === 'PT' ? 0.55 : 1)));
    k.moral = clamp(k.moral + 0.15, 0, 1);
    if (rol === 'MM' && m) { if (m.mudur && m.mudur !== kid) { const e = this.kisi(m.mudur); if (e) e.rol = 'MY'; } m.mudur = kid; k.mudurBas = this.d.gun; }
    k.gecmis.push({ gun: this.d.gun, olay: `${ROLLER[eskiRol].ad} → ${ROLLER[rol].ad} terfi` });
    this.kronikEkle('terfi', `${k.ad} ${ROLLER[eskiRol].ad} iken ${ROLLER[rol].ad} oldu.`, k.magaza, kid);
    return { ok: true };
  }
  ucretDegistir(kid, ucret) { const k = this.kisi(kid); if (!k) return { hata: 'Yok' }; k.ucret = Math.round(ucret); k.gecmis.push({ gun: this.d.gun, olay: `Ücret ${this.para(ucret)}` }); return { ok: true }; }
  // İşveren feshi: deneme süresindeyse tazminatsız; değilse kıdem (≥1 yıl) + ihbar + kullanılmamış izin (4857 md.17, 1475 md.14)
  isten_cikar(kid, sebep = 'yönetim kararı', tur = 'yonetim') {
    const k = this.kisi(kid); if (!k) return { hata: 'Yok' };
    const m = this.magaza(k.magaza);
    const deneme = k.kidemGun < (this.ayar.insan_kaynaklari.deneme_suresi_gun ?? 60);
    const maliyet = this.kisiAyril(k, sebep, deneme ? 'deneme' : tur);
    if (m) for (const p of this.personel(m)) p.moral = clamp(p.moral - 0.03, 0, 1); // ekip morali düşer
    return { ok: true, tazminat: maliyet.toplam, maliyet };
  }
  // Çıkışın bugünkü maliyeti (önizleme; Personel kartında gösterilir)
  cikisOnizle(kid, tur = 'yonetim') {
    const k = this.kisi(kid); if (!k) return null;
    const deneme = k.kidemGun < (this.ayar.insan_kaynaklari.deneme_suresi_gun ?? 60);
    return cikisMaliyeti(k, deneme ? 'deneme' : tur, this.ayar);
  }
  egitimeGonder(kid) { const k = this.kisi(kid); if (!k || k.egitimde) return { hata: 'Uygun değil' }; k.egitimde = 2; this.d.marka.kasa -= 60; this.finansYaz(k.magaza, 'egitim', 60); return { ok: true }; }

  // Ayrılış: tür kanuni ödemeleri belirler (bordro.js CIKIS_TURLERI). Eski çağrılarda 3. parametre true ise işveren feshi.
  kisiAyril(k, sebep, tur = 'istifa', grup = null) {
    if (tur === true) tur = 'yonetim'; else if (tur === false) tur = 'istifa';
    const T = CIKIS_TURLERI[tur] || CIKIS_TURLERI.istifa;
    const m = this.magaza(k.magaza);
    const maliyet = cikisMaliyeti(k, tur, this.ayar);
    if (maliyet.toplam > 0) {
      this.d.marka.kasa -= maliyet.toplam;
      this.finansYaz(m ? m.id : null, 'tazminat', maliyet.kidem + maliyet.ihbar);
      this.finansYaz(m ? m.id : null, 'izin_ucreti', maliyet.izin);
    }
    if (m) {
      m.personel = m.personel.filter((x) => x !== k.id);
      // Müdür ayrılınca ekip sarsılır (belirsizlik, alışılmış düzenin kaybı)
      if (m.mudur === k.id) { m.mudur = null; for (const p of this.personel(m)) p.moral = clamp(p.moral - 0.05, 0, 1); }
    }
    k.durum = 'ayrildi'; k.ayrilisGun = this.d.gun; k.ayrilisSebep = sebep;
    delete this.d.kisiler[k.id];
    this.d.eskiKisiler.push({ id: k.id, ad: k.ad, rol: k.rol, magaza: k.magaza, kidemGun: k.kidemGun, sebep, tur, grup, gun: this.d.gun, istemsiz: T.isveren, moral: k.moral,
      kidemTaz: Math.round(maliyet.kidem), ihbarTaz: Math.round(maliyet.ihbar), izinUcret: Math.round(maliyet.izin) });
    if (this.d.eskiKisiler.length > 600) this.d.eskiKisiler.shift();
    if (m && m.aySayacAyrilma !== undefined) m.aySayacAyrilma++;
    if (m) m.ayAyrilan = (m.ayAyrilan || 0) + 1;
    const odeme = [maliyet.kidem > 0 && `kıdem ${this.para(maliyet.kidem)}`, maliyet.ihbar > 0 && `ihbar ${this.para(maliyet.ihbar)}`, maliyet.izin > 0 && `izin ücreti ${this.para(maliyet.izin)}`].filter(Boolean).join(', ');
    this.kronikEkle('ayrilma', `${k.ad} (${ROLLER[k.rol].ad}, ${Math.round(k.kidemGun / 30)} ay kıdem) ayrıldı — ${T.ad}: ${sebep}${odeme ? ` · ödenen: ${odeme}` : ''}.`, k.magaza, k.id);
    // Yerine ilan: geçici (belirli süreli) kadro hangi yolla çıkarsa çıksın yenilenmez; ilan yalnız rol normun altına düştüyse açılır.
    // (Geçicinin deneme feshi/istifası kalıcı PT ilanı açıyor, kadro her yaz birer kişi büyüyordu: 100 yılda 21 → 63 kişi.)
    if (m && m.durum !== 'kapali' && tur !== 'sozlesme' && k.sozlesmeBitis == null) {
      const pt = k.calisma === 'PT';
      const norm = k.rol === 'SD' ? (pt ? m.norm.PT : m.norm.SD) : (m.norm[k.rol] ?? 1);
      const mevcut = this.personel(m).filter((x) => x.id !== k.id && x.rol === k.rol && (x.calisma === 'PT') === pt && x.sozlesmeBitis == null).length
        + this.d.acikPozisyonlar.filter((p) => p.magaza === m.id && p.rol === k.rol && !!p.pt === pt).length;
      if (mevcut < norm) this.pozisyonAc(m.id, k.rol, pt);
    }
    return maliyet;
  }

  pozisyonAc(mid, rol, pt = false) {
    const m = this.magaza(mid);
    // Müdür boşluğu, gerçek kaynak karışımıyla: yardımcıdan terfi ~%20 (anında), başka mağazadan yatay transfer ~%40 (≈2 hafta),
    // dışarıdan alım ~%40 (≈5 hafta). Arada mağaza müdürsüz işler. [V: 187 MM değişimi — yatay transfer %38,5, dışarıdan %26,
    // MY→MM terfi %15,5, diğer %20; boşluk 0 ay %70, 1 ay %20, ort. 0,5 ay]
    let transfer = false;
    if (rol === 'MM') {
      const my = this.personel(m).find((p) => p.rol === 'MY');
      const r = this.rng.next();
      if (my && this.ayar.insan_kaynaklari.ic_terfi !== false && r < 0.2) { this.terfi(my.id, 'MM'); rol = 'MY'; }
      else transfer = r < 0.6;
    }
    if (rol === 'MY' && this.ayar.insan_kaynaklari.ic_terfi !== false) {
      const sdler = this.personel(m).filter((p) => p.rol === 'SD' && p.calisma === 'FT' && p.kidemGun > 240).sort((a, b) => (b.satis + b.liderlik) - (a.satis + a.liderlik));
      if (sdler.length) { this.terfi(sdler[0].id, 'MY'); rol = 'SD'; }
    }
    const sure = transfer ? Math.max(1, Math.round(this.rng.lognormal(12, 0.6)))
      : Math.max(5, Math.round(this.rng.lognormal(rol === 'MM' ? 35 : rol === 'MY' ? 28 : 18, 0.35) / this.ayar.insan_kaynaklari.ise_alim_butcesi));
    this.d.acikPozisyonlar.push({ id: 'A' + this.d.gun + '-' + this.rng.int(100, 999), magaza: mid, rol, pt, acilis: this.d.gun, dolum: this.d.gun + sure, ...(transfer ? { transfer: true } : {}) });
  }

  ise_al(mid, aday) {
    const m = this.magaza(mid);
    aday.magaza = mid; aday.magazaGun = 0;
    aday.izinGunleri = izinPlanla(this.rng, aday);
    this.d.kisiler[aday.id] = aday; m.personel.push(aday.id);
    if (aday.rol === 'MM') { if (m.mudur) { const e = this.kisi(m.mudur); if (e) e.rol = 'MY'; } m.mudur = aday.id; aday.mudurBas = this.d.gun; }
    aday.gecmis.push({ gun: this.d.gun, olay: `${m.ad} mağazasında işe başladı` });
    const ik = this.ayar.insan_kaynaklari;
    aday.oryantasyon = ik.oryantasyon_gun ?? 2; // ücretli eğitim, sahada değil
    const isAlim = (ik.ise_alim_ilan ?? 60) * (ik.ise_alim_butcesi ?? 1) + (ik.kiyafet ?? 35);
    this.d.marka.kasa -= isAlim;
    this.kronikEkle('ise_alim', `${aday.ad} ${m.ad} mağazasına ${ROLLER[aday.rol].ad} (${aday.calisma === 'PT' ? 'yarı zamanlı' : 'tam zamanlı'}) olarak katıldı · işverene aylık ${this.para(this.kisiMaliyet(aday).toplam)}.`, mid, aday.id);
    this.finansYaz(mid, 'ise_alim', isAlim);
  }

  adayListesi(mid, rol, pt = false) {
    const anahtar = `${mid}-${rol}-${pt}`;
    if (!this.d.adaylar[anahtar]) {
      this.d.adaylar[anahtar] = adaylarUret(this.rng, rol, 4, { butce: this.ayar.insan_kaynaklari.ise_alim_butcesi, itibar: this.d.marka.itibar, piyasa: this.ayar.insan_kaynaklari.piyasa_ucret_carpani, pt, idUret: () => this.idUret(), doluAdlar: this.adlar() });
    }
    return this.d.adaylar[anahtar];
  }
  adayIseAl(mid, rol, pt, adayId) {
    const anahtar = `${mid}-${rol}-${pt}`;
    const liste = this.d.adaylar[anahtar] || [];
    const a = liste.find((x) => x.id === adayId); if (!a) return { hata: 'Aday yok' };
    this.ise_al(mid, a);
    delete this.d.adaylar[anahtar];
    const idx = this.d.acikPozisyonlar.findIndex((p) => p.magaza === mid && p.rol === rol && !!p.pt === !!pt);
    if (idx >= 0) this.d.acikPozisyonlar.splice(idx, 1);
    return { ok: true };
  }

  // ---------- talep ----------
  kategoriPaylari(sezon, hava = null) {
    const w = {}; let t = 0;
    for (const k of KATEGORILER) { w[k.id] = k.sezon[sezon] * (hava ? havaKategori(hava, k.id) : 1) * (k.id === 'aksesuar' ? 0.9 : 1); t += w[k.id]; }
    for (const k in w) w[k] /= t;
    return w;
  }

  // Huff olasılığı: ilçe i'deki alışverişçinin mağaza j'yi seçmesi. [L: Huff 1964; λ≈2, Wieland 2017]
  huffPaylari() {
    const lam = this.ayar.sim.yamyamlik_lambda ?? 2.0;
    const secenek = [];
    for (const m of this.d.magazalar) if (m.durum === 'acik') {
      const y = this.yer(m.yer);
      const cekim = Math.pow(m.m2, 0.8) * (0.55 + m.itibar) * (0.8 + 0.4 * m.vm) * Math.pow(this.ayar.marka.fiyat_konumu, -1.2) * (0.6 + this.ayar.marka.kalite * 0.8);
      secenek.push({ id: m.id, biz: true, x: y.x, y: y.y, cekim });
    }
    for (const r of this.d.rakipler) if (r.aktif) {
      const y = this.yer(r.yer);
      secenek.push({ id: r.id, biz: false, x: y.x, y: y.y, cekim: Math.pow(240, 0.8) * r.cekim * 1.05 * Math.pow(r.fiyat, -0.6) });
    }
    const pay = {};
    for (const il of this.d.sehir.ilceler) {
      const p = {}; let top = 0;
      for (const s of secenek) { const d = Math.max(0.6, mesafe(il, s)); const v = s.cekim * Math.pow(d, -lam); p[s.id] = v; top += v; }
      // dış seçenek (şehir merkezi dışı / online rakipler) sabit ağırlık
      top += this.ayar.sim.dis_secenek ?? 10;
      for (const k in p) p[k] /= top;
      pay[il.id] = p;
    }
    return pay;
  }

  // Gün başında her mağazanın beklenen trafiği.
  gunlukTalep() {
    const t = tarihBilgi(this.d.tarih);
    const mevsim = MEVSIM_TABAN[String(t.ay)];
    const eko = this.eko();
    const huff = this.huffPaylari();
    this.d.huff = huff;
    const pzEtki = this.pazarlamaEtkisi();
    for (const m of this.aktifMagazalar()) {
      const y = this.yer(m.yer);
      const aw = this.d.marka.bilinirlik[m.ilce];
      const kampanya = Math.max(0, ...KATEGORILER.map((k) => this.indirimOrani(k.id, m)));
      const rakipSayisi = this.d.rakipler.filter((r) => r.aktif && r.yer === m.yer).reduce((s, r) => s + r.cekim, 0);
      const ht = havaTrafik(this.d.hava, m.tur);
      // (1) Yaya trafiği × vitrin girişi
      const yerel = this.yerelCarpan(y, t.ay) * this.olgunluk(m);
      const gecen = this.yerTrafik(y) * HAFTA_CARPANI[t.hg] * ht * Math.sqrt(mevsim) * eko * yerel;
      const giris = (this.ayar.sim.giris_katsayi ?? 0.0143) * (0.75 + 0.5 * aw) * (0.6 + 0.7 * m.vm) * (0.85 + 0.3 * this.d.marka.yenilik) * (1 + kampanya * 0.45) * (0.8 + 0.4 * m.itibar)
        / (1 + 0.18 * rakipSayisi) * (1 + 0.25 * m.yeniMerak) * Math.pow(this.ayar.marka.fiyat_konumu, -0.5);
      // (2) Hedefli ziyaret: Huff payı × ilçe nüfusu × bilinirlik
      let hedefli = 0;
      for (const il of this.d.sehir.ilceler) {
        const awi = this.d.marka.bilinirlik[il.id];
        hedefli += il.nufus * (this.ayar.sim.hedefli_katsayi ?? 0.00118) * Math.sqrt(awi) * il.gelir * (il.talep ?? 1) * (huff[il.id][m.id] || 0);
      }
      hedefli *= HAFTA_CARPANI[t.hg] * Math.pow(ht, 0.6) * Math.sqrt(mevsim) * eko * pzEtki * (1 + kampanya * 0.6) * yerel
        * (this.ayar.sadakat.aktif ? 1 + (this.d.marka.uyeler / 40000) * (this.ayar.sadakat.tekrar_ziyaret_carpani - 1) : 1);
      m.gunlukGecen = gecen;
      m.gunlukGirisOrani = giris;
      m.gunlukHedefli = hedefli;
      const gz = this.yerGizli(y);
      const iadeEk = m.ertesiGunIadeTrafik || 0;
      m.ertesiGunIadeTrafik = 0;
      hedefli = hedefli * gz + iadeEk;
      m.gunlukHedefli = hedefli;
      m.gunlukGirisOrani = giris * gz;
      m.gunlukZiyaretci = gecen * giris * gz + hedefli;
    }
  }

  pazarlamaEtkisi() {
    // Kanal adstock'u → hedefli ziyarete çarpan (azalan getiri). [L: adstock/log-getiri yaygın pazarlama karması modeli]
    const pz = this.ayar.pazarlama; const a = this.d.marka.adstock;
    let etki = 1;
    const kanallar = { sosyal: 0.06, acik_hava: 0.035, influencer: 0.05, crm: 0.04, yerel_etkinlik: 0.03, online_reklam: 0.03 };
    for (const k in kanallar) etki += kanallar[k] * Math.log1p((a[k] || 0) / 1500);
    return etki;
  }

  // ---------- gün döngüsü ----------
  gunBasla() {
    const d = this.d;
    adKumesi(() => this.adlar()); // isim havuzu her zaman ilerleyen dünyaya bağlı (Deney Lab kopyaları geride kalmasın)
    d.hava = this.ayar.hava.zorla ? { tur: this.ayar.hava.zorla, sicaklik: this.ayar.hava.sicaklik ?? 15 } : havaUret(this.rng, d.tarih, d.hava);
    d.tick = 0; d.acik = true;
    const t = tarihBilgi(d.tarih);
    if (d.ayAnahtar !== t.ayAnahtar) this.ayBasla(t);
    this.kampanyaGuncelle(t);
    // Kurulum tamamlanan mağazaları aç
    for (const m of d.magazalar) {
      if (m.durum === 'kurulum') {
        if (d.gun === m.kurulumBitis - 18 && !m.isAlimBasladi) {
          m.isAlimBasladi = true;
          for (const [rol, n] of Object.entries({ MM: 1, MY: 1, SD: m.norm.SD })) for (let i = 0; i < n; i++) this.pozisyonAc(m.id, rol, false);
          for (let i = 0; i < m.norm.PT; i++) this.pozisyonAc(m.id, 'SD', true);
          this.kronikEkle('ise_alim', `${m.ad} için ekip alımı başladı.`, m.id);
        }
        if (d.gun >= m.kurulumBitis) this.magazaAcilis(m);
      }
    }
    this.gunlukTalep();
    for (const m of this.aktifMagazalar()) {
      m.rngS = hash32(`${this.ayar.tohum}|${m.id}|${d.gun}`); m.gun = bosSayac();
      this.magazaRng(m, () => this.vardiyaPlanla(m, t));
      // Açılış öncesi yarım saat: açılış ekibi rafları doldurur, vitrin/sayım işine devam eder
      const acilisEkibi = this.personel(m).filter((k) => k.vardiya && k.vardiya.bas === this.calismaSaatleri().ac);
      this.isGucu(m, acilisEkibi, 30);
    }
    d.gunSayac = bosSayac();
  }

  magazaAcilis(m) {
    m.durum = 'acik'; m.acilisGun = this.d.gun;
    // İlk sevkiyat depodan
    for (const k of KATEGORILER) {
      const hedef = Math.round(m.tahmin[k.id] * this.ayar.satin_alma.kapsama_gun_hedef);
      const adet = Math.min(hedef, this.d.depo[k.id]);
      this.d.depo[k.id] -= adet;
      const raf = Math.min(adet, this.rafKapasite(m, k.id));
      m.stok[k.id] = { adet: raf, depo: adet - raf, kayit: adet, yas: 0 };
    }
    m.vitrin = 0.95; m.vitrinSonGun = this.d.gun;
    if (m.acilisKampanyasi) { this.d.marka.adstock.yerel_etkinlik = (this.d.marka.adstock.yerel_etkinlik || 0) + m.acilisKampanyasi; this.d.marka.kasa -= m.acilisKampanyasi; this.finansYaz(m.id, 'pazarlama', m.acilisKampanyasi); }
    const bil = this.d.marka.bilinirlik;
    bil[m.ilce] = clamp(bil[m.ilce] + 0.05, 0, 1);
    this.kronikEkle('acilis', `🎉 ${m.ad} kapılarını açtı! Ekip: ${m.personel.length} kişi.`, m.id);
  }

  kampanyaGuncelle(t) {
    const ak = [];
    const ind = this.ayar.indirim;
    for (const kp of ind.kampanyalar || []) {
      if (this.d.tarih >= kp.baslangic && this.d.tarih <= kp.bitis) ak.push(kp);
    }
    if (ind.sezon_sonu) {
      for (const b of ind.sezon_sonu_baslangic) {
        const bas = `${t.yil}-${b}`; const bit = tarihEkle(bas, ind.sezon_sonu_gun);
        if (this.d.tarih >= bas && this.d.tarih <= bit) {
          // Sezon sonu: o sezonun yaşlı stoklu kategorilerinde
          ak.push({ ad: 'Sezon sonu indirimi', oran: ind.sezon_sonu_oran, kategoriler: [], otomatik: true });
        }
      }
    }
    const onceki = new Set(this.d.kampanyaAktif.map((k) => k.ad));
    for (const k of ak) if (!onceki.has(k.ad)) {
      this.kronikEkle('kampanya', `📣 "${k.ad}" başladı: %${Math.round(k.oran * 100)} indirim.`);
      for (const m of this.aktifMagazalar()) if (!k.magazalar?.length || k.magazalar.includes(m.id)) { m.isler ??= []; this.isEkle(m, 'indirim', 90 + m.m2 * 0.8, 25 + m.m2 * 0.1, 'İndirim etiketleri ve afiş'); }
    }
    this.d.kampanyaAktif = ak;
  }

  // Vardiya planı: FT sabah/akşam, PT tepe. 'trafik' politikası tepe saatleri doldurur. [L: Mani vd. 2015; Chuang vd. 2016]
  vardiyaPlanla(m, t) {
    const { ac, kp } = this.calismaSaatleri();
    const L = Math.max(1, kp - ac);
    const prof = SAAT_PROFILI[m.tur] || SAAT_PROFILI.avm;
    const kapsama = new Array(L).fill(0);
    // Sahada olmayanlar: haftalık izin, yıllık izin, sağlık raporu, akademi, oryantasyon
    const yok = (k) => k.izinGunleri.includes(t.hg) || k.egitimde || (k.oryantasyon || 0) > 0 || (k.izinBitis || 0) > this.d.gun || (k.raporBitis || 0) > this.d.gun;
    const calisan = this.personel(m).filter((k) => !yok(k) && k.durum === 'aktif');
    for (const k of this.personel(m)) if (yok(k)) k.vardiya = null;
    const ftSure = Math.min(9, L), ptSure = Math.min(5, L);
    const sirali = calisan.sort((a, b) => (a.calisma === b.calisma ? (a.rol === 'MM' ? -1 : 0) : a.calisma === 'FT' ? -1 : 1));
    let i = 0;
    for (const k of sirali) {
      const sure = k.calisma === 'PT' ? ptSure : ftSure;
      let bas;
      if (this.ayar.vardiya.politika === 'esit') bas = i % 2 === 0 ? 0 : L - sure;
      else {
        // en çok açığı kapatan başlangıç
        let enIyi = 0, enIyiSkor = -1e9;
        for (let s = 0; s <= L - sure; s++) {
          let skor = 0;
          for (let h = s; h < s + sure; h++) skor += prof[Math.min(11, Math.floor(h * 12 / L))] / (1 + kapsama[h]);
          if (skor > enIyiSkor) { enIyiSkor = skor; enIyi = s; }
        }
        bas = enIyi;
        if (k.rol === 'MM') bas = Math.min(bas, 1); // müdür genelde açılışta
      }
      k.vardiya = { bas: ac + bas, bit: ac + bas + sure };
      for (let h = bas; h < bas + sure; h++) kapsama[h]++;
      i++;
    }
    // Açılış/kapanış asgari 2 kişi: eksikse yalnız mevcut vardiyaya bitişik (+1 / -1 saat) fazla mesai ekle
    let fm = 0;
    for (let h = 0; h < L; h++) {
      if (kapsama[h] < 2 && calisan.length >= 2) {
        const saatH = ac + h;
        const aday = calisan
          .filter((k) => k.calisma === 'FT' && !(saatH >= k.vardiya.bas && saatH < k.vardiya.bit) && (saatH === k.vardiya.bas - 1 || saatH === k.vardiya.bit))
          .sort((a, b) => a.fazlaMesaiSaat - b.fazlaMesaiSaat)[0];
        if (aday) {
          if (saatH === aday.vardiya.bas - 1) aday.vardiya.bas = saatH;
          else aday.vardiya.bit = saatH + 1;
          kapsama[h]++; aday.fazlaMesaiSaat++; fm++;
        }
      }
    }
    m.gunKapsama = kapsama; m.gunFazlaMesai = fm;
    // vardiya istikrarı: aynı kişinin dünkü vardiyasıyla benzerlik
    for (const k of calisan) { k.vardiyaDegisim = k.oncekiBas != null ? Math.abs(k.oncekiBas - k.vardiya.bas) : 0; k.oncekiBas = k.vardiya.bas; }
  }

  // İş gücü dağıtımı: önce arka depodan rafa (rafı en boş kategori), sonra sıradaki planlı iş (vitrin, koleksiyon, sayım).
  // Yapılmayan iş birikir: ürün depoda kalır (rafta yok → kayıp satış), vitrin eskir. [L: Ton 2009 — emek → uygulama kalitesi → satış/kâr]
  isGucu(m, kisiler, dk) {
    if (!kisiler.length) return;
    const op = this.op();
    const dizmeDk = Math.max(0.1, Number(op.rafa_dizme_dk) || 0.6);
    const kap = {}; for (const k of KATEGORILER) kap[k.id] = this.rafKapasite(m, k.id);
    for (const k of kisiler) {
      const butce = dk * verim(k); let kalan = butce;
      while (kalan >= dizmeDk) {
        let enK = null, enOran = 1;
        for (const kat of KATEGORILER) { const st = m.stok[kat.id]; if (!(st.depo > 0)) continue; const o = st.adet / Math.max(1, kap[kat.id]); if (o < enOran) { enOran = o; enK = kat.id; } }
        if (!enK) break;
        const st = m.stok[enK];
        const n = Math.min(st.depo, Math.max(1, kap[enK] - st.adet), Math.floor(kalan / dizmeDk));
        if (n <= 0) break;
        st.depo -= n; st.adet += n; kalan -= n * dizmeDk; m.gun.rafaDizilen += n; k.gorev = 'raf';
      }
      while (kalan > 0.5 && m.isler.length) {
        const is = m.isler[0];
        const harca = Math.min(kalan, is.kalanDk);
        is.kalanDk -= harca; is.kaliteDk += harca * (k.gorsel ?? 0.5); kalan -= harca; k.gorev = is.tur;
        if (is.kalanDk <= 0.01) this.isBitir(m, is);
      }
      m.gun.isDk += butce - kalan;
    }
  }

  isBitir(m, is, mesai = false) {
    m.isler = m.isler.filter((x) => x !== is);
    const mudur = this.kisi(m.mudur); const disiplin = this.mudurEtki(mudur).disiplin;
    const beceri = is.toplamDk ? is.kaliteDk / is.toplamDk : 0.5;
    const kalite = clamp(beceri * (0.85 + 0.3 * disiplin), 0, 1);
    const gunBekledi = this.d.gun - is.acilis;
    if (is.tur === 'vitrin' || is.tur === 'koleksiyon') {
      m.vitrin = clamp(0.4 + 0.6 * kalite + (is.tur === 'koleksiyon' ? 0.05 : 0), 0.3, 1); m.vitrinSonGun = this.d.gun;
      if (is.tur === 'koleksiyon') this.kronikEkle('vm', `🪟 ${m.ad}: yeni koleksiyon vitrine ve raflara çıktı (${Math.round(is.toplamDk / 60)} iş saati, ${gunBekledi} gün${mesai ? ', fazla mesaiyle' : ''}; görsel kalite %${Math.round(kalite * 100)}).`, m.id);
      else if (mesai || gunBekledi > 4) this.kronikEkle('vm', `${m.ad}: vitrin ${gunBekledi} günde değişti${mesai ? ' (kapanıştan sonra fazla mesaiyle)' : ''}; kalite %${Math.round(kalite * 100)}.`, m.id);
    } else if (is.tur === 'indirim') {
      m.vitrin = clamp(m.vitrin + 0.08, 0, 1);
    } else if (is.tur === 'sayim') {
      let fark = 0;
      for (const k of KATEGORILER) { const st = m.stok[k.id]; const gercek = st.adet + (st.depo || 0); fark += Math.abs(st.kayit - gercek); st.kayit = gercek; }
      m.sayimSonGun = this.d.gun; m.sonSayimFark = fark;
      if (fark > 25) this.kronikEkle('stok', `${m.ad} sayımında ${fark} adet kayıt farkı bulundu ve düzeltildi.`, m.id);
    }
  }

  // Ortak rastgele sayılar: her mağaza kendi akışını kullanır → senaryo karşılaştırmasında gürültü azalır.
  magazaRng(m, fn) {
    const ana = this.rng; const r = new Rng(1); r.s = m.rngS || hash32(m.id);
    this.rng = r;
    try { return fn(); } finally { m.rngS = r.s; this.rng = ana; }
  }

  // ---------- tik ----------
  adim() {
    const d = this.d;
    if (!d.acik) { this.gunBasla(); return; }
    const saatIdx = Math.min(11, Math.floor(d.tick * 12 / this.gunlukTickSayisi()));
    const saat = this.calismaSaatleri().ac + d.tick / TICK_SAAT;
    for (const m of this.aktifMagazalar()) this.magazaRng(m, () => this.magazaTik(m, saatIdx, saat));
    d.tick++;
    if (d.tick >= this.gunlukTickSayisi()) this.gunBitir();
  }

  magazaTik(m, saatIdx, saat) {
    const rng = this.rng;
    const prof = SAAT_PROFILI[m.tur] || SAAT_PROFILI.avm;
    const profTop = prof.reduce((a, b) => a + b, 0);
    const T = this.gunlukTickSayisi();
    const ticksPerSlot = T / 12;
    const lamGecen = m.gunlukGecen * prof[saatIdx] / profTop / ticksPerSlot;
    const lamGiren = (m.gunlukGecen * m.gunlukGirisOrani + m.gunlukHedefli) * prof[saatIdx] / profTop / ticksPerSlot;
    // Trafik arttıkça dönüşüm düşer (kalabalık) — personel bunu hafifletir [L: Perdikaki vd. 2012]
    const gecen = rng.poisson(lamGecen);
    m.gun.gecen += gecen;
    const yeni = rng.poisson(lamGiren);
    const hedefliPay = m.gunlukHedefli / Math.max(1e-9, m.gunlukGecen * m.gunlukGirisOrani + m.gunlukHedefli);
    for (let i = 0; i < yeni; i++) this.musteriGir(m, rng.chance(hedefliPay), saatIdx);

    // Vardiyadaki personel
    const vardiyada = this.personel(m).filter((k) => k.vardiya && saat >= k.vardiya.bas && saat < k.vardiya.bit);
    m.gun.personelSaat += vardiyada.length / TICK_SAAT;
    for (const k of vardiyada) { k.calisilanSaat += 1 / TICK_SAAT; k.ayCalisilanSaat += 1 / TICK_SAAT; if (k.mesgulKadar == null || k.mesgulKadar < this.mt()) k.gorev = null; }
    // Kasa ataması: kuyruk uzunluğuna göre açık kasa
    const istenenKasa = clamp(Math.ceil(m.kuyruk.length / 3), m.kuyruk.length ? 1 : 0, m.kasaSayisi);
    const kasiyerAdaylari = vardiyada.slice().sort((a, b) => (a.rol === 'KS' ? -1 : 0) - (b.rol === 'KS' ? -1 : 0) || ROLLER[a.rol].satis_payi - ROLLER[b.rol].satis_payi || a.satis - b.satis);
    const kasiyerler = [];
    for (const k of kasiyerAdaylari) { if (kasiyerler.length >= Math.max(istenenKasa, m.kuyruk.length || m.musteriler.length ? 1 : 0)) break; if (k.rol === 'MM' && vardiyada.length > 2) continue; kasiyerler.push(k); k.gorev = 'kasa'; }
    const salon = vardiyada.filter((k) => !kasiyerler.includes(k));
    m.anlikPersonel = { vardiyada: vardiyada.map((k) => k.id), kasada: kasiyerler.map((k) => k.id) };

    const mudur = this.kisi(m.mudur);
    const disiplin = mudur ? (this.mudurEtki(mudur).disiplin * 0.7 + 0.15) * (vardiyada.includes(mudur) ? 1 : 0.85) : 0.3;

    // Müşteri durum makinesi
    const musait = salon.filter((k) => !(k.mesgulKadar >= this.mt()) && rng.chance(ROLLER[k.rol].satis_payi));
    const kalan = [];
    for (const c of m.musteriler) {
      c.sure++;
      switch (c.durum) {
        case 'bakiyor':
          c.kalan--;
          if (c.kalan <= 0) {
            if (c.yardimIster && !c.yardimAldi) { c.durum = 'yardim'; c.sabirYardim = 2; m.gun.yardimIstek++; }
            else this.karar(m, c, disiplin);
          }
          break;
        case 'yardim': {
          const sd = musait.length ? musait.splice(0, 1)[0] : null;
          if (sd) {
            c.yardimAldi = true; c.yardimGucu = satisGucu(sd); c.yardimci = sd.id; m.gun.yardimAlan++;
            sd.mesgulKadar = this.mt() + 1 + (rng.chance(0.4) ? 1 : 0); sd.gorev = 'yardim:' + c.id; sd.ayYardim++;
            c.hedef = { x: c.hedef.x, y: c.hedef.y };
            c.durum = 'bakiyor'; c.kalan = 1;
          } else if (--c.sabirYardim <= 0) { c.yardimKacti = true; m.gun.yardimKacan++; this.karar(m, c, disiplin); }
          break;
        }
        case 'kabinKuyruk':
          if (m.kabinDolu.length < m.kabin) { m.kabinKuyruk = m.kabinKuyruk.filter((x) => x !== c.id); this.kabineGir(m, c); }
          else if (--c.sabirKabin <= 0) { m.kabinKuyruk = m.kabinKuyruk.filter((x) => x !== c.id); c.kabinKacti = true; m.gun.kabinKacan++; this.satinAlKarar(m, c, disiplin); }
          break;
        case 'kabin':
          if (--c.kalan <= 0) { m.kabinDolu = m.kabinDolu.filter((x) => x !== c.id); c.denedi = true; this.satinAlKarar(m, c, disiplin); }
          break;
        case 'kasa':
          break; // kasa işlemi aşağıda
        default: break;
      }
      if (c.durum !== 'cikti') kalan.push(c);
    }
    m.musteriler = kalan;
    // Proaktif karşılama: boştaki danışman yardım istemeyen, göz atan müşteriye kendiliğinden yaklaşır (kısa temas,
    // yarım etki). Kadro fazlası böylece doygun bölgede de küçük bir getiri sağlar. [V] +1 FT ≈ +%3, +1 PT ≈ +%1,7 ciro
    // (magaza-sim beklenen büyüklükler); [L] satış danışmanı yaklaşımı ve dönüşüm (Mani vd. 2015; Fisher vd. 2021)
    if (musait.length) {
      const goz = m.musteriler.filter((c) => c.durum === 'bakiyor' && !c.yardimAldi && !c.proaktif);
      for (const sd of musait.splice(0)) {
        if (!goz.length || !rng.chance(this.ayar.musteri.proaktif_yaklasim ?? 0.3)) { musait.push(sd); continue; }
        const c = goz.splice(rng.int(0, goz.length - 1), 1)[0];
        c.proaktif = true; c.yardimAldi = true; c.yardimGucu = satisGucu(sd) * 0.5; c.yardimci = sd.id;
        sd.mesgulKadar = this.mt() + 1; sd.gorev = 'yardim:' + c.id;
      }
    }

    // Kasa işlemleri: kasiyer başına tikte ~2,3 işlem × verim [T]
    let kapasite = kasiyerler.reduce((s, k) => s + 2.3 * verim(k), 0);
    while (kapasite >= 1 && m.kuyruk.length) {
      const cid = m.kuyruk.shift(); const c = m.musteriler.find((x) => x.id === cid); kapasite -= 1;
      if (c) this.odeme(m, c, saatIdx);
    }
    if (kapasite > 0 && kapasite < 1 && m.kuyruk.length && rng.chance(kapasite)) { const cid = m.kuyruk.shift(); const c = m.musteriler.find((x) => x.id === cid); if (c) this.odeme(m, c, saatIdx); }
    // Kuyrukta bekleyenler: uzunluk temelli vazgeçme [L: Lu vd. 2013 — 7 kişiye kadar etkisiz, sonra keskin]
    const L = m.kuyruk.length;
    for (const cid of m.kuyruk.slice()) {
      const c = m.musteriler.find((x) => x.id === cid); if (!c) continue;
      c.bekleme += TICK_DAKIKA;
      const pVazgec = (L > 6 ? 0.04 * (L - 6) : 0) + (c.bekleme > this.ayar.musteri.sabir_kasa_dk * c.seg.sabir ? 0.25 : 0);
      if (rng.chance(clamp(pVazgec, 0, 0.9))) {
        m.kuyruk = m.kuyruk.filter((x) => x !== cid); c.durum = 'cikti'; m.gun.kayipKuyruk++; m.gun.kayipKuyrukTutar += c.sepetTutar;
        this.iadeSepet(m, c); this.npsKaydet(m, c, -2);
      }
    }
    m.musteriler = m.musteriler.filter((c) => c.durum !== 'cikti');

    // Düzen (süreç disiplini): kalabalık bozar, boş personel ve disiplinli müdür toplar [L: Ton & Huckman 2008]
    m.duzen = clamp(m.duzen - 0.0009 * m.musteriler.length + 0.004 * musait.length * disiplin, 0.2, 1);
    // Boştaki personel işlere zaman ayırır; kalabalıkta satışta kalır (müşteri başına danışman varlığı korunur)
    const bos = salon.filter((k) => !(k.mesgulKadar >= this.mt()));
    if (bos.length) this.isGucu(m, bos, TICK_DAKIKA * (m.musteriler.length > bos.length * 4 ? 0.25 : 0.6));
    for (const k of salon) if (!(k.mesgulKadar >= this.mt()) && !['raf', 'vitrin', 'koleksiyon', 'sayim', 'indirim'].includes(k.gorev)) k.gorev = k.gorev && k.gorev.startsWith('yardim') ? null : (rng.chance(0.3) ? 'duzen' : 'bekle');
    // Isı haritası
    const t = tarihBilgi(this.d.tarih);
    m.isi[t.hg][saatIdx] += m.musteriler.length; m.isiSay[t.hg][saatIdx]++;
  }

  musteriGir(m, hedefli, saatIdx) {
    const rng = this.rng;
    const seg = rng.weighted(SEGMENTLER, (s) => s.pay * (s.id === 'indirim' && this.d.kampanyaAktif.length ? 1.3 : 1) * (s.id === 'sadik' ? 0.5 + this.d.marka.uyeler / 6000 : 1));
    const t = tarihBilgi(this.d.tarih);
    const pay = this.kategoriPaylari(t.sezon, this.d.hava);
    // Görünür stok olmayan kategori ilgi çekmez az (vitrin/raf boşsa)
    const kat = rng.weighted(KATEGORILER, (k) => pay[k.id] * (m.stok[k.id].adet > 0 ? 1 : 0.35));
    const raf = m.yerlesim.raflar.filter((r) => r.kat === kat.id);
    const hedef = raf.length ? rng.pick(raf) : rng.pick(m.yerlesim.raflar);
    const c = {
      id: 'C' + this.d.gun + '-' + this.d.tick + '-' + rng.int(0, 99999), seg, kat: kat.id, hedefli,
      durum: 'bakiyor', kalan: rng.int(1, 4), sure: 0, bekleme: 0,
      yardimIster: rng.chance(this.ayar.musteri.yardim_istegi * seg.yardim / 0.42 * (hedefli ? 1.1 : 0.9)),
      yardimAldi: false, yardimGucu: 0, denedi: false, sepet: [], sepetTutar: 0,
      x: m.yerlesim.kapi.x, y: m.yerlesim.kapi.y, hedef: { x: hedef.x, y: hedef.y + 1 },
      gorunum: { ten: rng.int(0, 4), sac: rng.int(0, 6), giysi: rng.int(0, 9), kadin: rng.chance(0.68) },
      uye: this.ayar.sadakat.aktif && rng.chance(Math.min(0.6, this.d.marka.uyeler / 25000) * (seg.id === 'sadik' ? 3 : 1)),
    };
    m.gun.giren++; if (hedefli) m.gun.hedefli++;
    m.gun.saatGiren[saatIdx]++;
    m.gun.segment[seg.id] = (m.gun.segment[seg.id] || 0) + 1;
    m.musteriler.push(c);
  }

  karar(m, c, disiplin) {
    const k = KATEGORILER.find((x) => x.id === c.kat);
    if (k.deneme > 0 && this.rng.chance(k.deneme * (c.yardimAldi ? 1.15 : 1))) {
      if (m.kabinDolu.length < m.kabin) this.kabineGir(m, c);
      else { c.durum = 'kabinKuyruk'; c.sabirKabin = 2; m.kabinKuyruk.push(c.id); const kb = m.yerlesim.kabinler[0]; c.hedef = { x: kb.x - 1, y: kb.y + 1 }; }
      return;
    }
    this.satinAlKarar(m, c, disiplin);
  }

  kabineGir(m, c) {
    const kb = m.yerlesim.kabinler[m.kabinDolu.length % m.yerlesim.kabinler.length];
    m.kabinDolu.push(c.id); c.durum = 'kabin'; c.kalan = this.rng.int(1, 3); c.hedef = { x: kb.x, y: kb.y }; m.gun.kabin++;
  }

  // Satın alma olasılığı: taban dönüşüm × yardım × deneme × fiyat × düzen × kalite × stok yaşı × kalabalık
  satinAlKarar(m, c, disiplin) {
    const rng = this.rng; const ms = this.ayar.musteri;
    const k = KATEGORILER.find((x) => x.id === c.kat);
    const fiyat = this.fiyat(k.id, m); const ind = this.indirimOrani(k.id, m);
    const efektif = fiyat * (1 - ind);
    const ref = k.fiyat * this.d.marka.referansFiyat;
    const esneklik = ms.fiyat_esnekligi * c.seg.fiyatDuy * (1.3 - this.ayar.marka.kalite * 0.6);
    const fiyatF = clamp(Math.pow(efektif / ref, esneklik), 0.15, 1.7);
    const yardimF = c.yardimAldi ? 1 + ms.yardim_etkisi * (c.yardimGucu / 0.95) : c.yardimKacti ? 0.78 : 1;
    const denemeF = c.denedi ? 1.5 : c.kabinKacti ? 0.7 : 1;
    const duzenF = 0.9 + 0.14 * m.duzen; // [V] kalibrasyon: −1 FT danışman ≈ −%4 ciro (magaza-sim beklenen büyüklükler); [L] Ton & Huckman 2008
    const kaliteF = 0.8 + 0.4 * this.ayar.marka.kalite;
    const yasF = clamp(1.08 - m.stok[k.id].yas / 300, 0.7, 1.08) * (0.9 + 0.2 * this.d.marka.yenilik);
    const kalabalik = 1 / (1 + Math.max(0, m.musteriler.length - m.m2 / 9) * 0.012);
    const hedefliF = c.hedefli ? 1.25 : 0.92;
    const p = clamp(ms.donusum_tabani * yardimF * denemeF * fiyatF * duzenF * kaliteF * yasF * kalabalik * hedefliF * (0.85 + 0.3 * disiplin), 0.005, 0.92);
    if (!rng.chance(p)) {
      // kayıp nedeni sınıflandırması (analiz için)
      if (fiyatF < 0.75 && rng.chance(0.6)) m.gun.kayipFiyat++; else m.gun.kayipKararsiz++;
      this.cik(m, c, c.yardimKacti ? -1 : 0);
      return;
    }
    // Stok: fiziksel stok yoksa → %31 başka mağaza, %26 ikame, %9 vazgeç, %34 ertele [L: Gruen vd. 2002]
    let kat = k.id;
    // Rafta yok ama arka depoda var: müşteri sorar ve danışman getirirse satış kurtulur; yoksa "hayalet stoksuzluk"
    if (m.stok[kat].adet <= 0 && (m.stok[kat].depo || 0) > 0) {
      if (rng.chance(0.4 * (c.yardimAldi ? 1.5 : 1))) { const n = Math.min(m.stok[kat].depo, 3); m.stok[kat].depo -= n; m.stok[kat].adet += n; m.gun.depodanGetir++; }
      else m.gun.kayipRafBos++;
    }
    // Kırık beden / model: kategori rafta dolu olsa da müşterinin istediği model-beden olmayabilir. Stok azaldıkça ve mal eskidikçe
    // (sezon sonu seçilmiş raf) olasılık artar. [L: Gruen vd. 2002 ortalama stoksuzluk %8,3; giyimde beden kırılması; Ton & Raman 2010 hayalet stok]
    if (m.stok[kat].adet > 0) {
      const st = m.stok[kat];
      const pKirik = clamp(0.03 + 0.3 * Math.exp(-st.adet / 120) + 0.1 * clamp((st.yas - 30) / 90, 0, 1), 0, 0.6);
      if (rng.chance(pKirik)) {
        if ((st.depo || 0) > 0 && rng.chance(c.yardimAldi ? 0.55 : 0.2)) { const n = Math.min(st.depo, 2); st.depo -= n; st.adet += n; m.gun.depodanGetir++; }
        else {
          if ((st.depo || 0) > 0) m.gun.kayipRafBos++;
          // İkame: aynı kategoride başka model; danışman alternatif önerirse daha olası
          if (!rng.chance(c.yardimAldi ? 0.4 : 0.26)) { this.stokKaybi(m, c, efektif); return; }
        }
      }
    }
    if (m.stok[kat].adet <= 0) {
      const r = rng.next();
      if (r < 0.26) {
        const alt = KATEGORILER.filter((x) => x.id !== kat && m.stok[x.id].adet > 0);
        if (alt.length) kat = rng.pick(alt).id; else { this.stokKaybi(m, c, fiyat); return; }
      } else { this.stokKaybi(m, c, efektif); return; }
    }
    // Sepet büyüklüğü: UPT tabanı × segment × yardım (çapraz satış) [V: UPT ≈ 1,4–2]
    const upt = ms.upt_taban * c.seg.upt * (c.yardimAldi ? 1 + 0.25 * c.yardimGucu : 1) * (ind > 0 ? 1.15 : 1);
    let adet = 1 + rng.poisson(Math.max(0, upt - 1));
    const sepet = [];
    for (let i = 0; i < adet; i++) {
      const kk = i === 0 ? kat : (rng.chance(0.5) ? kat : rng.weighted(KATEGORILER, (x) => (m.stok[x.id].adet > 0 ? (x.id === 'aksesuar' ? 2 : 1) : 0)).id);
      if (m.stok[kk].adet <= 0) continue;
      m.stok[kk].adet--; m.stok[kk].kayit--;
      const f = this.fiyat(kk, m); const io = this.indirimOrani(kk, m);
      sepet.push({ kat: kk, fiyat: f * (1 - io), liste: f, maliyet: KATEGORILER.find((x) => x.id === kk).fiyat * (1 - KATEGORILER.find((x) => x.id === kk).marj) * (0.85 + 0.3 * this.ayar.marka.kalite) });
    }
    if (!sepet.length) { this.stokKaybi(m, c, efektif); return; }
    c.sepet = sepet; c.sepetTutar = sepet.reduce((s, x) => s + x.fiyat, 0);
    c.durum = 'kasa'; c.bekleme = 0; m.kuyruk.push(c.id);
    const ks = m.yerlesim.kasalar[0]; c.hedef = { x: ks.x + 1 + Math.min(6, m.kuyruk.length - 1), y: ks.y + 1 };
  }

  stokKaybi(m, c, tutar) { m.gun.kayipStok++; m.gun.kayipStokTutar += tutar; this.cik(m, c, -1); }
  iadeSepet(m, c) { for (const s of c.sepet) { m.stok[s.kat].adet++; m.stok[s.kat].kayit++; } c.sepet = []; }

  odeme(m, c, saatIdx) {
    const ciro = c.sepet.reduce((s, x) => s + x.fiyat, 0);
    const indirim = c.sepet.reduce((s, x) => s + (x.liste - x.fiyat), 0);
    let uyeInd = 0;
    if (c.uye) { uyeInd = ciro * this.ayar.sadakat.indirim; m.gun.uyeAlis++; }
    else if (this.ayar.sadakat.aktif && this.rng.chance(this.ayar.sadakat.uye_yakalama)) { this.d.marka.uyeler++; m.gun.uyeKazanim++; }
    const net = ciro - uyeInd;
    m.gun.alici++; m.gun.islem++; m.gun.adet += c.sepet.length; m.gun.ciro += net; m.gun.indirimTutar += indirim + uyeInd;
    m.gun.smm += c.sepet.reduce((s, x) => s + x.maliyet, 0);
    m.gun.saatCiro[saatIdx] += net;
    m.gun.beklemeToplam += c.bekleme;
    for (const s of c.sepet) { m.gun.katCiro[s.kat] = (m.gun.katCiro[s.kat] || 0) + s.fiyat; m.gun.katAdet[s.kat] = (m.gun.katAdet[s.kat] || 0) + 1; }
    if (c.yardimci) { const sd = this.kisi(c.yardimci); if (sd) { sd.aySatis += net; sd.toplamSatis += net; } }
    this.npsKaydet(m, c, c.bekleme > 8 ? -1 : c.yardimAldi ? 2 : 1);
    this.cik(m, c, null);
  }

  cik(m, c, nps) {
    if (nps !== null && nps !== undefined) this.npsKaydet(m, c, nps);
    c.durum = 'cikti';
    const idx = m.kuyruk.indexOf(c.id); if (idx >= 0) m.kuyruk.splice(idx, 1);
  }

  npsKaydet(m, c, skor) {
    if (c.npsVerdi) return; c.npsVerdi = true;
    if (!this.rng.chance(0.25)) return; // ankete katılan pay
    if (skor >= 2) m.gun.npsP++; else if (skor <= -1) m.gun.npsD++; else m.gun.npsN++;
  }

  // ---------- gün sonu ----------
  gunBitir() {
    const d = this.d; d.acik = false;
    const t = tarihBilgi(d.tarih);
    // Kalan müşteriler çıkar (kapanış)
    for (const m of this.aktifMagazalar()) {
      this.magazaRng(m, () => { for (const c of m.musteriler) if (c.durum === 'kasa') { this.odeme(m, c, 11); } else if (c.sepet?.length) this.iadeSepet(m, c); });
      m.musteriler = []; m.kuyruk = []; m.kabinDolu = []; m.kabinKuyruk = [];
    }
    this.online(t);
    for (const m of this.aktifMagazalar()) this.magazaRng(m, () => this.magazaGunSonu(m, t));
    this.depoVeTedarik(t);
    this.personelGunSonu(t);
    this.markaGunSonu(t);
    this.finansGunSonu(t);
    // Zincir günlük seri
    const z = bosSayac();
    for (const m of d.magazalar) if (m.durum === 'acik' || (m.durum === 'kapali' && m.kapanisGun === d.gun)) sayacTopla(z, m.gun);
    sayacTopla(d.aySayac, z);
    const fin = this.d.finansGun;
    d.seri.gunluk.push({ gun: d.gun, tarih: d.tarih, hava: d.hava.tur, sicaklik: d.hava.sicaklik, ciro: z.ciro, online: this.d.onlineGun?.ciro || 0, giren: z.giren, islem: z.islem, adet: z.adet,
      kasa: d.marka.kasa, kar: fin.kar, uyeler: d.marka.uyeler, personel: Object.keys(d.kisiler).length, magaza: this.aktifMagazalar().length,
      bilinirlik: this.ortalamaBilinirlik(), itibar: d.marka.itibar });
    if (d.seri.gunluk.length > 1500) d.seri.gunluk.shift();
    d.gun++; d.tarih = tarihEkle(d.tarih, 1);
    const yeniT = tarihBilgi(d.tarih);
    if (yeniT.ayAnahtar !== t.ayAnahtar) this.ayBitir(t);
    this.gunBasla();
  }

  // Kurulu zincir: bilinirliği mevcut mağazalar ve pazarlamayla denge düzeyine getir (başlangıç geçişini yok et).
  bilinirlikDengele() {
    for (const k in this.ayar.pazarlama) this.d.marka.adstock[k] = this.ayar.pazarlama[k] / 30 / 0.04;
    const t = tarihBilgi(this.d.tarih);
    for (let i = 0; i < 2500; i++) this.bilinirlikAdim(t);
  }

  bilinirlikAdim(t) {
    const d = this.d;
    const pzErisim = 0.0006 * Math.log1p(((d.marka.adstock.sosyal || 0) + (d.marka.adstock.acik_hava || 0) * 1.3 + (d.marka.adstock.influencer || 0) * 1.1) / 2000);
    for (const il of d.sehir.ilceler) {
      let buyume = pzErisim;
      // Mağaza varlığı doygun etki yapar: aynı ilçeye ikinci mağaza az ek bilinirlik getirir.
      let varlik = 0;
      for (const m of this.aktifMagazalar()) {
        const y = this.yer(m.yer); const dist = mesafe(il, y);
        varlik += Math.exp(-dist / 1.8) * (0.6 + m.itibar) * (0.7 + 0.6 * m.vm);
        if (m.ilce === il.id) buyume += (d.marka.adstock.yerel_etkinlik || 0) / 400000;
      }
      buyume += 0.0021 * (1 - Math.exp(-varlik * 3));
      const a = d.marka.bilinirlik[il.id];
      d.marka.bilinirlik[il.id] = clamp(a + buyume * (1 - a) - 0.0028 * a, 0.01, 0.97);
    }
  }

  ortalamaBilinirlik() {
    let s = 0, n = 0; for (const il of this.d.sehir.ilceler) { s += this.d.marka.bilinirlik[il.id] * il.nufus; n += il.nufus; } return s / n;
  }

  magazaGunSonu(m, t) {
    const g = m.gun;
    // Satış tahminini güncelle (üstel düzleştirme)
    for (const k of KATEGORILER) {
      const sat = g.katAdet[k.id] || 0;
      m.tahmin[k.id] = m.tahmin[k.id] * 0.93 + sat * 0.07;
      m.stok[k.id].yas = m.stok[k.id].adet > 0 ? m.stok[k.id].yas + 1 - Math.min(1, sat / Math.max(1, m.stok[k.id].adet)) * m.stok[k.id].yas * 0.5 : 0;
    }
    // Fire / kayıp (hırsızlık, hasar): disiplin ve düzene bağlı; kayıt güncellenmez → hayalet stok [L: DeHoratius & Raman 2008]
    const mudur = this.kisi(m.mudur);
    const disiplin = this.mudurEtki(mudur).disiplin;
    for (const k of KATEGORILER) {
      const s = m.stok[k.id];
      const oran = 0.0009 * (1.5 - disiplin) * (1.3 - m.duzen * 0.5);
      const kayip = this.rng.poisson(s.adet * oran);
      const gercek = Math.min(s.adet, kayip);
      s.adet -= gercek; g.firePara += gercek * k.fiyat * (1 - k.marj);
      // Ters yönde kayıt hatası: yanlış okutma, iade kayıtları
      if (this.rng.chance(0.04)) s.kayit += this.rng.int(-2, 2);
      s.kayit = Math.max(s.kayit, 0);
    }
    const op = this.op();
    // Döngüsel sayım: iş olarak kuyruğa girer; personel saati harcar, bitince kayıt düzelir (isBitir)
    if (this.d.gun - m.sayimSonGun >= this.ayar.satin_alma.sayim_araligi_gun && !m.isler.some((x) => x.tur === 'sayim')) this.isEkle(m, 'sayim', m.m2 * op.sayim_dk_m2, 0, 'Döngüsel sayım');
    // Mağazaya sevkiyat arka depoya iner; rafa dizilmesi personel işidir (isGucu)
    for (const sp of m.siparisler) if (sp.varis <= this.d.gun) { const st = m.stok[sp.kat]; const once = st.adet + (st.depo || 0); st.depo = (st.depo || 0) + sp.adet; st.kayit += sp.adet; st.yas *= once + sp.adet ? once / (once + sp.adet) : 0; }
    m.siparisler = m.siparisler.filter((sp) => sp.varis > this.d.gun);
    if (this.ayar.satin_alma.politika === 'otomatik') {
      for (const k of KATEGORILER) {
        const yolda = m.siparisler.filter((sp) => sp.kat === k.id).reduce((s, x) => s + x.adet, 0);
        const hedef = m.tahmin[k.id] * this.ayar.satin_alma.kapsama_gun_hedef * (0.5 + this.kategoriPaylari(t.sezon)[k.id] * KATEGORILER.length * 0.5);
        if (m.stok[k.id].kayit + yolda < hedef * 0.7) {
          const adet = Math.min(Math.round(hedef - m.stok[k.id].kayit - yolda), this.d.depo[k.id]);
          if (adet > 0) {
            const loj = adet * this.ayar.marka.depo_maliyet_adet;
            this.d.depo[k.id] -= adet;
            this.d.marka.kasa -= loj;
            m.siparisler.push({ kat: k.id, adet, varis: this.d.gun + this.ayar.satin_alma.sevk_suresi_gun });
            this.finansYaz(m.id, 'lojistik', loj);
          }
        }
      }
    }
    // İtibar: NPS hafızası
    const n = g.npsP + g.npsD + g.npsN;
    if (n) { m.npsHafiza.push([g.npsP, g.npsD, n]); if (m.npsHafiza.length > 60) m.npsHafiza.shift(); }
    const top = m.npsHafiza.reduce((a, x) => [a[0] + x[0], a[1] + x[1], a[2] + x[2]], [0, 0, 0]);
    const nps = top[2] ? (top[0] - top[1]) / top[2] : 0.2;
    m.nps = nps;
    m.itibar += ((0.5 + nps * 0.6) - m.itibar) * 0.02;
    m.yeniMerak *= 0.985;
    // Görsel düzen = dekor (fiziksel, yatırımla) + vitrin tazeliği (emekle). Vitrin her gün eskir ve müşteri elledikçe dağılır;
    // değişim döngüsü gelince iş kuyruğa girer, malzeme alınır, personel boş zamanında kurar. Otomatik yenileme yok.
    m.dekor = clamp((m.dekor ?? m.vm) - op.dekor_yipranma_yil / 365, 0.1, 1);
    m.vitrin = clamp((m.vitrin ?? 0.8) - 0.009 - 0.000012 * g.giren, 0.05, 1);
    m.isler ??= [];
    if (this.d.gun - (m.vitrinSonGun ?? 0) >= op.vitrin_degisim_gun && !m.isler.some((x) => x.tur === 'vitrin' || x.tur === 'koleksiyon')) this.isEkle(m, 'vitrin', 240 + m.m2 * 1.2, op.vitrin_malzeme + m.m2 * 0.4, 'Vitrin değişimi');
    // Uzun bekleyen vitrin işi kapanıştan sonra fazla mesaiyle bitirilir (müdür/yardımcı + bir danışman)
    if (op.mesaiyle_tamamla_gun > 0) for (const is of m.isler.filter((x) => (x.tur === 'vitrin' || x.tur === 'koleksiyon') && this.d.gun - x.acilis >= op.mesaiyle_tamamla_gun)) {
      const ekip = this.personel(m).filter((k) => k.vardiya).sort((a, b2) => (b2.gorsel ?? 0.5) - (a.gorsel ?? 0.5)).slice(0, 2);
      if (!ekip.length) continue;
      const saat = is.kalanDk / 60;
      const saatlik = ekip.reduce((s2, k) => s2 + k.ucret, 0) / ekip.length / 195;
      const maliyet = netiMaliyete(saat * saatlik * this.ayar.insan_kaynaklari.fazla_mesai_carpani, this.ayar);
      this.d.marka.kasa -= maliyet; this.finansYaz(m.id, 'fazla_mesai', maliyet);
      is.kaliteDk += is.kalanDk * ekip.reduce((s2, k) => s2 + (k.gorsel ?? 0.5), 0) / ekip.length; is.kalanDk = 0;
      for (const k of ekip) { k.yorgunluk = clamp(k.yorgunluk + 0.08, 0, 1); k.fazlaMesaiSaat += saat / ekip.length; }
      this.isBitir(m, is, true);
    }
    m.vm = clamp(0.45 * m.dekor + 0.55 * m.vitrin, 0.05, 1);
    m.duzen = clamp(m.duzen + 0.15 * disiplin, 0.2, 1); // gece toplama
    // Kayıt
    g.fazlaMesaiSaat = m.gunFazlaMesai || 0;
    sayacTopla(m.ay, g);
    const kayit = { gun: this.d.gun, tarih: this.d.tarih, ...this.ozetSayac(g), hava: this.d.hava.tur, personel: m.personel.length };
    m.gunluk.push(kayit); if (m.gunluk.length > 800) m.gunluk.shift();
  }

  ozetSayac(g) {
    return {
      gecen: Math.round(g.gecen), giren: g.giren, islem: g.islem, adet: g.adet, ciro: Math.round(g.ciro), smm: Math.round(g.smm),
      donusum: g.giren ? g.islem / g.giren : 0, atv: g.islem ? g.ciro / g.islem : 0, upt: g.islem ? g.adet / g.islem : 0,
      girisOrani: g.gecen ? (g.giren - g.hedefli) / g.gecen : 0,
      yardimOrani: g.yardimIstek ? g.yardimAlan / g.yardimIstek : 1,
      kayipStok: g.kayipStok, kayipKuyruk: g.kayipKuyruk, kayipFiyat: g.kayipFiyat, kayipStokTutar: Math.round(g.kayipStokTutar), kayipKuyrukTutar: Math.round(g.kayipKuyrukTutar),
      ortBekleme: g.islem ? g.beklemeToplam / g.islem : 0,
      nps: (g.npsP + g.npsD + g.npsN) ? Math.round(100 * (g.npsP - g.npsD) / (g.npsP + g.npsD + g.npsN)) : null,
      personelSaat: +g.personelSaat.toFixed(1), splh: g.personelSaat ? g.ciro / g.personelSaat : 0,
      indirim: Math.round(g.indirimTutar), uyeKazanim: g.uyeKazanim, fire: Math.round(g.firePara),
      rafaDizilen: g.rafaDizilen || 0, depodanGetir: g.depodanGetir || 0, kayipRafBos: g.kayipRafBos || 0, isSaat: +((g.isDk || 0) / 60).toFixed(1),
    };
  }

  online(t) {
    const o = this.ayar.online; const d = this.d;
    const g = { siparis: 0, adet: 0, ciro: 0, smm: 0, iade: 0, maliyet: 0 };
    if (o.aktif) {
      let talep = 0;
      for (const il of d.sehir.ilceler) talep += il.nufus * 0.00009 * d.marka.bilinirlik[il.id] * il.gelir;
      talep *= (1 + 0.12 * Math.log1p((d.marka.adstock.online_reklam || 0) / 1000) + 0.06 * Math.log1p((d.marka.adstock.sosyal || 0) / 1500)) * this.eko() * MEVSIM_TABAN[String(t.ay)] * (d.kampanyaAktif.length ? 1.5 : 1) * Math.pow(this.ayar.marka.fiyat_konumu, -1.5);
      const sip = this.rng.poisson(talep);
      const pay = this.kategoriPaylari(t.sezon, d.hava);
      for (let i = 0; i < sip; i++) {
        const k = this.rng.weighted(KATEGORILER, (x) => pay[x.id] * (d.depo[x.id] > 0 ? 1 : 0));
        if (d.depo[k.id] <= 0) continue;
        const n = 1 + this.rng.poisson(0.5);
        for (let j = 0; j < n && d.depo[k.id] > 0; j++) {
          let katInd = 0;
          for (const kp of d.kampanyaAktif) {
            if (!kp.kategoriler?.length || kp.kategoriler.includes(k.id)) katInd = Math.max(katInd, kp.oran || 0);
          }
          const birimMaliyet = k.fiyat * (1 - k.marj) * (0.85 + 0.3 * this.ayar.marka.kalite);
          d.depo[k.id]--; const f = k.fiyat * this.ayar.marka.fiyat_konumu * (this.ayar.fiyat?.[k.id] ?? 1) * (1 - katInd);
          g.adet++; g.ciro += f; g.smm += birimMaliyet;
          if (this.rng.chance(o.iade_orani)) {
            g.iade += f; d.depo[k.id]++; g.smm -= birimMaliyet;
            if (this.rng.chance(o.magazaya_iade_payi)) {
              const am = this.aktifMagazalar();
              if (am.length) { const m = this.rng.pick(am); m.ertesiGunIadeTrafik = (m.ertesiGunIadeTrafik || 0) + 0.6; m.gun.iadeZiyaret++; }
            }
          }
        }
        g.siparis++; g.maliyet += o.kargo_maliyet;
      }
    }
    g.ciro -= g.iade;
    d.onlineGun = g;
    if (!d.onlineAy) d.onlineAy = { siparis: 0, adet: 0, ciro: 0, smm: 0, iade: 0, maliyet: 0 };
    for (const k in g) d.onlineAy[k] += g[k];
  }

  depoVeTedarik(t) {
    const d = this.d; const sa = this.ayar.satin_alma;
    for (const sp of d.depoSiparis) if (sp.varis <= d.gun) {
      d.depo[sp.kat] += sp.adet;
      if (sp.koleksiyon && d.marka.yenilik < 0.999) {
        d.marka.yenilik = 1;
        // Koleksiyon geçişi: her mağazada vitrin + raf düzeni baştan kurulur (büyük iş)
        for (const m of this.aktifMagazalar()) { m.isler = (m.isler || []).filter((x) => x.tur !== 'vitrin'); this.isEkle(m, 'koleksiyon', 360 + m.m2 * 3, this.op().koleksiyon_malzeme, 'Koleksiyon geçişi'); }
      }
      if (sp.tutar) { d.marka.kasa -= sp.tutar; this.finansYaz(null, 'satin_alma', sp.tutar); } // vadeli: teslimde ödenir
    }
    d.depoSiparis = d.depoSiparis.filter((sp) => sp.varis > d.gun);
    d.marka.yenilik = clamp(d.marka.yenilik * 0.996, 0.2, 1);
    const koleksiyon = sa.koleksiyon_gunleri.includes(t.md);
    if (sa.politika !== 'otomatik' && !koleksiyon) return;
    const onlineGunluk = (d.onlineAy?.adet || 0) / Math.max(1, t.gun);
    for (const k of KATEGORILER) {
      const tahmin = this.zincirGunlukTahmin(k.id) + onlineGunluk / KATEGORILER.length;
      const yolda = d.depoSiparis.filter((s) => s.kat === k.id).reduce((s, x) => s + x.adet, 0);
      // Hedef = tedarik süresi boyunca tüketim + güvenlik kapsaması (mağaza raflarının yeniden doldurulması dahil)
      const hedef = tahmin * (sa.depo_kapsama_gun + sa.tedarik_suresi_gun);
      if (koleksiyon || (sa.politika === 'otomatik' && d.depo[k.id] + yolda < hedef * 0.75)) {
        const adet = Math.round(koleksiyon ? Math.max(hedef * 0.5, hedef - d.depo[k.id] - yolda) : hedef - d.depo[k.id] - yolda);
        if (adet <= 0) continue;
        const birim = k.fiyat * (1 - k.marj) * (0.85 + 0.3 * this.ayar.marka.kalite);
        d.depoSiparis.push({ kat: k.id, adet, varis: d.gun + sa.tedarik_suresi_gun, koleksiyon, tutar: adet * birim });
      }
    }
    if (koleksiyon) this.kronikEkle('koleksiyon', `👗 Yeni koleksiyon siparişi verildi; ${sa.tedarik_suresi_gun} gün sonra depoda.`);
  }

  personelGunSonu(t) {
    const d = this.d; const ik = this.ayar.insan_kaynaklari;
    for (const m of this.aktifMagazalar()) this.magazaRng(m, () => {
      const ekip = this.personel(m);
      const mudur = this.kisi(m.mudur);
      const lider = this.mudurEtki(mudur).liderlik;
      const isYuku = m.gun.personelSaat ? (m.gun.giren / m.gun.personelSaat) / 9 : 1.5; // saatte 9 müşteri/kişi rahat [T]
      m.isYuku = isYuku;
      const hgo = m.ayHedef ? m.ay.ciro / (m.ayHedef * t.gun / 30) : 1;
      for (const k of ekip) {
        k.kidemGun++; k.rolGun++; k.magazaGun = (k.magazaGun || 0) + 1;
        // Yaşlanma ve emeklilik (doğum günü yılda bir)
        if (d.gun % 365 === (k.dogum ?? (parseInt(k.id.slice(1)) * 37) % 365)) {
          k.yas++;
          if (k.yas >= 60 && this.rng.chance(clamp((k.yas - 59) * 0.25, 0, 1))) { this.kisiAyril(k, 'emeklilik', 'emeklilik'); continue; }
          // Yaş dışındaki şartları (prim günü, sigortalılık süresi) tamamlayıp emeklilik için ayrılma [V: çıkışların ~%1,3'ü, medyan kıdem 25–32 ay]
          if (k.yas >= 36 && k.yas < 60 && this.rng.chance(0.05)) { this.kisiAyril(k, 'emeklilik şartları tamamlandı', 'emeklilik'); continue; }
        }
        // Yıllık kıdem zammı: genel oran + performans payı, rol bandının tavanıyla sınırlı [T]
        if (k.kidemGun % 365 === 0 && (ik.yillik_zam ?? 0.015) >= 0) {
          const tavan = ROLLER[k.rol].ucret * ik.piyasa_ucret_carpani * (k.calisma === 'PT' ? 0.55 : 1) * (ik.ucret_bandi_tavan ?? 1.35);
          const oran = Math.max(0, (ik.yillik_zam ?? 0.015) + (k.satis - 0.5) * 0.03);
          if (k.ucret < tavan) k.ucret = Math.min(Math.round(tavan), Math.round(k.ucret * (1 + oran)));
        }
        if (k.egitimde) { k.egitimde--; if (!k.egitimde) { k.egitim++; k.satis = clamp(k.satis + 0.007, 0, 0.99); k.gecmis.push({ gun: d.gun, olay: 'Akademi modülünü tamamladı' }); } } // akademi kazancı [V: eğitim sonrası ciro etkisi ort. +%0,8, düşük 0,1 – yüksek 2,0]
        if (k.oryantasyon > 0) k.oryantasyon--;
        // Yıllık izin hakkı kıdem yıl dönümünde doğar (md.53); bakiye birikirse işveren izne çıkarır
        if (k.kidemGun % 365 === 0 && k.kidemGun > 0) k.izinBakiye = (k.izinBakiye || 0) + yillikIzinHakki(k, this.ayar);
        const sahada = (k.izinBitis || 0) <= d.gun && (k.raporBitis || 0) <= d.gun;
        if (sahada && this.rng.chance(bordroAyar(this.ayar).hastalik_gunluk)) { k.raporBitis = d.gun + this.rng.int(1, 4); k.gecmis.push({ gun: d.gun, olay: 'Sağlık raporu' }); }
        else if (sahada && (k.izinBakiye || 0) >= 5 && this.izinUygunMu(m, t)) {
          const p = k.izinBakiye > 2 * yillikIzinHakki(k, this.ayar) ? 0.08 : 0.012;
          if (this.rng.chance(p)) { const gun = Math.min(k.izinBakiye, this.rng.int(5, 10)); k.izinBitis = d.gun + 1 + Math.round(gun * 7 / 6); k.izinBakiye -= gun; k.gecmis.push({ gun: d.gun, olay: `${gun} gün yıllık izin` }); }
        }
        // Deneme süresi: uyum ortaya çıkar; iki taraf da bildirimsiz ve tazminatsız fesheder
        const denemeGun = ik.deneme_suresi_gun ?? 60;
        if (k.kidemGun < denemeGun && this.rng.chance(denemeFeshiGunluk(k, { denemeGun, mudurLiderlik: lider, isYuku }))) {
          const isveren = k.satis < 0.4 || k.disiplin < 0.3 ? this.rng.chance(0.6) : this.rng.chance(0.25);
          this.kisiAyril(k, isveren ? 'işveren: deneme süresinde beklentiyi karşılamadı' : this.rng.pick(['işe uyum sağlayamadı', 'iş beklentisine uymadı', 'başka iş buldu', 'çalışma saatleri uymadı']), 'deneme');
          continue;
        }
        // Yasal nedenler: kadın işçinin evlilikten itibaren 1 yıl içinde feshi, erkekte askerlik (kıdem ≥1 yıl ise tazminatlı) [V: çıkışların %7'si]
        if (k.cinsiyet === 'K' && !k.evli && k.yas >= 21 && k.yas <= 34 && this.rng.chance(0.2 / 365)) { k.evli = true; k.evlilikGun = d.gun; k.gecmis.push({ gun: d.gun, olay: 'Evlendi' }); }
        // Kıdemi 1 yılı geçen için tazminat hakkı ayrılmayı cazip kılar (teşvik mekanizması)
        // [V] evlilik çıkışlarının %81'i 1 yıl kıdemin üstünde (medyan 24 ay): kısa kıdemli evlenen çoğunlukla düz istifa eder
        if (k.evlilikGun != null && d.gun - k.evlilikGun < 365 && this.rng.chance((k.kidemGun >= 365 ? 1.0 : 0.12) / 365)) { this.kisiAyril(k, 'evlilik', 'evlilik'); continue; }
        // Belirli süreli (yaz takviyesi) sözleşme bitişi [V: bu çıkışlar Ağustos–Ekim'de toplanır, medyan kıdem 1 ay]
        if (k.sozlesmeBitis != null && d.gun >= k.sozlesmeBitis) { this.kisiAyril(k, 'belirli süreli sözleşme sona erdi', 'sozlesme'); continue; }
        // Okul dönemi: öğrenci çalışan yaz sonunda (en çok Eylül) eğitime döner [V: Eylül çıkışı Şubat'ın 2,3 katı]
        if (k.ogrenci && k.sozlesmeBitis == null && t.ay >= 6 && t.ay <= 9 && this.rng.chance(t.ay === 9 ? 0.004 : t.ay === 8 ? 0.003 : 0.0018)) { this.kisiAyril(k, 'eğitime devam (okul dönemi)', 'istifa', 'kisisel'); continue; }
        // Sağlık / zorunlu neden (md.24/I): çalışan fesheder, kıdem hakkı doğar [V: çıkışların ~%1,1'i, medyan kıdem 23 ay]
        if (this.rng.chance(0.000016 * (k.yas > 40 ? 2 : 1) * (k.kidemGun > 365 ? 1.5 : 0.6))) { this.kisiAyril(k, this.rng.pick(['sağlık nedeni', 'aile bakımı (zorunlu neden)', 'taşınma zorunluluğu']), 'zorunlu'); continue; }
        if (k.cinsiyet === 'E' && !k.askerlik && k.yas >= 20 && k.yas <= 28 && this.rng.chance(0.35 / 365)) { this.kisiAyril(k, 'askerlik', 'askerlik'); continue; }
        // Haklı nedenle fesih (devamsızlık, kasa açığı): nadir, disiplinsizlikle artar; tazminat yok [md.25/II]
        if (this.rng.chance(0.000008 * (1.6 - k.disiplin) * (1.3 - (mudur ? mudur.disiplin : 0.3) * 0.6))) { this.kisiAyril(k, this.rng.pick(['devamsızlık', 'kasa açığı', 'iş disiplinine aykırılık']), 'hakli_fesih'); continue; }
        // İşveren feshi (geçerli neden: performans/uyumsuzluk, deneme sonrası): kıdem + ihbar + izin ödenir [V: "diğer" çıkışların %61'i tazminatlı]
        if (k.kidemGun >= denemeGun && k.rol !== 'MM' && this.rng.chance(0.00005 * clamp(1.6 - k.satis - k.uyum * 0.6, 0.2, 1.5) * (0.7 + 0.6 * (mudur ? mudur.disiplin : 0.3)))) { this.kisiAyril(k, this.rng.pick(['performans düşüklüğü', 'ekip uyumsuzluğu', 'görev tanımına uymama']), 'performans'); continue; }
        const calisti = k.vardiya != null;
        k.yorgunluk = clamp(k.yorgunluk + (calisti ? 0.04 * isYuku + (k.vardiya && k.vardiya.bit - k.vardiya.bas > 9 ? 0.05 : 0) - 0.03 : -0.25), 0, 1);
        moralGuncelle(k, { mudurLiderlik: k.id === m.mudur ? 0.55 : lider, piyasa: ik.piyasa_ucret_carpani, isYuku, primBeklentisi: ik.prim_sistemi === 'yok' ? 0.3 : clamp(hgo - 0.5, 0, 1), vardiyaIstikrar: 1 - clamp((k.vardiyaDegisim || 0) / 4, 0, 1) });
        // Koçluk: müdür ekibin satış becerisini yavaşça geliştirir
        if (mudur && k.id !== mudur.id) k.satis = clamp(k.satis + 0.00012 * mudur.kocluk, 0, 0.97);
        // Ayrılma: aylık olasılık → günlük
        const pAy = ayrilmaOlasiligi(k, { piyasa: ik.piyasa_ucret_carpani, mudurLiderlik: k.id === m.mudur ? 0.6 : lider, isYuku, ekonomi: this.eko(), isPiyasasi: IS_PIYASASI[+this.d.tarih.slice(5, 7) - 1] });
        k.ayrilmaRiski = pAy;
        if (this.rng.chance(1 - Math.pow(1 - pAy, 1 / 30))) {
          const nd = istifaNedeni(this.rng, k, { piyasa: ik.piyasa_ucret_carpani, mudurLiderlik: k.id === m.mudur ? 0.6 : lider, isYuku, primBeklentisi: ik.prim_sistemi === 'yok' ? 0.3 : clamp(hgo - 0.5, 0, 1) });
          this.kisiAyril(k, nd.sebep, 'istifa', nd.grup);
        }
      }
      // Eğitim programı: ayda bir kişi akademiye (en düşük beceri)
      if (ik.egitim_programi && t.gun === 10) {
        const aday = this.personel(m).filter((k) => !k.egitimde && k.egitim < 5).sort((a, b) => a.satis - b.satis)[0];
        if (aday) this.egitimeGonder(aday.id);
      }
    });
    // Müdür rotasyonu ve zincir dışı terfi: ayda bir değerlendirilir [V: MM değişimi 0,29/mağaza-yıl; eski müdürün
    // %48'i transfer, %20'si istifa, %5'i fesih]. Rotasyon yeni müdür alışma maliyetini (mudurEtki) doğurur.
    if (t.gun === 1 && (ik.mudur_rotasyon ?? 0.12) > 0) {
      const aday = this.aktifMagazalar().filter((m) => m.mudur && (this.d.gun - (this.kisi(m.mudur).mudurBas ?? -999)) > 365);
      for (const m of aday) {
        if (!m.mudur || !this.rng.chance((ik.mudur_rotasyon ?? 0.12) / 12)) continue;
        const diger = aday.filter((x) => x !== m && x.mudur && (this.d.gun - (this.kisi(x.mudur).mudurBas ?? -999)) > 365);
        if (diger.length && this.rng.chance(0.6)) {
          const b = this.rng.pick(diger); this.mudurTakas(m.id, b.id);
          this.kronikEkle('terfi', `🔄 Müdür rotasyonu: ${m.ad} ⇄ ${b.ad}. Yeni müdürler mağazayı birkaç ayda tanıyacak.`, m.id);
        } else {
          const k = this.kisi(m.mudur);
          this.kisiAyril(k, this.rng.pick(['bölge müdürlüğüne terfi', 'başka birime transfer', 'yeni açılan şubeye atandı (zincir dışı)']), 'transfer');
        }
      }
    }
    // Yaz takviyesi: Haziran ortası belirli süreli öğrenci danışman (sezon sonu indirimi + yaz trafiği), Eylül başı biter
    // [V: işe girişler Haziran–Temmuz'da zirve; belirli süreli kadro kişi-ayların %3,4'ü]
    if ((t.md === '06-12' || t.md === '07-03') && (ik.yaz_takviye ?? 0.35) > 0) for (const m of this.aktifMagazalar()) this.magazaRng(m, () => {
      if (!this.rng.chance(Math.min(1, (ik.yaz_takviye ?? 0.35) * 0.5 * (m.m2 >= 250 ? 1.5 : 1)))) return;
      const k = kisiUret(this.rng, 'SD', { yeni: true, pt: true, magaza: m.id, ucretCarpani: ik.piyasa_ucret_carpani, idUret: () => this.idUret(), doluAdlar: this.adlar() });
      k.ogrenci = true; k.yas = Math.min(k.yas, 22); k.sozlesmeBitis = d.gun + (t.ay === 6 ? 72 : 56) + this.rng.int(0, 28);
      this.ise_al(m.id, k); k.gecmis.push({ gun: d.gun, olay: 'Yaz dönemi belirli süreli sözleşme' });
    });
    // Açık pozisyonlar doldurulur
    const kalan = [];
    for (const p of d.acikPozisyonlar) {
      const m = this.magaza(p.magaza);
      if (!m || m.durum === 'kapali') continue;
      if (d.gun >= p.dolum) {
        // Yatay transfer: zincirin başka mağazasından deneyimli müdür; seçenek az (2 aday), deneyim tam
        const adaylar = this.magazaRng(m, () => adaylarUret(this.rng, p.rol, p.transfer ? 2 : 3, { butce: ik.ise_alim_butcesi, itibar: d.marka.itibar, piyasa: ik.piyasa_ucret_carpani, pt: p.pt, idUret: () => this.idUret(), doluAdlar: this.adlar() }));
        if (p.transfer) for (const a of adaylar) { a.rolGun = Math.max(a.rolGun || 0, 540); a.gecmis?.push({ gun: d.gun, olay: 'Zincirin başka mağazasından yatay transfer' }); }
        const en = adaylar.sort((a, b) => (b.satis + b.liderlik * (p.rol !== 'SD' ? 1 : 0.2)) - (a.satis + a.liderlik * (p.rol !== 'SD' ? 1 : 0.2)))[0];
        this.ise_al(m.id, en);
      } else kalan.push(p);
    }
    d.acikPozisyonlar = kalan;
  }

  // Yıllık izin planı: indirim ve yılbaşı yoğunluğunda izin verilmez; aynı anda en fazla kadronun ~%15'i izinde
  izinUygunMu(m, t) {
    const md = t.md;
    if ((md >= '11-20' || md <= '01-20') || (md >= '07-01' && md <= '07-25')) return false;
    const izinde = this.personel(m).filter((k) => (k.izinBitis || 0) > this.d.gun).length;
    return izinde < Math.max(1, Math.floor(m.personel.length * 0.15));
  }

  markaGunSonu(t) {
    const d = this.d; const pz = this.ayar.pazarlama;
    // Adstock: günlük harcama birikir, %4/gün söner
    for (const k in pz) { d.marka.adstock[k] = (d.marka.adstock[k] || 0) * 0.96 + pz[k] / 30; }
    this.bilinirlikAdim(t);
    // Marka itibarı = mağaza itibarlarının ciro ağırlıklı ortalaması + kalite
    const am = this.aktifMagazalar();
    if (am.length) d.marka.itibar += ((am.reduce((s, m) => s + m.itibar, 0) / am.length) * 0.8 + this.ayar.marka.kalite * 0.2 - d.marka.itibar) * 0.02;
    // Referans fiyat: müşteriler gördükleri fiyata alışır (kampanya bağımlılığı) [L: referans fiyat]
    const indOrt = d.kampanyaAktif.length ? d.kampanyaAktif.reduce((s, k) => Math.max(s, k.oran), 0) : 0;
    d.marka.referansFiyat += ((this.ayar.marka.fiyat_konumu * (1 - indOrt * 0.6)) - d.marka.referansFiyat) * 0.01;
    // Sadakat üyeleri: pasifleşme
    d.marka.uyeler = Math.round(d.marka.uyeler * 0.9995);
  }

  finansYaz(mid, kalem, tutar) {
    const f = this.d.finansAy; if (!f) return;
    const hedef = mid ? (f.magaza[mid] ||= {}) : f.merkez;
    hedef[kalem] = (hedef[kalem] || 0) + tutar;
  }

  finansGunSonu(t) {
    const d = this.d; const gunAy = new Date(Date.UTC(t.yil, t.ay, 0)).getUTCDate();
    let gunKar = 0;
    for (const m of this.aktifMagazalar()) {
      const g = m.gun; const op = this.op();
      // Bordro: her kişi için net → brüt, SGK işveren payı, yan haklar (izinde/raporda olan da ücret alır)
      let brut = 0, sgk = 0, yan = 0;
      for (const k of this.personel(m)) { const c = this.kisiMaliyet(k); brut += c.brut; sgk += c.sgk; yan += c.yanHak; }
      brut /= gunAy; sgk /= gunAy; yan /= gunAy;
      const fm = netiMaliyete((m.gunFazlaMesai || 0) * (ROLLER.SD.ucret / 195) * this.ayar.insan_kaynaklari.fazla_mesai_carpani, this.ayar);
      const ucret = brut + sgk + yan;
      const kira = m.kiraAylik / gunAy; // ciro payı farkı ay sonunda (kira_ciro)
      const enerji = m.m2 * op.enerji_m2 / gunAy;
      const ortak = m.m2 * (op.ortak_alan_m2[m.tur] ?? 2) / gunAy;
      const pos = g.ciro * op.pos_orani; const ambalaj = g.islem * op.ambalaj_islem;
      // Amortisman varlık bazlı: her yatırım 60 ay boyunca eşit taksitle; ömrü dolan varlık düşer
      m.varliklar ??= [{ tutar: m.capex, bas: m.acilisGun ?? 0 }];
      const amortisman = m.varliklar.reduce((t2, v) => t2 + (d.gun - v.bas < 1826 ? v.tutar / 60 : 0), 0) / gunAy;
      if (m.varliklar.length > 4 && d.gun % 30 === 0) m.varliklar = m.varliklar.filter((v) => d.gun - v.bas < 1826);
      const operasyon = ortak + pos + ambalaj;
      this.finansYaz(m.id, 'ciro', g.ciro); this.finansYaz(m.id, 'smm', g.smm);
      this.finansYaz(m.id, 'ucret_brut', brut); this.finansYaz(m.id, 'sgk', sgk); this.finansYaz(m.id, 'yan_haklar', yan); this.finansYaz(m.id, 'fazla_mesai', fm);
      this.finansYaz(m.id, 'kira', kira); this.finansYaz(m.id, 'ortak_alan', ortak); this.finansYaz(m.id, 'enerji', enerji);
      this.finansYaz(m.id, 'pos', pos); this.finansYaz(m.id, 'ambalaj', ambalaj);
      this.finansYaz(m.id, 'amortisman', amortisman); this.finansYaz(m.id, 'fire', g.firePara);
      const nakit = g.ciro - ucret - fm - kira - enerji - operasyon;
      d.marka.kasa += nakit; // SMM satın alma anında ödendi
      gunKar += g.ciro - g.smm - ucret - fm - kira - enerji - amortisman - g.firePara - operasyon;
    }
    for (const m of d.magazalar) if (m.durum === 'kapali' && m.kapanisGun === d.gun) gunKar += this.kapananGunYaz(m);
    // Kurulumdaki mağaza kirası
    for (const m of d.magazalar.filter((x) => x.durum === 'kurulum')) { d.marka.kasa -= m.kiraAylik / gunAy * 0.5; this.finansYaz(m.id, 'kira', m.kiraAylik / gunAy * 0.5); gunKar -= m.kiraAylik / gunAy * 0.5; }
    const o = d.onlineGun;
    d.marka.kasa += o.ciro - o.maliyet; this.finansYaz(null, 'online_ciro', o.ciro); this.finansYaz(null, 'online_smm', o.smm); this.finansYaz(null, 'online_kargo', o.maliyet);
    gunKar += o.ciro - o.smm - o.maliyet;
    const pzGun = Object.values(this.ayar.pazarlama).reduce((a, b) => a + b, 0) / gunAy;
    const merkez = this.ayar.marka.merkez_gider_aylik / gunAy;
    d.marka.kasa -= pzGun + merkez; this.finansYaz(null, 'pazarlama', pzGun); this.finansYaz(null, 'merkez', merkez);
    gunKar -= pzGun + merkez;
    if (d.marka.kasa < 0) { const faiz = -d.marka.kasa * this.ayar.marka.faiz_yillik / 365; d.marka.kasa -= faiz; this.finansYaz(null, 'faiz', faiz); gunKar -= faiz; }
    if (d.marka.kasa < -this.ayar.marka.kredi_limiti && !d.krediUyari) { d.krediUyari = true; this.kronikEkle('finans', `⚠ Kredi limiti aşıldı! Kasa ${this.para(d.marka.kasa)}.`); }
    d.finansGun = { kar: gunKar };
  }

  // Bugün kapatılan mağazanın kapanışa kadarki satışı. Kira ve ücret burada yazılmaz: kira cezası ve çıkış ödemeleri kapanışta yazıldı.
  kapananGunYaz(m) {
    const g = m.gun, op = this.op();
    const pos = g.ciro * op.pos_orani, ambalaj = g.islem * op.ambalaj_islem;
    this.finansYaz(m.id, 'ciro', g.ciro); this.finansYaz(m.id, 'smm', g.smm); this.finansYaz(m.id, 'pos', pos); this.finansYaz(m.id, 'ambalaj', ambalaj);
    this.d.marka.kasa += g.ciro - pos - ambalaj;
    sayacTopla(m.ay, g);
    if (g.giren || g.gecen) m.gunluk.push({ gun: this.d.gun, tarih: this.d.tarih, ...this.ozetSayac(g), hava: this.d.hava.tur, personel: 0 });
    return g.ciro - g.smm - pos - ambalaj;
  }

  ayBasla(t) {
    const d = this.d;
    d.ayAnahtar = t.ayAnahtar;
    d.aySayac = bosSayac(); d.onlineAy = { siparis: 0, adet: 0, ciro: 0, smm: 0, iade: 0, maliyet: 0 };
    d.finansAy = { ay: t.ayAnahtar, magaza: {}, merkez: {} };
    for (const m of d.magazalar) {
      m.ay = bosSayac(); m.ayAyrilan = 0;
      // Aylık hedef: tahmin × mevsim × (1 + büyüme hedefi)
      const sonAy = m.aylik[m.aylik.length - 1];
      const tahminAy = KATEGORILER.reduce((s, k) => s + m.tahmin[k.id] * k.fiyat * this.ayar.marka.fiyat_konumu, 0) * 30 * KAL.mevsim_endeksi[String(t.ay)] / Math.max(0.6, KAL.mevsim_endeksi[String(((t.ay + 10) % 12) + 1)]);
      // Gerçek uygulama: bütçe hedefi geçen yılın aynı ayı × (1 + büyüme). Takvim kayması (bayram, hava, kampanya
      // günleri) ve yıl içi şoklar hedef tutturmayı dağıtır [V: HGO p10–p90 0,73–1,23, ayların %45'inde hedef tutuyor].
      // Geçen yıl verisi yoksa (yeni mağaza) güncel tahminden kurulur.
      const gy = `${t.yil - 1}-${String(t.ay).padStart(2, '0')}`;
      const gecenYil = m.aylik.find((r) => r.ay === gy && r.acikGun >= 400);
      m.ayHedef = Math.round((gecenYil ? gecenYil.ciro : sonAy ? (sonAy.ciro * 0.5 + tahminAy * 0.5) : tahminAy) * (1 + m.hedefBuyume));
      for (const k of this.personel(m)) { k.aySatis = 0; k.ayYardim = 0; k.ayCalisilanSaat = 0; k.fazlaMesaiSaat = 0; }
    }
  }

  // Etkin tüketici güveni = Admin'deki taban × dinamik ekonomi döngüsü
  eko() { return this.ayar.ekonomi.guven_endeksi * (this.ayar.sim.dinamik_dunya === false ? 1 : (this.d.ekonomi?.endeks ?? 1)); }

  // Yaşayan dünya (ayda bir): ekonomi döngüsü, rakip giriş/çıkışı, kira yenileme, vitrin yenileme politikası, temettü, geçmiş sıkıştırma.
  // Kendi rastgele akışını kullanır (tohum|dünya|gün) → Deney Lab'da A/B kopyaları aynı dünyayı yaşar.
  // Konumun bugünkü yaya trafiği: taban değer × canlılık (semt yükselir/düşer; statik dünyada 1)
  yerTrafik(y) { return Math.round(y.gecen * (this.ayar.sim.dinamik_dunya === false ? 1 : (y.canlilik ?? 1))); }
  // Konumun gizli talep kalitesi: açılmadan bilinmez (yaya sayımı, nüfus, kira görünür; gerçek dönüşüm/çekim görünmez).
  // Yeni mağaza ciro tahminlerinin tipik hatası ±%20–30 [L: perakende yer seçimi tahmin doğruluğu]; başlangıç mağazaları zaten biliniyor.
  // Konumun bu ayki yerel çarpanı = konum karakterinin mevsim profili × aylık yerel şok.
  // Şok: AVM etkinliği, yol çalışması, büyük kiracı kapanışı, komşu rakip kampanyası. Konum-ay başına belirlenimci (eşleştirilmiş deneyler aynı şoku görür), MA(1).
  // [V: gerçek mağaza-ay cirosunda mağaza×yıl ve dönem etkisi ile mağazaya özgü mevsim çıkarılınca kalan şok sd 0,155 (log); mağazaya özgü mevsim sd 0,19, zincir birçok iklime yayılır]
  yerelCarpan(y, ay) {
    const p = YER_MEVSIM[y.mevsim]; let c = p ? p[ay - 1] : 1;
    const s = this.ayar.sim.yerel_sok ?? 0.12;
    if (s > 0) {
      const ak = this.d.tarih.slice(0, 7), onceki = tarihEkle(ak + '-01', -1).slice(0, 7);
      const z = (a) => new Rng(hash32(`${this.ayar.tohum}|yerel|${y.id}|${a}`)).normal(0, 1);
      const e = s * (0.95 * z(ak) + 0.31 * z(onceki)); // ρ ≈ 0,3 (gerçek şok AR1 0,07–0,42 arası)
      c *= clamp(Math.exp(e - s * s / 2), 0.55, 1.7);
    }
    return c;
  }
  // Yeni mağazanın olgunlaşması: yakın müşteri mağazayı tanıyıp alışkanlık edinir, çeşit/stok yerele ayarlanır, ekip mağazayı öğrenir.
  // Açılışta 0,6'dan başlar, zaman sabiti rampa_ay × 30 / 2,8 gün (14 ay → ~150 gün). İlk 6 ay / olgun ≈ 0,8 (merak etkisiyle birlikte).
  // [L: yeni mağaza ilk yıl satışı olgunun 0,65–0,85 katı (docs/arastirma/02)]. Başlangıç mağazaları (acilisGun −400) olgun sayılır.
  olgunluk(m) {
    if (m.acilisGun == null || m.acilisGun <= -400) return 1;
    const tau = Math.max(1, Number(this.ayar.sim.rampa_ay ?? 14) || 14) * 30 / 2.8;
    return 1 - 0.4 * Math.exp(-(this.d.gun - m.acilisGun) / tau);
  }
  yerGizli(y) {
    const s = this.ayar.sim.konum_belirsizligi ?? 0.22;
    if (!s || BASLANGIC_MAGAZALARI.some((b) => b.yer === y.id)) return 1;
    return clamp(Math.exp(new Rng(hash32(`${this.ayar.tohum}|gizli|${y.id}`)).normal(0, s) - s * s / 2), 0.45, 1.9);
  }
  dunyaAy(t, zincir) {
    const d = this.d; const A = this.ayar;
    const r = new Rng(hash32(`${A.tohum}|dunya|${d.gun}`));
    if (A.sim.dinamik_dunya !== false) {
      // Ekonomi: ortalamaya dönen süreç + ara sıra durgunluk (ort. ~9 yılda bir, 8–20 ay) [L: iş çevrimi]
      const e = (d.ekonomi ||= { endeks: 1, resesyon: 0, sonResesyon: null });
      if (e.resesyon > 0) e.resesyon--;
      else if (r.chance(1 / 110)) { e.resesyon = r.int(8, 20); e.sonResesyon = t.ayAnahtar; this.kronikEkle('ekonomi', `📉 Ekonomide durgunluk başladı; tüketici güveni düşüyor (tahmini ${e.resesyon} ay).`); }
      const hedef = e.resesyon > 0 ? 0.84 : 1.015; // uzun dönem ortalaması ≈ 1,0
      e.endeks = clamp(e.endeks + 0.18 * (hedef - e.endeks) + r.normal(0, 0.012), 0.7, 1.2);
      // Rakipler: her biri yılda ~%4 kapanır; giriş olasılığı boş pazar payıyla artar → denge ≈ 5 rakip (doğum-ölüm süreci)
      const aktif = d.rakipler.filter((x) => x.aktif);
      for (const rk of aktif) if (aktif.length > 2 && r.chance(e.resesyon > 0 ? 0.008 : 0.0035)) { rk.aktif = false; this.kronikEkle('rakip', `🏚 Rakip ${rk.ad} (${this.yer(rk.yer)?.ad}) kapandı.`); }
      if (aktif.length < 9 && r.chance(0.0035 * Math.max(0, 10 - aktif.length) * (e.resesyon > 0 ? 0.35 : 1))) {
        const yer = r.pick(d.sehir.yerler); const tip = r.pick([['Hızlı Moda', 0.85], ['Moda Zinciri', 0.95], ['İndirim Mağazası', 0.7], ['Butik Marka', 1.3]]);
        const id = 'R' + (d.rakipler.length + 1);
        d.rakipler.push({ id, ad: `${tip[0]} ${String.fromCharCode(65 + (d.rakipler.length % 26))}`, yer: yer.id, cekim: +clamp(r.normal(1, 0.15), 0.6, 1.5).toFixed(2), fiyat: tip[1], aktif: true, acilisGun: d.gun });
        this.kronikEkle('rakip', `🏬 Yeni rakip: ${d.rakipler.at(-1).ad}, ${yer.ad} konumunda açıldı.`);
      }
      // Semt dinamiği: konum yaya trafiği ve ilçe talebi log-uzayda ortalamaya dönen AR(1) süreçler.
      // Konum: yarı ömür ~4 yıl, durağan sapma ~%17 (AVM eskir, cadde canlanır); ilçe: ~8 yıl, ~%9 (nüfus/gelir kayması).
      // Eşik geçişleri kroniğe yazılır; yön ve şiddet hiçbir mağazaya atanmaz, süreçten doğar. [L: perakende konum yaşam döngüsü]
      const sur = (o, alan, phi, sig) => { o[alan + 'Log'] = phi * (o[alan + 'Log'] ?? 0) + r.normal(0, sig); o[alan] = +Math.exp(o[alan + 'Log']).toFixed(4); };
      for (const y of d.sehir.yerler) {
        sur(y, 'canlilik', 0.985, 0.03);
        const durum = y.canlilik < 0.8 ? 'dusus' : y.canlilik > 1.2 ? 'yukselis' : 'normal';
        const eskiDurum = y.semtDurum ?? 'normal';
        if (durum !== eskiDurum && (durum !== 'normal' || Math.abs(y.canlilik - 1) < 0.12)) {
          y.semtDurum = durum;
          const bizim = this.aktifMagazalar().find((m) => m.yer === y.id);
          const metin = durum === 'dusus' ? `📉 ${y.ad} gözden düşüyor: yaya trafiği tabanın %${Math.round(y.canlilik * 100)} düzeyine indi.`
            : durum === 'yukselis' ? `📈 ${y.ad} yükselişte: yaya trafiği tabanın %${Math.round(y.canlilik * 100)} düzeyine çıktı.`
            : `${y.ad} trafiği normale döndü (%${Math.round(y.canlilik * 100)}).`;
          this.kronikEkle('semt', metin, bizim?.id);
        }
      }
      for (const il of d.sehir.ilceler) sur(il, 'talep', 0.993, 0.01);
      // Kira: 5 yılda bir yeniden pazarlık. Piyasa kirasına (konum m² kirası) geri döner, verimli mağazadan ev sahibi biraz daha ister.
      const ciroM2 = (m) => m.aylik.slice(-12).reduce((t2, a) => t2 + a.ciro, 0) / Math.max(1, m.m2);
      const ortM2 = this.aktifMagazalar().reduce((t2, m) => t2 + ciroM2(m), 0) / Math.max(1, this.aktifMagazalar().length);
      for (const m of this.aktifMagazalar()) {
        m.kiraYenileme ??= (m.acilisGun ?? 0) + 1825;
        if (d.gun >= m.kiraYenileme) {
          const piyasa = (this.yer(m.yer)?.kira_m2 ?? 12) * m.m2 * Math.sqrt(this.yer(m.yer)?.canlilik ?? 1); // gözden düşen konumda piyasa kirası da düşer
          const perf = clamp(Math.pow(ciroM2(m) / Math.max(1, ortM2), 0.25), 0.85, 1.15);
          const eski = m.kiraAylik; m.kiraAylik = Math.round(piyasa * Math.sqrt(eski / piyasa) * perf * clamp(r.normal(1.0, 0.05), 0.88, 1.12) * (e.resesyon > 0 ? 0.95 : 1));
          m.kiraYenileme = d.gun + 1825;
          this.kronikEkle('kira', `${m.ad} kira sözleşmesi yenilendi: ${this.para(eski)} → ${this.para(m.kiraAylik)}/ay.`, m.id);
        }
      }
    }

    // Temettü: hedef kasanın üstündeki nakdin bir kısmı ortaklara dağıtılır
    const hk = A.ekonomi.temettu_hedef_kasa ?? 400000;
    if (A.ekonomi.temettu_aktif !== false && d.marka.kasa > hk && t.ay % 3 === 0) {
      const pay = Math.round((d.marka.kasa - hk) * (A.ekonomi.temettu_orani ?? 0.5));
      d.marka.kasa -= pay; d.marka.temettuToplam = (d.marka.temettuToplam || 0) + pay; zincir.temettu = pay;
      this.kronikEkle('finans', `💰 Ortaklara ${this.para(pay)} temettü dağıtıldı (toplam ${this.para(d.marka.temettuToplam)}).`);
    }
    zincir.ekonomi = +this.eko().toFixed(3);
    // Geçmiş sıkıştırma: mağaza başına son 10 yıl aylık, öncesi yıllık özet (kayıt boyutu sınırlı kalsın)
    const sik = (dizi, hedef) => {
      while (dizi.length > 120) {
        const p = dizi.splice(0, 12);
        hedef.push({ yil: p[0].ay.slice(0, 4), ciro: p.reduce((s2, x) => s2 + (x.ciro || 0) + (x.online || 0), 0), kar: p.reduce((s2, x) => s2 + (x.kar || 0), 0), islem: p.reduce((s2, x) => s2 + (x.islem || 0), 0) });
      }
    };
    for (const m of d.magazalar) sik(m.aylik, (m.yillik ||= []));
    if (d.seri.aylik.length > 240) sik(d.seri.aylik, (d.seri.yillik ||= []));
  }

  ayBitir(t) {
    // Açılıştan 6 ay sonra: gerçekleşen talebin, açılış öncesi tahmine oranı ortaya çıkar
    for (const m of this.aktifMagazalar()) if (m.acilisGun > 0 && !m.gizliAciklandi && this.d.gun - m.acilisGun >= 180) {
      m.gizliAciklandi = true; const gz = this.yerGizli(this.yer(m.yer));
      this.kronikEkle('acilis', `📊 ${m.ad}: 6 ay sonunda konumun gerçek talebi açılış tahmininin %${Math.round(gz * 100)}'i çıktı${gz < 0.8 ? ' — kira ve kadro yükü ağır gelebilir' : gz > 1.2 ? ' — beklenenden güçlü konum' : ''}.`, m.id);
    }
    const d = this.d; const ik = this.ayar.insan_kaynaklari;
    const f = d.finansAy;
    const zincir = { ay: t.ayAnahtar, ciro: 0, online: d.onlineAy.ciro, kar: 0, magaza: {} };
    // Kapalı mağaza yalnız kapandığı ay raporlanır (finansAy her ay sıfırlanır; kapanış cezası o ayın kaydını açar)
    for (const m of d.magazalar.filter((x) => x.durum !== 'kapali' || f.magaza[x.id])) {
      const fm = f.magaza[m.id] || {};
      const tur = KONUM_TURLERI[m.tur];
      // AVM ciro kirası: ciro × oran asgari kirayı aşarsa fark ödenir
      const ciroKira = Math.max(0, (fm.ciro || 0) * tur.ciro_payi_kira - m.kiraAylik);
      if (ciroKira > 0) { fm.kira_ciro = (fm.kira_ciro || 0) + ciroKira; d.marka.kasa -= ciroKira; }
      // Prim
      let prim = 0;
      const hgo = m.ayHedef ? (fm.ciro || 0) / m.ayHedef : 0;
      if (m.durum === 'acik') {
        if (ik.prim_sistemi === 'hedef' && hgo >= 1) prim = (fm.ciro || 0) * ik.prim_havuzu_orani * Math.min(1.5, hgo);
        else if (ik.prim_sistemi === 'ciro_payi') prim = (fm.ciro || 0) * ik.prim_havuzu_orani * 0.7;
        const ekip = this.personel(m);
        const top = ekip.reduce((s, k) => s + ROLLER[k.rol].prim, 0) || 1;
        for (const k of ekip) { k.primAy = prim * ROLLER[k.rol].prim / top; k.moral = clamp(k.moral + (prim > 0 ? 0.04 : -0.02), 0, 1); }
        if (prim > 0) this.kronikEkle('prim', `${m.ad} hedefi %${Math.round(hgo * 100)} tutturdu; ekibe ${this.para(prim)} prim.`, m.id);
      }
      // Prim havuzu çalışana net ödenir; işverene maliyeti brüt + SGK
      const primMaliyet = netiMaliyete(prim, this.ayar);
      fm.prim = primMaliyet; fm.primNet = prim; d.marka.kasa -= primMaliyet;
      const gider = GIDER_ANAHTAR.reduce((s, k) => s + (fm[k] || 0), 0);
      const kar = (fm.ciro || 0) - gider;
      const personelGider = PERSONEL_ANAHTAR.reduce((s, k) => s + (fm[k] || 0), 0);
      const ay = m.ay;
      const kayit = {
        ay: t.ayAnahtar, ...this.ozetSayac(ay), hedef: m.ayHedef, hgo,
        kar, gider, brutMarj: fm.ciro ? 1 - (fm.smm || 0) / fm.ciro : 0, personelOrani: fm.ciro ? personelGider / fm.ciro : 0,
        kiraOrani: fm.ciro ? ((fm.kira || 0) + (fm.kira_ciro || 0)) / fm.ciro : 0, yerOrani: fm.ciro ? ((fm.kira || 0) + (fm.kira_ciro || 0) + (fm.ortak_alan || 0) + (fm.enerji || 0)) / fm.ciro : 0,
        dekor: m.dekor, vitrin: m.vitrin, bekleyenIs: (m.isler || []).length,
        finans: { ...fm }, personelSayisi: m.personel.length, ayrilan: m.ayAyrilan || 0, itibar: m.itibar, vm: m.vm,
        stokDeger: KATEGORILER.reduce((s, k) => s + (m.stok[k.id].adet + (m.stok[k.id].depo || 0)) * k.fiyat * (1 - k.marj), 0),
        bilinirlik: d.marka.bilinirlik[m.ilce], acikGun: m.acilisGun != null ? d.gun - m.acilisGun : 0,
        durum: m.durum,
      };
      if (m.durum !== 'kurulum') m.aylik.push(kayit);
      zincir.ciro += fm.ciro || 0; zincir.kar += kar; zincir.magaza[m.id] = kayit.ciro;
    }
    const mz = f.merkez;
    zincir.kar += (mz.online_ciro || 0) - (mz.online_smm || 0) - (mz.online_kargo || 0) - (mz.pazarlama || 0) - (mz.merkez || 0) - (mz.faiz || 0);
    zincir.merkez = { ...mz }; zincir.kasa = d.marka.kasa; zincir.bilinirlik = this.ortalamaBilinirlik(); zincir.uyeler = d.marka.uyeler; zincir.itibar = d.marka.itibar;
    zincir.personel = Object.keys(d.kisiler).length; zincir.onlineSiparis = d.onlineAy.siparis; zincir.onlineIade = d.onlineAy.iade;
    zincir.sayac = this.ozetSayac(d.aySayac);
    d.seri.aylik.push(zincir);
    // Performans çıkarma
    if (ik.performans_cikarma) for (const m of this.aktifMagazalar()) {
      const sd = this.personel(m).filter((k) => k.rol === 'SD' && k.kidemGun > 120).sort((a, b) => a.aySatis - b.aySatis)[0];
      if (sd && sd.satis < 0.35) this.isten_cikar(sd.id, 'düşük performans', 'performans');
    }
    this.dunyaAy(t, zincir);
    this.kronikEkle('ay', `📅 ${t.ayAnahtar} kapandı: mağaza cirosu ${this.para(zincir.ciro)}, online ${this.para(zincir.online)}, net kâr ${this.para(zincir.kar)}.`);
    d.krediUyari = false;
  }

  // ---------- admin işlemleri ----------
  // Mağaza özellikleri: kabin/kasa (yatırım gerektirir), VM yenileme, norm, hedef büyüme, yerel pazarlama.
  magazaGuncelle(id, alan) {
    const m = this.magaza(id); if (!m) return { hata: 'Mağaza yok' };
    let maliyet = 0;
    // Önce sınırla, sonra fiyatla: yerleşime sığmayan kabin/kasa için para alınmaz
    const kabin = Math.round(sayiAl(alan.kabin, m.kabin, 1, 6)), kasaSayisi = Math.round(sayiAl(alan.kasaSayisi, m.kasaSayisi, 1, 4));
    const yerlesimDegisti = kabin !== m.kabin || kasaSayisi !== m.kasaSayisi;
    maliyet += Math.max(0, kabin - m.kabin) * 1800 + Math.max(0, kasaSayisi - m.kasaSayisi) * 2500;
    m.kabin = kabin; m.kasaSayisi = kasaSayisi;
    if (yerlesimDegisti) m.yerlesim = yerlesimUret(m.m2, m.kabin, m.kasaSayisi, this.rng.fork(m.id + this.d.gun));
    // Mağaza yenileme (dekor, raf, aydınlatma): yatırım; vitrin tazeliği ise personel emeğiyle gelir
    if (alan.vmYenile || alan.dekorYenile) { const yatirim = m.m2 * 45; maliyet += yatirim; m.dekor = clamp((m.dekor ?? m.vm) + 0.25, 0, 0.98); m.vm = clamp(0.45 * m.dekor + 0.55 * (m.vitrin ?? 0.8), 0.05, 1); this.kronikEkle('yatirim', `${m.ad} mağaza yenilemesi: dekor, raf ve aydınlatma (${this.para(yatirim)}).`, m.id); }
    if (alan.norm) for (const rol in alan.norm) m.norm[rol] = Math.round(sayiAl(alan.norm[rol], m.norm[rol] || 0, 0, 20));
    m.hedefBuyume = sayiAl(alan.hedefBuyume, m.hedefBuyume, -0.9, 5);
    m.kiraAylik = sayiAl(alan.kiraAylik, m.kiraAylik, 0, 1e7);
    if (maliyet) { this.d.marka.kasa -= maliyet; m.capex += maliyet; (m.varliklar ??= [{ tutar: m.capex - maliyet, bas: m.acilisGun ?? 0 }]).push({ tutar: maliyet, bas: this.d.gun }); }
    return { ok: true, maliyet };
  }

  // Normu doldur: eksik kadro için pozisyon aç
  normDoldur(id) {
    const m = this.magaza(id); if (!m) return { hata: 'Yok' };
    const ekip = this.personel(m);
    const say = (rol, pt) => ekip.filter((k) => k.rol === rol && (pt == null || (k.calisma === 'PT') === pt)).length + this.d.acikPozisyonlar.filter((p) => p.magaza === id && p.rol === rol && (pt == null || p.pt === pt)).length;
    let acilan = 0;
    for (let i = say('SD', false); i < m.norm.SD; i++) { this.pozisyonAc(id, 'SD', false); acilan++; }
    for (let i = say('SD', true); i < m.norm.PT; i++) { this.pozisyonAc(id, 'SD', true); acilan++; }
    for (let i = say('KS', false); i < (m.norm.KS || 0); i++) { this.pozisyonAc(id, 'KS', false); acilan++; }
    for (let i = say('DP', false); i < (m.norm.DP || 0); i++) { this.pozisyonAc(id, 'DP', false); acilan++; }
    for (let i = say('MY', false); i < (m.norm.MY || 0); i++) { this.pozisyonAc(id, 'MY', false); acilan++; }
    for (let i = say('MM', false); i < (m.norm.MM || 0); i++) { this.pozisyonAc(id, 'MM', false); acilan++; }
    return { ok: true, acilan };
  }

  mudurTakas(a, b) {
    const ma = this.magaza(a), mb = this.magaza(b); if (!ma || !mb || !ma.mudur || !mb.mudur) return { hata: 'İki mağazada da müdür olmalı' };
    const ka = ma.mudur, kb = mb.mudur;
    ma.personel = ma.personel.filter((x) => x !== ka); mb.personel = mb.personel.filter((x) => x !== kb);
    ma.personel.push(kb); mb.personel.push(ka); ma.mudur = kb; mb.mudur = ka;
    this.kisi(ka).magaza = b; this.kisi(kb).magaza = a; this.kisi(ka).magazaGun = 0; this.kisi(kb).magazaGun = 0; this.kisi(ka).mudurBas = this.kisi(kb).mudurBas = this.d.gun;
    this.kronikEkle('personel', `Müdür takası: ${this.kisi(ka).ad} → ${mb.ad}, ${this.kisi(kb).ad} → ${ma.ad}.`);
    return { ok: true };
  }

  // Zorluk senaryoları (Admin → Senaryo). Varsayılan model gerçek veriye kalibredir; bunlar stres testi içindir.
  senaryoUygula(ad) {
    const A = this.ayar, d = this.d;
    if (ad === 'zorlu') {
      // Kira artışı ciroyu geçer, ücret baskısı, enerji/ortak alan pahalanır, iki yeni rakip gelir
      for (const m of this.aktifMagazalar()) m.kiraAylik = Math.round(m.kiraAylik * 1.25);
      for (const k of Object.values(d.kisiler)) k.ucret = Math.round(k.ucret * 1.1);
      A.insan_kaynaklari.piyasa_ucret_carpani = +(A.insan_kaynaklari.piyasa_ucret_carpani * 1.1).toFixed(3);
      A.operasyon = { ...this.op(), enerji_m2: this.op().enerji_m2 * 1.4, ortak_alan_m2: Object.fromEntries(Object.entries(this.op().ortak_alan_m2).map(([k, v]) => [k, +(v * 1.3).toFixed(2)])) };
      for (const m of this.aktifMagazalar().slice(0, 2)) this.rakipEkle({ yer: m.yer, ad: 'Hızlı moda rakibi', cekim: 1.25, fiyat: 0.8 });
      this.kronikEkle('ekonomi', '🎚 Senaryo: zorlu pazar (kira +%25, ücret +%10, enerji +%40, ortak alan +%30, iki güçlü rakip).');
    } else if (ad === 'durgunluk') {
      const e = (d.ekonomi ||= { endeks: 1, resesyon: 0, sonResesyon: null }); e.resesyon = 18; e.endeks = Math.min(e.endeks, 0.88); A.sim.dinamik_dunya = true;
      this.kronikEkle('ekonomi', '🎚 Senaryo: 18 aylık durgunluk başladı (tüketici güveni düşük).');
    } else if (ad === 'belirsiz') {
      A.sim.konum_belirsizligi = 0.4;
      this.kronikEkle('ekonomi', '🎚 Senaryo: yeni konumların talebi çok belirsiz (±%40); yanlış yer seçimi zarar ettirebilir.');
    } else return { hata: 'Bilinmeyen senaryo' };
    return { ok: true };
  }
  rakipEkle({ yer, ad = 'Yeni rakip', cekim = 1.0, fiyat = 0.9 }) {
    ad = String(ad).replace(/[<>"]/g, '').trim() || 'Yeni rakip';
    const id = 'R' + (this.d.rakipler.length + 1) + '-' + this.d.gun;
    this.d.rakipler.push({ id, ad, yer, cekim: sayiAl(cekim, 1, 0.1, 5), fiyat: sayiAl(fiyat, 0.9, 0.2, 5), aktif: true });
    this.kronikEkle('rakip', `⚔ ${ad}, ${this.yer(yer)?.ad} konumunda açıldı.`);
    return { ok: true, id };
  }
  rakipKaldir(id) { const r = this.d.rakipler.find((x) => x.id === id); if (!r) return { hata: 'Yok' }; r.aktif = false; this.kronikEkle('rakip', `${r.ad} (${this.yer(r.yer)?.ad}) kapandı.`); return { ok: true }; }

  yerEkle({ ad, ilce, tur = 'avm', x, y, gecen = 2200, kira_m2 = 15, m2 = [160, 220, 300] }) {
    const id = 'Y' + (this.d.sehir.yerler.length + 1);
    const il = this.ilce(ilce);
    this.d.sehir.yerler.push({ id, ad: String(ad ?? '').replace(/[<>"]/g, '').trim() || 'Yeni konum', ilce, tur, x: x ?? il.x + 3, y: y ?? il.y + 3, gecen: Math.round(sayiAl(gecen, 2200, 50, 50000)), kira_m2: sayiAl(kira_m2, 15, 0, 1000), m2 });
    return { ok: true, id };
  }

  kampanyaEkle(kp) {
    const gunMu = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
    if (!gunMu(kp.baslangic) || !gunMu(kp.bitis)) return { hata: 'Başlangıç ve bitiş tarihini seçin.' };
    if (kp.bitis < kp.baslangic) return { hata: 'Bitiş tarihi başlangıçtan önce olamaz.' };
    const oran = Number(kp.oran);
    if (!(oran > 0 && oran <= 0.9)) return { hata: 'İndirim oranı 0,01 ile 0,90 arasında olmalı (0,2 = %20).' };
    this.ayar.indirim.kampanyalar.push({ ad: kp.ad || 'Kampanya', baslangic: kp.baslangic, bitis: kp.bitis, oran, kategoriler: kp.kategoriler || [], magazalar: kp.magazalar || [] });
    if (this.d.tarih >= kp.baslangic && this.d.tarih <= kp.bitis) this.kampanyaGuncelle(tarihBilgi(this.d.tarih));
    return { ok: true };
  }
  kampanyaSil(i) { this.ayar.indirim.kampanyalar.splice(i, 1); this.kampanyaGuncelle(tarihBilgi(this.d.tarih)); return { ok: true }; }

  manuelSiparis(kat, istenen) {
    const adet = Math.round(sayiAl(istenen, 0, 0, 1e6));
    const k = KATEGORILER.find((x) => x.id === kat); if (!k || adet <= 0) return { hata: 'Geçersiz' };
    const birim = k.fiyat * (1 - k.marj) * (0.85 + 0.3 * this.ayar.marka.kalite);
    this.d.depoSiparis.push({ kat, adet, varis: this.d.gun + this.ayar.satin_alma.tedarik_suresi_gun, tutar: adet * birim });
    this.kronikEkle('stok', `Merkezden ${adet} adet ${k.ad} siparişi (${this.para(adet * birim)}).`);
    return { ok: true };
  }
  manuelSevk(mid, kat, adet) {
    const m = this.magaza(mid); if (!m) return { hata: 'Yok' };
    const n = Math.min(Math.max(0, Math.round(Number(adet) || 0)), this.d.depo[kat] || 0);
    if (n <= 0) return { hata: 'Depoda stok yok' };
    const loj = n * this.ayar.marka.depo_maliyet_adet;
    this.d.depo[kat] -= n;
    this.d.marka.kasa -= loj;
    this.finansYaz(m.id, 'lojistik', loj);
    m.siparisler.push({ kat, adet: n, varis: this.d.gun + this.ayar.satin_alma.sevk_suresi_gun });
    return { ok: true, adet: n, maliyet: loj };
  }
  sayimYap(mid) { const m = this.magaza(mid); if (!m) return { hata: 'Yok' }; m.sayimSonGun = -999; return { ok: true }; }

  // ---------- hızlı koşu ----------
  // Kullanımdaki adlar: aktif çalışanlar + son 300 ayrılan (isim tekrarını önler)
  adlar() { const s = new Set(Object.values(this.d.kisiler).map((k) => k.ad)); for (const e of this.d.eskiKisiler.slice(-300)) s.add(e.ad); return s; }
  gunIlerle(n = 1) {
    adKumesi(() => this.adlar());
    for (let i = 0; i < n; i++) {
      const hedef = this.d.gun + 1;
      while (this.d.gun < hedef) this.adim();
    }
  }

  durumAl() { this.d.rngDurum = this.rng.state(); return this.d; }
  kaydet() { return JSON.stringify(this.durumAl()); }
  // Başkasından gelen bir kayıt dosyası ekrana HTML olarak basılamaz: adlardaki < > " işaretleri yüklerken ayıklanır.
  // Oyunun kendi kayıtlarında bunlar bulunmaz, bu yüzden pahalı ayıklama yalnız gerekince çalışır.
  static yukle(json) {
    if (typeof json !== 'string') return new Simulasyon({ durum: json });
    const temiz = (_, v) => (typeof v === 'string' ? v.replace(/[<>"]/g, '') : v);
    return new Simulasyon({ durum: /[<>]|\\u00/.test(json) ? JSON.parse(json, temiz) : JSON.parse(json) });
  }
  kopya() { return Simulasyon.yukle(this.kaydet()); }
}

export { SEGMENTLER, KATEGORILER, ROLLER, HAVA_AD };

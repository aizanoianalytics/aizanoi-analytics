// Personel: kişi üretimi, öğrenme eğrisi, moral, ayrılma hazard'ı, işe alım adayları.
import { clamp, logistic } from './rng.js';
import { ROLLER } from './config.js';

const KADIN = ['Elif', 'Zeynep', 'Ayşe', 'Merve', 'Selin', 'Büşra', 'Ece', 'Deniz', 'Gizem', 'Melis', 'Cansu', 'İrem', 'Sude', 'Dilara', 'Nehir', 'Ezgi', 'Pınar', 'Buse', 'Ceren', 'Yağmur', 'Gamze', 'Tuğba', 'Sena', 'Ebru', 'Aslı', 'Damla', 'Nazlı', 'Öykü', 'Defne', 'Hande',
  'Esra', 'Özge', 'Sinem', 'Burcu', 'Gül', 'Hazal', 'Ilgın', 'Beren', 'Duru', 'Eylül', 'Lara', 'Naz', 'Nisa', 'Rabia', 'Sıla', 'Tuana', 'Yaren', 'Ecrin', 'Asya', 'Bengisu', 'Cemre', 'Derya', 'Feyza', 'Gökçe', 'Kübra', 'Seda', 'Şule', 'Tuba', 'Zehra', 'Melike'];
const ERKEK = ['Emre', 'Can', 'Burak', 'Mert', 'Kaan', 'Onur', 'Arda', 'Barış', 'Tolga', 'Umut', 'Kerem', 'Serkan', 'Oğuz', 'Efe', 'Alp', 'Berk', 'Cem', 'Doruk', 'Eren', 'Furkan', 'Hakan', 'Kağan', 'Ozan', 'Selim', 'Yiğit'];
const SOYAD = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Aydın', 'Öztürk', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Koç', 'Kurt', 'Özdemir', 'Erdem', 'Polat', 'Aksoy', 'Tekin', 'Ünal', 'Sezer', 'Güneş', 'Bulut', 'Karaca', 'Altun', 'Tunç', 'Bozkurt', 'Uysal', 'Akın',
  'Acar', 'Avcı', 'Başaran', 'Coşkun', 'Duman', 'Ekinci', 'Eren', 'Gök', 'Gündoğdu', 'Işık', 'Kara', 'Keskin', 'Korkmaz', 'Önal', 'Özer', 'Sarı', 'Soylu', 'Taş', 'Turan', 'Uçar', 'Yalçın', 'Yavuz', 'Yüksel', 'Zengin', 'Bilgin', 'Çakır', 'Durmaz', 'Erol', 'Kaplan', 'Ateş'];
// Kullanımdaki adlar (çalışan + son ayrılanlar): aynı adın tekrarını önler. Yalnız görünüm; rastgele akışı değiştirmez.
let doluAdlar = null;
export function adKumesi(fn) { doluAdlar = fn; }
function adSec(rng, kadin, doluParam = null) {
  const liste = kadin ? KADIN : ERKEK; const i = rng.int(0, liste.length - 1), j = rng.int(0, SOYAD.length - 1);
  const dolu = doluParam ?? (doluAdlar ? doluAdlar() : null);
  for (let k = 0; k < liste.length * SOYAD.length; k++) {
    const ad = liste[(i + Math.floor(k / SOYAD.length)) % liste.length] + ' ' + SOYAD[(j + k) % SOYAD.length];
    if (!dolu || !dolu.has(ad)) return ad;
  }
  return liste[i] + ' ' + SOYAD[j];
}
const OGRENIM = ['lise', 'önlisans', 'lisans'];

let sayac = 0;
export function idSifirla(n = 0) { sayac = n; }
export function idSayaci() { return sayac; }

// Yeni kişi. Özellikler gerçek dağılımdan [V] (yaş/kıdem medyanları, kadın payı 0,92) + literatür varsayımı.
export function kisiUret(rng, rol, opts = {}) {
  const kadin = rng.chance(opts.kadinPayi ?? 0.92);
  const r = ROLLER[rol];
  const yasMed = rol === 'MM' ? 36 : rol === 'MY' ? 30 : 25;
  const yasTaslak = Math.round(clamp(rng.normal(yasMed, rol === 'SD' ? 4 : 5), 18, 58));
  const kidemMed = opts.yeni ? 0 : rol === 'MM' ? 20 : rol === 'MY' ? 19 : 8;
  const kidemGun = opts.yeni ? 0 : Math.round(Math.max(0, rng.lognormal(Math.max(1, kidemMed), 0.8)) * 30);
  const yas = Math.max(yasTaslak, Math.min(58, 18 + Math.ceil(kidemGun / 365))); // işe 18 yaşından önce girilmiş olmasın
  const kalite = opts.kalite ?? 0.5;
  // Beceri: satış yeteneği, liderlik, süreç disiplini, koçluk. Saf tip yok; hepsi karışık.
  const yetenek = clamp(rng.normal(0.5 + (kalite - 0.5) * 0.5, 0.15), 0.05, 0.98);
  const yeniId = opts.idUret ? opts.idUret() : ('P' + (++sayac));
  const kisi = {
    id: yeniId,
    ad: adSec(rng, kadin, opts.doluAdlar ?? null),
    cinsiyet: kadin ? 'K' : 'E',
    yas,
    dogum: rng.int(0, 364),
    rol,
    calisma: opts.pt ? 'PT' : 'FT',
    ogrenim: rng.weighted(OGRENIM, (o) => (o === 'lise' ? 0.5 : o === 'önlisans' ? 0.25 : 0.25 + (rol === 'MM' ? 0.2 : 0))),
    // Öğrenci: genç danışmanların bir kısmı okurken çalışır; okul döneminde ayrılır [V: istifa nedenlerinde "eğitime devam" ilk sırada, çıkışlar Eylül'de zirve]
    ogrenci: rol === 'SD' && yas <= 24 && rng.chance(opts.pt ? 0.55 : 0.22),
    kidemGun,
    rolGun: Math.round(kidemGun * (rol === 'SD' ? 1 : 0.5)),
    magaza: opts.magaza ?? null,
    ucret: Math.round(r.ucret * (opts.ucretCarpani ?? 1) * (opts.pt ? 0.55 : 1) * (0.92 + rng.next() * 0.16)),
    satis: yetenek,
    liderlik: clamp(rng.normal(rol === 'MM' ? 0.55 : rol === 'MY' ? 0.5 : 0.4, 0.17) + (kalite - 0.5) * 0.3, 0.05, 0.98),
    disiplin: clamp(rng.normal(0.5, 0.18) + (kalite - 0.5) * 0.3, 0.05, 0.98),
    kocluk: clamp(rng.normal(0.45, 0.18) + (kalite - 0.5) * 0.3, 0.05, 0.98),
    sadakat: clamp(rng.normal(0.5, 0.2), 0.02, 0.98), // kişisel bağlılık eğilimi
    gorsel: clamp(rng.normal(0.5, 0.18) + (kalite - 0.5) * 0.2, 0.05, 0.98), // vitrin/görsel düzenleme becerisi
    uyum: clamp(rng.normal(0.55 + (kalite - 0.5) * 0.4, 0.18), 0.02, 0.98), // işe ve ekibe uyum; deneme süresinde ortaya çıkar [V: çıkışların %29'u deneme feshi]
    izinBakiye: 0,      // kullanılmamış yıllık izin (gün)
    izinBitis: 0, raporBitis: 0, // yıllık izin / sağlık raporu bitiş günü
    evli: rng.chance(clamp((yas - 22) * 0.07, 0, 0.75)),
    askerlik: kadin || yas >= 27 || rng.chance(0.5), // erkekte askerlik yapılmış mı
    moral: clamp(rng.normal(0.66, 0.1), 0.2, 0.95),
    yorgunluk: 0,
    egitim: 0,          // tamamlanan akademi modülü
    egitimde: 0,        // kalan eğitim günü
    izinGunleri: [],    // haftalık izin günleri (0=Pazar)
    vardiya: null,      // bugünkü vardiya {bas, bit}
    calisilanSaat: 0, ayCalisilanSaat: 0, fazlaMesaiSaat: 0,
    aySatis: 0, ayYardim: 0, toplamSatis: 0,
    primAy: 0,
    gecmis: [],         // önemli olaylar
    durum: 'aktif',     // aktif | ayrildi
  };
  kisi.izinGunleri = izinPlanla(rng, kisi);
  // Kurulu kadro: geçmiş kıdemden kalan izin bakiyesi
  if (kidemGun >= 365) kisi.izinBakiye = rng.int(0, 14);
  return kisi;
}

export function izinPlanla(rng, k) {
  // FT haftada 1 izin (6 gün), PT haftada 3 izin (4 gün). Hafta sonu izin nadir.
  const gunler = [1, 2, 3, 4];
  const sec = [];
  const n = k.calisma === 'PT' ? 3 : 1;
  const havuz = k.calisma === 'PT' ? [1, 2, 3, 4, 0] : gunler;
  while (sec.length < n) {
    const g = rng.pick(havuz);
    if (!sec.includes(g)) sec.push(g);
  }
  return sec.sort();
}

// Öğrenme eğrisi: yeni gelen %62 verimle başlar, ~3 ayda %90'a çıkar. [T; literatürde hakemli değer bulunamadı]
export function verim(k) {
  const ogrenme = 1 - 0.38 * Math.exp(-k.rolGun / 70);
  const moral = 0.75 + 0.5 * k.moral;           // 0.75..1.25
  const yorgun = 1 - 0.25 * k.yorgunluk;
  const egitim = 1 + 0.012 * Math.min(k.egitim, 5); // modül başına +%1,2 [V: eğitim sonrası ciro etkisi ort. +%0,8; önceki %4 etkiyi bandın çok üstüne taşıyordu]
  return ogrenme * moral * yorgun * egitim;
}

// Satış gücü (0..~1.4): yetenek × verim.
export function satisGucu(k) {
  return (0.55 + 0.9 * k.satis) * verim(k);
}

// Aylık gönüllü ayrılma olasılığı. Taban aylık %3,3 [V], FT %2–3, PT %5–9 [L: BLS JOLTS, UChicago].
// Moral, ücretin piyasaya oranı, müdür liderliği, kıdem ve iş yükü üzerinden. Zayıf müdür → ~1,7 kat [L: Lazear vd. 2015].
// İstifa nedeni, hazard'a en çok katkı yapan bileşenden seçilir (atanmaz). Kişisel nedenlerin tabanı her zaman vardır.
// Çıkış anketi dağılımı [V, n=84]: kişisel %64, ücret %30, yönetici %25, iş koşulları %20, kariyer %15 (çoklu yanıt).
export function istifaNedeni(rng, k, ctx) {
  const piyasaDeger = ROLLER[k.rol].ucret * (k.calisma === 'PT' ? 0.55 : 1) * ctx.piyasa * Math.min(1.35, Math.pow(1.015, k.kidemGun / 365));
  const w = {
    kisisel: 0.95 + (k.yas < 24 ? 0.5 : 0),
    ucret: 0.25 + Math.max(0, 1 - k.ucret / piyasaDeger) * 4 + (ctx.primBeklentisi < 0.3 ? 0.25 : 0),
    yonetici: 0.15 + Math.max(0, 0.55 - ctx.mudurLiderlik) * 2.2 + Math.max(0, 0.5 - k.moral) * 0.8,
    is_kosullari: 0.15 + clamp(ctx.isYuku - 1, 0, 1.5) * 1.2 + k.yorgunluk * 0.6,
    kariyer: 0.08 + (k.rol === 'SD' ? Math.max(0, (k.yas - 26) * 0.03) + Math.max(0, k.kidemGun / 365 - 2) * 0.05 : 0.08),
  };
  const grup = rng.weighted(Object.keys(w), (x) => w[x]);
  const alt = {
    kisisel: [['eğitime devam', 22 + (k.yas < 24 ? 15 : 0)], ['sağlık sorunları', 8], ['ailevi nedenler', 5], ['taşınma', 4], ['çocuk bakımı', k.evli ? 4 : 0.5]],
    ucret: [['düşük ücret', 16], ['prim sistemi yetersiz', 7], ['hedef yüksek, prim alınamıyor', 2 + (ctx.primBeklentisi < 0.3 ? 4 : 0)]],
    yonetici: [['yöneticiyle iletişim sorunu', 10], ['adil olmayan tutum', 5], ['baskıcı yönetim', 2], ['takdir eksikliği', 1]],
    is_kosullari: [['iş yükü', 4 + clamp(ctx.isYuku - 1, 0, 1) * 6], ['çalışma saatleri', 3], ['fiziksel koşullar', 5], ['kendini değerli hissetmeme', 3]],
    kariyer: [['terfi imkânı yok', 6], ['hedefleri uyuşmuyor', 3], ['yetersiz gelişim', 3]],
  }[grup];
  return { grup, sebep: rng.weighted(alt, (x) => x[1])[0] };
}

export function ayrilmaOlasiligi(k, ctx) {
  const taban = k.calisma === 'PT' ? 0.062 : 0.025; // deneme feshi ve yasal çıkışlar ayrı süreçler olduğundan gönüllü taban [V: gönüllü 3,3%/ay]
  // Deneyimli çalışanın piyasa değeri de kıdemle artar: zam yalnızca piyasayı yakalar, üstüne çıkmadıkça sadakat yaratmaz
  const piyasaDeger = ROLLER[k.rol].ucret * (k.calisma === 'PT' ? 0.55 : 1) * ctx.piyasa * Math.min(1.35, Math.pow(1.015, k.kidemGun / 365));
  const ucretOrani = k.ucret / piyasaDeger;
  let x = Math.log(taban / (1 - taban));
  x += (0.62 - Math.min(k.moral, 0.8)) * 4.2; // memnuniyetin koruyucu etkisi doyar
  x += (1 - ucretOrani) * 2.2;
  x += (0.5 - ctx.mudurLiderlik) * 1.1;
  // İlk haftalar en kırılgan: iş beklentiyle karşılaşınca uyumsuzluk hızla ortaya çıkar [Jovanovic 1979 eşleşme kuramı; V: çıkışların %44'ü ilk 2 ayda, %76'sı ilk yılda]
  x += k.kidemGun < 60 ? 1.3 : k.kidemGun < 120 ? 0.6 : k.kidemGun < 365 ? 0.3 : k.kidemGun > 720 ? -0.5 : 0;
  x += (0.5 - k.sadakat) * 0.8;
  // Yaş: 23 altı okul/hareketlilik; satış danışmanlığı çoğu kişi için ara meslek → 27'den sonra kariyer değişikliği artar [V: SD medyan yaş 25, kıdem 8 ay]
  if (k.rol === 'SD') x += k.yas < 23 ? 0.35 : Math.min(1.8, Math.max(0, (k.yas - 26) * 0.14));
  else x += k.yas >= 45 ? -0.3 : 0;
  x += clamp(ctx.isYuku - 1, -0.5, 1.5) * 0.5;
  x += ctx.ekonomi > 1.05 ? 0.25 : ctx.ekonomi < 0.9 ? -0.3 : 0; // iyi ekonomide dış fırsat
  // Dış iş piyasası: açık ilan çoksa (yaz, sonbahar) istifa artar, kışın azalır [Akerlof vd. 1988; JOLTS: istifa ile açık iş birlikte hareket eder]
  x += Math.log(ctx.isPiyasasi ?? 1) * 0.8;
  // Bitişi belli kısa sözleşme (yaz takviyesi): birkaç hafta sonra zaten bitecek, iş aramaya değmez, yaz kazancı hedeflenmiştir
  if (k.sozlesmeBitis != null) x -= 1.6;
  if (k.rol === 'MM' || k.rol === 'MY') x -= 0.35;
  return clamp(logistic(x), 0.002, 0.6);
}

// Günlük moral güncellemesi (yasa: iş yükü, müdür, prim beklentisi, ücret adaleti, eğitim, vardiya istikrarı).
export function moralGuncelle(k, ctx) {
  const hedef = clamp(
    0.62
    + (ctx.mudurLiderlik - 0.5) * 0.35
    + (k.ucret / (ROLLER[k.rol].ucret * (k.calisma === 'PT' ? 0.55 : 1) * ctx.piyasa) - 1) * 0.5
    - clamp(ctx.isYuku - 1.1, 0, 1.5) * 0.25
    + (ctx.primBeklentisi - 0.5) * 0.15
    + (ctx.vardiyaIstikrar - 0.5) * 0.1
    - k.yorgunluk * 0.15
    + Math.min(k.egitim, 4) * 0.015,
    0.05, 0.98);
  k.moral += (hedef - k.moral) * 0.04;
  k.moral = clamp(k.moral, 0.02, 0.99);
}

// Deneme süresi (ilk ~2 ay): iki taraf da bildirimsiz ve tazminatsız fesheder. Uyum düşükse, iş yükü ağırsa ve müdür
// karşılamıyorsa erken kopuş artar; ilk haftalarda yoğundur [V: çıkışların %29'u deneme feshi, medyan kıdem 0 ay; %44'ü ilk 2 ayda].
export function denemeFeshiGunluk(k, ctx) {
  const ilerleme = clamp(k.kidemGun / ctx.denemeGun, 0, 1);
  return 0.0050 * Math.exp(-3.5 * (k.uyum - 0.55)) * (1.6 - 1.2 * ilerleme) * (1.3 - 0.6 * ctx.mudurLiderlik) * clamp(0.7 + 0.3 * ctx.isYuku, 0.7, 1.5);
}

// İşe alım adayları: kalite işe alım bütçesi ve marka itibarı ile artar.
export function adaylarUret(rng, rol, n, ctx) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const kalite = clamp(0.4 + 0.15 * (ctx.butce - 1) + 0.2 * (ctx.itibar - 0.5) + rng.normal(0, 0.12), 0.1, 0.9);
    const k = kisiUret(rng, rol, { yeni: !rng.chance(rol === 'SD' ? 0.35 : 0.85), kalite, ucretCarpani: ctx.piyasa, pt: ctx.pt, idUret: ctx.idUret, doluAdlar: ctx.doluAdlar });
    if (k.kidemGun > 0) k.rolGun = Math.round(k.kidemGun * 0.6); // başka yerden deneyim
    k.kidemGun = 0; // şirket kıdemi sıfır
    k.izinBakiye = 0; // 4857 md.53: yıllık ücretli izin hakkı şirkette 1 yıl dolunca doğar
    out.push(k);
  }
  return out;
}

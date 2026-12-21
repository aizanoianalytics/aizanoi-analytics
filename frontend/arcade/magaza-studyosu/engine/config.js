// Varsayılan parametreler. Her biri admin panelinden değiştirilebilir.
// Kaynak etiketleri: [V] = Mağaza Arenası gerçek veri toplamı (data/kalibrasyon.json),
// [L] = akademik literatür (docs/arastirma), [T] = tasarım varsayımı (açıkça varsayım).

export const TICK_DAKIKA = 5;

export const KATEGORILER = [
  // id, ad, ortalama fiyat £, brüt marj, sezon ağırlığı [kış, ilkbahar, yaz, sonbahar], denemeli mi
  { id: 'ust', ad: 'Üst giyim', fiyat: 14, marj: 0.62, sezon: [0.9, 1.1, 1.2, 1.0], deneme: 0.35, renk: '#e07a5f' },
  { id: 'alt', ad: 'Pantolon & etek', fiyat: 22, marj: 0.60, sezon: [1.0, 1.0, 0.9, 1.1], deneme: 0.6, renk: '#3d5a80' },
  { id: 'elbise', ad: 'Elbise', fiyat: 28, marj: 0.63, sezon: [0.6, 1.2, 1.5, 0.8], deneme: 0.7, renk: '#c75b9b' },
  { id: 'dis', ad: 'Dış giyim', fiyat: 52, marj: 0.58, sezon: [1.9, 0.6, 0.15, 1.4], deneme: 0.55, renk: '#6b4f3a' },
  { id: 'triko', ad: 'Triko & hırka', fiyat: 24, marj: 0.61, sezon: [1.5, 0.8, 0.3, 1.4], deneme: 0.3, renk: '#81b29a' },
  { id: 'ayakkabi', ad: 'Ayakkabı & çanta', fiyat: 34, marj: 0.55, sezon: [1.0, 1.0, 1.0, 1.0], deneme: 0.4, renk: '#2b2d42' },
  { id: 'aksesuar', ad: 'Aksesuar', fiyat: 8, marj: 0.70, sezon: [1.1, 0.9, 1.0, 0.9], deneme: 0.0, renk: '#f2cc8f' },
];

export const ROLLER = {
  MM: { ad: 'Mağaza Müdürü', ucret: 505, prim: 384, satis_payi: 0.35 },
  MY: { ad: 'Müdür Yardımcısı', ucret: 422, prim: 171, satis_payi: 0.6 },
  SD: { ad: 'Satış Danışmanı', ucret: 378, prim: 92, satis_payi: 1.0 },
  KS: { ad: 'Kasiyer', ucret: 360, prim: 60, satis_payi: 0.2 },
  DP: { ad: 'Depo Sorumlusu', ucret: 350, prim: 40, satis_payi: 0.1 },
};

// Mağaza P&L kalemleri (sıra = rapor sırası). grup: urun | personel | yer | isletme | diger.
// Eski kayıtlardaki 'personel' ve 'operasyon' kalemleri geriye uyumluluk için listede durur.
export const GIDER_KALEMLERI = [
  ['smm', 'Ürün maliyeti (SMM)', 'urun'],
  ['fire', 'Fire / kayıp (hırsızlık, hasar)', 'urun'],
  ['ucret_brut', 'Brüt ücret', 'personel'],
  ['sgk', 'SGK + işsizlik işveren payı', 'personel'],
  ['yan_haklar', 'Yan haklar (yemek, yol)', 'personel'],
  ['fazla_mesai', 'Fazla mesai', 'personel'],
  ['prim', 'Prim (brüt + SGK)', 'personel'],
  ['tazminat', 'Kıdem / ihbar tazminatı', 'personel'],
  ['izin_ucreti', 'Kullanılmamış izin ücreti', 'personel'],
  ['ise_alim', 'İşe alım & oryantasyon', 'personel'],
  ['egitim', 'Eğitim (akademi)', 'personel'],
  ['personel', 'Personel (eski kayıt)', 'personel'],
  ['kira', 'Kira (sabit)', 'yer'],
  ['kira_ciro', 'Kira (ciro payı farkı)', 'yer'],
  ['ortak_alan', 'Ortak alan / aidat', 'yer'],
  ['enerji', 'Enerji (elektrik, iklimlendirme)', 'yer'],
  ['pos', 'POS / kart komisyonu', 'isletme'],
  ['ambalaj', 'Ambalaj, poşet, etiket, sarf', 'isletme'],
  ['vm_malzeme', 'Vitrin malzemesi', 'isletme'],
  ['lojistik', 'Lojistik (depo → mağaza)', 'isletme'],
  ['operasyon', 'Operasyon (eski kayıt)', 'isletme'],
  ['pazarlama', 'Yerel pazarlama', 'diger'],
  ['amortisman', 'Amortisman (dekor, raf, kasa)', 'diger'],
];
export const GIDER_GRUPLARI = { urun: 'Ürün', personel: 'Personel', yer: 'Kira & yer', isletme: 'İşletme', diger: 'Diğer' };

export const KONUM_TURLERI = {
  avm: { ad: 'AVM', yagmur: 1.06, sicak: 1.08, kira_ciro: 0.06, ciro_payi_kira: 0.08 },
  cadde: { ad: 'Cadde', yagmur: 0.78, sicak: 0.85, kira_ciro: 0, ciro_payi_kira: 0 },
  outlet: { ad: 'Outlet', yagmur: 0.9, sicak: 0.9, kira_ciro: 0.04, ciro_payi_kira: 0.06 },
};

export function varsayilanAyarlar() {
  return {
    tohum: 'aizanoi-2027',
    baslangic: '2027-01-01',
    para: '£',
    marka: {
      ad: 'Aizanoi',
      fiyat_konumu: 1.0,        // tüm fiyatlara çarpan
      kalite: 0.6,              // 0..1 ürün kalitesi → maliyet ve memnuniyet [T]
      merkez_gider_aylik: 9000, // merkez ofis, tasarım, BT [T]
      depo_maliyet_adet: 0.35,  // lojistik £/adet [T]
      kredi_limiti: 250000,
      faiz_yillik: 0.24,
    },
    pazarlama: {
      // aylık £ bütçeler; azalan getiri + adstock [L]
      sosyal: 2500, acik_hava: 1000, influencer: 800, crm: 400, yerel_etkinlik: 300, online_reklam: 1200,
    },
    sadakat: { aktif: true, uye_yakalama: 0.22, indirim: 0.05, tekrar_ziyaret_carpani: 1.35 },
    online: { aktif: true, iade_orani: 0.27, kargo_maliyet: 2.6, magazaya_iade_payi: 0.35 },
    satin_alma: {
      politika: 'otomatik',     // otomatik | manuel
      kapsama_gun_hedef: 38,    // mağaza stok hedefi (gün) [L]
      depo_kapsama_gun: 55,
      tedarik_suresi_gun: 35,   // tedarikçi → depo [L]
      sevk_suresi_gun: 2,       // depo → mağaza
      sayim_araligi_gun: 30,    // döngüsel sayım (kayıt hatası düzeltme) [L]
      koleksiyon_gunleri: ['03-01', '09-01'],
    },
    indirim: {
      sezon_sonu: true, sezon_sonu_oran: 0.3, sezon_sonu_baslangic: ['01-05', '07-01'], sezon_sonu_gun: 45,
      kampanyalar: [], // {ad, baslangic, bitis, oran, kategoriler:[], magazalar:[]}
    },
    insan_kaynaklari: {
      piyasa_ucret_carpani: 1.0, // ücretler piyasaya göre [V]
      prim_sistemi: 'hedef',     // hedef | ciro_payi | yok
      prim_havuzu_orani: 0.02,
      ise_alim_butcesi: 1.0,     // işe alım süresini kısaltır
      egitim_programi: true,
      performans_cikarma: false,
      fazla_mesai_carpani: 1.5,
      yillik_zam: 0.015,         // reel kıdem zammı (performansla ±)
      ucret_bandi_tavan: 1.35,   // rol taban ücretinin en fazla bu katı
      deneme_suresi_gun: 60,     // deneme süresi (4857 md.15: en çok 2 ay); bu sürede iki taraf da tazminatsız fesheder [Mevzuat]
      ise_alim_ilan: 60,         // ilan + mülakat saatleri £/işe alım [T]
      oryantasyon_gun: 2,        // ücretli ama verimsiz eğitim günü [T]
      kiyafet: 35,               // üniforma/kıyafet £/işe alım [T]
    },
    // Bordro: kalibrasyondaki ücretler NETtir [V: 2025 FT SD medyan ≈ net asgari ücret]. İşverene maliyet = net → brüt → + SGK işveren + yan haklar.
    bordro: {
      brut_net_orani: 1.176,     // brüt / net (SGK işçi %14 + işsizlik %1, asgari ücret GV/damga istisnası) [Mevzuat 2026: 33.030 / 28.075,5]
      sgk_isveren_orani: 0.2175, // SGK + işsizlik işveren payı, imalat dışı 2 puan teşvik sonrası [Mevzuat 2026: 40.214 / 33.030]
      yan_hak_orani: 0.39,       // yemek + yol vb. net ek ödeme / net ücret [V: 2025 FT SD medyan]
      yillik_izin: [14, 20, 26], // 1–5 yıl, 5–15 yıl, 15+ yıl (4857 md.53); 18 yaş altı ve 50 üstü en az 20 [Mevzuat]
      hastalik_gunluk: 0.004,    // günlük rapor başlama olasılığı (1–4 gün) [T; V: izin günü ≈ 0,9/kişi-ay]
    },
    // Mağaza operasyonu: işler personelin boş zamanından yapılır; yapılmayan iş vitrin, raf ve satışa yansır [L: Ton 2009; DeHoratius & Raman 2008]
    operasyon: {
      vitrin_degisim_gun: 21,    // vitrin değişim döngüsü (sektör önerisi 2–6 hafta) [L: VM rehberleri]
      vitrin_malzeme: 90,        // £ sabit + m² × 0,4 (afiş, baskı, aksesuar) [T]
      koleksiyon_malzeme: 220,   // koleksiyon geçişi malzemesi £ [T]
      mesaiyle_tamamla_gun: 5,   // bu kadar gün bekleyen vitrin işi kapanıştan sonra fazla mesaiyle yapılır (0 = asla)
      raf_kapasite_m2: 9,        // satış alanında m² başına asılı/katlı ürün kapasitesi [T]
      rafa_dizme_dk: 0.6,        // arka depodan rafa: koli açma, etiket, askı (dk/adet) [T]
      sayim_dk_m2: 1.6,          // döngüsel sayım iş yükü (dk/m²) [T]
      pos_orani: 0.016,          // kart komisyonu / ciro [T: TR üye işyeri ort.]
      ambalaj_islem: 0.32,       // poşet, etiket, fiş, sarf £/işlem [T]
      ortak_alan_m2: { avm: 3.5, cadde: 0.8, outlet: 2.2 }, // aidat/ortak gider £/m²/ay [T]
      enerji_m2: 1.6,            // £/m²/ay [T]
      dekor_yipranma_yil: 0.045, // dekor/raf fiziksel yıpranma (yenileme yatırımıyla geri gelir) [T]
    },
    vardiya: { politika: 'trafik', acilis: 10, kapanis: 22 }, // trafik | esit
    ekonomi: { guven_endeksi: 1.0, enflasyon_aylik: 0.0, temettu_aktif: true, temettu_hedef_kasa: 400000, temettu_orani: 0.5 },
    hava: { zorla: null },       // null | 'gunesli' | 'yagmur' | ...
    musteri: {
      donusum_tabani: 0.12,      // giren müşteri dönüşümü [L]
      proaktif_yaklasim: 0.3,    // boştaki danışmanın göz atan müşteriye kendiliğinden yaklaşma olasılığı (tik başına) [V kalibrasyon]
      yardim_istegi: 0.42,
      yardim_etkisi: 0.55,       // yardım alınca dönüşüm artışı [L]
      sabir_kasa_dk: 9,          // kuyruk sabrı [L]
      fiyat_esnekligi: -1.8,     // giyim [L]
      upt_taban: 1.3,
    },
    sim: { max_magaza: 5, rampa_ay: 14, yamyamlik_lambda: 1.6, dis_secenek: 10, hedefli_katsayi: 0.00118, giris_katsayi: 0.0143, konum_belirsizligi: 0.22, yerel_sok: 0.12, dinamik_dunya: true },
  };
}

// Şehir: kurgusal "Kotyaion" şehri; ilçeler ve olası mağaza yerleri.
export function varsayilanSehir() {
  const ilceler = [
    { id: 'merkez', ad: 'Çarşı Merkez', x: 50, y: 48, nufus: 120000, gelir: 1.05 },
    { id: 'kuzey', ad: 'Yeşiltepe', x: 46, y: 18, nufus: 95000, gelir: 1.25 },
    { id: 'dogu', ad: 'Liman', x: 82, y: 44, nufus: 110000, gelir: 0.9 },
    { id: 'bati', ad: 'Bağlarbaşı', x: 16, y: 52, nufus: 85000, gelir: 0.95 },
    { id: 'guney', ad: 'Kampüs', x: 54, y: 80, nufus: 70000, gelir: 0.8 },
    { id: 'gunbat', ad: 'Sanayi', x: 22, y: 82, nufus: 60000, gelir: 0.75 },
    { id: 'kudogu', ad: 'Koru Sitesi', x: 80, y: 14, nufus: 50000, gelir: 1.45 },
  ];
  const yerler = [
    { id: 'Y1', ad: 'Forum Kotyaion AVM', ilce: 'merkez', tur: 'avm', x: 52, y: 46, gecen: 3400, kira_m2: 21, m2: [180, 260, 340], mevsim: 'avm_sicak' },
    { id: 'Y2', ad: 'İstasyon Caddesi', ilce: 'merkez', tur: 'cadde', x: 44, y: 54, gecen: 2900, kira_m2: 17, m2: [140, 200, 260] },
    { id: 'Y3', ad: 'Yeşiltepe Park AVM', ilce: 'kuzey', tur: 'avm', x: 47, y: 20, gecen: 2600, kira_m2: 19, m2: [180, 240, 320], mevsim: 'avm_sicak' },
    { id: 'Y4', ad: 'Liman Meydanı', ilce: 'dogu', tur: 'cadde', x: 80, y: 46, gecen: 2300, kira_m2: 12, m2: [140, 200, 260], mevsim: 'liman' },
    { id: 'Y5', ad: 'Bağlar Outlet Köyü', ilce: 'bati', tur: 'outlet', x: 13, y: 55, gecen: 2000, kira_m2: 9, m2: [220, 320, 420], mevsim: 'outlet' },
    { id: 'Y6', ad: 'Kampüs Çarşısı', ilce: 'guney', tur: 'cadde', x: 56, y: 78, gecen: 2100, kira_m2: 10, m2: [120, 170, 220], mevsim: 'kampus' },
    { id: 'Y7', ad: 'Koru Life AVM', ilce: 'kudogu', tur: 'avm', x: 78, y: 16, gecen: 1900, kira_m2: 22, m2: [160, 220, 300], mevsim: 'avm_sicak' },
    { id: 'Y8', ad: 'Sanayi Kavşak AVM', ilce: 'gunbat', tur: 'avm', x: 24, y: 80, gecen: 2000, kira_m2: 11, m2: [180, 240, 300], mevsim: 'avm_sicak' },
  ];
  const rakipler = [
    { id: 'R1', ad: 'Moda Rakip A', yer: 'Y1', cekim: 1.1, fiyat: 0.95 },
    { id: 'R2', ad: 'Hızlı Moda B', yer: 'Y2', cekim: 1.0, fiyat: 0.85 },
    { id: 'R3', ad: 'Moda Rakip A', yer: 'Y3', cekim: 1.0, fiyat: 0.95 },
    { id: 'R4', ad: 'İndirim Zinciri C', yer: 'Y5', cekim: 0.8, fiyat: 0.7 },
    { id: 'R5', ad: 'Premium D', yer: 'Y7', cekim: 0.9, fiyat: 1.4 },
  ];
  return { ilceler, yerler, rakipler };
}

// Başlangıç zinciri: 3 mağaza.
export const BASLANGIC_MAGAZALARI = [
  { yer: 'Y1', m2: 260, deneme_kabini: 5, kasa: 3, vm: 0.65, sd: 5, pt: 1 },
  { yer: 'Y4', m2: 200, deneme_kabini: 4, kasa: 2, vm: 0.55, sd: 4, pt: 1 },
  { yer: 'Y3', m2: 240, deneme_kabini: 4, kasa: 2, vm: 0.6, sd: 4, pt: 1 },
];

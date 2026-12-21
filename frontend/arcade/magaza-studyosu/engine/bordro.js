// Bordro ve iş hukuku: kişinin işverene aylık maliyeti, yıllık izin hakkı, çıkış maliyeti (kıdem, ihbar, izin ücreti).
// Ücretler NET tutulur (kalibrasyon verisi nettir). Kaynak: 4857 sayılı İş Kanunu md.15, 17, 53, 59; 1475 md.14; SGK 2026 oranları.

export function bordroAyar(ayar) {
  return { brut_net_orani: 1.176, sgk_isveren_orani: 0.2175, yan_hak_orani: 0.39, yillik_izin: [14, 20, 26], hastalik_gunluk: 0.004, ...(ayar.bordro || {}) };
}

// Aylık işveren maliyeti. net: kişinin net ücreti; yan haklar nettir ve (istisna sınırında) SGK matrahına girmez.
export function kisiMaliyet(k, ayar) {
  const b = bordroAyar(ayar);
  const net = k.ucret;
  const brut = net * b.brut_net_orani;
  const sgk = brut * b.sgk_isveren_orani;
  const yanHak = net * b.yan_hak_orani;
  return { net, brut, sgk, yanHak, toplam: brut + sgk + yanHak };
}

// Net bir ödemenin (prim, fazla mesai) işverene maliyeti
export function netiMaliyete(tutar, ayar) {
  const b = bordroAyar(ayar);
  return tutar * b.brut_net_orani * (1 + b.sgk_isveren_orani);
}

// Giydirilmiş günlük brüt ücret: kıdem/ihbar/izin hesabının tabanı (düzenli yan haklar dahil, Yargıtay içtihadı)
export function giydirilmisGunluk(k, ayar) {
  const b = bordroAyar(ayar);
  return (k.ucret * b.brut_net_orani + k.ucret * b.yan_hak_orani) / 30;
}

// Yıllık ücretli izin hakkı (md.53): 1–5 yıl 14, 5–15 yıl 20, 15+ yıl 26 gün; 18 yaş altı ve 50 yaş üstü en az 20 gün
export function yillikIzinHakki(k, ayar) {
  const [a, b2, c] = bordroAyar(ayar).yillik_izin;
  const yil = k.kidemGun / 365;
  let hak = yil >= 15 ? c : yil >= 5 ? b2 : a;
  if (k.yas < 18 || k.yas >= 50) hak = Math.max(hak, 20);
  return hak;
}

// İhbar süresi (md.17): 6 aydan az 2, 6 ay–1,5 yıl 4, 1,5–3 yıl 6, 3 yıldan fazla 8 hafta
export function ihbarHafta(kidemGun) {
  return kidemGun < 182 ? 2 : kidemGun < 547 ? 4 : kidemGun < 1095 ? 6 : 8;
}

// Çıkış türleri: kim fesheder ve hangi ödemeler doğar
export const CIKIS_TURLERI = {
  istifa: { ad: 'İstifa', kidem: false, ihbar: false, isveren: false },
  deneme: { ad: 'Deneme süresinde fesih', kidem: false, ihbar: false, isveren: false },
  evlilik: { ad: 'Evlilik nedeniyle fesih', kidem: true, ihbar: false, isveren: false },
  askerlik: { ad: 'Askerlik nedeniyle fesih', kidem: true, ihbar: false, isveren: false },
  emeklilik: { ad: 'Emeklilik', kidem: true, ihbar: false, isveren: false },
  performans: { ad: 'İşveren feshi (performans)', kidem: true, ihbar: true, isveren: true },
  hakli_fesih: { ad: 'Haklı nedenle fesih (md.25/II)', kidem: false, ihbar: false, isveren: true },
  kapanis: { ad: 'Mağaza kapanışı', kidem: true, ihbar: true, isveren: true },
  yonetim: { ad: 'İşveren feshi', kidem: true, ihbar: true, isveren: true },
  zorunlu: { ad: 'Sağlık / zorunlu nedenle fesih (md.24)', kidem: true, ihbar: false, isveren: false },
  sozlesme: { ad: 'Belirli süreli sözleşme sona erdi', kidem: true, ihbar: false, isveren: false },
  transfer: { ad: 'Şirket içi transfer / terfi (zincir dışı birim)', kidem: false, ihbar: false, isveren: false, devir: true }, // kıdem ve izin bakiyesi yeni birime devreder
};

// Çıkış maliyeti: kıdem (≥1 yıl, yıl başına 30 günlük giydirilmiş brüt, kesirli yıl orantılı),
// ihbar (işveren bildirimsiz feshederse süre kadar ücret), kullanılmamış yıllık izin (her çıkışta, md.59).
export function cikisMaliyeti(k, tur, ayar) {
  const T = CIKIS_TURLERI[tur] || CIKIS_TURLERI.istifa;
  const gunluk = giydirilmisGunluk(k, ayar);
  const kidem = T.kidem && k.kidemGun >= 365 ? gunluk * 30 * (k.kidemGun / 365) : 0;
  const ihbar = T.ihbar ? gunluk * 7 * ihbarHafta(k.kidemGun) : 0;
  // Kullanılmamış izin: brüt ücret üzerinden; işveren SGK payı da biner
  const b = bordroAyar(ayar);
  const izin = T.devir ? 0 : Math.max(0, k.izinBakiye || 0) * (k.ucret * b.brut_net_orani / 30) * (1 + b.sgk_isveren_orani);
  return { kidem, ihbar, izin, toplam: kidem + ihbar + izin };
}

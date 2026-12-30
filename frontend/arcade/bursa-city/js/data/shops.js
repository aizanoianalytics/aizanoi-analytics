/** The signs over the shops one can do business in, in the street's own language: place id -> name, line below. */
/** Workshops of the industrial estates: trade, what else the board says, and what stands inside (WORKS in world/shoprooms.js). */
export const TRADES = [
  ['Uludağ Kaporta Boya', 'Fırın boya, göçük düzeltme', 'car'], ['Usta Oto Elektrik', 'Akü, marş, şarj dinamosu', 'car'],
  ['Yıldız Torna Tesviye', 'CNC, freze, taşlama', 'machine'], ['Çınar PVC Doğrama', 'Pencere, kapı, cam balkon', 'boards'],
  ['Birlik Rot Balans', 'Ön düzen, lastik, amortisör', 'car'], ['Ova Demir Doğrama', 'Ferforje, korkuluk, çatı', 'boards'],
  ['Kardeşler Mobilya İmalat', 'Mutfak, vestiyer, kapı', 'boards'], ['Nilüfer Hidrolik', 'Silindir, pompa, hortum', 'machine'],
  ['Güven Oto Egzoz', 'Egzoz, katalizör, radyatör', 'car'], ['Emek Döşeme', 'Oto ve koltuk döşeme', 'car'],
  ['Mert Kalıp', 'Plastik enjeksiyon kalıbı', 'machine'], ['Batı Makina', 'Tekstil makinası yedek parça', 'machine'],
  ['Şahin Oto Tamir', 'Motor, şanzıman, fren', 'car'], ['Işık Alüminyum', 'Cephe, vitrin, küpeşte', 'boards'],
  ['Pınar Ambalaj', 'Karton koli, streç, bant', 'goods'], ['Doruk Vinç', 'Kiralık vinç ve forklift', 'machine'],
  ['Özen Lazer Kesim', 'Sac kesim, abkant büküm', 'machine'], ['Bereket Yedek Parça', 'Hafif ticari, çıkma parça', 'goods'],
  ['Köşe Oto Cam', 'Cam değişimi, cam filmi', 'car'], ['Sağlam Rulman', 'Rulman, kayış, zincir', 'goods'],
  ['Akın Bobinaj', 'Elektrik motoru sarımı', 'machine'], ['Kervan Nakliyat', 'Parsiyel yük, depolama', 'goods'],
  ['Temiz Kumlama', 'Kumlama, elektrostatik boya', 'boards'], ['Dost Kereste', 'Kereste, sunta, OSB', 'boards'],
];

export const OWN = {
  defne_office: ['Karaağaç Emlak', 'Satılık, kiralık, ekspertiz'],
  teahouse: ['Bakır Demlik Çay Evi', 'Okey, tavla, tost'],
  netcafe: ['Civciv Arena', 'Oyun salonu · 240 Hz'],
  bank: ['Çınar Bankası', 'ATM 24 saat'],
  barber: ['Mavi Koltuk Berber', 'Saç, sakal, ense'],
  bakery: ['İlk Işık Fırını', 'Sabah altıda sıcak ekmek'],
  grocer: ['Kestane Bakkal', 'Eve servis vardır'],
  clothes: ['Karaağaç Giyim', 'Kadın, erkek, çocuk'],
  phoneshop: ['Sinyal Cep', 'Tamir, aksesuar, ikinci el'],
  weapons: ['Çamlıtepe Av ve Doğa', 'Av, kamp, balık malzemeleri'],
  ihsaniye_kebab: ['İhsaniye Ocakbaşı', 'Odun ateşinde kebap'],
  karaman_bakery: ['Karaman Köşe Fırını', 'Poğaça, börek, ekmek'],
  hurriyet_tea: ['Çınaraltı Çay Bahçesi', 'Aile çay bahçesi'],
  odunluk_clothes: ['Odunluk Cadde Giyim', 'Yeni sezon geldi'],
  fsm_clothes: ['Bulvar Terzi ve Giyim', 'Tadilat yapılır'],
  garage: ['Zafer Oto Servis', 'Motor, kaporta, lastik'],
  cali_garage: ['Çalı Oto Servis', 'Motor, lastik, elektrik'],
  karaman_garage: ['Karaman Lastik ve Servis', 'Lastik, fren, rot balans'],
  konak_garage: ['Beşevler Oto Servis', 'Lastik, fren, rot balans'],
  cali_grocer: ['Meydan Bakkal', 'Köy yumurtası bulunur'],
  cali_bakery: ['Taş Fırın', 'Odun ateşinde köy ekmeği'],
  cali_tea: ['Çınaraltı Kahvesi', 'Çay, tavla, okey'],
  cali_barber: ['Köşe Berber', 'Saç, sakal, ense'],
  yaylacik_tea: ['Yaylacık Kahvesi', 'Çay, tavla, okey'],
  ucevler_bakery: ['Üç Evler Fırını', 'Poğaça, börek, simit'],
};

export const SHOPS = {
  grocer: {
    sign: '#1f6b4a', text: '#fff7df',
    names: [
      'Ataevler Bakkaliyesi', 'Fuzuli Bakkalı', 'Nilüfer Bakkalı', 'Köşe Bakkal',
      'Bizim Bakkal', 'Semt Bakkaliyesi', 'Çalı Bakkalı', 'Beşevler Bakkal',
      'Papatya Bakkal', 'Güneş Bakkalı', 'Umut Bakkal', 'Dostlar Bakkalı',
      'Yıldız Bakkaliye', 'Kestane Bakkal', 'Mahalle Bakkalı', 'Çınar Bakkaliyesi',
    ],
    sub: [
      'Taze ekmek ve süt her sabah', 'Bakliyat, şeker, çay', 'Açık 07.00–22.00',
      'Siparişiniz kapınıza gelir', 'Toptan ve perakende', 'Kuru yemiş ve baharat',
      'Her gün taze simit', 'Kurye ile teslimat',
    ],
  },
  bakery: {
    sign: '#7a3b1e', text: '#ffe9c7',
    names: [
      'Ataevler Fırını', 'Fuzuli Fırını', 'Nilüfer Ekmek Fırını', 'Çalı Ekmeği',
      'Kestane Fırını', 'Papatya Fırını', 'Yeni Güneş Fırını', 'Bereket Fırını',
      'Şafak Fırını', 'Çınar Ekmek', 'Köşe Fırını', 'Semt Fırını',
      'Gül Fırını', 'Beşevler Fırını', 'Ihlamur Fırını', 'Kıtır Fırın',
    ],
    sub: [
      'Her gün taze ekmek', 'Taş fırın ekmeği', 'Sabah 06.00’dan itibaren',
      'Köy ekmeği ve pide', 'Özel gün börekleri', 'Tahinli pide cumartesi',
      'Sıcak simit her sabah', 'Uygulamadan sipariş',
    ],
  },
  butcher: {
    sign: '#7c1d1d', text: '#f9ead7',
    names: [
      'Ata Kasap', 'Fuzuli Kasabı', 'Nilüfer Kasap', 'Kardeşler Kasabı',
      'Bereket Kasabı', 'Güven Kasap', 'Semt Kasabı', 'Çalı Kasabı',
      'Köşe Kasabı', 'Beşevler Kasabı', 'Toprak Kasap', 'Dostlar Kasabı',
      'Yıldız Kasap', 'Çınar Kasabı', 'Usta Kasap', 'Mahalle Kasabı',
    ],
    sub: [
      'Kuzu, dana, tavuk', 'Her sabah taze et', 'Köfte harcı hazır',
      'Siparişle kesim', 'Etin iyisi buradan', 'Ücretsiz kıyma',
      'Dürüst terazi, taze et', 'Temiz ve hijyenik',
    ],
  },
  barber: {
    sign: '#1e3a5f', text: '#f0e6c8',
    names: [
      'Ata Berber', 'Fuzuli Berber', 'Nilüfer Berber', 'Usta Berber',
      'Köşe Berberi', 'Semt Berberi', 'Kardeşler Berberi', 'Beşevler Berber',
      'Çınar Berber', 'Güven Berber', 'Bizim Berber', 'Kestane Berberi',
      'Papatya Berber', 'Yıldız Berber', 'Mahalle Berberi', 'Çalı Berberi',
    ],
    sub: [
      'Saç, sakal, tıraş', 'Randevusuz gelin', 'Usta elinden tıraş',
      'Soğuk havlu ikramı', 'Damat tıraşı özel', 'Pazartesi kapalı',
      'Çay bizden', 'Temiz iş, güler yüz',
    ],
  },
  hairdresser: {
    sign: '#5b2a5e', text: '#fbe9f3',
    names: [
      'Ata Kuaför', 'Nilüfer Kuaför', 'Fuzuli Kuaför', 'Lale Kuaför',
      'Papatya Kuaför', 'İnci Kuaför', 'Yasemin Kuaför', 'Güneş Kuaför',
      'Moda Kuaför', 'Şık Kuaför', 'Çınar Kuaför', 'Manolya Kuaför',
      'Köşe Kuaför', 'Semt Kuaför', 'Menekşe Kuaför', 'Zambak Kuaför',
    ],
    sub: [
      'Bayan kuaförü', 'Saç kesimi ve boya', 'Gelin saçı özel',
      'Güzellik bakımı', 'Randevu ile çalışılır', 'Cilt ve tırnak bakımı',
      'Pazar hariç açık', 'Kişiye özel bakım',
    ],
  },
  pharmacy: {
    sign: '#0f6b5c', text: '#f3fff9',
    names: [
      'Ataevler Eczanesi', 'Fuzuli Eczanesi', 'Nilüfer Eczanesi', 'Şifa Eczanesi',
      'Sağlık Eczanesi', 'Umut Eczanesi', 'Güven Eczanesi', 'Çınar Eczanesi',
      'Papatya Eczanesi', 'İnci Eczanesi', 'Hayat Eczanesi', 'Köşe Eczanesi',
      'Semt Eczanesi', 'Dostlar Eczanesi', 'Güneş Eczanesi', 'Kestane Eczanesi',
    ],
    sub: [
      'Nöbetçi eczane', 'Reçete ve danışmanlık', 'Bebek bakım ürünleri',
      'Her gün 08.00–23.00', 'Tansiyon ölçümü ücretsiz', 'Cilt bakım ürünleri',
      'Şeker ve tansiyon takibi', 'Telefonla sipariş',
    ],
  },
  phone: {
    sign: '#16324f', text: '#eaf4ff',
    names: [
      'Ata İletişim', 'Fuzuli Cep', 'Nilüfer İletişim', 'Cep Durağı',
      'Mavi Hat İletişim', 'Kestane Cep', 'Semt İletişim', 'Güneş İletişim',
      'Çınar İletişim', 'Yıldız Cep', 'Köşe İletişim', 'Dostlar İletişim',
      'Umut İletişim', 'Papatya İletişim', 'Yol Cep', 'Beşevler İletişim',
    ],
    sub: [
      'Hat, internet paketi, aksesuar', 'Faturasız paket yükleme', 'Telefon tamiri',
      'Ekran koruyucu ve kılıf', 'İkinci el alım satım', 'Faturalı ve faturasız hat',
      'Açık 09.00–21.00', 'Kılıf ve şarj aleti',
    ],
  },
  clothes: {
    sign: '#2a2a72', text: '#fff3e0',
    names: [
      'Ata Giyim', 'Fuzuli Moda', 'Nilüfer Giyim', 'Semt Butik',
      'Köşe Giyim', 'Güneş Moda', 'Papatya Butik', 'İnci Giyim',
      'Yasemin Moda', 'Manolya Butik', 'Çınar Giyim', 'Moda Durağı',
      'Gül Giyim', 'Kestane Moda', 'Yıldız Butik', 'Bizim Butik',
    ],
    sub: [
      'Bayan, erkek, çocuk', 'Yeni sezon geldi', 'İndirimli fiyatlar',
      'Pazarlık payı var', 'Düğün ve nişan için', 'Her beden bulunur',
      'Kaliteli kumaş', 'Pazar günleri açık',
    ],
  },
  hardware: {
    sign: '#4d3b2f', text: '#f7edd9',
    names: [
      'Ata Nalbur', 'Fuzuli Nalbur', 'Nilüfer Nalbur', 'Usta Nalbur',
      'Köşe Nalbur', 'Semt Nalbur', 'Çalı Nalburu', 'Beşevler Nalbur',
      'Çınar Nalbur', 'Güven Nalbur', 'Yapı Nalburu', 'Kardeşler Nalbur',
      'Yıldız Nalbur', 'Papatya Nalbur', 'Dostlar Nalbur', 'Bereket Nalbur',
    ],
    sub: [
      'Boya, badan, hırdavat', 'Her türlü tamirat malzemesi', 'Anahtar ve kilit',
      'Elektrik ve tesisat', 'Civata, vida, menteşe', 'Bahçe ve el aletleri',
      'Küçük boya kutusu', 'Ustaya danışılır',
    ],
  },
  estate: {
    sign: '#0d3b66', text: '#f2f7ff',
    names: [
      'Ata Emlak', 'Fuzuli Emlak', 'Nilüfer Emlak', 'Semt Emlak',
      'Köşe Emlak', 'Güven Emlak', 'Çınar Emlak', 'Yıldız Emlak',
      'Papatya Emlak', 'Dostlar Emlak', 'Umut Emlak', 'Kestane Emlak',
      'Beşevler Emlak', 'Yeni Ev Emlak', 'Gül Emlak', 'Bizim Emlak',
    ],
    sub: [
      'Satılık ve kiralık daire', 'Daire alınır, satılır', 'Emsal ve ekspertiz',
      'Kredi danışmanlığı', 'Apartman yönetimi', 'Dükkan ve ofis',
      'Ücretsiz değerleme', 'Randevu ile gezin',
    ],
  },
  tea: {
    sign: '#7a1f1f', text: '#fff4dc',
    names: [
      'Ata Çay Ocağı', 'Fuzuli Çay Evi', 'Nilüfer Çay Bahçesi', 'Köşe Çay Ocağı',
      'Semt Çay Evi', 'Çınar Çay Bahçesi', 'Papatya Çay Evi', 'Gül Çay Ocağı',
      'Yasemin Çay Bahçesi', 'Kestane Çay Evi', 'Dostlar Çay Ocağı', 'Yıldız Çay Evi',
      'Usta Çay Ocağı', 'Ihlamur Çay Bahçesi', 'Çalı Çay Evi', 'Demlik Çay Ocağı',
    ],
    sub: [
      'Açık çay, tok dem', 'Demlik çay ve tost', 'Tavla ve okey masası',
      'Sıcak çay her saat', 'Bahçede servis', 'Simit ve poğaça',
      'Sabah 06.00’dan akşama', 'Çayın yanında sohbet',
    ],
  },
  cafe: {
    sign: '#3b2f2f', text: '#ffe8cc',
    names: [
      'Ata Kafe', 'Fuzuli Kafe', 'Nilüfer Kafe', 'Köşe Kafe',
      'Semt Kafe', 'Çınar Kafe', 'Papatya Kafe', 'Güneş Kafe',
      'Kafe Fethi', 'Dostlar Kafe', 'Kestane Kafe', 'Manolya Kafe',
      'Çalı Kafe', 'Sıcak Fincan', 'Bizim Kafe', 'Yol Kafe',
      // From here on: the boulevard's roasteries.
      'Kavruk Roastery', 'Vagon Coffee', 'Fincan & Co.', 'Çekirdek Kahve',
      'Üçüncü Dalga', 'Mavi Kapı Brunch', 'Espresso Han', 'Bulvar Coffee Lab',
    ],
    sub: [
      'Türk kahvesi ve tatlı', 'Kahve, çay, sıcak çikolata', 'Kahvaltı sabah 08.00',
      'Ev yapımı kek ve kurabiye', 'Menü için QR kodu okutun', 'Açık hava oturma alanı',
      'Öğrenciye indirim', 'Akşam müzikli',
    ],
  },
  kebab: {
    sign: '#8a1c1c', text: '#ffe9c9',
    names: [
      'Ata Kebap', 'Fuzuli Kebap', 'Nilüfer Kebap', 'Köşe Kebap',
      'Semt Kebap', 'Usta Kebap', 'Çınar Kebap', 'Kestane Kebap',
      'Papatya Kebap', 'Gül Kebap', 'Yıldız Kebap', 'Dostlar Kebap',
      'Çalı Kebap', 'Beşevler Kebap', 'Bereket Kebap', 'Yol Kebap',
    ],
    sub: [
      'Döner, kebap, lahmacun', 'Adana ve Urfa kebap', 'Porsiyon bol, fiyat uygun',
      'İskender özel', 'Ayran ve şalgam', 'Paket servis var',
      'Öğle menüsü', 'Temassız ödeme',
    ],
  },
  pide: {
    sign: '#7b3f00', text: '#fff4da',
    names: [
      'Ata Pide', 'Fuzuli Pide', 'Nilüfer Pide', 'Köşe Pide',
      'Semt Pide', 'Usta Pide', 'Çınar Pide', 'Kestane Pide',
      'Papatya Pide', 'Çalı Pide', 'Yıldız Pide', 'Dostlar Pide',
      'Gül Pide', 'Bereket Pide', 'Beşevler Pide', 'Sıcak Pide',
    ],
    sub: [
      'Kuşbaşılı, kıymalı, peynirli', 'Taş fırında pişer', 'Lahmacun ve ayran',
      'İnce hamur, bol malzeme', 'Paket servis 20 dakika', 'Tahinli pide tatlısı',
      'Açık 11.00–23.00', 'Yanında taze çay',
    ],
  },
  patisserie: {
    sign: '#a35c6b', text: '#fff6f0',
    names: [
      'Ata Pastanesi', 'Fuzuli Pastanesi', 'Nilüfer Pastanesi', 'Köşe Pastanesi',
      'Semt Pastanesi', 'İnci Pastanesi', 'Papatya Pastanesi', 'Gül Pastanesi',
      'Kestane Pastanesi', 'Yıldız Pastanesi', 'Manolya Pastanesi', 'Çınar Pastanesi',
      'Dostlar Pastanesi', 'Umut Pastanesi', 'Bereket Pastanesi', 'Yasemin Pastanesi',
      'Krema Dondurma', 'Waffle Durağı', 'Tatlı Bulvar', 'Kakao Atölyesi',
    ],
    sub: [
      'Kestane şekeri ve tatlılar', 'Yaş pasta ve kurabiye', 'Doğum günü pastası',
      'Her gün taze börek', 'Çikolatalı profiterol', 'Siparişle özel pasta',
      'Baklava ve künefe', 'Çayla ikram edilir',
    ],
  },
  stationery: {
    sign: '#1e4d8c', text: '#f5f9ff',
    names: [
      'Ata Kırtasiye', 'Fuzuli Kırtasiye', 'Nilüfer Kırtasiye', 'Köşe Kırtasiye',
      'Semt Kırtasiye', 'Çınar Kırtasiye', 'Yıldız Kırtasiye', 'Papatya Kırtasiye',
      'Okul Kırtasiyesi', 'Kalem Kırtasiye', 'Dostlar Kırtasiye', 'Güneş Kırtasiye',
      'Kestane Kırtasiye', 'Umut Kırtasiye', 'Çalı Kırtasiye', 'Beşevler Kırtasiye',
    ],
    sub: [
      'Defter, kalem, fotokopi', 'Fotokopi ve çıktı', 'Okul malzemeleri',
      'Kitap ve hikâye', 'Toner ve kartuş', 'Paketleme ve hediye',
      'Açık 08.30–20.00', 'TYT-AYT kitapları',
    ],
  },
  electronics: {
    sign: '#22252a', text: '#d8f3ff',
    names: [
      'Ata Elektronik', 'Fuzuli Elektronik', 'Nilüfer Elektronik', 'Köşe Elektronik',
      'Semt Elektronik', 'Çınar Elektronik', 'Yıldız Elektronik', 'Güneş Elektronik',
      'Mavi Ekran Elektronik', 'Usta Elektronik', 'Dostlar Elektronik', 'Kestane Elektronik',
      'Papatya Elektronik', 'Güven Elektronik', 'Bizim Elektronik', 'Yol Elektronik',
    ],
    sub: [
      'Televizyon, uydu, ses sistemi', 'Uydu alıcı ve kurulum', 'Telefon ve tablet aksesuarı',
      'Tamir ve bakım', 'Taksit imkanı', 'Kredi kartına taksit',
      'Anten ve kablo', 'Eski cihaz alınır',
    ],
  },
  furniture: {
    sign: '#5a3a28', text: '#fff0dd',
    names: [
      'Ata Mobilya', 'Fuzuli Mobilya', 'Nilüfer Mobilya', 'Köşe Mobilya',
      'Semt Mobilya', 'Çınar Mobilya', 'Usta Mobilya', 'Kestane Mobilya',
      'Yıldız Mobilya', 'Güven Mobilya', 'Papatya Mobilya', 'Dostlar Mobilya',
      'Bereket Mobilya', 'Çalı Mobilya', 'Beşevler Mobilya', 'Evim Mobilya',
    ],
    sub: [
      'Koltuk, yatak, dolap', 'Ölçüye özel üretim', 'Yatak odası takımları',
      'Ücretsiz teslimat', 'Montaj bizden', 'Kampanya ürünleri',
      'Kredi kartına taksit', 'Mutfak dolabı',
    ],
  },
  dentist: {
    sign: '#0e5b6e', text: '#f4feff',
    names: [
      'Ata Diş Kliniği', 'Fuzuli Diş Kliniği', 'Nilüfer Diş Kliniği', 'Sağlık Diş Kliniği',
      'Gülüş Diş Kliniği', 'İnci Diş Kliniği', 'Papatya Diş Kliniği', 'Umut Diş Kliniği',
      'Güven Diş Kliniği', 'Köşe Diş Kliniği', 'Çınar Diş Kliniği', 'Yıldız Diş Kliniği',
      'Hayat Diş Kliniği', 'Semt Diş Kliniği', 'Dostlar Diş Kliniği', 'Beyaz Diş Kliniği',
    ],
    sub: [
      'Ağız ve diş sağlığı', 'Muayene randevu ile', 'Diş beyazlatma',
      'İmplant ve protez', 'Çocuk diş hekimliği', 'Acil randevu hattı',
      'Steril ortam', 'Pazar hariç açık',
    ],
  },
  driving: {
    sign: '#f2c230', text: '#1b1b1b',
    names: [
      'Ata Sürücü Kursu', 'Fuzuli Sürücü Kursu', 'Nilüfer Sürücü Kursu', 'Güven Sürücü Kursu',
      'Yıldız Sürücü Kursu', 'Papatya Sürücü Kursu', 'Köşe Sürücü Kursu', 'Semt Sürücü Kursu',
      'Usta Sürücü Kursu', 'Çınar Sürücü Kursu', 'Umut Sürücü Kursu', 'Dostlar Sürücü Kursu',
      'Kestane Sürücü Kursu', 'Çalı Sürücü Kursu', 'Beşevler Sürücü Kursu', 'Güneş Sürücü Kursu',
    ],
    sub: [
      'B sınıfı ehliyet', 'Direksiyon dersi ve teorik', 'Motosiklet ehliyeti',
      'Taksitli ödeme', 'Deneyimli eğitmenler', 'Hafta sonu dersleri',
      'Sınav kaydı bizden', 'Genç sürücüler kulübü',
    ],
  },
  optician: {
    sign: '#1a1a4f', text: '#f5f3ff',
    names: [
      'Ata Optik', 'Fuzuli Optik', 'Nilüfer Optik', 'Köşe Optik',
      'Semt Optik', 'Güven Optik', 'Yıldız Optik', 'Papatya Optik',
      'Çınar Optik', 'İnci Optik', 'Güneş Optik', 'Kestane Optik',
      'Dostlar Optik', 'Umut Optik', 'Beşevler Optik', 'Net Görüş Optik',
    ],
    sub: [
      'Gözlük ve güneş gözlüğü', 'Numara ölçümü ücretsiz', 'Kontak lens',
      'Çerçeve ve cam değişimi', 'Çocuk gözlükleri', 'Garantili cam',
      'Aynı gün teslim', 'Optik bakım',
    ],
  },
  florist: {
    sign: '#2e6b3a', text: '#fff8e7',
    names: [
      'Ata Çiçekçi', 'Fuzuli Çiçekçi', 'Nilüfer Çiçekçi', 'Köşe Çiçekçi',
      'Semt Çiçekçi', 'Papatya Çiçekçi', 'Gül Çiçekçi', 'Menekşe Çiçekçi',
      'Yasemin Çiçekçi', 'Manolya Çiçekçi', 'Çınar Çiçekçi', 'Yıldız Çiçekçi',
      'Kestane Çiçekçi', 'Dostlar Çiçekçi', 'Umut Çiçekçi', 'Çalı Çiçekçi',
    ],
    sub: [
      'Kesme çiçek ve buket', 'Saksı çiçekleri', 'Düğün ve nişan çiçeği',
      'Taze gül her gün', 'Aynı gün teslimat', 'Saksı ve toprak',
      'Özel buket hazırlanır', 'Pazar günleri açık',
    ],
  },
  tailor: {
    sign: '#3d2c4e', text: '#f9f0e4',
    names: [
      'Ata Terzi', 'Fuzuli Terzi', 'Nilüfer Terzi', 'Usta Terzi',
      'Köşe Terzi', 'Semt Terzi', 'Çınar Terzi', 'Güven Terzi',
      'Papatya Terzi', 'Yıldız Terzi', 'Dostlar Terzi', 'Kestane Terzi',
      'Gül Terzi', 'Beşevler Terzi', 'Çalı Terzi', 'İğne İplik Terzi',
    ],
    sub: [
      'Bayan ve erkek terzisi', 'Paça ve beden ayarı', 'Abiye tadilatı',
      'Fermuar ve düğme', 'Kumaş ve astar', 'Aynı gün paça',
      'Ölçüye özel dikim', 'Tadilat ve tamir',
    ],
  },
  greengrocer: {
    sign: '#4f7a1f', text: '#fdfbe8',
    names: [
      'Ata Manav', 'Fuzuli Manav', 'Nilüfer Manav', 'Köşe Manav',
      'Semt Manav', 'Çalı Manav', 'Beşevler Manav', 'Çınar Manav',
      'Papatya Manav', 'Güneş Manav', 'Yıldız Manav', 'Dostlar Manav',
      'Kestane Manav', 'Bereket Manav', 'Umut Manav', 'Taze Manav',
    ],
    sub: [
      'Meyve ve sebze her gün taze', 'Yerli üreticiden', 'Karpuz, kavun, üzüm',
      'Kilo kilo, taze taze', 'Domates ve biber', 'Dürüst terazi',
      'Mevsim meyveleri', 'Pazar günleri açık',
    ],
  },
  toys: {
    sign: '#e84a5f', text: '#fff8e8',
    names: [
      'Ata Oyuncak', 'Fuzuli Oyuncak', 'Nilüfer Oyuncak', 'Köşe Oyuncak',
      'Semt Oyuncak', 'Papatya Oyuncak', 'Yıldız Oyuncak', 'Güneş Oyuncak',
      'Çınar Oyuncak', 'Umut Oyuncak', 'Dostlar Oyuncak', 'Kestane Oyuncak',
      'Peluş Oyuncak', 'Oyuncak Dünyası', 'Beşevler Oyuncak', 'Gül Oyuncak',
    ],
    sub: [
      'Peluş ve yapı blokları', 'Kırtasiye ve oyuncak', 'Hediye paketi',
      'Doğum günü süsleri', 'Eğitici oyuncaklar', 'Pil ve aksesuar',
      'Uygun fiyatlar', 'Yeni sezon geldi',
    ],
  },
  sports: {
    sign: '#0b4f8a', text: '#f1f8ff',
    names: [
      'Ata Spor', 'Fuzuli Spor', 'Nilüfer Spor', 'Köşe Spor',
      'Semt Spor', 'Güven Spor', 'Çınar Spor', 'Yıldız Spor',
      'Yeşil Beyaz Spor', 'Papatya Spor', 'Kestane Spor', 'Dostlar Spor',
      'Usta Spor', 'Çalı Spor', 'Beşevler Spor', 'Mahalle Spor',
    ],
    sub: [
      'Forma, krampon, top', 'Halı saha malzemeleri', 'Koşu ve fitness',
      'Bisiklet aksesuarı', 'Forma ve atkı', 'Takım forması her beden',
      'Antrenman ayakkabısı', 'Sezon sonu indirimi',
    ],
  },
  insurance: {
    sign: '#1f3a60', text: '#f7f1dd',
    names: [
      'Ata Sigorta', 'Fuzuli Sigorta', 'Nilüfer Sigorta', 'Güven Sigorta',
      'Köşe Sigorta', 'Semt Sigorta', 'Çınar Sigorta', 'Yıldız Sigorta',
      'Umut Sigorta', 'Papatya Sigorta', 'Dostlar Sigorta', 'Kestane Sigorta',
      'Menekşe Sigorta', 'Manolya Sigorta', 'Yasemin Sigorta', 'Bizim Sigorta',
    ],
    sub: [
      'Kasko ve trafik sigortası', 'DASK ve konut sigortası', 'Sağlık ve hayat sigortası',
      'Poliçenizi yenileyin', 'Hasarsızlık indirimi', 'Bütün şirketlerden teklif',
      'Aynı gün poliçe', 'Telefonla danışın',
    ],
  },
  bank: {
    sign: '#0d3c2e', text: '#f7f2dc',
    names: [
      'Ata Bankası', 'Fuzuli Bankası', 'Nilüfer Bankası', 'Semt Bankası',
      'Güven Bankası', 'Mahalle Bankası', 'Çınar Bankası', 'Yıldız Bankası',
      'Papatya Bankası', 'Dostlar Bankası', 'Kestane Bankası', 'Umut Bankası',
      'Güneş Bankası', 'Bereket Bankası', 'Yol Bankası', 'Bizim Banka',
    ],
    sub: [
      'Mevduat ve kredi', 'Havale ve EFT', 'Banka kartı ve kredi',
      'Fatura ödeme noktası', 'Altın ve döviz', 'İhtiyaç kredisi',
      'Açık 09.00–17.30', 'ATM 24 saat',
    ],
  },
  tyre: {
    sign: '#1b1b1b', text: '#ffd23f',
    names: [
      'Ata Lastik', 'Fuzuli Lastik', 'Nilüfer Lastik', 'Köşe Lastik',
      'Semt Lastik', 'Usta Lastik', 'Çınar Lastik', 'Yıldız Lastik',
      'Güven Lastik', 'Dostlar Lastik', 'Kestane Lastik', 'Güneş Lastik',
      'Papatya Lastik', 'Yol Lastik', 'Çalı Lastik', 'Beşevler Lastik',
    ],
    sub: [
      'Lastik, jant, rot balans', 'Mevsimlik lastik değişimi', 'Yol yardım 7/24',
      'Patlak tamiri', 'Jant düzeltme', 'Yeni ve ikinci el lastik',
      'Hava kontrolü ücretsiz', 'İşçilik bizden',
    ],
  },
  internet: {
    sign: '#1f1b4d', text: '#c8f7ff',
    names: [
      'Ata Oyun Salonu', 'Fuzuli Oyun Salonu', 'Nilüfer Oyun Salonu', 'Köşe Oyun Salonu',
      'Semt Oyun Salonu', 'Çınar Oyun Salonu', 'Yıldız Oyun Salonu', 'Güneş Oyun Salonu',
      'Kestane Oyun Salonu', 'Papatya Oyun Salonu', 'Dostlar Oyun Salonu', 'Umut Oyun Salonu',
      'Beşevler Oyun Salonu', 'Oyun Durağı', 'Mavi Ekran', 'Çalı Oyun Salonu',
    ],
    sub: [
      'Saatlik konsol kiralama', 'Maç gecesi', 'Çevrimiçi oyun odası',
      'Öğrenciye saatlik indirim', 'Kulaklık ve mikrofon', 'Açık 09.00–24.00',
      'Sıcak çay servisi', 'Konsol oyunları',
    ],
  },
  drycleaner: {
    sign: '#0f5e7a', text: '#f3fbff',
    names: [
      'Ata Kuru Temizleme', 'Fuzuli Kuru Temizleme', 'Nilüfer Kuru Temizleme', 'Köşe Kuru Temizleme',
      'Semt Kuru Temizleme', 'Çınar Kuru Temizleme', 'Yıldız Kuru Temizleme', 'Papatya Temizleme',
      'Güneş Kuru Temizleme', 'Kestane Temizleme', 'Dostlar Temizleme', 'Usta Kuru Temizleme',
      'Güven Kuru Temizleme', 'Çalı Kuru Temizleme', 'Beşevler Temizleme', 'Gül Kuru Temizleme',
    ],
    sub: [
      'Kuru temizleme ve yıkama', 'Halı ve koltuk yıkama', 'Leke çıkarma uzmanı',
      'Gömlek ve takım elbise', 'Aynı gün geri verilir', 'Ütü ve paketleme',
      'Perde yıkama', 'Alım ve teslimat kapınızda',
    ],
  },
  lawyer: {
    sign: '#2a2a2a', text: '#e8dcc0',
    names: [
      'Ata Hukuk Bürosu', 'Fuzuli Hukuk Bürosu', 'Nilüfer Hukuk Bürosu', 'Güven Hukuk Bürosu',
      'Köşe Hukuk Bürosu', 'Semt Hukuk Bürosu', 'Çınar Hukuk Bürosu', 'Yıldız Hukuk Bürosu',
      'Papatya Hukuk Bürosu', 'Dostlar Hukuk Bürosu', 'Umut Hukuk Bürosu', 'Kestane Hukuk Bürosu',
      'Gül Hukuk Bürosu', 'Beşevler Hukuk Bürosu', 'Adalet Hukuk Bürosu', 'Çalı Hukuk Bürosu',
    ],
    sub: [
      'Ceza, aile, iş hukuku', 'Kira ve tapu davaları', 'Sözleşme ve danışmanlık',
      'İcra ve tahsilat', 'İlk görüşme ücretsiz', 'Miras ve ortaklık',
      'Randevu ile görüşme', 'Adli yardım',
    ],
  },
  nuts: {
    sign: '#5c3413', text: '#ffe9b8',
    names: [
      'Leblebici Dayı', 'Çıtır Kuruyemiş', 'Uludağ Kestaneci', 'Fındıkkale Kuruyemiş',
      'Tadı Damakta', 'Bursa Kuruyemiş Evi', 'Kavrulmuş', 'Köşe Kuruyemiş',
    ],
    sub: ['Günlük kavrulur', 'Leblebi, badem, fıstık', 'Kestane şekeri', 'Kahve ve lokum'],
  },
};

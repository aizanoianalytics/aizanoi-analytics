# kb-core — Faz 3

Kasaba Arenası'nın çizimsiz simülasyonu. `Sim::new(seed)` dünyayı kurar; `step()` bir oyun dakikası, `run_days(n)` tam gün sayısı kadar tik çalıştırır. `snapshot()` yalnız görüntü sözleşmesindeki durumu verir; `people()`, `burials()` ve `stats()` başsız inceleme içindir. `Sim` ve durum bileşenleri Serde ile temsil edilebilir; kayıt biçimi ve disk yönetimi Faz 4'e aittir.

## Modüller ve yasalar

| Modül | Sorumluluk |
| --- | --- |
| `rng` | SplitMix64; harita, iklim, göç ve her kimlik için ayrı tohum akışı. |
| `map`, `path` | 128×96 şablon, kıvrılan nehir, iki köprü, meydan ve yapı kapıları, 22 ev ve hane parselleri. Dört yönlü A*, yol maliyeti 1, sıradan zemin 3, tarla/orman/kaya 5; kapı ve iş hedefi çiftleri önbelleklenir. |
| `person` | Türkçe adlar, aile, ihtiyaçlar, beceri, kalıtsal görünüş ve genom. Her genom özelliği ebeveyn ortalaması ±0,08; son 32 etkileşim ve seyrek güven. |
| `economy` | İlkbahar ekimi, yağışla büyüme, sonbahar hasadı; ortak orman ve göl; tahıl → un → ekmek; taş + odun → alet. Hane ambarında balık günde %32, tahıl %0,4 kaybeder. |
| `sim` | Sabah iş seçimi (ihtiyaç, beceri, genom, işyeri yoğunluğu ve hane stoku); yürüme, çalışma, öğle rasyonu, akşam pazarı/meyhane ve gece uyku. Meyhanede güven, dedikodu ve ergenlerin iş alışkanlığı edinmesi. |
| `chronicle` | Doğum, ölüm, evlilik, göç ve kaynak eşiği geçişlerini kaydeder; alışverişleri tek tek yazmaz. |

- 1 gün 1440 tik, 1 mevsim 15 gün, 1 yıl 60 gün. İklim mevsime bağlı Markov zinciridir. Kış rasyonu artar; yakacak yoksa soğuk ve sağlık kaybı artar.
- Orman/göl taşıma kapasiteleri 2400/5200 birim; günlük temel lojistik katsayıları 0,065/0,116. Kışın yenilenme ve balık verimi düşer. Kesim/av baskısı stok azaldıkça hem verimi hem işin cazibesini düşürür. Düşük stok kroniği %30'da tetiklenir, toparlanma %45'te yazılır.
- Pazarda hane temsilcileri stok eksiğine/fazlasına göre alış veya satış yapar. Satıcı tekliflerine miktar, sabır, cömertlik ve ticaret becerisi yansır. Alıcı `fiyat × (1 − 0,25 × güven)` en düşük teklifi seçer. Fiyat, arz-talep ile kayar ve baz fiyata doğru gevşer. Akçe yüzdelik birimler halinde tamsayı taşınır; ücret, satış, miras ve göç yardımı var olan hesaplar arasında aktarılır.
- Başlangıçta 16 hanede 68 kişi, ev başına normal kapasite 9. Evlilikte karşılıklı güven, yaş ve uyum; doğumda beslenme, yaş, ev kapasitesi ve en az 2,5 yıl doğum aralığı önemlidir. Ölüm riski Gompertz yaş etkisine açlık, soğuk ve sağlığı ekler. Göçte boş ev, yiyecek ve ekmek fiyatına oranla ücret çekicilik yaratır. Dört haftalık yoksulluk ve düşük destek çıkışa yol açabilir. Nüfusu doğrudan hedefleyen bir kural yoktur.

## Faz 3 — Oyun teorisi yasaları

- **Pazar ve borç:** Satıcı, dürüstlük, alışkanlık, nakit sıkışıklığı ve alıcının fark etme ihtimaline göre eksik tartabilir. Fark kullanım sırasında anlaşılır; kötü deneyim bir sonraki satıcı seçimini ve dedikoduyu etkiler. Gıda eksiği ve nakit darlığı borç arayışını başlatır; karşılıklı güven ile kabul edilebilir faiz aralığı anlaşmayı belirler. Vadesinde ödenmeyen borç meclise taşınır.
- **Ortak kaynak ve yönetim:** Orman ve balık stoku lojistik yenilenir. Biriken kıtlık şikâyetlerine meclis kişi başı günlük hasat kotasıyla yanıt verebilir; tanıklı ihlaller para cezası getirir. İlkbaharda yetişkinler güven ve vergi, ceza, koruma vaatlerine göre oy verir. Vergi ve bağışlar kuyu, yol, fener ve şenlikte harcanır; katkı yapmayan da faydalanır. Zimmet açığa çıkarsa itibar ve seçim desteği düşer.
- **Mahalle hayatı:** Gıda yardımı akrabalığa, yakınlığa ve hatırlanan iyiliklere bağlıdır. Aç bir kişi gece ev deposundan çalmayı deneyebilir; aydınlatma, mesafe ve uyanık tanıklar görülme riskini belirler. Meclis para cezası, hapis ve üçüncü mahkûmiyette sürgün uygular. Pazarda ve meyhanede haberler anlatana duyulan güvenle yayılır; uydurulan alışveriş iddiası pazar kaydıyla çürütülebilir.
- **Kuşaklar ve sağlık:** Gençler başarılı ve güvendikleri yetişkinlerin iş, cömertlik ve hile eğilimlerini öğrenir; kalıtılan genom değişmez. Soyut hastalık aynı karo/bina temasından doğar; dışarıdan giriş de pazarcı temasına bağlıdır. Kış ve açlık riski artırır; meclis evde karantina uygulayabilir.
- **İnceleme:** `Sim::person_detail(id)` mevcut kişiler için `Option<PersonDetail>` döndürür. `Sim::town_stats()` olay sayaçlarını, kasa ve yönetim durumunu verir. İkisi de Serde uyumludur. Anlık görüntüde süreli balonlar, oy ve hırsızlık faaliyetleri ile son 40 kronik satırı yer alır. CSV'de sayaçlar yıllık fark, diğer ölçümler yıl sonu değeridir; hile oranının paydası tüm pazar işlemleridir.

## Koşu ve doğrulama

```sh
export PATH=$HOME/.cargo/bin:$PATH
export CARGO_TARGET_DIR=target-law
cargo test -p kb-core --offline
cargo test --release -p kb-core --offline iki_yuz_kiside_tik_hizi -- --nocapture
cargo test --release -p kb-core --offline yuz_elli_yil_uc_tohum -- --ignored --nocapture
cargo run --release -p kb-core --offline --example run -- --seed 1 --years 100
```

### 100 yıllık koşular

| Tohum | Günlük nüfus aralığı → son | Hile oranı / yakalanan | Borç / temerrüt | Hırsızlık / yakalanan | Yardım | Muhtar değişimi | Vaka / ölüm |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 68–179 → 163 | %6,17 / 815 | 284 / 272 | 13 / 9 | 2034 | 19 | 2814 / 15 |
| 29 | 68–166 → 152 | %6,02 / 701 | 252 / 245 | 69 / 42 | 1833 | 41 | 3078 / 11 |
| 42 | 68–177 → 165 | %6,71 / 870 | 305 / 295 | 29 / 19 | 1498 | 41 | 2004 / 12 |

Üçünde de 100 seçim yapıldı ve toplam akçe korundu. Son 25 yılda yıllık hile oranları tohuma göre yaklaşık %0,5–14,2 arasında değişti; tek bir orana oturmadı. Günlük stok dipleri ormanda %61–65, gölde %53–54; çöküş olmadı. Meclis üç koşuda da göl kotası koyup kaldırdı; tohum 42'de üç ihlal cezalandırıldı. 6000 günün 287–431'inde en az bir hasta vardı; dalga zirveleri 134–149 eşzamanlı hastaya çıktı. Vaka sayısı yeniden hastalanmaları da içerir. Borçların büyük çoğunluğunun temerrüde düşmesi ve bazı hastalık dalgalarının çok geniş yayılması modelin denge sınırlamalarıdır.

Tohum 42'de Onur Yıldız'ın tanıklığıyla Yusuf Erdoğan üç gün hapis aldı; 100. yılın baharında Muhtar İpek Bal'ın kasadan 13,60 akçe aldığı ortaya çıktı. 200 kişilik beş günlük release ölçümü, önbellek ısınması dahil yaklaşık 0,004 ms/tik (hedef <0,05 ms/tik).

## Denge turu

Faz 1 + Faz 3 sonrası 100 yıllık koşuda görülen sekiz denge/hata başlığı düzeltildi (`types.rs` hariç). Boşanma yasası eklenmedi; evlilik ömürlüktür, bağ yalnız ölüm ve kalıcı sürgünle biter (sürgün kroniğe yazılır).

- **Tek eşlilik:** Evlilikler artık haftalık turda anında işlenir; aynı çağrıda iki kadın aynı erkeği seçemez. Doğum, babanın hâlâ anneye bağlı olmasını ister. Kronik satırları kimlik numarası taşır (`Ad [#id] ile Ad [#id] evlendi`), denetim kolaylaşır.
- **Akraba evliliği:** Kurucu çiftler dışında herkese soy kaydı (`pedigree`) tutulur; kardeş, ebeveyn–çocuk ve birinci derece kuzen evliliği ebeveyn ağacından engellenir. Evlilik kaydı soyadı değişiminden önce yazılır, yani kronikte evlilik öncesi adlar yer alır.
- **Kamu kasası:** Kasa büyüdükçe vergi baskısı seçmen ve aday vaatlerine yansır. Kamu işleri (yol, kuyu, fener, şenlik) en ucuz değil en muhtaç ustaya ücretle yaptırılır; muhtara yıllık maaş, işsize ücretli kamu bakımı, boş tarlada ücretli ırgatlık vardır. Kasa yarıya indi, para dolaşımda kaldı. Kamu kadro ücreti sabit değildir: kasabanın yıllık ölçülen iş günü değerine (birincil işlerin çıktısının piyasa değeri ÷ iş günü) bağlıdır; öğretmen 1,5×, kâtip 1,4×, bekçi 1×, şifacı 0,5× + hasta ücreti, imam bağış havuzundan en çok 1×.
- **Açlık:** Hane içi rasyon zaten orantılıydı; üstüne meclis kararına bağlı ambar yardımı (açlık şiddetine ve stok fazlasına duyarlı, kamu parasıyla üreticiden alım), yoksul ücreti ve kamu/ırgat işleri eklendi. Stok fazlası fiyatı referans üzerinden aşağı çeker; ekmek/un çürümesi hızlandı. Yüz elli yılda tohum başına 31–47 açlık ölümü kaldı.
- **Salgın:** Hasta sayılmıyor, evde istirahat ediyor (sabah işe çıkmıyor); bulaşma temas süresi × yakınlık üsteldir (gece evi > meyhane > gündüz evi > açık hava). İyileşen iki yıl bağışıklıdır, karantina yalnız ilk belirtide başlar. Dış giriş yalnız kalabalık pazar günlerine ve seyrek kış pazarı olayına bağlıdır.
- **Borç:** Ödeme gücüne göre tutar, teminat, temerrüt hafızası ve düşük güvene ret vardır; faiz riske göre artar. Teminat başarılı kapanışta iade, temerrütte veren giderir. Temerrüt oranı %0–14 bandında kendiliğinden durur.
- **Göç:** Çıkış açlık + borç + düşük desteğe, giriş boş ev + yiyecek + ücrete bağlıdır; iki yön de işler. Gelen ailenin genomu kasaba dışı çekilir.
- **Miras:** Ölenin payı hanede kalmaz; çocuklara, yoksa eşe bölünür. Gini zorlamasız 0,73–0,75 bandına indi.

### 150 yıllık koşular (3 tohum, `yuz_elli_yil_uc_tohum`)

| Tohum | Nüfus aralığı → son | Servet seyri (0/50/100/150. yıl) | Gini | Kasa (akçe) | Açlık ölümü | Borç / temerrüt | Yıllık vaka (sakin yıl / zirve / ciddi) | Göç giriş/çıkış | Hile | Muhtar değişimi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 68–138 → 129 | 107,9 → 56,7 → 70,0 → 63,1 | 0,729 | 594 | 47 | 16 / 2 | 3,5 (128 / 57 / 7) | 6 / 59 | %4,24 | 54 |
| 7 | 68–140 → 137 | 108,5 → 59,0 → 69,5 → 58,9 | 0,747 | 713 | 35 | 28 / 4 | 2,0 (135 / 45 / 5) | 25 / 138 | %1,98 | 50 |
| 29 | 68–139 → 125 | 107,9 → 62,5 → 64,1 → 64,5 | 0,749 | 671 | 31 | 2 / 0 | 1,9 (138 / 52 / 3) | 24 / 101 | %4,02 | 39 |

Üç koşuda da 150 seçim yapıldı, toplam akçe her yıl korundu. Yeni birim testleri: `ayni_es_ikinci_kez_secilmez`, `ayri_hanelerde_yakin_akraba_evlenemez` (üç ayrı yakınlık derecesi), uzun koşuda para korunumu ve `serious_outbreaks` sayacı. Belirlenimcilik (`uc_gun_belirlenimci`) ve performans (`iki_yuz_kiside_tik_hizi`, ~0,005 ms/tik) yeşil.

## Parça 1 — İnsan Derinliği (Genom 12 + Dinamik Kişilik + 11 İhtiyaç)

- **12 gen (`person.rs`):** Mevcut 7 gene `curiosity`, `ambition`, `agreeableness`, `devotion` ve salt biyolojik `constitution` (bünye) eklendi. Kalıtım yalnız ebeveyn genomlarından poligenik Mendel ayrışmasıyla yapılır (Lamarck yok); kurucu/göçmen dağılımları çan biçimlidir ve eksenler uçlara (0/1) kilitlenmez.
- **11 eksenli dinamik kişilik (`sim/personality.rs`):** Tüm karar yasaları artık `genome` değil `personality` okur (`constitution` hariç). Haftalık kayma (`day % 7 == 0`) Jacobi çift tamponludur ve sıfır `Rng` tüketir: homeostaz ($\alpha_h=0{,}010$), güvene bağlı eş benzeşmesi ($\alpha_s=0{,}012$), en yakın 5 arkadaş etkisi $F_i$ ($\alpha_f=0{,}004$; 18 yaş altında aynı evdeki ebeveynler dâhil), yaşlanma kayması ve $\pm 0{,}30$ elastik genom çapası. Anlık travma/deneyim şokları (`ShockKind`) yaş plastikliği $\pi(\text{age})$ ile ölçeklenir ve `PersonDetail.personality_shocks`'ta kronik dilinde saklanır.
- **11 ihtiyaç (`sim/laws/needs.rs`):** Mevcut 5 ihtiyaca `status`, `belonging`, `safety`, `meaning`, `fun` ve `hygiene` eklendi. `Temple` (`Activity::Praying`) ve `Graveyard`/`Temple` (`Activity::Mourning`) aktif; `fun < 0,25` tükenmişlik (verim `-15%`) üretir; `hygiene` ve `constitution` doğrudan bulaşma duyarlılığına (`health.rs`) bağlıdır.
- **Kimse saf tip değildir:** Eksik tartı ve yardım kararları çoklu kişilik ekseni + ilişki (güven, akrabalık, iyilik hafızası) + anlık durumdan (açlık, kış darlığı, itibar) doğar; 150 yıllık üç tohumda her zaman hile yapan satıcı sayısı `0`, karışık satıcıların dürüst işlem oranı `%93,5–97,6`'dır.
- **Bot API v1 uyumu:** `WbIo` (736 B) ABI'si değişmedi; `io.genome[0..7]` artık `personality.bot_values()` üzerinden doldurulur.
- **150 yıllık ölçüm (3 tohum, `docs/neon/P1_RAPOR.md`):** `kisilik_sapma` `0,151–0,159`, `|p-g|` `0,051–0,053`, `es_benzesme_orani` `%35,3–36,4`, 6 yeni ihtiyaç `0,49–0,71` bandında, 200 kişilik tik hızı `0,00465 ms/tik`.

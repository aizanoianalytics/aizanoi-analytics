# Kasaba Arena v2 — doğrulama özeti

Bu paket, 17 Aralık 2026 yerel çalışmasının adayıdır. **Canlı Hetzner'a kurulmadı, gerçek alan adında 16× denenmedi.** Üretim için `KURULUM.md` izlenmeli; aşağıdaki sonuçlar yerel sentetik kasaba ve statik olarak sunulan aday içindir.

## Geçen kontroller

- **Rust birim/odak testleri:** `cargo test --locked --offline -p kb-core --lib -- ecology:: story:: admin::` sonuçları 16 geçti. Ayrıca yeni göç/geri dönüş ve karakter/arazi hikâyesi testleriyle toplam 6 seçili test geçti (`admin_immigrant_uses_real_person_ids_home_cash_and_genome`, `admin_weather_expires_and_restores_natural_climate`, `story::tests::character_story_from_authentic_events`, `story::tests::landrenewal_story_from_authentic_events`, `story::tests::no_synthetic_unrelated_character_or_landrenewal`, `economy::tests::toprak_duyarliligi_kurakta_yorulur_yagisli_toparlanir`). `kb-run` admin köprüsü testleri 2/2 geçti (geçersiz kimlik, yanlış jeton).
- **Değişiklik öncesi taban:** izole `candidate` tabanında `cargo test --locked --offline -p kb-core -p kb-run -p kb-view --lib --bins` komutu 0 çıkış kodu verdi; son paket `kb-view` testinde 44/44 geçti. Birleşik son sürümün tüm uzun simülasyon testleri yeniden koşturulmadı.
- **HTTP API:** `python -B -m unittest discover -s ops/kasaba -p 'test_*.py' -q` → 19 test geçti. Yanlış parola, oturumsuz yazma, yanlış Origin, CSRF başlığı, istek boyutu/şema ve GET state ETag/304 kapsandı. State yanıtı gzip bayt gövdesi olarak `application/octet-stream` ve `Content-Encoding` olmadan verilir (çift açma hatası düzeltildi).
- **Gerçek Chrome kabul testi (son aday):** `stage-qa-final` çalıştırması iki ayrı Chrome oturumunda aynı tohumlu kasabayı açtı; admin panelinden kar komutu gerçek API'ye gönderildi, sonuç kalıcı kayıtta `Snow` göründü; üç kişilik aile, özel genom, aynı hane ve çocuk-ebeveyn bağları doğrulandı; iki istemcide ETag koşullu istekleri, yetkisiz/yabancı Origin reddi, yenilemede ilerlememeyi geri sarma, boş olmayan tuval ve sayfa JavaScript hatası olmaması geçti (`PASS`). Test betiği `stage-and-test.py` + `acceptance.py` yerel sentetik kayıtla çalıştı; canlı veri kullanılmadı.
- **Yeniden başlatma ve tekilleştirme (son aday):** aynı testte gerçek `kb-run` süreci durduruldu, aynı uygulanmış komut kimliği yeniden teslim edildi ve yeniden açılışta kayıt sürerken ikinci bir aile oluşturulmadı (`PASS real restart`).
- **İzleyici etkileşim testi (birleşme öncesi ilk izleyici adayı):** iki yakınlaştırma adımı görüntü farkıyla, sıralama paneli tıklaması, büyük kronik panelinde fare ile aşağı-yukarı sürükleme geçti (piksel farkları sırasıyla ~8,8 / 8,0; ~20,7; ~31,3 / 30,3). Bu kod birleşik adaya taşındı; son build'de kullanıcı sürüklemesinin tekrar çalıştırılması bu turda yapılmadı.
- **Sunum:** `stage-qa-final/desktop.png` ve `mobile-landscape.png` gerçek Chrome çıktısıdır. Önceki son ekran görüntüsünde ortak sunucu 16× gösterilirken hız düğmesi yanlışlıkla 1×'i işaretliyordu; web izlemede 16× vurgulanacak ve yerel hız değiştirme yolları kilitlenecek şekilde düzeltildi. Son derlemenin ekran kontrolünde 16× tek aktif düğmeydi.

## Bilinen sınırlar / yapılması gerekenler

- Gerçek Hetzner Linux'ta `kb-run` 24 saat 16× çalıştırılmadı; sunucu yükü, swap, tıklama gecikmesi ve disk/kronik büyümesi ölçülmedi. 2 vCPU/3,7 GiB Hetzner bu yük için aday, doğrulanmış garanti değil.
- Nginx/zamanlayıcı/servis kurulumu gerçek makinede uygulanmadı. API loopback proxy testi yerel Python aracıyla yapıldı; TLS, hatalı Nginx header/MIME/redirect davranışları canlıda doğrulanmalı.
- 16×, dünya kapsamında sunucuda sabittir; web hız düğmeleri görüntü olarak 16×'i gösterir. Tarayıcı bağımsız oynanış/role alma sunucu izlemede devre dışıdır.
- Yeni `Character` ve `LandRenewal` öyküleri yalnız mevcut kronik olaylarından türetilir; bunların uzun nesillerdeki örnek çeşitliliği istatistiksel olarak ölçülmedi. Görsel ekoloji aşınmasının birim testleri var, uzun bir oyunda kullanıcı ölçekli gözlem yapılmadı.
- **Paketlenen Linux çalıştırıcı:** sunucu için `x86_64-unknown-linux-musl` hedefli statik `kb-run` ELF dosyası bu Windows makinede çapraz derlendi (60.031.984 bayt; SHA-256 `7cc46ecb953a3c910e50d9f2c9888d953f7120edc53b03509b86df183a0ea8e4`). Bu ELF bu makinede **çalıştırılıp test edilemedi**; sunucuda `--help` ve gerçek 16× kabul testi yapılmalı. Çalışmazsa `KURULUM.md`'deki kaynak derleme adımı uygulanır.
- **Hiçbir yapı/üretim kodu Hetzner'a gönderilmedi.** `SHA256SUMS` kendi paketindeki dosyaların özetlerini listeler; harici bir yayın imzası değildir.

---

# Claude denetimi ve tamamlama (17 Aralık 2026, ikinci tur)

Hermes adayı (`Kasaba-Arena-v2-20261217.zip`) madde madde denetlendi; eksikler tamamlandı. **Bu tur da canlıya kurulmadı.**

## Bulunan eksikler → yapılanlar

| # | İstek | Hermes durumu | Bu turda |
|---|---|---|---|
| 1 | Karakter seçip yönetme kalksın | Yapılmış | Dokunulmadı |
| 2 | Admin + şifre ile hava | Yapılmış, ama girilen °C değeri doğrudan "anomali" sayılıyordu (ör. 38 °C → +38 derece sapma) | Sıcaklık artık mevsim normaline göre sapmaya çevrilir (`admin::temperature_anomaly`); panelde hazır düğmeler: Yağmur, Fırtına, Kar, Sıcak dalgası, Dondurucu soğuk, Kuraklık, Sis |
| 3 | Göçmen kişi/aile | Yapılmış | Dokunulmadı (kabul testi geçti) |
| 4 | Daha çok yakınlaştırma basamağı | Genel görünümden 2×'e tek adımda büyük sıçrama vardı | Canlı izlemede 11 tekdüze basamak (genel harita, 1×, 1,5×, 2×…12×); ara basamaklar tuval çarpanıyla, arayüz boyu sabit kalır |
| 5 | Kronik kaydırma çubuğu | Kod vardı, son derlemede denenmemişti | Gerçek Chrome'da çubuk sürükleme + tekerlek denendi, çalışıyor |
| 6 | Orman/arazi bozulması görünsün, doğa hassas | Haritada tek bir genel değer tüm karolara aynı uygulanıyordu (görsel süs) | Karo başına durum: kesim kasabaya en yakın ormandan başlar (kütük/açıklık), mera kasaba yakınında aşınır, **her hanenin tarlası kendi toprak yorgunluğunu taşır** (ekim yorar, nadas/kış/gübre onarır, verimi düşürür). Oduncular yakın orman bitince uzağa gider |
| 7 | Yeni olay örgüleri | 2 tür eklenmiş, "Karakter" hikâyesi çok sık tetikleniyordu | Yeni kronik türleri: **Öksüz**, **İkinci bahar** (dul/boşanmış yeniden evlenir), **Kan davası** (tekrarlayan düşmanlık/şiddet). Hepsi gerçek kronik olaylarından süzülür; "Karakter" en az iki önemli olay şartına bağlandı |
| 8 | Görünüm iyileştirme | Kısmen | Bina/hayvan kartları, harita doğa katmanı, ara zoom |
| 9 | En'ler listeleri | Yapılmış (servet, mutluluk vb.) | İtibar ve çocuk sayısı ölçütleri eklendi (kişi + hane) |
| 10 | Sitede hep 16× akış | Sunucu 16× ama tarayıcı günde bir checkpoint alıp ~15 sn'de bir **atlıyordu** (slayt gibi) | Tarayıcı aynı deterministik simi yerelde 16× yürütür, sunucu checkpoint'ini benimseyip kendi saatine kadar yeniden yürür; akış kesintisiz. Belirlenimcilik testi: `kb-run/tests/mirror.rs` |
| 11 | Binaya tıkla → sahip/çalışan | **Yoktu** | Bina kartı: tapu sahibi, parsel, oturanlar, hane kesesi, ev düzeyi, tarla ürün/toprak, çalışanlar, muhtar + kasaba kesesi, şu an içeridekiler; isimlere tıklayınca kişiye gider |
| 12 | Hayvana tıkla → bilgi | **Yoktu** | Hayvan kartı: tür/ad, sahibi hane (veya kasaba boğası), yaş, cinsiyet, kondisyon, sağlık/hastalık, gebelik, süt, koşum, pazar değeri, sürü |

Ek düzeltmeler: `kb-view` test paketi Hermes adayında **derlenmiyordu** (eksik fonksiyon/içe aktarma); düzeltildi. İki yanlış sınır değerli test (kütük oranı, imleç toleransı) gerçek davranışa göre düzeltildi.

## Testler (bu tur, son kod)

- `cargo test --release --no-fail-fast -p kb-core -p kb-run -p kb-view`: kb-core **141 geçti** (2 yoksayılı uzun test), kb-run 7+1+1, kb-view **62 geçti**, hata yok.
- `python -B -m unittest discover -s ops/kasaba`: 19 test geçti.
- Gerçek Chrome sahnesi (`stage-and-test.py` + `acceptance.py` + görsel betik): Hermes kabul testi **PASS** (iki istemci, kar, göçmen aile, ETag, yetki/Origin reddi, yeniden başlatma tekilleştirme); 1,2 sn arayla ekran farkı ile akış ölçüldü; 11 zoom basamağı ekran görüntüsü; bina kartı tıklaması; kronik çubuğu sürükleme (fark 20,0) ve tekerlek (9,7). Sayfa JS hatası yok.
- 10 yıllık sim karşılaştırması: nüfus seyri Hermes tabanıyla aynı bantta (10. yıl düşüşü tabanda da var, toprak değişikliğinden değil); toprak yorgunluğu haneler arasında 0–0,35 dağıldı.

## Linux çalıştırıcı (yeniden derlendi)

`bin/kb-run`: `x86_64-unknown-linux-musl`, 60.542.752 bayt, SHA-256 `ed3b32a4e8c1fc859cce7ed6fa62135da0572f3c9b09551d42b357edc82da1c6` (üçüncü tur sonrası). Bu makinede çalıştırılamadı (WSL yok); sunucuda `--help` ve 16× kabul testi gerekir.

## Kayıt uyumu

Yeni alan `Household::soil_fatigue` `serde(default)` ile eklendi; eski checkpoint'ler 0 yorgunlukla açılır. Sim çekirdeği değiştiği için canlıdaki mevcut dünya yeni sürümle devam ettirildiğinde olayların akışı eski sürümden ayrışır (beklenen).

---

# Üçüncü tur: zekâ, göç formu, birim düzeltmeleri (17 Aralık 2026)

- **Kişi kartında zekâ:** başlıkta `IQ` puanı; Kişilik sekmesinde "Zekâ" satırı (üst çubuk doğuştan genom, alt çubuk çocuklukta gelişmiş etkin değer). IQ, **kasaba içi** ölçektir: yaşayanların etkin zekâsı ortalama 100, sapma 15 olacak biçimde ölçeklenir (`Sim::town_iq`); gerçek bir IQ testi değildir. Etkin zekâ simde 0,98 ile sınırlı olduğundan genomu 1,0 verilen kişide "genomdan −0,02" görünür.
- **Sıralamada Zekâ ölçütü:** kişi ve hane (hane = üyelerin ortalaması).
- **Sıralama servet birimi hatası (Hermes'ten kalma):** liste servetleri eski 100 kuruşluk birimde gösterip "akçe" yazıyordu (10 kat küçük). Kartlardaki gibi akçeye çevrildi.
- **Göç formu:** para alanı artık **akçe** (1 akçe = 10 kuruş). Panelde dış dünya kasası gösterilir, alanın üst sınırı kasaya bağlanır, aşılırsa form göndermez; sunucu da aynı sınırı uygular. Kasa başlangıçta 20.000 akçe (tipik hane ~4.500 akçe, kişi kesesi ~1.000–1.400 akçe). Genom kaydırıcılarının üst üste binen yerleşimi düzeltildi.
- **Özel soyad:** hazır soyad listesinde olmayan bir hane adı (ör. "Deha") önceden rastgele mevcut bir soyada (ör. "Sezer") dönüşüyordu. Artık yeni soyad olarak kaydedilir; hane adı, aile defteri ve o soyda doğan çocuklar bu soyadı taşır, kayıt gidiş-dönüşünde korunur (`custom_surnames`, `serde(default)`).

Testler: `cargo test --release --no-fail-fast -p kb-core -p kb-run -p kb-view` → kb-core 143, kb-run 7+1+1, kb-view 63, hata yok (yeni: `kasaba_iq_ortalamasi_100_ve_zekaya_gore_sirali`, `zeka_siralamasi_kisi_ve_hane_ortalamasi`, `admin_ozel_soyad_hane_adinda_ve_yeni_doganda_kalir`). API 19/19. Gerçek Chrome sahnesi: Hermes kabul testi + yeniden başlatma PASS, JS hatası yok. Ayrıca Chrome'da şifreyle girilip kasanın tamamıyla (20.000 akçe) ve zekâ 1,0 ile "Kerem Deha" eklendi: sunucu "Uygulandı" dedi; kasayı aşan değer tarayıcıda reddedildi; sıralamada Zekâ 1. (IQ 138) ve Servet 1. (19.937 akçe), kartta "Deha hanesi · IQ 138" görüldü.

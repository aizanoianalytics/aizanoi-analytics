# Kasaba Arena v2 — sunucu ajanı kurulum notu

Amaç: mevcut `https://aizanoianalytics.com/arcade/kasaba-arena/` rotasını **tek ortak, 16× akan kasabaya** geçirmek. Bu paket canlıya otomatik yükleme yapmaz; yayın öncesi kullanıcı onayı ve mevcut yapılandırmanın yedeği gerekir.

## Pakette ne var

- `bin/kb-run` (pakette varsa): Linux x86_64, statik/musl çalıştırıcı. Yoksa sunucuda paket kökünde `cargo build --locked --release -p kb-run` çalıştır.
- `frontend/arcade/kasaba-arena/`: statik oyun çıktısı; beş temel dosya birlikte taşınır. `index.html` şablon içine yapıştırılmaz.
- `crates/` ve `Cargo.*`: kaynak ve kilitli bağımlılıklar; Rust toolchain yalnız Linux çalıştırıcı derlemek için gerekir.
- `ops/kasaba/service.py`: stdlib Python 3 HTTP API, yalnız loopback. `ops/kasaba/DEPLOY.md` güvenlik/geri dönüş notudur.
- `ops/kasaba/systemd/`: iki servis örneği. Yolları sunucu gerçeğine göre düzenle.
- `VERIFICATION.md`, `SHA256SUMS`: yerel kanıt özeti ve dosya özetleri. Önce `sha256sum -c SHA256SUMS`; hata varsa dur.

## Kurulum sırası

1. **Yedek/envanter:** mevcut Arcade rota dosyaları, Nginx yapılandırması, varsa eski kayıt/komut dizinleri. Diğer Arcade oyunlarına, sitedeki başka rotalara, DNS'e, Hermes'e ve cron'lara dokunma. Önce aynı origin üzerinde farklı bir hazırlık URL'si/portu ile dene; gerçek kullanıcı kasabasında admin denemesi yapma.
2. **Dosyalar:** paketi ayrı bir hazırlık dizinine aç. Statik frontend'i `/arcade/kasaba-arena/` altına al; sunucu adında `.wasm` için `application/wasm`, JS/CSS doğru MIME, eğik çizgili URL yönlendirmesi, eksik dosyada gerçek 404, rota CSP'sinde `script-src 'self' 'wasm-unsafe-eval'` ve `connect-src 'self'` olsun. Global CSP'yi gevşetme. Eski yol varsa eski statik dosyaları geri dönüş için sakla.
3. **Çalışma dizini:** `/srv/kasaba/world` ve `/srv/kasaba/commands` ayrı, yazılabilir, web kökü dışında; sırlar `/etc/kasaba/` ve yalnız servis kullanıcısına okunur. Dünya dizinini açan tek `kb-run` süreci olmalı. Parolayı güvenli yerel etkileşimde `python3 ops/kasaba/service.py hash-password /etc/kasaba/admin.pass` ile seç (parolayı sohbete/loga/komut satırına yazma). Rastgele token'ı `openssl rand -base64 32` benzeri güvenli yolla `/etc/kasaba/admin.token` dosyasına yaz; iki sürece 0600 okuyabilsin. Bu dosyaları pakete alma.
4. **İlk açılış:** temiz bir dünya diziniyle `kb-run --seed 7843282 --dir /srv/kasaba/world --realtime 16 --serve-dir /srv/kasaba/commands --admin-token-file /etc/kasaba/admin.token` çalıştır. Başka bir seed'i elle dünya dizinine karıştırma; `--dir` boşsa ilk durum ilk kayıtla oluşur. Mevcut sürümü koruyacaksan aynı sürüm/checkpoint dosyasını kullan, farklı sürümün üzerine yazma.
5. **API servisi:** `service.py --port 8642 --checkpoint /srv/kasaba/world/auto.ckpt.gz --serve-dir /srv/kasaba/commands --password-file /etc/kasaba/admin.pass --token-file /etc/kasaba/admin.token --origin https://aizanoianalytics.com --cookie-secure`. Yalnız 127.0.0.1 dinler. TLS'i Nginx sonlandırır. Örnek unit'lerde `User=kasaba`, `NoNewPrivileges`, `ProtectSystem=strict`, `ReadWritePaths` sıkılaştırması vardır; `ReadOnlyPaths`/dizin sahipliğini kendi kurulumunda doğrula.
6. **Nginx:** yalnız `/arcade/kasaba-arena/api/` için kapsamlı proxy. `proxy_pass http://127.0.0.1:8642;` (sonda eğik çizgi YOK, URI'yi olduğu gibi geçmeli), `client_max_body_size 16k`. Origin başlığını silme/sahte değiştirme; mevcut site geneli başlıkları koru. `nginx -t` yapmadan reload etme.
7. **Doğrulama (gerçek URL):** iki farklı gerçek tarayıcıda aynı dünyayı aç; **Yönetim** → parola → kar ver, iki tarayıcıda da görüldüğünü gör; bir test dünyasında aile oluştur, sayaç/para/genomu doğrula; sayfayı yenileyince aynı dünya devam etmeli. Yetkisiz POST, yanlış parola ve yanlış Origin reddedilmeli; HTTP başlıklarında `application/wasm`, API'de no-store/ETag, rotada CSP doğru olmalı. Var olan Arcade sayfalarını bu değişiklikten sonra tekrar aç.
8. **Dayanıklılık:** 16×'te 24 saat izle; API state gecikmesi, tik ilerlemesi, RAM/swap, `auto.ckpt.gz` ve yıllık/kronik dosya büyümesi, disk boş alan. Disk dolar veya kayıt yazılamazsa süreç durur; sessizce farklı bir kasaba başlatma. Yedek almadan eski dosya silme.

## Geri dönüş

Sorunda yeni statik paketi eski sürümle değiştir, `kasaba-api`/`kasaba-world` servislerini durdur, eklenen Nginx location'ını kaldır, `nginx -t` sonrası reload et. Eski oyun statik ve tarayıcı-yerel çalışmaya devam eder. Yeni dünya kayıtlarını silmeyin; ileride inceleme/geri yükleme için ayırın.

**Sınır:** Bu paket yerel ajan tarafından doğrulanmıştır; gerçek Hetzner saat/gün testi ve Nginx'e gerçek kurulum henüz yapılmadı. Sunucu tarafında bu adımları uygulamadan ve iki tarayıcılı canlı prova geçmeden 64×'e ya da farklı bir seed'e geçme.

# Kasaba Arena — Hetzner hazırlık ve geri dönüş

Bu bir hazırlık kılavuzu; canlıya geçiş veya servis durdurma onayı değildir. Önce paketin kökünde `sha256sum -c SHA256SUMS` çalıştır. Paket kaynak ve statik web çıktısı içerir; Windows `.exe`, canlı kasaba kaydı ve parola içermez.

## Hazırlık

- Mevcut Arcade rotasını, yapılandırmasını ve varsa kasaba kayıtlarını yedekle. Birincil rota yerine ayrı hazırlık origin'i ve süreç kullan. Bu işlemler diğer Arcade oyunlarına, DNS'e, Hermes'e ya da site geneli CSP'ye dokunmaz.
- Rust Linux'ta kuruluysa paket kökünde `cargo build --locked --release -p kb-run`. Python API stdlib ile çalışır; pip paketi gerekmez. Kanonik web paketi `frontend/arcade/kasaba-arena/` dizinidir (eski `web/` klasörü kullanılmaz); bu dizini `/arcade/kasaba-arena/` altında aynı beş temel dosya ve mevcut ek dosyalarıyla birlikte taşı. Release WASM sembolleri temizlenmiş ve boyut odaklı derlenir (`kb-view.wasm` hedefi `< 8 MB`); üst/alt araç çubuğunda `K` / **Kip** düğmesi ile harita merceği (Servet, Ruh hâli, Sağlık, İtibar, Soy) açılır. `application/wasm` MIME, kapsamlı 404, eğik çizgi yönlendirmesi ve rota CSP'si test edilmeli.
- Paket içinde güncel Linux `bin/kb-run` yoksa (ör. Windows'ta musl linker bulunmadığı için eski binary arşivlendiyse) sunucuda paket kökünden `cargo build --locked --release -p kb-run` çalıştırıp `target/release/kb-run` dosyasını kullan.
- İşletim sistemi düzeyinde yalnız bu kasabaya ayrılmış, ayrıcalıksız bir servis kullanıcısı kullan. Dünya kayıt dizini, bekleyen komutlar, Rust binary ve sır dosyaları web kökünde bulunmamalı. Bir kayıt dizinini başlatan **tek** `kb-run` süreci olmalı.
- Yalnız örnek konumlar: `/srv/kasaba/world`, `/srv/kasaba/commands`, `/etc/kasaba/admin.pass`, `/etc/kasaba/admin.token`. Kayıt ve komut dizinlerini servis kullanıcısına aç; sır dosyalarını yalnız gereken süreç hesabı okuyabilsin. Parolayı yerel güvenli etkileşimde seç; chat, terminal argümanı, commit, statik içerik veya sıradan günlükte gösterme. API'nin `hash-password` modu özeti stdin'den alıp dosyaya yazar. Paylaşılan runner token, parola değildir; sunucuda güvenli rastgele üret, iki süreç aynı dosyayı okusun, hiçbir komut zarfını web'e açma.

## Ayrı staging servisleri

```sh
/path/to/kb-run --seed 7843282 --dir /srv/kasaba/world --realtime 16 \
  --serve-dir /srv/kasaba/commands --admin-token-file /etc/kasaba/admin.token

python3 /path/to/ops/kasaba/service.py --port 8642 \
  --checkpoint /srv/kasaba/world/auto.ckpt.gz \
  --serve-dir /srv/kasaba/commands --password-file /etc/kasaba/admin.pass \
  --token-file /etc/kasaba/admin.token --origin https://STAGING_HOST --cookie-secure
```

`https://STAGING_HOST` örneğini port dahil gerçek TLS origin'i ile değiştir; yol ve son eğik çizgi ekleme. Python yalnız `127.0.0.1` dinler. Parola yokken admin kapalı kalabilir. Linux servislerinin çalışma dizinleri, sahiplikleri ve otomatik yeniden başlatma davranışı ayrıca ayarlanıp test edilmeli. İlk kayıt oluşturulana kadar web durumu bekleyebilir.

## Nginx — mevcut virtual host'a yalnız kapsamlı ek

```nginx
location ^~ /arcade/kasaba-arena/api/ {
    proxy_pass http://127.0.0.1:8642;
    proxy_set_header Host $host;
    client_max_body_size 16k;
}
```

`proxy_pass` sonunda eğik çizgi yok: tam URI Python'a geçmeli. Admin `Origin` başlığı olduğu gibi geçmeli. Sayfanın CSP'sinde yalnız Kasaba rotasına `script-src 'self' 'wasm-unsafe-eval'` ve `connect-src 'self'` gibi mevcut paket gereksinimlerini denetle; `unsafe-eval`, yeni websocket izni veya site genelinde gevşetme gerekmez. Nginx başlık kalıtımını koru; ikinci CSP eskisini iptal etmez. API, kayıp dosya veya yanlış `.wasm` için SPA HTML'sine düşmemeli. Mevcut statik ve reverse proxy kurallarını değiştirmeden önce `nginx -t`.

## Kontrol ve geri dönüş

- İki ayrı tarayıcıda aynı anda aynı tohum ve dünya zamanı; yenilemede farklı kasaba açılmaması. Yönetim kapalı/yanlış parola/yanlış origin denemeleri reddedilmeli. Yerel ayar ve gerçek statik rota ayrımını denetle.
- Hazırlıkta ayrı sentetik kasabada yağmur/kar ve geçerli göç komutu; komut durumu `applied` ise gerçek yeni checkpoint'te görünmeli. Süreç yeniden başlayınca kayıt ve komutun tekilleştirilmesi doğrulanmalı. Mevcut gerçek dünyada prova amacıyla göçmen veya hava yazma.
- 16× hızda 24 saat hazırlık: tik zamanı, RAM, swap giriş/çıkışı, disk ve checkpoint boyutu; API'nin tazeliği. Günlük, yıl arşivi ve kronik dosyaları silmeden önce ayrı yedek al. Aynı çalışma dizinine birden fazla writer açma.
- Canlıya geçişte eski statik rota ve servis ayarlarını sakla. Bir sorun olursa yalnız Kasaba rotasını eski statik pakete döndür; yeni dünyayı önce durdur ve kayıt/komut klasörlerini yedekle. Canlı siteye, DNS'e veya üretim kayıtlarına geçmeden kullanıcıdan açık onay al.

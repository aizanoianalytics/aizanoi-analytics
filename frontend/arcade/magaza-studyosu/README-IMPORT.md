# Mağaza Stüdyosu — Sunucu Import Rehberi (`/arcade/magaza-studyosu/`)

**Aizanoi Mağaza Stüdyosu** tamamen istemci tarafında çalışan, sıfır bağımlılıklı, sıfır derlemeli (pure ES modules + Canvas 2D) statik bir web uygulamasıdır. Arka uç servisi, veritabanı veya Python/Rust süreci gerektirmez.

## 1. Paket İçeriği (`magaza-studyosu-2026-12-20.zip`)
Yalnızca çalışma zamanı dosyaları içerir (`exports/`, `video/`, `tests/`, `tools/`, `docs/`, `.git/` **dışarıda** bırakılmıştır):
- `index.html`
- `data/kalibrasyon.js`, `data/kalibrasyon.json`
- `engine/*.js`
- `ui/*`
- `VERIFICATION.md`
- `README-IMPORT.md`
- `SHA256SUMS`

## 2. Doğrulama ve Yedekleme
```sh
mkdir -p /tmp/magaza-import
unzip magaza-studyosu-2026-12-20.zip -d /tmp/magaza-import
cd /tmp/magaza-import
sha256sum -c SHA256SUMS
```
Varsa mevcut `/arcade/magaza-studyosu/` dizinini yedekleyin (eski dosyaları silmeden tarihli yedek klasörüne taşıyın).

## 3. Statik Yayın (Sıfır Kesinti)
```sh
# Örnek web kökü: /var/www/arcade/magaza-studyosu/
sudo mkdir -p /var/www/arcade/magaza-studyosu.next
sudo rsync -a --delete \
  --exclude='SHA256SUMS' \
  /tmp/magaza-import/ /var/www/arcade/magaza-studyosu.next/
sudo chmod -R a+rX /var/www/arcade/magaza-studyosu.next
# Doğrulamadan sonra atomik geçiş:
sudo mv /var/www/arcade/magaza-studyosu /var/www/arcade/magaza-studyosu.bak-$(date +%F) 2>/dev/null || true
sudo mv /var/www/arcade/magaza-studyosu.next /var/www/arcade/magaza-studyosu
```

## 4. Nginx Ayarları (Yalnız bu rota için kapsamlı ek)
Diğer Arcade oyunlarına, DNS'e, Hermes'e veya site geneli CSP'ye dokunmayın.

```nginx
location = /arcade/magaza-studyosu {
    return 301 /arcade/magaza-studyosu/;
}

location ^~ /arcade/magaza-studyosu/ {
    alias /var/www/arcade/magaza-studyosu/;
    index index.html;
    try_files $uri $uri/ =404;

    # ES modülleri için doğru MIME (genellikle sistem mime.types'ta vardır)
    default_type application/octet-stream;
    types {
        text/html              html;
        text/css               css;
        application/javascript js mjs;
        application/json       json;
        image/svg+xml          svg;
        image/png              png;
    }

    # Önbellek: HTML kısa/doğrulamalı, statik JS/CSS/JSON orta vadeli
    add_header Cache-Control "no-cache" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self';" always;
}
```
> **Not:** `try_files $uri $uri/ =404;` kullanın; eksik `.js` veya `.json` dosyaları asla SPA `index.html`'ine düşmemelidir. Nginx'i yeniden yüklemeden önce `sudo nginx -t` çalıştırın.

## 5. Yayın Sonrası Kontrol Listesi
- `https://<HOST>/arcade/magaza-studyosu/` HTTP `200`, `Content-Type: text/html`
- `https://<HOST>/arcade/magaza-studyosu/engine/sim.js` HTTP `200`, `application/javascript`
- `https://<HOST>/arcade/magaza-studyosu/data/kalibrasyon.js` HTTP `200`, `application/javascript`
- `https://<HOST>/arcade/magaza-studyosu/olmayan.js` HTTP `404`
- Tarayıcıda açılışta **0 konsol hatası**, **0 sayfa hatası**, **0 CSP ihlali**
- `1280×800` masaüstü ve `390×844` mobilde yatay taşma yok
- 10 sekme, koyu/açık tema, hızlı kayıt (`localStorage`), yardım modalı ve Lab deneyi (**B'yi canlı oyuna uygula**) sorunsuz çalışıyor

## 6. Geri Dönüş (Rollback)
Bir sorun olursa yalnızca bu dizini geri alın:
```sh
sudo mv /var/www/arcade/magaza-studyosu /var/www/arcade/magaza-studyosu.broken
sudo mv /var/www/arcade/magaza-studyosu.bak-<TARIH> /var/www/arcade/magaza-studyosu
```
Diğer servisler ve oyunlar etkilenmez.

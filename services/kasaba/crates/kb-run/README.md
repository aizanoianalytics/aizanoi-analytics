# kb-run — başsız kasaba koşusu

Çizimsiz, uzun süreli simülasyon. İzleyicinin okuduğu checkpoint
düzenini yazar (`saves/<tohum>/`):

- `auto.ckpt.gz` — her oyun günü atomik kayıt (önce geçici dosya, sonra
  yeniden adlandırma; izleyici kapanıp `--resume` ile devam eder)
- `year_NNNN.ckpt.gz` — her oyun yılı
- `stats_<tohum>.csv` — yıllık istatistik satırları
- `chronicle_<tohum>.txt` — tam kronik (gün başlıklarıyla)
- `seen.json` — izleyici kapanışında yazılır, başsız koşu dokunmaz;
  böylece izleyici "ben yokken" özetini çıkarabilir

```sh
export CARGO_TARGET_DIR=target-live
cargo run --locked -p kb-run -- --seed 1 --years 200 --save-every-days 1
```

Aylarca açık kalacak gerçek zamanlı koşu (1× = 6 tik/sn; günlük kayıt
sayesinde kapat-aç güvenli):

```sh
cargo run --locked -p kb-run -- --seed 1 --realtime 1
```

Canlı koşuyu izleme (salt okunur; koşu arka planda sürer):

```sh
cargo run --locked -p kb-view -- --watch saves/1
```

Belirlenimcilik: tohum + adım sayısı aynıysa sonuç bit bit aynıdır;
hız ve kayıt aralığı sonucu değiştirmez (`cargo test -p kb-run`:
kaydet→yükle→N tik, kesintisiz N tik ile birebir eşleşir).

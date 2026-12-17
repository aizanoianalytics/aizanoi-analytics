# kb-view — Kasaba Arenası

Depo kökünde (Bash):

```sh
export CARGO_TARGET_DIR=target-live
cargo build --locked -p kb-view
cargo test --locked -p kb-view
cargo run --locked -p kb-view -- --demo
```

Varsayılan kaynak gerçek simülasyondur (`Sim::new(tohum)`); `--demo`
eski gösterim kasabasını açar.

```sh
cargo run --locked -p kb-view -- --seed 1                 # taze kasaba
cargo run --locked -p kb-view -- --resume                 # son kayıttan devam (saves/1)
cargo run --locked -p kb-view -- --load saves/1/year_0005.ckpt.gz
cargo run --locked -p kb-view -- --watch saves/1          # canlı koşuyu izle (salt okunur)
```

Bayraklar: `--day N`, `--minute 0..1439`, `--zoom 1..6`,
`--center x,y`, `--person ID` / `--follow ID`, `--stats`,
`--screenshot DOSYA.png`, `--director` (otomatik kamera).
`KB_RECORD=klasör;kare;tik_adımı` ile PNG
dizisi kaydedilir (bk. [VIDEO.md](../../docs/VIDEO.md)).
Hızlar simülasyon tikini yönetir (1× = 6 tik/sn; 4×, 16×, 64×; duraklat):
hız sonucu değiştirmez, kare hızından bağımsız sabit tik adımı işler.

- Kişi kartı `Sim::person_detail` ile dolar (aile ve güven adları
  tıklanabilir), `C` tam kroniği açar, `S` istatistik panelini açar.
- Otomatik kayıt her oyun günü `saves/<tohum>/auto.ckpt.gz` altındadır;
  kapanışta son görülen tik işaretlenir, açılışta "sen yokken" özeti çıkar.
- Gerçek simülasyon kareleri: [shots](../../docs/shots/README.md).

## Windows GNU / MinGW

`x86_64-pc-windows-gnu` bağlantısı `cannot find -limm32` ile durursa normal çözüm, `libimm32.a` içeren bir MinGW-w64 sysroot kullanmaktır. Rust'ın bağımsız GNU araç zinciri bu arşivi içermiyorsa aşağıdaki yerel çözümü kullanın. Cargo'nun indirdiği `winapi` import arşivini yalnızca build dizininde `libimm32.a` adıyla kopyalar; sistem dosyası değiştirmez. Depo kökünde çalıştırın:

```sh
export CARGO_TARGET_DIR=target-live
cargo fetch --locked --target x86_64-pc-windows-gnu
set -- "${CARGO_HOME:-$HOME/.cargo}"/registry/src/*/winapi-x86_64-pc-windows-gnu-0.4.0/lib/libwinapi_imm32.a
[ -f "$1" ] || { printf '%s\n' 'winapi IMM32 arşivi bulunamadı' >&2; exit 1; }
mkdir -p "$CARGO_TARGET_DIR/native"
cp "$1" "$CARGO_TARGET_DIR/native/libimm32.a"
export RUSTFLAGS="${RUSTFLAGS:+$RUSTFLAGS }-Lnative=$CARGO_TARGET_DIR/native"
cargo build --locked -p kb-view
cargo test --locked -p kb-view
```

Atlas: `python -B art/gen_assets.py` (Pillow gerekir). Görsel doğrulama ve çekim bayrakları: [docs/shots](../../docs/shots/README.md).

`S` istatistik panelini açar; `--stats` ekran görüntüsü için de kullanılabilir. Kişi ayrıntılarında tekerlek paneli kaydırır; imleç panel dışında olduğunda haritayı yakınlaştırır. Ayrıntılar ve istatistik serileri `--demo` dışında gerçek veridir.

# Kasaba Arena v2 — Doğrulama Raporu (2026-12-20)

Kanonik web paketi: `frontend/arcade/kasaba-arena/` (`index.html`, `mq.js`, `player.js`, `player.css`, `kb-view.wasm`). Format sürümü: `SIM_FORMAT_VERSION = 5`.

## Yapılan İyileştirmeler ve Düzeltmeler
### `kb-core` (Simülasyon & Yasalar)
- **Kayıt ve performans (`sim/records.rs`):** `record_live_rows()` tek geçişli `O(H + A + P)` ön-toplamaya çevrildi.
- **Zanaat tamamlama (`sim/craft.rs`):** Eksik `CraftId::Cobbler` tarifi (`Leather` 0.35 + `Cord` 0.08 → `Output::Durable(SHOE)`), `Tanner` için `Lot::Bark` alternatif tarifi eklendi; `Lot::Honey` öğünlerde küçük sağlık/diyet katkısı verir; `HARNESS`, `HOOVES`, `BASKET`, `VESSEL`, `LIGHT`, `DYED` dayanıklı yuvaları ekonomiye ve ihtiyaçlara bağlandı. `Tailor` takım giyim üretimi ayakkabıyı `max(quality * 0.85)` ile korur.
- **Narh gerçek satıcı ölçümü (`economy.rs`, `sim/laws/narh.rs`):** `Household::grain_net_sold` (günlük `× 0.96` sönümleme, tahıl ticaretinde güncelleme) eklendi; narh satıcı hanesi tarla sahipliği yerine gerçek net satıştan belirlenir.
- **Barınma kapasitesi (`economy.rs`, `dwelling.rs`, `construction.rs`, `needs.rs`):** `sync_capacity_from_level()` başlangıç/büyütme/çöküşte çağrılır; aşırı kalabalık kontrolleri sabit `>= 6` yerine gerçek `capacity` değerini kullanır.
- **Üretim, ilişkiler, kültür ve inşaat:** `production.rs` hayalî kumaş üretimi kaldırıldı; `relations.rs` akraba/hane içi bağlar aşınmadan muaf tutulup yabancı bağlardaki donmuş ölü bant kaldırıldı; `culture.rs` norm beyanı için `ew >= 2.0`, bağ yoğunluğu/uyumluluk formülleri ve `0.58` çoğunluk eşiği; `construction.rs` iptal edilen şantiyede hane malzeme iadesi ve sahipsiz yarım bina yıkımı.
- **Himaye denetimi (`sim/laws/power.rs`):** Canlı denetim bayrakları yalnızca düşük dürüstlük (`< 0.35`), düşük cömertlik (`< 0.45`) ve yüksek hırs (`> 0.62`) koşulunda tetiklenir; muhtar zimmetinde hazineden transfer yapılır (**0 kuruş sapma**).
- **Soğuk & isimlendirme (`sim.rs`, `sim/laws.rs`):** Kışın açıkta kalma ısınma cezası, `h_cold` soğuk ölüm eğrisi (`0.032 * (0.45 - warmth)^2 * resist`), evlilikte ad çakışmasında tireli soyadı, aynı soyadlı birden fazla dolu hanede `household_name()` ayrımı.
- **Genel API (`person.rs`):** `Person::reputation(&self)` eklendi.

### `kb-view` & Web / Build
- **Build profili (`Cargo.toml`):** Release için `strip = "symbols"`, `lto = "thin"`, `codegen-units = 1`, `opt-level = 3`; `kb-view` için `opt-level = "s"`. WASM boyutu **50.6 MB → 5.65 MB (`5,919,422` bayt)**, `kb-run.exe` **60.5 MB → 6.19 MB (`6,488,576` bayt)**.
- **Harita kipi & Sıralamalar (`lens.rs`, `live.rs`, `ui.rs`, `world.rs`, `index.html`):** 16 renkli soy paleti + ilk 6 soy etiketi; `lens_cache` ve `rankings_cache`; `Lens::Mood` 11 ihtiyaçla birleştirildi; sıralamalardaki `O(N²)` aramalar kaldırıldı; mobil/web araç çubuğuna **`K` / Kip** düğmesi eklendi.
- **Görsel & UX cila (`world.rs`, `ui.rs`, `main.rs`):** Çatı köşesinde keskin piksel doluluk rozeti (`•N`) ve yanan pencere silueti (`zoom >= 2`); mercek kapalıyken yakın zoomda (`zoom >= 3`) rahatsız/hasta/seçili kişi üstünde `3×3` durum noktası; tıklayınca yumuşak kamera geçişi (`target_center`); imleçte 2 satırlı bilgi balonu (kişi veya bina + içerideki kişi sayısı); 5 sn tıklanabilir kronik bildirim şeridi; masaüstünde `possession_enabled()` etkin.

## Doğrulanan Test Sonuçları
- **`kb-core` release birim testleri:** **156 passed, 0 failed** (63,07 sn)
- **`kb-core` `iki_yuz_kiside_tik_hizi`:** **`0.01351 ms/tik`** (hedef `< 0.05 ms/tik`)
- **`kb-core` `yuz_elli_yil_uc_tohum` (150 yıl × 3 tohum):** **1 passed, 0 failed** (98,41 sn)
- **`kb-run` release testleri:** **7 lib + 1 main + 1 mirror = 9 passed, 0 failed**
- **`kb-view` release testleri:** **70 passed, 0 failed** (1,21 sn)
- **Toplam Rust:** **236 passed, 0 failed**
- **Python API (`ops/kasaba`):** **19/19 OK** (14,974 sn)
- **Release WASM (`wasm32-unknown-unknown`):** `frontend/arcade/kasaba-arena/kb-view.wasm` → **`5,919,422` bayt** (`5.65 MB`), magic `00 61 73 6d 01 00 00 00`
- **Linux `kb-run` ELF:** Windows ortamında `cc` musl linker bulunmadığı için eski 17 Aralık tarihli `bin/kb-run` (60.5 MB) arşivlenip paketten çıkarıldı; Linux sunucuda `cargo build --locked --release -p kb-run` çalıştırılmalıdır.
- **Yerel staging smoke testi (`kb-run.exe` + `service.py:8655` + web/proxy `:8656` + Playwright Chromium):**
  - `auto.ckpt.gz` oluştu (`148,258` bayt)
  - `WASM HTTP 200 Content-Type=application/wasm len=5919422`
  - Canvas `1280×756` boot, `button[data-code='KeyK']` bulundu, `KeyK` ve `Tab` test edildi
  - **0 konsol hatası, 0 sayfa hatası, 0 başarısız istek**

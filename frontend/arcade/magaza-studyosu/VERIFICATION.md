# Mağaza Stüdyosu — Doğrulama Raporu (2026-12-20)

Kurgusal **Aizanoi / Kotyaion** perakende zincir simülasyonu. Saf ES modülleri + Canvas 2D; çalışma zamanında sıfır npm bağımlılığı, sıfır derleme adımı, sıfır kişisel veri (PII).

## Yapılan İyileştirmeler ve Düzeltmeler
- **ES2025 import uyumluluğu:** `data/kalibrasyon.js` eklendi; `engine/sim.js` `with { type: 'json' }` kullanmadan tüm güncel tarayıcılarda çalışır.
- **Kişi kimlik ve iş hukuku düzeltmeleri:** Örnek bazlı `idUret`/`doluAdlar`, `adaylarUret()` içinde `izinBakiye = 0` (4857 md.53), yaş ≥60 emeklilikte `'emeklilik'` türü ile doğru kıdem/tazminat kaydı, `normDoldur()` içine `DP` ve `MM` rolleri.
- **Yerleşim & simülasyon güvenliği:** `yerlesim.js` ve `yeniMagazaAc()` için `kabin` (1–6), `kasa` (1–4), `m2` ve koordinat sınırlandırmaları; `magazaKapat()` depozito iadesi ve kira cezası P&L kaydı; `kisiTasi()` null koruması ve `mudurBas` güncellemesi; `isGucu()` `dizmeDk` sonsuz döngü koruması; `olgunluk()` `rampa_ay >= 1`; `lojistik` giderinin kasa/P&L'e işlenmesi; `online()` kategori bazlı kampanya indirimi, kalite çarpanı ve ertesi gün iade trafiği; `kronikSeq` monoton olay sayacı.
- **Arayüz & UX:** Hızlı kayıt (`#hizli-kaydet`), yardım/kısayol modalı (`#yardim-btn` / `#yardim-modal`), `0` kısayolu (Kronik), `#k-ara` kronik arama, `try/catch` + şema doğrulamalı kayıt yükleme (`app.js`, `admin.js`), XSS kaçışı (`esc()`), duyarlı mobil/tablet düzen (`<=1120px`, `<=720px`), `Lab` sekmesinde gerçek nakit/temettü kâr farkı + **"B'yi canlı oyuna uygula"** butonu (`#l-uygula-canli`), raf hover ipucu, kabin perdesi, Y-sıralı sprite çizimi, tema duyarlı arka plan.
- **Gizlilik temizliği:** `data/kalibrasyon.json` `_kaynak` alanından yerel yol kaldırıldı; çalışma dosyalarında gerçek marka/şirket/kişi/yerel yol yok.

## Doğrulanan Test Sonuçları
- **Birim / regresyon testleri:** `node --test tests/motor.test.mjs` → **26/26 PASS** (18,8 sn).
- **Kalibrasyon doğrulaması (`node tools/dogrula.mjs`):** **23/24 kontrol bantta** (95,6 sn). Eşiklere dokunulmadı.
  - Tek sapma (tek tohum varyansı): `aizanoi-2027` tohumunda `personelOrani` = `0.164` (bant `0.100 – 0.160`).
  - **5 tohum kontrolü:** `aizanoi-2027` `0.1640`, `s1` `0.1502`, `s2` `0.1559`, `s3` `0.1482`, `s4` `0.1497` → ortalama **`0.1536`** (bant içinde).
- **Operasyon raporu (`node tools/operasyon_raporu.mjs 730`):** Mağaza katkı marjı `%19,2` (zarar eden mağaza-ay 3/63), ürün `%47,6`, personel `%14,4`, kira & yer `%12,1`, işletme `%4,6`, diğer `%2,1`, stoksuzluk (kırık beden/model) kaybı `%3,5`, işverene maliyet / net `1,82×`.
- **İK kalibrasyonu (`node tools/ik_kalibrasyon.mjs 12 3`, 543 çıkış):** Aylık çıkış `%5,84` [gerçek `%5,3`], tazminatlı `%8,8` [`%8,0`], ilk 2 ay / ilk yıl `%40 / %68` [`%44 / %76`], istifa `%58,2` [`%61,6`], deneme `%21,9` [`%23,9`], Eylül çıkış endeksi `1,48` [`1,53`].
- **100 yıllık uzun koşular:**
  - `neon-p0` (pasif): **100/100 yıl OK** (240 sn · yıl 100 ciro `1.690.567` · kasa `649.899` · 3 mağaza).
  - `neon-o0` (otopilot): **100/100 yıl OK** (662 sn · yıl 100 ciro `2.506.502` · kasa `729.820` · 5 mağaza).
- **Playwright (Headless Chromium) QA:**
  - Masaüstü (`1280×800`) `/` ve `/arcade/magaza-studyosu/`: `overflow_px=0`, **10/10 sekme**, `#k-ara`, `#hizli-kaydet`, `#yardim-btn`/`#yardim-modal` çalışıyor.
  - Mobil (`390×844`) `/`: tüm sekmelerde `overflow_px=0`.
  - Tema geçişi: `koyu → acik → koyu` doğrulandı.
  - Lab akışı: `#l-ekle` → 90 gün / 1 tohum → `#l-kos` → `#l-uygula-canli` görünür ve tıklanabilir.
  - **0 konsol hatası, 0 sayfa hatası, 0 başarısız istek.**
- **Gizlilik / marka taraması (`index.html`, `data/`, `engine/`, `ui/`):** 0 gerçek marka, 0 yerel dosya yolu, 0 PII.
  - Not: `engine/sim.js` içinde 4 yorum satırında yalnızca iç kalibrasyon depo adı (`magaza-sim`) geçmektedir; kullanıcıya görünen çıktı veya kişisel veri içermez.

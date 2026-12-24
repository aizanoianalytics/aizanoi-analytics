# Blender → Aizanoi Worlds pipeline (hibrit)

Hedef: şehir yerleşimi `aizanoi-225/js/` içinde kodla kurulur, yapıların kendisi
Blender'da pişen Draco'suz `.glb` parçalarıdır. Bu dünyaya özel parçalar
`frontend/worlds/aizanoi-225/assets/`, ortak parçalar `frontend/worlds/shared/assets/`
altındadır ve runtime'da `GLTFLoader` (vendored, `shared/vendor/`) ile yüklenir.
Procedural yedek yoktur: eksik parça konsola uyarı yazar, yapının kalanı çizilir.

Klasör:
- Üretim scriptleri ve ara `.blend` dosyaları repoda tutulmaz; repoya yalnız final `.glb` girer.
- Export ölçeği: 1 birim = 1 m, +Y up, -Z forward.

Kurallar (AGENTS.md):
- Runtime CDN yok; texture gömülü (`.glb` + `COPYING.assets`).
- Lisans: sadece CC0 (Poly Haven) veya kurum içi üretim. Bkz. `ASSET_SOURCES.md`.
- Poly bütçesi (optimize gerçekçi): hero bina ≤ 25k tri, prop ≤ 5k tri,
  2k texture max. Düşük cihaz seviyesi yalnız çizim ayarlarını kısar, aynı GLB'leri kullanır.

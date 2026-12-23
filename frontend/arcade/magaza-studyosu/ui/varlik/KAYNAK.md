# Görsel varlıkların kaynağı ve lisansı

| Klasör | İçerik | Kaynak | Lisans |
|---|---|---|---|
| `kisi/*.glb` | 10 giydirilmiş karakter (iskeletli, sadeleştirilmiş; 5 yüz biçim anahtarı ve uzak çekim için hafif kopya içerir) | MPFB2 / MakeHuman; üretim betiği `tools/karakter/kalabalik_uret.py` | CC0 (kullanılan her giysi, saç ve kaşın `.mhclo` dosyasında yazıyor) |
| `kisi/*.tel` | Aynı on karakterin saç ve kaş tellerinin kılavuz eğrileri; tarayıcı telleri bunlardan çizer | Yukarıdaki saç ve kaş varlıklarından aynı betikle türetildi | CC0 |
| `doku/*.webp` | Renk, normal ve ARM dokuları; dosya adı kaynaktaki varlık adıdır | [Poly Haven](https://polyhaven.com/textures) | CC0 |
| `decor_shop.hdr` | Ortam ışığı (Decor Shop) | [Poly Haven](https://polyhaven.com/a/decor_shop), Sergej Majboroda | CC0 |

Kullanılan saçlar (MPFB2): `long01`, `braid01`, `afro01`, `ponytail01`, `short01`, `short02`, `short04`. Kaşlar: `eyebrow001`, `002`, `003`, `008`, `009`, `010`, `012`. On dört dosyanın hepsinde CC0 ibaresi 2026-12-23'te denetlendi.

`ui/ucuncu/three/`: three.js 0.181, MIT (`LICENSE` aynı klasörde). `addons/` dosyalarında yalnız import yolları yerel dosyayı gösterecek biçimde değiştirildi.

Mağaza, mobilya, ürün, manken ve şehir maketi hazır model değildir; kodla üretilir (`ui/mekan/`, `ui/harita.js`).

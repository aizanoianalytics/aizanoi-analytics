# Kişi modellerinin kaynağı ve lisansı

| Dosya | İçerik | Kaynak | Lisans |
|---|---|---|---|
| `kisi/*.json` | 10 giydirilmiş, iskeletli kişi (5 yüz biçimi, uzak çekim için hafif kopya) | MPFB2 / MakeHuman; Mağaza Stüdyosu projesinin `ui/varlik/kisi` klasöründen alındı | CC0 |
| `kisi/*-tel.json` | Aynı kişilerin saç ve kaş kılavuz eğrileri; yalnız yakın çekimde iner | Yukarıdaki saç ve kaşlardan türetildi | CC0 |
| `kisi/ge1..3.json` | Hizmet memurları: yukarıdaki kişilerin yüzü ve eli, üstünde etekli takım ve toplu ya da küt saç | Takım `toigo_female_suit`; saçlar `rehmanpolanski_hair_bun_brown`, `ponytail01`, `toigo_blunt_bob` (MakeHuman topluluk varlıkları) | CC0 |
| `kopek.json` | Tasmalı küçük köpek | Bu projede üretildi: `tools/blender/kopek.py` | Proje |
| `doku/*.webp` | Bu kişilerin ten, saç ve kumaş dokuları | Aynı kaynak | CC0 |

CC0 bilgisi kaynak projenin `KAYNAK.md` dosyasından aktarıldı; orada her giysi, saç ve kaşın `.mhclo` lisansının 23.12.2026'da denetlendiği yazıyor.
Kullanılan saçlar: `long01`, `braid01`, `afro01`, `ponytail01`, `short01`, `short02`, `short04`.

Ceket, yelek ve kravat ayrı model değildir; `web/src/sim/kisi/kumas.ts` üst giysiden üretir. Paketleme: `tools/karakter/kisi-paketle.mjs`.
Hizmet memuru takımı: `tools/karakter/ge-uniforma.mjs` (turuncuya boyar, iskelete oturtur), sonra aynı paketleyici.

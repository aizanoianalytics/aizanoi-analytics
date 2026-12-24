# Aizanoi Store Studio (Mağaza Stüdyosu)

Scope: owner-supplied static package; a simulation of a fictional clothing chain, in Turkish and English. All sample data is made up. Everything runs in the visitor's browser.

- `index.html` — Turkish page shell; loads `ui/` and `engine/` as plain ES modules, no build step.
- `engine/` — simulation, economy, experiments and calibration maths; `ui/` — screens, workers and the 3D shop floor.
- `en/` — English copy of the page, engine and screens, generated from the Turkish source. It shares `ui/varlik/`, `ui/ucuncu/` and the stylesheet with the Turkish version, and both languages use the same browser save.
- `ui/varlik/` — CC0 models, textures and baked light (about 100 MB); sources in [KAYNAK.md](ui/varlik/KAYNAK.md) (Turkish). Files ending in `.bin.gz` are decompressed by the page itself; do not add `Content-Encoding`.
- `ui/ucuncu/three/` — three.js 0.181 with its MIT licence.

No server side, account, telemetry or network call to another origin. Saves live in the visitor's IndexedDB. The route has its own Nginx header set, with a no-gzip rule for the `.bin.gz` light maps: `infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example`. `tests/browser/magaza-studyosu.test.mjs` runs under that policy.

To update, replace the whole folder with a new supplied package and keep this file; do not edit supplied files here.

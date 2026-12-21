# Mağaza Stüdyosu

Standalone route `/arcade/magaza-studyosu/`. Owner-supplied Aizanoi Mağaza Stüdyosu: a client-only retail-store studio (pure ES modules + Canvas 2D) that needs no backend, no build step and no database. Provenance: [docs/MAGAZA_STUDYOSU_IMPORT.md](../../../docs/MAGAZA_STUDYOSU_IMPORT.md).

## Contents

- `index.html`: Turkish-language shell that loads `ui/stil.css` and the `ui/app.js` ES module; no inline script block and no remote reference.
- `engine/`: deterministic store simulation — `engine/sim.js`, `engine/config.js`, `engine/takvim.js`, `engine/bordro.js`, `engine/insan.js`, `engine/rng.js`, `engine/yerlesim.js`.
- `ui/`: rendering and panels — `ui/app.js`, `ui/cizim.js`, `ui/paneller.js`, `ui/grafik.js`, `ui/admin.js`, `ui/lab.js`, `ui/stil.css`.
- `data/`: calibration constants (`data/kalibrasyon.js`, `data/kalibrasyon.json`) consumed by the simulation and the Deney Lab panel.
- `README-IMPORT.md`, `VERIFICATION.md`: supplier import notes, shipped verbatim.

## Server and policy

Static only. The route gets its own snippet — `infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example` — with `script-src 'self'` (inline styles are allowed on this route only because the shell uses `style` attributes for bar widths) and `try_files $uri $uri/ =404`, so a missing `.js` never falls back to the shell. The site-wide CSP is untouched.

Tests: `tests/magaza-studyosu.test.mjs` (delivery, policy and catalog claims); the browser smoke was run against the live route before publication and is recorded in the import doc.

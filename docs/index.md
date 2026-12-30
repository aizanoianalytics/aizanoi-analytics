# Documentation Index

Scope: maintained documentation and operator runbooks.

## Route by task

- Full maintained documentation map → [`README.md`](README.md)
- Hermes / server / deployment operations → `HERMES_OPERATIONS.md`
- Provider/server follow-up outside source-only changes → `OPERATIONS.md`
- Trade Arena import scope and provenance → [TRADE_ARENA_IMPORT.md](TRADE_ARENA_IMPORT.md)
- Kasaba Arena import scope, byte inventory and license check → [KASABA_ARENA_IMPORT.md](KASABA_ARENA_IMPORT.md)
- Kasaba Arena v2 shared 16× world, loopback API, secrets layout and host verification → [KASABA_ARENA_V2.md](KASABA_ARENA_V2.md)
- C-VIP Terminal import scope, private page-lock config, provenance and byte inventory → [CVIP_TERMINAL_IMPORT.md](CVIP_TERMINAL_IMPORT.md)
- Bursa City import scope, package hashes, desktop app and Nginx note → [BURSA_CITY_IMPORT.md](BURSA_CITY_IMPORT.md)
- Bursa City development: open-source projects looked at, what was taken and why the rest was not → [BURSA_CITY_SOURCES.md](BURSA_CITY_SOURCES.md)
- Mağaza Stüdyosu import scope, host verification and route policy → [MAGAZA_STUDYOSU_IMPORT.md](MAGAZA_STUDYOSU_IMPORT.md)
- Accessibility release checks → `ACCESSIBILITY.md`
- AizanoiOS field/system behavior → `FIELD_SYSTEM.md`
- Tableau Dashboard Extensions (privacy/data policy, versioning) → `tableau-extensions/README.md`; original engineering specification of the IGA HR date picker, which has shipped since → `igahranalytics_date_picker.md`
- Product, architecture, design, security and content constitutions → use `../index.md` to reach the canonical root documents.

## Documentation rule

Prefer one canonical document for each contract. Link to it instead of creating near-duplicate guides.

`index.md` files are navigation maps and should stay concise. Longer explanations, decisions and runbooks belong in the appropriate canonical document.

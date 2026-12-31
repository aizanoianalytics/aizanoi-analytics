# Bursa City

Standalone route `/arcade/bursa-city/`. An open-world story game set in present-day Ataevler, Nilüfer, Bursa, with the surrounding quarters and the villages Çalı and Yaylacık. Interface in English or Turkish (by the browser's language, changed under Settings or on the title page), dialogues and radio in English, Turkish street life. Static, local, no request leaves the site.

This folder came in as a packed release (`docs/BURSA_CITY_IMPORT.md`) and has been developed in this repository since the end of December 2026: edit the files here, there is no build step. The packed `.bin` data stays as it is unless a change needs it. Rules that can be tried without a browser live in files of their own (`js/game/law.js`, `js/game/brawl.js`, `js/veh/arcade.js`) and have tests in `tests/bursa-city-*.test.mjs`. What was looked at and taken from other projects is in `docs/BURSA_CITY_SOURCES.md`.

## The idea

Two leads who would not normally meet, Kerem Aksoy and Defne Yıldırım, follow a set of forged building files through a district that is being rebuilt around them: 28 missions and three side stories, with day jobs, races, minigames, buses, taxis and the BursaRay in between.

- Streets, building outlines, heights and the railway come from open map data; shops, brands, cars, estates and people are invented.
- One real minute is one game hour. On foot, by car, scooter, bicycle or public transport; keyboard, gamepad or touch.

## Owners

- `js/main.js` starts the game; `js/core/` clock, input, camera and shared state.
- `js/world/` builds the city from `data/world/`; `js/gfx/` lighting, sky and materials; `js/veh/`, `js/char/`, `js/phys/` vehicles, people and collisions.
- `js/game/` missions, jobs, traffic, police, shops, transport and saves; `js/minigames/`; `js/ui/` menus, map, phone; `js/audio/` sound and radio.
- Roaming: `js/game/funrules.js` (rules, tested) with `book.js` (City Book), `fares.js` (work in any taxi or minibus), `dares.js` (street challenges), `leisure.js` (benches, tea, animals, kick); `js/ui/photomode.js`, `helpcard.js` (F1), `bookpage.js`. `?play&roam` starts free roaming at once.
- Comfort: `js/core/comfort.js` (every setting with its choices, and the sums behind sticks, tilting and steering help; tested), `js/core/input.js`, `pads.js`, `touch.js`; `js/ui/settings.js`, `nearby.js` (N: the nearest of everything, by foot, car or taxi), `arms.js` (hold Z: weapon dial), `comfort.js` (pause on lost focus, wake lock, vibration), `savefile.js` (saves as a file).
- Languages: the game writes English; `js/ui/words.js` exchanges it on the page by the dictionary in `js/data/tr.js`, `tr-street.js`, `tr-games.js`. A new sentence works at once in English and is added there: `{}` a part that is looked up too, `{=}` one that stays, `{#}` a number. `untold()` lists what was shown and has no translation.
- `js/vendor/` three.js (MIT), only the files in use. `data/credits.json` lists every source and licence and is shown in the game under Credits.
- `data/world/*.bin` are packed and unpacked in the browser (`js/world/unpack.js`).

## Boundaries

- Storage: `localStorage` keys beginning with `bursa-city`: saves, settings, key bindings and arcade scores. No account, no tracking.
- The site-wide CSP is enough: no inline script or style, no `eval`, no WebAssembly, no remote origin.
- About 90 MB on the first visit. The service worker does not cache this route.
- WebGL 2 and `DecompressionStream` are required (Chrome and Edge 80, Firefox 121, Safari 16.4 or later).
- Safari has no WebGL on an OffscreenCanvas in some versions: textures then go through an ordinary canvas. Fullscreen does not exist on the iPhone: the page can be added to the home screen instead (`manifest.webmanifest`).
- The game pauses when the document is hidden or, if wanted, loses the focus. Picture quality is set under Settings and steps down on slow devices.
- `?play` skips the title, `?q=lowest` to `?q=high` sets the quality, `?debug` shows figures.

`share.jpg` is the link preview, a capture of the running game.

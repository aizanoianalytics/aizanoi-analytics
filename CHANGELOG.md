# Changelog

Aizanoi Analytics is developed as a continuous open-source project. This file records major public milestones rather than every internal commit.

## 2026-12 — Football Centre, shared Kasaba town and new studios

- **Football Centre** (`/analytics/football/`): league tables, club and match pages, own Elo ratings and trends for 38 leagues, season simulator, time machine and prediction arena; the data refreshes on Monday and Thursday mornings through tests, a pull request and an exact-commit deployment;
- **Kasaba Arena** became one shared town that every visitor watches: the first and only server-side exception, a loopback API below `/arcade/kasaba-arena/api/`;
- **Mağaza Stüdyosu**, a browser-local retail studio, joined the Arcade;
- **Bursa City** (`/arcade/bursa-city/`), an open-world story set in today’s Nilüfer on real map data, joined the Arcade; since 30 December it is developed here, with fairer police and fights, new driving, a metro one can board without a manual, people who move like people, streets that read as Nilüfer, a free-roaming start, helicopters, businesses to buy, livelier traffic, a radio of its own, Turkish throughout, and half the download;
- university cooperation analytics in Recruitment Analytics, working on the visitor's own workbook without uploading it;
- Aizanoi Wars retired; Aizanoi Factory stays;
- operations: only tracked files are published, `/release.txt` names the live commit, data jobs report their failures, and the weekly browser suite no longer fails silently.

## 2026-12-23 — AizanoiOS 5.0.0, whole-repository pass

- **New look**: a dark theme for the desktop, its apps, News and every product page (automatic, light or dark in Settings), one icon family, Source Serif display type and today's real headlines on the home screen;
- **Content review**: every one of the 1,881 published news items was read; 201 material errors are corrected with a visible note, and page, app and game texts were rewritten in plain words;
- **Leylek Yolu**, a stork-migration soaring game with its own 3D landscape and synthesised music, joins the desktop and the Arcade;
- **Desktop shell**: windows drag and resize without losing the pointer, the visible window restores first and the rest load when opened on phones and tablets, unread streams are handed to the page before they are stored offline;
- **Files and text**: Notepad and Web Editor keep a per-tab draft, unsaved work asks before it is closed, and several paths that could lose a file or its text are closed;
- **News**: a small first feed instead of the whole archive, working weekly links and search by word;
- **Analytics**: corrected Tableau extension, PACS, recruitment and market calculations; the PACS dashboard is 0.76 MB instead of 8.5 MB;
- **Aizanoi, AD 225**: corrected river, tour, compass and walls, with far fewer draw calls;
- **Arcade**: Aizanoi Factory works on phones, custom trading bots run in isolation, and races download much smaller data files;
- **Operations**: releases share unchanged files, a failed release rolls back, CI reports what it really ran, and Kasaba sign-in attempts are bounded.

## Unreleased — 2026-11 UX and quality pass

### Shell and brand

- new default **Morning** wallpaper plus **Blue hour** and the original **Aurora**, selectable in Settings; responsive AVIF/JPEG variants for desktop, tablet and phone; desktop text sits on tone-aware label chips so it stays readable on every wallpaper;
- one window-control design for every window (SVG glyphs, neutral until hover, Close turns warm); Calculator, Winamp and Arcade keep menu, minimize and close in a floating glass cluster instead of a lone cross; maximize/restore glyph follows state;
- new logo-derived app icons (favicon, PWA 192/512, maskable, Apple touch 180) and a real Open Graph image; Inter is now self-hosted;
- shell lifecycle: clicking inside a window no longer steals focus; compact-layout isolation is derived from overlay/layout/active-window state; stale async close verdicts cannot close a newer instance; one snapping implementation; window rectangles round-trip without drift; Reset local state confirms first and consults unsaved-work guards; the search box is a real combobox; more than ten open apps are refused instead of orphaning windows;
- removed ~160 dead CSS selectors from retired products and six unused wallpaper SVGs.

### Products

- Workspace/Notepad/Web Editor: Cancel can no longer trigger a destructive backup restore; saves are revision-bound; Web Editor Tab has a keyboard exit;
- Camera/Winamp/Calculator: late permission/playback results after close are discarded; clearer camera permission states; Winamp keyboard controls and empty state;
- Markets: the dark-mode theme no longer leaks into the shell document (it replaced the desktop wallpaper); stylesheets are reference-counted; real error state;
- Dungeon: modal settings/blessing flows, native-control key handling, honest audio controls, OS-or-local reduced motion;
- Arcade: four games rebuilt as mount/dispose modules in one cabinet look, input only while the game window is active, Mines keyboard flagging and 44 px cells;
- Trade Arena: eight OpenAI strategies added to the roster, recomputed 13-bot Season 1 league (25-18-15-12-10-8-6-4-2-1 points);
- landing pages, News, Analytics/Tableau and PACS: skip links, current-page navigation, token-based `landing.css`, edition navigation, honest validation wording, keyboard-operable PACS import/drill-down, export disclosure.

## Unreleased — Aizanoi Analytics platform cleanup

### Brand / product truth

- locked **Aizanoi Analytics** as the company and umbrella public brand;
- retained `Aizanoi` as short-form identity inside product names rather than a separate parent brand;
- renamed the user-facing analytical product to **Dashboards** while preserving `/analytics/` and app id `analytics` for compatibility;
- aligned AizanoiOS, static product landings, metadata and maintained documentation with that hierarchy.

### Discovery / publishing

- added Aizanoi News to shared product navigation;
- expanded News sitemap coverage to daily editions and category archives;
- strengthened regression coverage so maintained documentation, navigation and sitemap discovery cannot silently drift back to retired contracts.

### Asset cleanup

- moved active AizanoiOS products away from retired Workbench icon filenames to canonical product icon names.

## 2026-08-23 — AizanoiOS umbrella platform baseline

- established AizanoiOS as the adaptive browser-native shell across desktop, tablet and mobile;
- introduced the current eight-app public catalog: News, TV, analytical products, Aizanoi, Forge, Journal, Labs and Arcade;
- retired the visitor-facing Archive, Notes, Data Lab, Source Reader, Artifact Viewer, Projects, Terminal and Workspace Monitor bundle;
- added static product landing pages, source-led News publishing, responsive device presentations and product-level SEO metadata;
- preserved a static-first visitor runtime behind Nginx.

## 2026-08-20 — Superseded Field System consolidation

> Historical note: the Field System/Research Workspace described in this milestone is **not the current public product contract**. Its visitor-facing Workbench applications were subsequently retired. Current architecture and product truth live in `PRODUCT.md`, `AGENTS.md`, `DESIGN.md` and `ARCHITECTURE.md`.

This milestone consolidated an earlier archaeological research-workspace iteration. It introduced the canonical v3 shell foundations, accessibility improvements, browser-local research tools and a shared Aizanoi bridge. Those experiments informed the current AizanoiOS architecture, but Archive, Notes, Data Lab, Source Reader, Artifact Viewer, Projects, Terminal and Workspace Monitor are no longer public applications.

## 2026-08-19 — Static public-launch baseline

- moved the public web runtime to static-only delivery;
- retired the visitor-facing Node/Express backend and external AI-provider runtime path;
- made historical `/api/chat` fail closed with `410 Gone` and other unknown `/api/*` paths fail closed;
- expanded desktop/tablet/mobile browser QA, accessibility checks, security policy and deployment documentation;
- established Aizanoi and local browser games as production-tested public surfaces.

## 2026-08-17 — Ancient World shared-engine expansion

### Added / improved

- Late Antique Rome (AD 410–476) modular historical world;
- Classical Athens (450–430 BCE) modular historical world;
- reusable Ancient World engine contracts for traversal/support surfaces, lifecycle/teardown, mobile controls, navigation, evidence, adaptive performance and shared environment helpers;
- city research/manifests separated from rendering behavior;
- city template for future historical environments without cloning the full engine;
- research folders and verified-source material expanded for Rome and Athens.

## Earlier development

Earlier commits established Aizanoi Historic World, the original browser-OS/Field System experiments, local games, PWA support, responsive hardening and the first CI/deployment documentation.

For fine-grained history, use the repository commit and pull-request timeline.

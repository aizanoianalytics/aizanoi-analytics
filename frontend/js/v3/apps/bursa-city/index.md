# Bursa City AizanoiOS app

In-shell surface for the open-world story game Bursa City. Public entry: `src/index.js`; zero host capabilities, no storage, no telemetry. The module frames the standalone route [`/arcade/bursa-city/`](../../../../arcade/bursa-city/index.md) in a same-origin `iframe`, delegating only autoplay, full screen and gamepad. The frame is released on close (`about:blank` + node removal), which ends its rendering, sound and timers; the shared stylesheet link goes with the last open window. The game pauses itself when the document is hidden, so a minimised window does not keep the simulation running.

Tests: `tests/aizanoi-os-bursa-city-module.test.mjs`, `tests/bursa-city.test.mjs`.

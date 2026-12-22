# Leylek Yolu AizanoiOS app

In-shell surface for the game Leylek Yolu. Public entry: `src/index.js`; zero host capabilities, no storage, no telemetry. The module frames the standalone route [`/arcade/leylek-yolu/`](../../../../arcade/leylek-yolu/index.md) in a same-origin `iframe`, delegating only autoplay, full screen and gamepad. The frame is released on close (`about:blank` + node removal), which ends its rendering, sound and timers; the shared stylesheet link goes with the last open window. A hidden or minimised window pauses the game from inside the frame.

Tests: `tests/leylek-yolu.test.mjs`, `tests/browser/leylek-yolu.test.mjs`.

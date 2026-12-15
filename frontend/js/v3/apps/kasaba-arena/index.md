# Kasaba Arena AizanoiOS app

In-shell launcher surface for the owner-supplied WebAssembly game. Public entry: `src/index.js`; zero host capabilities, no storage, no telemetry. The module frames the standalone document [`/arcade/kasaba-arena/`](../../../../arcade/kasaba-arena/index.md) in a same-origin `iframe` and grants only `fullscreen` delegation; it imports no game script, stylesheet or data, and the standalone page stays independent. The frame is released on close (`about:blank` + node removal) and the shared stylesheet link is removed with the last open window.

Tests: `tests/aizanoi-os-kasaba-arena-module.test.mjs`, `tests/browser/aizanoi-os-kasaba-arena.test.mjs`. Private implementation must not be imported by other modules.

# Mağaza Stüdyosu AizanoiOS app

In-shell launcher surface for the owner-supplied retail studio. Public entry: `src/index.js`; zero host capabilities, no storage, no telemetry. The module frames the standalone document [`/arcade/magaza-studyosu/`](../../../../arcade/magaza-studyosu/index.md) in a same-origin `iframe` and grants no delegation; it imports no studio script, stylesheet or data, and the standalone page stays independent. The frame is released on close (`about:blank` + node removal) and the shared stylesheet link is removed with the last open window.

Tests: `tests/aizanoi-os-magaza-studyosu-module.test.mjs`.

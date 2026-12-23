# Camera Module

Purpose: permission-gated local camera capture with photos stored in Workspace · Pictures or downloaded by the visitor.

## Public entry

- Runtime entry → `src/index.js`
- Manifest → `manifest.json`

Everything else under `src/` is private to this module.

## Required capabilities

- `filesystem` — Pictures folder id plus photo read/write metadata operations
- `media` — browser media availability and permission-gated `getUserMedia`
- `notifications` — connection/error feedback
- `sound` — interaction and shutter feedback

The canonical shell resolves the manifest requirements through `../../capabilities.js`. Private Camera code must not import Workspace implementation paths or call `navigator.mediaDevices` directly.

## Permission contract

Starting Camera requests `{ video: { facingMode: 'user' }, audio: false }` and nothing else. Camera is photo-only: it never asks for the microphone and never records or uploads audio or video.

**Stop camera** releases the device while the window stays open. If the device disappears (unplugged, permission withdrawn) the live view ends with a reason instead of freezing on the last frame.

The off-state overlay must be removed from display while a live stream is attached and restored when capture fails or the app stops.

## Lifecycle

Cleanup must stop every media track, clear the video stream, revoke gallery object URLs, remove Camera-owned click/change/pagehide listeners and the file-change subscription, and leave no capture resource alive after the app closes.

## Storage

Captured JPEGs are named by local time and stored only through the injected filesystem capability in Workspace · Pictures. Downloads are explicit visitor actions.

## Tests

Track release, disconnection and gallery behaviour are executed by `../../../../../tests/camera-behavior.test.mjs`. Architecture wiring and live-overlay state are covered by `../../../../../tests/aizanoi-os-camera-module.test.mjs`; real Chromium media constraints, track teardown and object-URL cleanup are covered by `../../../../../tests/browser/workspace-apps.test.mjs`.

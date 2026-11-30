# Winamp Module

Purpose: same-origin curated music library plus local-first audio playback from user-selected files and the shared Workspace Music folder.

- `assets/library.json` owns 60 owner-authorized tracks: the original 30 unchanged, followed by the second authorized batch in its numeric order; each row records source video id, duration, byte size and SHA-256.
- `assets/*.m4a` are audio-only AAC stream copies (no re-encoding); original video/ZIP files are not published.
- Fresh profiles load the library without autoplay; existing/cleared playlists opt in via **Load music library**. Loading merges missing library ids, preserving Workspace tracks and avoiding duplicates. Clear removes playlist references only.
- Browser coverage: `tests/browser/winamp-library.test.mjs`; metadata/hash contract: `tests/winamp-library.test.mjs`.

## Public entry

- Runtime entry → `src/index.js`
- Manifest → `manifest.json`

Everything else under `src/` is private to this module.

## Required capabilities

- `filesystem` — Music folder id, audio blob reads and imported-file persistence
- `notifications` — load/playback feedback
- `sound` — shell interaction sounds

The canonical shell resolves the manifest requirements through `../../capabilities.js`. Private Winamp code must not import Workspace implementation paths directly.

## Lifecycle and storage

- Playlist metadata uses module-owned localStorage key `aizanoi-winamp-playlist-v1`.
- Imported audio is stored through the shared filesystem capability so Workspace-backed tracks survive reloads.
- Cleanup pauses playback, revokes the active blob URL and removes Winamp-owned DOM/media listeners.

## Tests

Architecture wiring is covered by `../../../../../tests/aizanoi-os-winamp-module.test.mjs`; import/reload persistence remains covered by `../../../../../tests/browser/workspace-apps.test.mjs`.

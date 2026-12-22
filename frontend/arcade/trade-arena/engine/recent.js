// Which archive files have a short "recent" copy under data/recent/, and from which race start it is enough.
// A race only ever reads the 400 bars before its start (prepareMarket's warm-up), so for a start on or after
// RECENT_FROM the short file gives exactly the same race as the full archive file, at a fraction of the
// download. scripts/trade-arena/build-recent.mjs writes the copies from data/raw/. Pure module.
// Context indices have no copy: their features are computed over the whole series.

export const WARMUP_BARS = 400; // must not be smaller than the warm-up in market.js
export const RECENT_FROM = {
  'crypto/1d': '2025-01-01', 'stocks/1d': '2025-01-01', 'bist/1d': '2025-01-01', 'crypto/funding': '2025-01-01',
  'crypto/4h': '2025-01-01', 'crypto/1h': '2026-09-01',
};

/** 'data/raw/crypto/1h/BTC.json' -> 'data/recent/crypto/1h/BTC.json' when a race from `start` (ms) needs no more, else null. */
export function recentUrl(url, start) {
  const m = /^data\/raw\/([a-z]+\/[a-z0-9]+)\/([^/]+\.json)$/.exec(url), from = m && RECENT_FROM[m[1]];
  return from && start >= Date.parse(from) ? `data/recent/${m[1]}/${m[2]}` : null;
}

/** Loader that prefers the short copy and falls back to the full archive file when it cannot be fetched. */
export function recentLoader(get, start) {
  return async url => {
    const short = recentUrl(url, start);
    if (!short) return get(url);
    try { return await get(short); } catch { return get(url); }
  };
}

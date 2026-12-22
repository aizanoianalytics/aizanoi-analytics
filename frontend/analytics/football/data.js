// Static JSON loader: one request per file, kept for the visit, dropped on failure.
const BASE = '/analytics/football/data/';
const cache = new Map();

export function load(name) {
  if (!cache.has(name)) {
    const request = fetch(`${BASE}${name}.json`).then((response) => {
      if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
      return response.json();
    });
    request.catch(() => cache.delete(name));
    cache.set(name, request);
  }
  return cache.get(name);
}

export const loadIndex = () => load('index');
export const loadClubs = () => load('clubs');
export const loadSeason = (league, season) => load(`m/${league}/${season}`);
export const loadClub = (slug) => load(`c/${slug}`);
export const loadElo = (year) => load(`elo/${year}`);
/** Country levels: { from, countries: { code: [[level, error, cup matches, placed], ...] } }, one entry per snapshot. */
export const loadScale = () => load('elo/scale');
/** How many points a country's average top club stands above or below the European average, or null when unknown. */
export const levelAt = (scale, country, snap) => { const item = scale.countries[country]?.[snap - scale.from]; return item?.[3] ? item[0] : null; };

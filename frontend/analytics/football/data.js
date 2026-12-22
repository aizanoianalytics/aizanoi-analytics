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

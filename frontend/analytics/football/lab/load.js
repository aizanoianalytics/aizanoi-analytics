// JSON loader for the lab pages: one request per file, dropped on failure.
const BASE = '/analytics/football/';
const cache = new Map();

export function loadLab(name) {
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

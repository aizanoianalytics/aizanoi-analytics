/**
 * Which streets one has been on: every street of the city cut into pieces, a bit for each. Rules only, so tests can read
 * them without a city. That the streets one has used are drawn brighter and counted by neighbourhood is an idea of
 * Tengs-Fan/gta7 (MIT, src/ui/exploration.ts, there by squares of 32 m); the code is our own.
 */
/** Metres of a piece: one must drive along a street, not only past its end. */
export const PIECE = 70;
const COUNTS = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']);

/** Does this road count? Slip roads, tunnels and ways into walled yards are nobody's street. */
export const counts = (r) => !r.shut && !r.tunnel && !r.link && r.length > 12 && COUNTS.has(r.cls);
export const pieces = (length) => Math.max(1, Math.round(length / PIECE));

/** roads: the city's. { first: road id → number of its first piece, n, list: [{ road, from, to }] } */
export function survey(roads) {
  const first = new Map();
  const list = [];
  for (const road of roads) {
    if (!counts(road)) continue;
    const n = pieces(road.length);
    first.set(road.id, list.length);
    for (let i = 0; i < n; i++) {
      list.push({ road, from: (road.length * i) / n, to: (road.length * (i + 1)) / n });
    }
  }
  return { first, list, n: list.length };
}
/** The point `s` metres along a road. */
export function spot(road, s) {
  const { pts } = road;
  for (let i = 1; i < pts.length; i++) {
    const [p, q] = [pts[i - 1], pts[i]];
    if (s > q.s && i < pts.length - 1) continue;
    const t = q.s > p.s ? Math.max(0, Math.min(1, (s - p.s) / (q.s - p.s))) : 0;
    return [p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t];
  }
  return [pts[0].x, pts[0].z];
}
/** Number of the piece at `s` metres of a road, -1 for one that does not count. */
export function pieceAt(plan, road, s) {
  const at = plan.first.get(road.id);
  if (at === undefined) return -1;
  const n = pieces(road.length);
  return at + Math.max(0, Math.min(n - 1, Math.floor((s / road.length) * n)));
}

/** The bits as text for the save, and back. Another number of pieces means another city: begin anew. */
export function pack(bits, n) {
  let out = '';
  for (const b of bits) out += String.fromCharCode(b);
  return `${n}:${btoa(out)}`;
}
export function unpack(text, n) {
  const bits = new Uint8Array(Math.ceil(n / 8));
  const [size, data] = typeof text === 'string' ? text.split(':') : [];
  if (Number(size) !== n || !data) return bits;
  try {
    const raw = atob(data);
    for (let i = 0; i < Math.min(raw.length, bits.length); i++) bits[i] = raw.charCodeAt(i);
  } catch { /* Not ours. */ }
  return bits;
}
export const has = (bits, k) => (bits[k >> 3] & (1 << (k & 7))) !== 0;
/** Share of a whole in percent: 100 only when nothing is left, 1 as soon as there is something. */
export const share = (done, all) => (!all || !done ? 0 : done >= all ? 100 : Math.max(1, Math.min(99, Math.round((done / all) * 100))));

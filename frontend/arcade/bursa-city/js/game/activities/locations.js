import { G } from '../../core/g.js';
import { SURF } from '../../world/data.js';
import { inCity } from '../../world/bounds.js';

export const sites = {
  club: [-13, 223], station_ata: [-796, 932], station_bes: [542, 876], depot: [-868, 940],
  bakery: [-699, 389], grocer: [-505, 1123], teahouse: [-63, 109],
  stadium_pitch: [-242, 432], netcafe: [167, 535], industry: [-831, -796],
  garage: [-776, -696], hospital: [-4, -90], warehouse: [-814, -813],
  factory_gate: [-915, -1073], scrapyard: [-1018, -820], defne_office: [-683, 107],
  park: [-85, 221], market: [140, 1265], old_market: [576, 557], covered_market: [-54, 9],
  fsm: [1046, -207], roundabout: [-765, -167], kerem_home: [-548, 371], school: [74, 500],
  station_fsm: [1360, 1020], station_nil: [2434, 985], station_bag: [2300, -974],
  station_ihs: [2924, -257], station_kar: [3494, 468], station_kuc: [-1522, 968],
  ihsaniye_kebab: [2099.5, 182.6], karaman_bakery: [3466, 809], hurriyet_tea: [4152, -232],
  odunluk_clothes: [2851.7, 842.8], fsm_clothes: [1983, -28],
  karaman_garage: [3212, 199], konak_garage: [1927, 1414],
  fuel_karaman: [3420, 902], fuel_sogukkuyu: [4489, 385],
  kerem_safehouse_east: [3081, 208], defne_safehouse_east: [2694, 1303],
  taxi_nilufer: [2222, 320], taxi_stadyum: [4363, 1225],
  viewpoint_konak: [2450, 1700], baris_park: [2548, 678], mihrapli_park: [3630, 1330], hurriyet_park: [3934, -92],
  bursa_stadium: [4368, 1154], clock_square: [2550, 664], acemler_bridge: [4568, 544],
  cali_square: [-3388, 5812], yaylacik_square: [-4844, 5256], fuel_cali_road: [-2762, 3868], fuel_ucevler: [-1077, 2201], fuel_izmir_west: [-2510, 866], fuel_sanayi: [-1263, 991],
  cali_grocer: [-3384, 5761], cali_bakery: [-3225, 5767], cali_tea: [-3409, 5820], cali_barber: [-3407, 5891], cali_garage: [-3139, 4842], yaylacik_tea: [-4853, 5247], ucevler_bakery: [-1132, 2254],
  cali_safehouse: [-3490, 5826], ucevler_safehouse: [-1000, 2350], wrestling_ground: [-3242, 6176], founder_tomb: [-3452, 6143], mehmetcik_park: [-2943, 5570], cali_industry: [-2950, 4915],
  field_ridge: [-4405, 5428], field_plain: [-4608, 4926], field_east: [-3806, 5240],
  agora_bazaar: [2047, 618], doruk_hospital: [2714, 1270],
};

export const point = ([x, z]) => ({ x, z });
export const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const driveSurfaces = [SURF.asphalt, SURF.service, SURF.concrete, SURF.apron, SURF.paved];

export function legal(p, drive = false) {
  const w = G.world;
  if (!p || !w || !Number.isFinite(p.x) || !Number.isFinite(p.z) ||
      !inCity(p.x, p.z)) return false;
  const s = w.surface(p.x, p.z);
  if (s === SURF.rail || s === SURF.building || (drive && !driveSurfaces.includes(s))) return false;
  return !w.buildings?.some((b) => {
    if (p.x < b.x0 || p.x > b.x1 || p.z < b.z0 || p.z > b.z1) return false;
    let inside = false;
    for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
      const az = b.pts[i * 2 + 1], bz = b.pts[j * 2 + 1];
      const ax = b.pts[i * 2], bx = b.pts[j * 2];
      if ((az > p.z) !== (bz > p.z) && p.x < (bx - ax) * (p.z - az) / (bz - az) + ax) inside = !inside;
    }
    return inside;
  });
}

export function resolve(id, drive = false) {
  const p = G.places?.[id];
  const fallback = sites[id] && point(sites[id]);
  const street = (q) => [SURF.asphalt, SURF.service].includes(G.world.surface(q.x, q.z));
  // The paved paths of a park are drawn like lanes, only narrower.
  const wide = (q) => street(q) && G.world.nearestRoad(q.x, q.z)?.road?.width >= 5;
  if (legal(p, drive)) {
    // A car waits at the kerb, not in the doorway
    if (drive && !street(p)) for (const near of offsetPoints(p, 50, 2)) if (street(near) && legal(near, true)) return near;
    return p;
  }
  if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
    // Never across a lawn: the paved paths of a park are no place for a car.
    if (drive) for (const fits of [wide, street]) for (const near of offsetPoints(p, 70, 2)) if (fits(near) && legal(near, true)) return near;
    for (const near of offsetPoints(p, drive ? 36 : 20, 2)) {
      if (legal(near, drive) && G.world.nearestRoad(near.x, near.z)?.d < 35) return near;
    }
  }
  return legal(fallback, drive) ? fallback : null;
}

export function* offsetPoints(p, max, step) {
  for (let r = step; r <= max; r += step) {
    for (let i = 0; i < 16; i++) {
      const h = i * Math.PI / 8;
      yield { ...p, x: p.x + Math.cos(h) * r, z: p.z + Math.sin(h) * r };
    }
  }
}

export function length(points, street = true) {
  let metres = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const roadA = street && G.world.nearestRoad(a.x, a.z);
    const roadB = street && G.world.nearestRoad(b.x, b.z);
    if (roadA && roadB && roadA.road === roadB.road && (!roadA.road.oneway || roadB.s >= roadA.s)) {
      metres += roadA.d + Math.abs(roadB.s - roadA.s) + roadB.d;
      continue;
    }
    const route = street && G.world.routePoints(a.x, a.z, b.x, b.z);
    let last = a;
    for (const xy of route || []) {
      const p = point(xy);
      metres += gap(last, p);
      last = p;
    }
    metres += gap(last, b);
  }
  return metres;
}

/** Marshals wave the parked cars off the course for the run and put them back afterwards. */
export function sweep(a, stops, r = 3.4) {
  const v = G.vehicles;
  if (!v?.around || !v.clear || !v.stand) return;
  const taken = new Set();
  const mark = (x, z) => v.around(x, z, r + 6, (o) => { if ((o.x - x) ** 2 + (o.z - z) ** 2 <= r * r) taken.add(o); });
  for (let i = 1; i < stops.length; i++) {
    const line = G.world.routePoints(stops[i - 1].x, stops[i - 1].z, stops[i].x, stops[i].z) ?? [];
    let last = [stops[i - 1].x, stops[i - 1].z];
    for (const next of [...line, [stops[i].x, stops[i].z]]) {
      const n = Math.ceil(Math.hypot(next[0] - last[0], next[1] - last[1]) / 4);
      for (let k = 0; k < n; k++) mark(last[0] + (next[0] - last[0]) * k / n, last[1] + (next[1] - last[1]) * k / n);
      last = next;
    }
  }
  lift(a, taken);
}

/** The same for the parked cars round one spot. */
export function empty(a, x, z, r) {
  const v = G.vehicles;
  if (!v?.around || !v.clear || !v.stand) return;
  const taken = new Set();
  v.around(x, z, r + 6, (o) => { if ((o.x - x) ** 2 + (o.z - z) ** 2 <= r * r) taken.add(o); });
  lift(a, taken);
}

function lift(a, taken) {
  const v = G.vehicles;
  for (const o of taken) v.clear(o.x, o.z, 0.05);
  a.own(() => { for (const o of taken) v.stand(o); });
}

export const clock = () => G.sky?.hour ?? G.state?.hour ?? 12;
export const day = () => new Date(G.sky?.date ?? G.state?.date ?? 0).getTime();
export const isKerem = () => G.state?.char === 'kerem';
export const isDefne = () => G.state?.char === 'defne';
export const chapter = (n) => (G.state?.chapter ?? 1) >= n;

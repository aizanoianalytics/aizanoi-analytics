import { SURF } from '../world/data.js';
import { DISTRICTS } from '../data/districts.js';
import { inCity } from '../world/bounds.js';

const WALK = new Set([SURF.walk, SURF.paved, SURF.lawn, SURF.pitch, SURF.yard]);

const PLACES = [
  ['kerem_home', 'door', [-247, 330], 'Linden Court', { style: 'coop', levels: 4, noShops: true }],
  ['defne_office', 'shop', [669, 916], 'Elm Court Property Office', { types: ['estate'] }],
  ['teahouse', 'shop', [-60, 418], 'Copper Kettle Teahouse', { types: ['tea'] }],
  ['netcafe', 'shop', [-96, 472], 'Civciv Arena', { types: ['internet'] }],
  ['stadium_pitch', 'outdoor', [-178, 426], 'Ataevler Five-a-Side Pitch', { park: true }],
  ['park', 'outdoor', [-109, 180], 'Yılmaz Akkılıç Park', { park: true }],
  ['mosque', 'outdoor', [-102, 287], 'Edebali Mosque', {}],
  ['dome_square', 'outdoor', [-70, 300], 'Ataevler Square', {}],
  ['station_ata', 'outdoor', [-819, 903], 'Ataevler / 23 Nisan Station', {}],
  ['station_kuc', 'outdoor', [-1522, 968], 'Küçük Sanayi Station', {}],
  ['station_bes', 'outdoor', [565, 855], 'Beşevler / Barış Station', {}],
  ['market', 'outdoor', [130, 1281], 'Beşevler Covered Market', {}],
  ['old_market', 'outdoor', [582, 575], 'Ataevler Open Market', {}],
  ['covered_market', 'outdoor', [-54, 9], 'Ataevler Covered Market', {}],
  ['industry', 'outdoor', [-950, 1130], 'Küçük Sanayi Estate', {}],
  ['garage', 'facade', [-833, 1249], "Zafer's Garage", { styles: ['industrial'] }],
  ['depot', 'outdoor', [-860, 934], 'Ataevler Minibus Depot', {}],
  ['hospital', 'outdoor', [23, -60], 'Ataevler Medical Centre', {}],
  ['police', 'outdoor', [2030, 370], 'Nilüfer Police Station', {}],
  ['school', 'facade', [104, 512], 'İbrahim Uyar Primary School', { styles: ['school'] }],
  ['dershane', 'door', [612, 889], 'Pusula Study Centre', {}],
  ['cengiz_office', 'facade', [-202, 433], 'Dağdelen Development Office', { styles: ['commercial', 'grand'] }],
  ['site_a', 'outdoor', [-1077, -168], 'Site A', {}],
  ['site_b', 'outdoor', [-1150, 274], 'Site B', {}],
  ['site_c', 'outdoor', [-731, 403], 'Site C', {}],
  ['factory_gate', 'outdoor', [-875, 1280], 'Factory Gate', {}],
  ['warehouse', 'outdoor', [-900, 1268], 'Warehouse', {}],
  ['fuel', 'outdoor', [948, 1056], 'Crossroads Fuel', {}],
  ['fuel_north', 'outdoor', [430, -1080], 'North Gate Fuel', {}],
  ['mall', 'outdoor', [277, -928], 'North Gate Mall', {}],
  ['fsm', 'outdoor', [960, -630], 'FSM Café Street', {}],
  ['club', 'door', [-16, 293], 'Yeşilova Supporters Club', {}],
  ['roundabout', 'outdoor', [-616, 31], 'Durmazlar Roundabout', {}],
  ['underpass', 'outdoor', [-550, 882], 'Ataevler Underpass', {}],
  ['footbridge_s', 'outdoor', [-612, 328], 'South Footbridge', {}],
  ['hill', 'outdoor', [621, 162], 'Harmankent Hill Park', { park: true }],
  ['cemetery', 'outdoor', [1095, 885], 'Beşevler Cemetery', {}],
  ['bank', 'shop', [-716, 673], 'Plane Tree Bank', { types: ['bank'] }],
  ['barber', 'shop', [-224, 237], 'Blue Chair Barber', { types: ['barber', 'hairdresser'] }],
  ['bakery', 'shop', [-236, 231], 'First Light Bakery', { types: ['bakery'] }],
  ['grocer', 'shop', [-65, 418], 'Chestnut Corner Grocer', { types: ['grocer'] }],
  ['clothes', 'shop', [-231, 233], 'Elm Street Clothing', { types: ['clothes'] }],
  ['phoneshop', 'shop', [737, 944], 'Signal Corner', { types: ['phone'] }],
  ['weapons', 'shop', [-532, 379], 'Pine Ridge Outdoor Supplies', { types: ['hardware', 'sports'] }],
  ['scrapyard', 'outdoor', [-850, 1180], 'Scrapyard', {}],
  ['carpark_roof', 'outdoor', [315, -918], 'Retail Park Back Yard', {}],
  ['west_fields', 'outdoor', [-1100, 450], 'West Fields', { park: true }],
  ['north_gate', 'outdoor', [540, -1160], 'North Gate', {}],
  ['station_fsm', 'outdoor', [1360, 1020], 'Fatih Sultan Mehmet Station', {}],
  ['station_nil', 'outdoor', [2434, 985], 'Nilüfer Station', {}],
  ['station_bag', 'outdoor', [2300, -974], 'Bağlarbaşı Station', {}],
  ['station_ihs', 'outdoor', [2925, -260], 'İhsaniye Station', {}],
  ['station_kar', 'outdoor', [3492, 465], 'Karaman Station', {}],
  ['ihsaniye_kebab', 'shop', [2150, 350], 'İhsaniye Ocakbaşı', { types: ['kebab', 'pide'] }],
  ['karaman_bakery', 'shop', [3150, 220], 'Karaman Corner Bakery', { types: ['bakery', 'patisserie'] }],
  ['hurriyet_tea', 'shop', [3880, -80], 'Plane Tree Tea Garden', { types: ['tea', 'cafe'] }],
  ['odunluk_clothes', 'shop', [2780, 1180], 'Odunluk Avenue Outfitters', { types: ['clothes'] }],
  ['fsm_clothes', 'shop', [1720, -250], 'Boulevard Tailor & Wear', { types: ['clothes'] }],
  ['karaman_garage', 'shop', [3212, 200], 'Karaman Tyre & Service', { types: ['tyre'] }],
  ['konak_garage', 'shop', [2118, 1576], 'Beşevler Road Auto Service', { types: ['tyre'] }],
  ['fuel_karaman', 'outdoor', [3420, 902], 'İzmir Yolu East Fuel', {}],
  ['fuel_sogukkuyu', 'outdoor', [4489, 385], 'Soğukkuyu Fuel', {}],
  ['kerem_safehouse_east', 'door', [3050, 250], "Kerem's Karaman Flat", { style: 'apart', levels: 4 }],
  ['defne_safehouse_east', 'door', [2850, 1380], "Defne's Odunluk Flat", { style: 'apart', levels: 4 }],
  ['taxi_nilufer', 'outdoor', [2222, 320], 'Cumhuriyet Square Taxi Rank', {}],
  ['taxi_stadyum', 'outdoor', [4360, 1215], 'Stadyum Taxi Rank', {}],
  ['viewpoint_konak', 'outdoor', [2450, 1700], 'Konak Ridge Overlook', { park: true }],
  ['baris_park', 'outdoor', [2548, 678], 'Barış Parkı', { park: true }],
  ['mihrapli_park', 'outdoor', [3630, 1330], 'Mihraplı Parkı', { park: true }],
  ['hurriyet_park', 'outdoor', [3934, -92], 'Hürriyet Parkı', { park: true }],
  ['bursa_stadium', 'outdoor', [4368, 1154], 'Bursa Şehir Stadyumu', {}],
  ['clock_square', 'outdoor', [2550, 664], 'Saat Kulesi Square', {}],
  ['acemler_bridge', 'outdoor', [4568, 544], 'Tarihi Abdal Köprüsü', {}],
  ['agora_bazaar', 'outdoor', [2047, 618], 'Nilüfer Agora Bazaar', {}],
  ['doruk_hospital', 'outdoor', [2714, 1270], 'Özel Zirve Hospital', {}],
  ['cali_square', 'outdoor', [-3388, 5812], 'Çalı Square', {}],
  ['yaylacik_square', 'outdoor', [-4844, 5256], 'Yaylacık Square', {}],
  ['fuel_cali_road', 'outdoor', [-2762, 3868], 'Çalı Road Fuel', {}],
  ['fuel_ucevler', 'outdoor', [-1077, 2201], 'Üçevler Fuel', {}],
  ['fuel_izmir_west', 'outdoor', [-2510, 866], 'İzmir Yolu West Fuel', {}],
  ['fuel_sanayi', 'outdoor', [-1263, 991], 'Küçük Sanayi Fuel', {}],
  ['cali_grocer', 'shop', [-3388, 5760], 'Village Square Grocer', { types: ['grocer'], apron: true }],
  ['cali_bakery', 'shop', [-3360, 5715], 'Stone Oven Bakery', { types: ['bakery'], apron: true }],
  ['cali_tea', 'shop', [-3408, 5820], 'Çınaraltı Coffeehouse', { types: ['tea', 'cafe'], apron: true }],
  ['cali_barber', 'shop', [-3404, 5823], 'Köşe Barber', { types: ['barber', 'hairdresser'], apron: true }],
  ['cali_garage', 'facade', [-3120, 4850], 'Çalı Auto Service', { styles: ['industrial'] }],
  ['yaylacik_tea', 'shop', [-4844, 5250], 'Yaylacık Coffeehouse', { types: ['tea', 'cafe'], apron: true }],
  ['ucevler_bakery', 'shop', [-1132, 2254], 'Three Houses Bakery', { types: ['bakery', 'patisserie'] }],
  ['cali_safehouse', 'door', [-3436, 5802], 'Çalı Village Flat', { style: 'apart', levels: 2 }],
  ['ucevler_safehouse', 'door', [-1000, 2350], 'Üçevler Flat', { style: 'apart', levels: 3 }],
  ['wrestling_ground', 'outdoor', [-3242, 6176], 'Çalı Wrestling Ground', { park: true }],
  ['founder_tomb', 'outdoor', [-3452, 6143], 'Çalık Halil Dede Tomb', { park: true }],
  ['mehmetcik_park', 'outdoor', [-2943, 5570], 'Mehmetçik Parkı', { park: true }],
  ['cali_industry', 'outdoor', [-2950, 4900], 'Çalı Industrial Zone', {}],
  ['field_ridge', 'outdoor', [-4405, 5428], 'Yaylacık Ridge Fields', {}],
  ['field_plain', 'outdoor', [-4609, 4926], 'Yaylacık Lower Fields', {}],
  ['field_east', 'outdoor', [-3806, 5240], 'Stream Fields', {}],
];
/** Names people use that no border on the map has: [name, x, z, radius]. */
const QUARTERS = [['FSM', 950, -600, 230], ['Küçük Sanayi', -1450, 1260, 480], ['Küçük Sanayi', -860, 1180, 270], ['Acemler', 4440, 1090, 330]];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const inRect = (x, z) => inCity(x, z);

function inside(b, x, z) {
  if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
  let hit = false;
  for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
    const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

function indexBuildings(world) {
  const cells = new Map();
  const cell = 20;
  const key = (i, j) => `${i}:${j}`;
  world.buildings.forEach((b, n) => {
    for (let i = Math.floor(b.x0 / cell); i <= Math.floor(b.x1 / cell); i++)
      for (let j = Math.floor(b.z0 / cell); j <= Math.floor(b.z1 / cell); j++) {
        const k = key(i, j);
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(n);
      }
  });
  return (x, z) => {
    const list = cells.get(key(Math.floor(x / cell), Math.floor(z / cell)));
    if (!list) return false;
    for (const n of list) if (inside(world.buildings[n], x, z)) return true;
    return false;
  };
}

function clearance(world, x, z) {
  let best = 99;
  world.solid.near(x, z, 1.6, (s) => {
    // The railing of one's own steps.
    if (s.ref === 'stoop') return;
    const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
    const d = Math.hypot(x - s.ax - s.tx * t, z - s.az - s.tz * t);
    if (d < best) best = d;
  }, (p) => {
    const d = Math.hypot(x - p.x, z - p.z) - p.r;
    if (d < best) best = d;
  });
  return best;
}

/** `apron`: villages have paving instead of pavements in front of their shops. */
function validOpen(world, free, x, z, min = 1.02, apron = false) {
  const s = world.surface(x, z);
  return inRect(x, z) && (WALK.has(s) || (apron && s === SURF.apron)) && !free(x, z) && clearance(world, x, z) >= min;
}

function roadNear(world, x, z) {
  return world.nearestRoad(x, z, (r) => r.cls !== 'service' && !r.link && !r.tunnel);
}

function frontPoint(s, d = 1.2) {
  return {
    x: s.x + Math.sin(s.heading) * d,
    z: s.z + Math.cos(s.heading) * d,
    heading: s.heading,
  };
}

function farFrom(taken, x, z, gap = 6.2) {
  return taken.every((p) => Math.hypot(p.x - x, p.z - z) >= gap);
}

function faceRoad(world, x, z) {
  const road = world.nearestRoad(x, z);
  return road ? Math.atan2(road.x - x, road.z - z) : 0;
}

function snapShop(world, free, types, target, taken, apron) {
  let best = null;
  let bd = Infinity;
  for (const s of world.shops) {
    if (!types.includes(s.type)) continue;
    const p = frontPoint(s);
    const d = (p.x - target[0]) ** 2 + (p.z - target[1]) ** 2;
    if (d >= bd || !farFrom(taken, p.x, p.z)) continue;
    if (!validOpen(world, free, p.x, p.z, 1, apron)) continue;
    const road = roadNear(world, p.x, p.z);
    if (!road || road.d > 45) continue;
    bd = d;
    best = { ...p, shop: s };
  }
  if (!best) throw new Error(`No shop for ${types.join('/')} near ${target}`);
  if (world.facades) world.facades.open(best.shop);
  else if ('shut' in best.shop) best.shop.shut = false;
  return best;
}

function snapDoor(world, free, pred, target, taken) {
  let best = null;
  let bd = Infinity;
  for (const d of world.doors) {
    if (pred && !pred(d)) continue;
    const p = frontPoint(d);
    const gap = (p.x - target[0]) ** 2 + (p.z - target[1]) ** 2;
    if (gap >= bd || !farFrom(taken, p.x, p.z)) continue;
    if (!validOpen(world, free, p.x, p.z, 1)) continue;
    const road = roadNear(world, p.x, p.z);
    if (!road || road.d > 45) continue;
    bd = gap;
    best = p;
  }
  if (!best) throw new Error(`No door near ${target}`);
  return best;
}

function snapFacade(world, free, styles, target, taken) {
  let best = null;
  let bd = Infinity;
  for (const b of world.buildings) {
    if (!styles.includes(b.style)) continue;
    const e = b.front;
    if (!e) continue;
    const n = Math.max(1, Math.round(e.L / 3.2));
    const k = n >> 1;
    const t = (k + 0.5) / n;
    const wx = e.ax + (e.bx - e.ax) * t;
    const wz = e.az + (e.bz - e.az) * t;
    const p = { x: wx + e.nx * 1.2, z: wz + e.nz * 1.2, heading: Math.atan2(e.nx, e.nz) };
    const gap = (p.x - target[0]) ** 2 + (p.z - target[1]) ** 2;
    if (gap >= bd || !farFrom(taken, p.x, p.z)) continue;
    if (!validOpen(world, free, p.x, p.z, 1)) continue;
    const road = roadNear(world, p.x, p.z);
    if (!road || road.d > 45) continue;
    bd = gap;
    best = p;
  }
  if (!best) throw new Error(`No ${styles.join('/')} front near ${target}`);
  return best;
}

function snapOutdoor(world, free, target, taken, park) {
  const maxR = 55;
  let best = null;
  let bd = Infinity;
  for (let dz = -maxR; dz <= maxR; dz++)
    for (let dx = -maxR; dx <= maxR; dx++) {
      const d = dx * dx + dz * dz;
      if (d >= bd) continue;
      const x = target[0] + dx;
      const z = target[1] + dz;
      if (!farFrom(taken, x, z) || !validOpen(world, free, x, z)) continue;
      const road = roadNear(world, x, z);
      if (!road || road.d > (park ? 120 : 45)) continue;
      bd = d;
      best = { x, z, heading: faceRoad(world, x, z) };
    }
  if (!best) throw new Error(`No open ground near ${target}`);
  return best;
}

export function buildPlaces(world) {
  const free = indexBuildings(world);
  const out = {};
  const taken = [];
  const add = (id, p, name) => {
    const entry = { id, x: p.x, z: p.z, heading: p.heading, name };
    out[id] = entry;
    taken.push(entry);
  };
  for (const [id, kind, target, name, opts = {}] of PLACES) {
    let p;
    if (kind === 'shop') {
      p = snapShop(world, free, opts.types, target, taken, opts.apron);
      world.resign?.(p.shop, id);
    } else if (kind === 'door') {
      const pred = opts.style
        ? (d) => d.b.style === opts.style && (!opts.noShops || !d.b.shops) && d.b.levels >= (opts.levels ?? 0)
        : null;
      p = snapDoor(world, free, pred, target, taken);
    } else if (kind === 'facade') {
      p = snapFacade(world, free, opts.styles, target, taken);
      const hall = world.workshops?.find((s) => Math.hypot(s.x - p.x, s.z - p.z) < 6);
      if (hall) world.resign?.(hall, id);
    } else p = snapOutdoor(world, free, target, taken, !!opts.park);
    add(id, p, name);
  }
  return out;
}

/** `plain`: the mahalle itself, not the name everybody uses for a corner of it. */
export function district(world, x, z, plain = false) {
  if (!plain) for (const [name, qx, qz, r] of QUARTERS) if (Math.hypot(x - qx, z - qz) < r) return name;
  let best = '';
  let bd = Infinity;
  for (const [name, [dx, dz], pts] of DISTRICTS) {
    let hit = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2)
      if ((pts[i + 1] > z) !== (pts[j + 1] > z) && x < ((pts[j] - pts[i]) * (z - pts[i + 1])) / (pts[j + 1] - pts[i + 1]) + pts[i]) hit = !hit;
    if (hit) return name;
    const d = Math.hypot(x - dx, z - dz);
    if (d < bd) [bd, best] = [d, name];
  }
  return best;
}

/** Two roads carry the whole region in their registered names; nobody says them out loud. */
const SHORT = { 'Nilüfer - Orhaneli - Keles - Büyükorhan - Harmancık Yolu': 'Orhaneli Yolu', 'Küçük Sanayi-Kayapa-Ata Bulvarı Kavşağı': 'Küçük Sanayi Kavşağı' };

export function street(world, x, z) {
  const near = world.nearestRoad(x, z);
  if (!near || near.d > 45) return '';
  if (near.road.name) return SHORT[near.road.name] ?? near.road.name;
  const named = world.nearestRoad(x, z, (r) => !!r.name);
  return named && named.d <= 45 ? SHORT[named.road.name] ?? named.road.name : '';
}

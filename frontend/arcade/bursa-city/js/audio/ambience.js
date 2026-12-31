import { G, clamp } from '../core/g.js';
import { PARTS, PLACE, occasion } from './occasions.js';

const zones = {
  market: [76, 'market', 'old_market', 'covered_market', 'agora_bazaar', 'fsm'],
  industry: [96, 'industry', 'garage', 'factory_gate', 'warehouse', 'scrapyard', 'site_a', 'site_b', 'site_c', 'cali_industry', 'cali_garage', 'karaman_garage', 'konak_garage'],
  station: [68, 'station_ata', 'station_bes', 'station_kuc', 'station_fsm', 'station_nil', 'station_bag', 'station_ihs', 'station_kar', 'depot', 'underpass'],
  courtyard: [28, 'mosque', 'founder_tomb'],
  field: [240, 'field_ridge', 'field_plain', 'field_east', 'west_fields'],
  park: [86, 'park', 'hill', 'stadium_pitch', 'baris_park', 'mihrapli_park', 'hurriyet_park', 'mehmetcik_park'],
  road: [63, 'roundabout', 'north_gate', 'fuel', 'fuel_north'],
};
/** The big roads as a string of points; from behind the houses they are one long murmur, from one side. */
const BIG = 11, SEA = 420;
const teahouses = ['teahouse', 'cali_tea', 'yaylacik_tea', 'hurriyet_tea'];
const shops = ['grocer', 'bakery', 'phoneshop', 'mall', 'cali_grocer', 'cali_bakery', 'ucevler_bakery', 'karaman_bakery', 'ihsaniye_kebab'];
const plants = ['site_a', 'site_b', 'site_c', 'industry', 'garage', 'factory_gate', 'cali_industry', 'cali_garage'];
const districts = {
  yard: 0.19, road: 0.22, park: 0.17, field: 0.21, courtyard: 0.16,
  station: 0.20, industry: 0.21, market: 0.31, night: 0.12,
};
// All beds together. Somebody who walks hears the city; at the wheel it steps back behind the engine.
const LIFT = 1.2;
const PEOPLE = new Set(['market', 'teahouse']);
// Dual-layer offsets and slight rate detune so looping ambience beds never repeat noticeably.
const bedLayers = {
  place: [[0.07, 0.984], [0.54, 1.017]],
  traffic: [[0.19, 0.982], [0.67, 1.019]],
  crowd: [[0.23, 0.985], [0.71, 1.016]],
  teahouse: [[0.12, 0.986], [0.59, 1.015]],
  wind: [[0.11, 0.980], [0.58, 1.021]],
  rain: [[0.14, 0.986], [0.62, 1.015]],
  insects: [[0.09, 0.985], [0.57, 1.016]],
  birds: [[0.16, 0.988], [0.64, 1.013]],
  water: [[0.13, 0.984], [0.61, 1.017]],
};
const dist = (a, b) => b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
const nearest = (pos, keys) => keys.map((key) => G.places?.[key]).reduce((a, b) => dist(pos, b) < dist(pos, a) ? b : a, null);

function nearbyPeople(pos) {
  let count = 0;
  for (const list of [G.peds?.list, G.peds?.crowd]) {
    if (!Array.isArray(list)) continue;
    for (const ped of list) {
      if (ped?.pos && dist(pos, ped.pos) < 36) count++;
    }
  }
  return count;
}

export class Ambience {
  constructor(audio) {
    this.a = audio;
    this.live = new Map();
    this.clock = 0;
    this.sceneAt = 0;
    this.detailAt = 2.5;
    this.later = [];
  }

  hasSample(name) {
    return !!this.a.samples?.get(name)?.length;
  }

  bed(key, name, volume, extras = {}) {
    volume *= LIFT;
    extras.bus = PEOPLE.has(name) ? 'voices' : 'ambience';
    const fadeSec = extras.fade ?? 1.3;
    let rec = this.live.get(key);
    if (rec?.name !== name) {
      if (rec) for (const v of rec.voices) v.stop(fadeSec);
      this.live.delete(key);
      rec = null;
    }
    if (!name || volume <= 0.001) {
      if (rec) for (const v of rec.voices) v.stop(fadeSec);
      this.live.delete(key);
      return;
    }
    const dual = !extras.at && bedLayers[key];
    const perVol = dual ? volume * Math.SQRT1_2 : volume;
    if (!rec || !rec.voices.every((v) => v.active)) {
      if (rec) for (const v of rec.voices) v.stop(fadeSec);
      const voices = dual
        ? dual.map(([offset, rate]) => this.a.play(name, { ...extras, loop: true, volume: 0, offset, rate: (extras.rate ?? 1) * rate, priority: 1 }))
        : [this.a.play(name, { ...extras, loop: true, volume: 0, offset: true, priority: 1 })];
      rec = { name, voice: voices[0], voices, volume: 0 };
      this.live.set(key, rec);
    }
    const changed = Math.abs(rec.volume - volume) > 0.002;
    for (let i = 0; i < rec.voices.length; i++) {
      const rate = dual ? (extras.rate ?? 1) * dual[i][1] : extras.rate;
      const patch = rate !== undefined ? { ...extras, rate } : extras;
      rec.voices[i].set(changed ? { ...patch, volume: perVol, fade: fadeSec } : patch);
    }
    if (changed) rec.volume = volume;
  }

  /** Direction and distance of the next big road, looked up now and then. */
  sea(p) {
    if (!this.big) {
      this.big = [];
      for (const r of G.world?.roads ?? []) if (r.width >= BIG && !r.tunnel) for (let i = 0; i < r.pts.length; i++) this.big.push(r.pts[i]);
    }
    let best = null, d = SEA * SEA;
    for (const q of this.big) { const e = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (e < d) { d = e; best = q; } }
    return best && { x: best.x, z: best.z, d: Math.sqrt(d) };
  }

  update(dt, traffic) {
    this.clock += dt;
    while (this.later.length && this.later[0].when <= this.clock) {
      const e = this.later.shift();
      if (e.stop) { e.stop.stop(3); continue; }
      const v = this.a.play(e.name, { at: e.at, loop: e.name === 'siren', volume: e.volume, priority: 0.5, group: 'ambience', bus: 'ambience', loud: true, attack: e.name === 'siren' ? 2 : undefined });
      if (e.name === 'siren') { this.later.push({ when: this.clock + 9, stop: v }); this.later.sort((a, b) => a.when - b.when); }
    }
    const cabin = this.a.inCabin();
    const cabinChanged = this.lastCabin !== undefined && cabin !== this.lastCabin;
    if (!cabinChanged && this.clock < this.sceneAt) return;
    this.lastCabin = cabin;
    this.sceneAt = this.clock + 0.35;
    const bedFade = cabinChanged ? 0.22 : 1.3;
    const p = G.player?.pos ?? { x: 0, y: 0, z: 0 };
    const car = G.player?.vehicle;
    const sky = G.sky;
    const hour = sky?.hour ?? 12;
    const night = clamp(sky?.night ?? (hour < 5.5 || hour >= 21 ? 1 : 0), 0, 1);
    const month = (sky?.date instanceof Date ? sky.date.getUTCMonth() : 5) + 1;
    const weather = sky?.weather ?? 'fair';
    const rain = ['rain', 'storm', 'drizzle'].includes(weather) || sky?.isRaining;
    const surface = G.world?.surface?.(p.x, p.z);
    const road = G.world?.nearestRoad?.(p.x, p.z);
    let area = ['crop', 'soil', 'track', 11, 12, 13].includes(surface) ? 'field'
      : ['lawn', 'grass', 'pitch', 5, 6].includes(surface) ? 'park'
        : (['asphalt', 0].includes(surface) && (traffic >= 1 || night < 0.7)) || (road?.d < 22 && traffic >= 3) ? 'road' : 'yard';
    let strength = -0.05;
    for (const [zone, [range, ...keys]] of Object.entries(zones)) {
      const w = 1 - dist(p, nearest(p, keys)) / range + (this.area === zone ? 0.07 : 0);
      if (w > strength) { area = zone; strength = w; }
    }
    if (area === 'market' && (hour < 7 || hour > 19.5)) area = 'yard';
    this.area = area;
    const people = nearbyPeople(p);
    const crowdFactor = clamp(people / 14, 0, 1);
    const tea = nearest(p, teahouses);
    const teaOpen = !car && hour >= 7 && hour < 22.5;
    const teaEvening = hour >= 21 ? 0.45 : 1;
    const teaIn = G.shops?.active?.kind === 'tea';
    const teaDist = dist(p, tea);
    const teaProx = teaIn ? 1 : teaOpen && teaDist < 13 ? clamp(1 - teaDist / 13, 0, 1) * teaEvening : 0;
    const shopOpen = !car && !!G.shops?.active && !teaIn;
    const indoor = G.covered ? 0.3 : teaIn || shopOpen ? 0.42 : (teaOpen && teaDist < 4.5 && night < 0.5 ? 0.62 : 1);
    const cab = cabin ? 0.34 : indoor;
    const duck = this.a.ducking ? 0.5 + 0.5 * (this.a.duckDeep ?? 0) : 1;
    const scale = cab * duck;
    const cut = cabin ? 1050 : indoor < 0.5 ? 2100 : 8800;
    const busy = Math.min(0.14, traffic * 0.011);
    const rush = (hour >= 7 && hour < 10) || (hour >= 16 && hour < 19.5);
    const main = night > 0.78 && !['road', 'station', 'courtyard', 'field'].includes(area) ? 'night' : area;

    // Real -20 LUFS recordings sit ~5 dB below peak-normalized synth fallbacks, so compensate cleanly per bed.
    const gainFor = (name, mult = 1.65) => this.hasSample(name) ? mult : 1;
    const realTown = this.hasSample('road');

    // Primary district bed: use real recordings where available, avoiding synthetic pink-noise hiss underneath them.
    let placeName = main;
    let placeVol = (districts[main] + (main === 'field' || main === 'courtyard' ? 0 : busy * (main === 'road' ? 0.85 : 0.3))) * scale;
    let placeCut = cut;
    if (main === 'market') {
      const dayCurve = hour >= 10 && hour <= 16 ? 1.0 : 0.82;
      placeVol = (0.15 + 0.075 * crowdFactor) * dayCurve * scale * gainFor('market', 1.65);
      placeCut = cabin ? 1050 : indoor < 0.5 ? 1800 : 6200;
    } else if (main === 'station') {
      placeVol = (0.22 + busy * 0.35) * scale * gainFor('station', 1.65);
      placeCut = cabin ? 1000 : 5400;
    } else if (main === 'industry') {
      const workHours = hour >= 7 && hour <= 19 ? 1.0 : 0.45;
      placeVol = 0.21 * workHours * scale * gainFor('industry', 1.65);
      placeCut = cabin ? 950 : 4600;
    } else if (main === 'field') {
      placeVol = 0.14 * scale * gainFor('field', 1.55);
      placeCut = cabin ? 1050 : 6800;
    } else if (main === 'road') {
      placeVol = (0.2 + busy * 0.74) * scale * gainFor('road', 1.55);
    } else if (realTown && ['yard', 'park', 'courtyard', 'night'].includes(main)) {
      // Distant town traffic hum replaces generic synth noise in quiet districts; volume follows district & time of day.
      placeName = 'road';
      const baseTown = main === 'yard' ? 0.11 : main === 'park' ? 0.075 : main === 'courtyard' ? 0.055 : 0.04;
      placeVol = (baseTown + busy * 0.45) * (rush ? 1.18 : 1) * (1 - night * 0.52) * scale * gainFor('road', 1.55);
      placeCut = cabin ? 820 : main === 'yard' ? 2200 : 1550;
    }
    this.bed('place', placeName, placeVol, { cut: placeCut, fade: bedFade });

    // Extra traffic layer when vehicles are nearby in non-road districts.
    const extraRoad = !['road', 'field'].includes(placeName) && traffic > 0;
    this.bed('traffic', extraRoad ? 'road' : null, busy * scale * (rush ? 1.15 : 0.65) * (1 - night * 0.65) * gainFor('road', 1.55), { cut: cabin ? 1000 : 4200, fade: bedFade });

    // Tea house indoor murmur bed when near or inside a tea house (Copper Kettle, Çınaraltı, Yaylacık, Plane Tree).
    this.bed('teahouse', teaProx > 0.04 ? 'teahouse' : null, (0.12 + 0.17 * teaProx) * duck * gainFor('teahouse', 1.6), { cut: 2200 + 2000 * teaProx, fade: bedFade });

    // Nearby pedestrian murmur outside market districts and tea houses when several people gather.
    const streetCrowd = main !== 'market' && teaProx < 0.35 && !rain && night < 0.7 && people >= 3 && this.hasSample('market');
    this.bed('crowd', streetCrowd ? 'market' : null, clamp((people - 2) / 16, 0, 1) * 0.24 * scale, { cut: cabin ? 900 : indoor < 0.5 ? 1200 : 3200, fade: bedFade });

    // Wind through trees (or lodos/storm gusts).
    const gust = weather === 'lodos' || weather === 'storm';
    const windName = gust ? 'lodos' : 'wind';
    const windVol = (gust ? 0.26 : area === 'field' ? 0.14 : area === 'park' ? 0.085 : area === 'courtyard' ? 0.045 : 0.065)
      * scale * (0.86 + 0.14 * Math.sin(this.clock * 0.31)) * gainFor(windName, 1.5);
    this.bed('wind', windName, windVol, { cut: cabin ? 950 : indoor < 0.5 ? 1600 : 5400, fade: bedFade });

    // Steady rain on street (or car roof when inside a closed cabin; never rain_roof on motorbikes or outside views).
    const wet = cabin ? 'rain_roof' : weather === 'drizzle' ? 'rain' : 'rain_heavy';
    const rainCut = cabin ? (this.hasSample('rain_roof') ? 3800 : 1800) : indoor < 0.5 ? 2400 : 7400;
    this.bed('rain', rain ? wet : null, (weather === 'drizzle' ? 0.14 : 0.19) * (cabin ? 0.78 : indoor) * duck * gainFor(wet, 1.5), { cut: rainCut, fade: bedFade });

    // Morning & daytime town sparrows (strongest 05:30–10:30, softer afternoon, silent at night or in rain).
    const birdPlace = ['yard', 'park', 'field', 'courtyard', 'market'].includes(area);
    const birdDay = hour >= 5.5 && hour <= 19.5 && !rain && night < 0.4 && birdPlace && this.hasSample('sparrows');
    const dawnBoost = hour < 10.5 ? 1.0 : hour < 16.5 ? 0.38 : 0.55;
    const areaBird = area === 'park' ? 1.05 : area === 'yard' ? 0.92 : area === 'field' ? 0.72 : area === 'courtyard' ? 0.42 : 0.26;
    this.bed('birds', birdDay ? 'sparrows' : null, 0.145 * dawnBoost * areaBird * scale, { cut: cabin ? 1100 : indoor < 0.5 ? 2100 : 7800, fade: bedFade });

    // Crickets active May–October in Bursa parks, yards, fields and courtyards at night.
    const cricketPlace = ['park', 'yard', 'field', 'courtyard'].includes(area);
    this.bed('insects', month >= 5 && month <= 10 && !rain && night > 0.4 && cricketPlace ? 'crickets' : null, 0.085 * night * scale * gainFor('crickets', 1.65), { cut: cabin ? 1000 : indoor < 0.5 ? 2100 : 6800, fade: bedFade });

    // Mosque courtyard şadırvan stone fountain water murmur.
    this.bed('water', area === 'courtyard' && !rain ? 'fountain' : null, 0.142 * scale * gainFor('fountain', 1.75), { cut: cabin ? 900 : 4800, fade: bedFade });

    // The big road behind the houses: a murmur from its side, wider and duller the further off.
    if (this.clock >= (this.seaAt ?? 0)) { this.seaAt = this.clock + 1.6; this.seaRoad = this.sea(p); }
    const sea = this.seaRoad;
    const hum = sea && sea.d > 14 && area !== 'road' ? clamp(1 - sea.d / SEA, 0, 1) ** 1.4 * (rush ? 1.2 : 1) * (1 - 0.55 * night) : 0;
    const k = sea ? 9 / Math.max(9, sea.d) : 1;
    this.bed('sea', hum > 0.03 && realTown ? 'road' : null, 0.2 * hum * scale, { at: sea ? { x: p.x + (sea.x - p.x) * k, y: p.y + 10, z: p.z + (sea.z - p.z) * k } : null, near: true, rate: 0.94, cut: (cabin ? 500 : 520 + 2100 * hum) * (indoor < 0.5 ? 0.6 : 1), fade: 1.6 });

    const shop = nearest(p, shops);
    this.bed('shop', !car && hour >= 7 && hour <= 22 && (shopOpen || dist(p, shop) < 18) ? 'refrigerator' : null, (shopOpen ? 0.14 : 0.11) * duck, { at: shopOpen ? null : shop });
    if (this.clock >= this.detailAt) this.detail(p, area, hour, night, rain, scale);
  }

  detail(p, area, hour, night, rain, scale) {
    const pick = (items) => items[Math.floor(Math.random() * items.length)];
    let name, at;
    const tea = nearest(p, teahouses);
    const plant = nearest(p, plants);
    const school = G.places?.school;
    const market = nearest(p, zones.market.slice(1));
    const month = (G.sky?.date?.getUTCMonth?.() ?? 5) + 1;
    const extra = occasion({ h: hour, a: area, month, wet: G.sky?.wet ?? 0, rain, night, car: !!G.player?.vehicle, shop: dist(p, nearest(p, shops)) < 26 }, this.lastExtra, [Math.random() * 0.9, Math.random()]);
    if (extra) {
      this.lastExtra = name = extra;
      const [far, up] = PLACE[extra];
      const angle = Math.random() * Math.PI * 2;
      at = { x: p.x + Math.sin(angle) * far, y: (p.y ?? 0) + up, z: p.z + Math.cos(angle) * far };
    } else if (area === 'courtyard' && !rain) {
      name = night > 0.55 ? null : 'doves';
      const angle = Math.random() * Math.PI * 2;
      at = { x: p.x + Math.sin(angle) * 11, y: (p.y ?? 0) + 4, z: p.z + Math.cos(angle) * 11 };
    } else if (dist(p, tea) < 13 && hour >= 7 && hour < 22.5) {
      name = pick(['tavla', 'tea_glass']); at = tea;
    } else if (dist(p, school) < 46 && hour >= 8 && hour < 16 && !rain) {
      name = pick(['playground', 'playground', 'school_bell']); at = school;
    } else if (area === 'industry' && dist(p, plant) < 61 && hour >= 8 && hour < 18 && !rain) {
      name = pick(['drill', 'hammer', 'saw']); at = plant;
    } else if (area === 'market' && dist(p, market) < 46 && !rain) {
      name = 'simit_bell'; at = market;
    } else if (!rain || night > 0.6) {
      name = night > 0.55
        ? pick(['dogs', 'cats'])
        : area === 'field'
          ? pick(['doves', 'doves', 'crows'])
          : area === 'park'
            ? pick(['doves', 'sparrows', 'playground'])
            : hour < 10
              ? pick(['doves', 'sparrows', 'dogs'])
              : pick(['doves', 'crows', 'dogs', 'seagulls']);
      const angle = Math.random() * Math.PI * 2;
      const range = 11 + Math.random() * 14;
      at = { x: p.x + Math.sin(angle) * range, y: (p.y ?? 0) + (['seagulls', 'crows', 'sparrows', 'doves'].includes(name) ? 5 : 0), z: p.z + Math.cos(angle) * range };
    }
    if (name && !G.covered) {
      const boost = this.hasSample(name) && ['doves', 'playground'].includes(name) ? 1.45 : 1;
      const volume = scale * (area === 'industry' ? 0.5 : 0.72) * boost;
      const parts = PARTS[name];
      if (parts) {
        // Spread to the side, along the line that crosses the direction of the sound.
        const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) || 1;
        for (const [part, wait, loud, aside] of parts) this.later.push({ when: this.clock + wait * (0.85 + Math.random() * 0.3), name: part, at: { x: at.x - dz / d * aside, y: at.y, z: at.z + dx / d * aside }, volume: volume * loud });
        this.later.sort((a, b) => a.when - b.when);
      } else this.a.play(name, { at, loop: false, volume, priority: 0, group: 'ambience', bus: 'ambience' });
    }
    this.detailAt = this.clock + (night > 0.6 ? 7 : 4.5) + Math.random() * 7;
  }
}

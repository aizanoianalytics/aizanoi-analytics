// The painted country. One analytic function gives height, colour and surface
// pattern; the simulation reads heights from it, the renderer bakes it into
// scrolling textures, so both always agree.
//
// Hills are overlapping domes, one flat colour each, the way sixteenth-century
// Ottoman topographic miniatures build a landscape out of separate mounds.
import { hash2, rand2, vnoise, fbm, ridged, clamp, mix, smooth } from './noise.js';

export const PATTERN = Object.freeze({
  meadow: 0,
  field: 1,
  rock: 2,
  sand: 3,
  salt: 4,
  snow: 5,
  forest: 6,
  fieldB: 7,
  paving: 8,
});

const RICH = 1.32; // miniature pigments sit a little deeper than their swatches
const hex = (s) =>
  s.split(' ').map((c) => {
    const v = [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)],
      m = v[0] * 0.3 + v[1] * 0.55 + v[2] * 0.15;
    return v.map((x) => clamp((m + (x - m) * RICH) * 0.955, 0, 255));
  });
const PAL = {
  meadow: hex('b7c98d 9fbb86 c9cf96 a9c3a0 d6d3a0 93b394'),
  blossom: hex('c3a9c9 e2b1ad b7c98d efc7a2 a7bfd0 cfd39b'),
  forest: hex('5f8f70 74a07a 8fb083 5d8a83 86a86f 6f9a8f'),
  high: hex('b59fc4 9fb0cf c9b0c8 d8c3cf a8a3c6 bfc7d8'),
  steppe: hex('e3c98c d9b777 e8d6a1 cfc08a dba98a e6bf8f'),
  phrygia: hex('e8bf9b dba08f edd3a8 c99aa6 e3ad80 d7b7b0'),
  salt: hex('f6efe6 f3e2dc eee9ec f7eee0 f0dcd8 ecece6'),
  taurus: hex('a99bc0 c6a5b4 8fa9b8 d9b9a4 9d93b8 b6b9c9'),
  coast: hex('b3c78e d9cf9a c8b98a a3bd97 e4c497 bcae92'),
  desert: hex('ecc68f e2ac7f f0d3a1 dd9d81 e8b98c d8a68e'),
  savanna: hex('d8b45e c3b062 cf9f52 a9ab5c b8a452 dfb873'),
  granite: hex('b9604e c97a58 a4505a d08f6a 9a5a72 c26a5c'),
  tuff: hex('f3dfc6 edcdb0 f6e6d3 e8bfae f0d5c0 e3c7c0'),
  poppy: hex('93bd6c a9cb78 d8bd58 c4604c 9fc57c dc95a2 b4cf83 dcc56a'),
  delta: hex('9cc07e b4cd86 86b27d c7d48f a0bf8b 7fae84'),
  crop: hex('ead07a c9cf7a 9fbf72 d99b62 e7b95a b6c98c d8c79a c96f58 a8b56a f0dda0'),
};

function pick(palette, id, o) {
  const c = palette[id % palette.length];
  const k = 0.95 + ((id >>> 8) & 15) * 0.0065;
  o.r = c[0] * k;
  o.g = c[1] * k;
  o.b = c[2] * k;
}

/** Overlapping parabolic mounds. Writes o.id (winning mound) and o.crease (0..1). */
function mounds(x, s, cell, amp, seed, o) {
  const gx = Math.floor(x / cell),
    gs = Math.floor(s / cell);
  let first = 0,
    second = 0,
    id = hash2(gx, gs, seed + 5);
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const h = hash2(gx + i, gs + j, seed);
      const cx = (gx + i + 0.15 + (h & 255) / 364) * cell;
      const cs = (gs + j + 0.15 + ((h >>> 8) & 255) / 364) * cell;
      const r = cell * (0.62 + ((h >>> 16) & 255) / 640);
      const dx = (x - cx) / r,
        ds = (s - cs) / r;
      const d = dx * dx + ds * ds;
      if (d >= 1) continue;
      const top = amp * (0.45 + ((h >>> 24) & 255) / 430) * (1 - d) * (1 - d * 0.35);
      if (top > first) {
        second = first;
        first = top;
        id = h;
      } else if (top > second) second = top;
    }
  o.id = id;
  o.crease = clamp(1 - (first - second) / (amp * 0.085), 0, 1) * (second > amp * 0.03 ? 1 : 0);
  return first;
}

/** Patchwork fields, rotated by region, each with its own crop and furrow direction. */
function fields(x, s, seed, o) {
  const region = hash2(Math.floor(x / 620), Math.floor(s / 620), seed + 77);
  const a = ((region & 255) / 255 - 0.5) * 1.1,
    ca = Math.cos(a),
    sa = Math.sin(a);
  const w = vnoise(x / 150, s / 150, seed + 3) * 9;
  const u = (x * ca - s * sa + w) / 96,
    v0 = (x * sa + s * ca + w) / 62;
  const cu = Math.floor(u),
    v = v0 + rand2(cu, 9, seed) * 0.8,
    cv = Math.floor(v);
  const h = hash2(cu, cv, seed + 21);
  o.p = PATTERN.field;
  // The fine texture carries a neutral wash; the fragment shader draws the plots.
  if (o.fine) {
    o.r = 205;
    o.g = 196;
    o.b = 122;
    o.id = h;
    return;
  }
  const c = PAL.crop[h % PAL.crop.length];
  // Far away the plots melt toward one another.
  o.r = c[0] * 0.55 + 86;
  o.g = c[1] * 0.55 + 82;
  o.b = c[2] * 0.55 + 46;
  o.id = h;
}

const BIOMES = {
  // Lake country: soft mounds, orchards, small fields between them.
  gol(x, s, seed, o) {
    const m = mounds(x, s, 330, 72, seed, o);
    const base = 9 + fbm(x / 500, s / 500, 2, seed + 9) * 7;
    o.h = base + m;
    if (m < 7) fields(x, s, seed, o);
    else {
      pick(m > 45 ? PAL.blossom : PAL.meadow, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = 1;
  },
  // A long forested mountain with a snow cap, crossed on its windward side.
  dag(x, s, seed, o) {
    const m = mounds(x, s, 300, 74, seed, o);
    const r = ridged(x / 1500 + 3.1, s / 980, 3, seed + 40);
    const big = smooth(0.12, 0.95, r) * 300;
    o.h = 16 + big + m * (0.55 + r * 0.5);
    if (o.h > 330) {
      pick(PAL.salt, o.id, o);
      o.p = PATTERN.snow;
    } else if (o.h > 235) {
      pick(PAL.high, o.id, o);
      o.p = PATTERN.rock;
    } else if (o.h > 60) {
      pick(PAL.forest, o.id, o);
      o.p = PATTERN.forest;
    } else {
      pick(PAL.meadow, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = o.h > 260 ? 0.3 : 0.85;
  },
  // High plain: patchwork fields to the horizon, low mounds floating on it.
  ova(x, s, seed, o) {
    const mask = smooth(-0.15, 0.35, fbm(x / 1100, s / 1100, 2, seed + 60));
    const m = mounds(x, s, 420, 66, seed, o) * mask;
    o.h = 14 + fbm(x / 700, s / 700, 2, seed + 61) * 6 + m;
    if (m < 6) fields(x, s, seed, o);
    else {
      pick(PAL.blossom, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = 1;
  },
  // Phrygian tuff: banded mesas with cliffs and dry valleys.
  frig(x, s, seed, o) {
    const n = fbm(x / 520, s / 460, 3, seed + 80) * 0.5 + 0.5;
    const t1 = smooth(0.42, 0.485, n),
      t2 = smooth(0.57, 0.625, n),
      t3 = smooth(0.7, 0.75, n);
    const m = mounds(x, s, 210, 30, seed, o);
    o.h = 12 + t1 * 62 + t2 * 58 + t3 * 46 + m * 0.8;
    const cliff = (t1 > 0.04 && t1 < 0.96) || (t2 > 0.04 && t2 < 0.96) || (t3 > 0.04 && t3 < 0.96);
    if (cliff) {
      const band = Math.floor(o.h / 9);
      pick(PAL.phrygia, hash2(band, 1, seed), o);
      o.r *= 0.96;
      o.g *= 0.93;
      o.b *= 0.93;
      o.p = PATTERN.rock;
      o.crease = 0;
    } else if (t1 <= 0.04 && m < 8) {
      fields(x, s, seed, o);
    } else {
      pick(t1 > 0.5 ? PAL.phrygia : PAL.steppe, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = 1.05;
  },
  // The salt lake: a blinding flat that makes no lift, with steppe around it.
  tuz(x, s, seed, o) {
    const edge = fbm(x / 800, s / 800, 3, seed + 90) * 260;
    const land = smooth(260, 520, Math.abs(x + Math.sin(s / 900) * 260) + edge);
    const m = mounds(x, s, 380, 58, seed, o);
    o.h = 1.6 + land * (9 + m);
    if (land < 0.32) {
      const id = hash2(Math.floor((x + edge) / 240), Math.floor(s / 300), seed);
      pick(PAL.salt, id, o);
      o.p = PATTERN.salt;
      o.heat = 0;
      o.crease = 0;
    } else {
      pick(PAL.steppe, o.id, o);
      o.p = m < 6 ? PATTERN.sand : PATTERN.meadow;
      o.heat = 1.15;
    }
  },
  // Taurus: high serrated ranges; the pass snakes between them.
  toros(x, s, seed, o) {
    const pass = Math.sin(s / 760) * 330 + Math.sin(s / 310 + 2) * 90;
    const wall = smooth(110, 640, Math.abs(x - pass));
    const r = ridged(x / 760, s / 640, 4, seed + 100);
    const m = mounds(x, s, 240, 50, seed, o);
    o.h = 40 + wall * (70 + r * 370) + m * (0.5 + wall * 0.7);
    if (o.h > 345) {
      pick(PAL.salt, o.id, o);
      o.p = PATTERN.snow;
    } else if (o.h > 170) {
      pick(PAL.taurus, o.id, o);
      o.p = PATTERN.rock;
    } else if (o.h > 78) {
      pick(PAL.forest, o.id, o);
      o.p = PATTERN.forest;
    } else {
      pick(PAL.coast, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = o.h > 280 ? 0.25 : 0.8;
  },
  // The gulf: land hugs the left, open water lies on the straight line.
  deniz(x, s, seed, o) {
    const shore = -330 + Math.sin(s / 620 + 0.6) * 210 + fbm(s / 260, 4.2, 2, seed + 120) * 90;
    const land = smooth(-60, 260, shore - x);
    const isl = smooth(0.3, 0.62, vnoise(x / 420 + 7, s / 420, seed + 121));
    const m = mounds(x, s, 300, 82, seed, o);
    o.h = -22 + Math.max(land * (31 + m * (0.4 + smooth(100, 900, shore - x))), isl * (28 + m * 0.7));
    if (o.h < 3.2) {
      o.r = 240;
      o.g = 222;
      o.b = 178;
      o.p = PATTERN.sand;
      o.crease = 0;
    } else {
      pick(PAL.coast, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = o.h > 1 ? 0.95 : 0;
  },
  // Dune sea, with table rocks.
  col(x, s, seed, o) {
    const w = vnoise(x / 420, s / 420, seed + 130) * 120;
    const t = (s + x * 0.35 + w) / 190,
      f = t - Math.floor(t);
    const dune = f < 0.72 ? f / 0.72 : (1 - f) / 0.28;
    const amp = 12 + 22 * (vnoise(x / 600, s / 600, seed + 131) * 0.5 + 0.5);
    const mesa = smooth(0.42, 0.5, vnoise(x / 480 + 11, s / 480, seed + 132)) * 88;
    o.id = hash2(Math.floor(t), Math.floor((x + w) / 460), seed + 133);
    o.h = 10 + dune * dune * (3 - 2 * dune) * amp * (mesa > 1 ? 0.4 : 1) + mesa;
    o.crease = f > 0.7 && f < 0.75 && mesa < 1 ? 0.75 : 0;
    pick(PAL.desert, o.id, o);
    if (mesa > 2 && mesa < 86) {
      pick(PAL.phrygia, hash2(Math.floor(o.h / 10), 3, seed), o);
      o.p = PATTERN.rock;
    } else o.p = PATTERN.sand;
    o.heat = 1.25;
  },
  // Golden grass to the horizon, with worn granite domes standing out of it.
  savan(x, s, seed, o) {
    const m = mounds(x, s, 460, 34, seed, o);
    const id = o.id,
      crease = o.crease;
    const k = vnoise(x / 175 + 5, s / 175, seed + 151),
      kop = smooth(0.42, 0.86, k);
    o.h = 11 + fbm(x / 800, s / 800, 2, seed + 150) * 5 + m * 0.7 + Math.sqrt(kop) * 58;
    if (kop > 0.03) {
      pick(PAL.granite, hash2(Math.floor(o.h / 17), 2, seed), o);
      o.r = mix(o.r, 214, 0.35);
      o.g = mix(o.g, 168, 0.35);
      o.b = mix(o.b, 130, 0.35);
      o.p = PATTERN.rock;
      o.crease = 0;
    } else {
      pick(PAL.savanna, id, o);
      o.p = PATTERN.meadow;
      o.crease = crease * 0.6;
    }
    o.heat = 1.15;
  },
  // Sinai: red granite in hard ridges over pale wadis.
  sina(x, s, seed, o) {
    const wadi = Math.sin(s / 640 + 1) * 260 + Math.sin(s / 270) * 70;
    const wall = smooth(90, 620, Math.abs(x - wadi));
    const r = ridged(x / 560, s / 520, 4, seed + 160);
    const m = mounds(x, s, 190, 34, seed, o);
    o.h = 18 + wall * (46 + r * 280) + m * (0.35 + wall * 0.6);
    if (o.h > 62) {
      pick(PAL.granite, hash2(Math.floor((o.h + x * 0.05) / 34), Math.floor(x / 240), seed), o);
      o.p = PATTERN.rock;
      o.crease *= 0.5;
    } else {
      pick(PAL.desert, o.id, o);
      o.p = PATTERN.sand;
    }
    o.heat = 1.1;
  },
  // Cappadocia: pale tuff pleated into ribs and valleys, orchards along the bottom.
  kapa(x, s, seed, o) {
    const n = fbm(x / 640, s / 560, 2, seed + 170) * 0.5 + 0.5;
    const plateau = smooth(0.44, 0.6, n);
    const w = vnoise(x / 260, s / 260, seed + 171) * 60;
    const rib = Math.abs(Math.sin((x + w) / 34 + Math.sin(s / 90) * 0.8));
    const flank = plateau * (1 - plateau) * 4;
    const m = mounds(x, s, 300, 44, seed, o);
    o.h = 12 + plateau * 80 + flank * rib * 32 + m * (0.4 + plateau * 0.5);
    if (flank > 0.24) {
      pick(PAL.tuff, hash2(Math.floor(o.h / 20), 4, seed), o);
      o.p = PATTERN.rock;
      o.crease = rib < 0.12 ? 0.55 : 0;
    } else if (plateau < 0.5) {
      if (m < 9) fields(x, s, seed, o);
      else {
        pick(PAL.blossom, o.id, o);
        o.p = PATTERN.meadow;
      }
    } else {
      pick(o.id & 256 ? PAL.tuff : PAL.steppe, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = 1;
  },
  // The home plain in April: young wheat, poppies and orchards in flower.
  bahar(x, s, seed, o) {
    const mask = smooth(-0.25, 0.3, fbm(x / 900, s / 900, 2, seed + 180));
    const m = mounds(x, s, 380, 78, seed, o) * mask;
    o.h = 13 + fbm(x / 700, s / 700, 2, seed + 181) * 6 + m;
    if (m < 6 && o.id & 512) {
      fields(x, s, seed, o);
      o.p = PATTERN.fieldB;
      if (!o.fine) {
        o.r *= 0.86;
        o.g *= 1.02;
      }
    } else {
      pick(PAL.poppy, o.id, o);
      o.p = PATTERN.meadow;
    }
    o.heat = 0.95;
  },
  // Black-earth valley inside the desert.
  nil(x, s, seed, o) {
    const river = Math.sin(s / 700) * 190;
    const d = Math.abs(x - river + fbm(x / 300, s / 300, 2, seed + 140) * 70);
    const out = smooth(560, 760, d);
    if (out < 0.5) {
      fields(x, s, seed, o);
      const g = PAL.delta[o.id % PAL.delta.length];
      if (o.fine || o.id & 1024) {
        o.r = g[0];
        o.g = g[1];
        o.b = g[2];
      }
      o.p = PATTERN.fieldB;
      o.h = 6 + out * 14;
      o.crease = 0;
      o.heat = 0.8;
    } else {
      BIOMES.col(x, s, seed, o);
      o.h = 6 + out * 8 + (o.h - 6) * smooth(0.5, 1, out);
    }
    const bed = smooth(120, 62, Math.abs(x - river));
    o.h = mix(o.h, -13, bed);
  },
};

const scratchA = {},
  scratchB = {};
const blank = (o) => {
  o.h = 0;
  o.r = o.g = o.b = 200;
  o.p = 0;
  o.heat = 1;
  o.crease = 0;
  o.id = 0;
};
const BLEND = 420;

/**
 * route.segments: [{ biome, len }], laid end to end along the journey.
 * route.features: lakes, rivers and level pads for landmarks, in route space
 * (x across, s along). World z is -s.
 */
export function createTerrain(route, seed) {
  const segs = [];
  let at = 0;
  for (const g of route.segments) {
    segs.push({ fn: BIOMES[g.biome], biome: g.biome, from: at, to: at + g.len });
    at += g.len;
  }
  const loop = route.endless ? at : 0;
  const features = route.features || [];

  function segmentAt(s) {
    if (loop) s = ((s % loop) + loop) % loop;
    for (let i = 0; i < segs.length; i++) if (s < segs[i].to) return i;
    return segs.length - 1;
  }

  function sample(x, z, o) {
    const s = -z;
    let ls = s;
    if (loop) ls = ((s % loop) + loop) % loop;
    const i = segmentAt(s),
      g = segs[i];
    blank(o);
    g.fn(x, s, seed, o);
    const next = i + 1 < segs.length ? segs[i + 1] : loop ? segs[0] : null;
    if (next && ls > g.to - BLEND) {
      const t = smooth(g.to - BLEND, g.to, ls);
      blank(scratchA);
      scratchA.fine = o.fine;
      next.fn(x, s, seed, scratchA);
      const jag = t + vnoise(x / 90, s / 90, seed + 200) * 0.22 * (t > 0.02 && t < 0.98 ? 1 : 0);
      const h = mix(o.h, scratchA.h, t);
      if (jag > 0.5) {
        o.r = scratchA.r;
        o.g = scratchA.g;
        o.b = scratchA.b;
        o.p = scratchA.p;
        o.crease = scratchA.crease;
        o.id = scratchA.id;
      }
      o.h = h;
      o.heat = mix(o.heat, scratchA.heat, t);
    }
    for (let k = 0; k < features.length; k++) {
      const f = features[k];
      if (f.type === 'lake') {
        const dx = (x - f.x) / f.rx,
          ds = (s - f.s) / f.rs;
        const d = Math.sqrt(dx * dx + ds * ds) + vnoise(x / 170, s / 170, seed + 210) * 0.13;
        if (d < 1.35) {
          const t = smooth(1.3, 0.86, d);
          o.h = mix(o.h, -16, t);
          if (o.h < 3) {
            o.r = 236;
            o.g = 219;
            o.b = 176;
            o.p = PATTERN.sand;
            o.crease = 0;
          }
          if (o.h < 0.4) o.heat = 0;
        }
      } else if (f.type === 'river') {
        if (s < f.from - 200 || s > f.to + 200) continue;
        const c = f.x + Math.sin(s / f.wave + (f.phase || 0)) * f.sway;
        const d = Math.abs(x - c);
        if (d < f.width * 4) {
          const ends = smooth(f.from - 200, f.from, s) * smooth(f.to + 200, f.to, s);
          const t = smooth(f.width * 4, f.width, d) * ends;
          o.h = mix(o.h, 5, t * 0.85);
          const bed = smooth(f.width, f.width * 0.55, d) * ends;
          o.h = mix(o.h, -7, bed);
          if (d < f.width * 1.25 && ends > 0.4) {
            o.r = 236;
            o.g = 219;
            o.b = 176;
            o.p = PATTERN.sand;
            o.crease = 0;
          }
        }
      } else if (f.type === 'pad') {
        const dx = x - f.x,
          ds = s - f.s,
          d = Math.sqrt(dx * dx + ds * ds);
        if (d < f.r * 2.1) {
          const t = smooth(f.r * 2.1, f.r, d);
          o.h = mix(o.h, f.h, t);
          if (d < f.r * 1.05 && f.color) {
            o.r = f.color[0];
            o.g = f.color[1];
            o.b = f.color[2];
            o.p = f.p ?? PATTERN.paving;
            o.crease = 0;
          }
        }
      }
    }
    return o;
  }

  return {
    seed,
    route,
    sample,
    height(x, z) {
      return sample(x, z, scratchB).h;
    },
    /** Ground a bird meets: land or the water surface. */
    floor(x, z) {
      return Math.max(0, sample(x, z, scratchB).h);
    },
    heat(x, z) {
      sample(x, z, scratchB);
      return scratchB.h < 0.3 ? 0 : scratchB.heat;
    },
    biomeAt(z) {
      return segs[segmentAt(-z)].biome;
    },
    length: at,
  };
}

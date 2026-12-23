/**
 * city-data.js — Compact Aizanoi AD 225 · Blender-kit reconstruction layout.
 * Compressed ~55% vs the 1:1 survey map: same monuments, same ids, same
 * evidence discipline; all building geometry resolves to studio-authored
 * CC0 GLB kit pieces (frontend/worlds/aizanoi-225/assets/).
 *
 * SURVEY FRAME. Everything authored in this file is written like a map: +x is
 * east and +z is NORTH (theatre-stadium and mosaic bath north of the temple,
 * macellum and bouleuterion south of it). The scene is right-handed with +y up,
 * where an east +x makes +z SOUTH. `toWorld()` below is the one place that
 * converts; without it the whole city was mirrored and the HUD compass read
 * "N" while the visitor walked into the "Southern Civic" district.
 * Adapted from DPU Aizanoi Excavation data, Tandoğan & Erdoğan (2020), and Özer & Özcan (2022).
 */

export const CITY = {
  id: 'aizanoi-225',
  title: 'AIZANOI · AD 225',
  subtitle: 'Roman Phrygia: The Temple of Zeus, Penkalas River & The Theatre-Stadium Complex',
  scaleMetres: 800,
  period: 'c. AD 225',
  boundary: 'Penkalas Valley Urban Core (compact reconstruction)',
  description: 'A 3D reconstruction of Roman Aizanoi in Phrygia that you can walk through: the Temple of Zeus above its vaulted chamber, the round Macellum (where Diocletian’s Edict on Maximum Prices was carved in AD 301, about 75 years after this scene), the theatre and stadium on one axis, and the bridges over the Penkalas. The monuments stand where the archaeological survey puts them, on a plan drawn closer together than the real one.',
};

export const SOURCES = [
  { id: 'temple', title: 'DPU Aizanoi — Temple of Zeus', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13884/temple-of-zeus-in-aizanoi' },
  { id: 'stadium', title: 'DPU Aizanoi — Theatre–Stadium', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13885/theatre-stadion-structure-complex' },
  { id: 'agora', title: 'DPU Aizanoi — Agora & Propylon', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13886/agora-and-the-propylon' },
  { id: 'bath', title: 'DPU Aizanoi — Great Bath–Palaestra', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13888/roman-bath-palaestra-structure-complex' },
  { id: 'mosaic', title: 'DPU Aizanoi — Mosaic Bath', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13889/mosaic-bath' },
  { id: 'street', title: 'DPU Aizanoi — Colonnaded Street', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13890/columned-street' },
  { id: 'macellum', title: 'DPU Aizanoi — Macellum (Price Edict)', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13891/macellum' },
  { id: 'odeon', title: 'DPU Aizanoi — Odeon / Bouleuterion', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13892/odeon-bouleterion' },
  { id: 'river', title: 'DPU Aizanoi — Penkalas & Bridges', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13894/penkalas-and-the-bridges' },
  { id: 'meter', title: 'DPU Aizanoi — Meter Steunene Sanctuary', url: 'https://aizanoi.dpu.edu.tr/en/index/sayfa/13893/sacred-place-of-the-meter-steunene-cybele' }
];

export const REGIONS = [
  { id: 'sanctuary', name: 'Zeus Sanctuary & Civic Core', x: -55, z: -10, w: 150, d: 170, note: 'Temple of Zeus, Agora, Propylon and Bouleuterion.' },
  { id: 'west-quarter', name: 'Western Residential Quarter', x: -160, z: -30, w: 150, d: 230, note: 'Street-facing Roman housing west of the civic core.' },
  { id: 'east-quarter', name: 'Eastern Residential Quarter', x: 130, z: -40, w: 150, d: 220, note: 'Housing, shops and workshops east of the Penkalas.' },
  { id: 'bath-quarter', name: 'Great Bath & Palaestra', x: -155, z: 115, w: 150, d: 110, note: 'Roman baths with an exercise yard.' },
  { id: 'spectacle', name: 'Theatre–Stadium District', x: -115, z: 210, w: 130, d: 190, note: 'A theatre and a stadium built back to back on one axis.' },
  { id: 'south', name: 'Southern Civic & Macellum', x: 0, z: -140, w: 180, d: 150, note: 'The round Macellum and the colonnaded street.' },
];

export const STREETS = [
  { id: 'east-west', name: 'Civic East–West Street', points: [[-210, 30], [-100, 28], [0, 30], [60, 28], [140, 30], [210, 28]], width: 8 },
  { id: 'north-south', name: 'Sanctuary Procession Way', points: [[-45, -235], [-45, -120], [-45, -20], [-48, 80], [-60, 170], [-80, 250]], width: 8 },
  { id: 'quay', name: 'Penkalas East Quay', points: [[48, -200], [50, -100], [52, 0], [54, 100], [56, 200]], width: 6 },
];

// The level describes the monument on the ground, never the model on screen:
// every shape here is a reconstruction fitted to those remains.
const E_ARCH = { level: 'archaeological', note: 'Excavated or standing remains; the complete building shown is a reconstruction.' };
// Real remains, but later than the scene date, so presence in AD 225 is assumed.
const E_LATER = { level: 'plausible', note: 'The excavated remains are later than AD 225; an earlier street on this line is assumed.' };

// `arrival` is an authored standing place, for monuments that read best from
// inside or along their axis: scene yaw from the monument's middle (0 = south of
// it, PI/2 = east) and distance in scene units. Without one, the engine picks an
// unobstructed place around the monument.
export const BUILDINGS = [
  {
    id: 'temple', name: 'Temple of Zeus', type: 'temple',
    x: -80, z: 5, w: 58, d: 38, h: 18, podiumHeight: 2.4, viewAngle: 0, // seen from the south: the long, sunlit colonnade; east would present the blank short end
    region: 'sanctuary', source: 'temple', evidence: E_ARCH,
    detail: 'Ionic temple with 8 by 15 columns, of the kind architects call pseudodipteral: the columns stand so far from the walls that a wide covered walk runs around the hall. Begun in AD 92 under Domitian; work went on into Hadrian’s reign. A vaulted chamber lies underneath: whether it served the mother goddess Meter Steunene or stored valuables is still debated.'
  },
  {
    id: 'agora', name: 'Agora & Propylon', type: 'forum',
    x: -15, z: -5, w: 64, d: 54, h: 8, arrival: { angle: Math.PI / 2, distance: 13 }, region: 'sanctuary', source: 'agora', evidence: E_ARCH,
    detail: 'Civic market square between the Zeus sanctuary and the Penkalas river, entered through a monumental propylon gateway.'
  },
  {
    id: 'macellum', name: 'Macellum (Food Market & Price Edict)', type: 'round',
    x: 35, z: -105, w: 56, d: 56, h: 8, arrival: { angle: 0, distance: 22 }, region: 'south', source: 'macellum', evidence: E_ARCH,
    detail: 'Circular Roman food market; in AD 301, after the date of this scene, Diocletian\'s Edict on Maximum Prices was carved on its walls and is one of the best-known surviving copies. The popular name “the world’s first stock exchange” is modern; nobody in antiquity called it that.'
  },
  {
    id: 'theatre', name: 'Aizanoi Theatre', type: 'theatre',
    x: -115, z: 243, w: 64, d: 54, h: 16, arrival: { angle: 0, distance: 3.2 }, region: 'spectacle', source: 'stadium', evidence: E_ARCH,
    detail: 'A theatre whose lower seats rest on a natural slope. It looks south towards the stage building it shares with the stadium. Building continued into the 3rd century, so the state in AD 225 is approximate.'
  },
  {
    id: 'stadium', name: 'Aizanoi Stadium', type: 'stadium',
    x: -115, z: 165, w: 64, d: 100, h: 10, region: 'spectacle', source: 'stadium', evidence: E_ARCH,
    detail: 'A stadium on the same axis as the theatre, joined to the back of its stage building. No other ancient city is known to have built the two together like this.'
  },
  {
    id: 'greatbath', name: 'Great Bath–Palaestra', type: 'bath',
    x: -155, z: 115, w: 72, d: 46, h: 12, region: 'bath-quarter', source: 'bath', evidence: E_ARCH,
    detail: 'Mid-2nd-century baths between the temple and the stadium, with vaulted halls and a large exercise yard (palaestra).'
  },
  {
    id: 'mosaicbath', name: 'Mosaic Bath', type: 'bath',
    x: 135, z: 35, w: 30, d: 22, h: 9, region: 'east-quarter', source: 'mosaic', evidence: E_ARCH,
    detail: 'Smaller baths of the 2nd or 3rd century with underfloor heating, named after their floor mosaics of satyrs and maenads.'
  },
  {
    id: 'odeon', name: 'Bouleuterion / Odeon', type: 'theatre',
    x: -20, z: -62, w: 30, d: 26, h: 9, region: 'sanctuary', source: 'odeon', evidence: E_ARCH,
    detail: 'Council house (bouleuterion) with semicircular seating, later converted into an odeon for performances.'
  },
  {
    id: 'colonnaded-street', name: 'Colonnaded Street', type: 'stoa',
    x: -10, z: -160, w: 30, d: 150, h: 8, arrival: { angle: Math.PI, distance: 34 }, region: 'south', source: 'street', evidence: E_LATER,
    detail: 'Street with columned porches and shops. The colonnade excavated here was put together from reused blocks about AD 400, so it is later than this scene; the street in AD 225 is an assumption.'
  },
  {
    id: 'bridge2', name: 'Agora Bridge (Bridge II)', type: 'bridge',
    x: 62, z: -55, w: 68, d: 8, h: 6.2, arrival: { angle: -0.75, distance: 18 }, region: 'sanctuary', source: 'river', evidence: E_ARCH,
    detail: 'One of four Roman stone bridges over the Penkalas, linking the market area to the far bank. The number of arches shown is schematic.'
  },
  {
    id: 'bridge3', name: 'Central Roman Bridge (Bridge III)', type: 'bridge',
    x: 64, z: 55, w: 68, d: 8, h: 6.2, arrival: { angle: -0.75, distance: 18 }, region: 'sanctuary', source: 'river', evidence: E_ARCH,
    detail: 'One of four Roman stone bridges over the Penkalas; the banks between them were lined with quay walls. The number of arches shown is schematic.'
  }
];

export const WATERS = [
  {
    id: 'penkalas',
    name: 'Penkalas River (Koca Çay)',
    type: 'river',
    points: [
      { x: 58, z: -280 },
      { x: 60, z: -180 },
      { x: 62, z: -55 },
      { x: 63, z: 55 },
      { x: 66, z: 180 },
      { x: 70, z: 300 }
    ],
    width: 16,
    color: 0x3e686c
  }
];

export const BOUNDS = { minX: -260, maxX: 260, minZ: -280, maxZ: 330 };
const SPAWN_POSITION = { x: -30, z: 28 };
// The monument the entry camera frames. Exported so the runtime composes the
// opening arrival for this exact building instead of reading a raw position.
export const HERO_LANDMARK_ID = 'temple';
const SPAWN_TARGET = BUILDINGS.find((building) => building.id === HERO_LANDMARK_ID);
export const SPAWN = {
  ...SPAWN_POSITION,
  angle: Math.atan2(SPAWN_TARGET.x - SPAWN_POSITION.x, SPAWN_TARGET.z - SPAWN_POSITION.z),
}; // Facing the Temple of Zeus

export const TELEPORTS = [
  { id: 'temple', name: 'Temple of Zeus' },
  { id: 'macellum', name: 'Macellum & Price Edict' },
  { id: 'theatre', name: 'Theatre & Stadium Complex' },
  { id: 'agora', name: 'Agora & Propylon' },
  { id: 'greatbath', name: 'Great Bath & Palaestra' },
  { id: 'bridge2', name: 'Agora Bridge & Penkalas' },
  { id: 'bridge3', name: 'Central Roman Bridge III' },
  { id: 'colonnaded-street', name: 'Colonnaded Street' }
];

export const TOUR_STOPS = [
  { id: 'temple', title: 'Temple of Zeus', description: 'The temple of Zeus: a ring of eight by fifteen Ionic columns around an inner hall, begun under Domitian in AD 92. Beneath it lies a vaulted chamber whose purpose is still debated.', duration: 40 },
  { id: 'agora', title: 'Agora & Propylon', description: 'The market square of the city. A monumental gateway, the propylon, leads from here to the temple.', duration: 30 },
  { id: 'bridge2', title: 'Agora Bridge across the Penkalas', description: 'One of four stone bridges that, with the quay walls between them, turned the river into the spine of the city.', duration: 25 },
  { id: 'macellum', title: 'The Macellum & Price Edict', description: 'The round food market. In AD 301, about 75 years after this scene, Diocletian\'s Edict on Maximum Prices was carved on its walls; what survives is one of our main sources for that law.', duration: 35 },
  { id: 'theatre', title: 'Theatre–Stadium Complex', description: 'A theatre and a stadium on one axis, back to back, sharing a single stage building. Only Aizanoi is known to have built this.', duration: 45 },
  { id: 'greatbath', title: 'Great Bath–Palaestra', description: 'Bathing halls and an exercise yard between the temple and the stadium, built in the mid-2nd century.', duration: 30 }
];

export const DISTRICT_STYLES = {
  'sanctuary': { density: 0.30, heightRange: [5, 9], shopRatio: 0.20, materials: ['marble', 'limestone'] },
  'west-quarter': { density: 0.60, heightRange: [5, 10], shopRatio: 0.40, materials: ['romanBrick'] },
  'east-quarter': { density: 0.62, heightRange: [5, 10], shopRatio: 0.45, materials: ['plasterAged', 'romanBrick'] },
  'bath-quarter': { density: 0.40, heightRange: [6, 11], shopRatio: 0.30, materials: ['travertine', 'romanBrick'] },
  'spectacle': { density: 0.28, heightRange: [4, 8], shopRatio: 0.10, materials: ['limestone', 'travertine'] },
  'south': { density: 0.55, heightRange: [5, 9], shopRatio: 0.50, materials: ['romanBrick', 'plaster'] },
};

// What the monuments' own evidence levels do not cover. Shown in the evidence
// panel, tinted in evidence mode and named by Inspect, so invented fabric can
// never pass for excavated fabric.
export const CONTEXT_LAYERS = [
  { id: 'fabric', name: 'Houses and shops', type: 'house', evidence: { level: 'plausible' }, detail: 'Ordinary Roman houses, invented to give the monuments a town around them. None of them is an excavated house.' },
  { id: 'dressing', name: 'Street life, boats and planting', type: 'dressing', evidence: { level: 'atmospheric' }, detail: 'Stalls, statues, carts, boats, the mill, lamps, trees and paving are there for atmosphere. They are not finds.' },
];

// Compress empty travel corridors to fit the play space.
//
// Positions shrink by 0.39 east-west and 0.88 north-south. The kit pieces cannot
// follow two different factors without shearing the architecture, so everything
// that has a SHAPE (monuments, dressing, river width, quay) uses one uniform
// factor, the more compressed axis, and only the distances between shapes use
// both. A monument's w/d/h below are therefore the size it is really drawn at.
// They used to carry d * 0.88, 2.3 times deeper than the drawn building, and
// collision, framing and planting all believed that number.
export function compactAizanoiLayout({ xScale = 0.39, zScale = 0.88 } = {}) {
  const fit = Math.min(xScale, zScale);
  const X = (x) => x * xScale;
  const Z = (z) => (z === 0 ? 0 : -z * zScale); // survey north (+z) is scene -z

  // Survey point to scene point. A point on or just beside a monument keeps its
  // place relative to that monument (uniform factor); free ground uses the
  // corridor factors. Without the first rule the altar authored in front of the
  // temple steps ends up a street away from it.
  const APRON = 8;
  const toWorld = (x, z) => {
    let anchor = null;
    let best = Infinity;
    for (const b of BUILDINGS) {
      const dx = Math.abs(x - b.x);
      const dz = Math.abs(z - b.z);
      if (dx > b.w / 2 + APRON || dz > b.d / 2 + APRON) continue;
      const reach = Math.max(dx / (b.w / 2 + APRON), dz / (b.d / 2 + APRON));
      if (reach < best) { best = reach; anchor = b; }
    }
    if (!anchor) return { x: X(x), z: Z(z) };
    return { x: X(anchor.x) + (x - anchor.x) * fit, z: Z(anchor.z) - (z - anchor.z) * fit };
  };

  // The theatre and stadium share one stage building, so the theatre keeps its
  // distance to the stadium at monument scale instead of corridor scale.
  const stadium = BUILDINGS.find((b) => b.id === 'stadium');
  const placeZ = (b) => (b.id === 'theatre' ? Z(stadium.z) - (b.z - stadium.z) * fit : Z(b.z));

  const buildings = BUILDINGS.map((b) => ({
    ...b, x: X(b.x), z: placeZ(b), w: b.w * fit, d: b.d * fit, h: b.h * fit, fitScale: fit,
  }));
  const regions = REGIONS.map((r) => ({ ...r, x: X(r.x), z: Z(r.z), w: r.w * xScale, d: r.d * zScale }));
  const streets = STREETS.map((s) => ({ ...s, points: s.points.map(([x, z]) => [X(x), Z(z)]), width: s.width * fit }));
  // The width shrinks with the shapes. Left at its survey value the river was
  // wider than the bridges and ran over the quay street.
  const waters = WATERS.map((w) => ({ ...w, points: w.points.map((p) => ({ ...p, x: X(p.x), z: Z(p.z) })), width: w.width * fit }));
  const spawn = { ...SPAWN, x: X(SPAWN.x), z: Z(SPAWN.z) };
  const spawnTarget = buildings.find((building) => building.id === HERO_LANDMARK_ID);
  spawn.angle = Math.atan2(spawnTarget.x - spawn.x, spawnTarget.z - spawn.z);
  return {
    BUILDINGS: buildings, REGIONS: regions, STREETS: streets, WATERS: waters,
    BOUNDS: { minX: X(BOUNDS.minX), maxX: X(BOUNDS.maxX), minZ: Z(BOUNDS.maxZ), maxZ: Z(BOUNDS.minZ) },
    SPAWN: spawn,
    LAYOUT: { x: xScale, z: zScale, fit, toWorld },
  };
}

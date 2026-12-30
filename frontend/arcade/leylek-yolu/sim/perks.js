// Advice from the old storks: one of three after every leg, kept for the journey.
export const PERKS = Object.freeze({
  kanat: { sink: 0.86 },
  gogus: { stamina: 1.45 },
  goz: { sight: 1.7 },
  duzen: { strain: 0.6 },
  ruzgar: { wind: 1.35 },
  laklak: { call: 0.55 },
  sicak: { lift: 1.14 },
  dalis: { dive: 1.18 },
  misafir: { guests: 1.4 },
  erken: { daylight: 28 },
  inis: { landing: 0.45 },
  firtina: { weather: 0.4 },
  sofra: { feast: 2 },
});
export const PERK_IDS = Object.freeze(Object.keys(PERKS));

export function tally(owned) {
  const t = {
    sink: 1,
    stamina: 1,
    sight: 1,
    strain: 1,
    wind: 1,
    call: 1,
    lift: 1,
    dive: 1,
    guests: 1,
    landing: 1,
    weather: 1,
    feast: 1,
    daylight: 0,
  };
  for (const id of owned) {
    const p = PERKS[id];
    if (!p) continue;
    for (const [key, value] of Object.entries(p)) {
      if (key === 'daylight') t[key] += value;
      else t[key] *= value;
    }
  }
  return t;
}

export function offer(owned, random) {
  const pool = PERK_IDS.filter((id) => !owned.includes(id));
  const out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return out;
}

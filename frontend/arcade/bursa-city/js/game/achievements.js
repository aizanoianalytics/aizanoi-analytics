import { G } from '../core/g.js';
import { totals } from './collect.js';

const jobs = [
  ['taxi', 'Meter Running', 'Complete a taxi shift.'],
  ['minibus', 'Somewhere Suitable', 'Finish a minibus run.'],
  ['bus', 'All Aboard', 'Finish a bus shift.'],
  ['bakery', 'Before Breakfast', 'Finish a bakery courier round.'],
  ['water', 'Up the Stairs', 'Deliver a water carboy.'],
  ['parcel', 'Signed For', 'Finish a parcel courier round.'],
  ['tow', 'On the Hook', 'Finish a recovery job.'],
  ['ambulance', 'Clear the Way', 'Finish an ambulance run.'],
  ['race', 'After Hours', 'Finish first or second in a street race.'],
  ['trial', 'Two Wheels, One Clock', 'Finish a scooter or bicycle time trial.'],
  ['notice', 'The Right Block', 'Finish a notice photography job.'],
  ['rent', 'Room to Let', 'Match clients to their flats.'],
  ['penalties', 'From the Spot', 'Complete a penalties league match.'],
  ['tavla', 'The Last Checker', 'Complete a tavla league match.'],
  ['okey', 'Fourth Chair', 'Finish an okey match at the club.'],
  ['arcade', 'Top of the Board', 'Complete a gaming lounge high-score challenge.'],
  ['fight', 'Last Round', 'Finish a fight night.'],
  ['theft', 'Special Order', 'Finish a scrapyard order.'],
  ['photos', 'The Long Exposure', 'Finish a city photography round.'],
  ['railrun', 'Mind the Gap', 'Beat the clock on the BursaRay run.'],
  ['keepie', 'Never Touched the Ground', 'Finish a keep-up challenge without a drop.'],
  ['wrestling', 'Back on the Grass', 'Win an oil wrestling class at Çalı.'],
  ['harvest', 'Thirty-Four Kilometres an Hour', 'Bring in a harvest round at Yaylacık.'],
];
const categories = {
  sign: ['Street by Street', `Collect all ${totals.sign} enamel street signs.`, totals.sign],
  tulip: ['Municipal Garden', `Collect all ${totals.tulip} tulips.`, totals.tulip],
  cat: ['Cat Catalogue', `Photograph all ${totals.cat} satellite-dish cats.`, totals.cat],
  sticker: ['Club Colours', `Collect all ${totals.sticker} football stickers.`, totals.sticker],
};
const aliases = {
  race: 'race', races: 'race', street_race: 'race', street_races: 'race',
  trial: 'trial', trials: 'trial', time_trial: 'trial', time_trials: 'trial',
  scooter_trial: 'trial', bicycle_trial: 'trial',
  water_delivery: 'water', carboy: 'water', parcel_van: 'parcel', tow_truck: 'tow',
  photo: 'notice', debt: 'notice', notices: 'notice', debt_photo: 'notice',
  flat: 'rent', flats: 'rent', rental: 'rent', rent_a_flat: 'rent',
  penalties_league: 'penalties', tavla_league: 'tavla', fight_night: 'fight',
  scrapyard: 'theft', car_theft: 'theft', car_thefts: 'theft',
};
const kinds = {
  sign: 'sign', signs: 'sign', street_sign: 'sign', enamel: 'sign',
  tulip: 'tulip', tulips: 'tulip', cat: 'cat', cats: 'cat', roof_cat: 'cat',
  sticker: 'sticker', stickers: 'sticker', football_sticker: 'sticker',
};
const normalize = (value) => typeof value === 'string' ? value.toLowerCase().replaceAll('-', '_') : '';
const jobIds = new Set(jobs.map(([id]) => id));
const rank = { bronze: 1, silver: 2, gold: 3 };
const definitions = [
  ...jobs.map(([id, title, description]) => [`job_${id}`, title, description]),
  ['first_shift', 'First Shift', 'Complete any side job.'],
  ['silver_shift', 'Solid Shift', 'Earn silver or better in a side job.'],
  ['gold_shift', 'Gold Standard', 'Earn gold in a side job.'],
  ['five_jobs', 'Five Hats', 'Complete five different kinds of side job.'],
  ['first_collectible', 'Look Closer', 'Find a collectible.'],
  ['half_collection', 'Half a Quarter', 'Find at least half of the collectibles.'],
  ...Object.entries(categories).map(([id, [title, description]]) => [`all_${id}`, title, description]),
  ['whole_collection', 'It All Adds Up', 'Complete all four collectible sets.'],
  ['first_mission', 'Door Open', 'Finish a story mission.'],
  ['nine_missions', 'Cheap Keys', 'Finish nine story missions.'],
  ['eighteen_missions', 'Who Gets Counted', 'Finish eighteen story missions.'],
  ['all_missions', 'Every Key', 'Finish all 28 story missions.'],
  ['west_stories', 'West of the Roundabout', 'Finish all three side stories in Çalı and Yaylacık.'],
  ['renew_ending', 'A Right to Return', 'Reach the renewal ending.'],
  ['preserve_ending', 'Keeping the Blocks', 'Reach the preservation ending.'],
  ['first_purchase', 'Local Custom', 'Make a purchase at a shop.'],
  ['first_property', 'A Key of Your Own', 'Put down a deposit on a flat or buy a garage bay.'],
  ['bank_visit', 'In the Books', 'Deposit or withdraw money at the bank.'],
  ['fill_up', 'Back on the Road', 'Refuel or recharge a vehicle.'],
  ['garage_visit', 'Ask Zafer', 'Pay for garage work.'],
  ['first_photo', 'Camera Roll', 'Take a photograph with your phone.'],
].map(([id, title, description]) => ({ id, title, description }));
const entries = new Map(definitions.map((definition) => [definition.id, definition]));

export class Achievements {
  constructor() {
    G.achievements?.dispose?.();
    this.off = [
      G.on('jobPass', (event) => this.job(event)),
      G.on('collect', (event) => this.collect(event)),
      G.on('missionPass', (event) => this.mission(event)),
      G.on('money', (event) => this.transaction(event)),
      G.on('shopPurchase', () => this.unlock('first_purchase')),
      G.on('propertyBought', () => this.unlock('first_property')),
      G.on('refuel', () => this.unlock('fill_up')),
      G.on('charge', () => this.unlock('fill_up')),
      G.on('vehicleService', () => this.unlock('garage_visit')),
      G.on('photo', (event) => { if (event?.url) this.unlock('first_photo'); }),
    ];
  }

  get list() { return definitions.map((entry) => ({ ...entry, unlocked: this.has(entry.id) })); }

  has(id) { return G.state?.achievements?.[id] === true; }

  unlock(id) {
    const entry = entries.get(id);
    if (!entry || !G.state || this.has(id) || G.state.flags?.cheated) return false;
    (G.state.achievements ??= {})[id] = true;
    G.emit('achievement', { id });
    G.ui?.notify?.(entry.title, { title: 'Achievement unlocked', icon: 'achievement', seconds: 4 });
    return true;
  }

  transaction(event) {
    if (!Number.isFinite(event?.amount)) return;
    if ((event.amount < 0 && event.reason === 'Bank deposit') ||
      (event.amount > 0 && event.reason === 'Bank withdrawal')) {
      this.unlock('bank_visit');
    } else if (event.amount < 0 && G.shops?.active) {
      this.unlock('first_purchase');
    }
  }

  job(event) {
    const stats = G.state?.stats;
    const raw = normalize(event?.id);
    if (!stats || !raw) return;
    const id = Object.hasOwn(aliases, raw) ? aliases[raw] : raw;
    const medals = stats.jobMedals ??= {};
    const medal = Object.hasOwn(rank, event.medal) ? rank[event.medal] : 0;
    if (jobIds.has(id)) {
      medals[id] = Math.max(medals[id] ?? 0, medal);
      // A keep-up is gold only without a drop.
      if (id !== 'keepie' || medal === rank.gold) this.unlock(`job_${id}`);
    }
    this.unlock('first_shift');
    if (medal >= rank.silver) this.unlock('silver_shift');
    if (medal === rank.gold) this.unlock('gold_shift');
    if (Object.keys(medals).filter((name) => jobIds.has(name)).length >= 5) this.unlock('five_jobs');
  }

  collect(event) {
    const stats = G.state?.stats;
    const raw = normalize(event?.kind);
    const n = event?.n;
    if (!stats || !Object.hasOwn(kinds, raw) || !Number.isSafeInteger(n) || n < 1) return;
    const kind = kinds[raw];
    const counts = stats.collectionCounts ??= {};
    const limit = categories[kind][2];
    counts[kind] = Math.max(counts[kind] ?? 0, Math.min(n, limit));
    this.unlock('first_collectible');
    if (counts[kind] >= limit) this.unlock(`all_${kind}`);
    const sets = Object.entries(categories);
    const found = sets.reduce((total, [name]) => total + (counts[name] ?? 0), 0);
    const possible = sets.reduce((total, [, [, , size]]) => total + size, 0);
    if (found * 2 >= possible) this.unlock('half_collection');
    if (sets.every(([name, [, , size]]) => counts[name] >= size)) this.unlock('whole_collection');
  }

  mission(event) {
    const state = G.state;
    if (!state) return;
    const mission = event?.mission?.id ?? event?.id ?? event?.mission;
    const done = new Set(state.done);
    if (typeof mission === 'string') done.add(mission);
    const sideIds = new Set((G.missions?.list ?? []).filter((m) => m.side).map((m) => m.id));
    const isSide = (id) => sideIds.has(id) || /^s\d+$/.test(id);
    const sides = sideIds.size ? [...sideIds] : ['s01', 's02', 's03'];
    if (sides.length && sides.every((id) => done.has(id))) this.unlock('west_stories');
    if (event?.mission?.side || (typeof mission === 'string' && isSide(mission))) return;
    const storyDone = [...done].filter((id) => !isSide(id));
    for (const [count, id] of [[1, 'first_mission'], [9, 'nine_missions'], [18, 'eighteen_missions'], [28, 'all_missions']]) {
      if (storyDone.length >= count) this.unlock(id);
    }
    if (!done.has('b07')) return;
    if (state.flags?.ending === 'renew') this.unlock('renew_ending');
    if (state.flags?.ending === 'preserve') this.unlock('preserve_ending');
  }

  dispose() { for (const unsubscribe of this.off.splice(0)) unsubscribe(); }
}

export function installAchievements() {
  return G.achievements = new Achievements();
}

if (!G.achievements) G.achievements = new Achievements();

/** First steps: each tip shows once, when it is first of use, and goes when the player has done it. */
import { G } from '../core/g.js';

const LONG = 14; // seconds a tip may stand
const READ = 4; // seconds after which one that was cut off counts as read
const done = (id) => G.state.done.includes(id);
const key = (action) => G.input.label(action);
const feet = () => G.player.state === 'foot' && !G.player.vehicle;
const move = () => ({ pad: 'Left stick', touch: 'The left side of the screen' }[G.input.device] ?? ['forward', 'left', 'back', 'right'].map(key).join(' '));
const look = () => ({ pad: 'the right stick', touch: 'the right side' }[G.input.device] ?? 'the mouse');
/** What to press. */
const by = (action) => (G.input.device === 'touch' ? `the ${key(action)} button` : key(action));
/** Whoever walks off instead of taking the first job is shown the city all the same, a minute later. */
let born = 0;
/** When the player last woke up in a hospital or left the police station. */
let lost = 0;
/** A car he drove that is still whole and out of sight. */
const left = () => {
  const v = G.player.ride;
  return !!v && !v.wrecked && !v.mission && !v.police && Math.hypot(v.pos.x - G.player.pos.x, v.pos.z - G.player.pos.z) > 80;
};
const settled = () => done('k01') || G.state.flags.roam || G.time - born > 60;
const near = (p, r) => Math.hypot(G.player.pos.x - p.x, G.player.pos.z - p.z) < r;
const fought = () => [...G.combat.fights.values()].some((f) => f.target === G.player);
const armed = () => Object.keys(G.combat.weapons).length > 1;
const start = (text) => text[0].toUpperCase() + text.slice(1);

/** when: it is of use; ok(start): it has been done; start is what mark() gave when the tip came up; early: during a mission too. */
const TIPS = [
  { id: 'walk', early: true, when: feet, mark: () => ({ ...G.player.pos }), ok: (p) => Math.hypot(G.player.pos.x - p.x, G.player.pos.z - p.z) > 3,
    text: () => (G.input.device === 'touch' ? 'Left thumb walks: push it further and he runs. Right thumb looks around.' : `${move()} walks, ${look()} looks around. ${G.settings.sprintmode === 'toggle' ? 'Press' : 'Hold'} ${by('sprint')} to run.`) },
  { id: 'work', when: () => !G.state.flags.roam && feet() && G.state.flags.tip_walk && !done('k01') && !G.missions.active && near(G.places.kerem_home, 90), ok: () => G.missions.active || done('k01'), long: 40,
    text: () => 'Talk to Nermin in the light by the door.' },
  { id: 'star', early: true, when: () => G.police.level > 0, ok: () => !G.police.level, long: 18,
    text: () => 'Leave the blue ring, keep out of the cones. Another car or a tea table helps.' },
  { id: 'fight', early: true, when: () => feet() && fought(), ok: () => !fought(), long: 16,
    text: () => `Hold ${by('block')} to block, ${by('block')} + ${key('jump')} steps aside. Raise your guard just as the blow comes: he staggers, and your next one is a hook.` },
  { id: 'gun', early: true, when: () => feet() && G.combat.gun, ok: () => G.input.hit('attack') && G.input.down('aim'), long: 12,
    text: () => `Hold ${key('aim')} to aim: the view turns to whoever comes at you. ${G.input.device === 'touch' ? 'Fire' : key('attack')} fires, ${key('reload')} changes the magazine${G.input.device === 'keys' ? ', the wheel changes the weapon' : ''}.` },
  { id: 'drive', early: true, when: () => G.player.vehicle && G.player.state !== 'foot', mark: () => ({ ...G.player.pos }), ok: (p) => Math.hypot(G.player.pos.x - p.x, G.player.pos.z - p.z) > 60,
    text: () => (G.input.device === 'keys' ? `${key('forward')} drives, ${key('back')} brakes and reverses, ${key('handbrake')} throws the tail round corners.` : G.input.device === 'pad' ? `${key('attack')} drives, ${key('aim')} brakes and reverses, ${key('handbrake')} throws the tail round a corner.` : 'Pedals on the right, steering on the left. Settings, Touch has arrows and tilting as well.') },
  { id: 'behind', when: () => G.player.vehicle && G.state.flags.tip_drive, ok: () => !G.player.vehicle || G.input.hit('crouch'), long: 8,
    text: () => `Hold ${by('crouch')} at the wheel to look behind you.` },
  { id: 'cabin', when: () => G.player.vehicle && G.state.flags.tip_behind, ok: () => !G.player.vehicle || G.input.hit('radio'), long: 9,
    text: () => `${start(by('radio'))} changes the station, ${by('horn')} sounds the horn, ${by('enter')} gets you out.` },
  { id: 'hurt', early: true, when: () => feet() && G.player.health > 0 && G.player.health < 45 && !G.police.level, ok: () => G.player.health >= 45, long: 8,
    text: () => 'You are hurt. Food from a bakery, a grocer or a kebab shop puts you right.' },
  { id: 'phone', when: () => settled() && !G.missions.active, ok: () => G.phone.shown,
    text: () => `Take out your phone with ${by('phone')}: contacts, jobs, the news and the camera are in it.` },
  { id: 'map', when: () => settled() && !G.missions.active && G.state.flags.tip_phone, ok: () => G.map.isOpen,
    text: () => (G.input.device === 'touch' ? 'Tap the little map to open the big one. Mark a place on it and arrows on the road lead you there.' : G.input.device === 'pad' ? `${start(key('map'))} for the map. Mark a place on it and arrows on the road lead you there.` : `Open the map with ${by('map')}. Click a place on it: at the wheel, arrows on the road lead you there.`) },
  { id: 'near', when: () => G.state.flags.tip_map && !G.missions.active, ok: () => !!G.nearby?.sheet, long: 12,
    text: () => `Hungry, out of petrol, or after a bat? ${start(by('nearby'))} shows the nearest of everything and marks the way.` },
  { id: 'car', when: () => feet() && G.state.flags.tip_map && !G.missions.active, ok: () => G.player.vehicle,
    text: () => `Stand beside any vehicle and press ${by('enter')} to take it. Somebody may see you.` },
  { id: 'armed', when: () => feet() && G.state.flags.tip_walk && !G.missions.active && !armed() && near(G.places.weapons, 260), ok: () => armed() || near(G.places.weapons, 6), long: 12,
    text: () => 'The red W on the map is Pine Ridge Outdoor: a bat for little money, or a pistol. Open until 23:00.' },
  { id: 'fetch', when: () => feet() && lost && G.time - lost < 90 && !G.missions.active && left(), ok: () => G.phone.shown || !left(), long: 12,
    text: () => `Your car stayed where it was. Call Zafer’s Garage from the phone (${key('phone')}) and he brings it to the kerb.` },
  { id: 'jobs', when: () => feet() && G.state.flags.tip_car && G.state.flags.tip_map && !G.missions.active, ok: () => G.activities?.active || G.shops?.active, long: 12,
    text: () => `Side jobs are marked on the street and in your phone. Shops and cafés open with ${by('interact')}.` },
];

TIPS.splice(1, 0, { id: 'keys', when: () => G.state.flags.tip_walk && G.input.device === 'keys', ok: () => G.keycard.on, long: 7,
  text: () => `${by('keys')} shows every key on one card.` });
TIPS.push({ id: 'gesture', when: () => feet() && G.state.flags.tip_map && !G.missions.active && !G.state.flags.gestured && G.gestures.may && !!G.gestures.meant(7), ok: () => G.state.flags.gestured, long: 9,
  text: () => (G.input.device === 'touch' ? 'The Gesture button: greet somebody, whistle, or start a halay and see who joins.' : `Hold ${by('gesture')} for gestures: greet somebody, whistle, or start a halay and see who joins. A tap repeats the last one.`) });
TIPS.push({ id: 'photo', when: () => G.state.flags.tip_jobs, ok: () => G.photomode.on, long: 8,
  text: () => `${start(by('photo'))} stops the city for a picture: fly the camera, move the sun, save it.` });

export function installTips() {
  let tip = null, since = 0, start, mine = '';
  /** Seconds each stood there, in all its goes: what was cut off half read comes once more, not ten times. */
  const stood = new Map();
  const drop = () => {
    tip = null;
    lost = 0;
    born = G.time;
  };
  const clear = (id) => {
    if (!G.state?.flags) return;
    if (tip?.id === id) {
      G.state.flags[`tip_${id}`] = true;
      tip = null;
      if (G.ui?.helping === mine) G.ui.help('', 0);
    }
  };
  G.on('newGame', drop);
  G.on('load', drop);
  for (const event of ['death', 'arrested']) G.on(event, () => (lost = G.time));
  G.on('enterVehicle', (e) => { if (e.by === G.player && G.state?.flags) G.state.flags.tip_car = true; });
  G.on('phoneOpen', () => clear('phone'));
  G.on('pause', () => { if (G.map?.isOpen) clear('map'); });
  G.tips = {
    update() {
      const { flags } = G.state;
      if (!G.settings.tips) return;
      if (tip && tip.ok(start)) {
        flags[`tip_${tip.id}`] = true;
        tip = null;
        if (G.ui?.helping === mine) G.ui.help('', 0);
        return;
      }
      const other = G.ui.helping;
      if (G.cam.still || G.air?.flying || G.phone.shown || G.shops.active || G.police.booking || G.player.health <= 0 || G.activities?.active || (other && other !== mine)) return;
      // Nobody reads about the phone with the police behind him either.
      const story = !!G.missions?.active || G.police.level > 0;
      if (tip) stood.set(tip.id, (stood.get(tip.id) ?? 0) + G.dt);
      if (tip && ((story && !tip.early) || (!tip.when() && !tip.ok(start)))) {
        // Its moment has passed: some other time, unless there was time enough to read it.
        if (stood.get(tip.id) > READ) flags[`tip_${tip.id}`] = true;
        tip = null;
      }
      if (!tip) {
        tip = TIPS.find((t) => !flags[`tip_${t.id}`] && (!story || t.early) && t.when());
        if (!tip) return;
        since = G.time;
        start = tip.mark?.();
      }
      if (G.time - since > 1 && (tip.ok(start) || G.time - since > (tip.long ?? LONG))) {
        flags[`tip_${tip.id}`] = true;
        tip = null;
        return;
      }
      G.ui.help((mine = tip.text()), 0.25);
    },
  };
}

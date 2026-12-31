/** Words to type for fun, and a page in the pause menu for those who cannot type or remember. Whoever uses one plays without achievements from then on. */
import { G, clamp, rnd } from '../core/g.js';
import { SURF } from '../world/data.js';
import { Typed } from './cheatwords.js';

const say = (text) => G.ui.notify(text, { title: 'Cheat', seconds: 3 });
/** In front of the player, on whatever ground there is. */
function put(id) {
  const p = G.player;
  if (p.vehicle || G.air.flying) return void say('Get out first.');
  const spec = G.vehicles.spec(id);
  for (const d of [spec.length / 2 + 2.5, spec.length / 2 + 5, -spec.length / 2 - 3]) {
    const at = { x: p.pos.x + Math.sin(G.cam.yaw) * d, z: p.pos.z + Math.cos(G.cam.yaw) * d };
    const q = { ...at };
    G.world.solid.push(q, spec.width, p.pos.y, 2);
    if (G.world.surface(at.x, at.z) === SURF.building || Math.hypot(q.x - at.x, q.z - at.z) > 0.6) continue;
    G.vehicles.clear(at.x, at.z, 4, id, G.cam.yaw + Math.PI / 2);
    const v = G.vehicles.spawn(id, { ...at, y: G.world.height(at.x, at.z, p.pos.y + 1), heading: G.cam.yaw + Math.PI / 2 });
    v.authorized = v.parked = true;
    v.fuelLitres = v.fuelCapacity;
    return v;
  }
  say('No room here.');
  return null;
}
const flip = (id, on, off) => () => {
  const now = (G.cheats.on[id] = !G.cheats.on[id]);
  say(now ? on : off);
};

/** None of them holds an M, O, P or F: those keys open the map, the camera, the phone or a car in the middle of the word. */
export const CHEATS = [
  { word: 'tereyagi', what: 'Full health and armour', run: () => { G.player.health = 100; G.player.armor = 100; G.player.stamina = 1; if (G.player.vehicle?.repair) G.player.vehicle.repair(); } },
  { word: 'silahlar', what: 'Every weapon and plenty for it', run: () => { for (const [id, n] of [['bat', 0], ['pistol', 120], ['shotgun', 40], ['torpil', 20]]) G.combat.give(id, n); } },
  { word: 'zengin', what: '25,000 TL', run: () => G.econ.add(25000, 'Found in an old coat') },
  { word: 'yasasin', what: 'Nothing hurts · again to stop', run: flip('safe', 'Nothing can hurt you.', 'You are mortal again.') },
  { word: 'beraat', what: 'The police forget you', run: () => G.police.clear() },
  { word: 'ayransiz', what: 'Two more police stars', run: () => G.police.set(Math.min(5, G.police.level + 2)) },
  { word: 'dayisivar', what: 'No police at all · again to stop', run: flip('nolaw', 'You know somebody who knows somebody.', 'He no longer answers the phone.') },
  { word: 'cekirge', what: 'Jump as high as a house · again to stop', run: flip('hop', 'Light as a feather.', 'Heavy as after dinner.') },
  { word: 'lastik', what: 'The horn makes the car jump · again to stop', run: flip('bounce', 'Sound the horn.', 'Four wheels on the ground.') },
  { word: 'gazla', what: 'Every car of yours pulls like mad · again to stop', run: flip('nitro', 'Hold on to something.', 'Back to the speed limit.') },
  { word: 'yavas', what: 'Slow motion · again to stop', run: flip('slow', 'No hurry.', 'Hurry.') },
  { word: 'halay', what: 'Everybody near you dances', run: () => dance() },
  { word: 'kavga', what: 'Everybody near you fights', run: () => riot() },
  { word: 'bavyer', what: 'A Bavyer 330', run: () => put('bavyer') },
  { word: 'shaheen', what: 'A Shaheen, of course', run: () => put('shaheen') },
  { word: 'yuklet', what: 'A lorry', run: () => put('kamyon') },
  { word: 'tarla', what: 'A tractor', run: () => put('tractor') },
  { word: 'ikiteker', what: 'A motorcycle', run: () => put('motor') },
  { word: 'kanat', what: 'A helicopter', run: () => G.air.bring() },
  { word: 'ucurbeni', what: 'Up you go, with a paramotor', run: () => G.air.lift() },
  { word: 'karyagsin', what: 'Snow', run: () => G.sky.setWeather('snow') },
  { word: 'kasirga', what: 'Storm', run: () => G.sky.setWeather('storm') },
  { word: 'gunesli', what: 'Sunshine', run: () => G.sky.setWeather('clear') },
  { word: 'geceyarisi', what: 'Midnight', run: () => G.sky.setTime(0) },
  { word: 'gunduz', what: 'Noon', run: () => G.sky.setTime(12) },
];

function near(r) {
  const p = G.player;
  return G.peds.list.filter((q) => q.ambient && !q.vehicle && !q.seated && !q.kid && q.health > 0 && q.state === 'foot' && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < r);
}
function dance() {
  const list = near(45);
  if (!list.length) return say('Nobody here to dance with.');
  for (const q of list) {
    q.walkTo?.(q.pos.x, q.pos.z, { stop: 9 });
    void q.play('halay', { loop: true });
    q.wait(rnd(14, 20)).then(() => !q.gone && q.health > 0 && q.play('idle', { loop: true }));
    q.waiting = G.time + 20;
  }
  void G.player.play('halay', { loop: true });
  G.player.wait(12).then(() => G.player.state === 'foot' && G.player.body.loop === 'halay' && G.player.play('idle', { loop: true }));
}
function riot() {
  const list = near(40);
  for (let i = 0; i + 1 < list.length; i += 2) {
    list[i].attack?.(list[i + 1]);
    list[i + 1].attack?.(list[i]);
  }
  if (list.length < 2) say('Nobody here to quarrel with.');
}

export class Cheats {
  constructor() {
    this.on = {};
    this.typed = new Typed(CHEATS.map((c) => c.word));
    addEventListener('keydown', (e) => {
      if (e.repeat || G.mode !== 'play' || G.paused || G.phone?.shown || e.ctrlKey || e.altKey || e.metaKey || G.input.typing(e)) return;
      const hit = this.typed.key(e.key, performance.now());
      if (hit) this.use(hit);
    });
    for (const type of ['load', 'newGame']) G.on(type, () => (this.on = {}));
    G.on('horn', ({ vehicle: v }) => {
      if (!this.on.bounce || v !== G.player?.vehicle || !v.onGround || v.aircraft) return;
      v.vy = 7.5;
      v.pos.y += 0.05;
      v.onGround = false;
      v.airTime = 0;
    });
  }
  /** Half a word is in the air: letters in it that open something wait. */
  get typing() {
    return this.typed.begun(performance.now());
  }
  get used() {
    return !!G.state?.flags?.cheated;
  }
  use(word) {
    const c = CHEATS.find((q) => q.word === word);
    if (!c || G.missions.active || G.activities.active || G.player.health <= 0 || G.police.booking) return void G.ui.help('Not just now.', 2);
    const flags = (G.state.flags ??= {});
    const first = !flags.cheated;
    flags.cheated = true;
    G.audio?.ui?.('ok');
    c.run();
    if (!/again to stop/.test(c.what)) say(c.what);
    if (first) G.ui.notify('No more achievements in this game. Everything else goes on.', { title: 'Cheats are on', seconds: 6 });
  }
  slow() {
    return this.on.slow ? 0.4 : 1;
  }
  update() {
    const p = G.player;
    if (this.on.safe) {
      p.health = Math.max(p.health, 60);
      if (p.vehicle && !p.vehicle.aircraft && p.vehicle.health < 60) p.vehicle.health = 60;
      if (p.vehicle?.aircraft) p.vehicle.health = 100;
    }
    if (this.on.nolaw && G.police.level) G.police.clear();
    if (this.on.nitro) {
      const v = p.vehicle;
      if (v?.driver === p && v.onGround && v.control.throttle && !v.aircraft) {
        const s = Math.hypot(v.vx, v.vz);
        if (s < 70 && v.speed > 1) {
          const k = 1 + clamp(12 * G.dt / Math.max(6, s), 0, 0.1);
          v.vx *= k;
          v.vz *= k;
        }
      }
    }
  }
}
export const installCheats = () => (G.cheats = new Cheats());

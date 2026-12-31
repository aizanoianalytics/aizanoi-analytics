/** At the kerb and between cars: a dead battery, somebody who wants a lift, a driver beside himself, a sofa, a wedding convoy. */
import { G, clamp, damp, pick, rnd } from '../../core/g.js';
import { lanePoint } from '../../veh/lanes.js';
import { kerb } from './places.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const slow = () => Math.abs(G.player.vehicle?.speed ?? 0) < 1.6;
const rolling = (v) => ({ angle: 0, reverse: false, update: () => Object.assign(v.control, { throttle: 0, brake: 0, steer: 0, hand: false }) });

/** Bonnet up, warning triangle out. Push it, or stand your own car before it and lend it the battery. */
const breakdown = {
  id: 'breakdown', weight: 1.1, dry: false, hours: [7, 24], lasts: 280,
  place: (ctx) => kerb(ctx, { id: 'lineo', min: ctx.riding ? 60 : 32, max: ctx.riding ? 130 : 80, rank: 3, ahead: ctx.riding, head: 13 }),
  async run(s, at) {
    const v = s.car('lineo', at, { color: pick(['#7e8b93', '#d9d6cf', '#7a2f2b', '#30485f']) });
    v.door('bonnet', true);
    v.blink = -2;
    const [tx, tz] = lanePoint(at.road, at.dir, Math.max(1, at.d - 7), at.road.width / 2 - 0.7);
    s.prop('triangle', { x: tx, z: tz, heading: at.heading });
    const nose = v.point(-0.35, 0, v.length / 2 + 0.55);
    const man = s.ped(pick(['m_adult', 'm_suit', 'f_adult', 'm_old2', 'f_suit']), { x: nose.x, z: nose.z, heading: at.heading + Math.PI }, { name: pick(['Tamer', 'Gökhan', 'Suna', 'Vedat']), clip: 'fix' });
    if (man.who[0] === 'f') man.name = 'Suna';
    s.focus = v;
    if (!(await s.near(G.player.vehicle ? 26 : 13, 170, v))) return;
    man.play('idle', { loop: true });
    s.say(man, ['The battery! On this day of all days!', 'It coughs, and then nothing. Do you know about cars?', 'My wife said: buy the new battery. Do not tell her.'], 4);
    man.lookAt(G.player);
    await s.wait(1.2);
    G.ui.help('Push it from behind, or stop your car nose to nose and give it a jump start.', 6);
    const how = await s.until(() => {
      const mine = G.player.vehicle;
      if (s.far(v) > 60) return null;
      if (mine && mine !== v && !mine.bike && slow() && flat(mine.pos, v.pos) < 9) return s.ask('Lend it your battery', v, 10, true) ? 'leads' : s.pending;
      return s.ask('Push', v.point(0, 0, -v.length / 2 - 0.5), 1.7) ? 'push' : s.pending;
    });
    if (!how) return;
    v.door('bonnet', false);
    s.say(man, how === 'push' ? 'Bismillah! I steer, you push!' : 'You have leads? You are an angel with a boot!', 3);
    if (how === 'leads') {
      const bar = G.ui.bar('Charging');
      s.onEnd = () => bar.remove();
      const p = G.player;
      let t = 0;
      const ok = await s.until((dt) => {
        if (!p.vehicle || !slow() || flat(p.vehicle.pos, v.pos) > 10) return false;
        t += dt;
        bar.set(clamp(t / 5, 0, 1));
        return t > 5 ? true : s.pending;
      });
      bar.remove();
      if (!ok) {
        s.say(man, 'Wait! The clips! ...And there go the clips.');
        await s.wait(3);
        return;
      }
      await man.enter(v, 0);
      if (v.driver !== man) man.attach(v, 0);
    } else {
      await man.enter(v, 0);
      if (v.driver !== man) man.attach(v, 0);
      const p = G.player;
      v.pilot = rolling(v);
      v.locked = true;
      let run = 0;
      let on = false;
      const go = (x) => {
        if (on === x) return;
        on = x;
        p.control(!x);
        if (x) p.play('push', { loop: true, rate: 0.9 });
        else p.play('idle', { loop: true });
      };
      s.onEnd = () => go(false);
      G.ui.help('Hold Interact and lean into it.', 5);
      let rest = 0;
      const ok = await s.until((dt) => {
        const back = v.point(0, 0, -v.length / 2 - 0.42);
        const want = (on || s.far(back) < 1.8) && !p.vehicle && p.health > 0 && G.input.down('interact');
        go(want);
        if (!want) {
          rest += dt;
          if (s.far(back) < 2.6) G.encounters.offer('Hold to push');
          return rest > 40 || s.far(v) > 40 ? false : s.pending;
        }
        rest = 0;
        const u = Math.min(2.7, Math.max(0, v.speed) + dt * 1.1);
        v.vx = Math.sin(v.heading) * u;
        v.vz = Math.cos(v.heading) * u;
        v.asleep = false;
        run += u * dt;
        p.pos.set(back.x, G.world.height(back.x, back.z, back.y + 0.6), back.z);
        p.heading = v.heading;
        p.speed = 0;
        return run > 11 ? true : s.pending;
      });
      go(false);
      if (!ok) {
        v.stop();
        return;
      }
    }
    G.audio?.play?.('car_start', { at: v.pos, vehicle: v });
    v.engine.on = true;
    v.blink = 0;
    G.fx?.smoke?.(v.point(0.4, 0.3, -v.length / 2 - 0.1), 0.8, 0.4);
    v.stop();
    v.engine.on = true;
    v.honk(0.3);
    await s.talk(man, ['It lives! IT LIVES! Here, for your back.', 'Hayat kurtardın! I will light a candle for your battery too.']);
    s.pay(how === 'push' ? 180 : 140, 'Roadside help');
    s.kind_();
    await s.wait(1);
  },
};

/** A hand up at the kerb. Stop beside it and somebody gets in. */
const lift = {
  id: 'lift', weight: 1.3, on: 'car', hours: [6, 24], dry: false, lasts: 420,
  place: (ctx) => (G.player.vehicle?.seats > 1 && !G.player.vehicle.riders.length && G.player.vehicle.id !== 'citybus' ? kerb(ctx, { id: 'lineo', min: 60, max: 140, ahead: true, side: 0.9 }) : null),
  async run(s, at) {
    const who = pick([
      ['f_old', 'Emine Teyze', ['My feet, oğlum, my feet! Is that your way too?', 'I raised four children and not one of them has a car today.'], ['In my day this was all orchards. Peaches, up to the horizon.', 'You drive well. My son drives like the police are behind him.', 'Do you eat enough? You look thin.']],
      ['m_suit', 'Alper Bey', ['The meeting is in ten minutes! I pay, I pay!', 'My taxi went to the wrong Beşevler!'], ['Yes. Yes! I am in the car. No, a private car.', 'If I am late they elect Tuncay. Nobody wants Tuncay.', 'Left would have been... no, no, you know better.']],
      ['m_young2', 'Umut', ['Abi, the last minibus just left without me!', 'Are you going down? I have an exam!'], ['Question one: what is the capital of... no, do not help me.', 'Nice radio. Have you got any rap?', 'I studied everything but the subject.'], ['Abi, do that AGAIN!', 'Who taught you that? Teach me!']],
      ['f_young', 'Selin', ['Hi! My scooter died. Can you take me along?', 'I would walk, but look at these shoes.'], ['My flatmate has locked herself in. She has my keys, I have hers.', 'That shop has the best waffles. Do not tell anybody.', 'You did not run a red light just now, did you?']],
      ['m_fan', 'Timsah Orkun', ['To the ground! It starts soon! YEŞİL!', 'Take me along, the lads are waiting!'], ['Yeşil! ...Now you say: Beyaz!', 'I was there in 2010. I cried on a policeman.', 'My grandfather had the same seat for forty years.'], ['OLEEE! Once more!', 'Faster! The referee will not wait!']],
    ]);
    const ped = s.ped(who[0], { ...at.walk }, { name: who[1] });
    let wave = 0;
    s.tick((dt) => {
      if (ped.vehicle || ped.order || s.going) return;
      s.face(ped, G.player, dt, 3);
      if (G.time > wave && s.far(ped) < 70) {
        wave = G.time + 3.4;
        ped.play('wave', { loop: false, full: false });
      }
    });
    const stopped = await s.until(() => {
      const v = G.player.vehicle;
      if (!v || s.age > 90 && s.far(ped) > 40) return false;
      if (s.far(ped) < 11 && Math.abs(v.speed) < 6 && !s.met) {
        s.met = true;
        s.say(ped, who[2], 4);
      }
      return slow() && s.far(ped) < 11 && ped.freeSeat(v) ? (s.ask(`Give ${who[1]} a lift`, ped.pos, 11, true) ? true : s.pending) : s.pending;
    });
    if (!stopped) return;
    s.going = true;
    const v = G.player.vehicle;
    const seat = ped.freeSeat(v);
    s.focus = v;
    s.reach = 200;
    void ped.enter(v, seat);
    const inside = await s.until(() => (ped.vehicle === v ? true : G.player.vehicle !== v || s.far(ped) > 24 || s.age > 200 ? false : s.pending));
    if (!inside) {
      s.say(ped, 'Hey! ...Well. Thank you for nothing!');
      return;
    }
    // Some place with a name, not round the corner and not at the other end of town.
    const all = Object.values(G.places).filter((p) => p.name && flat(p, v.pos) > 320 && flat(p, v.pos) < 1100 && G.world.nearestRoad(p.x, p.z)?.d < 45);
    const goal = pick(all.length ? all : Object.values(G.places));
    const road = G.world.nearestRoad(goal.x, goal.z, (r) => r.cls !== 'service' && !r.tunnel && !r.link) ?? goal;
    const stop = { x: road.x, z: road.z };
    s.goal = stop;
    const metres = flat(stop, v.pos) * 1.35;
    const par = metres / 9 + 15;
    const ring = G.marker({ ...stop, r: 5, color: '#efae63' });
    const blip = G.map?.blip?.({ ...stop, icon: 'flag', label: goal.name });
    const clear = (s.onEnd = () => {
      ring.remove();
      blip?.remove?.();
      G.ui.objective('');
    });
    G.ui.objective(`Take ${who[1]} to ${goal.name}.`);
    const began = G.time;
    const health = v.health;
    let talk = G.time + 5;
    let shock = 0;
    // The young ones enjoy what makes the others pray: close passes, slides, a jump.
    let fun = 0;
    let seen = 0;
    const end = await s.until(() => {
      if (G.player.vehicle !== v || ped.vehicle !== v || v.wrecked) return 'left';
      if (G.time > talk && !G.ui.speaking && who[3].length) {
        talk = G.time + rnd(12, 18);
        s.say(ped, who[3].shift(), 4.5);
      }
      if (health - v.health > 5 * (shock + 1)) {
        shock++;
        s.say(ped, ['Allah’ım!', 'Watch the road!', 'I will walk! No, no, drive. Slowly.'], 2.5);
      }
      const wild = who[4] ? G.stunts?.streak?.points ?? 0 : 0;
      if (wild > seen + 24) {
        fun++;
        if (fun < 4 && !G.ui.speaking) s.say(ped, who[4], 2.5);
      }
      if (wild < seen || wild > seen + 24) seen = wild;
      if (G.time - began > par * 4) return 'late';
      return flat(v.pos, stop) < 12 && slow() ? 'there' : s.pending;
    });
    clear();
    s.onEnd = null;
    if (end !== 'there') {
      if (ped.vehicle) {
        s.say(ped, 'Here is fine. Really. Here is FINE.');
        void ped.leave();
      }
      await s.wait(3);
      return;
    }
    const quick = G.time - began < par;
    s.say(ped, shock > 1 && !fun ? ['I will tell my grandchildren about this drive. Thank you... I think.'] : quick ? ['Already? You are better than any taxi!', 'Like flying! Here, take it, take it.'] : ['There we are. God give you a green light for ever.', 'Thank you! Take this for the petrol.'], 4);
    s.pay(Math.round((70 + metres * 0.12 + (quick ? 60 : 0) + Math.min(100, fun * 25) - Math.min(60, shock * 20)) / 10) * 10, `Lift for ${who[1]}`);
    s.kind_();
    await ped.leave();
    ped.play('wave', { loop: false });
    await s.wait(2);
  },
};

/** He was behind you, he had the horn, and now he gets out. */
const rage = {
  id: 'rage', weight: 0.5, on: 'car', hours: [7, 24], dry: false, lasts: 120, again: 500,
  lure: () => (G.time - (G.encounters?.notice.bumped ?? -99) < 45 ? 6 : 1),
  place(ctx) {
    const mine = G.player.vehicle;
    let best = null, least = 45;
    for (const v of G.traffic.cars) {
      const a = v.ambient;
      if (v.bike || v.siren || v.length > 5.6 || !a?.driver || a.driver !== v.driver || a.kind || a.incident || a.park || v.wrecked) continue;
      const d = flat(v.pos, ctx.eye);
      const [l, f] = mine.local(v.pos.x, v.pos.z);
      if (d < 7 || d > least || f > 0 || Math.abs(l) > 6 - f * 0.12 || Math.cos(v.heading - mine.heading) < 0.7) continue;
      [best, least] = [v, d];
    }
    return best && { x: best.pos.x, z: best.pos.z, y: best.pos.y, car: best };
  },
  async run(s, { car: v }) {
    const man = v.driver;
    v.ambient.driver = null;
    G.traffic.release(v);
    v.keep = true;
    s.cars.push(v);
    s.peds.push(man);
    man.scene = s;
    const her = man.model?.[0] === 'f';
    man.name = her ? pick(['Kornacı Nermin', 'Şoför Hülya']) : pick(['Şoför Nebi', 'Kornacı Hayri']);
    s.focus = v;
    const mine = G.player.vehicle;
    v.drive({ target: mine, style: 'brisk', speed: 14 });
    let horn = 0;
    s.tick(() => {
      if (!v.pilot || s.met) return;
      // Up to the bumper or alongside, not past it and away.
      const d = s.far(v);
      if (d < 40) v.pilot.max = clamp(Math.abs(mine.speed) + (d - 8.5) * 0.7, 0, 14);
      if (G.time < horn || d > 32) return;
      horn = G.time + rnd(1.2, 2.6);
      v.honk(rnd(0.3, 0.9));
      v.lights = !v.lights;
    });
    const caught = await s.until(() => (G.player.vehicle !== mine || s.far(v) > 110 || s.age > 45 ? false : s.age > 4 && s.far(v) < 13 && Math.abs(mine.speed) < 2.5 ? true : s.pending));
    if (!caught) return;
    s.met = true;
    v.stop();
    v.lights = false;
    let angry = true;
    s.onHit = (ped, by) => {
      if (ped !== man) return true;
      if (by === G.player) man.attack(G.player);
      angry = by === G.player;
      return true;
    };
    s.say(man, ['WHERE did you get your licence, a crisp packet?!', 'Do you have eyes in that head?!', 'Is this YOUR road? Did your father build it?!'], 3.5);
    await man.leave();
    if (man.vehicle) man.detach();
    const door = mine.point(mine.width / 2 + 0.75, 0, 0.2);
    void s.walk(man, door, { run: true, stop: 0.6 });
    const lines = ['Open the window! OPEN IT!', `I have a ${her ? 'husband' : 'wife'}, I have children, I have BLOOD PRESSURE!`, 'Look at me when I shout at you!', 'I learned to drive on a tractor, better than you!'];
    let next = G.time + 3.6;
    let thumps = 0;
    const end = await s.until((dt) => {
      if (G.combat.fights.has(man)) return 'fight';
      if (s.far(man) > 26) return 'gone';
      if (thumps > 3) return 'tired';
      if (man.health < 60 || man.fear) return 'gone';
      s.face(man, G.player, dt);
      if (G.time > next && !man.order) {
        next = G.time + 3.4;
        s.say(man, lines[thumps % lines.length], 3);
        man.play('insult', { loop: false, full: false });
        if (G.player.vehicle === mine && s.far(man) < 2.6 && thumps % 2) {
          G.audio?.play?.('land', { at: man.pos, rate: 0.8, volume: 0.8 });
          G.cam.shake(0.09, 0.2);
        }
        thumps++;
      }
      return s.ask('Apologise', man.pos, 4.5, true) || s.ask('Apologise', man.pos, 2.6) ? 'sorry' : s.pending;
    });
    if (end === 'sorry') {
      G.ui.subtitle(G.player.name, pick(['You are right, abi. My fault. Hakkını helal et.', 'Sorry. Bad day. Yours too, I see.']), 3);
      await s.wait(2.6);
      await s.talk(man, ['...Well. If you say it like that. Mine is a bad day too.', 'Nobody ever said sorry to me before. What do I do now?', 'Helal olsun. Drive slowly. And eat something.']);
      s.kind_();
    } else if (end === 'fight') {
      const until = G.time + 30;
      await s.until(() => (man.health < 45 || man.gone || s.far(man) > 30 || G.time > until || !G.combat.fights.has(man) ? true : s.pending));
      G.combat.fights.delete(man);
      if (man.health > 0 && !man.gone) {
        man.set_(null);
        s.say(man, 'All right! All right! It was YOUR right of way!');
      }
    } else if (angry) s.say(man, ['And tell your driving school I said hello!', 'Pah! My tea gets cold.']);
    await s.wait(1.5);
    if (man.health <= 0 || man.gone || man.state !== 'foot') return;
    await man.enter(v, 0);
    await s.wait(0.5);
  },
};

/** Two men, one sofa, a van at the kerb and nobody who counts to three. */
const sofa = {
  id: 'sofa', weight: 1, on: 'foot', hours: [9, 19.5], again: 700, lasts: 220,
  place(ctx) {
    const q = kerb(ctx, { id: 'transa', min: 30, max: 75, rank: 3, side: 1.5 });
    if (!q) return null;
    // Along the pavement to the back of the van.
    const off = q.road.width / 2 + 1.5;
    const pts = [];
    for (let d = 17; d >= 3.6; d -= 1.7) {
      if (q.d - d < 3) return null;
      const [x, z] = lanePoint(q.road, q.dir, q.d - d, off);
      const y = G.world.height(x, z);
      if (G.world.surface(x, z) === 0 || G.nav.blocked(x, z, y, 0.55)) return null;
      pts.push({ x, z, y });
    }
    return { ...q, pts };
  },
  async run(s, at) {
    s.poses();
    const van = s.car('transa', at, { color: '#dfe3e6', livery: 0 });
    const { pts } = at;
    const long = pts.slice(1).reduce((a, p, i) => a + flat(p, pts[i]), 0);
    const along = (m) => {
      for (let i = 1; i < pts.length; i++) {
        const d = flat(pts[i], pts[i - 1]);
        if (m <= d || i === pts.length - 1) {
          const k = m / d;
          return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k, heading: Math.atan2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) };
        }
        m -= d;
      }
      return pts[0];
    };
    const [front, back] = [s.ped('m_worker', along(2.6), { name: 'Hamdi', scale: 1 }), s.ped(pick(['m_adult2', 'm_shop']), along(0), { name: 'Necati', scale: 1 })];
    const thing = s.prop('sofa', along(1.3));
    s.focus = thing.pos;
    let done = 0; // metres of the one behind
    let v = 0;
    let rest = 3;
    let lifted = 0;
    let helping = false;
    const p = G.player;
    for (const q of [front, back]) {
      q.life = () => {
        q.want = v;
      };
    }
    const help = (x) => {
      if (helping === x) return;
      helping = x;
      p.control(!x);
      p.body.overlay(x ? 'idle_sofa' : null);
      p.pose = undefined;
      p.speed = 0;
    };
    s.onEnd = () => help(false);
    s.tick((dt) => {
      const moving = rest <= 0 && !s.stowed;
      v = damp(v, moving ? (helping ? 1.05 : 0.55) : 0, 4, dt);
      done = Math.min(long - 2.6, done + v * dt);
      lifted = damp(lifted, moving || helping ? 1 : 0, 5, dt);
      const [a, b, c] = [along(done), along(done + 1.3), along(done + 2.6)];
      for (const [q, w] of [[back, a], [front, c]]) {
        q.pos.x += (w.x - q.pos.x) * Math.min(1, dt * 5);
        q.pos.z += (w.z - q.pos.z) * Math.min(1, dt * 5);
        q.heading = w.heading;
        q.body.overlay(lifted > 0.4 ? (q === front ? 'idle_sofa_front' : 'idle_sofa') : null);
      }
      if (!s.stowed) {
        const y = G.world.height(b.x, b.z, at.y + 1);
        thing.at(b.x, y + 0.52 * lifted + (moving && !helping ? 0.02 * Math.sin(G.time * 9) : 0), b.z, b.heading);
      }
      if (helping) {
        const h = b.heading;
        const w = { x: b.x + Math.cos(h) * 0.72, z: b.z - Math.sin(h) * 0.72 };
        p.pos.set(w.x, G.world.height(w.x, w.z, at.y + 1), w.z);
        p.heading = h - Math.PI / 2 + 0.9;
        p.body.overlay('idle_sofa');
        rest = 0;
      } else if (s.met && done < long - 2.7) {
        // Alone they come three metres far.
        s.tired = (s.tired ?? 0) + (moving ? dt : 0);
        if (moving && s.tired > 5) {
          rest = 6;
          s.tired = 0;
          s.say(pick([front, back]), ['Stop! My back! STOP!', 'Left! Your other left!', 'Who buys a sofa on the fifth floor?!', 'On three. No, AFTER three!'], 3);
        } else rest = Math.max(0, rest - dt);
      }
    });
    if (!(await s.near(12, 170, thing.pos))) return;
    s.say(back, ['Usta, one hand! Only one! The other one can hold the tea!', 'You look strong! Come, one second!'], 3.5);
    rest = 4;
    const end = await s.until(() => {
      if (done >= long - 2.65) return true;
      if (s.far(thing.pos) > 40) return false;
      if (!helping) {
        if (s.ask('Take a side of the sofa', thing.pos, 2.2)) {
          help(true);
          s.helped = true;
          s.say(front, 'Bir, iki, üç! Look, it flies!', 3);
        }
      } else if (G.input.hit('interact') || p.health <= 0) {
        G.input.eat('interact');
        help(false);
        rest = 6;
        s.say(front, 'MY FOOT!', 2);
      }
      return s.pending;
    });
    if (!end) return;
    // In at the back doors.
    help(false);
    s.stowed = true;
    const from = thing.pos.clone();
    const inside = van.point(0, 0.75, -van.length * 0.18);
    let t = 0;
    await s.until((dt) => {
      t = Math.min(1, t + dt / 1.4);
      const k = t * t * (3 - 2 * t);
      thing.at(from.x + (inside.x - from.x) * k, from.y + (inside.y - from.y) * k + 0.35 * Math.sin(k * Math.PI), from.z + (inside.z - from.z) * k, van.heading);
      thing.mesh.scale.setScalar(1 - 0.35 * k);
      return t < 1 ? s.pending : true;
    });
    s.drop(thing);
    s.focus = null;
    G.audio?.play?.('door_close', { at: van.pos });
    for (const q of [front, back]) {
      q.body.overlay(null);
      q.life = null;
    }
    if (s.helped) {
      front.lookAt(p);
      await s.talk(front, ['Eline sağlık! Without you we sleep on the pavement tonight.', 'And now only the wardrobe, the fridge, the piano... You have time?']);
      s.pay(130, 'A hand with the sofa');
      s.kind_();
    } else await s.talk(back, 'Stood there and watched. WATCHED!');
    await s.wait(1);
  },
};

/** Flags, horns, and a groom with envelopes for whoever stands in the way. */
const convoy = {
  id: 'convoy', weight: 0.8, hours: [11, 23], lasts: 130, again: 600,
  place(ctx) {
    const { sites } = G.traffic;
    if (!sites) return null;
    // It has to come his way, or he only hears of it.
    const { eye } = ctx;
    const near = G.traffic.local(G.camera.position, G.traffic.clock(G.camera.position)).filter((p) => {
      const d = flat(p, eye);
      return d < 170 && (p.tx * (eye.x - p.x) + p.tz * (eye.z - p.z)) / d > 0.8;
    });
    if (!near.length || !G.traffic.convoy(near)) return null;
    const cars = [...G.traffic.cars].slice(-3);
    return { x: cars[0].pos.x, z: cars[0].pos.z, y: cars[0].pos.y, cars };
  },
  async run(s, { cars }) {
    const lead = cars[0];
    s.focus = lead;
    s.reach = 210;
    let horns = 0;
    let last = 0;
    const answer = G.on('horn', ({ vehicle }) => {
      if (vehicle !== G.player.vehicle || !vehicle || s.far(lead) > 45 || G.time < last) return;
      last = G.time + 1;
      horns++;
      cars.forEach((v, i) => void s.wait(0.35 + i * 0.25).then(() => !v.gone && v.honk(0.25 + i * 0.12), () => {}));
    });
    let free = () => {};
    s.onEnd = () => {
      answer();
      free();
    };
    let block = 0;
    let warned = false;
    let hint = false;
    const end = await s.until((dt) => {
      if (cars.some((v) => v.gone) || s.age > 120) return null;
      const d = s.far(lead);
      if (d < 40) s.met = true;
      if (d < 35 && !hint) {
        hint = true;
        G.ui.help(G.player.vehicle ? 'A wedding convoy! Sound the horn with them. Or stand in the way: custom says the groom pays.' : 'A wedding convoy! Whoever stops the bridal car gets an envelope. That is the custom.', 7);
      }
      if (horns >= 4) return 'horn';
      const at = G.player.vehicle?.pos ?? G.player.pos;
      const [l, f] = lead.local(at.x, at.z);
      const before = f > 0 && f < 14 && Math.abs(l) < 3;
      block = before && Math.abs(lead.speed) < 3.5 ? block + dt : 0;
      if (block > 0.4 && !warned) {
        warned = true;
        // Custom is custom: the driver does not look for a way round.
        if (lead.pilot) {
          const { pilot } = lead;
          const { max } = pilot;
          pilot.max = 0;
          free = () => (pilot.max = max);
        }
        if (lead.driver) s.say(lead.driver, ['The bridal car! They stopped the bridal car!', 'Eyvah, the envelope! Who has the envelopes?'], 3);
        lead.honk(0.8);
      }
      if (warned && !before) free();
      return block > 3.4 ? 'zarf' : s.pending;
    });
    free();
    if (end === 'zarf') {
      G.ui.subtitle('Groom', pick(['There, there is your envelope! Now let me get married!', 'Two hundred! It is my last! The rest went to the drummer!']), 4);
      s.pay(200, 'Envelope from the groom');
      cars.forEach((v) => v.honk(0.6));
      G.ui.help('Now make way. A bride is waiting.', 4);
    } else if (end === 'horn') {
      G.ui.subtitle('Best man', pick(['Sen de gel! Come along! There is meat with rice!', 'That is a HORN! Bless you, brother!']), 4);
      G.player.health = Math.min(100, G.player.health + 10);
      s.pay(50, 'Sweets money from a convoy');
    }
    await s.wait(3);
  },
};

export default [breakdown, lift, rage, sofa, convoy];

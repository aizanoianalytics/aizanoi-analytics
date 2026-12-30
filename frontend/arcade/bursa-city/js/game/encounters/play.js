/** Games of the street: a kickabout, dice at a tea table, an animal that takes to one, a boy on a scooter who wants a race. */
import { G, clamp, pick, rnd } from '../../core/g.js';
import { kerb, open, spot, table } from './places.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** The lads of the quarter with a ball between two pairs of bags. Walk into the ball or press the key to shoot. */
const football = {
  id: 'football', weight: 1.1, on: 'foot', hours: [10, 20.5], lasts: 320,
  place(ctx) {
    // On grass or a wide square, never on a real pitch's markings only: any flat ground of ten metres will do.
    return spot(ctx, { r: 5.2, min: 24, max: 62, soft: true, tries: 34, shops: 0 }) ?? spot(ctx, { r: 3.6, min: 22, max: 60, soft: true, tries: 30, shops: 0 });
  },
  async run(s, at) {
    const R = open(at.x, at.z, 5.2, true) ? 5 : 3.5;
    const h = at.heading + Math.PI / 2;
    const ax = { x: Math.sin(h), z: Math.cos(h) };
    const cross = { x: Math.cos(h), z: -Math.sin(h) };
    const on = (a, b) => ({ x: at.x + ax.x * a + cross.x * b, z: at.z + ax.z * a + cross.z * b });
    for (const e of [-1, 1]) for (const c of [-1, 1]) s.prop('scooterbag', { ...on(e * R, c * 1.15), heading: h + c * 0.4 });
    const names = ['Arda', 'Mert', 'Kerem Can', 'Efe', 'Eylül'];
    const kids = ['m_young', 'm_hoodie', 'm_young2', 'f_young'].map((m, i) => s.ped(m, on((i % 2 ? 1 : -1) * R * 0.45, (i < 2 ? -1 : 1) * R * 0.4), { kid: true, name: names[i] }));
    kids.forEach((k, i) => {
      k.team = i % 2 ? 1 : -1;
      k.pace = 1;
    });
    const prop = s.prop('ball', at);
    const b = { x: at.x, y: at.y + 0.12, z: at.z, vx: 0, vy: 0, vz: 0, wait: 0, last: null };
    const goals = { mine: 0, theirs: 0 };
    let joined = false;
    let told = false;
    let score = 0;
    const kick = (by, to, power, up = 0.6) => {
      const d = flat(b, to) || 1;
      b.vx = ((to.x - b.x) / d) * power;
      b.vz = ((to.z - b.z) / d) * power;
      b.vy = up;
      b.wait = G.time + 0.45;
      b.last = by;
      G.audio?.play?.('punch', { at: b, rate: 1.5, volume: clamp(power / 16, 0.15, 0.5) });
    };
    const local = (p) => [(p.x - at.x) * ax.x + (p.z - at.z) * ax.z, (p.x - at.x) * cross.x + (p.z - at.z) * cross.z];
    const reset = () => Object.assign(b, { x: at.x, z: at.z, y: at.y + 0.6, vx: 0, vy: 0, vz: 0, wait: G.time + 1.2 });
    s.tick((dt) => {
      // The ball: rolls, bounces, comes back from walls.
      const ground = G.world.height(b.x, b.z, b.y + 0.6) + 0.115;
      b.vy -= 9.8 * dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.y += b.vy * dt;
      if (b.y < ground) {
        b.y = ground;
        b.vy = b.vy < -1 ? -b.vy * 0.5 : 0;
      }
      const drag = Math.exp(-(b.y > ground + 0.05 ? 0.12 : 0.95) * dt);
      b.vx *= drag;
      b.vz *= drag;
      const q = { x: b.x, z: b.z };
      G.world.solid.push(q, 0.13, b.y - 0.1);
      if (Math.hypot(q.x - b.x, q.z - b.z) > 0.004) {
        const n = Math.hypot(q.x - b.x, q.z - b.z);
        const [nx, nz] = [(q.x - b.x) / n, (q.z - b.z) / n];
        const into = b.vx * nx + b.vz * nz;
        if (into < 0) {
          b.vx -= 1.5 * into * nx;
          b.vz -= 1.5 * into * nz;
        }
        b.x = q.x;
        b.z = q.z;
      }
      const v = Math.hypot(b.vx, b.vz);
      prop.mesh.position.set(b.x, b.y, b.z);
      if (v > 0.05) {
        prop.mesh.rotateOnWorldAxis(AXIS.set(b.vz / v, 0, -b.vx / v), (v * dt) / 0.115);
      }
      // Goal, or out.
      const [a, c] = local(b);
      if (Math.abs(a) > R && Math.abs(c) < 1.1 && b.y < at.y + 1.6 && G.time > (b.goal ?? 0)) {
        b.goal = G.time + 3;
        const side = Math.sign(a);
        const mine = b.last === G.player;
        if (side > 0) goals.mine++;
        else goals.theirs++;
        for (const k of kids) if (k.team === side || mine) k.play(pick(['dance', 'wave']), { loop: false, full: true });
        G.audio?.play?.('playground', { at, loop: false, volume: 0.6 });
        if (mine) {
          score++;
          G.emit('streetGoal');
          s.say(pick(kids), ['GOOOL! Did you see that?!', 'Abi, are you from the Timsahlar?', 'What a shot! Again, again!', 'Goal! That one is on MY team!']);
          s.audience(at, 3, { r: R + 1.5, seconds: 20, film: 0.2, clip: 'idle_clap' });
        } else s.say(pick(kids), [`${goals.theirs}–${goals.mine}! We change goals!`, 'That was high!', 'It was not! It was in!', 'Goal! Write it down!']);
        b.wait = G.time + 1.6;
        void s.wait(1.5).then(reset, () => {});
      } else if ((Math.abs(a) > R + 7 || Math.abs(c) > R + 7) && G.time > (b.goal ?? 0)) {
        b.goal = G.time + 4;
        s.say(pick(kids), ['Our ball! Abi, the ball, please!', 'Top kaçtı! Who fetches it? Not me!']);
        void s.wait(3.5).then(() => (Math.hypot(...local(b)) > R + 5 ? reset() : 0), () => {});
      }
      if (G.time < b.wait) return;
      // The nearest of each side goes for it, the others keep a place.
      const p = G.player;
      const plays = joined && !p.vehicle && s.far(b) < 3.2;
      for (const side of [-1, 1]) {
        const team = kids.filter((k) => k.team === side && k.order?.kind !== 'flee').sort((m, n) => flat(m.pos, b) - flat(n.pos, b));
        team.forEach((k, i) => {
          const d = flat(k.pos, b);
          if (!i && !(plays && d > 1.2)) {
            if (d < 0.85 && b.y < k.pos.y + 0.7) {
              const goal = on(-side * R, rnd(-0.8, 0.8));
              const mate = joined && Math.random() < 0.45 && s.far(at) < R + 3 ? p.pos : team[1]?.pos;
              const shoot = flat(k.pos, goal) < R * 1.1 && Math.random() < 0.55;
              k.heading = Math.atan2(b.x - k.pos.x, b.z - k.pos.z);
              k.play('kick', { loop: false, rate: 1.7, from: 0.12, to: 0.72, fade: 0.08, full: true });
              kick(k, shoot || !mate ? goal : mate, shoot ? rnd(6, 8.5) : clamp(flat(k.pos, mate ?? goal) * 1.35, 3, 7), shoot ? rnd(0.4, 2.2) : 0.5);
              return;
            }
            const lead = { x: b.x + b.vx * 0.35, z: b.z + b.vz * 0.35 };
            if (G.time > (k.think ?? 0)) {
              k.think = G.time + 0.25;
              void k.walkTo(lead.x, lead.z, { run: true, speed: d > 2 ? 3.7 : 2.4, stop: 0.35 });
            }
          } else if (G.time > (k.think ?? 0)) {
            k.think = G.time + rnd(0.7, 1.5);
            const home = on(side * R * rnd(0.1, 0.6), rnd(-0.6, 0.6) * R);
            if (flat(k.pos, home) > 1.2) void k.walkTo(home.x, home.z, { speed: rnd(1.4, 2.9), stop: 0.5 });
            else k.lookAt(b);
          }
        });
      }
    });
    s.focus = b;
    s.reach = 80;
    if (!(await s.near(R + 9, 120))) return;
    s.say(kids[0], ['Abi, we are one short! Do you play?', 'You with the shoes! Come, be in goal!', 'Abla, abi, whoever: kick it back!']);
    let kicks = 0;
    await s.until((dt) => {
      const p = G.player;
      if (p.vehicle || s.far(at) > R + 26) return true;
      const d = s.far(b);
      if (d > 2 || b.y > p.pos.y + 1.1) return s.pending;
      if (!told) {
        told = true;
        G.ui.help('Run into the ball to push it, or press Interact to shoot where you look.', 6);
      }
      if (s.ask('Shoot', b, 1.7)) {
        const yaw = G.cam.yaw;
        p.heading = yaw;
        void p.play('kick', { loop: false, rate: 1.9, from: 0.12, to: 0.72, fade: 0.06, full: true });
        kick(p, { x: b.x + Math.sin(yaw) * 5, z: b.z + Math.cos(yaw) * 5 }, 9.5, 2.1);
        joined = true;
        kicks++;
      } else if (d < 0.55 && p.speed > 0.6 && G.time > b.wait - 0.2) {
        kick(p, { x: b.x + Math.sin(p.heading) * 3, z: b.z + Math.cos(p.heading) * 3 }, 1.8 + p.speed * 1.15, 0.35);
        b.wait = G.time + 0.25;
        joined = true;
        kicks++;
      }
      return score >= 3 || (kicks > 30 && score) ? true : s.pending;
    });
    if (!joined) return;
    if (score) {
      const best = pick(kids);
      await s.talk(best, [`${score} goals! Come tomorrow too, same time!`, 'My mum is calling. You were all right, for a grown-up.', 'We told everybody you play for the second league. Do not spoil it.']);
      if (score >= 3) {
        G.audio?.ui?.('win');
        G.ui.notify('Three goals. The street has a new number ten.', { title: 'Street football', seconds: 4 });
        s.kind_();
      }
    }
    kids.forEach((k) => k.play('wave', { loop: false }));
    await s.wait(3);
  },
};
const AXIS = new G.THREE.Vector3();

/** An old man at a board with an empty chair opposite: three throws of the dice, the better two win. */
const dice = {
  id: 'dice', weight: 1, on: 'foot', hours: [10, 23], dry: false,
  place: (ctx) => table(ctx),
  async run(s, at) {
    const seat = at.seats[0];
    const old = s.ped(pick(['m_old', 'm_old2']), seat, { name: pick(['Rıza Dayı', 'Fehmi Dede', 'Cevdet Amca']) });
    old.seated = seat;
    seat.taken = old;
    old.pos.y = seat.y;
    old.play('tavla', { loop: true });
    const other = at.seats[1];
    other.taken = old;
    s.onEnd = () => {
      other.taken = null;
      if (seat.taken === old && !old.seated) seat.taken = null;
      if (G.player.body.loop === 'sit') G.player.play('idle', { loop: true });
      if (sat) G.player.control(true);
    };
    let sat = false;
    s.reach = 150;
    if (!(await s.near(8, 180, at))) return;
    s.say(old, ['Nobody dares any more. You, young one! Sit down.', 'My partner is at his daughter’s wedding. Do you know how to throw?', 'One game of dice. I have not lost since Tuesday.']);
    const yes = await s.until(() => (s.ask('Throw dice with him · 50 TL', at, 2.4) ? true : s.far(at) > 26 ? false : s.pending));
    if (!yes || !s.cost(50, 'A round of dice')) return;
    sat = true;
    const p = G.player;
    p.control(false);
    p.heading = other.heading;
    p.going = p.speed = 0;
    let [mine, his] = [0, 0];
    const roll = () => 1 + Math.floor(Math.random() * 6);
    const NAMES = { 11: 'Hep yek', 22: 'Dubara', 33: 'Dü se', 44: 'Dörtcihar', 55: 'Dü beş', 66: 'Dü şeş' };
    const say = (a, b) => NAMES[a * 11 === a * 10 + b ? a * 11 : 0] ?? `${Math.max(a, b)}–${Math.min(a, b)}`;
    for (let n = 1; mine < 2 && his < 2 && n < 6; n++) {
      G.ui.help(`Throw ${n} · you ${mine}, ${old.name} ${his}. Interact to throw.`, 6);
      const go = G.time + 9;
      await s.until(() => {
        G.encounters.offer('Throw');
        if (!G.input.hit('interact') && G.time < go) return s.pending;
        G.input.eat('interact');
        return true;
      });
      void p.play('throw', { loop: false, full: false, rate: 1.4, to: 0.7 });
      await s.wait(0.5);
      G.audio?.play?.('tavla', { at, volume: 0.9 });
      const me = [roll(), roll()];
      await s.wait(0.9);
      G.ui.subtitle(p.name, `${say(...me)}!`, 1.8);
      await s.wait(1.5);
      G.audio?.play?.('tavla', { at, volume: 0.9 });
      const he = [roll(), roll()];
      await s.wait(0.8);
      const [a, b] = [me[0] + me[1], he[0] + he[1]];
      s.say(old, a === b ? `${say(...he)}. The same! Again.` : b > a ? pick([`${say(...he)}! They obey me, you see?`, `${say(...he)}. Drink your tea, it calms.`]) : pick([`${say(...he)}... The dice are cold.`, `${say(...he)}. Hmph. Luck of the young.`]), 2.4);
      if (a > b) mine++;
      else if (b > a) his++;
      await s.wait(2.4);
    }
    p.control(true);
    sat = false;
    if (mine > his) {
      s.pay(100, 'Won at dice');
      await s.talk(old, ['Take it. And tell nobody at the tea house.', 'In my day we respected our elders. Well thrown!']);
    } else await s.talk(old, ['Come back when your moustache has grown.', 'Do not be sad. I had forty years of practice.']);
    p.health = Math.min(100, p.health + 8);
    s.kind_();
    await s.wait(1);
  },
};

/** A cat or a dog that has not eaten today. Feed it and it comes along for a while. */
const stray = {
  id: 'stray', weight: 1.2, on: 'foot', hours: [6, 24], again: 300,
  place: (ctx) => (G.encounters.pet || !G.field?.has('scenery_cat_tabby') ? null : spot(ctx, { r: 0.8, min: 18, max: 40 })),
  async run(s, at) {
    const cat = Math.random() < 0.55;
    const a = s.animal(cat ? 'cat' : 'dog', at);
    s.focus = a;
    if (!(await s.near(11, 90, a))) return;
    a.voice();
    a.go(G.player.pos.x, G.player.pos.z, false, 2);
    G.ui.help(cat ? 'A cat eyes your pockets.' : 'A street dog looks at you, then at the bakery, then at you.', 4);
    let next = G.time + 2;
    const fed = await s.until(() => {
      if (s.far(a) > 26 || G.player.vehicle) return false;
      if (G.time > next && s.far(a) > 2.4) {
        next = G.time + 2.5;
        a.go(G.player.pos.x, G.player.pos.z, false, 1.9);
      }
      if (G.player.speed > 4.5 && s.far(a) < 3) {
        // Nobody runs at a cat.
        const h = Math.atan2(a.pos.x - G.player.pos.x, a.pos.z - G.player.pos.z);
        a.go(a.pos.x + Math.sin(h) * 9, a.pos.z + Math.cos(h) * 9, true);
        next = G.time + 6;
      }
      return s.ask(cat ? 'Share a piece of simit' : 'Give it half a sandwich', a, 2.4) ? true : s.pending;
    });
    if (!fed) return;
    s.gesture('pick_up', a, { full: true });
    await s.wait(1.2);
    a.glad = true;
    a.voice(0.6);
    G.ui.help(cat ? 'It has decided that you are its human.' : 'You have a friend. He comes along until he is tired.', 5);
    G.audio?.ui?.('ok');
    s.kind_();
    s.animals.splice(s.animals.indexOf(a), 1);
    G.encounters.pet = companion(a, cat);
    await s.wait(0.5);
  },
};

/** The animal that goes along: it waits outside when he gets into a car, and gives up after a while. */
function companion(a, cat) {
  const until = G.time + rnd(150, 240);
  let speak = G.time + rnd(12, 25);
  a.led = true;
  return {
    animal: a,
    get gone() {
      return !a.led;
    },
    tick(dt) {
      const p = G.player;
      const d = a.follow(p.vehicle ? a : p, dt);
      if (G.time > speak) {
        speak = G.time + rnd(16, 34);
        a.voice(0.45);
        // Somebody always has a word for it.
        const near = G.peds.crowd.find((q) => !q.seated && q.state === 'foot' && !q.fear && flat(q.pos, a.pos) < 6);
        if (near && !G.ui.speaking) {
          near.lookAt(a);
          near.say(pick(cat ? ['Pisi pisi! Oh, you are a fat one.', 'That cat follows you like a debt.', 'Is she yours? No? She thinks so.'] : ['What a good boy. Is he vaccinated? The tag says yes.', 'That is Karabaş! He goes with everybody who has a sandwich.', 'Oğlum, gel! ...No? Well.']));
        }
      }
      if (G.time < until && d < 45 && !(p.vehicle && Math.abs(p.vehicle.speed) > 3)) return;
      a.led = a.glad = false;
      const h = rnd(-3, 3);
      a.go(a.pos.x + Math.sin(h) * 8, a.pos.z + Math.cos(h) * 8);
      if (d < 14 && !G.phone?.shown) G.ui.help(cat ? 'The cat has found a warm bonnet. That was that.' : 'He sniffs, wags once more, and goes his own way.', 4);
      G.encounters.leave(a);
    },
  };
}

/** Beside your car at the lights: a boy on a scooter and a finger that points down the road. */
const scooter = {
  id: 'scooter', weight: 1, on: 'car', hours: [8, 24], lasts: 200,
  place: (ctx) => (ctx.speed > 18 || G.player.vehicle?.length > 5.5 ? null : kerb(ctx, { id: 'scooter', min: 45, max: 120, ahead: true })),
  async run(s, at) {
    const v = s.car('scooter', at, { color: '#c23b2c' });
    const boy = s.ped(pick(['m_young2', 'm_hoodie']), at.walk, { name: pick(['Berkay', 'Taylan', 'Furkan']), scale: 0.95 });
    await boy.enter(v, 0);
    if (v.driver !== boy) boy.attach(v, 0);
    s.focus = v;
    s.reach = 260;
    v.stop();
    const close = await s.until(() => (s.far(v) < 16 && Math.abs(G.player.vehicle?.speed ?? 0) < 15 ? true : s.age > 60 || !G.player.vehicle ? false : s.pending));
    if (!close) return;
    s.met = true;
    s.say(boy, ['Abi! That thing, does it move or is it a decoration?', 'To the next big corner! Or are you scared of 125 cc?', 'Nice car. Did it come with a driver?'], 4);
    v.honk(0.3);
    const yes = await s.until(() => {
      const mine = G.player.vehicle;
      if (!mine) return false;
      if (s.ask('Race him', v, 13, true)) return true;
      return s.far(v) > 45 || s.age > 90 ? false : s.pending;
    });
    if (!yes) {
      s.say(boy, 'Thought so!');
      return;
    }
    // A finish some streets away, straight ahead as far as the roads allow.
    const h = at.heading;
    let goal = null;
    for (const d of [420, 340, 260, 200]) for (const t of [0, 0.35, -0.35, 0.8, -0.8]) {
      if (goal) break;
      const n = G.world.nearestRoad(at.x + Math.sin(h + t) * d, at.z + Math.cos(h + t) * d, (q) => q.cls !== 'service' && !q.link && !q.tunnel && !q.shut);
      if (n && n.d < 40 && G.world.route(at.x, at.z, n.x, n.z, { heading: h, oneway: true })) goal = { x: n.x, z: n.z };
    }
    if (!goal) return;
    s.goal = goal;
    const ring = G.marker({ ...goal, r: 6, color: '#efae63' });
    const blip = G.map?.blip?.({ ...goal, icon: 'flag', label: 'Finish' });
    G.map.route(goal.x, goal.z);
    const pin = G.state.waypoint;
    s.onEnd = () => {
      ring.remove();
      blip?.remove?.();
      const now = G.state?.waypoint;
      if (now && pin && now.x === pin.x && now.z === pin.z) G.map.clearRoute();
      G.ui.objective('');
    };
    for (const n of ['3', '2', '1']) {
      G.ui.objective(`To the light down the road · ${n}`);
      G.audio?.ui?.('move');
      await s.wait(0.8);
    }
    G.audio?.ui?.('ok');
    const pace = clamp((G.player.vehicle?.spec.top ?? 20) * 0.45, 10, 15);
    v.drive({ to: goal, style: 'fast', speed: pace });
    const won = await s.until(() => {
      const mine = G.player.vehicle;
      if (!mine) return false;
      const [a, b] = [flat(mine.pos, goal), flat(v.pos, goal)];
      G.ui.objective(`Beat ${boy.name} to the light · ${Math.round(a)} m · ${a < b ? 'ahead' : 'behind'}`);
      if (v.driver !== boy) return null;
      return a < 9 ? true : b < 9 || flat(mine.pos, v.pos) > 240 ? false : s.pending;
    });
    G.ui.objective('');
    v.stop();
    if (won) {
      s.pay(200, 'Won a street race');
      G.emit('streetRaceEnd', { won: true });
      G.audio?.ui?.('win');
      s.say(boy, ['The petrol was bad! Take it, take it.', 'All right, it moves. Respect, abi.'], 3.5);
    } else if (won === null) G.ui.help(`${boy.name} is off his scooter. Nobody wins today.`, 4);
    else if (won === false) s.say(boy, ['125 cc! One hundred and twenty-five!', 'Send me a postcard when you arrive!'], 3.5);
    await s.wait(3);
  },
};

export default [football, dice, stray, scooter];

/** Among passers-by: a bag snatched, a purse lost, an old man lost, a quarrel, a picture to be taken. */
import { G, pick, rnd } from '../../core/g.js';
import { off, spot } from './places.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const WOMEN = ['Nurten', 'Hatice', 'Sevgi', 'Gülten', 'Leyla', 'Meral'];
const MEN = ['Hüseyin', 'Kadir', 'Orhan', 'Levent', 'Sadık', 'Recep'];
const beside = (p, d, a = p.heading ?? 0) => ({ x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d, y: p.y });

/** A bag by its handle, in the right hand. */
const HAND = [[0, -0.36, 0.03], [0, Math.PI / 2, 0], 'hand_r'];

/** He takes the bag of a passer-by; catch him, and then it is up to you whose it is. */
const snatcher = {
  id: 'snatcher', weight: 1, hours: [8, 23], dry: false, lasts: 200,
  place: (ctx) => spot(ctx, { r: 1.1, min: ctx.riding ? 45 : 26, max: ctx.riding ? 90 : 46 }),
  async run(s, at) {
    const woman = s.ped(pick(['f_adult', 'f_scarf', 'f_suit', 'f_old']), { ...at, heading: at.heading + 1.2 }, { name: pick(WOMEN) });
    const bag = s.worn('handbag', woman, ...HAND);
    const back = off(at, 9, G.player.pos) ?? beside(at, -5);
    const thief = s.ped('m_hoodie', back, { name: 'Thief', scale: 1 });
    thief.outlaw = true;
    thief.pace = 1;
    let down = false;
    const drop = () => {
      if (down || bag.on?.ped !== thief) return;
      down = true;
      const { x, z } = thief.pos;
      bag.wear(null).at(x, G.world.height(x, z, thief.pos.y + 0.6), z, thief.heading);
    };
    s.onHit = (ped, by) => {
      if (ped !== thief || by !== G.player && by !== G.player.vehicle) return false;
      drop();
      return true;
    };
    await s.near(G.player.vehicle ? 60 : 34, 45);
    if (!s.met) return;
    await s.walk(thief, beside(woman.pos, 0.9, Math.atan2(back.x - at.x, back.z - at.z)), { run: true, stop: 0.5 });
    if (thief.health <= 0 || woman.health <= 0) return;
    thief.play('interact', { loop: false, rate: 1.6 });
    await s.wait(0.35);
    if (woman.health <= 0 || thief.state !== 'foot') return;
    bag.wear(thief, ...HAND);
    woman.play('stagger', { loop: false, full: true });
    s.say(woman, ['My bag! Stop him! Hırsız!', 'Tutun şunu! He has got my bag!', 'Thief! That is my whole salary in there!'], 3.4);
    const mark = s.arrow(thief, '#e2574c');
    G.peds.scare(thief.pos, 7, thief);
    s.reach = 170;
    // He is quick at first and out of breath later; whoever jogs loses him, whoever sprints has him.
    const began = G.time;
    const pace = () => Math.max(2.8, 5.2 - (G.time - began) * 0.11);
    let breath = G.time + 7;
    let pause = 0;
    let leg = null;
    const run = () => {
      const p = G.player.pos;
      const from = s.far(thief) < 32 ? p : woman.pos;
      const to = off(thief.pos, rnd(26, 44), from) ?? off(thief.pos, 24);
      leg = to && thief.walkTo(to.x, to.z, { y: to.y, speed: pace() });
      const mine = leg;
      void leg?.then(() => mine === leg && (leg = null));
    };
    let calm = 0;
    const got = await s.until((dt) => {
      if (down) return true;
      if (thief.health <= 0 || thief.state === 'ragdoll') {
        drop();
        return true;
      }
      if (thief.state === 'foot' && !leg && G.time > pause) run();
      if (thief.order?.kind === 'walk') thief.order.speed = pace();
      if (G.time > breath && thief.state === 'foot') {
        // He looks round, and trips over the kerb.
        breath = G.time + rnd(8, 11);
        leg = null;
        thief.set_(null);
        thief.play('stagger', { loop: false, full: true });
        pause = G.time + 1.1;
      }
      calm = s.far(thief) > 60 ? calm + dt : 0;
      if (calm > 7 || thief.gone || flat(thief.pos, woman.pos) > 230) return false;
      if (G.player.vehicle || s.far(thief) > 1.75 || !s.ask('Grab him', thief.pos, 1.9)) return s.pending;
      s.gesture('push', thief, { rate: 1.6 });
      const h = G.player.heading;
      thief.ragdoll({ x: Math.sin(h) * 2.6, y: 0.8, z: Math.cos(h) * 2.6 }, { power: 3 });
      G.audio?.play?.('body_hit', { at: thief.pos, volume: 0.6 });
      drop();
      return true;
    });
    mark.remove();
    if (!got) {
      s.say(woman, ['Gone... bank cards, ID, everything.', 'He got away. Thank you for trying, at least.']);
      await s.wait(4);
      return;
    }
    void s.walk(woman, bag, { run: true, stop: 5 });
    s.audience(bag.pos, 4, { r: 4, seconds: 16, film: 0.6 });
    void thief.wait(3).then(() => {
      if (thief.gone || thief.health <= 0) return;
      s.say(thief, ['All right, all right! I am going!', 'Tamam abi, tamam! Take it!', 'My ribs! It was only a bag!']);
      s.release(thief);
      thief.flee(G.player.pos, 25);
    });
    const arrow = s.arrow({ pos: bag.pos, height: 0.3 });
    const took = await s.until(() => (s.ask('Pick up the bag', bag.pos, 1.8) ? true : s.age > 190 || s.far(bag) > 70 ? false : s.pending));
    arrow.remove();
    if (!took) return;
    s.gesture('pick_up', bag, { full: true });
    await s.wait(0.6);
    bag.wear(G.player, ...HAND);
    const her = s.arrow(woman);
    G.ui.help('It is heavy. Give it back to her, or walk away with it.', 6);
    const away = { x: G.player.pos.x, z: G.player.pos.z };
    const gave = await s.until(() => {
      if (woman.gone || woman.health <= 0) return false;
      if (s.ask('Give the bag back', woman.pos, 2.6)) return true;
      // With the back to her for a good way: it is his now.
      return (s.far(woman) > 32 && flat(away, G.player.pos) > 24) || G.player.vehicle ? false : s.pending;
    });
    her.remove();
    if (gave) {
      s.gesture('interact', woman);
      await s.wait(0.4);
      bag.wear(woman, ...HAND);
      await s.talk(woman, ['God bless you! Take this, please, buy yourself something.', 'You are a real neighbour. No, no, take it!', 'Allah razı olsun! The photos of my grandson are in there.']);
      s.pay(pick([200, 250, 300]), 'Reward for the bag');
      s.kind_();
      for (const p of G.peds.crowd) if ((p.watching ?? 0) > G.time && flat(p.pos, woman.pos) < 14) p.play('yes', { loop: false, full: false });
      await s.wait(2);
      return;
    }
    s.drop(bag);
    s.pay(pick([380, 460, 540]), 'Somebody’s bag');
    s.say(woman, ['And you are no better than him! I saw your face!', 'Police! Both of them! POLICE!'], 3);
    G.police.report?.('snatch', { at: G.player.pos, victim: thief });
    s.street.memory.kept = (s.street.memory.kept ?? 0) + 1;
    await s.wait(2);
  },
};

/** Somebody ahead loses a purse and does not notice. */
const wallet = {
  id: 'wallet', weight: 1, on: 'foot', hours: [7, 23], dry: false,
  place: (ctx) => spot(ctx, { r: 0.8, min: 20, max: 42 }),
  async run(s, at) {
    const man = s.ped(pick(['m_adult', 'm_suit', 'm_old2', 'f_adult', 'm_worker']), at, { name: pick(MEN) });
    if (man.who[0] === 'f') man.name = pick(WOMEN);
    const purse = s.prop('wallet', { ...at, x: at.x + 0.4 });
    s.focus = purse.pos;
    // Strolls off, stops, feels his pockets, looks about: an honest finder has time.
    void (async () => {
      const to = off(at, 22, G.player.pos) ?? at;
      await s.near(22, 70, purse.pos);
      await s.walk(man, to, { speed: 1.15 });
      for (const line of ['Where is my purse?', 'It was in this pocket. It was!', 'The whole pension, Allah’ım...']) {
        man.play('look', { loop: false });
        s.say(man, line);
        await s.wait(rnd(9, 13));
      }
    })().catch(() => {});
    const found = await s.until(() => (s.ask('Pick up the purse', purse.pos, 1.9) ? true : s.age > 100 ? false : s.pending));
    if (!found) return;
    s.gesture('pick_up', purse.pos, { full: true });
    await s.wait(0.6);
    s.drop(purse);
    s.focus = null;
    const cash = pick([240, 380, 560]);
    G.ui.help(`${cash} TL and an ID card: ${man.name}. He is just ahead. Or nobody saw it.`, 6);
    const arrow = s.arrow(man);
    const gave = await s.until(() => {
      if (man.gone || man.health <= 0 || man.fear) return false;
      if (s.ask('“Is this yours?”', man.pos, 2.6)) return true;
      return s.far(man) > 48 || G.player.vehicle ? false : s.pending;
    });
    arrow.remove();
    if (!gave) {
      s.pay(cash, 'Found purse');
      s.street.memory.kept = (s.street.memory.kept ?? 0) + 1;
      return;
    }
    man.set_(null);
    s.gesture('interact', man);
    man.lookAt(G.player);
    await s.talk(man, ['My purse! And everything still in it! There are people like you left?', 'I was already going to ring the bank. Come, take this, I insist.', 'Helal olsun! Wait, wait, this is yours.']);
    s.pay(pick([80, 100, 150]), 'Finder’s reward');
    s.kind_();
    await s.wait(1);
  },
};

/** An old man who has walked further than he remembers, and a daughter who calls for him. */
const strayed = {
  id: 'strayed', weight: 0.8, on: 'foot', hours: [9, 21], again: 700, lasts: 280,
  place: (ctx) => spot(ctx, { r: 1, min: 22, max: 44 }),
  async run(s, at) {
    const name = pick(['Rıza Dede', 'Nazım Dede', 'Hasan Dede']);
    const old = s.ped('m_old', at, { name, clip: 'idle_fold' });
    const girl = s.ped(pick(['f_adult', 'f_scarf', 'f_suit']), off(at, 70, G.player.pos) ?? off(at, 48) ?? beside(at, 20), { name: 'His daughter' });
    s.tick((dt) => s.far(old) < 9 && !old.order && s.face(old, G.player, dt, 3));
    if (!(await s.near(13, 80))) return;
    s.say(old, ['There was a peach orchard here. Where is the orchard?', 'Evladım, this street was shorter this morning.', 'I went out for bread. Then they moved my house.']);
    const yes = await s.until(() => (s.ask(`Take ${name} home`, old.pos, 2.4) ? true : s.age > 130 ? false : s.pending));
    if (!yes) return;
    old.play('idle', { loop: true });
    s.gesture('yes', old, { full: false });
    s.reach = 150;
    old.follow(G.player);
    await s.talk(old, 'My daughter wears a blue scarf. Or that was her mother. Slowly, slowly!');
    const arrow = s.arrow(girl);
    G.ui.objective(`Bring ${name} to his daughter.`);
    s.onEnd = () => G.ui.objective('');
    const lines = ['I drove the first dolmuş on this road. No brakes. Beautiful.', 'Do you know the price of a flat here in 1979? A cow and a half.', 'You walk like a postman. I like postmen.', 'That building was a cinema. I kissed my wife in row nine.', 'Whose child are you?'];
    let next = G.time + 8;
    let call = 0;
    const back = await s.until(() => {
      if (old.order?.kind !== 'follow') old.follow(G.player);
      if (G.time > next && lines.length) {
        s.say(old, lines.splice(Math.floor(Math.random() * lines.length), 1)[0], 4);
        next = G.time + rnd(11, 16);
      }
      if (s.far(girl) < 32 && G.time > call) {
        call = G.time + 7;
        s.say(girl, ['Baba! BABA!', 'Has anybody seen my father? Baba!']);
      }
      if (flat(old.pos, girl.pos) < 6) return true;
      return G.player.vehicle || old.health <= 0 || s.far(old) > 40 ? false : s.pending;
    });
    arrow.remove();
    G.ui.objective('');
    if (!back) {
      s.say(old, 'Hm. Gone. The young have no time.');
      return;
    }
    old.set_(null);
    void s.walk(old, girl, { stop: 0.8 });
    await s.walk(girl, old, { run: true, stop: 0.8 });
    s.say(girl, ['Baba! Two hours! I have asked every policeman in Nilüfer!', 'Baba, the bread is in your pocket! You went the wrong way home!']);
    await s.wait(3.4);
    girl.lookAt(G.player);
    await s.talk(girl, ['How can I thank you? No, at least let me pay for your tea.', 'Bless the mother who brought you up.']);
    s.pay(150, `${name} is home`);
    s.kind_();
    old.play('wave', { loop: false, full: false });
    s.say(old, 'Come by on Sunday! I show you the orchard!');
    await s.wait(3);
  },
};

/** Two about a parking space. Leave them, calm them, or join in. */
const quarrel = {
  id: 'quarrel', among: true, weight: 0.9, hours: [9, 24], dry: false, on: 'foot',
  place: (ctx) => spot(ctx, { r: 1.5, min: 22, max: 46 }),
  async run(s, at) {
    const h = at.heading + Math.PI / 2;
    const a = s.ped(pick(['m_adult', 'm_worker', 'm_adult2']), { ...beside(at, 0.62, h), heading: h + Math.PI }, { name: pick(MEN) });
    const b = s.ped(pick(['m_suit', 'm_young2', 'm_shop']), { ...beside(at, -0.62, h), heading: h }, { name: pick(['Tarık', 'Bülent', 'Selim']) });
    const pair = [a, b];
    let heat = 0.45;
    let turn = 0;
    let next = 0;
    let boxing = false;
    const lines = [
      ['That space was mine. I was indicating!', 'You were on the phone!'], ['I have parked here for twenty years!', 'Then move, it is my turn!'], ['Do you know who I am?', 'A man who cannot park!'],
      ['Lower your hand!', 'Lower your voice, first!'], ['Look, the whole street is laughing.', 'At you, abi. At you.'], ['Say that again!', 'I will say it slower, too.'],
    ];
    const strike = () => {
      boxing = true;
      a.attack(b);
      b.attack(a);
    };
    s.onHit = (ped, by) => {
      if (!pair.includes(ped)) return true;
      if (by !== G.player) return true; // one another
      // Whoever strikes one of them has them both.
      boxing = true;
      for (const p of pair) if (p.health > 30) p.attack(G.player);
      return true;
    };
    const near = s.near(30, 60);
    s.tick((dt) => {
      if (boxing || s.done) return;
      for (const [i, p] of pair.entries()) s.face(p, pair[1 - i], dt);
      if (G.time < next || !s.met) return;
      const [i, who] = [Math.floor(turn / 2) % lines.length, pair[turn % 2]];
      s.say(who, lines[i][turn % 2], 2.6);
      who.play(pick(['insult', 'talk2', 'insult', 'refuse']), { loop: false, full: false });
      pair[1 - (turn % 2)].play('idle', { loop: true });
      turn++;
      next = G.time + 3.1;
    });
    if (!(await near)) return;
    s.audience(at, 5, { r: 3.6, seconds: 34, film: 0.5 });
    // It gets hotter by itself; every calm word costs a little patience of everybody.
    const end = await s.until((dt) => {
      if (boxing) return 'fight';
      heat += dt * 0.011;
      if (heat > 1) return 'blows';
      if (s.ask(heat > 0.75 ? 'Step between them' : 'Calm them down', at, 2.7)) {
        heat -= 0.24;
        next = G.time + 3.4;
        s.gesture('refuse', at, { full: false });
        G.ui.subtitle(G.player.name, pick(['Beyler, beyler! It is only a parking space.', 'Come on, abi. You two will meet at the tea house tomorrow.', 'Breathe. Both of you. It is a Clio, not a yacht.']), 3);
      }
      return heat < 0.05 ? 'peace' : s.pending;
    });
    if (end === 'peace') {
      s.done = true;
      for (const [i, p] of pair.entries()) p.lookAt(pair[1 - i]);
      await s.wait(3);
      await s.talk(a, ['That is true. My mother is ill, I am not myself. Hakkını helal et.', 'Fine. Fine! You take it. I will walk, my doctor will be happy.']);
      pair.forEach((p) => p.play('interact', { loop: false, full: false }));
      await s.talk(b, ['Estağfurullah, abi. The tea is on me.', 'No, you take it. We have lost more petrol shouting.']);
      a.lookAt(G.player);
      await s.talk(a, 'And you, young one: this is for your trouble. Have a tea too.');
      s.pay(120, 'Peace on the pavement');
      s.kind_();
      return;
    }
    if (end === 'blows') {
      s.say(b, 'That is it!', 2);
      strike();
      G.peds.watchers(at);
    }
    const until = G.time + 26;
    await s.until(() => {
      const up = pair.filter((p) => p.health > 0 && !p.gone);
      return up.length < 2 || pair.some((p) => p.health < 45) || G.time > until ? true : s.pending;
    });
    for (const p of pair) {
      G.combat.fights.delete(p);
      if (p.health > 0 && p.state === 'foot') p.set_(null);
    }
    s.done = true;
    const last = pair.find((p) => p.health > 0);
    if (last) s.say(last, ['Enough! Look at us. Two grown men.', 'My shirt! This was new!']);
    await s.wait(3.5);
  },
};

/** Two want a picture with the street behind them. */
const photo = {
  id: 'photo', weight: 0.8, on: 'foot', hours: [9, 20],
  place: (ctx) => spot(ctx, { r: 1.5, min: 20, max: 44 }),
  async run(s, at) {
    const h = at.heading;
    const one = s.ped(pick(['f_young', 'f_young2']), { ...beside(at, 0.32, h + Math.PI / 2), heading: h }, { name: pick(['Buse', 'İrem', 'Naz']) });
    const two = s.ped(pick(['m_young2', 'f_adult', 'm_adult']), { ...beside(at, -0.32, h + Math.PI / 2), heading: h }, { name: pick(['Kaan', 'Ece', 'Tuna']) });
    if (two.who[0] === 'f') two.name = 'Ece';
    else two.name = 'Kaan';
    one.body.held = { kind: 'phone', hand: 'right', lit: true };
    one.body.overlay('phone');
    s.tick((dt) => s.far() < 10 && !s.posing && [one, two].forEach((p) => s.face(p, G.player, dt, 3)));
    if (!(await s.near(9, 80))) return;
    s.say(one, ['Excuse me! Could you take one of us?', 'Pardon, bir fotoğraf? Our arms are too short.']);
    if (!(await s.until(() => (s.ask('Take their picture', at, 3.2) ? true : s.far() > 24 ? false : s.pending)))) {
      s.say(two, 'Never mind, we do it with the timer.');
      await s.wait(2);
      return;
    }
    s.posing = true;
    one.body.overlay(null);
    one.body.held = null;
    for (let n = 0; n < 3; n++) {
      for (const p of [one, two]) {
        const q = G.player.pos;
        p.heading = Math.atan2(q.x - p.pos.x, q.z - p.pos.z);
        p.play(pick(['wave', 'dance', 'yes', 'idle_fold']), { loop: n === 1, full: n === 1 });
      }
      if (n === 1) s.say(two, 'One more, a funny one!', 2);
      await s.wait(1.3);
      G.audio?.play?.('camera');
      G.fx?.glow?.(G.player.pos.x, G.player.pos.y + 1.5, G.player.pos.z, 0.3, [1, 1, 1], 1);
      await s.wait(0.5);
      if (s.far() > 9) break;
    }
    for (const p of [one, two]) p.play('idle', { loop: true });
    await s.talk(one, ['Wow, you cut off only one foot. Teşekkürler!', 'This goes straight to grandma. Thank you!', 'You have an eye! Here, have one of my sweets.']);
    G.player.health = Math.min(100, G.player.health + 6);
    s.kind_();
    await s.wait(1.5);
  },
};

export default [snatcher, wallet, strayed, quarrel, photo];

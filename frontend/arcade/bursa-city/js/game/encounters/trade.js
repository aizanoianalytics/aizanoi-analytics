/** Things to eat and those who sell them: the simit man, the melon van, the queue before the oven. */
import { G, pick, rnd } from '../../core/g.js';
import { kerb, shop, spot } from './places.js';

const eat = (n) => (G.player.health = Math.min(100, G.player.health + n));
const turned = (p, side, ahead = 0) => {
  const h = p.heading;
  return { x: p.x + Math.cos(h) * side + Math.sin(h) * ahead, z: p.z - Math.sin(h) * side + Math.cos(h) * ahead, heading: h };
};

const simit = {
  id: 'simit', weight: 1.2, on: 'foot', hours: [6.5, 19], again: 360,
  place: (ctx) => spot(ctx, { r: 1.1, min: 24, max: 52 }),
  async run(s, at) {
    s.poses();
    const man = s.ped(pick(['m_old', 'm_old2', 'm_shop']), at, { name: pick(['Simitçi Yaşar', 'Simitçi Mümin', 'Simitçi Ali Usta']), scale: 1 });
    man.body.overlay('idle_tray');
    s.worn('tray', man, [0, 1.8, 0.02]);
    s.prop('stand', turned(at, -0.75, 0.1));
    let next = 0;
    const calls = ['Taze simiiit! Sıcak simit!', 'Simitçiii! Straight from the oven!', 'Çay var, simit var, gossip for free!'];
    s.tick((dt) => {
      if (s.far(man) < 6) s.face(man, G.player, dt, 3);
      if (G.time < next || s.far() > 40 || s.far() < 5) return;
      next = G.time + rnd(9, 14);
      G.audio?.play?.('simit_bell', { at: man.pos, volume: 0.7 });
      if (s.far() < 21 && !G.ui.speaking) s.say(man, calls);
    });
    if (!(await s.near(12, 160))) return;
    // One or two of the neighbours are quicker.
    const first = G.peds.crowd.find((p) => !p.seated && !p.fear && p.state === 'foot' && s.far(p) > 3 && Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < 16);
    if (first) void first.walkTo(...Object.values(turned(at, 0.9, 1)).slice(0, 2), { y: at.y }).then((ok) => {
      if (!ok || first.gone || s.over) return;
      first.pause = G.time + 6;
      first.play('interact', { loop: false, full: false });
      first.body.held = { kind: 'simit', hand: 'left' };
    });
    let sold = 0;
    const news = [
      'They say the metro will be on time tomorrow. They say it every day.', 'Do not park in front of the pharmacy. The lady there has a brother with a tow truck.', 'If you see children with a ball: they cheat, but nicely.',
      'Somebody left a purse on this very corner last week. The one who gave it back got a tea from me.', 'My knees say rain. The television says sun. Trust the knees.', 'A wedding went by an hour ago. I still hear the drum, or it is my heart.',
    ];
    while (sold < 3) {
      const what = await s.until(() => {
        if (s.far() > 30 || s.age > 230) return null;
        return s.ask(sold ? 'Another one, and a tea · 25 TL' : 'Buy a simit · 15 TL', man.pos, 2.5) ? (sold ? 25 : 15) : s.pending;
      });
      if (!what) return;
      if (!s.cost(what, 'Simit')) continue;
      sold++;
      s.gesture('interact', man, { full: false });
      G.audio?.ui?.('cash');
      await s.wait(0.7);
      const p = G.player;
      p.play('consume', { loop: false, full: false });
      if (sold > 1) G.audio?.play?.('tea_glass', { at: man.pos, volume: 0.6 });
      eat(what);
      await s.talk(man, sold === 1 ? pick(['Afiyet olsun! Careful, it is hot.', 'Take this one, the sesame is still singing.']) : news.splice(Math.floor(Math.random() * news.length), 1)[0]);
    }
    await s.talk(man, 'Three! You will not fit through the door any more. Hayırlı işler!');
    await s.wait(1);
  },
};

/** A van with its doors open and a hill of melons before it. */
const melons = {
  id: 'melons', weight: 0.9, hours: [9, 21], again: 600, lasts: 300,
  place: (ctx) => kerb(ctx, { id: 'transa', min: ctx.riding ? 55 : 30, max: ctx.riding ? 120 : 75, rank: 3, side: 2.1 }),
  async run(s, at) {
    s.car('transa', at, { color: '#e9e5da' });
    const heap = { ...at.walk, heading: at.heading };
    s.prop('melons', heap);
    s.focus = heap;
    s.solid(heap, 0.95);
    const man = s.ped(pick(['m_shop', 'm_old2', 'm_adult2']), { ...turned(heap, 0, 1.35), heading: at.walk.heading + Math.PI }, { name: 'Karpuzcu' });
    s.tick((dt) => s.far(man) < 8 && s.face(man, G.player, dt, 3));
    let next = 0;
    s.tick(() => {
      if (G.time < next || s.far(man) > 24 || G.ui.speaking || s.dealing) return;
      next = G.time + rnd(10, 16);
      s.say(man, ['Karpuuuz! Kesmece karpuz! Red as a football shirt!', 'Diyarbakır’dan geldi! Knock on it, listen, then talk to me!', 'Two for the price of one and a half!']);
      man.play('wave', { loop: false, full: false });
    });
    if (!(await s.near(9, 200, heap))) return;
    // Three times down, and he starts to suffer.
    let price = pick([120, 140, 160]);
    let down = 0;
    s.dealing = true;
    await s.talk(man, `For you: ${price} TL, and I cut it open, my word on it!`);
    const least = Math.round(price * rnd(0.45, 0.6));
    let patience = 0;
    const deal = await s.until((dt) => {
      if (s.far(man) > 14 || G.player.vehicle) return false;
      patience += dt;
      if (s.ask(patience > 6 || down > 3 ? `Take it · ${price} TL` : `“Too much!” (${price} TL)`, heap, 3.2)) {
        if (patience > 6 || down > 3) return true;
        down++;
        patience = 0;
        const was = price;
        price = Math.max(least, Math.round((price * rnd(0.78, 0.9)) / 5) * 5);
        s.gesture('refuse', man, { full: false });
        s.say(man, price === was ? pick(['Lower than that I pay you!', 'My children look at me from the photo in the van.']) : pick([`${price}! And you break my heart.`, `${price}. My wife must not hear this.`, `Valla, ${price}. It cost me more to carry it!`]), 3);
        man.play(pick(['insult', 'refuse', 'talk2']), { loop: false, full: false });
        if (price === least) down = 9;
      }
      return s.pending;
    });
    if (!deal || !s.cost(price, 'A watermelon')) {
      s.say(man, ['Go, go! You will dream of it tonight!', 'You looked at it, it is half eaten!']);
      await s.wait(2);
      return;
    }
    G.audio?.play?.('land', { at: heap, rate: 1.4, volume: 0.5 });
    G.player.play('interact', { loop: false, full: false });
    await s.wait(0.8);
    G.player.play('consume', { loop: false, full: false });
    eat(45);
    await s.talk(man, down > 2 ? 'You bargain like my mother-in-law. Afiyet olsun!' : 'You did not even bargain? Come every day!');
    await s.wait(1);
  },
};

/** The bread comes out in a few minutes, and everybody knows it. */
const queue = {
  id: 'queue', weight: 1, on: 'foot', hours: [6.5, 20.5], dry: false, again: 500,
  place: (ctx) => shop(ctx, ['bakery', 'patisserie']),
  async run(s, at) {
    // Along the wall, away from the door.
    const side = [1, -1].find((k) => [1, 2, 3].every((n) => {
      const q = turned(at, k * n * 0.85);
      return !G.nav.blocked(q.x, q.z, at.y, 0.3) && G.world.surface(q.x, q.z) !== 0;
    }));
    if (!side) return;
    const place = (n) => ({ ...turned(at, side * n * 0.85), heading: at.heading - (side * Math.PI) / 2 });
    const line = [];
    const come = (model, n) => {
      const q = place(n);
      const p = s.ped(model, q, { name: pick(['Fatma Teyze', 'Sabri Bey', 'Nuran', 'Cihan', 'Perihan Hanım']) });
      line.push(p);
      return p;
    };
    const models = ['f_scarf', 'm_old', 'f_adult', 'm_young2', 'f_old'].sort(() => Math.random() - 0.5);
    for (let n = 0; n < 5; n++) {
      const q = place(n);
      if (G.nav.blocked(q.x, q.z, at.y, 0.28) || G.world.surface(q.x, q.z) === 0) break;
      come(models[n], n);
    }
    s.reach = 150;
    let next = G.time + 7;
    let cheeky = false;
    const order = () => line.forEach((p, n) => {
      if (p === G.player) return;
      const q = place(n);
      void p.walkTo(q.x, q.z, { stop: 0.2 }).then(() => !p.gone && !p.order && (p.heading = q.heading));
    });
    s.tick(() => {
      if (G.time < next || !line.length || line[0] === G.player) return;
      next = G.time + rnd(5, 8);
      const p = line.shift();
      p.play('interact', { loop: false, full: false });
      G.audio?.play?.('house_door_open', { at: p.pos, volume: 0.4 });
      void p.wait(1.2).then(() => {
        if (p.gone || s.over) return;
        p.body.held = { kind: 'shopping_bag', hand: 'right' };
        s.peds.splice(s.peds.indexOf(p), 1);
        p.scene = null;
        G.peds.join(p);
      });
      order();
    });
    if (!(await s.near(9, 150))) return;
    s.say(line.at(-1), ['Two minutes, he said. Ten minutes ago.', 'You can smell it down to the metro.', 'It is worth it. It is always worth it.']);
    const how = await s.until(() => {
      if (!line.length) return 'free';
      if (s.far() > 22) return null;
      const end = place(line.length);
      if (line.length > 1 && s.ask('Push in', { ...turned(at, side * 0.2, 0.75) }, 0.95)) return 'push';
      return s.ask('Join the queue', end, 1.5) ? 'join' : s.pending;
    });
    if (!how) return;
    if (how === 'push') {
      cheeky = true;
      for (const p of line) {
        p.lookAt(G.player);
        p.play('insult', { loop: false, full: false });
      }
      await s.talk(line[0], ['EXCUSE me? Are we lamp posts?', 'Oh, look, a prince! Please, Your Majesty!', 'Sıra var burada, sıra! There is a QUEUE!']);
      if (line[1]) await s.talk(line[1], 'Give him his bread, Sabri, or we listen to him all day.');
    } else if (how === 'join') {
      line.push(G.player);
      const lines = ['And then she said: but that is MY balcony!', 'The price of flour... no, I do not want to talk about it.', 'My nephew does computers. He repairs the toaster too.', 'You are new here? You stand well.'];
      let talk = G.time + 3;
      await s.until(() => {
        const n = line.indexOf(G.player);
        if (n < 0) return true;
        const q = place(n);
        if (s.far(q) > 3.4) {
          line.splice(n, 1);
          return 'left';
        }
        if (n === 0) return true;
        if (G.time > talk && lines.length) {
          talk = G.time + rnd(6, 9);
          s.say(line[n - 1], lines.splice(Math.floor(Math.random() * lines.length), 1)[0]);
        }
        G.ui.help(`${n} before you. Stay in line.`, 0.5);
        return s.pending;
      });
      if (line[0] !== G.player) {
        order();
        await s.wait(2);
        return;
      }
    }
    const bought = await s.until(() => (s.far() > 9 ? false : s.ask('Warm bread and a poğaça · 30 TL', at, 2.4) ? true : s.pending));
    line.splice(line.indexOf(G.player), line.includes(G.player) ? 1 : 0);
    order();
    if (!bought || !s.cost(30, 'Warm bread')) return;
    G.player.play('consume', { loop: false, full: false });
    G.audio?.ui?.('cash');
    eat(cheeky ? 20 : 40);
    G.ui.help(cheeky ? 'It is warm, but forty eyes are on your back.' : 'The end of the loaf is gone before you are at the corner. As it should be.', 4);
    if (!cheeky) s.kind_();
    await s.wait(3);
  },
};

export default [simit, melons, queue];

/** Music in the street: a wedding before the house, a boy off to the army, a man with a saz. */
import { G, pick, rnd } from '../../core/g.js';
import { spot } from './places.js';

const place = (p, side, ahead, turn = 0) => {
  const h = p.heading;
  return { x: p.x + Math.cos(h) * side + Math.sin(h) * ahead, z: p.z - Math.sin(h) * side + Math.cos(h) * ahead, heading: h + turn };
};
const LINE = 0.66;

function party({ id, who, weight, hours, again, words, name, reward, gift }) {
  return {
    id, weight, hours, again, on: 'foot', lasts: 260,
    place: (ctx) => spot(ctx, { r: 2.9, min: 30, max: 66, soft: true, tries: 34, shops: 8 }) ?? spot(ctx, { r: 2.3, min: 28, max: 62, soft: true, tries: 24, shops: 5 }),
    async run(s, at) {
      s.poses();
      // The musicians with their backs to the wall, the line before them.
      const drum = s.ped('m_adult2', place(at, 0.75, -1.9), { name: 'Davulcu', scale: 1 });
      const pipe = s.ped('m_old2', place(at, -0.7, -1.9), { name: 'Zurnacı', scale: 1 });
      drum.body.overlay('idle_davul');
      pipe.body.overlay('idle_zurna');
      s.worn('davul', drum, [0.03, 1.0, 0.38], [0, 0, 0.12]);
      s.worn('tokmak', drum, [0, 0, 0.02], [1.15, 0.4, 0], 'hand_r');
      s.worn('cubuk', drum, [0, 0, 0.02], [-1.2, 0.35, 0], 'hand_l');
      s.worn('zurna', pipe, [0.005, 1.51, 0.13], [0, 0.38, 0]);
      const n = 4;
      const models = pick([['m_young2', 'f_adult', 'm_adult', 'f_scarf'], ['m_young', 'm_adult', 'f_young2', 'm_suit'], ['f_young', 'm_adult', 'f_suit', 'm_young2']]);
      const line = models.map((m, i) => s.ped(m, place(at, (i - (n - 1) / 2) * LINE - 0.3, 0.7, Math.PI), { name: 'A guest', scale: rnd(0.97, 1.02) }));
      const t = Math.random();
      for (const p of line) {
        p.play('halay', { loop: true });
        p.body.loopTime = t;
      }
      const host = s.ped(who, place(at, 2.1, -0.6, -Math.PI / 2 - 0.4), { name });
      host.body.overlay('idle_clap');
      s.prop('balloons', place(at, -2, -1.7));
      s.tune('dance', { x: drum.pos.x, y: drum.pos.y + 1, z: drum.pos.z }, 1.15);
      s.reach = 110;
      const p = G.player;
      let inLine = false;
      const dance = (x) => {
        if (x === inLine) return;
        inLine = x;
        p.control(!x);
        p.play(x ? 'halay' : 'idle', { loop: true });
        if (x) p.body.loopTime = line[0].body.loopTime;
      };
      s.onEnd = () => dance(false);
      if (!(await s.near(17, 200))) return;
      s.audience(at, 5, { r: 4.2, seconds: 40, film: 0.35, clip: 'idle_clap' });
      s.say(host, words.hello, 4);
      let since = 0;
      let paid = false;
      let cheer = G.time + 9;
      await s.until((dt) => {
        if (s.far() > 38 || p.vehicle) return true;
        if (G.time > cheer) {
          cheer = G.time + rnd(9, 14);
          if (Math.random() < 0.45) s.say(host, words.proud, 3);
          else s.say(pick(line), words.cheers, 3);
          s.audience(at, 2, { r: 4.4, seconds: 25, film: 0.3, clip: 'idle_clap' });
        }
        const end = place(at, ((n - 1) / 2 + 1) * LINE - 0.3, 0.7, Math.PI);
        if (!inLine) {
          if (s.ask('Join the halay', at, 3.4)) {
            p.pos.x = end.x;
            p.pos.z = end.z;
            p.heading = end.heading;
            dance(true);
            s.say(line[n - 1], ['Right, right, left, and down! You have it!', 'Hold my finger, not my watch!'], 3);
            G.ui.help('Move or press Interact to leave the line.', 4);
          }
          return s.pending;
        }
        since += dt;
        p.health = Math.min(100, p.health + dt * 1.2);
        if (since > 12 && !paid) {
          paid = true;
          s.say(host, words.gift, 4);
          s.pay(reward, gift);
          s.kind_();
        }
        const i = G.input;
        if (i.hit('interact') || Math.abs(i.axis('moveX')) + Math.abs(i.axis('moveY')) > 0.4 && since > 1) {
          i.eat('interact');
          dance(false);
        }
        return since > 45 ? true : s.pending;
      });
      dance(false);
      for (const q of line) q.play('idle', { loop: true });
      s.say(host, words.bye, 4);
      await s.wait(3);
    },
  };
}

const wedding = party({
  id: 'wedding', weight: 1, hours: [11, 23.5], again: 600, who: 'f_old', name: 'Mother of the groom', reward: 100, gift: 'Pinned to your jacket',
  words: {
    hello: ['Buyurun, buyurun! Whoever passes is a guest!', 'The bride is still at the hairdresser, so we dance!'],
    proud: ['My son! My lion! He cannot dance at all!', 'The neighbours called. They ask if they may come too!', 'Eat! Why does nobody eat?'],
    cheers: ['Haydi! Haydi! Louder!', 'Oy oy oy! One more time round!', 'Who brought a drum to MY parking space?!'],
    gift: ['Look at those feet! Here, this goes on your jacket!', 'You are family now. You bring the dishes back!'],
    bye: ['She is here! The bride is here! To the cars, everybody!', 'A break! The drummer needs his lentil soup.'],
  },
});

const sendoff = party({
  id: 'sendoff', weight: 0.8, hours: [18, 24], again: 900, who: 'm_old', name: 'Uncle Mustafa', reward: 60, gift: 'From the soldier’s uncle',
  words: {
    hello: ['Our Emre goes to the army tonight! Come, make noise!', 'En büyük asker bizim asker!'],
    proud: ['He has never made his own bed! Six months!', 'I served in Erzurum. The tea froze in the glass!', 'My nephew! The tallest on the photograph!'],
    cheers: ['En büyük asker bizim asker!', 'Emre! Write to your mother!', 'Louder! They must hear us in Mudanya!'],
    gift: ['Bless you for sending him off. Buy yourself a kebab.'],
    bye: ['The bus! The bus is leaving! Emre! Where is Emre?!', 'He has gone behind the house to cry. Leave him.'],
  },
});

const busker = {
  id: 'busker', weight: 1.1, on: 'foot', hours: [10, 23], again: 480, lasts: 300,
  place: (ctx) => spot(ctx, { r: 1.7, min: 28, max: 60, shops: 9 }) ?? spot(ctx, { r: 1.3, min: 26, max: 60, shops: 7 }),
  async run(s, at) {
    s.poses();
    const man = s.ped(pick(['m_adult', 'm_old', 'm_adult2']), at, { name: pick(['Âşık Veli', 'Ozan Dursun', 'Saz Hüseyin']), scale: 1 });
    man.body.overlay('idle_saz');
    s.worn('saz', man, [-0.13, 1.08, 0.2], [0.12, 0, 0.14]);
    const box = s.prop('case', place(at, 0, 1.15));
    s.tune('saz', { x: at.x, y: at.y + 1.1, z: at.z }, 1.25);
    let ring = 0;
    s.tick(() => {
      if (G.time < ring || s.far() > 60) return;
      ring = G.time + 11;
      s.audience(at, 2, { r: 3.4, seconds: 26, range: 26, film: 0.25 });
    });
    if (!(await s.near(12, 200))) return;
    let given = 0;
    let next = G.time + 4;
    const lines = ['This one is about a mountain. They are all about a mountain.', 'My teacher had one string fewer and one heart more.', 'If you know the words, please do not sing.', 'I once played on television. They cut me out for the weather.'];
    await s.until(() => {
      if (s.far() > 34 || G.player.vehicle) return true;
      if (G.time > next && lines.length && s.far() < 8) {
        next = G.time + rnd(13, 19);
        s.say(man, lines.shift(), 4);
      }
      if (given < 3 && s.ask(given ? 'Another coin · 10 TL' : 'Drop a coin · 10 TL', box.pos, 2) && s.cost(10, 'For the music')) {
        given++;
        s.gesture('throw', box.pos, { full: false, rate: 1.5, to: 0.7 });
        void s.wait(0.6).then(() => G.audio?.play?.('cash', { at: box.pos, volume: 0.4 }), () => {});
        man.play('yes', { loop: false, full: false });
        s.say(man, ['Eyvallah! This string is for you.', 'Sağ ol! May your road be short and your tea hot.', 'A third one! You must be from Ankara.'][given - 1], 3);
        for (const p of G.peds.crowd) if ((p.watching ?? 0) > G.time && s.far(p) < 12 && p.body.over !== 'phone') p.body.overlay('idle_clap');
        G.player.health = Math.min(100, G.player.health + 5);
        if (given === 1) s.kind_();
      }
      return s.pending;
    });
    s.say(man, 'A short pause. Even the mountain needs a tea.');
    await s.wait(2);
  },
};

export default [wedding, sendoff, busker];

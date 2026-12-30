import { G, clamp, rnd } from '../../core/g.js';
import { clock, gap, isKerem } from './locations.js';

/** Oil wrestling at Çalı: read the pull, lean against it, then finish the throw. */
export const classes = [
  { name: 'Deste · 1 bout · 700 TL', board: 'deste', reward: 700, foes: [['m_young', 'İlyas from Demirci', 0]] },
  { name: 'Başaltı · 2 bouts · 1,600 TL', board: 'basalti', reward: 1600,
    foes: [['m_young2', 'Sefa from Yaylacık', 1], ['m_worker', 'Ramazan the Smith', 2]] },
  { name: 'Başpehlivan · 3 bouts · 3,200 TL', board: 'bas', reward: 3200,
    foes: [['m_worker', 'Hamdi the Tractor', 2], ['m_young', 'Bekir from Alaaddinbey', 3], ['m_adult2', 'Big Şaban', 4]] },
];
const CENTRE = { x: -3190, z: 6190 };
const REACH = 0.36;
const BEAT = 1.3;
const moves = [
  { key: 'left', cue: 'He drags you right · lean LEFT', side: 1 },
  { key: 'right', cue: 'He drags you left · lean RIGHT', side: -1 },
  { key: 'back', cue: 'He dives for your legs · sprawl BACK', side: 0 },
];
const thanks = ['Well wrestled, abi. No hard feelings.', 'You smell of victory. And olive oil.', 'Next year, same grass.'];
const keyName = (action, fallback) => (G.input?.label?.(action)) || fallback;
const moveCue = (cue) => {
  const k = keyName(cue.key, cue.key.toUpperCase());
  return cue.cue.replace(/\b(LEFT|RIGHT|BACK)\b/, (w) => (k.toUpperCase() === w ? w : `${w} (${k})`));
};

function held() {
  const x = G.input?.axis?.('moveX') ?? 0;
  const y = G.input?.axis?.('moveY') ?? 0;
  if (Math.abs(x) > 0.5 && Math.abs(x) >= Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < -0.5 ? 'forward' : y > 0.5 ? 'back' : null;
}
const pressed = () => G.input?.hit?.('interact') || G.input?.hit?.('jump') || G.input?.hit?.('ok');

/** Three claps on the drum before the first grip; every good one saves breath. */
async function pesrev(a) {
  const s = { off: -BEAT, beat: 0, good: 0, tried: false };
  a.help('Peşrev: press Interact on every drum beat.');
  await a.until('pesrev', { s }, (dt) => {
    // The big drum on the beat itself.
    if (s.off < 0 && s.off + dt >= 0) G.audio?.play?.('punch_heavy', { at: G.player.pos, rate: 0.7, volume: 0.9 });
    s.off += dt;
    if (!s.tried && pressed()) {
      s.tried = true;
      const good = Math.abs(s.off) < 0.26;
      if (good) s.good++;
      G.audio?.ui?.(good ? 'ok' : 'error');
    }
    a.objective(`Peşrev · ${s.off > -0.26 && !s.tried ? 'CLAP!' : 'wait for the drum…'} · ${s.good}/3`);
    if (s.off > 0.3) {
      s.off -= BEAT;
      s.beat++;
      s.tried = false;
    }
    return s.beat >= 3 ? true : a.pending;
  });
  return s.good;
}

async function bout(a, ring, foe, skill, breath, tag) {
  const me = G.player;
  const balance = a.bar('Balance · full means he is off his feet');
  const air = a.bar('Breath');
  const s = { edge: 0, breath, cue: null, left: 0, next: 1.6, finish: 0, slips: 0, clock: 0, turn: ring.heading };
  const stand = () => {
    const sx = Math.sin(s.turn), sz = Math.cos(s.turn);
    const x = ring.x + sx * s.edge * 0.5, z = ring.z + sz * s.edge * 0.5;
    Object.assign(me.pos, { x: x - sx * REACH, z: z - sz * REACH });
    Object.assign(foe.pos, { x: x + sx * REACH, z: z + sz * REACH });
    me.heading = s.turn;
    foe.heading = s.turn + Math.PI;
    if (me.body) me.body.tilt = 0.42 + s.edge * 0.12;
    if (foe.body) {
      foe.body.tilt = (s.cue?.side === 0 ? 0.75 : 0.42) - s.edge * 0.12;
      foe.body.lean = s.cue ? -s.cue.side * 0.2 : 0;
    }
  };
  const upright = a.own(() => {
    for (const { body } of [me, foe]) if (body) body.tilt = body.lean = 0;
    me.play?.('idle', { loop: true });
  });
  me.play?.('push', { loop: true, rate: 0.6 });
  foe.play?.('push', { loop: true, rate: 0.6 });
  let won;
  try {
    won = await a.until('wrestle', { s }, (raw) => {
      const dt = Math.min(raw, 0.1);
      const key = held();
      s.clock += dt;
      s.turn += dt * (skill % 2 ? 0.12 : -0.12);
      if (s.finish > 0) {
        const k = G.input?.label?.('interact') || 'INTERACT';
        a.objective(`${tag} · He is off balance · ${k} to throw!`);
        if (pressed()) return true;
        if ((s.finish -= dt) <= 0) {
          s.edge = 0.55;
          s.next = 0.7;
          a.help('Too slow. He found his feet.');
        }
      } else if (s.cue) {
        s.left -= dt;
        a.objective(`${tag} · ${moveCue(s.cue)}`);
        if (key === s.cue.key) {
          s.edge += 0.24;
          s.cue = null;
          s.next = rnd(0.9, 1.9) - skill * 0.12;
          G.audio?.ui?.('ok');
        } else if (s.left <= 0) {
          s.edge -= 0.3 + skill * 0.035;
          s.slips++;
          s.cue = null;
          s.next = rnd(0.9, 1.6);
          G.audio?.ui?.('error');
        }
      } else {
        // Between two pulls: press forward and spend breath, or stand and get it back.
        const pushing = key === 'forward' && s.breath > 0.04;
        s.edge += dt * (pushing ? 0.13 : -0.02 - skill * 0.008);
        s.breath = clamp(s.breath + dt * (pushing ? -0.2 : 0.11), 0, 1);
        const fwd = keyName('forward', 'FORWARD');
        a.objective(`${tag} · ${s.breath < 0.15 ? 'Out of breath · stand still' : `Hold ${fwd} to press him`}`);
        if ((s.next -= dt) <= 0) {
          s.cue = moves[Math.floor(rnd(0, 2.999))];
          s.left = 1.45 - skill * 0.14;
        }
      }
      if (s.edge >= 1 && s.finish <= 0) {
        s.edge = 1;
        s.cue = null;
        s.finish = 1.5 - skill * 0.1;
      }
      if (s.edge <= -1) return false;
      if (s.clock > 120) return s.edge > 0;                      // the referee decides
      stand();
      balance.set(clamp((s.edge + 1) / 2, 0, 1));
      air.set(s.breath);
      return a.pending;
    });
  } finally {
    upright();
    balance.remove();
    air.remove();
  }
  return { won, slips: s.slips, breath: s.breath };
}

export default {
  id: 'wrestling',
  title: 'Oil and Grass',
  place: 'wrestling_ground',
  brief: 'Oil wrestling on the hill ground of Çalı. Read the pull, lean against it and put him on his back.',
  unlock: () => isKerem() && clock() >= 9 && clock() < 21,
  async run(a) {
    const start = a.place('wrestling_ground');
    const me = G.player;
    if (me.vehicle) await a.leave(me.vehicle, 'Step out to enter the wrestling grass.');
    const tier = classes[await a.choose('Çalı Yağlı Güreşleri', classes.map((c) => c.name))];
    await a.say('Cazgır', 'Oil on the shoulders, respect in the heart. Two wrestlers, one green field!');
    const at = G.world.west?.wrestling ?? CENTRE;
    const ring = { x: at.x, z: at.z, heading: Math.PI / 2 };
    me.control?.(false);
    a.own(() => {
      me.control?.(true);
      G.ui.objective('');
      if (me.health > 0 && gap(me.pos, ring) < 8) me.teleport?.(start.x, start.z, start.heading ?? 0);
    });
    me.teleport(ring.x - 1.6, ring.z, ring.heading);
    let breath = 0.7 + 0.1 * (await pesrev(a));
    let slips = 0;
    for (let i = 0; i < tier.foes.length; i++) {
      const [model, name, skill] = tier.foes[i];
      const { ped, remove } = a.ped(model, a.near(start), name);
      ped.teleport?.(ring.x + 1.6, ring.z, ring.heading + Math.PI);
      me.teleport(ring.x - 1.6, ring.z, ring.heading);
      await a.say('Cazgır', i ? `Next to the oil, ${name}!` : `On the other side, ${name}!`);
      const r = await bout(a, ring, ped, skill, breath, `Bout ${i + 1}/${tier.foes.length}`);
      slips += r.slips;
      const loser = r.won ? ped : me;
      void loser.play?.('fall_down');
      await a.wait(0.5, 'down');
      G.audio?.play?.('body_hit', { at: loser.pos, volume: 0.8 });
      G.audio?.play?.('land', { at: loser.pos, volume: 0.6 });
      await a.wait(1.9, 'down');
      if (!r.won) {
        me.play?.('idle', { loop: true });
        a.fail(`${name} put your back on the grass.`);
      }
      await a.say(name, thanks[i % thanks.length]);
      remove();
      breath = Math.min(1, r.breath + 0.35);
    }
    const bow = a.own(() => me.play?.('idle', { loop: true }));
    void me.play?.('wave');
    await a.say('Cazgır', 'Kerem of Ataevler takes the day!');
    bow();
    const bouts = tier.foes.length;
    const grade = slips <= bouts ? 3 : slips <= bouts * 3 ? 2 : 1;
    return { reward: tier.reward, score: Math.max(1, bouts * 10 - slips), grade, board: tier.board };
  },
};

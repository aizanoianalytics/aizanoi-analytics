/**
 * What people tell each other over tea and nobody has a picture of. Nothing announces them, no arrow points to them; whoever
 * stumbles on one finds its name in the City Book afterwards. That a city keeps things no marker leads to is an idea of
 * anticalvin/hometown (no licence, js/myths.js: idea only); these are our own.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { G, clamp, damp, pick, rnd, wrap } from '../../core/g.js';
import { kerb, spot } from './places.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** id, name, and what the City Book says once it has been found. */
export const LEGENDS = [
  { id: 'cats', name: 'The Night Council', tale: 'Six cats, one chair, one point on the agenda. They adjourned when you came.' },
  { id: 'shaheen', name: 'The Shaheen without a driver', tale: 'It waits in the wet until somebody comes near, then it remembers an appointment.' },
  { id: 'waiting', name: 'The man at the kerb', tale: 'He has been waiting for the 6/F since 1994. It is five minutes away.' },
  { id: 'shadows', name: 'Karagöz and Hacivat', tale: 'They were stonemasons in this city once. They still have not finished the argument.' },
  { id: 'phone', name: 'The call after midnight', tale: 'No number, no name. Only the question whether you are wearing a vest.' },
  { id: 'lights', name: 'Lights over Uludağ', tale: 'The office says it was the cable car. The cable car has no comment.' },
  { id: 'crocodile', name: 'The crocodile of the stream', tale: 'Every supporter knows it. No fisherman admits it.' },
];
export const known = (id) => !!G.state.flags.legends?.[id];
function found(id) {
  if (known(id)) return;
  (G.state.flags.legends ??= {})[id] = true;
  const l = LEGENDS.find((q) => q.id === id);
  G.audio?.ui?.('win');
  G.ui.notify(l.name, { title: 'City legend', icon: 'star', seconds: 5 });
  G.emit('legend', { id });
}
/** Seen once, it hardly ever comes again. */
const rare = (id, weight) => ({ id: `legend_${id}`, legend: true, weight, again: 900, lure: () => (known(id) ? 0.05 : 1) });
/** Does the player look that way? `half`: radians to either side. */
const looking = (at, half) => {
  const eye = G.camera.position;
  const d = G.camera.getWorldDirection(look);
  return Math.abs(wrap(Math.atan2(at.x - eye.x, at.z - eye.z) - Math.atan2(d.x, d.z))) < half;
};
const look = new THREE.Vector3();
/** A thing of ours that a scene can clear away. */
const thing = (mesh, at, heading = 0) => {
  mesh.position.set(at.x, at.y, at.z);
  mesh.rotation.y = heading;
  G.scene.add(mesh);
  return {
    mesh, pos: mesh.position, follow() {},
    remove() {
      mesh.removeFromParent();
      mesh.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
      this.gone = true;
    },
  };
};
const drop = (s, o) => s.drop(o);

const cats = {
  ...rare('cats', 5), on: 'foot', hours: [0.5, 5.5], lasts: 240,
  // Under a lamp: what one cannot make out in the dark is no legend.
  place: (ctx) => {
    for (let i = 0; i < 5; i++) {
      const p = spot(ctx, { r: 2.3, min: 22, max: 60, soft: i > 2, shops: 0 });
      if (p && G.world.lamps.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 8)) return p;
    }
    return null;
  },
  async run(s, at) {
    const chair = s.prop('crate', at, at.heading);
    const all = Array.from({ length: 6 }, (_, i) => {
      const a = at.heading + (i - 2.5) * 0.52;
      const c = s.animal('cat', { x: at.x + Math.sin(a) * 1.9, z: at.z + Math.cos(a) * 1.9, heading: a + Math.PI });
      c.size.setScalar(rnd(1.15, 1.45));
      return c;
    });
    const head = s.animal('cat', { x: at.x, z: at.z, heading: at.heading });
    head.size.setScalar(1.6);
    head.pos.y = chair.pos.y + 0.32;
    const stay = s.tick(() => (head.pos.y = chair.pos.y + 0.32));
    if (!(await s.near(16, 200))) return;
    head.voice(0.7);
    await s.near(7.5, 60);
    if (s.far() > 7.5) return;
    // One after the other they turn round.
    const p = G.player;
    for (const c of [...all, head]) {
      c.heading = Math.atan2(p.pos.x - c.pos.x, p.pos.z - c.pos.z);
      await s.wait(0.13);
    }
    await s.wait(1.4);
    head.voice(0.9);
    await s.wait(0.8);
    found('cats');
    stay();
    for (const c of [...all, head]) {
      const a = Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z) + rnd(-0.9, 0.9);
      c.go(c.pos.x + Math.sin(a) * 26, c.pos.z + Math.cos(a) * 26, true);
    }
    await s.wait(6);
  },
};

const shaheen = {
  ...rare('shaheen', 5), dry: false, hours: [23, 5], lasts: 260,
  place: (ctx) => (ctx.wet > 0.15 || G.sky.weather === 'fog' ? kerb(ctx, { id: 'shaheen', min: 32, max: 110 }) : null),
  async run(s, at) {
    const v = s.car('shaheen', at, { color: '#d9d6c8' });
    v.engine.on = true;
    v.lights = true;
    s.focus = v;
    s.reach = 190;
    const it = await s.until(() => (v.wrecked || v.driver || v.stolen ? 'over' : s.far(v) < (G.player.vehicle ? 20 : 11) ? 'near' : s.pending));
    if (it === 'over') return;
    await s.wait(0.5);
    for (let i = 0; i < 2; i++) {
      v.lights = false;
      await s.wait(0.16);
      v.lights = true;
      await s.wait(0.2);
    }
    v.honk?.(0.25);
    v.drive({ roam: true, start: G.world.nearestRoad(v.pos.x, v.pos.z), fromCurb: true, style: 'fast', speed: 12 });
    // Whoever stands before the bonnet hears its opinion about that.
    let beep = G.time + 3;
    await s.until(() => {
      if (flat(v.pos, at) > 5) return true;
      if (G.time > beep) {
        beep = G.time + 5;
        v.honk?.(0.3);
      }
      return s.pending;
    });
    found('shaheen');
    await s.until(() => (s.far(v) > 60 && !G.peds.sees(v.pos) || s.far(v) > 130 ? true : s.pending));
    s.cars.length = 0;
    if (v !== G.player.vehicle) v.remove();
  },
};

const waiting = {
  ...rare('waiting', 1.6), on: 'foot', hours: [8, 19], lasts: 240,
  place: (ctx) => spot(ctx, { r: 1, min: 24, max: 52 }),
  async run(s, at) {
    const him = s.ped('m_old', at, { name: 'The man at the kerb', clip: 'idle' });
    s.focus = him;
    let asked = false;
    s.tick((dt) => s.far(him) < 7 && s.face(him, G.player, dt));
    const go = await s.until(() => {
      if (him.health <= 0 || him.fear) return 'no';
      if (!asked && s.far(him) < 5.5) {
        asked = true;
        s.say(him, 'Oğlum, has the 6/F gone by? They told me five minutes.');
      }
      return asked && s.ask('Ask him since when he waits', him, 2.6) ? 'yes' : s.pending;
    });
    if (go === 'no') return;
    await s.talk(him, 'Since the spring. The spring of ninety-four.');
    await s.wait(0.5);
    await s.talk(him, 'I had a good seat in the tea house, too. Go on, don’t let me keep you.');
    // Turn your back on him, and the pavement is empty.
    await s.until(() => (s.far(him) > 5 && !looking(him.pos, 1.15) || s.far(him) > 30 ? true : s.pending));
    if (him.health <= 0 || him.state !== 'foot') return;
    s.peds.length = 0;
    him.remove();
    await s.wait(1.2);
    found('waiting');
    if (Math.random() < 0.5) G.audio?.play?.('horn_bus', { at: { x: at.x, y: at.y, z: at.z }, volume: 0.35 });
  },
};

// ---- a shadow play --------------------------------------------------------------------------------------------------
const ACT = [
  ['Hacivat', 'Hay Hak! My dear Karagöz, the light is on. The honoured public has come.'],
  ['Karagöz', 'What public? One fellow in a jacket. Is he paying?'],
  ['Hacivat', 'Behave yourself! We are building a mosque here.'],
  ['Karagöz', 'We have been building it for six hundred years. Ask him whether he can carry stones.'],
  ['Hacivat', 'They have a metro now. It goes right under the stones.'],
  ['Karagöz', 'Petrol? How much is the litre?'],
  ['Hacivat', 'Me-tro, Karagöz! Oh, you have brought down the curtain!'],
];
/** The two of them in profile, on camel skin: Karagöz with the round beard and the long arm, Hacivat with the pointed one. */
function paintAct(x, w, h, t, who) {
  const g = x.createRadialGradient(w / 2, h * 0.62, 10, w / 2, h * 0.55, w * 0.62);
  g.addColorStop(0, '#fff0bd');
  g.addColorStop(0.6, '#f0b75f');
  g.addColorStop(1, '#8a4a1c');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  const figure = (side, talks) => {
    const nod = talks ? Math.sin(t * 9) * 0.07 : Math.sin(t * 1.3 + side) * 0.02;
    x.save();
    x.translate(w / 2 + side * 52, h - 16);
    x.scale(-side, 1);
    x.rotate(nod);
    const part = (color, pts) => {
      x.fillStyle = color;
      x.beginPath();
      pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b));
      x.closePath();
      x.fill();
      x.stroke();
    };
    x.strokeStyle = '#1c0f0a';
    x.lineWidth = 2.2;
    const [coat, sash, cap] = side < 0 ? ['#8c2a1e', '#2f6b52', '#3a1c12'] : ['#2f6b52', '#a5401f', '#7a2c1a'];
    part('#22120c', [[-13, 0], [-15, -26], [15, -26], [18, 0], [8, 0], [2, -20], [-4, 0]]);
    part(coat, [[-18, -24], [-14, -74], [12, -76], [19, -24]]);
    part(sash, [[-17, -38], [-16, -48], [16, -48], [18, -38]]);
    // Head, nose and beard.
    part('#c98d56', [[-11, -76], [-13, -97], [8, -101], [14, -93], [21, -88], [13, -84], [9, -76]]);
    if (side < 0) part('#1c0f0a', [[-12, -82], [12, -85], [13, -74], [3, -66], [-9, -70]]);
    else part('#1c0f0a', [[-2, -80], [13, -84], [20, -60], [6, -72]]);
    part(cap, side < 0 ? [[-17, -97], [-14, -112], [6, -117], [13, -101]] : [[-14, -97], [-9, -122], [4, -124], [11, -101]]);
    x.fillStyle = '#1c0f0a';
    x.beginPath();
    x.arc(5, -93, 2, 0, 7);
    x.fill();
    // The arm that does the talking.
    x.save();
    x.translate(8, -66);
    x.rotate(talks ? -0.7 + Math.sin(t * 7) * 0.6 : 0.5);
    part(coat, [[-4, -5], [side < 0 ? 40 : 28, -4], [side < 0 ? 46 : 33, 1], [side < 0 ? 40 : 28, 5], [-4, 6]]);
    x.restore();
    x.restore();
  };
  figure(-1, who === 'Karagöz');
  figure(1, who === 'Hacivat');
}
const shadows = {
  ...rare('shadows', 4), on: 'foot', hours: [20, 24], lasts: 200,
  place: (ctx) => spot(ctx, { r: 2, min: 26, max: 55, soft: true }),
  async run(s, at) {
    const c = document.createElement('canvas');
    [c.width, c.height] = [256, 160];
    const x = c.getContext('2d');
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const group = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.24, 1.4), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, color: '#ffffff' }));
    cloth.position.y = 1.45;
    const wood = new THREE.MeshStandardMaterial({ color: '#4a2c1b', roughness: 0.9 });
    const beam = (w, h, px, py) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), wood);
      m.position.set(px, py, 0);
      m.castShadow = true;
      group.add(m);
    };
    beam(0.09, 2.3, -1.17, 1.15);
    beam(0.09, 2.3, 1.17, 1.15);
    beam(2.5, 0.12, 0, 2.2);
    beam(2.3, 0.08, 0, 0.72);
    group.add(cloth);
    const o = thing(group, at, at.heading);
    s.props.push(o);
    s.solid(at, 0.7);
    let who = '';
    let next = 0;
    let light = 1;
    let lit = 1;
    s.tick((dt) => {
      light = damp(light, lit, 7, dt);
      cloth.material.color.setScalar(light * (0.94 + 0.06 * Math.sin(G.time * 17)));
      if (G.time < next || s.far() > 45) return;
      next = G.time + 0.09;
      paintAct(x, 256, 160, G.time, who);
      map.needsUpdate = true;
    });
    if (!(await s.near(8, 170))) return;
    const behind = () => {
      const [dx, dz] = [G.player.pos.x - at.x, G.player.pos.z - at.z];
      return s.far() < 4 && dx * Math.sin(at.heading) + dz * Math.cos(at.heading) < -0.5;
    };
    let caught = false;
    for (const [name, text] of ACT) {
      who = name;
      const seconds = clamp(text.length * 0.06, 2, 5);
      G.ui.subtitle(name, text, seconds);
      const end = G.time + seconds + 0.3;
      if (await s.until(() => (behind() ? 'behind' : G.time > end ? 'on' : s.far() > 26 ? 'left' : s.pending)) !== 'on') {
        caught = behind();
        break;
      }
    }
    who = '';
    // Nobody stands behind the cloth, and nothing burns there.
    lit = 0;
    G.audio?.play?.('door_close', { at: o.pos, volume: 0.25, rate: 0.6 });
    await s.wait(1);
    if (s.far() < 27) found('shadows');
    if (caught) G.ui.subtitle('', 'There is nobody behind the cloth. The lamp is cold.', 3.5);
    await s.wait(3);
  },
};

const PHONE = ['Is that you? Are you wearing a vest?', 'It is past midnight. Have you eaten?', 'There is a plate for you in the fridge. The second shelf.', 'And ring me when you get home.'];
const phone = {
  ...rare('phone', 7), on: 'foot', hours: [23, 5], dry: false, lasts: 150,
  place: (ctx) => {
    const p = (G.world.phones ?? []).filter((q) => flat(q, ctx.eye) < 80 && flat(q, ctx.eye) > 9).sort((a, b) => flat(a, ctx.eye) - flat(b, ctx.eye))[0];
    return p ? { x: p.x, y: p.y, z: p.z, heading: p.heading ?? 0 } : null;
  },
  async run(s, at) {
    let ring = 0;
    const up = await s.until(() => {
      if (G.time > ring) {
        ring = G.time + 3.2;
        G.audio?.play?.('phone_ring', { at: { x: at.x, y: at.y + 1.3, z: at.z }, volume: 1.4, variant: 2 });
      }
      return s.ask('Pick it up', at, 2) ? true : s.pending;
    });
    if (!up) return;
    G.audio?.play?.('door_open', { at, volume: 0.3, rate: 1.8 });
    s.gesture('phone', at);
    for (const line of PHONE) {
      G.ui.subtitle('A voice', line, 2.8);
      const end = G.time + 3;
      if (await s.until(() => (s.far() > 4 ? 'left' : G.time > end ? 'on' : s.pending)) === 'left') break;
    }
    G.player.play?.('idle', { loop: true });
    found('phone');
  },
};

/** Nothing between somebody and the sky over the mountain: a house of five floors hides it from sixty metres. */
const sky = ({ x, y = 0, z }) => [[9, 22], [19, 50], [36, 100]].every(([up, far]) => G.world.solid.ray(x, y + up, z, Math.SQRT1_2, Math.SQRT1_2, far) > far - 1);
const lights = {
  ...rare('lights', 3), hours: [22, 4], lasts: 120,
  // Uludağ stands in the south-east; only somebody with an open sky there sees anything.
  place: (ctx) => {
    if (!/clear|fair/.test(G.sky.weather)) return null;
    const { x, y, z } = ctx.eye;
    if (!sky(ctx.eye)) return null;
    return { x: x + 42, y: (y ?? 0) + 1, z: z + 42, heading: 0 };
  },
  async run(s) {
    s.reach = 1e9;
    const group = new THREE.Group();
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(16, 16, 1, 16, 16, 16);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, '#ffffff99');
    g.addColorStop(1, '#ffffff00');
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    const map = new THREE.CanvasTexture(c);
    const dots = [[-1, 0, '#a8ffd0'], [0, 0.35, '#ffffff'], [1, 0, '#a8ffd0']].map(([a, b, color]) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
      m.position.set(a * 21, b * 21, -a * 21);
      m.scale.setScalar(19);
      group.add(m);
      return m;
    });
    const o = thing(group, G.camera.position);
    s.props.push(o);
    const t0 = G.time;
    let away = 0;
    let [side, up] = [0, 0];
    const at = new THREE.Vector3();
    s.tick((dt) => {
      const t = G.time - t0;
      if (away) {
        away += dt;
        up += dt * away * 900;
        side += dt * away * 1500;
      } else {
        side = Math.sin(t * 0.35) * 45;
        up = Math.sin(t * 0.8) * 9;
      }
      // As far off as the mountain, however he walks.
      const eye = G.camera.position;
      at.set(eye.x + 620 + side, eye.y + 330 + up, eye.z + 620 - side);
      group.position.copy(at);
      dots.forEach((m, i) => (m.material.opacity = clamp(1 - away * 0.9, 0, 1) * (0.55 + 0.45 * Math.sin(t * 3 + i * 2.1))));
    });
    let seen = 0;
    const got = await s.until((dt) => {
      seen = looking(at, 0.42) && (G.frame % 10 || sky(G.player.pos)) ? seen + dt : 0;
      return seen > 2.4 ? true : s.age > 100 ? false : s.pending;
    });
    if (!got) return;
    away = 0.05;
    await s.wait(1.3);
    found('lights');
    if (Math.random() < 0.7) G.ui.subtitle('', 'That was the cable car. Surely.', 3);
    await s.wait(1.5);
    drop(s, o);
  },
};

const crocodile = {
  ...rare('crocodile', 6), hours: [5, 22], dry: false, lasts: 150,
  place: (ctx) => {
    let best = null;
    for (const [, , pts] of G.world.waters ?? []) for (let i = 0; i + 5 < pts.length; i += 3) {
      const q = { x: pts[i], z: pts[i + 1] };
      const d = flat(q, ctx.eye);
      if (d > 14 && d < 70 && (!best || d < best.d)) best = { ...q, y: pts[i + 2], d, heading: Math.atan2(pts[i + 3] - pts[i], pts[i + 4] - pts[i + 1]) };
    }
    return best && !G.world.solid.push({ x: best.x, z: best.z }, 0.6, best.y) ? best : null;
  },
  async run(s, at) {
    const hide = new THREE.MeshStandardMaterial({ color: '#4d7a35', roughness: 0.7 });
    const eye = new THREE.MeshStandardMaterial({ color: '#f3d54a', roughness: 0.3, emissive: '#a07a10', emissiveIntensity: 0.6 });
    const group = new THREE.Group();
    const box = (m, w, h, l, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
      b.position.set(x, y, z);
      group.add(b);
      return b;
    };
    box(hide, 0.26, 0.12, 0.62, 0, 0.05, 0.62);
    box(hide, 0.12, 0.07, 0.1, 0, 0.13, 0.86);
    box(hide, 0.42, 0.2, 0.42, 0, 0.07, 0.2);
    // The ridge of the back, and a tail that swings.
    const back = Array.from({ length: 9 }, (_, i) => box(hide, 0.42 - i * 0.035, 0.16 - i * 0.008, 0.17, 0, 0.05 + (i % 2) * 0.035, -0.1 - i * 0.21));
    const lids = [-1, 1].map((k) => box(eye, 0.07, 0.07, 0.08, k * 0.13, 0.21, 0.3));
    group.scale.setScalar(1.9);
    const top = Math.max(at.y, G.world.height(at.x, at.z)) + 0.05;
    const o = thing(group, { x: at.x, y: top, z: at.z }, at.heading);
    s.props.push(o);
    let down = 0;
    s.tick((dt) => {
      const t = s.age;
      if (!down) {
        o.pos.x += Math.sin(at.heading) * 0.2 * dt;
        o.pos.z += Math.cos(at.heading) * 0.2 * dt;
      } else down += dt;
      o.pos.y = top + Math.sin(t * 1.4) * 0.02 - down * 0.4;
      back.forEach((b, i) => (b.position.x = Math.sin(t * 1.8 - i * 0.6) * 0.016 * i));
      for (const l of lids) l.scale.y = t % 4.2 < 0.14 ? 0.1 : 1;
    });
    let seen = 0;
    await s.until((dt) => {
      seen = s.far(o) < 9 && looking(o.pos, 0.6) ? seen + dt : seen;
      return seen > 1.6 ? true : s.pending;
    });
    down = 0.01;
    await s.wait(1.4);
    found('crocodile');
    drop(s, o);
    await s.wait(1);
  },
};

export default [cats, shaheen, waiting, shadows, phone, lights, crocodile];

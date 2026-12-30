// The things nobody mentions. If you are reading this to find them all: they
// are more fun from the air. No DOM here, so the tests can stumble on them too.
export const EGG_IDS = Object.freeze([
  'yaren',
  'hezarfen',
  'kedi',
  'tribun',
  'midas',
  'hoca',
  'flamingo',
  'ziyaretci',
  'yeniyil',
]);
const far = (f, x, z) => Math.hypot(f.x - x, f.z - z);

/** Midnight between two years, with an evening on either side. */
export const festive = (d = new Date()) =>
  (d.getMonth() === 11 && d.getDate() === 31) || (d.getMonth() === 0 && d.getDate() === 1);

const PLACES = {
  uluabat: [{ id: 'yaren', kind: 'fisher', x: 210, s: 1330 }],
  yuva: [{ id: 'yaren', kind: 'fisher', x: 170, s: 4420 }],
  uludag: [{ id: 'hezarfen', kind: 'hezarfen', x: -330, s: 1050 }],
  aizanoi: [
    { id: 'kedi', kind: 'cat', x: 'river', s: 3500, up: 8.4 },
    { id: 'tribun', x: -430, s: 4330 },
  ],
  frig: [{ id: 'midas', x: 210, s: 2500 }],
  tuzgolu: [{ id: 'hoca', kind: 'hoca', x: -163, s: 660 }],
  nil: [{ id: 'ziyaretci', x: -420, s: 5700 }],
};

export class Eggs {
  constructor(flight, found = {}, date = new Date()) {
    this.f = flight;
    this.found = found;
    this.actors = [];
    this.extras = [];
    this.out = [];
    this.t = 0;
    this.calls = 0;
    this.near = 0;
    this.party = festive(date) ? 2 : 0;
    this.shells = 0;
    this.places = (PLACES[flight.leg.id] || []).map((p) => {
      let x = p.x;
      if (x === 'river') {
        const r = flight.leg.features.find((q) => q.type === 'river');
        x = r.x + Math.sin(p.s / r.wave + (r.phase || 0)) * r.sway;
      }
      const z = -p.s,
        y = flight.terrain.floor(x, z) + (p.up || 0);
      const actor = p.kind ? { kind: p.kind, x, y, z, rot: p.kind === 'cat' ? 0.4 : -0.6 } : null;
      if (actor) this.actors.push(actor);
      return { ...p, x, y, z, actor };
    });
    if (flight.leg.id === 'tuzgolu') this.#flamingos();
  }

  /** Real ones breed on the Salt Lake; these keep low over the white. */
  #flamingos() {
    for (let i = 0; i < 15; i++)
      this.extras.push({
        i,
        kind: 2,
        size: 0.8,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        bank: 0,
        phase: i,
        flap: 0.75,
        tint: 0,
      });
  }

  #find(id, extra = {}) {
    if (this.done?.[id]) return;
    (this.done ||= {})[id] = true;
    this.out.push({ id, fresh: !this.found[id], ...extra });
  }

  /** Returns what was stumbled on since the last frame. `called` is true on the frame of a clatter. */
  update(dt, called) {
    const f = this.f;
    this.t += dt;
    this.out.length = 0;
    for (const p of this.places) this[p.id](p, dt, called);
    for (const b of this.extras) {
      const row = Math.ceil(b.i / 2) * (b.i % 2 ? 1 : -1),
        s = 1500 + ((this.t * 17) % 2900);
      b.x = Math.sin(s / 500) * 130 + row * 6;
      b.z = -s + Math.abs(row) * 5;
      b.y = 17 + Math.sin(this.t + b.i) * 2;
      b.yaw = Math.sin(s / 500 + 1.57) * 0.25;
      b.phase += dt * 11;
    }
    if (this.party && f.mode === 'fly') {
      this.party -= dt;
      if (this.party <= 0) {
        this.party = 0.7 + ((this.shells * 0.37) % 1.6);
        this.shells++;
        if (this.shells > 2) this.#find('yeniyil');
        this.shell = this.shells;
      }
    }
    return this.out;
  }

  yaren(p, dt, called) {
    const f = this.f;
    p.actor.y = 0.1 + Math.sin(this.t * 1.1) * 0.25;
    p.actor.rot = -0.6 + Math.sin(this.t * 0.3) * 0.12;
    if (called && far(f, p.x, p.z) < 210 && f.y < 150) this.#find('yaren', { company: 1, x: p.x, y: 6, z: p.z });
  }

  hezarfen(p, dt) {
    const a = this.t * 0.16 + 2,
      f = this.f,
      q = p.actor;
    q.x = p.x + Math.cos(a) * 170;
    q.z = p.z + Math.sin(a) * 210;
    q.y = Math.max(f.terrain.floor(q.x, q.z) + 60, 250 + Math.sin(a * 2) * 18);
    q.rot = Math.atan2(-Math.sin(a) * 170, -Math.cos(a) * 210);
    q.far = 2600;
    this.near = Math.hypot(f.x - q.x, f.y - q.y, f.z - q.z) < 75 ? this.near + dt : 0;
    if (this.near > 1.2) this.#find('hezarfen');
  }

  kedi(p, dt, called) {
    if (called && far(this.f, p.x, p.z) < 190 && this.f.air.agl < 120) this.#find('kedi');
  }

  tribun(p) {
    const f = this.f;
    if (Math.abs(f.x - p.x) < 30 && Math.abs(f.z - p.z) < 60 && f.air.agl < 34) this.#find('tribun');
  }

  midas(p, dt, called) {
    if (called && far(this.f, p.x, p.z) < 420) this.calls++;
    if (this.calls >= 2) this.#find('midas');
  }

  hoca(p) {
    if (far(this.f, p.x, p.z) < 95 && this.f.air.agl < 75) this.#find('hoca');
  }

  ziyaretci(p, dt, called) {
    const f = this.f;
    if (called && !this.visit && far(f, p.x, p.z) < 260) {
      this.visit = { kind: 'saucer', x: p.x, y: 900, z: p.z, t: 0, far: 4000, glow: 0.5 };
      this.actors.push(this.visit);
      this.#find('ziyaretci');
    }
    const v = this.visit;
    if (!v) return;
    v.t += dt;
    const leave = v.t > 9,
      k = 1 - Math.exp(-dt * (leave ? 0.6 : 1.7));
    v.x += (f.x + (leave ? 900 : 0) - v.x) * k;
    v.y += (f.y + (leave ? 900 : 42) - v.y) * k;
    v.z += (f.z - v.z) * k;
    v.rot = v.t * 1.4;
    // It means well: a gentle hand up.
    f.beam = v.t > 1.5 && !leave ? 11 : 0;
    if (v.t > 16) {
      this.actors.splice(this.actors.indexOf(v), 1);
      this.visit = { ...v, x: 1e6, t: -1e9 };
    }
  }
}

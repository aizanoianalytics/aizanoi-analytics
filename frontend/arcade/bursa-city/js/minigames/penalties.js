/**
 * Five-a-side at night on the caged artificial pitch behind the park.
 *
 * Two modes, picked by `opts.mode`:
 *   'penalties' — best of five, then sudden death: you shoot, then you save.
 *   'match'     — a three-minute five-a-side match on a 2.5D canvas pitch.
 *
 * There are no top-level imports, so the pure simulation in the first half of
 * this file can be imported and tested straight from Node. The shared context
 * `../core/g.js` is pulled in lazily when `play()` starts.
 */

export const PITCH = {
  halfW: 10,
  halfL: 18,
  cageX: 11.3,
  cageZ: 21.5,
  cageH: 4.0,
  goalHalfW: 1.5,
  goalH: 2.0,
  goalDepth: 1.5,
  postR: 0.055,
  ballR: 0.11,
  gravity: 9.81,
  spotZ: -9,
};

export const MATCH_SECONDS = 180;

/** Side spin, in rad/s, that a full bend on the curve meter applies. */
export const FULL_CURVE = 150;

const KM = 0.0032;
const KD = 0.0042;
const TWO_PI = Math.PI * 2;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => {
  a = (a + Math.PI) % TWO_PI;
  return (a < 0 ? a + TWO_PI : a) - Math.PI;
};
const dampAngle = (a, b, rate, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));

/** Small seeded generator (mulberry32): the same match every time for a given seed. */
function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bounded standard normal (Box–Muller) from a uniform generator. */
function gauss(rng) {
  const u = Math.max(1e-6, rng());
  const v = rng();
  return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(TWO_PI * v), -2.6, 2.6);
}

/* ------------------------------------------------------------------ */
/* Ball physics                                                        */
/* ------------------------------------------------------------------ */

export function makeBall(x = 0, y = PITCH.ballR, z = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, inNet: 0, owner: null };
}

function cloneBall(b) {
  return { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, wx: b.wx, wy: b.wy, wz: b.wz, inNet: b.inNet, owner: null };
}

function scoreGoal(ball, side, ev) {
  ball.inNet = side;
  ev.goal = side;
  ev.net = true;
  ball.vx *= 0.35;
  ball.vz *= 0.35;
  if (ball.vy > 1.5) ball.vy = 1.5;
  ball.wx *= 0.3;
  ball.wy *= 0.3;
  ball.wz *= 0.3;
  ball.owner = null;
}

function stepInNet(ball, h, cfg, ev) {
  const r = cfg.ballR;
  const s = ball.inNet;
  const gz = s * cfg.halfL;
  ball.vy -= cfg.gravity * h;
  const k = Math.exp(-7 * h);
  ball.vx *= k;
  ball.vy *= Math.exp(-1.5 * h);
  ball.vz *= k;
  ball.wx *= k;
  ball.wy *= k;
  ball.wz *= k;
  ball.x += ball.vx * h;
  ball.y += ball.vy * h;
  ball.z += ball.vz * h;
  if (ball.y < r) {
    ball.y = r;
    const impact = -ball.vy;
    ball.vy = impact > 1.4 ? impact * 0.22 : 0;
    ball.vx *= 0.6;
    ball.vz *= 0.6;
  }
  const back = gz + s * (cfg.goalDepth - r);
  if (s < 0) {
    if (ball.z < back) {
      ball.z = back;
      if (ball.vz < 0) ball.vz = -ball.vz * 0.15;
      ev.net = true;
    }
    if (ball.z > gz) ball.z = gz;
  } else {
    if (ball.z > back) {
      ball.z = back;
      if (ball.vz > 0) ball.vz = -ball.vz * 0.15;
      ev.net = true;
    }
    if (ball.z < gz) ball.z = gz;
  }
  const xl = cfg.goalHalfW - r * 0.6;
  if (ball.x > xl) {
    ball.x = xl;
    if (ball.vx > 0) ball.vx = -ball.vx * 0.15;
  } else if (ball.x < -xl) {
    ball.x = -xl;
    if (ball.vx < 0) ball.vx = -ball.vx * 0.15;
  }
  const top = cfg.goalH - r * 0.4;
  if (ball.y > top) {
    ball.y = top;
    if (ball.vy > 0) ball.vy = -ball.vy * 0.15;
  }
}

/**
 * Advance the ball by `dt` seconds: gravity, drag, Magnus curve from spin, turf
 * bounces with spin kick, rolling friction, cage walls, posts and crossbars,
 * goal line and net. Returns `{ goal, post, bar, wall, bounce, net }` for the
 * step; `goal` is -1 for the far goal (z = -halfL) and +1 for the near one.
 */
export function stepBall(ball, dt, cfg = PITCH) {
  const r = cfg.ballR;
  const halfL = cfg.halfL;
  const halfW = cfg.goalHalfW;
  const goalH = cfg.goalH;
  const ev = { goal: 0, post: false, bar: false, wall: false, bounce: false, net: false };
  if (!(dt > 0)) return ev;
  const n = Math.min(16, Math.max(1, Math.ceil(dt * 240)));
  const h = dt / n;
  const rr = r + cfg.postR;
  for (let i = 0; i < n; i++) {
    if (ball.inNet) {
      stepInNet(ball, h, cfg, ev);
      continue;
    }
    const pz = ball.z;
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    const k = Math.max(0, 1 - KD * speed * h);
    ball.vx *= k;
    ball.vy *= k;
    ball.vz *= k;
    // Magnus: side spin (wy) bends around y, wx makes the ball dip or float.
    ball.vx += KM * (ball.wy * ball.vz - ball.wz * ball.vy) * h;
    ball.vy += KM * (ball.wz * ball.vx - ball.wx * ball.vz) * h;
    ball.vz += KM * (ball.wx * ball.vy - ball.wy * ball.vx) * h;
    ball.vy -= cfg.gravity * h;
    const sd = Math.exp(-0.42 * h);
    ball.wx *= sd;
    ball.wy *= sd;
    ball.wz *= sd;
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;

    // Turf bounce, with a kick from the spin.
    if (ball.y < r) {
      ball.y = r;
      if (ball.vy < -0.4) {
        const impact = -ball.vy;
        ball.vy = impact > 1.1 ? impact * 0.6 : 0;
        ball.vx = ball.vx * 0.86 - ball.wy * r * 0.04;
        ball.vz = ball.vz * 0.86 + ball.wx * r * 0.04;
        ball.wx *= 0.55;
        ball.wy *= 0.72;
        ball.wz *= 0.55;
        ev.bounce = true;
      } else {
        ball.vy = 0;
      }
    }
    if (ball.y <= r + 1e-4 && Math.abs(ball.vy) < 0.05) {
      ball.y = r;
      ball.vy = 0;
      const sp = Math.hypot(ball.vx, ball.vz);
      if (sp > 0) {
        const ns = Math.max(0, sp - (0.85 + sp * 0.22) * h);
        const f = ns / sp;
        ball.vx *= f;
        ball.vz *= f;
      }
      const gd = Math.exp(-2.6 * h);
      ball.wx *= gd;
      ball.wy *= gd;
      ball.wz *= gd;
    }

    // Cage boards.
    const wr = 0.68;
    if (ball.x > cfg.cageX - r) {
      ball.x = cfg.cageX - r;
      if (ball.vx > 0) {
        ball.vx = -ball.vx * wr;
        ball.wy *= -0.5;
        ev.wall = true;
      }
    } else if (ball.x < -cfg.cageX + r) {
      ball.x = -cfg.cageX + r;
      if (ball.vx < 0) {
        ball.vx = -ball.vx * wr;
        ball.wy *= -0.5;
        ev.wall = true;
      }
    }
    if (ball.z > cfg.cageZ - r) {
      ball.z = cfg.cageZ - r;
      if (ball.vz > 0) {
        ball.vz = -ball.vz * wr;
        ball.wx *= -0.5;
        ev.wall = true;
      }
    } else if (ball.z < -cfg.cageZ + r) {
      ball.z = -cfg.cageZ + r;
      if (ball.vz < 0) {
        ball.vz = -ball.vz * wr;
        ball.wx *= -0.5;
        ev.wall = true;
      }
    }

    // Goals: posts, crossbar, goal line.
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? -1 : 1;
      const gz = s * halfL;
      if (Math.abs(ball.z - gz) < 0.75 && ball.y < goalH + 0.7) {
        for (let pi = 0; pi < 2; pi++) {
          const px = (pi === 0 ? -1 : 1) * halfW;
          const cy = clamp(ball.y, 0, goalH);
          const dx = ball.x - px;
          const dy = ball.y - cy;
          const dz = ball.z - gz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < rr * rr && d2 > 1e-10) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const nz = dz / d;
            ball.x = px + nx * rr;
            ball.y = cy + ny * rr;
            ball.z = gz + nz * rr;
            const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
            if (vn < 0) {
              ball.vx -= 1.66 * vn * nx;
              ball.vy -= 1.66 * vn * ny;
              ball.vz -= 1.66 * vn * nz;
            }
            ev.post = true;
          }
        }
        const cx = clamp(ball.x, -halfW, halfW);
        const dx = ball.x - cx;
        const dy = ball.y - goalH;
        const dz = ball.z - gz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < rr * rr && d2 > 1e-10) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          ball.x = cx + nx * rr;
          ball.y = goalH + ny * rr;
          ball.z = gz + nz * rr;
          const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
          if (vn < 0) {
            ball.vx -= 1.66 * vn * nx;
            ball.vy -= 1.66 * vn * ny;
            ball.vz -= 1.66 * vn * nz;
          }
          ev.bar = true;
        }
      }
      if (s < 0) {
        if (pz >= gz && ball.z < gz && ball.vz < 0 && Math.abs(ball.x) < halfW && ball.y < goalH && ball.y > -r) {
          scoreGoal(ball, -1, ev);
        }
      } else if (pz <= gz && ball.z > gz && ball.vz > 0 && Math.abs(ball.x) < halfW && ball.y < goalH && ball.y > -r) {
        scoreGoal(ball, 1, ev);
      }
    }
  }
  return ev;
}

/**
 * Free-flight forecast: where (if ever) the ball crosses the plane `goalZ`
 * within `maxT` seconds. Uses the real stepper, so post deflections count.
 * Returns `{ x, y, t, onTarget }` or null.
 */
export function predictGoal(ball, goalZ = -PITCH.halfL, maxT = 1.5, cfg = PITCH) {
  const b = cloneBall(ball);
  const dir = goalZ < 0 ? -1 : 1;
  if ((goalZ - b.z) * dir <= 0) return null;
  if (b.vz * dir <= 0.5) return null;
  const h = 1 / 120;
  const steps = Math.min(260, Math.ceil(maxT / h));
  for (let i = 0; i < steps; i++) {
    const pz = b.z;
    const px = b.x;
    const py = b.y;
    const ev = stepBall(b, h, cfg);
    if (ev.goal !== 0) {
      const f = Math.abs(b.z - pz) > 1e-6 ? clamp((goalZ - pz) / (b.z - pz), 0, 1) : 1;
      return { x: lerp(px, b.x, f), y: lerp(py, b.y, f), t: (i + 1) * h, onTarget: true };
    }
    if ((b.z - goalZ) * dir >= 0) {
      const f = Math.abs(b.z - pz) > 1e-6 ? clamp((goalZ - pz) / (b.z - pz), 0, 1) : 1;
      const x = lerp(px, b.x, f);
      const y = lerp(py, b.y, f);
      return { x, y, t: (i + 1) * h, onTarget: Math.abs(x) <= cfg.goalHalfW && y <= cfg.goalH && y >= 0 };
    }
  }
  return null;
}

/**
 * Velocity needed to arrive at (tx, ty) on the plane z = goalZ with horizontal
 * speed `speed` and side spin `wy` (rad/s; positive bends toward -x). Refined
 * against the real stepper, so the aim reticle tells the truth.
 */
export function shotVelocity(x0, y0, z0, goalZ, tx, ty, speed, wy = 0, cfg = PITCH) {
  const dz = goalZ - z0;
  const dx = tx - x0;
  const dist = Math.max(0.5, Math.hypot(dx, dz));
  const t = Math.max(0.08, dist / speed);
  const vz = dz / t;
  const disp = 0.5 * KM * wy * vz * t * t;
  let vx = (dx - disp) / t;
  let vy = (ty - y0 + 0.5 * cfg.gravity * t * t) / t;
  const probe = makeBall(x0, Math.max(y0, cfg.ballR), z0);
  for (let i = 0; i < 2; i++) {
    probe.x = x0;
    probe.y = Math.max(y0, cfg.ballR);
    probe.z = z0;
    probe.vx = vx;
    probe.vy = vy;
    probe.vz = vz;
    probe.wx = 0;
    probe.wy = wy;
    probe.wz = 0;
    probe.inNet = 0;
    const p = predictGoal(probe, goalZ, t * 1.25 + 0.15, cfg);
    if (!p) break;
    const ex = tx - p.x;
    const ey = ty - p.y;
    if (Math.abs(ex) < 0.004 && Math.abs(ey) < 0.004) break;
    const tt = Math.max(p.t, 0.08);
    vx += ex / tt;
    vy += ey / tt;
  }
  return { vx, vy, vz, wy };
}

/* ------------------------------------------------------------------ */
/* Keepers                                                             */
/* ------------------------------------------------------------------ */

/**
 * What the keeper believes about a shot, from the ball's current state.
 * It reads the flight when it can and guesses a side when it has to commit
 * early. Returns the dive it will attempt: side (-1, 0, +1), high, reach,
 * delay before moving and how long the dive takes.
 */
export function keeperDecision(ball, { goalZ = -PITCH.halfL, difficulty = 1, rng = Math.random, keeperX = 0, guess = 0.15, cfg = PITCH } = {}) {
  const lvl = clamp(difficulty, 0.5, 1.6);
  const p = predictGoal(ball, goalZ, 1.8, cfg);
  const halfW = cfg.goalHalfW;
  const H = cfg.goalH;
  if (!p || !p.onTarget) {
    const px = p ? clamp(p.x, -halfW - 0.6, halfW + 0.6) : keeperX;
    const side = Math.abs(px - keeperX) > 0.7 ? Math.sign(px - keeperX) : 0;
    return {
      side, high: false, readX: px, readY: p ? clamp(p.y, 0.1, H + 0.3) : 0.7,
      time: p ? p.t : 0, delay: 0.14, reach: 0.55, diveDur: 0.3,
      guessed: false, onTarget: false, trueX: px, trueY: p ? p.y : 0.7,
    };
  }
  const tx = clamp(p.x, -halfW - 0.25, halfW + 0.25);
  const ty = clamp(p.y, 0.08, H + 0.2);
  const skill = clamp((lvl - 0.35) / 0.85, 0, 1);
  const sigma = lerp(0.9, 0.22, skill);
  const willGuess = rng() < clamp(guess * lerp(1.4, 0.78, skill), 0, 0.92);
  let bx;
  let by;
  let guessed = false;
  if (willGuess) {
    guessed = true;
    bx = (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 0.85);
    by = rng() < 0.38 ? 1.2 + rng() * 0.6 : 0.15 + rng() * 0.6;
  } else {
    bx = tx + gauss(rng) * sigma;
    by = Math.max(0.05, ty + gauss(rng) * sigma * 0.38);
    if (rng() < 0.16 * (1.5 - lvl)) by = rng() < 0.5 ? 0.2 : 1.3;
  }
  const off = bx - keeperX;
  const side = Math.abs(off) < 0.3 ? 0 : Math.sign(off);
  const high = by > 0.92;
  const reach = lerp(1.88, 2.2, clamp((lvl - 0.4) / 0.8, 0, 1)) * (high ? 0.95 : 1);
  const delay = lerp(0.085, 0.02, skill) + rng() * 0.03 + (guessed ? 0 : 0.01);
  const diveDur = high ? 0.3 : 0.26;
  return {
    side, high, readX: clamp(bx, -halfW - 0.45, halfW + 0.45), readY: clamp(by, 0.05, H + 0.2),
    time: p.t, delay, reach, diveDur, guessed, onTarget: true, trueX: tx, trueY: ty,
  };
}

/**
 * Start a dive: the hands travel from the ready pose toward `aimX` (default: the post on
 * that side), never further than `reach` from where the keeper stands. High or low by `high`.
 */
export function keeperDive(k, side, high, reach, dur, aimX) {
  k.state = 'dive';
  k.t = 0;
  k.dur = Math.max(0.14, dur || (high ? 0.3 : 0.26));
  k.sx = k.x;
  k.sy = 0.92;
  k.side = side || 0;
  k.high = !!high;
  if (side === 0) {
    k.tx = k.x;
    k.ty = high ? 1.52 : 0.46;
    k.dur *= 0.72;
  } else {
    const want = aimX == null ? side * (PITCH.goalHalfW - 0.05) : aimX;
    const off = want - k.x;
    k.tx = clamp(Math.abs(off) <= reach ? want : k.x + side * reach, -PITCH.goalHalfW - 0.45, PITCH.goalHalfW + 0.45);
    k.ty = high ? 1.52 : 0.36;
  }
}

/** Advance dive, down and recovery timers. */
export function stepKeeper(k, dt) {
  if (k.state === 'dive') {
    k.t += dt;
    if (k.t >= k.dur) {
      k.state = 'down';
      k.t = 0;
      k.dur = 0.55;
    }
  } else if (k.state === 'down') {
    k.t += dt;
    if (k.t >= k.dur) {
      k.state = 'recover';
      k.t = 0;
      k.dur = 0.32;
    }
  } else if (k.state === 'recover') {
    k.t += dt;
    if (k.t >= k.dur) {
      k.state = 'ready';
      k.t = 0;
      k.dur = 0;
      k.side = 0;
    }
  }
}

/** The ellipse the keeper's hands cover right now, in metres at the goal plane. */
export function keeperHand(k) {
  if (k.state === 'dive') {
    const u = k.dur > 0 ? clamp(k.t / k.dur, 0, 1) : 1;
    const e = 1 - (1 - u) * (1 - u);
    return { x: lerp(k.sx, k.tx, e), y: lerp(k.sy, k.ty, e), rx: 0.55, ry: 0.58 };
  }
  if (k.state === 'down' || k.state === 'recover') {
    return { x: k.tx, y: Math.max(0.34, k.ty * 0.96), rx: 0.5, ry: 0.5 };
  }
  return { x: k.x, y: 0.82, rx: 0.4, ry: 0.78 };
}

/** Does the keeper get a hand to the ball right now? */
export function keeperCovers(ball, k, cfg = PITCH) {
  if (k.cd > 0) return false;
  if (Math.abs(ball.z - k.z) > 0.55) return false;
  if (ball.y > 2.6) return false;
  const h = keeperHand(k);
  const rr = cfg.ballR * 0.6;
  const dx = (ball.x - h.x) / (h.rx + rr);
  const dy = (ball.y - h.y) / (h.ry + rr);
  return dx * dx + dy * dy <= 1;
}

/** Parry: push the ball back into the field with a little chaos. */
export function keeperDeflect(ball, k, rng = Math.random) {
  const h = keeperHand(k);
  const outward = k.z < 0 ? 1 : -1;
  const sp = Math.hypot(ball.vx, ball.vz);
  ball.vz = outward * Math.max(3.5, sp * (0.2 + rng() * 0.22));
  ball.vx = (ball.x - h.x) * 9 + k.vx * 0.5 + (rng() - 0.5) * 5;
  ball.vy = clamp(Math.abs(ball.vy) * 0.4 + 1.0 + rng() * 1.2, 1.2, 3.8);
  ball.wx = 0;
  ball.wy = 0;
  ball.wz = 0;
  ball.inNet = 0;
  ball.owner = null;
  k.cd = 0.35;
}

/* ------------------------------------------------------------------ */
/* Five-a-side match engine (pure)                                     */
/* Team 0 (home, oranges) attacks the far goal at z = -halfL.           */
/* Team 1 (away, blues) attacks the near goal at z = +halfL.            */
/* ------------------------------------------------------------------ */

const FORMATION = [
  [{ x: -4.4, z: 6.8, role: 'df' }, { x: 4.4, z: 6.8, role: 'df' }, { x: 0, z: 1.8, role: 'mf' }, { x: 0.8, z: -6.4, role: 'fw' }],
  [{ x: 4.4, z: -6.8, role: 'df' }, { x: -4.4, z: -6.8, role: 'df' }, { x: 0, z: -1.8, role: 'mf' }, { x: -0.8, z: 6.4, role: 'fw' }],
];
const SHIRTS = [[4, 5, 8, 9], [3, 6, 7, 11]];

function makePlayers(rng) {
  const players = [[], []];
  for (let t = 0; t < 2; t++) {
    for (let i = 0; i < 4; i++) {
      const f = FORMATION[t][i];
      players[t].push({
        team: t, idx: i, id: t * 10 + i, num: SHIRTS[t][i], role: f.role, homeX: f.x, homeZ: f.z,
        x: f.x, z: f.z, vx: 0, vz: 0, heading: t === 0 ? Math.PI : 0, anim: rng() * TWO_PI,
        speed: 0, sprinting: false, stamina: 1, kickCd: 0, tackleCd: 0, hasBall: false,
        decideT: rng() * 0.6, look: (i + t * 2) % 6,
      });
    }
  }
  return players;
}

function makeKeeper(team) {
  const goalZ = team === 0 ? PITCH.halfL : -PITCH.halfL;
  const dir = team === 0 ? -1 : 1;
  return {
    gk: true, team, x: 0, z: goalZ + dir * 0.38, vx: 0, state: 'ready', t: 0, dur: 0,
    side: 0, high: false, sx: 0, sy: 0.92, tx: 0, ty: 0.92, cd: 0, hold: 0,
    pending: null, lastShot: -1, anim: 0, kickCd: 0, hasBall: false, num: 1, idx: 0, id: team * 10 + 9,
  };
}

/** Create a fresh, fully deterministic match state. */
export function createMatch(opts = {}) {
  const difficulty = clamp(opts.difficulty ?? 1, 0.5, 1.8);
  const seconds = Math.max(10, opts.seconds ?? MATCH_SECONDS);
  const seed = (opts.seed ?? 1) >>> 0;
  const rng = makeRng(seed || 1);
  const m = {
    rng, difficulty, seed, seconds, clock: seconds,
    score: [0, 0],
    stats: { shots: [0, 0], saves: [0, 0], passes: [0, 0], tackles: [0, 0], posts: 0 },
    state: 'play', stateT: 0, kickoffTeam: 0, lastGoalTeam: 0,
    human: !!opts.human, active: 2, switchT: 0, switchLock: 0,
    players: makePlayers(rng),
    gk: [makeKeeper(0), makeKeeper(1)],
    ball: makeBall(0, PITCH.ballR, 0),
    events: [], goalLog: [], shotSeq: 0, lastKickTeam: 0, lastTouch: null,
    passTo: null, chaser: [null, null], cover: [null, null], stepCount: 0,
  };
  setupKickoff(m, 0);
  return m;
}

function resetKeeper(gk) {
  const goalZ = gk.team === 0 ? PITCH.halfL : -PITCH.halfL;
  const dir = gk.team === 0 ? -1 : 1;
  gk.x = 0;
  gk.z = goalZ + dir * 0.38;
  gk.vx = 0;
  gk.state = 'ready';
  gk.t = 0;
  gk.dur = 0;
  gk.side = 0;
  gk.high = false;
  gk.sx = 0;
  gk.sy = 0.92;
  gk.tx = 0;
  gk.ty = 0.92;
  gk.cd = 0;
  gk.hold = 0;
  gk.pending = null;
  gk.lastShot = -1;
  gk.hasBall = false;
}

function setupKickoff(m, team) {
  for (let t = 0; t < 2; t++) {
    for (let i = 0; i < 4; i++) {
      const p = m.players[t][i];
      const f = FORMATION[t][i];
      p.x = f.x;
      p.z = f.z;
      p.vx = 0;
      p.vz = 0;
      p.hasBall = false;
      p.kickCd = 0;
      p.tackleCd = 0;
      p.decideT = 0.35 + m.rng() * 0.5;
      p.sprinting = false;
      p.speed = 0;
      p.heading = t === 0 ? Math.PI : 0;
    }
  }
  resetKeeper(m.gk[0]);
  resetKeeper(m.gk[1]);
  const b = m.ball;
  b.x = 0;
  b.y = PITCH.ballR;
  b.z = 0;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.wx = 0;
  b.wy = 0;
  b.wz = 0;
  b.inNet = 0;
  m.passTo = null;
  m.switchT = 0;
  m.switchLock = 0;
  m.kickoffTeam = team;
  m.state = 'play';
  const mf = m.players[team][2];
  mf.x = 0;
  mf.z = team === 0 ? 0.4 : -0.4;
  mf.heading = team === 0 ? Math.PI : 0;
  b.owner = mf;
  mf.hasBall = true;
  m.active = 2;
  m.lastKickTeam = team;
  m.lastTouch = mf;
  m.shotSeq++;
}

/** Check whether the active home player should change (loose ball, pass in flight, etc.). */
function updateActive(m, dt) {
  const b = m.ball;
  const owner = b.owner;
  if (owner && owner.team === 0 && !owner.gk) {
    m.active = owner.idx;
    m.switchT = 0;
    return;
  }
  if (m.passTo && m.passTo.team === 0) {
    m.active = m.passTo.idx;
    return;
  }
  if (m.switchLock > 0) return;
  let best = m.active;
  let bd = 1e9;
  for (const p of m.players[0]) {
    const d = Math.hypot(p.x - b.x, p.z - b.z) - (p.idx === m.active ? 0.9 : 0);
    if (d < bd) {
      bd = d;
      best = p.idx;
    }
  }
  if (best !== m.active) {
    m.switchT += dt;
    if (m.switchT > 0.3) {
      m.active = best;
      m.switchT = 0;
    }
  } else {
    m.switchT = 0;
  }
}

/** Decide which AI player chases the ball and who covers, with a little hysteresis. */
function assignRoles(m) {
  const b = m.ball;
  for (let t = 0; t < 2; t++) {
    const arr = m.players[t].filter((p) => !(m.human && t === 0 && p.idx === m.active));
    arr.sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z));
    const prev = m.chaser[t];
    if (prev && arr.includes(prev) && arr.length > 1) {
      const dPrev = Math.hypot(prev.x - b.x, prev.z - b.z);
      const dNew = Math.hypot(arr[0].x - b.x, arr[0].z - b.z);
      if (dPrev < dNew + 1.1) {
        arr.splice(arr.indexOf(prev), 1);
        arr.unshift(prev);
      }
    }
    m.chaser[t] = arr[0] || null;
    m.cover[t] = arr[1] || null;
  }
}

function steerTo(p, dvx, dvz, sprint, dt, cap) {
  const ax = dvx - p.vx;
  const az = dvz - p.vz;
  const a = Math.hypot(ax, az);
  const accel = sprint ? 23 : 19;
  if (a > 1e-6) {
    const step = Math.min(a, accel * dt);
    p.vx += (ax / a) * step;
    p.vz += (az / a) * step;
  }
  const sp0 = Math.hypot(p.vx, p.vz);
  if (sp0 > cap) {
    p.vx *= cap / sp0;
    p.vz *= cap / sp0;
  }
  p.x = clamp(p.x + p.vx * dt, -PITCH.cageX + 0.5, PITCH.cageX - 0.5);
  p.z = clamp(p.z + p.vz * dt, -PITCH.cageZ + 0.5, PITCH.cageZ - 0.5);
  const sp = Math.min(sp0, cap);
  if (sp > 0.25) p.heading = dampAngle(p.heading, Math.atan2(p.vx, p.vz), 14, dt);
  p.sprinting = !!sprint && sp > 3.2;
  p.anim += dt * (2.2 + sp * 1.55);
  p.speed = sp;
  if (p.sprinting) p.stamina = Math.max(0, p.stamina - 0.13 * dt);
  else p.stamina = Math.min(1, p.stamina + (sp < 1 ? 0.085 : 0.06) * dt);
}

function releaseBall(m, p) {
  if (m.ball.owner === p) m.ball.owner = null;
  p.hasBall = false;
}

function shootAt(m, p, tx, ty, speed, wy = 0, meta = {}) {
  const b = m.ball;
  const goalZ = p.team === 0 ? -PITCH.halfL : PITCH.halfL;
  const v = shotVelocity(b.x, Math.max(b.y, PITCH.ballR), b.z, goalZ, tx, ty, speed, wy);
  releaseBall(m, p);
  b.inNet = 0;
  b.y = Math.max(b.y, PITCH.ballR);
  b.vx = v.vx;
  b.vy = v.vy;
  b.vz = v.vz;
  b.wx = 0;
  b.wy = wy;
  b.wz = 0;
  p.kickCd = 0.45;
  m.lastKickTeam = p.team;
  m.lastTouch = p;
  m.shotSeq++;
  m.stats.shots[p.team]++;
  m.events.push({ type: 'shot', team: p.team, power: speed, human: !!meta.human });
}

function passTo(m, p, q) {
  const b = m.ball;
  const lead = 0.32;
  const tx = clamp(q.x + q.vx * lead, -PITCH.cageX + 0.8, PITCH.cageX - 0.8);
  const tz = clamp(q.z + q.vz * lead, -PITCH.cageZ + 0.8, PITCH.cageZ - 0.8);
  const dx = tx - b.x;
  const dz = tz - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const speed = clamp(9 + d * 0.62, 10.5, 18.5);
  releaseBall(m, p);
  b.x = clamp(b.x, -PITCH.cageX + 0.4, PITCH.cageX - 0.4);
  b.z = clamp(b.z, -PITCH.cageZ + 0.4, PITCH.cageZ - 0.4);
  b.y = PITCH.ballR;
  b.vx = (dx / d) * speed;
  b.vz = (dz / d) * speed;
  b.vy = 0.12;
  b.wx = 0;
  b.wy = 0;
  b.wz = 0;
  b.inNet = 0;
  p.kickCd = 0.3;
  m.lastKickTeam = p.team;
  m.lastTouch = p;
  m.shotSeq++;
  m.stats.passes[p.team]++;
  m.passTo = { team: p.team, idx: q.idx, t: 0.75 };
  m.events.push({ type: 'pass', team: p.team });
  if (p.team === 0) {
    m.active = q.idx;
    m.switchLock = 0.55;
  }
}

function pickPassTarget(m, p, ax, az) {
  let best = null;
  let bestScore = -1e9;
  const al = Math.hypot(ax, az);
  const ux = al > 0.05 ? ax / al : 0;
  const uz = al > 0.05 ? az / al : -1;
  for (const q of m.players[p.team]) {
    if (q === p) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.2) continue;
    const dot = (dx * ux + dz * uz) / d;
    let score = dot * 2.2 - d * 0.06;
    if (q.team === 0) score += -dz * 0.05;
    for (const o of m.players[1 - p.team]) {
      const tp = (dx * (o.x - p.x) + dz * (o.z - p.z)) / (d * d);
      if (tp > 0.05 && tp < 1) {
        const lx = p.x + dx * tp - o.x;
        const lz = p.z + dz * tp - o.z;
        const ld = Math.hypot(lx, lz);
        if (ld < 1.1) score -= (1.2 - ld) * 1.8;
      }
      if (Math.hypot(o.x - q.x, o.z - q.z) < 1.8) score -= 0.6;
    }
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  return best;
}

/** Off-the-ball and on-the-ball AI for one outfield player. */
function aiOutfield(m, p, dt) {
  const b = m.ball;
  const team = p.team;
  const attackDir = team === 0 ? -1 : 1;
  const goalZ = team === 0 ? -PITCH.halfL : PITCH.halfL;
  const ownGoalZ = -goalZ;
  const level = team === 1 ? clamp(0.9 + 0.12 * m.difficulty, 0.78, 1.12) : 1;
  const owner = b.owner;
  const mates = m.players[team];
  const opps = m.players[1 - team];
  let oppD = 1e9;
  let nearOpp = null;
  for (const o of opps) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < oppD) {
      oppD = d;
      nearOpp = o;
    }
  }

  if (owner === p) {
    p.decideT -= dt;
    const direct = Math.abs(goalZ - p.z);
    const dGoal = Math.hypot(p.x, goalZ - p.z);
    const cornered = Math.abs(p.x) > 7.6 || (direct < 2.5 && Math.abs(p.x) > 4);
    // Shoot when in range; a player stuck wide is even keener.
    if (p.decideT <= 0 && dGoal < 13) {
      const chance = (dGoal < 8.5 ? 1.25 : 0.65) * (0.55 + 0.45 * (team === 1 ? m.difficulty : 1)) * (cornered ? 2.4 : 1);
      if (m.rng() < dt * chance) {
        const side = m.rng() < 0.5 ? -1 : 1;
        let tx = side * (0.45 + m.rng() * 0.55);
        tx += (m.rng() - 0.5) * 0.42 * clamp(1.25 - m.difficulty * 0.4, 0.3, 1);
        if (m.rng() < 0.09) tx += (m.rng() < 0.5 ? -1 : 1) * (0.4 + m.rng() * 0.5);
        const high = m.rng() < 0.3;
        const ty = high ? 1.05 + m.rng() * 0.55 : 0.16 + m.rng() * 0.42;
        const speed = 19 + m.rng() * 5 + (team === 1 ? (m.difficulty - 1) * 3 : 0);
        const curve = (m.rng() - 0.5) * 55;
        shootAt(m, p, tx, ty, speed, curve);
        p.decideT = 1.3 + m.rng() * 0.7;
        return;
      }
    }
    // Pass when pressed, cornered, or just occasionally to move the defence.
    if (p.decideT <= 0 && (oppD < 2.2 || cornered || m.rng() < dt * 0.22)) {
      let best = null;
      let bestScore = -1e9;
      const maxPass = cornered ? 24 : 16;
      for (const q of mates) {
        if (q === p) continue;
        const dx = q.x - p.x;
        const dz = q.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.2 || d > maxPass) continue;
        let qd = 6;
        for (const o of opps) qd = Math.min(qd, Math.hypot(o.x - q.x, o.z - q.z));
        let lane = 0;
        for (const o of opps) {
          const tp = (dx * (o.x - p.x) + dz * (o.z - p.z)) / (d * d);
          if (tp > 0.1 && tp < 0.95) {
            const lx = p.x + dx * tp - o.x;
            const lz = p.z + dz * tp - o.z;
            lane += Math.max(0, 1.2 - Math.hypot(lx, lz));
          }
        }
        const progress = (q.z - p.z) * attackDir;
        const score = progress * 0.35 + qd * 0.4 - lane * 1.4 - d * 0.08 + (q.role === 'fw' ? 0.8 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = q;
        }
      }
      if (best && bestScore > (oppD < 1.5 || cornered ? 0.4 : 2.4)) {
        passTo(m, p, best);
        p.decideT = 1.1 + m.rng() * 0.6;
        return;
      }
    }
    // Dribble at goal, steering round the nearest opponent.
    let tx = clamp(p.x * 0.72 + Math.sin((p.idx + team) * 7.3) * 1.2, -7.2, 7.2);
    let tz = p.z + attackDir * 5;
    if (nearOpp && oppD < 3) {
      const ox = nearOpp.x - p.x;
      const oz = nearOpp.z - p.z;
      const ahead = ox * Math.sin(p.heading) + oz * Math.cos(p.heading);
      if (ahead > -0.5) {
        const px = -oz;
        const pz = ox;
        const sgn = px * Math.sin(p.heading) > 0 ? -1 : 1;
        tx = clamp(p.x + sgn * px * 1.3, -8.2, 8.2);
        tz = p.z + attackDir * 3.5 + sgn * pz * 0.5;
      }
    }
    if (Math.abs(p.x) > 7.4) {
      // Wide or behind: work back toward the middle rather than hugging the boards.
      tx = p.x * 0.5;
      tz = p.z + attackDir * 4.2;
    }
    tz = clamp(tz, -16.5, 16.5);
    const sprint = p.stamina > 0.22 && oppD > 2.2;
    const dx = tx - p.x;
    const dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    const want = d > 0.08 ? Math.min(1, d / 0.6) : 0;
    steerTo(p, (dx / (d || 1)) * want * 5.0 * level, (dz / (d || 1)) * want * 5.0 * level, sprint, dt, (sprint ? 7 : 5.1) * level * 0.97);
    return;
  }

  const ownTeamHas = owner && owner.team === team;
  const oppHas = owner && owner.team !== team;
  const base = FORMATION[team][p.idx];

  // A pass is on its way to this player: go and meet it.
  const pass = m.passTo;
  if (pass && pass.team === team && !owner) {
    if (pass.idx === p.idx) {
      const lead = clamp(Math.hypot(p.x - b.x, p.z - b.z) / 16, 0.05, 0.4);
      const tx = clamp(b.x + b.vx * lead, -10.6, 10.6);
      const tz = clamp(b.z + b.vz * lead, -20.4, 20.4);
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz);
      const want = Math.min((p.stamina > 0.2 ? 7.0 : 5.2) * level, d * 5);
      steerTo(p, (dx / (d || 1)) * want, (dz / (d || 1)) * want, p.stamina > 0.2, dt, 7.1 * level);
      return;
    }
  }

  let tx;
  let tz;
  let sprint = false;

  if (ownTeamHas) {
    // Attacking shape: push up, spread, make a run.
    tx = base.x * 1.12 + b.x * 0.18;
    tz = base.z + attackDir * 3.6 + b.z * 0.22;
    if (p.role === 'fw') {
      tz = clamp(b.z + attackDir * 5.5, -15.5, 15.5);
      tx = clamp(base.x * 1.2 + Math.sin(m.stepCount * 0.02 + p.idx * 2) * 1.6, -7, 7);
    } else if (p.role === 'mf') {
      tz = clamp(b.z - attackDir * 1.5, -12, 12);
    }
    sprint = p.stamina > 0.35 && Math.hypot(tx - p.x, tz - p.z) > 6;
  } else if (oppHas) {
    if (m.chaser[team] === p) {
      tx = b.x + b.vx * 0.16;
      tz = b.z + b.vz * 0.16;
      sprint = p.stamina > 0.2;
      const dd = Math.hypot(p.x - b.x, p.z - b.z);
      if (owner && !owner.gk && dd < 1.3 && p.tackleCd <= 0 && p.kickCd <= 0) {
        p.tackleCd = 1.0 + m.rng() * 0.45;
        const rate = team === 1 ? 0.28 + 0.07 * m.difficulty : 0.26;
        if (m.rng() < rate) {
          owner.hasBall = false;
          b.owner = null;
          b.vx = attackDir * 4.5 + (m.rng() - 0.5) * 3 + p.vx * 0.4;
          b.vz = (m.rng() - 0.5) * 3 + attackDir * 2 + p.vz * 0.4;
          b.vy = 0.4;
          m.stats.tackles[team]++;
          m.lastKickTeam = team;
          m.shotSeq++;
          m.events.push({ type: 'tackle', team });
          p.kickCd = 0.24;
        } else {
          p.vx *= 0.4;
          p.vz *= 0.4;
        }
      }
    } else if (m.cover[team] === p) {
      tx = clamp(b.x * 0.65, -6, 6);
      tz = clamp(b.z - attackDir * 2.4, -15.5, 15.5);
      sprint = p.stamina > 0.3 && Math.hypot(tx - p.x, tz - p.z) > 4;
    } else {
      tx = base.x * 0.9 + b.x * 0.3;
      tz = clamp(base.z * 0.75 + ownGoalZ * 0.25 + b.z * 0.12, -15.5, 15.5);
    }
  } else if (m.chaser[team] === p) {
    const lead = clamp(Math.hypot(p.x - b.x, p.z - b.z) / 22, 0.08, 0.35);
    tx = b.x + b.vx * lead;
    tz = b.z + b.vz * lead;
    sprint = p.stamina > 0.12;
  } else if (m.cover[team] === p) {
    tx = clamp(b.x * 0.6 + base.x * 0.4, -8, 8);
    tz = clamp(b.z - attackDir * 3.2, -15.5, 15.5);
    sprint = p.stamina > 0.4 && Math.hypot(tx - p.x, tz - p.z) > 6;
  } else {
    tx = base.x * 0.92 + b.x * 0.22;
    tz = base.z + b.z * 0.25;
  }
  tx = clamp(tx, -10.6, 10.6);
  tz = clamp(tz, -20.4, 20.4);
  const dx = tx - p.x;
  const dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  const maxSp = (sprint ? 6.9 : 4.9) * level;
  const want = d > 0.25 ? Math.min(maxSp, d * 4.2) : 0;
  steerTo(p, d > 1e-4 ? (dx / d) * want : 0, d > 1e-4 ? (dz / d) * want : 0, sprint, dt, (sprint ? 7.05 : 5.05) * level);
}

/**
 * Drive the active home player from `inp`:
 *   mx, mz           movement, each -1..1 (forward = -z)
 *   sprint           held
 *   charging         holding the shoot/pass button while in possession
 *   passHit          tapped: pass to the best mate in the aim direction
 *   shootHit         released after a hold: shoot, with `power` 0..1 and `curve` -1..1
 *   tackleHit        tapped without the ball: challenge / lunge
 *   aimX, aimZ       optional aim vector (world x/z)
 */
function controlHuman(m, p, inp, dt) {
  const b = m.ball;
  const hasBall = b.owner === p;
  let mx = +inp.mx || 0;
  let mz = +inp.mz || 0;
  const mag = Math.hypot(mx, mz);
  if (mag > 1) {
    mx /= mag;
    mz /= mag;
  }
  const charging = hasBall && !!inp.charging;
  const sprint = !!inp.sprint && p.stamina > 0.03 && !charging;
  const maxSp = charging ? 3.3 : sprint ? 7.15 : 5.25;
  const mul = charging ? 0.55 : 1;
  steerTo(p, mx * maxSp * mul, mz * maxSp * mul, sprint, dt, maxSp);
  if (sprint) p.stamina = Math.max(0, p.stamina - 0.045 * dt);

  if (inp.tackleHit && !hasBall && p.tackleCd <= 0 && p.kickCd <= 0) {
    p.tackleCd = 0.5;
    const owner = b.owner;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    if (owner && owner.team !== 0 && !owner.gk) {
      const dx = owner.x - p.x;
      const dz = owner.z - p.z;
      const d = Math.hypot(dx, dz);
      const facing = (dx * fx + dz * fz) / (d || 1);
      if (d < 1.7 && facing > -0.3) {
        if (m.rng() < 0.68) {
          owner.hasBall = false;
          b.owner = null;
          const ang = Math.atan2(dx, dz);
          b.vx = Math.sin(ang) * 4.5 + (m.rng() - 0.5) * 2.5 + p.vx * 0.3;
          b.vz = Math.cos(ang) * 4.5 + (m.rng() - 0.5) * 2.5 + p.vz * 0.3;
          b.vy = 0.3;
          m.stats.tackles[0]++;
          m.lastKickTeam = 0;
          m.shotSeq++;
          m.events.push({ type: 'tackle', team: 0 });
          p.kickCd = 0.2;
        } else {
          p.vx *= 0.5;
          p.vz *= 0.5;
        }
      } else {
        p.vx += fx * 1.8;
        p.vz += fz * 1.8;
      }
    } else if (!owner) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < 1.35) {
        b.vx = fx * 7.5;
        b.vz = fz * 7.5;
        b.vy = 0.2;
        m.events.push({ type: 'tackle', team: 0 });
      }
    }
  }

  if (!hasBall) return;
  let ax = +inp.aimX || 0;
  let az = +inp.aimZ || 0;
  if (Math.hypot(ax, az) < 0.12) {
    ax = mx;
    az = mz;
  }
  if (inp.passHit) {
    const q = pickPassTarget(m, p, ax, az);
    if (q) passTo(m, p, q);
    return;
  }
  if (inp.shootHit) {
    const power = clamp(inp.power ?? 0.5, 0.12, 1);
    const goalZ = -PITCH.halfL;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const al = Math.hypot(ax, az);
    let ux = fx;
    let uz = fz;
    if (al > 0.2) {
      ux = ax / al;
      uz = az / al;
    }
    if (uz > -0.12) {
      // pointing across or away from goal: shoot where we face
      ux = fx;
      uz = fz;
    }
    let tx = 0;
    if (uz < -0.1) tx = p.x + (ux / uz) * (goalZ - p.z);
    if (!Number.isFinite(tx)) tx = 0;
    tx = clamp(tx, -1.0, 1.0);
    const ty = clamp(0.22 + power * power * 1.05 + 0.2 * power * power, 0.15, 2.05);
    const speed = 17.5 + power * 10;
    shootAt(m, p, tx, ty, speed, clamp(inp.curve || 0, -1, 1) * 95, { human: true });
  }
}

/** AI keepers: track the ball, read shots, dive, get up again. */
function updateKeepers(m, dt) {
  const b = m.ball;
  for (let t = 0; t < 2; t++) {
    const gk = m.gk[t];
    const goalZ = t === 0 ? PITCH.halfL : -PITCH.halfL;
    const dir = t === 0 ? 1 : -1; // +1: this keeper's goal is at +z
    gk.anim += dt * (2 + Math.abs(gk.vx) * 0.8);
    if (gk.state === 'ready') {
      // Narrow the angle when the ball is close: mirror the shooter more.
      const near = Math.hypot(b.x - gk.x, b.z - gk.z);
      const want = clamp(b.x * clamp(1.32 - near * 0.085, 0.32, 1.05), -1.25, 1.25);
      const maxV = near < 9 ? 4.8 : 3.4;
      const v = clamp((want - gk.x) * 6.5, -maxV, maxV);
      gk.vx = v;
      gk.x = clamp(gk.x + v * dt, -1.25, 1.25);
    } else {
      gk.vx *= Math.exp(-8 * dt);
    }
    if (gk.pending) {
      gk.pending.t -= dt;
      if (gk.pending.t <= 0 && gk.state === 'ready') {
        const d = gk.pending.dec;
        gk.pending = null;
        if (d.onTarget || d.side !== 0) {
          keeperDive(gk, d.side, d.high, d.reach, d.diveDur, d.readX);
        }
      }
    }
    const toward = b.vz * dir;
    const dist = (goalZ - b.z) * dir;
    const incoming = !b.owner && b.inNet === 0 && toward > 6.5 && dist > 0.6 && dist < 34 && Math.abs(b.x) < 9.5 && b.y < 3.2;
    if (incoming && gk.lastShot !== m.shotSeq && gk.state === 'ready' && !gk.pending && gk.cd <= 0) {
      gk.lastShot = m.shotSeq;
      const skill = t === 1 ? m.difficulty : 0.8;
      const dec = keeperDecision(b, { goalZ, difficulty: skill, rng: m.rng, keeperX: gk.x, guess: t === 1 ? 0.16 : 0.1 });
      // Long shots: read it, wait, then dive so the hands arrive with the ball.
      const wait = Math.max(dec.delay, dec.time - dec.diveDur - 0.045);
      gk.pending = { dec, t: wait };
    }
  }
}

/** Keepers claim or parry any ball that reaches their hands in front of goal. */
function checkSaves(m) {
  const b = m.ball;
  if (b.owner || b.inNet) return;
  const sp = Math.hypot(b.vx, b.vz);
  for (let t = 0; t < 2; t++) {
    const gk = m.gk[t];
    if (m.lastKickTeam === t && sp > 9) continue;
    if (!keeperCovers(b, gk)) continue;
    const dir = t === 0 ? 1 : -1;
    const toward = b.vz * dir;
    if (toward < -2 && sp > 8) continue;
    m.stats.saves[t]++;
    gk.pending = null;
    const fast = Math.hypot(b.vx, b.vz, b.vy);
    if (fast < 12.5 && gk.state === 'ready' && Math.abs(b.z - gk.z) < 0.6) {
      gk.hold = 1.0;
      gk.hasBall = true;
      gk.cd = 0.2;
      b.owner = gk;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      b.wx = 0;
      b.wy = 0;
      b.wz = 0;
      m.lastKickTeam = t;
      m.events.push({ type: 'catch', team: t });
    } else {
      keeperDeflect(b, gk, m.rng);
      if (gk.state === 'ready') {
        keeperDive(gk, b.x > gk.x ? 1 : -1, b.y > 1.1, 1.15, 0.26, b.x);
      }
      m.events.push({ type: 'save', team: t });
    }
    return;
  }
}

/** Keeper has the ball in his hands: hold it, then bowl it out to a team-mate. */
function holdBall(m, dt) {
  const b = m.ball;
  const gk = b.owner;
  if (!gk || !gk.gk) return;
  gk.hold -= dt;
  const dir = gk.team === 0 ? -1 : 1;
  b.x = gk.x + dir * 0.12;
  b.y = 0.95;
  b.z = gk.z + dir * 0.22;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.wx = 0;
  b.wy = 0;
  b.wz = 0;
  if (gk.hold > 0) return;
  const mates = m.players[gk.team];
  let best = mates[0];
  let bestScore = -1e9;
  for (const q of mates) {
    const adv = (q.z - gk.z) * dir;
    const d = Math.hypot(q.x - gk.x, q.z - gk.z);
    const score = adv * 0.8 - Math.abs(d - 14) * 0.3 - Math.abs(q.x - gk.x) * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  const tx = clamp(best.x + best.vx * 0.4, -9, 9);
  const tz = clamp(best.z + best.vz * 0.4, -16, 16);
  const dx = tx - b.x;
  const dz = tz - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const sp = clamp(d * 0.95, 11, 18);
  const flight = d / sp;
  b.vx = (dx / d) * sp;
  b.vz = (dz / d) * sp;
  b.vy = clamp((0.3 - b.y + 0.5 * PITCH.gravity * flight * flight) / flight, 2, 9);
  b.owner = null;
  gk.hasBall = false;
  gk.hold = 0;
  gk.cd = 0.55;
  m.lastKickTeam = gk.team;
  m.passTo = { team: gk.team, idx: best.idx, t: 0.8 };
  if (gk.team === 0) m.active = best.idx;
  m.events.push({ type: 'kick', kind: 'throw', power: sp });
}

/** Dribble the ball at the owner's feet, or let the nearest player claim a loose one. */
function updatePossession(m) {
  const b = m.ball;
  if (b.owner) {
    const p = b.owner;
    if (p.gk) return;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    b.x = clamp(p.x + fx * 0.4, -PITCH.cageX + 0.3, PITCH.cageX - 0.3);
    b.z = clamp(p.z + fz * 0.4, -PITCH.cageZ + 0.3, PITCH.cageZ - 0.3);
    b.y = PITCH.ballR;
    b.vx = p.vx;
    b.vz = p.vz;
    b.vy = 0;
    b.wx = 0;
    b.wy = 0;
    b.wz = 0;
    b.inNet = 0;
    return;
  }
  if (b.inNet || b.y > 0.68) return;
  let best = null;
  let bestD = 1e9;
  for (let t = 0; t < 2; t++) {
    for (const p of m.players[t]) {
      if (p.kickCd > 0) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < 0.84 && d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  if (!best) return;
  const sp = Math.hypot(b.vx, b.vy, b.vz);
  const isPassTarget = m.passTo && m.passTo.team === best.team && m.passTo.idx === best.idx;
  if (sp > 17 && !isPassTarget) {
    // Too hot to control: it rattles off a shin.
    const nx = b.x - best.x;
    const nz = b.z - best.z;
    const nd = Math.hypot(nx, nz) || 1;
    b.vx = (nx / nd) * sp * 0.32 + best.vx * 0.5;
    b.vz = (nz / nd) * sp * 0.32 + best.vz * 0.5;
    b.vy = 0.8;
    best.kickCd = 0.22;
    return;
  }
  b.owner = best;
  best.hasBall = true;
  best.kickCd = 0;
  b.wx = 0;
  b.wy = 0;
  b.wz = 0;
  m.lastKickTeam = best.team;
  m.lastTouch = best;
  m.shotSeq++;
  if (isPassTarget) {
    m.stats.passes[best.team]++;
    m.passTo = null;
  }
  if (m.human && best.team === 0) m.active = best.idx;
  const s2 = Math.hypot(b.vx, b.vz);
  if (s2 > 9) {
    b.vx *= 9 / s2;
    b.vz *= 9 / s2;
  }
}

function separatePlayers(m) {
  const all = [m.players[0][0], m.players[0][1], m.players[0][2], m.players[0][3], m.players[1][0], m.players[1][1], m.players[1][2], m.players[1][3]];
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    for (let j = i + 1; j < all.length; j++) {
      const c = all[j];
      const dx = c.x - a.x;
      const dz = c.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < 0.62) {
        const push = (0.62 - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        c.x += nx * push;
        c.z += nz * push;
      }
    }
  }
}

/** Turn raw physics events into match events; handle goals. */
function gatherEvents(m, ev) {
  if (ev.post) {
    m.stats.posts++;
    m.events.push({ type: 'post' });
  }
  if (ev.bar) m.events.push({ type: 'bar' });
  if (ev.wall) m.events.push({ type: 'wall' });
  if (!ev.goal) return;
  const scorer = ev.goal === -1 ? 0 : 1;
  m.score[scorer]++;
  m.lastGoalTeam = scorer;
  m.goalLog.push({ team: scorer, clock: Math.max(0, m.clock), x: m.ball.x, y: m.ball.y });
  for (const p of [...m.players[0], ...m.players[1]]) p.hasBall = false;
  m.ball.owner = null;
  m.state = 'goal';
  m.stateT = 4.2;
  m.passTo = null;
  m.events.push({ type: 'goal', team: scorer, x: m.ball.x, y: m.ball.y, z: m.ball.z });
}

/** During a goal pause or the presentation walk-back, players just roll to a stop. */
function updateIdle(m, dt) {
  for (let t = 0; t < 2; t++) {
    for (const p of m.players[t]) {
      const k = Math.exp(-5 * dt);
      p.vx *= k;
      p.vz *= k;
      p.x = clamp(p.x + p.vx * dt, -PITCH.cageX + 0.5, PITCH.cageX - 0.5);
      p.z = clamp(p.z + p.vz * dt, -PITCH.cageZ + 0.5, PITCH.cageZ - 0.5);
      p.speed = Math.hypot(p.vx, p.vz);
      p.anim += dt * (1.2 + p.speed * 1.2);
      p.sprinting = false;
      if (p.kickCd > 0) p.kickCd -= dt;
      if (p.tackleCd > 0) p.tackleCd -= dt;
    }
    const gk = m.gk[t];
    if (gk.cd > 0) gk.cd -= dt;
    gk.anim += dt * 2;
    stepKeeper(gk, dt);
  }
}

/**
 * Step the match by `dt` (keep it at or under 1/50 s; the caller uses 1/60).
 * Pass `input` (see controlHuman) for a human-controlled active home player,
 * or null to let the AI play every player (used by simulateMatch).
 * Returns the events of this step; the array is reused, so read it before the next call.
 */
export function stepMatch(m, dt, input = null) {
  m.events.length = 0;
  if (m.state === 'ended') return m.events;
  dt = Math.min(dt, 0.025);
  if (m.state === 'goal') {
    m.stateT -= dt;
    updateIdle(m, dt);
    const evb = stepBall(m.ball, dt);
    if (evb.post) m.events.push({ type: 'post' });
    if (m.stateT <= 0) {
      setupKickoff(m, 1 - m.lastGoalTeam);
      m.events.push({ type: 'kickoff' });
    }
    return m.events;
  }
  if (m.state !== 'play') return m.events;

  m.clock -= dt;
  if (m.clock <= 0) {
    m.clock = 0;
    m.state = 'ended';
    m.events.push({ type: 'end' });
    return m.events;
  }
  m.stepCount++;
  if (m.switchLock > 0) m.switchLock -= dt;
  if (m.passTo) {
    m.passTo.t -= dt;
    if (m.passTo.t <= 0) m.passTo = null;
  }
  for (let t = 0; t < 2; t++) {
    for (const p of m.players[t]) {
      if (p.kickCd > 0) p.kickCd -= dt;
      if (p.tackleCd > 0) p.tackleCd -= dt;
    }
    if (m.gk[t].cd > 0) m.gk[t].cd -= dt;
    stepKeeper(m.gk[t], dt);
  }
  if (m.human && input && input.switchHit) {
    const order = m.players[0].slice().sort((a, c) => Math.hypot(a.x - m.ball.x, a.z - m.ball.z) - Math.hypot(c.x - m.ball.x, c.z - m.ball.z));
    const cur = order.findIndex((p) => p.idx === m.active);
    m.active = order[(cur + 1) % order.length].idx;
    m.switchLock = 0.9;
    m.switchT = 0;
  }
  assignRoles(m);
  for (let t = 0; t < 2; t++) {
    for (const p of m.players[t]) {
      if (m.human && input && t === 0 && p.idx === m.active) controlHuman(m, p, input, dt);
      else aiOutfield(m, p, dt);
    }
  }
  updateKeepers(m, dt);
  separatePlayers(m);
  updatePossession(m);
  const b = m.ball;
  if (b.owner) {
    if (b.owner.gk) holdBall(m, dt);
  } else {
    checkSaves(m);
    if (!b.owner) {
      const ev = stepBall(b, dt);
      gatherEvents(m, ev);
    }
  }
  if (m.human) updateActive(m, dt);
  return m.events;
}

/**
 * Headless match: every player, including the home side, is AI. Deterministic
 * for a given `seed`. Options: `{ seconds = 180, difficulty = 1, seed = 1 }`.
 */
export function simulateMatch(opts = {}) {
  const seconds = Math.max(10, opts.seconds ?? MATCH_SECONDS);
  const seed = (opts.seed ?? 1) >>> 0;
  const m = createMatch({ difficulty: opts.difficulty ?? 1, seconds, seed, human: false });
  const dt = 1 / 60;
  const maxSteps = Math.ceil((seconds + 180) * 60);
  const goals = [];
  let steps = 0;
  let finished = false;
  while (!finished && steps < maxSteps) {
    stepMatch(m, dt, null);
    for (const e of m.events) {
      if (e.type === 'goal') goals.push({ at: +(seconds - m.clock).toFixed(2), team: e.team });
      if (e.type === 'end') finished = true;
    }
    steps++;
  }
  return {
    home: m.score[0],
    away: m.score[1],
    score: { home: m.score[0], away: m.score[1] },
    shots: m.stats.shots.slice(),
    saves: m.stats.saves.slice(),
    passes: m.stats.passes.slice(),
    tackles: m.stats.tackles.slice(),
    posts: m.stats.posts,
    goals,
    steps,
    seed,
    difficulty: m.difficulty,
    seconds,
  };
}





/* ------------------------------------------------------------------ */
/* Canvas art: camera, cached backdrop, sprites, pitch data            */
/* ------------------------------------------------------------------ */

const view3 = {
  sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
  cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
  norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

/** Pinhole camera: position, look-at target, vertical field of view in degrees. */
function makeCam(pos, target, fov, w, h) {
  const fwd = view3.norm(view3.sub(target, pos));
  const right = view3.norm(view3.cross(fwd, [0, 1, 0]));
  const up = view3.cross(right, fwd);
  const f = h / 2 / Math.tan((fov * Math.PI) / 360);
  return {
    x: pos[0], y: pos[1], z: pos[2],
    fx: fwd[0], fy: fwd[1], fz: fwd[2],
    rx: right[0], ry: right[1], rz: right[2],
    ux: up[0], uy: up[1], uz: up[2],
    f, w, h, cx: w / 2, cy: h / 2,
  };
}

/** Project a world point. Returns [screenX, screenY, pxPerMetre] or null when behind the lens. */
function pr(cam, x, y, z) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const depth = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (depth < 0.22) return null;
  const s = cam.f / depth;
  return [cam.cx + (dx * cam.rx + dy * cam.ry + dz * cam.rz) * s, cam.cy - (dx * cam.ux + dy * cam.uy + dz * cam.uz) * s, s];
}

/** Screen point (CSS px) → point on the horizontal plane z = planeZ (used for pointer aiming). */
function unprojectToZ(cam, px, py, planeZ) {
  const rz = cam.fz * cam.f + cam.rz * (px - cam.cx) + cam.uz * (cam.cy - py);
  if (Math.abs(rz) < 1e-6) return null;
  const t = (planeZ - cam.z) / rz;
  if (!(t > 0)) return null;
  const dx = cam.fx * cam.f + cam.rx * (px - cam.cx) + cam.ux * (cam.cy - py);
  const dy = cam.fy * cam.f + cam.ry * (px - cam.cx) + cam.uy * (cam.cy - py);
  return [cam.x + dx * t, cam.y + dy * t];
}

const PALETTE = {
  skin: ['#f1c9a5', '#e2ae80', '#cb9162', '#ac7548', '#8d5c3c', '#f4d4b8'],
  hair: ['#1b1411', '#2c1d13', '#3c2a1b', '#0f0d0c', '#5a4126', '#241a16'],
  home: '#ff8a2a', homeDark: '#d96a14',
  away: '#3f8cff', awayDark: '#2461c8',
  gkHome: '#ff5c9a', gkAway: '#c9f24b',
  gkHomeDark: '#c93a72', gkAwayDark: '#93b82c',
  shortsHome: '#1a2234', shortsAway: '#e6ecf5',
  glove: '#f5f8fc',
};

function kitOf(team, isKeeper) {
  if (isKeeper) {
    return team === 0
      ? { main: PALETTE.gkHome, dark: PALETTE.gkHomeDark, shorts: '#20242e', socks: PALETTE.gkHome, num: '#ffffff' }
      : { main: PALETTE.gkAway, dark: PALETTE.gkAwayDark, shorts: '#20242e', socks: PALETTE.gkAway, num: '#16210a' };
  }
  return team === 0
    ? { main: PALETTE.home, dark: PALETTE.homeDark, shorts: PALETTE.shortsHome, socks: PALETTE.home, num: '#ffffff' }
    : { main: PALETTE.away, dark: PALETTE.awayDark, shorts: PALETTE.shortsAway, socks: PALETTE.away, num: '#ffffff' };
}

/** Seeded static art: the city beyond the cage and all the small pitch data, built once per run. */
function makeArt() {
  const art = {};
  // --- baked night backdrop (apartments behind the park) ---
  const BW = 1280, BH = 1000, HZ = 420;
  const bd = document.createElement('canvas');
  bd.width = BW;
  bd.height = BH;
  const x = bd.getContext('2d');
  const rng = makeRng(20240511);
  let g = x.createLinearGradient(0, 0, 0, HZ);
  g.addColorStop(0, '#04070f');
  g.addColorStop(0.55, '#0a1326');
  g.addColorStop(1, '#1a2a47');
  x.fillStyle = g;
  x.fillRect(0, 0, BW, HZ);
  g = x.createRadialGradient(BW * 0.5, HZ, 20, BW * 0.5, HZ, BW * 0.6);
  g.addColorStop(0, 'rgba(255,170,95,0.24)');
  g.addColorStop(0.45, 'rgba(160,105,75,0.10)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, HZ - 260, BW, 300);
  for (let i = 0; i < 80; i++) {
    x.fillStyle = `rgba(205,220,255,${(0.12 + rng() * 0.35).toFixed(2)})`;
    const s = rng() < 0.18 ? 2 : 1;
    x.fillRect(rng() * BW, rng() * HZ * 0.58, s, s);
  }
  // distant hills
  x.fillStyle = '#091120';
  x.beginPath();
  x.moveTo(0, HZ);
  for (let i = 0; i <= 32; i++) {
    x.lineTo((i / 32) * BW, HZ - 16 - 20 * Math.sin(i * 0.55 + 1) - 11 * Math.sin(i * 1.3));
  }
  x.lineTo(BW, HZ);
  x.closePath();
  x.fill();
  // far skyline: mix of older 5-storey blocks and taller 2024–26 renewed Ataevler towers
  for (let i = 0; i < 84; i++) {
    const renewed = rng() < 0.34;
    const bw = renewed ? 16 + rng() * 24 : 10 + rng() * 22;
    const bh = renewed ? 44 + rng() * 58 : 16 + rng() * 44;
    const bx = rng() * BW;
    const by = HZ - bh;
    x.fillStyle = renewed ? '#101d35' : (rng() < 0.5 ? '#0b1428' : '#0f1a31');
    x.fillRect(bx, by, bw, bh + 8);
    if (renewed) {
      x.fillStyle = 'rgba(120, 215, 220, 0.28)';
      x.fillRect(bx + 1, by + 2, bw - 2, 1.5);
    }
    for (let wy = by + 6; wy < HZ - 4; wy += 7) {
      for (let wx = bx + 3; wx < bx + bw - 3; wx += 5) {
        if (rng() < (renewed ? 0.36 : 0.28)) {
          x.fillStyle = rng() < 0.65 ? 'rgba(255,204,128,0.75)' : 'rgba(168,202,255,0.68)';
          x.fillRect(wx, wy, 2, 3);
        }
      }
    }
  }
  // ground beyond the cage
  g = x.createLinearGradient(0, HZ, 0, BH);
  g.addColorStop(0, '#0a111d');
  g.addColorStop(1, '#05080e');
  x.fillStyle = g;
  x.fillRect(0, HZ, BW, BH - HZ);
  // distant five-a-side courts glowing in the dark
  for (let i = 0; i < 3; i++) {
    const px = BW * (0.18 + i * 0.32) + (rng() - 0.5) * 40;
    const py = HZ + 44 + rng() * 26;
    g = x.createRadialGradient(px, py, 2, px, py, 70);
    g.addColorStop(0, 'rgba(150,255,170,0.20)');
    g.addColorStop(1, 'rgba(150,255,170,0)');
    x.fillStyle = g;
    x.save();
    x.translate(px, py);
    x.scale(1, 0.28);
    x.beginPath();
    x.arc(0, 0, 70, 0, TWO_PI);
    x.fill();
    x.restore();
    for (const sx of [-1, 1]) {
      x.fillStyle = 'rgba(255,240,200,0.85)';
      x.fillRect(px + sx * 28 - 1.5, py - 26, 3, 3);
      x.fillStyle = 'rgba(255,240,200,0.14)';
      x.fillRect(px + sx * 28 - 1, py - 23, 2, 20);
    }
  }
  // nearer courts, trees and paths on the ground below the skyline
  for (let i = 0; i < 2; i++) {
    const px = BW * (0.24 + i * 0.52) + (rng() - 0.5) * 60;
    const py = HZ + 190 + rng() * 70;
    g = x.createRadialGradient(px, py, 4, px, py, 120);
    g.addColorStop(0, 'rgba(140,255,165,0.22)');
    g.addColorStop(1, 'rgba(140,255,165,0)');
    x.save();
    x.translate(px, py);
    x.scale(1, 0.3);
    x.fillStyle = g;
    x.beginPath();
    x.arc(0, 0, 120, 0, TWO_PI);
    x.fill();
    x.restore();
    x.strokeStyle = 'rgba(150,175,205,0.16)';
    x.lineWidth = 2;
    x.beginPath();
    x.ellipse(px, py, 104, 30, 0, 0, TWO_PI);
    x.stroke();
    for (const sx of [-1, 1]) {
      x.strokeStyle = 'rgba(9,15,25,0.92)';
      x.lineWidth = 3;
      x.beginPath();
      x.moveTo(px + sx * 98, py + 6);
      x.lineTo(px + sx * 98, py - 46);
      x.stroke();
      g = x.createRadialGradient(px + sx * 98, py - 46, 1, px + sx * 98, py - 46, 36);
      g.addColorStop(0, 'rgba(255,240,200,0.42)');
      g.addColorStop(1, 'rgba(255,240,200,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(px + sx * 98, py - 46, 36, 0, TWO_PI);
      x.fill();
      x.fillStyle = 'rgba(255,246,218,0.92)';
      x.fillRect(px + sx * 98 - 5, py - 48, 10, 5);
    }
  }
  // winding park path
  x.strokeStyle = 'rgba(52,62,80,0.35)';
  x.lineWidth = 16;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(-20, HZ + 260);
  x.bezierCurveTo(BW * 0.3, HZ + 160, BW * 0.55, HZ + 420, BW + 20, HZ + 300);
  x.stroke();
  for (let i = 0; i < 46; i++) {
    const tx = rng() * BW;
    const ty = HZ + 150 + rng() * 430;
    const tr = 13 + rng() * 22 + (ty - HZ) * 0.02;
    const shade = 7 + Math.floor(rng() * 10);
    x.fillStyle = `rgba(${shade},${shade + 12},${shade + 8},0.9)`;
    x.beginPath();
    x.arc(tx, ty, tr, 0, TWO_PI);
    x.arc(tx + tr * 0.7, ty + 4, tr * 0.7, 0, TWO_PI);
    x.arc(tx - tr * 0.6, ty + 5, tr * 0.66, 0, TWO_PI);
    x.fill();
    if (rng() < 0.3) {
      x.fillStyle = 'rgba(4,8,12,0.5)';
      x.fillRect(tx - 3, ty + tr * 0.6, 6, tr * 1.2);
    }
  }
  // apartment blocks, the houses behind the park
  const blocks = 9;
  for (let b = 0; b < blocks; b++) {
    const bw = 100 + rng() * 82;
    const bh = 112 + rng() * 118;
    const bx = (b + 0.08 + rng() * 0.4) * (BW / blocks) - 30;
    const base = HZ + 24 + rng() * 24;
    const top = base - bh;
    g = x.createLinearGradient(0, top, 0, base);
    g.addColorStop(0, '#131f38');
    g.addColorStop(1, '#0a1221');
    x.fillStyle = g;
    x.fillRect(bx, top, bw, bh);
    x.fillStyle = 'rgba(170,200,240,0.08)';
    x.fillRect(bx, top, bw, 3);
    x.fillStyle = 'rgba(0,0,0,0.28)';
    x.fillRect(bx + bw - 12, top, 12, bh);
    x.fillStyle = 'rgba(255,255,255,0.035)';
    x.fillRect(bx + 5, top + 4, 6, bh - 4);
    // roof clutter: stairheads, water tanks, aerial
    x.fillStyle = '#0c1527';
    x.fillRect(bx + bw * 0.16, top - 11, 24, 11);
    x.fillRect(bx + bw * 0.58, top - 17, 16, 17);
    x.fillRect(bx + bw * 0.76, top - 8, 20, 8);
    x.strokeStyle = 'rgba(175,195,225,0.35)';
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(bx + bw * 0.36, top);
    x.lineTo(bx + bw * 0.36, top - 28);
    x.moveTo(bx + bw * 0.34, top - 24);
    x.lineTo(bx + bw * 0.38, top - 24);
    x.stroke();
    const cols = Math.max(5, Math.floor(bw / 22));
    const rows = 4 + Math.floor(rng() * 2);
    const cw = (bw - 16) / cols;
    const rh = (bh - 16) / rows;
    for (let r = 0; r < rows; r++) {
      for (let cc = 0; cc < cols; cc++) {
        const wx = bx + 8 + cc * cw + cw * 0.2;
        const wy = top + 12 + r * rh + rh * 0.2;
        const ww = cw * 0.6;
        const wh = rh * 0.56;
        x.fillStyle = '#080e1a';
        x.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);
        const roll = rng();
        if (roll < 0.3) {
          x.fillStyle = roll < 0.17 ? '#ffd48c' : '#ffbe68';
          x.fillRect(wx, wy, ww, wh);
          if (rng() < 0.55) {
            x.fillStyle = 'rgba(46,24,12,0.4)';
            x.fillRect(wx, wy, ww * (0.25 + rng() * 0.3), wh);
          }
          x.fillStyle = 'rgba(24,16,10,0.5)';
          x.fillRect(wx + ww * 0.5 - 0.5, wy, 1, wh);
        } else if (roll < 0.39) {
          x.fillStyle = roll < 0.36 ? '#a9c8ff' : '#d3e6ff';
          x.fillRect(wx, wy, ww, wh);
          x.fillStyle = 'rgba(10,20,42,0.4)';
          x.fillRect(wx, wy, ww, wh * 0.32);
        } else if (roll < 0.46) {
          x.fillStyle = 'rgba(255,196,120,0.34)';
          x.fillRect(wx, wy, ww, wh);
        }
      }
      if (r > 0 && rng() < 0.55) {
        x.fillStyle = 'rgba(130,150,180,0.16)';
        x.fillRect(bx + 5, top + 12 + r * rh - 3, bw - 10, 2);
      }
    }
    if (rng() < 0.7) {
      const ddx = bx + 14 + rng() * (bw - 30);
      const ddy = top + 20 + rng() * (bh * 0.5);
      x.fillStyle = 'rgba(200,214,232,0.5)';
      x.beginPath();
      x.arc(ddx, ddy, 4, 0, TWO_PI);
      x.fill();
      x.fillStyle = 'rgba(10,15,26,0.7)';
      x.beginPath();
      x.arc(ddx - 1, ddy - 1, 2, 0, TWO_PI);
      x.fill();
    }
  }
  // trees in front of the blocks
  for (let i = 0; i < 26; i++) {
    const tx = rng() * BW;
    const ty = HZ + 26 + rng() * 26;
    const tr = 12 + rng() * 18;
    x.fillStyle = `rgba(${6 + Math.floor(rng() * 6)},${18 + Math.floor(rng() * 10)},${16 + Math.floor(rng() * 8)},0.92)`;
    x.beginPath();
    x.arc(tx, ty, tr, 0, TWO_PI);
    x.arc(tx + tr * 0.6, ty + 3, tr * 0.72, 0, TWO_PI);
    x.arc(tx - tr * 0.55, ty + 4, tr * 0.66, 0, TWO_PI);
    x.fill();
  }
  // ground mist band
  g = x.createLinearGradient(0, HZ + 10, 0, HZ + 150);
  g.addColorStop(0, 'rgba(40,60,95,0)');
  g.addColorStop(0.4, 'rgba(50,74,112,0.22)');
  g.addColorStop(1, 'rgba(20,30,50,0)');
  x.fillStyle = g;
  x.fillRect(0, HZ + 10, BW, 150);
  art.bd = bd;
  art.bdW = BW;
  art.bdH = BH;
  art.bdHz = HZ;

  // soft sprites
  const mk = (size, fn) => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    fn(c.getContext('2d'), size);
    return c;
  };
  art.glow = mk(64, (cx, s) => {
    const gr = cx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,250,235,1)');
    gr.addColorStop(0.25, 'rgba(255,236,190,0.55)');
    gr.addColorStop(1, 'rgba(255,220,160,0)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, s, s);
  });
  art.puff = mk(96, (cx, s) => {
    const gr = cx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(188,212,245,0.5)');
    gr.addColorStop(0.55, 'rgba(168,196,235,0.2)');
    gr.addColorStop(1, 'rgba(160,190,230,0)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, s, s);
  });
  art.shadow = mk(64, (cx, s) => {
    const gr = cx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(0,0,0,0.62)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, s, s);
  });

  // rubber crumbs in the turf
  const crng = makeRng(7781);
  art.crumbs = [];
  for (let i = 0; i < 300; i++) {
    art.crumbs.push({
      x: (crng() * 2 - 1) * (PITCH.cageX - 0.2),
      z: (crng() * 2 - 1) * (PITCH.cageZ - 0.2),
      s: 0.7 + crng() * 1.3,
      a: 0.22 + crng() * 0.32,
    });
  }
  // drifting mist puffs
  art.puffs = [];
  for (let i = 0; i < 16; i++) {
    art.puffs.push({
      x: (crng() * 2 - 1) * 12, y: 0.5 + crng() * 2.4, z: (crng() * 2 - 1) * 20,
      r: 2.6 + crng() * 4.2, sp: 0.12 + crng() * 0.22, ph: crng() * 10, a: 0.16 + crng() * 0.16,
    });
  }
  // pitch markings as world polylines
  const lines = [];
  const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
  const circle = (cx, cz, r, n = 28) => {
    const p = [];
    for (let i = 0; i <= n; i++) p.push([cx + Math.cos((i / n) * TWO_PI) * r, cz + Math.sin((i / n) * TWO_PI) * r]);
    return p;
  };
  lines.push(rect(-PITCH.halfW, -PITCH.halfL, PITCH.halfW, PITCH.halfL));
  lines.push([[-PITCH.halfW, 0], [PITCH.halfW, 0]]);
  lines.push(circle(0, 0, 2.2));
  lines.push(circle(0, 0, 0.14, 10));
  for (const s of [-1, 1]) {
    const gl = s * PITCH.halfL;
    lines.push([[-6, gl], [-6, gl - s * 5], [6, gl - s * 5], [6, gl]]);
    lines.push(circle(0, gl - s * 5, 2.2, 18).filter((p) => (p[1] - gl) * s < 0));
    lines.push(circle(0, gl - s * 9, 0.14, 10));
  }
  art.lines = lines;
  // floodlight masts: base, lamp head, where the cone lands
  art.masts = [
    { x: -13.5, z: -22.6, tx: -5.8, tz: -10.5, h: 9.6 },
    { x: 13.5, z: -22.6, tx: 5.8, tz: -10.5, h: 9.6 },
    { x: -13.5, z: 22.6, tx: -5.8, tz: 10.5, h: 9.6 },
    { x: 13.5, z: 22.6, tx: 5.8, tz: 10.5, h: 9.6 },
  ];
  return art;
}

/* ------------------------------------------------------------------ */
/* Canvas art: scene drawing                                           */
/* ------------------------------------------------------------------ */

/** City backdrop, horizon aligned to the camera pitch, with a little parallax on pan. */
function drawBackdrop(ctx, W, H, cam, art) {
  ctx.fillStyle = '#060b17';
  ctx.fillRect(0, 0, W, H);
  const pitch = Math.asin(clamp(-cam.fy, -1, 1));
  const horizonY = cam.cy - cam.f * Math.tan(pitch);
  const sc = Math.max((W / art.bdW) * 1.04, H / 780);
  const bw = art.bdW * sc;
  const bh = art.bdH * sc;
  const yaw = Math.atan2(cam.fx, -cam.fz);
  const slack = Math.max(0, (bw - W) / 2 - 2);
  const shift = clamp(-yaw * 700 + cam.x * 12, -slack, slack);
  const px = W / 2 - bw / 2 + shift;
  const py = horizonY - art.bdHz * sc;
  if (py > 0) {
    ctx.fillStyle = '#04070f';
    ctx.fillRect(0, 0, W, py + 1);
  }
  ctx.drawImage(art.bd, px, py, bw, bh);
  if (py + bh < H) {
    ctx.fillStyle = '#060a12';
    ctx.fillRect(0, py + bh - 1, W, H - py - bh + 1);
  }
}

/** Floodlight pylons with a hot little bank of lamps at the top. */
function drawMasts(ctx, cam, art, time) {
  for (const m of art.masts) {
    const base = pr(cam, m.x, 0.2, m.z);
    const top = pr(cam, m.x, m.h, m.z);
    if (!base || !top) continue;
    const s = top[2];
    ctx.strokeStyle = '#0a0f18';
    ctx.lineCap = 'round';
    ctx.lineWidth = clamp(0.16 * base[2], 1.5, 8);
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.lineTo(top[0], top[1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(130,155,185,0.35)';
    ctx.lineWidth = clamp(0.05 * base[2], 1, 2.5);
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.lineTo(top[0], top[1]);
    ctx.stroke();
    // lamp bank: a slanted panel facing the pitch
    const gs = clamp(7.5 * s, 26, 190);
    const flick = 0.86 + 0.05 * Math.sin(time * 1.7 + m.x);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85 * flick;
    ctx.drawImage(art.glow, top[0] - gs / 2, top[1] - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,250,236,0.95)';
    const lw = clamp(0.9 * s, 5, 26);
    const lh = clamp(0.42 * s, 3, 12);
    ctx.beginPath();
    ctx.ellipse(top[0], top[1], lw, lh, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
}

/** Chain-link fence between two ground corners, drawn as real projected wires clipped to the panel. */
function drawFence(ctx, cam, x1, z1, x2, z2, h, alpha) {
  const bl = pr(cam, x1, 0, z1);
  const br = pr(cam, x2, 0, z2);
  const tl = pr(cam, x1, h, z1);
  const tr = pr(cam, x2, h, z2);
  if (!bl || !br || !tl || !tr) return;
  const W = cam.w, H = cam.h;
  const minX = Math.min(bl[0], br[0], tl[0], tr[0]);
  const maxX = Math.max(bl[0], br[0], tl[0], tr[0]);
  const minY = Math.min(bl[1], br[1], tl[1], tr[1]);
  const maxY = Math.max(bl[1], br[1], tl[1], tr[1]);
  if (maxX < -40 || minX > W + 40 || maxY < -40 || minY > H + 40) return;
  const len = Math.hypot(x2 - x1, z2 - z1);
  const q = h / len;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(bl[0], bl[1]);
  ctx.lineTo(br[0], br[1]);
  ctx.lineTo(tr[0], tr[1]);
  ctx.lineTo(tl[0], tl[1]);
  ctx.closePath();
  ctx.clip();
  const P = (u, v) => {
    const bx = bl[0] + (br[0] - bl[0]) * u;
    const by = bl[1] + (br[1] - bl[1]) * u;
    const tx = tl[0] + (tr[0] - tl[0]) * u;
    const ty = tl[1] + (tr[1] - tl[1]) * u;
    return [bx + (tx - bx) * v, by + (ty - by) * v];
  };
  const wireCount = clamp(Math.round(len * 1.5), 8, 30);
  const step = (1 + q) / wireCount;
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgba(170,196,224,${alpha})`;
  ctx.beginPath();
  for (let dir = 0; dir < 2; dir++) {
    for (let k = 0; k <= wireCount + 1; k++) {
      const t = k * step;
      const a0 = dir === 0 ? t - q : t;
      const a1 = dir === 0 ? t : t - q;
      const p0 = P(a0, 0);
      const p1 = P(a1, 1);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
  }
  ctx.stroke();
  ctx.restore();
  // frame: outline and top rail
  ctx.strokeStyle = `rgba(200,220,245,${clamp(alpha * 1.6, 0, 0.5)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tl[0], tl[1]);
  ctx.lineTo(tr[0], tr[1]);
  ctx.stroke();
}

/** Clip a 3D polygon against the camera near plane and project to 2D screen points. */
function projectPoly(cam, pts, near = 0.25) {
  const camPts = pts.map(([x, y, z]) => {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    return [
      dx * cam.rx + dy * cam.ry + dz * cam.rz,
      dx * cam.ux + dy * cam.uy + dz * cam.uz,
      dx * cam.fx + dy * cam.fy + dz * cam.fz,
    ];
  });
  const clipped = [];
  for (let i = 0; i < camPts.length; i++) {
    const a = camPts[i];
    const b = camPts[(i + 1) % camPts.length];
    const aIn = a[2] >= near;
    const bIn = b[2] >= near;
    if (aIn && bIn) {
      clipped.push(b);
    } else if (aIn && !bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    } else if (!aIn && bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
      clipped.push(b);
    }
  }
  if (clipped.length < 3) return null;
  return clipped.map(([cx2, cy2, d]) => {
    const s = cam.f / d;
    return [cam.cx + cx2 * s, cam.cy - cy2 * s, s];
  });
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** Turf: mowing stripes, floodlit pool, rubber crumbs and the painted lines. */
function drawTurf(ctx, cam, art) {
  const cx = PITCH.cageX, cz = PITCH.cageZ;
  const field = projectPoly(cam, [[-cx, 0, -cz], [cx, 0, -cz], [cx, 0, cz], [-cx, 0, cz]]);
  if (!field) return;
  tracePoly(ctx, field);
  ctx.fillStyle = '#0f3d2a';
  ctx.fill();
  ctx.save();
  tracePoly(ctx, field);
  ctx.clip();
  // mowing stripes
  const bands = 14;
  const span = (2 * cz) / bands;
  for (let i = 0; i < bands; i++) {
    if (i % 2 === 0) continue;
    const z0 = -cz + i * span;
    const z1 = z0 + span;
    const stripe = projectPoly(cam, [[-cx, 0, z0], [cx, 0, z0], [cx, 0, z1], [-cx, 0, z1]]);
    if (!stripe) continue;
    tracePoly(ctx, stripe);
    ctx.fillStyle = 'rgba(32,110,76,0.52)';
    ctx.fill();
  }
  // floodlit pool: warm light in the middle, darker edges
  const mid = pr(cam, 0, 0, -2) || pr(cam, 0, 0, -14);
  if (mid) {
    const rad = Math.max(cam.w, cam.h) * 0.72;
    const g = ctx.createRadialGradient(mid[0], mid[1], rad * 0.05, mid[0], mid[1], rad);
    g.addColorStop(0, 'rgba(255,243,208,0.20)');
    g.addColorStop(0.55, 'rgba(255,240,200,0.07)');
    g.addColorStop(1, 'rgba(0,8,10,0.30)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cam.w, cam.h);
  }
  // rubber crumbs
  for (const cr of art.crumbs) {
    const p = pr(cam, cr.x, 0.012, cr.z);
    if (!p) continue;
    if (p[0] < -4 || p[0] > cam.w + 4 || p[1] < -4 || p[1] > cam.h + 4) continue;
    const sz = clamp(0.06 * p[2] * cr.s, 0.8, 2.6);
    ctx.fillStyle = `rgba(5,9,7,${cr.a.toFixed(2)})`;
    ctx.fillRect(p[0] - sz * 0.5, p[1] - sz * 0.35, sz, sz * 0.7);
  }
  // painted lines (segment-clipped against the near plane so lines never vanish up close)
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(232,242,236,0.82)';
  const near = 0.25;
  const toCam = (x, z) => {
    const dx = x - cam.x;
    const dy = 0.02 - cam.y;
    const dz = z - cam.z;
    return [
      dx * cam.rx + dy * cam.ry + dz * cam.rz,
      dx * cam.ux + dy * cam.uy + dz * cam.uz,
      dx * cam.fx + dy * cam.fy + dz * cam.fz,
    ];
  };
  for (const line of art.lines) {
    for (let i = 0; i < line.length - 1; i++) {
      let a = toCam(line[i][0], line[i][1]);
      let b = toCam(line[i + 1][0], line[i + 1][1]);
      if (a[2] < near && b[2] < near) continue;
      if (a[2] < near) {
        const t = (near - a[2]) / (b[2] - a[2]);
        a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near];
      } else if (b[2] < near) {
        const t = (near - a[2]) / (b[2] - a[2]);
        b = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near];
      }
      const sa = cam.f / a[2];
      const sb = cam.f / b[2];
      ctx.beginPath();
      ctx.moveTo(cam.cx + a[0] * sa, cam.cy - a[1] * sa);
      ctx.lineTo(cam.cx + b[0] * sb, cam.cy - b[1] * sb);
      ctx.lineWidth = clamp(0.115 * ((sa + sb) * 0.5), 1, 5.5);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** A goal with net, posts, crossbar and back frame. `side` is -1 for the far (north) goal, +1 for near. */
function drawGoal(ctx, cam, side, isTarget) {
  const gz = side * PITCH.halfL;
  const w = PITCH.goalHalfW;
  const h = PITCH.goalH;
  const d = PITCH.goalDepth;
  const bz = gz + side * d;
  const centre = pr(cam, 0, h * 0.5, gz);
  if (!centre) return;
  if (centre[0] < -400 || centre[0] > cam.w + 400 || centre[1] < -300 || centre[1] > cam.h + 300) return;
  // net planes (back, two sides, roof), low alpha so the city glows through
  ctx.strokeStyle = 'rgba(222,236,255,0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  // back net
  for (let i = 0; i <= 12; i++) {
    const x = -w + (i / 12) * 2 * w;
    const a = pr(cam, x, 0.02, bz);
    const b = pr(cam, x, h, bz);
    if (a && b) {
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  }
  for (let j = 0; j <= 8; j++) {
    const y = (j / 8) * h;
    const a = pr(cam, -w, y, bz);
    const b = pr(cam, w, y, bz);
    if (a && b) {
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  }
  // side nets and roof
  for (const sx of [-1, 1]) {
    for (let j = 0; j <= 6; j++) {
      const y = (j / 6) * h;
      const a = pr(cam, sx * w, y, gz);
      const b = pr(cam, sx * w, y, bz);
      if (a && b) {
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
    }
    for (let i = 0; i <= 4; i++) {
      const z = gz + side * (i / 4) * d;
      const a = pr(cam, sx * w, 0.02, z);
      const b = pr(cam, sx * w, h, z);
      if (a && b) {
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
    }
  }
  for (let i = 0; i <= 10; i++) {
    const x = -w + (i / 10) * 2 * w;
    const a = pr(cam, x, h, gz);
    const b = pr(cam, x, h, bz);
    if (a && b) {
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  }
  ctx.stroke();
  // frame: posts, crossbar, back frame
  const line = (ax, ay, az, bx, by, bzz, width) => {
    const a = pr(cam, ax, ay, az);
    const b = pr(cam, bx, by, bzz);
    if (!a || !b) return;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  };
  const sHere = centre[2];
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(8,14,24,0.55)';
  const bw = clamp(0.1 * sHere, 1.2, 7);
  line(-w, 0, gz, -w, h, gz, bw + 2);
  line(w, 0, gz, w, h, gz, bw + 2);
  line(-w, h, gz, w, h, gz, bw + 2);
  ctx.strokeStyle = isTarget ? '#f6f9fd' : '#dfe8f4';
  line(-w, 0, gz, -w, h, gz, bw);
  line(w, 0, gz, w, h, gz, bw);
  line(-w, h, gz, w, h, gz, bw);
  ctx.strokeStyle = 'rgba(200,215,235,0.75)';
  const bw2 = Math.max(1.2, bw * 0.55);
  line(-w, h, gz, -w, h, bz, bw2);
  line(w, h, gz, w, h, bz, bw2);
  line(-w, h, bz, w, h, bz, bw2);
  line(-w, 0.02, bz, -w, h, bz, bw2);
  line(w, 0.02, bz, w, h, bz, bw2);
  line(-w, 0.02, bz, w, 0.02, bz, bw2);
}

/** Light cones under the masts: soft additive wedges and a pool on the turf. */
function drawLightCones(ctx, cam, art, time) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const m of art.masts) {
    const apex = pr(cam, m.x, m.h, m.z);
    const tgt = pr(cam, m.tx, 0.01, m.tz);
    if (!apex || !tgt) continue;
    if (apex[0] < -300 || apex[0] > cam.w + 300 || apex[1] < -400 || apex[1] > cam.h + 500) continue;
    const dx = m.tx - m.x;
    const dz = m.tz - m.z;
    const dl = Math.hypot(dx, dz) || 1;
    const px = -dz / dl;
    const pz = dx / dl;
    const bw = 5.4;
    const b1 = pr(cam, m.tx + px * bw, 0.01, m.tz + pz * bw);
    const b2 = pr(cam, m.tx - px * bw, 0.01, m.tz - pz * bw);
    if (!b1 || !b2) continue;
    const flick = 0.92 + 0.06 * Math.sin(time * 0.9 + m.x * 0.3);
    const g = ctx.createLinearGradient(apex[0], apex[1], tgt[0], tgt[1]);
    g.addColorStop(0, `rgba(255,240,205,${(0.26 * flick).toFixed(3)})`);
    g.addColorStop(0.45, 'rgba(255,236,196,0.085)');
    g.addColorStop(1, 'rgba(255,236,196,0.02)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(apex[0], apex[1]);
    ctx.lineTo(b1[0], b1[1]);
    ctx.lineTo(b2[0], b2[1]);
    ctx.closePath();
    ctx.fill();
    // pool of light on the turf
    const rs = Math.min(9.5 * tgt[2], cam.h * 1.25);
    ctx.globalAlpha = 0.2 * flick;
    ctx.drawImage(art.glow, tgt[0] - rs / 2, tgt[1] - rs * 0.28, rs, rs * 0.56);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Slow low mist drifting through the floodlights. */
function drawMist(ctx, cam, art, time) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of art.puffs) {
    const wx = p.x + Math.sin(time * p.sp + p.ph) * 2.4;
    const w = pr(cam, wx, p.y, p.z);
    if (!w) continue;
    if (w[2] > 260) continue;
    const size = Math.min(p.r * w[2] * 2.6, cam.h * 0.8);
    if (size < 8) continue;
    if (w[0] < -size || w[0] > cam.w + size || w[1] < -size || w[1] > cam.h + size) continue;
    ctx.globalAlpha = p.a * (0.65 + 0.35 * Math.sin(time * 0.3 + p.ph * 1.7));
    ctx.drawImage(art.puff, w[0] - size / 2, w[1] - size / 2, size, size);
  }
  ctx.restore();
}

/** Soft contact shadow on the turf. */
function drawShadow(ctx, cam, art, x, z, radius, alpha) {
  const p = pr(cam, x, 0.02, z);
  if (!p) return;
  const w = radius * 2 * p[2];
  if (w < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p[0], p[1]);
  ctx.scale(1, 0.5);
  ctx.drawImage(art.shadow, -w / 2, -w / 2, w, w);
  ctx.restore();
}

/** The ball: shaded sphere with pentagon patches that roll with its velocity. */
function drawBall(ctx, cam, art, b, roll) {
  const p = pr(cam, b.x, b.y, b.z);
  if (!p) return;
  const s = p[2];
  const r = Math.max(2.2, PITCH.ballR * s);
  const hgt = Math.max(0, b.y);
  drawShadow(ctx, cam, art, b.x, b.z, PITCH.ballR * (1 + hgt * 0.9), clamp(0.5 - hgt * 0.12, 0.14, 0.5));
  ctx.save();
  ctx.translate(p[0], p[1]);
  // body
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.08);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#eef1ec');
  g.addColorStop(1, '#9ea8ad');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TWO_PI);
  ctx.fill();
  if (r > 3.4) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.96, 0, TWO_PI);
    ctx.clip();
    ctx.fillStyle = '#1c2530';
    const spin = roll;
    // centre pentagon
    ctx.beginPath();
    const cr = r * 0.34;
    for (let i = 0; i < 5; i++) {
      const a = spin + (i / 5) * TWO_PI - Math.PI / 2;
      const px = Math.cos(a) * cr;
      const py = Math.sin(a) * cr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // orbiting patches
    for (let i = 0; i < 3; i++) {
      const a = spin * 0.7 + (i / 3) * TWO_PI + 0.6;
      const ox = Math.cos(a) * r * 0.72;
      const oy = Math.sin(a) * r * 0.72;
      ctx.beginPath();
      ctx.arc(ox, oy, r * 0.2, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.lineWidth = Math.max(0.7, r * 0.09);
  ctx.strokeStyle = 'rgba(20,30,40,0.4)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TWO_PI);
  ctx.stroke();
  ctx.restore();
}

/** A smooth vector outfield player: running legs, swinging arms, bib and number. */
function drawFigure(ctx, cam, f, opts = {}) {
  const p = pr(cam, f.x, 0, f.z);
  if (!p) return null;
  const s = p[2];
  if (s < 3) return p;
  if (p[0] < -140 || p[0] > cam.w + 140 || p[1] < -90 || p[1] > cam.h + 150) return p;
  const kit = kitOf(f.team, false);
  const look = (f.look ?? f.idx ?? 0) + (f.team ? 2 : 0);
  const skin = PALETTE.skin[look % PALETTE.skin.length];
  const hair = PALETTE.hair[(look + 3) % PALETTE.hair.length];
  const amp = clamp((f.speed || 0) / 6.2, 0, 1);
  const phase = f.anim || 0;
  const bob = Math.abs(Math.sin(phase)) * 0.04 * amp;
  const toCamX = cam.x - f.x;
  const toCamZ = cam.z - f.z;
  const faceCam = (Math.sin(f.heading || 0) * toCamX + Math.cos(f.heading || 0) * toCamZ) / (Math.hypot(toCamX, toCamZ) || 1);

  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.scale(s, -s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // legs
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const ph = phase + (i === 0 ? 0 : Math.PI);
    const sw = Math.sin(ph) * amp;
    const lift = Math.max(0, Math.cos(ph)) * amp;
    const hx = side * 0.1;
    const hy = 0.88 - bob * 0.5;
    const kx = side * 0.13 + sw * 0.16;
    const ky = 0.5 + lift * 0.1;
    const fx = side * 0.115 + sw * 0.3;
    const fy = 0.07 + lift * 0.3;
    ctx.strokeStyle = skin;
    ctx.lineWidth = 0.13;
    ctx.beginPath();
    ctx.moveTo(hx, hy - 0.06);
    ctx.lineTo(kx, ky);
    ctx.stroke();
    ctx.strokeStyle = kit.socks;
    ctx.lineWidth = 0.115;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(fx, fy + 0.05);
    ctx.stroke();
    ctx.fillStyle = '#0c0f15';
    ctx.beginPath();
    ctx.ellipse(fx + 0.035, fy, 0.105, 0.052, 0, 0, TWO_PI);
    ctx.fill();
  }
  // shorts
  ctx.fillStyle = kit.shorts;
  ctx.beginPath();
  ctx.moveTo(-0.185, 0.98 - bob * 0.4);
  ctx.lineTo(0.185, 0.98 - bob * 0.4);
  ctx.lineTo(0.2, 0.72);
  ctx.lineTo(0.03, 0.7);
  ctx.lineTo(0, 0.8);
  ctx.lineTo(-0.03, 0.7);
  ctx.lineTo(-0.2, 0.72);
  ctx.closePath();
  ctx.fill();
  // torso
  const shY = 1.42 - bob;
  ctx.fillStyle = kit.main;
  ctx.beginPath();
  ctx.moveTo(-0.215, shY);
  ctx.quadraticCurveTo(0, shY + 0.05, 0.215, shY);
  ctx.lineTo(0.17, 1.0 - bob * 0.4);
  ctx.quadraticCurveTo(0, 0.94 - bob * 0.4, -0.17, 1.0 - bob * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = kit.dark;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.moveTo(0.215, shY);
  ctx.lineTo(0.17, 1.0 - bob * 0.4);
  ctx.lineTo(0.07, 0.985 - bob * 0.4);
  ctx.lineTo(0.12, shY + 0.01);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = kit.dark;
  ctx.beginPath();
  ctx.moveTo(-0.06, shY + 0.005);
  ctx.lineTo(0.06, shY + 0.005);
  ctx.lineTo(0, shY - 0.07);
  ctx.closePath();
  ctx.fill();
  // arms
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const ph = phase + (i === 0 ? Math.PI : 0);
    const sw = Math.sin(ph) * amp;
    const sx0 = side * 0.22;
    const sy0 = shY - 0.04;
    const ex = side * (0.3 + 0.03 * amp) - sw * 0.05;
    const ey = 1.12 - bob * 0.6 + Math.abs(sw) * 0.05;
    const hx = side * 0.27 - sw * 0.2;
    const hy = 0.92 + Math.max(0, sw) * 0.16;
    ctx.strokeStyle = skin;
    ctx.lineWidth = 0.082;
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.lineTo(ex, ey);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.strokeStyle = kit.main;
    ctx.lineWidth = 0.115;
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.lineTo(sx0 + (ex - sx0) * 0.55, sy0 + (ey - sy0) * 0.55);
    ctx.stroke();
  }
  // head
  ctx.fillStyle = skin;
  ctx.fillRect(-0.05, 1.4 - bob, 0.1, 0.12);
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(0, 1.62 - bob, 0.122, 0, TWO_PI);
  ctx.fill();
  if (faceCam > -0.25) {
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, 1.595 - bob, 0.106, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(0, 1.615 - bob, 0.11, 0.15, Math.PI - 0.15);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // number
  if (!opts.noNumber && s > 8.5) {
    const fs = clamp(0.42 * s, 7, 15);
    ctx.save();
    ctx.font = `800 ${fs.toFixed(1)}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = kit.num;
    ctx.globalAlpha = 0.92;
    ctx.fillText(String(f.num ?? ''), p[0], p[1] - (1.2 - bob * 0.5) * s);
    ctx.restore();
  }
  // active marker
  if (opts.active) {
    const my = p[1] - 2.1 * s - Math.sin((opts.time || 0) * 5) * 3;
    const ms = clamp(0.1 * s, 5, 12);
    ctx.save();
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = 'rgba(20,14,4,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p[0], my + ms);
    ctx.lineTo(p[0] - ms, my);
    ctx.lineTo(p[0] + ms, my);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  return p;
}

/** Keeper: crouched and wide-armed when ready; a stretched dive drawn along the real hand position. */
function drawKeeper(ctx, cam, k) {
  const p = pr(cam, k.x, 0, k.z);
  if (!p) return;
  const s = p[2];
  if (s < 3) return;
  if (p[0] < -200 || p[0] > cam.w + 200 || p[1] < -140 || p[1] > cam.h + 180) return;
  const team = k.team || 0;
  const kit = kitOf(team, true);
  const skin = PALETTE.skin[(team * 2 + 4) % PALETTE.skin.length];
  let u = 0;
  if (k.state === 'dive') {
    const t = k.dur > 0 ? clamp(k.t / k.dur, 0, 1) : 1;
    u = 1 - (1 - t) * (1 - t);
  } else if (k.state === 'down') u = 1;
  else if (k.state === 'recover') {
    const t = k.dur > 0 ? clamp(k.t / k.dur, 0, 1) : 1;
    u = 1 - t;
  }
  if (u < 0.07) {
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.scale(s, -s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const t = k.anim || 0;
    const sway = Math.sin(t * 2.2) * 0.035;
    const dip = Math.max(0, Math.sin(t * 4.4)) * 0.02;
    for (const side of [-1, 1]) {
      ctx.strokeStyle = skin;
      ctx.lineWidth = 0.13;
      ctx.beginPath();
      ctx.moveTo(side * 0.12, 0.74 - dip);
      ctx.lineTo(side * 0.3, 0.4);
      ctx.stroke();
      ctx.strokeStyle = kit.socks;
      ctx.lineWidth = 0.115;
      ctx.beginPath();
      ctx.moveTo(side * 0.3, 0.4);
      ctx.lineTo(side * 0.17, 0.06);
      ctx.stroke();
      ctx.fillStyle = '#0c0f15';
      ctx.beginPath();
      ctx.ellipse(side * 0.2, 0.045, 0.1, 0.05, 0, 0, TWO_PI);
      ctx.fill();
    }
    ctx.fillStyle = kit.shorts;
    ctx.beginPath();
    ctx.moveTo(-0.2, 0.86 - dip);
    ctx.lineTo(0.2, 0.86 - dip);
    ctx.lineTo(0.24, 0.62);
    ctx.lineTo(0.04, 0.6);
    ctx.lineTo(0, 0.68);
    ctx.lineTo(-0.04, 0.6);
    ctx.lineTo(-0.24, 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = kit.main;
    ctx.beginPath();
    ctx.moveTo(-0.24, 1.32 - dip);
    ctx.quadraticCurveTo(0, 1.38 - dip, 0.24, 1.32 - dip);
    ctx.lineTo(0.19, 0.9 - dip);
    ctx.quadraticCurveTo(0, 0.84 - dip, -0.19, 0.9 - dip);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = kit.dark;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(0.24, 1.32 - dip);
    ctx.lineTo(0.19, 0.9 - dip);
    ctx.lineTo(0.08, 0.88 - dip);
    ctx.lineTo(0.13, 1.3 - dip);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    for (const side of [-1, 1]) {
      ctx.strokeStyle = kit.main;
      ctx.lineWidth = 0.11;
      ctx.beginPath();
      ctx.moveTo(side * 0.22, 1.26 - dip);
      ctx.lineTo(side * 0.4, 1.02 + sway * side - dip);
      ctx.stroke();
      ctx.strokeStyle = skin;
      ctx.lineWidth = 0.075;
      ctx.beginPath();
      ctx.moveTo(side * 0.4, 1.02 + sway * side - dip);
      ctx.lineTo(side * 0.46, 0.84 + sway * side - dip);
      ctx.stroke();
      ctx.fillStyle = PALETTE.glove;
      ctx.beginPath();
      ctx.arc(side * 0.47, 0.81 + sway * side - dip, 0.09, 0, TWO_PI);
      ctx.fill();
    }
    ctx.fillStyle = '#18120e';
    ctx.beginPath();
    ctx.arc(0, 1.52 - dip, 0.12, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, 1.495 - dip, 0.104, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#18120e';
    ctx.beginPath();
    ctx.arc(0, 1.52 - dip, 0.108, 0.12, Math.PI - 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
  // airborne or lying: follow the physics hand
  const hand = keeperHand(k);
  const hx = lerp(k.x, hand.x, Math.min(1, u * 1.4));
  const hy = lerp(0.82, hand.y, Math.min(1, u * 1.6));
  const Hs = pr(cam, hx, hy, k.z);
  const Fs = pr(cam, k.x, 0.03, k.z);
  const Cs = pr(cam, k.x + (hx - k.x) * 0.45, 0.26 + hy * 0.38, k.z);
  if (!Hs || !Fs || !Cs) return;
  const upward = -Math.abs(Math.sin(k.side || 1)) * 0.06 * s;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // legs trailing
  ctx.strokeStyle = '#1d2330';
  ctx.lineWidth = 0.2 * s;
  ctx.beginPath();
  ctx.moveTo(Fs[0], Fs[1]);
  ctx.lineTo(Cs[0], Cs[1]);
  ctx.stroke();
  ctx.strokeStyle = kit.socks;
  ctx.lineWidth = 0.1 * s;
  ctx.beginPath();
  ctx.moveTo(Fs[0], Fs[1]);
  ctx.lineTo(lerp(Fs[0], Cs[0], 0.42), lerp(Fs[1], Cs[1], 0.42));
  ctx.stroke();
  // torso
  ctx.strokeStyle = kit.main;
  ctx.lineWidth = 0.37 * s;
  ctx.beginPath();
  ctx.moveTo(Cs[0], Cs[1]);
  ctx.lineTo(Hs[0], Hs[1]);
  ctx.stroke();
  ctx.strokeStyle = kit.dark;
  ctx.lineWidth = 0.1 * s;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(lerp(Cs[0], Hs[0], 0.15), lerp(Cs[1], Hs[1], 0.15) + 0.13 * s);
  ctx.lineTo(lerp(Cs[0], Hs[0], 0.8), lerp(Cs[1], Hs[1], 0.8) + 0.13 * s);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // gloves
  ctx.fillStyle = PALETTE.glove;
  ctx.beginPath();
  ctx.arc(Hs[0], Hs[1], 0.16 * s, 0, TWO_PI);
  ctx.fill();
  ctx.strokeStyle = 'rgba(25,35,50,0.55)';
  ctx.lineWidth = Math.max(1, 0.022 * s);
  ctx.stroke();
  // head
  const hxp = lerp(Hs[0], Cs[0], 0.3);
  const hyp = lerp(Hs[1], Cs[1], 0.3) + upward * 0.5;
  ctx.fillStyle = '#18120e';
  ctx.beginPath();
  ctx.arc(hxp, hyp, 0.13 * s, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(lerp(hxp, Cs[0], 0.25), lerp(hyp, Cs[1], 0.25), 0.105 * s, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
  void p;
}

/** Steel poles holding the fence up. */
function drawFencePosts(ctx, cam, x1, z1, x2, z2, h, count) {
  ctx.lineCap = 'round';
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const x = lerp(x1, x2, u);
    const z = lerp(z1, z2, u);
    const a = pr(cam, x, 0, z);
    const b = pr(cam, x, h, z);
    if (!a || !b) continue;
    const end = i === 0 || i === count;
    ctx.strokeStyle = end ? '#0b1320' : '#101a2a';
    ctx.lineWidth = clamp((end ? 0.15 : 0.085) * a[2], 1.2, 7);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,175,205,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
}

function drawAimOverlay(ctx, W, H, st, env) {
  const cam = env.cam;
  const aim = env.aim;
  if (aim.traj && aim.traj.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    let started = false;
    for (const q of aim.traj) {
      const p = pr(cam, q[0], q[1], q[2]);
      if (!p) {
        started = false;
        continue;
      }
      if (!started) {
        ctx.moveTo(p[0], p[1]);
        started = true;
      } else {
        ctx.lineTo(p[0], p[1]);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  if (aim.straight && Math.abs(aim.curve) > 0.08) {
    const p = pr(cam, aim.straight[0], aim.straight[1], -PITCH.halfL);
    if (p) {
      ctx.save();
      ctx.strokeStyle = 'rgba(205,220,240,0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(p[0], p[1], 11, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    }
  }
  const p = pr(cam, aim.tx, aim.ty, -PITCH.halfL);
  if (p) {
    const R = clamp(H * 0.024, 12, 26) * (1.12 - 0.18 * (aim.power || 0));
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.strokeStyle = aim.valid === false ? 'rgba(255,255,255,0.5)' : 'rgba(255,208,84,0.95)';
    ctx.lineWidth = clamp(H * 0.0035, 1.6, 3);
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TWO_PI);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.moveTo(Math.cos(a) * (R + 3), Math.sin(a) * (R + 3));
      ctx.lineTo(Math.cos(a) * (R + 9), Math.sin(a) * (R + 9));
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,224,130,0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, clamp(R * 0.16, 2, 4), 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
  if (aim.charging && st.ball) {
    const bp = pr(cam, st.ball.x, st.ball.y, st.ball.z);
    if (bp) {
      const R = clamp(0.34 * bp[2], 22, 78);
      const pw = clamp(aim.power || 0, 0, 1);
      ctx.save();
      ctx.lineWidth = clamp(R * 0.12, 3, 7);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(bp[0], bp[1], R, 0, TWO_PI);
      ctx.stroke();
      ctx.strokeStyle = pw > 0.82 ? '#ff5a3a' : '#ffd24a';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(bp[0], bp[1], R, -Math.PI / 2, -Math.PI / 2 + TWO_PI * pw);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Draw one frame of the pitch world. `st` carries the ball, two outfield arrays and two
 * keepers (either live engine state or a replay snapshot). `env` adds camera, art and overlays.
 */
function drawScene(ctx, W, H, st, env) {
  const cam = env.cam;
  const art = env.art;
  const time = env.time;
  drawBackdrop(ctx, W, H, cam, art);
  drawMasts(ctx, cam, art, time);
  const cx = PITCH.cageX, cz = PITCH.cageZ, ch = PITCH.cageH;
  const bg = [];
  if (cam.z > -cz + 1.2) bg.push([-cx, -cz, cx, -cz, 0.2, 11]);
  if (cam.z < cz - 0.6) bg.push([-cx, cz, cx, cz, 0.17, 11]);
  if (cam.x > -cx + 0.6) bg.push([-cx, -cz, -cx, cz, 0.16, 11]);
  if (cam.x < cx - 0.6) bg.push([cx, -cz, cx, cz, 0.16, 11]);
  for (const w of bg) {
    drawFence(ctx, cam, w[0], w[1], w[2], w[3], ch, w[4]);
    drawFencePosts(ctx, cam, w[0], w[1], w[2], w[3], ch, w[5]);
  }
  drawTurf(ctx, cam, art);
  drawGoal(ctx, cam, 1, env.targetSide === 1);
  drawGoal(ctx, cam, -1, env.targetSide !== 1);
  drawLightCones(ctx, cam, art, time);
  drawMist(ctx, cam, art, time);

  const figs = [];
  for (let t = 0; t < 2; t++) {
    for (const p of st.players[t]) {
      const pp = pr(cam, p.x, 0, p.z);
      if (pp) figs.push({ s: pp[2], kind: 'p', o: p });
    }
    const g = st.gk[t];
    if (g) {
      const pp = pr(cam, g.x, 0, g.z);
      if (pp) figs.push({ s: pp[2], kind: 'g', o: g });
    }
  }
  figs.sort((a, b) => a.s - b.s);
  for (const f of figs) drawShadow(ctx, cam, art, f.o.x, f.o.z, f.kind === 'g' ? 0.5 : 0.46, 0.55);
  if (st.human && st.active >= 0) {
    const a = st.players[0].find((p) => p.idx === st.active);
    if (a) {
      const pp = pr(cam, a.x, 0.03, a.z);
      if (pp) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,209,74,0.78)';
        ctx.lineWidth = clamp(0.065 * pp[2], 1.5, 4);
        ctx.beginPath();
        ctx.ellipse(pp[0], pp[1], 0.64 * pp[2], 0.27 * pp[2], 0, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  for (const f of figs) {
    if (f.kind === 'p') drawFigure(ctx, cam, f.o, { active: st.human && f.o.team === 0 && f.o.idx === st.active, time });
    else drawKeeper(ctx, cam, f.o);
  }
  if (env.trail) {
    for (const tp of env.trail) {
      const pp = pr(cam, tp.x, tp.y, tp.z);
      if (!pp) continue;
      ctx.fillStyle = `rgba(238,246,255,${(0.22 * tp.a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pp[0], pp[1], Math.max(1.4, 0.07 * pp[2] * tp.a), 0, TWO_PI);
      ctx.fill();
    }
  }
  if (st.ball) drawBall(ctx, cam, art, st.ball, env.roll || 0);
  // near fence in the foreground when the camera sits behind it
  if (cam.z > cz + 0.2) {
    drawFence(ctx, cam, -cx, cz, cx, cz, ch, 0.11);
  }
  if (env.aim) drawAimOverlay(ctx, W, H, st, env);
}

function camAim(W, H) {
  const aspect = W / H;
  const zoom = clamp(0.92 / aspect, 1, 1.9);
  return makeCam([0, 2.35 + 0.45 * (zoom - 1), -9 + 4.9 * zoom], [0, 0.98, -PITCH.halfL], 44, W, H);
}

function camSave(W, H) {
  const aspect = W / H;
  const fov = 44 * clamp(Math.sqrt(1.42 / aspect), 0.95, 1.72);
  return makeCam([0, 2.35, -21.5], [0, 0.42, -14.0], fov, W, H);
}

function camMatch(W, H, sx, sy, sz, tx, tz) {
  const aspect = W / H;
  const fit = clamp(0.8 / aspect, 1, 1.45);
  return makeCam([sx, sy * fit, sz * fit], [tx, 0, tz], 46, W, H);
}

function camReplay(W, H, ball, u, mode) {
  if (mode === 'penalties') {
    return makeCam(
      [lerp(0, 3.3, u), lerp(2.55, 2.05, u), lerp(-4.6, -12.9, u)],
      [clamp(ball.x * 0.35, -1.3, 1.3), 0.85, lerp(-15.7, -17.5, u)],
      46, W, H
    );
  }
  const bz = ball.z;
  const side = Math.sin(u * 2.4 - 0.3) * 7.4;
  const cz2 = clamp(bz * 0.5 + 10.5, 1, 20.5);
  const lookZ = clamp(bz * 0.78, -15.5, 15.5);
  return makeCam([side, 5.8 - 1.3 * u, cz2], [clamp(ball.x * 0.5, -6, 6), 0.7, lookZ], 50, W, H);
}

/** Build the tiny pseudo-state for a penalty kick so drawScene can render it. */
function penaltyState(kind, ball, gk, shooter, kicker, rngSeed) {
  const st = { ball, players: [[], []], gk: [null, null], active: -1, human: false };
  if (kind === 'shoot') {
    if (shooter) st.players[0].push(shooter);
    st.gk[1] = gk;
  } else {
    if (kicker) st.players[1].push(kicker);
    st.gk[0] = gk;
  }
  void rngSeed;
  return st;
}

/* ------------------------------------------------------------------ */
/* Interactive layer: DOM, input, the two game modes                   */
/* ------------------------------------------------------------------ */

const FONT = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

const UI_TEMPLATE = `
<div class="mp-wrap">
  <canvas class="mp-canvas" aria-label="Five-a-side pitch at night"></canvas>
  <div class="mp-vignette"></div>
  <div class="mp-hud">
    <div class="mp-board">
      <div class="mp-side mp-side-home"><span class="mp-dot mp-dot-home"></span><span class="mp-name">Oranges</span></div>
      <div class="mp-score"><b data-you>0</b><i>–</i><b data-them>0</b></div>
      <div class="mp-side mp-side-away"><span class="mp-name">Blues</span><span class="mp-dot mp-dot-away"></span></div>
    </div>
    <div class="mp-clock" data-clock>3:00</div>
  </div>
  <div class="mp-pips" data-pips></div>
  <div class="mp-banner" data-banner><div class="mp-banner-main" data-banner-main></div><div class="mp-banner-sub" data-banner-sub></div></div>
  <div class="mp-flash" data-flash></div>
  <div class="mp-power" data-power><span class="mp-power-label">Power</span><div class="mp-power-track"><div class="mp-power-fill" data-power-fill></div></div></div>
  <div class="mp-stamina" data-stamina><span class="mp-stamina-label">Stamina</span><div class="mp-stamina-track"><div class="mp-stamina-fill" data-stamina-fill></div></div></div>
  <div class="mp-hint" data-hint></div>
  <button type="button" tabindex="-1" class="mp-stop" data-act="pause">Pause</button>
  <div class="mp-touch" data-touch>
    <button type="button" tabindex="-1" class="mp-btn mp-btn-kick" data-btn="kick">Kick</button>
    <button type="button" tabindex="-1" class="mp-btn mp-btn-run" data-btn="run">Run</button>
    <button type="button" tabindex="-1" class="mp-btn mp-btn-switch" data-btn="switch">Switch</button>
  </div>
  <div class="mp-overlay" data-pause hidden>
    <div class="mp-card">
      <div class="mp-card-kicker">Five-a-side, behind the park</div>
      <h2 class="mp-card-title" data-pause-title>Paused</h2>
      <p class="mp-card-text" data-pause-text></p>
      <div class="mp-card-actions" data-pause-actions>
        <button type="button" tabindex="-1" class="mp-btn-cta mp-primary" data-act="resume">Keep playing</button>
        <button type="button" tabindex="-1" class="mp-btn-cta" data-act="leave">Leave the pitch</button>
        <button type="button" tabindex="-1" class="mp-btn-cta mp-primary" data-act="stay" hidden>Stay</button>
        <button type="button" tabindex="-1" class="mp-btn-cta mp-danger" data-act="forfeit" hidden>Forfeit and leave</button>
      </div>
    </div>
  </div>
  <div class="mp-overlay" data-result hidden>
    <div class="mp-card mp-card-result">
      <div class="mp-card-kicker" data-result-kicker>Full time</div>
      <h2 class="mp-card-title" data-result-title></h2>
      <p class="mp-card-text" data-result-text></p>
      <div class="mp-card-actions"><button type="button" tabindex="-1" class="mp-btn-cta mp-primary" data-act="done">Back to the pitch</button></div>
    </div>
  </div>
</div>`;

const MOVE_X_AXES = ['moveX', 'move_x', 'leftX', 'lx', 'stickX', 'x'];
const MOVE_Y_AXES = ['moveY', 'move_y', 'leftY', 'ly', 'stickY', 'y'];
const AIM_X_AXES = ['aimX', 'lookX', 'rightX', 'rx', 'right_x'];
const AIM_Y_AXES = ['aimY', 'lookY', 'rightY', 'ry', 'right_y'];

let corePromise = null;
function loadCore() {
  if (!corePromise) corePromise = import('../core/g.js');
  return corePromise;
}

/** DOM + tiny cached setters shared by both modes. */
function buildUI(layer, mode) {
  layer.innerHTML = UI_TEMPLATE;
  layer.classList.add('mp-live', `mp-mode-${mode}`);
  const q = (sel) => layer.querySelector(sel);
  const el = {
    canvas: q('.mp-canvas'),
    you: q('[data-you]'),
    them: q('[data-them]'),
    clock: q('[data-clock]'),
    pips: q('[data-pips]'),
    banner: q('[data-banner]'),
    bannerMain: q('[data-banner-main]'),
    bannerSub: q('[data-banner-sub]'),
    flash: q('[data-flash]'),
    power: q('[data-power]'),
    powerFill: q('[data-power-fill]'),
    stamina: q('[data-stamina]'),
    staminaFill: q('[data-stamina-fill]'),
    hint: q('[data-hint]'),
    touch: q('[data-touch]'),
    pause: q('[data-pause]'),
    pauseTitle: q('[data-pause-title]'),
    pauseText: q('[data-pause-text]'),
    acts: {
      resume: q('[data-act="resume"]'),
      leave: q('[data-act="leave"]'),
      stay: q('[data-act="stay"]'),
      forfeit: q('[data-act="forfeit"]'),
    },
    result: q('[data-result]'),
    resultKicker: q('[data-result-kicker]'),
    resultTitle: q('[data-result-title]'),
    resultText: q('[data-result-text]'),
    done: q('[data-act="done"]'),
    btns: {
      kick: q('[data-btn="kick"]'),
      run: q('[data-btn="run"]'),
      switch: q('[data-btn="switch"]'),
    },
  };
  const cache = {};
  const setText = (node, key, text) => {
    if (cache[key] !== text) {
      cache[key] = text;
      node.textContent = text;
    }
  };
  const api = {
    el,
    text: setText,
    score(you, them) {
      setText(el.you, 'you', String(you));
      setText(el.them, 'them', String(them));
    },
    clock(text) {
      setText(el.clock, 'clock', text);
    },
    hint(text) {
      setText(el.hint, 'hint', text);
    },
    show(flag) {
      if (cache.powerOn !== flag) {
        cache.powerOn = flag;
        el.power.classList.toggle('mp-show', flag);
      }
    },
    power(v) {
      const q2 = Math.round(clamp(v, 0, 1) * 100) / 100;
      if (cache.power !== q2) {
        cache.power = q2;
        el.powerFill.style.transform = `scaleX(${q2})`;
        el.powerFill.classList.toggle('mp-hot', q2 > 0.82);
      }
    },
    stamina(v) {
      const q2 = Math.round(clamp(v, 0, 1) * 50) / 50;
      if (cache.stamina !== q2) {
        cache.stamina = q2;
        el.staminaFill.style.transform = `scaleX(${q2})`;
        el.staminaFill.classList.toggle('mp-low', q2 < 0.25);
      }
    },
    banner(main, sub, tone) {
      el.bannerMain.textContent = main;
      el.bannerSub.textContent = sub || '';
      el.banner.className = `mp-banner mp-show${tone ? ` mp-${tone}` : ''}`;
    },
    hideBanner() {
      el.banner.className = 'mp-banner';
    },
    flash(text, tone) {
      setText(el.flash, 'flash', text || '');
      el.flash.className = `mp-flash${text ? ' mp-show' : ''}${tone ? ` mp-${tone}` : ''}`;
    },
    pips(so) {
      const key = `${so.youPips.join('')}|${so.themPips.join('')}|${so.round}`;
      if (cache.pips === key) return;
      cache.pips = key;
      const row = (arr, cls) => {
        let h = '';
        const total = Math.max(5, arr.length + (arr.length < 5 ? 0 : 0));
        for (let i = 0; i < Math.max(5, arr.length); i++) {
          const v = arr[i] || 0;
          const mark = v === 1 ? 'mp-goal' : v === -1 ? 'mp-miss' : i === arr.length ? 'mp-live' : '';
          h += `<span class="mp-pip ${cls} ${mark}"></span>`;
        }
        return h;
      };
      el.pips.innerHTML = `<div class="mp-pip-row">${row(so.youPips, 'mp-pip-you')}</div><div class="mp-pip-row">${row(so.themPips, 'mp-pip-them')}</div>`;
    },
  };
  return api;
}

export default {
  id: 'penalties',
  title: 'Floodlit Five-a-Side',
  async play(opts = {}) {
    const core = await loadCore();
    const G = core.G;
    const money = core.money || ((v) => `${v} TL`);
    const mode = opts.mode === 'match' ? 'match' : 'penalties';
    const stake = Math.max(0, Number(opts.stake) || 0);
    const difficulty = clamp(Number(opts.difficulty) || 1, 0.5, 1.8);
    const opponent = String(opts.opponent || 'Rıfat');
    const layer = G.ui.layer('mini mini-penalties');
    const ui = buildUI(layer, mode);
    const art = makeArt();
    const canvas = ui.el.canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      try {
        layer.remove?.();
      } catch (e) {
        /* nothing more to clean */
      }
      return { won: false, score: { home: 0, away: 0 } };
    }
    const view = { w: 390, h: 700, dpr: 1 };
    const cleanupFns = [];
    const on = (target, type, fn, o) => {
      target.addEventListener(type, fn, o);
      cleanupFns.push(() => target.removeEventListener(type, fn, o));
    };
    function resize() {
      const r = layer.getBoundingClientRect();
      const w = Math.max(300, Math.round(r.width || window.innerWidth || 390));
      const h = Math.max(320, Math.round(r.height || window.innerHeight || 700));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2400000 / (w * h))));
      view.w = w;
      view.h = h;
      view.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    resize();
    on(window, 'resize', resize);

    const rawDown = (a) => {
      try {
        return !!(G.input && G.input.down && G.input.down(a));
      } catch (e) {
        return false;
      }
    };
    const rawHit = (a) => {
      try {
        return !!(G.input && G.input.hit && G.input.hit(a));
      } catch (e) {
        return false;
      }
    };
    const rawAxis = (names) => {
      try {
        if (G.input && G.input.axis) {
          for (const n of names) {
            const v = G.input.axis(n);
            if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) > 0.04) return clamp(v, -1, 1);
          }
        }
      } catch (e) {
        return 0;
      }
      return 0;
    };

    const hooks = {
      kickDown() {},
      kickUp() {},
      runDown() {},
      runUp() {},
      switchTap() {},
      pointerDown() {},
      pointerMove() {},
      pointerUp() {},
      pointerCancel() {},
      reset() {},
    };

    return new Promise((resolve) => {
      let raf = 0;
      let last = 0;
      let tGame = 0;
      let ended = false;
      let paused = false;
      let pauseMode = 'menu';
      let pauseSel = 0;
      let resultShown = false;
      let resultT = 0;
      let resultConfirm = null;
      let bannerT = 0;
      let flashT = 0;
      let getScore = () => ({ home: 0, away: 0 });
      let resetClock = () => {};

      function cleanup() {
        for (const fn of cleanupFns) {
          try {
            fn();
          } catch (e) {
            /* listener already gone */
          }
        }
        cleanupFns.length = 0;
      }

      function finish(result, leftEarly) {
        if (ended) return;
        ended = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        cleanup();
        try {
          layer.remove?.();
        } catch (e) {
          /* the layer may already be detached */
        }
        resolve(leftEarly ? { ...result, left: true } : result);
      }

      function finishForfeit() {
        finish({ won: false, score: getScore() }, true);
      }

      function pauseList() {
        return pauseMode === 'confirm' ? ['stay', 'forfeit'] : ['resume', 'leave'];
      }

      function syncPause() {
        const el = ui.el;
        el.pause.hidden = !paused;
        if (!paused) return;
        const confirm = pauseMode === 'confirm';
        el.pauseTitle.textContent = confirm ? 'Leave and forfeit?' : 'Paused';
        el.pauseText.textContent = confirm
          ? `Walking away now hands over your ${money(stake)} stake. The pitch keeps it.`
          : stake > 0
            ? `Your ${money(stake)} stake is on the line. Leaving now forfeits it.`
            : 'Take your time. The floodlights are not going anywhere.';
        el.acts.resume.hidden = confirm;
        el.acts.leave.hidden = confirm;
        el.acts.stay.hidden = !confirm;
        el.acts.forfeit.hidden = !confirm;
        const list = pauseList();
        for (const k of ['resume', 'leave', 'stay', 'forfeit']) {
          el.acts[k].classList.toggle('mp-sel', !el.acts[k].hidden && list.indexOf(k) === pauseSel);
        }
      }

      function openPause() {
        if (ended || paused || resultShown) return;
        paused = true;
        pauseMode = 'menu';
        pauseSel = 0;
        hooks.reset();
        syncPause();
      }

      function closePause() {
        paused = false;
        pauseMode = 'menu';
        syncPause();
        resetClock();
      }

      function pauseActivate(act) {
        if (act === 'resume') closePause();
        else if (act === 'leave') {
          if (stake > 0) {
            pauseMode = 'confirm';
            pauseSel = 0;
            syncPause();
          } else {
            finishForfeit();
          }
        } else if (act === 'stay') {
          pauseMode = 'menu';
          pauseSel = 0;
          syncPause();
        } else if (act === 'forfeit') {
          finishForfeit();
        }
      }

      function confirmResult() {
        if (!resultShown || !resultConfirm) return;
        const fn = resultConfirm;
        resultConfirm = null;
        fn();
      }

      function showResult({ kicker, title, text, tone, onDone }) {
        resultShown = true;
        resultT = 0;
        paused = false;
        ui.el.pause.hidden = true;
        ui.el.result.hidden = false;
        ui.el.resultKicker.textContent = kicker;
        ui.el.resultTitle.textContent = title;
        ui.el.resultText.textContent = text;
        const card = ui.el.result.querySelector('.mp-card');
        card.classList.toggle('mp-win', tone === 'win');
        card.classList.toggle('mp-loss', tone === 'lose');
        ui.show(false);
        ui.hideBanner();
        ui.flash('');
        ui.el.stamina.classList.remove('mp-show');
        ui.el.touch.classList.remove('mp-show');
        resultConfirm = onDone;
      }

      function banner(main, sub, tone, secs) {
        ui.banner(main, sub, tone);
        bannerT = secs || 1.8;
      }

      function flash(text, tone) {
        ui.flash(text, tone);
        flashT = text ? 1.2 : 0;
      }

      function setHint(text) {
        ui.hint(text);
      }

      function bindHoldButton(node, downFn, upFn) {
        if (!node) return;
        const down = (e) => {
          e.preventDefault();
          e.stopPropagation();
          try {
            node.setPointerCapture(e.pointerId);
          } catch (err) {
            /* older browsers */
          }
          downFn(e);
        };
        const up = (e) => {
          e.preventDefault();
          upFn(e);
        };
        on(node, 'pointerdown', down);
        on(node, 'pointerup', up);
        on(node, 'pointercancel', up);
        on(node, 'lostpointercapture', up);
      }
      bindHoldButton(ui.el.btns.run, () => hooks.runDown(), () => hooks.runUp());
      bindHoldButton(ui.el.btns.kick, () => hooks.kickDown(), () => hooks.kickUp());
      bindHoldButton(ui.el.btns.switch, (e) => {
        e.preventDefault();
        hooks.switchTap();
      }, () => {});

      on(canvas, 'pointerdown', (e) => {
        if (ended || paused || resultShown) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* not fatal */
        }
        const r = canvas.getBoundingClientRect();
        hooks.pointerDown(
          (e.clientX - r.left) * (view.w / (r.width || 1)),
          (e.clientY - r.top) * (view.h / (r.height || 1)),
          e.pointerId
        );
      });
      on(canvas, 'pointermove', (e) => {
        if (ended) return;
        const r = canvas.getBoundingClientRect();
        hooks.pointerMove(
          (e.clientX - r.left) * (view.w / (r.width || 1)),
          (e.clientY - r.top) * (view.h / (r.height || 1)),
          e.pointerId
        );
      });
      on(canvas, 'pointerup', (e) => {
        if (ended) return;
        const r = canvas.getBoundingClientRect();
        hooks.pointerUp(
          (e.clientX - r.left) * (view.w / (r.width || 1)),
          (e.clientY - r.top) * (view.h / (r.height || 1)),
          e.pointerId
        );
      });
      on(canvas, 'pointercancel', (e) => {
        if (ended) return;
        hooks.pointerCancel(e.pointerId);
      });
      on(window, 'blur', () => hooks.reset());
      on(document, 'visibilitychange', () => {
        if (document.hidden) {
          hooks.reset();
          if (!paused && !resultShown && !ended) openPause();
        }
        last = 0;
      });
      on(layer, 'click', (e) => {
        const t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
        if (!t) return;
        e.preventDefault();
        const act = t.getAttribute('data-act');
        if (act === 'pause') {
          openPause();
        } else if (act === 'done') {
          if (resultShown) confirmResult();
        } else if (paused) {
          pauseActivate(act);
        }
      });
      on(canvas, 'contextmenu', (e) => e.preventDefault());

      let update = () => {};
      let render = () => {};

      const HIT_ACTIONS = ['pause', 'cancel', 'ok', 'enter', 'attack', 'left', 'right', 'up', 'down', 'forward', 'back', 'crouch', 'block', 'switch', 'camera'];
      const hitPrev = {};
      const hitFrame = {};
      // Sample every action once per frame and keep only fresh presses, so a slow
      // G.input refresh can never fire the same press twice.
      function sampleHits() {
        for (const a of HIT_ACTIONS) {
          const v = rawHit(a);
          hitFrame[a] = v && !hitPrev[a];
          hitPrev[a] = v;
        }
      }
      const press = (a) => !!hitFrame[a];
      let sizeCheck = 0;

      function frame(now) {
        if (ended) return;
        raf = requestAnimationFrame(frame);
        let dt = last ? (now - last) / 1000 : 0;
        last = now;
        if (!(dt > 0)) dt = 0;
        if (dt > 0.05) dt = 0.05;
        sampleHits();
        if (++sizeCheck % 20 === 0) {
          const rr = layer.getBoundingClientRect();
          if (rr.width > 0 && (Math.abs(rr.width - view.w) > 1.5 || Math.abs(rr.height - view.h) > 1.5)) resize();
        }
        const hits = {
          pause: press('pause'),
          cancel: press('cancel'),
          ok: press('ok') || press('enter'),
          attack: press('attack'),
        };
        if (resultShown) {
          resultT += dt;
          if (resultT > 0.45 && (hits.ok || hits.attack || hits.cancel || hits.pause)) confirmResult();
          if (!ended) render(0);
          return;
        }
        if (hits.pause) {
          if (paused) {
            if (pauseMode === 'confirm') {
              pauseMode = 'menu';
              pauseSel = 0;
              syncPause();
            } else {
              closePause();
            }
          } else {
            openPause();
          }
        } else if (paused) {
          const list = pauseList();
          if (press('left') || press('up')) {
            pauseSel = (pauseSel + list.length - 1) % list.length;
            syncPause();
          }
          if (press('right') || press('down')) {
            pauseSel = (pauseSel + 1) % list.length;
            syncPause();
          }
          if (hits.ok || hits.attack) {
            pauseActivate(list[pauseSel]);
          } else if (hits.cancel) {
            if (pauseMode === 'confirm') {
              pauseMode = 'menu';
              pauseSel = 0;
              syncPause();
            } else {
              pauseActivate('leave');
            }
          }
        } else if (hits.cancel) {
          openPause();
          if (paused && stake > 0) {
            pauseMode = 'confirm';
            pauseSel = 0;
            syncPause();
          }
        }
        if (!paused && !ended) {
          tGame += dt;
          update(dt, hits);
          if (bannerT > 0) {
            bannerT -= dt;
            if (bannerT <= 0 && !resultShown) ui.hideBanner();
          }
          if (flashT > 0) {
            flashT -= dt;
            if (flashT <= 0) ui.flash('');
          }
        }
        if (!ended) render(dt);
      }

      let pen = null;
      function penSnapshot() {
        const g = pen.gk;
        return {
          ball: { x: pen.ball.x, y: pen.ball.y, z: pen.ball.z, vx: pen.ball.vx, vy: pen.ball.vy, vz: pen.ball.vz, inNet: pen.ball.inNet },
          gk: { team: g.team, x: g.x, z: g.z, state: g.state, t: g.t, dur: g.dur, side: g.side, high: g.high, sx: g.sx, sy: g.sy, tx: g.tx, ty: g.ty, anim: g.anim },
          kind: pen.kickKind,
        };
      }

      function penReplayState(fr) {
        const st = { ball: fr.ball, players: [[], []], gk: [null, null], active: -1, human: false };
        if (fr.kind === 'shoot') {
          st.players[0].push(pen.shooter);
          st.gk[1] = fr.gk;
        } else {
          st.players[1].push(pen.kicker);
          st.gk[0] = fr.gk;
        }
        return st;
      }

      function penOutcomeText(o, kind) {
        if (kind === 'shoot') {
          if (o === 'goal') return ['GOAL!', pen.outcomeSub, 'good'];
          if (o === 'saved') return ['SAVED!', `${opponent}'s keeper got a glove to it.`, 'bad'];
          if (o === 'woodwork') return ['OFF THE WOODWORK!', 'The frame of the goal remains unbeaten.', 'bad'];
          return ['OFF TARGET', 'That ball will be found behind the cages later.', 'bad'];
        }
        if (o === 'goal') return ['GOAL FOR THE BLUES', `${opponent} tucks it away.`, 'bad'];
        if (o === 'saved') return ['SAVED!', 'You got a hand to it.', 'good'];
        if (o === 'woodwork') return ['OFF THE WOODWORK!', 'The post saves you. Buy it a tea.', 'good'];
        return ['MISSED!', 'Wide. You will take that all evening.', 'good'];
      }

      /** One physics step of the ball in flight (shooting or saving). */
      function penFlightStep(h) {
        const b = pen.ball;
        const gk = pen.gk;
        if (gk.pending) {
          gk.pending.t -= h;
          if (gk.pending.t <= 0 && gk.state === 'ready') {
            const d = gk.pending.dec;
            gk.pending = null;
            if (d.onTarget || d.side !== 0) keeperDive(gk, d.side, d.high, d.reach, d.diveDur, d.readX);
          }
        }
        stepKeeper(gk, h);
        pen.flightT += h;
        if (!pen.saved && b.inNet === 0 && keeperCovers(b, gk)) {
          const fast = Math.hypot(b.vx, b.vy, b.vz);
          const toward = -b.vz;
          if (fast < 11 && gk.state === 'ready' && toward > -2) {
            gk.cd = 0.4;
            gk.hold = 0.5;
            b.vx = 0;
            b.vy = 0;
            b.vz = 0;
            b.wx = 0;
            b.wy = 0;
            b.wz = 0;
          } else {
            keeperDeflect(b, gk, pen.rng);
          }
          pen.saved = true;
          pen.outcome = 'saved';
          pen.resultT = 0;
          return;
        }
        const ev = stepBall(b, h);
        if (ev.post) pen.postHit = true;
        if (ev.bar) pen.barHit = true;
        pen.roll += (Math.hypot(b.vx, b.vz) * h) / PITCH.ballR;
        if (ev.goal && !pen.saved) {
          pen.outcome = 'goal';
          pen.resultT = 0;
          return;
        }
        if (pen.outcome === 'saved') {
          pen.resultT += h;
          if (pen.resultT > 1.0) penConcludeFlight();
          return;
        }
        if (!pen.outcome) {
          if (b.inNet === 0 && b.z < -PITCH.halfL - 0.14) {
            pen.outcome = 'miss';
            pen.resultT = 0;
          } else if (pen.flightT > 1.5 || (pen.flightT > 0.3 && b.vz > 0.6 && b.z > -PITCH.halfL + 0.2)) {
            pen.outcome = pen.postHit || pen.barHit ? 'woodwork' : 'miss';
            pen.resultT = 0;
          }
        }
        if (pen.outcome) {
          pen.resultT += h;
          if (pen.outcome === 'goal') {
            if (pen.resultT >= 0.3) penStartReplay();
          } else if (pen.resultT > 0.55) {
            penConcludeFlight();
          }
        }
      }

      function penStartReplay() {
        pen.repl.push(penSnapshot());
        const frames = pen.repl.slice(-110);
        pen.replay = { frames: frames.length ? frames : [penSnapshot()], t: 0, dur: frames.length / 24 + 0.45 };
        pen.phase = 'replay';
        flash('REPLAY', '');
        flashT = Math.max(0.8, pen.replay.dur - 0.15);
        ui.show(false);
        ui.hideBanner();
        pen.repl.length = 0;
      }

      function penConcludeFlight() {
        if (pen.concluded) return;
        pen.concluded = true;
        setHint('');
        const o = pen.outcome || 'miss';
        const kind = pen.kickKind;
        const so = pen.so;
        if (kind === 'shoot') {
          so.youTaken++;
          so.youPips.push(o === 'goal' ? 1 : -1);
          if (o === 'goal') so.you++;
        } else {
          so.themTaken++;
          so.themPips.push(o === 'goal' ? 1 : -1);
          if (o === 'goal') so.them++;
        }
        ui.score(so.you, so.them);
        ui.pips(so);
        const txt = penOutcomeText(o, kind);
        banner(txt[0], txt[1], txt[2], o === 'goal' ? 1.9 : 1.4);
        pen.phase = 'result';
        pen.t = 0;
        pen.resultWait = o === 'goal' ? 1.45 : 1.05;
        pen.replay = null;
      }

      function penDecided() {
        const so = pen.so;
        if (so.youTaken <= 5 && so.themTaken <= 5) {
          const youLeft = Math.max(0, 5 - so.youTaken);
          const themLeft = Math.max(0, 5 - so.themTaken);
          if (so.you > so.them + themLeft) return 'you';
          if (so.them > so.you + youLeft) return 'them';
          return null;
        }
        if (so.youTaken === so.themTaken && so.you !== so.them) return so.you > so.them ? 'you' : 'them';
        return null;
      }

      function penAfterKick() {
        const dec = penDecided();
        if (dec) {
          penFinishShootout(dec);
          return;
        }
        if (pen.kickKind === 'shoot') penStartSave();
        else penNewShoot();
      }

      function penFinishShootout(who) {
        pen.phase = 'end';
        const so = pen.so;
        const won = who === 'you';
        const score = { home: so.you, away: so.them };
        getScore = () => score;
        banner('', '', '', 0);
        ui.hideBanner();
        const title = won ? `You win ${so.you}–${so.them} on penalties` : `${opponent} wins ${so.them}–${so.you} on penalties`;
        const text = won
          ? `The floodlights hum, the cage empties, and ${opponent} is already explaining that the artificial turf was too dry.`
          : `${opponent} punches the air with the quiet dignity of a man who has waited all week for this. There is always the next set of five.`;
        showResult({
          kicker: so.youTaken > 5 || so.themTaken > 5 ? 'Sudden death' : 'Penalty shoot-out',
          title,
          text,
          tone: won ? 'win' : 'lose',
          onDone: () => finish({ won, score: { home: score.home, away: score.away } }),
        });
      }

      function penResetKeeper(k, keepX) {
        if (!keepX) k.x = 0;
        k.z = -PITCH.halfL + 0.38;
        k.vx = 0;
        k.state = 'ready';
        k.t = 0;
        k.dur = 0;
        k.side = 0;
        k.high = false;
        k.sx = k.x;
        k.sy = 0.92;
        k.tx = k.x;
        k.ty = 0.92;
        k.cd = 0;
        k.hold = 0;
        k.pending = null;
        k.lastShot = -1;
        k.hasBall = false;
      }

      function penNewShoot() {
        pen.kickKind = 'shoot';
        pen.phase = 'shoot';
        pen.t = 0;
        pen.acc = 0;
        pen.charging = false;
        pen.chargeKey = false;
        pen.chargePtr = false;
        pen.chargeT = 0;
        pen.power = 0;
        pen.curve = 0;
        pen.aimVx = 0;
        pen.ptrAimVx = 0;
        pen.concluded = false;
        pen.saved = false;
        pen.outcome = '';
        pen.flightT = 0;
        pen.resultT = 0;
        pen.postHit = false;
        pen.barHit = false;
        pen.replay = null;
        pen.repl.length = 0;
        pen.recAcc = 0;
        pen.committed = false;
        pen.aiShotDone = false;
        Object.assign(pen.ball, makeBall(0, PITCH.ballR, PITCH.spotZ));
        pen.shooter.x = -0.72;
        pen.shooter.z = -8.22;
        pen.shooter.heading = Math.atan2(0.72, -9.78);
        pen.shooter.kickT = -1;
        pen.shooter.anim = 0;
        penResetKeeper(pen.gkAI, false);
        pen.gk = pen.gkAI;
        ui.clock(pen.so.youTaken >= 5 && pen.so.themTaken >= 5 ? 'Sudden death' : 'Best of five');
        ui.pips(pen.so);
        ui.show(false);
        ui.power(0);
        ui.hideBanner();
        ui.flash('');
        setHint('Aim with the mouse or finger (arrows / stick work too). Hold to power up, and swerve as you let go to bend it.');
      }

      function penStartSave() {
        pen.kickKind = 'save';
        pen.phase = 'saveSet';
        pen.t = 0;
        pen.acc = 0;
        pen.charging = false;
        pen.chargeKey = false;
        pen.chargePtr = false;
        pen.power = 0;
        pen.curve = 0;
        pen.concluded = false;
        pen.saved = false;
        pen.outcome = '';
        pen.flightT = 0;
        pen.resultT = 0;
        pen.postHit = false;
        pen.barHit = false;
        pen.replay = null;
        pen.repl.length = 0;
        pen.recAcc = 0;
        pen.committed = false;
        pen.aiShotDone = false;
        pen.kickerDown = false;
        Object.assign(pen.ball, makeBall(0, PITCH.ballR, PITCH.spotZ));
        pen.kicker.x = -0.78;
        pen.kicker.z = -8.12;
        pen.kicker.heading = Math.atan2(0.44, -0.93);
        pen.kicker.kickT = -1;
        pen.kicker.anim = 0;
        penResetKeeper(pen.gkHuman, false);
        pen.gk = pen.gkHuman;
        ui.clock(pen.so.youTaken >= 5 && pen.so.themTaken >= 5 ? 'Sudden death' : 'Best of five');
        ui.pips(pen.so);
        ui.show(false);
        ui.hideBanner();
        penHint = `Watch ${opponent}: move to narrow the angle, then dive as he strikes. Click or tap the side of the goal (top half = high), or press Left / Right / Up.`;
        setHint(penHint);
        flash(`You're in goal — ${opponent} steps up`, '');
      }

      let penHint = '';

      function penAIPlan() {
        const rng = pen.rng;
        const side = rng() < 0.5 ? -1 : 1;
        let tx = side * (0.48 + rng() * 0.7);
        let ty = rng() < 0.34 ? 1.05 + rng() * 0.55 : 0.14 + rng() * 0.45;
        const wx = rng();
        const wy = rng();
        if (wx < 0.055) tx += (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 0.45);
        if (wy < 0.04) ty = 2.18 + rng() * 0.5;
        else if (wy < 0.075) tx = (rng() < 0.5 ? -1 : 1) * (1.55 + rng() * 0.5);
        const speed = 19 + rng() * 5 + (difficulty - 1) * 2.2 + (ty > 2.1 ? 1.5 : 0);
        const spin = (rng() - 0.5) * 44;
        return { tx, ty, speed, spin };
      }

      function penSaveStep(h) {
        pen.t += h;
        const kp = pen.kicker;
        const strikeT = 0.62;
        if (!pen.aiShotDone) {
          const u = clamp(pen.t / strikeT, 0, 1);
          const e = u * u * (3 - 2 * u);
          kp.x = lerp(-0.78, -0.34, e);
          kp.z = lerp(-8.12, -9.05, e);
          kp.heading = Math.atan2(0.44, -0.93);
          kp.anim += h * (4 + e * 10);
          if (u >= 1) {
            const plan = penAIPlan();
            pen.aiShotDone = true;
            const b = pen.ball;
            const v = shotVelocity(b.x, b.y, b.z, -PITCH.halfL, plan.tx, plan.ty, plan.speed, plan.spin);
            b.vx = v.vx;
            b.vy = v.vy;
            b.vz = v.vz;
            b.wx = 0;
            b.wy = plan.spin;
            b.wz = 0;
            kp.kickT = 0;
            pen.phase = 'saveFlight';
            pen.flightT = 0;
            pen.saved = false;
            pen.outcome = '';
            pen.concluded = false;
            pen.recAcc = 0;
            pen.repl.length = 0;
            pen.t = 0;
            if (!pen.committed) setHint('Dive! Click or tap a side (top half = high), or press Left / Right / Up.');
          }
          return;
        }
        penFlightStep(h);
      }

      /** Dives to a side of the goal (+1 = world +x, the left of the picture) or to a point of it. */
      function penDive(side, high, aimX = side * 0.95) {
        if (pen.kickKind !== 'save' || pen.committed || pen.concluded) return;
        if (pen.phase === 'saveSet') {
          if (pen.t < 0.2) return;
        } else if (pen.phase !== 'saveFlight') return;
        const g = pen.gkHuman;
        pen.committed = true;
        keeperDive(g, side, high, 2.22, high ? 0.3 : 0.26, side === 0 ? g.x : aimX);
        flash('', '');
      }

      function penReleaseShot() {
        if (pen.phase !== 'shoot' || !pen.charging) return;
        const power = clamp(pen.power, 0, 1);
        const curve = clamp(pen.curve, -1, 1);
        pen.charging = false;
        pen.chargeKey = false;
        pen.chargePtr = false;
        pen.chargeT = 0;
        ui.show(false);
        if (power < 0.12) {
          pen.power = 0;
          pen.curve = 0;
          ui.power(0);
          flash('Hold until the ring fills, then let go', '');
          return;
        }
        const speed = 17 + 13 * power;
        const wy = curve * FULL_CURVE;
        const v = shotVelocity(0, PITCH.ballR, PITCH.spotZ, -PITCH.halfL, pen.aimX, pen.aimY, speed, wy);
        pen.outcomeSub = Math.abs(curve) > 0.3 ? 'Bent round the wall that is not there.' : 'Hit with feeling.';
        Object.assign(pen.ball, { x: 0, y: PITCH.ballR, z: PITCH.spotZ, vx: v.vx, vy: v.vy, vz: v.vz, wx: 0, wy, wz: 0, inNet: 0, owner: null });
        pen.phase = 'flight';
        pen.t = 0;
        pen.flightT = 0;
        pen.resultT = 0;
        pen.saved = false;
        pen.outcome = '';
        pen.concluded = false;
        pen.postHit = false;
        pen.barHit = false;
        pen.recAcc = 0;
        pen.repl.length = 0;
        pen.acc = 0;
        pen.shooter.kickT = 0;
        const g = pen.gkAI;
        penResetKeeper(g, true);
        const dec = keeperDecision(pen.ball, { goalZ: -PITCH.halfL, difficulty, rng: pen.rng, keeperX: g.x, guess: 0.42 });
        g.pending = { dec, t: dec.delay };
        pen.power = 0;
        pen.curve = 0;
        ui.power(0);
        ui.hideBanner();
        flash('', '');
        setHint('Go on, then.');
      }

      /** Preview trajectory for the current aim, power and curve. */
      function penAimPreview() {
        const speed = 17 + 13 * Math.max(pen.power, 0.06);
        const wy = clamp(pen.curve, -1, 1) * FULL_CURVE;
        const v = shotVelocity(0, PITCH.ballR, PITCH.spotZ, -PITCH.halfL, pen.aimX, pen.aimY, speed, wy);
        const pb = makeBall(0, PITCH.ballR, PITCH.spotZ);
        pb.vx = v.vx;
        pb.vy = v.vy;
        pb.vz = v.vz;
        pb.wy = wy;
        const traj = [[pb.x, pb.y, pb.z]];
        for (let i = 0; i < 22; i++) {
          stepBall(pb, 1 / 42);
          traj.push([pb.x, pb.y, pb.z]);
          if (pb.inNet || pb.z < -PITCH.halfL - 0.1) break;
        }
        return traj;
      }

      function penAimPointer(px, py) {
        const cam = camAim(view.w, view.h);
        const hit = unprojectToZ(cam, px, py, -PITCH.halfL);
        if (!hit) return;
        const nx = clamp(hit[0], -2.3, 2.3);
        const ny = clamp(hit[1], 0.06, 2.7);
        const now = performance.now();
        const dtm = clamp(now - (pen.lastPtrMoveMs > 0 ? pen.lastPtrMoveMs : now - 16), 4, 90) / 1000;
        const inst = (nx - pen.aimX) / dtm;
        pen.ptrAimVx = lerp(pen.ptrAimVx, clamp(inst, -8, 8), 0.55);
        pen.lastPtrMoveMs = now;
        pen.aimX = nx;
        pen.aimY = ny;
      }

      function penTrail() {
        if (pen.repl.length < 2) return null;
        const arr = pen.repl.slice(-9);
        return arr.map((f, i) => ({ x: f.ball.x, y: f.ball.y, z: f.ball.z, a: (i + 1) / arr.length }));
      }

      function inspectRecord() {
        pen.recAcc += 1 / 120;
        if (pen.recAcc >= 1 / 60 - 1e-6) {
          pen.recAcc = 0;
          pen.repl.push(penSnapshot());
          if (pen.repl.length > 110) pen.repl.shift();
        }
      }

      function installPenalties() {
        pen = {
          rng: makeRng(((Date.now() ^ 0x9e3779b9) >>> 0) || 7),
          so: { you: 0, them: 0, youTaken: 0, themTaken: 0, youPips: [], themPips: [], round: 1 },
          phase: 'shoot',
          kickKind: 'shoot',
          t: 0,
          acc: 0,
          ball: makeBall(0, PITCH.ballR, PITCH.spotZ),
          gkAI: makeKeeper(1),
          gkHuman: makeKeeper(0),
          gk: null,
          shooter: { team: 0, idx: 0, num: 9, look: 1, x: -0.72, z: -8.22, heading: Math.atan2(0.72, -9.78), anim: 0, speed: 0, kickT: -1 },
          kicker: { team: 1, idx: 0, num: 7, look: 2, x: -0.78, z: -8.12, heading: Math.atan2(0.44, -0.93), anim: 0, speed: 0, kickT: -1 },
          aimX: 0.7,
          aimY: 0.5,
          aimVx: 0,
          ptrAimVx: 0,
          lastPtrMoveMs: -1e9,
          charging: false,
          chargePtr: false,
          chargeT: 0,
          power: 0,
          curve: 0,
          btnKick: false,
          saved: false,
          outcome: '',
          outcomeSub: '',
          flightT: 0,
          resultT: 0,
          concluded: false,
          postHit: false,
          barHit: false,
          replay: null,
          repl: [],
          recAcc: 0,
          roll: 0,
          committed: false,
          aiShotDone: false,
          resultWait: 1,
          ptrId: -1,
        };
        pen.gkHuman.z = -PITCH.halfL + 0.38;
        pen.gk = pen.gkAI;
        getScore = () => ({ home: pen.so.you, away: pen.so.them });
        ui.score(0, 0);
        ui.pips(pen.so);

        hooks.kickDown = () => {
          if (pen.phase === 'shoot') {
            pen.btnKick = true;
            pen.chargePtr = true;
          } else if (pen.phase === 'saveSet' || pen.phase === 'saveFlight') {
            penDive(0, false);
          }
        };
        hooks.kickUp = () => {
          pen.btnKick = false;
          if (pen.phase === 'shoot' && pen.chargePtr) {
            pen.chargePtr = false;
            penReleaseShot();
          }
        };
        hooks.runDown = () => {};
        hooks.runUp = () => {};
        hooks.switchTap = () => {};
        hooks.pointerDown = (px, py, id) => {
          if (pen.phase === 'shoot') {
            pen.ptrId = id;
            pen.chargePtr = true;
            penAimPointer(px, py);
          } else if (pen.phase === 'saveSet' || pen.phase === 'saveFlight') {
            if (pen.phase === 'saveSet' && pen.t < 0.2) return;
            const hit = unprojectToZ(camSave(view.w, view.h), px, py, -PITCH.halfL);
            if (!hit) return;
            const off = hit[0] - pen.gkHuman.x;
            penDive(Math.abs(off) < 0.3 ? 0 : Math.sign(off), hit[1] > 0.95, hit[0]);
          }
        };
        hooks.pointerMove = (px, py, id) => {
          if (pen.phase !== 'shoot') return;
          penAimPointer(px, py);
          void id;
        };
        hooks.pointerUp = (px, py, id) => {
          if (pen.phase === 'shoot' && pen.chargePtr) {
            penAimPointer(px, py);
            pen.curve = clamp(pen.ptrAimVx / 3.0, -1, 1);
            pen.chargePtr = false;
            pen.ptrId = -1;
            penReleaseShot();
          }
          void id;
        };
        hooks.pointerCancel = () => {
          pen.chargePtr = false;
          pen.ptrId = -1;
        };
        hooks.reset = () => {
          pen.chargePtr = false;
          pen.btnKick = false;
          if (pen.charging) {
            pen.charging = false;
            pen.chargeT = 0;
            pen.power = 0;
            ui.show(false);
            ui.power(0);
          }
        };
        penNewShoot();

        update = (dt, hits) => {
          const STEP = 1 / 120;
          if (pen.shooter.kickT >= 0) pen.shooter.kickT += dt;
          if (pen.kicker.kickT >= 0) pen.kicker.kickT += dt;

          if (pen.phase === 'shoot') {
            const zoom = clamp(0.92 / (view.w / view.h), 1, 1.9);
            const ax = (rawDown('right') ? 1 : 0) - (rawDown('left') ? 1 : 0) + rawAxis(AIM_X_AXES) + rawAxis(MOVE_X_AXES);
            const ay = (rawDown('forward') ? 1 : 0) - (rawDown('back') ? 1 : 0) - rawAxis(AIM_Y_AXES) - rawAxis(MOVE_Y_AXES);
            const prevX = pen.aimX;
            if (Math.abs(ax) > 0.05 || Math.abs(ay) > 0.05) {
              pen.aimX = clamp(pen.aimX + clamp(ax, -1, 1) * 2.6 * zoom * dt, -2.3, 2.3);
              pen.aimY = clamp(pen.aimY + clamp(ay, -1, 1) * 1.7 * zoom * dt, 0.06, 2.7);
            }
            const nowMs = performance.now();
            if (nowMs - pen.lastPtrMoveMs < 70) {
              pen.aimVx = lerp(pen.aimVx, pen.ptrAimVx, clamp(dt * 16, 0, 1));
            } else {
              const kInst = clamp((pen.aimX - prevX) / Math.max(dt, 1e-3), -9, 9);
              pen.aimVx = lerp(pen.aimVx, kInst, clamp(dt * 9, 0, 1));
              pen.ptrAimVx *= Math.exp(-dt * 8);
            }
            pen.curve = clamp(pen.aimVx / 3.0, -1, 1);

            const heldKey = rawDown('attack') || rawDown('ok') || rawDown('enter') || pen.btnKick;
            if (!pen.charging && (heldKey || pen.chargePtr)) {
              pen.charging = true;
              pen.chargeT = 0;
              pen.power = 0;
              ui.show(true);
            }
            if (pen.charging) {
              if (heldKey || pen.chargePtr) {
                pen.chargeT += dt;
                pen.power = clamp(pen.chargeT / 1.15, 0, 1);
                ui.power(pen.power);
              } else {
                pen.curve = clamp(pen.aimVx / 3.0, -1, 1);
                penReleaseShot();
              }
            }
            const g = pen.gkAI;
            stepKeeper(g, dt);
            if (g.state === 'ready') {
              g.anim += dt * 2.2;
              g.x = Math.sin(tGame * 1.25) * 0.36;
              g.sx = g.x;
            }
            return;
          }

          if (pen.phase === 'saveSet' || pen.phase === 'saveFlight') {
            if (!pen.committed) {
              // Seen from behind the goal: the right of the picture is -x.
              const sx0 = (rawDown('left') ? 1 : 0) - (rawDown('right') ? 1 : 0) - rawAxis(MOVE_X_AXES);
              if (pen.phase === 'saveSet' && !pen.aiShotDone && pen.t < 0.18 && Math.abs(sx0) > 0.05) {
                pen.gkHuman.x = clamp(pen.gkHuman.x + clamp(sx0, -1, 1) * 2.5 * dt, -0.8, 0.8);
              }
              const canDive = pen.phase === 'saveFlight' || (pen.phase === 'saveSet' && pen.t >= 0.2);
              if (canDive) {
                const sy = (rawDown('forward') || rawDown('up') ? 1 : 0) - rawAxis(MOVE_Y_AXES);
                const hL = press('left');
                const hR = press('right');
                const hU = press('up') || press('forward');
                const hLow = press('back') || press('down') || press('crouch') || press('block');
                const pressed = hL || hR || hU || hLow || hits.attack || hits.ok;
                if (pressed || Math.abs(rawAxis(MOVE_X_AXES)) > 0.6 || Math.abs(rawAxis(MOVE_Y_AXES)) > 0.6) {
                  let side = 0;
                  if (sx0 > 0.35) side = 1;
                  else if (sx0 < -0.35) side = -1;
                  else if (hL) side = 1;
                  else if (hR) side = -1;
                  const high = hLow ? false : sy > 0.45 || hU;
                  penDive(side, high);
                }
              }
            }
            pen.acc += dt;
            let guard = 0;
            while (pen.acc >= STEP && guard++ < 16) {
              pen.acc -= STEP;
              if (pen.phase === 'saveSet') penSaveStep(STEP);
              else if (pen.phase === 'saveFlight') penFlightStep(STEP);
              if (pen.phase === 'saveFlight') inspectRecord();
              if (pen.phase !== 'saveSet' && pen.phase !== 'saveFlight') break;
            }
            return;
          }

          if (pen.phase === 'flight') {
            pen.acc += dt;
            let guard = 0;
            while (pen.acc >= STEP && guard++ < 16) {
              pen.acc -= STEP;
              penFlightStep(STEP);
              if (pen.phase === 'flight') inspectRecord();
              if (pen.phase !== 'flight') break;
            }
            return;
          }

          if (pen.phase === 'replay') {
            pen.t += dt;
            if (pen.replay && pen.t >= pen.replay.dur) {
              pen.replay = null;
              penConcludeFlight();
            }
            return;
          }

          if (pen.phase === 'result') {
            pen.t += dt;
            if (pen.t >= pen.resultWait) {
              pen.t = 0;
              penAfterKick();
            }
          }
        };

        render = () => {
          const W = view.w;
          const H = view.h;
          ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
          ctx.clearRect(0, 0, W, H);
          if (pen.phase === 'replay' && pen.replay) {
            const rp = pen.replay;
            const frames = rp.frames;
            const idx = clamp(Math.floor(Math.min(rp.t, frames.length / 24) * 24), 0, frames.length - 1);
            const fr = frames[idx];
            const u = clamp(rp.t / rp.dur, 0, 1);
            const cam = camReplay(W, H, fr.ball, u, 'penalties');
            const st = penReplayState(fr);
            drawScene(ctx, W, H, st, { art, cam, time: tGame, roll: pen.roll, targetSide: -1 });
            return;
          }
          const saveView = pen.kickKind === 'save' && (pen.phase === 'saveSet' || pen.phase === 'saveFlight' || pen.phase === 'result');
          if (saveView) {
            const cam = camSave(W, H);
            const st = penaltyState('save', pen.ball, pen.gkHuman, pen.shooter, pen.kicker);
            drawScene(ctx, W, H, st, { art, cam, time: tGame, roll: pen.roll, targetSide: -1, trail: pen.phase === 'saveFlight' ? penTrail() : null });
          } else {
            const cam = camAim(W, H);
            const st = penaltyState('shoot', pen.ball, pen.gkAI, pen.shooter, pen.kicker);
            const aim = pen.phase === 'shoot'
              ? { tx: pen.aimX, ty: pen.aimY, power: pen.power, curve: pen.curve, charging: pen.charging, traj: penAimPreview() }
              : null;
            drawScene(ctx, W, H, st, { art, cam, time: tGame, roll: pen.roll, targetSide: -1, aim, trail: pen.phase === 'flight' ? penTrail() : null });
          }
        };
      }

      /* ------------------------------------------------------------------ */
      /* Match mode                                                          */
      /* ------------------------------------------------------------------ */

      let mt = null;

      function gkSnap(g) {
        return {
          gk: true, team: g.team, x: g.x, z: g.z, state: g.state, t: g.t, dur: g.dur, side: g.side,
          high: g.high, sx: g.sx, sy: g.sy, tx: g.tx, ty: g.ty, anim: g.anim, vx: 0, cd: 0, pending: null,
        };
      }

      function matchSnapshot() {
        const m = mt.m;
        const cp = (arr) => arr.map((p) => ({
          team: p.team, idx: p.idx, num: p.num, look: p.look, x: p.x, z: p.z,
          heading: p.heading, anim: p.anim, speed: p.speed,
        }));
        return {
          ball: { x: m.ball.x, y: m.ball.y, z: m.ball.z, vx: m.ball.vx, vy: m.ball.vy, vz: m.ball.vz, inNet: m.ball.inNet },
          players: [cp(m.players[0]), cp(m.players[1])],
          gk: [gkSnap(m.gk[0]), gkSnap(m.gk[1])],
          active: -1,
          human: false,
        };
      }

      function matchTrail() {
        const m = mt.m;
        if (Math.hypot(m.ball.vx, m.ball.vz) < 9) return null;
        const arr = mt.buf.slice(-8);
        if (arr.length < 2) return null;
        return arr.map((f, i) => ({ x: f.ball.x, y: f.ball.y, z: f.ball.z, a: ((i + 1) / arr.length) * 0.8 }));
      }

      function updateMatchCamera(dt) {
        const c = mt.cam;
        const b = mt.m.ball;
        const tgtX = clamp(b.x * 0.45, -3.2, 3.2);
        const tgtZ = clamp(24 + b.z * 0.8, 17.5, 36);
        const tgtLZ = clamp(b.z * 0.5, -10, 10);
        if (!c.init) {
          c.x = tgtX;
          c.z = tgtZ;
          c.tz = tgtLZ;
          c.init = true;
        } else {
          const k = 1 - Math.exp(-dt * 3.4);
          c.x = lerp(c.x, tgtX, k);
          c.z = lerp(c.z, tgtZ, k);
          c.tz = lerp(c.tz, tgtLZ, k);
        }
        c.obj = camMatch(view.w, view.h, c.x, 14, c.z, c.x * 0.85, c.tz);
      }

      function matchEnd() {
        const m = mt.m;
        const you = m.score[0];
        const them = m.score[1];
        const won = you > them;
        const drew = you === them;
        getScore = () => ({ home: you, away: them });
        ui.clock('0:00');
        ui.show(false);
        ui.stamina(0);
        ui.el.stamina.classList.remove('mp-show');
        ui.el.touch.classList.remove('mp-show');
        const title = drew
          ? `All square at ${you}–${them}`
          : won
            ? `The Oranges take it ${you}–${them}`
            : `The Blues take it ${them}–${you}`;
        const text = drew
          ? 'Honours even under the floodlights. Everybody claims the moral victory, and nobody admits to being tired.'
          : won
            ? `Three minutes of honest running on rubber crumbs. ${opponent}'s Blues trudge off to inspect the cage wall and mutter about its bounce.`
            : `The Blues had the better of the night, though the Oranges will be mentioning the posts for weeks yet.`;
        showResult({
          kicker: drew ? 'Full time' : won ? 'Full time — a win' : 'Full time — a loss',
          title,
          text,
          tone: won ? 'win' : drew ? '' : 'lose',
          onDone: () => finish({ won, score: { home: you, away: them } }),
        });
      }

      function matchStartReplay(team) {
        const frames = mt.buf.slice(-87);
        frames.push(matchSnapshot());
        mt.replay = {
          frames: frames.length ? frames : [matchSnapshot()],
          t: 0,
          dur: frames.length / 24 + 0.5,
          team,
        };
      }

      function consumeMatchEvents(evs) {
        const m = mt.m;
        for (const e of evs) {
          if (e.type === 'goal') {
            ui.score(m.score[0], m.score[1]);
            if (e.team === 0) {
              banner('GOAL!', m.score[0] === 1 ? 'The Oranges are off the mark.' : 'The Oranges work the cage into a din.', 'good', 4.4);
            } else {
              banner('GOAL FOR THE BLUES', `${opponent}'s side wheel away in celebration.`, 'bad', 4.4);
            }
            flash('REPLAY', '');
            flashT = 3.4;
            matchStartReplay(e.team);
          } else if (e.type === 'save' || e.type === 'catch') {
            if (e.team === 1) flash(`Kept out by ${opponent}'s keeper`, 'bad');
            else flash('Fine save by your keeper', 'good');
          } else if (e.type === 'post' || e.type === 'bar') {
            flash(e.type === 'post' ? 'Off the post!' : 'Off the bar!', '');
          } else if (e.type === 'kickoff') {
            mt.replay = null;
            ui.hideBanner();
            flash('', '');
          } else if (e.type === 'end') {
            mt.replay = null;
            matchEnd();
          }
        }
      }

      function installMatch() {
        const m = createMatch({
          difficulty,
          seconds: MATCH_SECONDS,
          seed: ((Date.now() * 2654435761) >>> 0) || 3,
          human: true,
        });
        mt = {
          m,
          acc: 0,
          cam: { x: 0, z: 25.5, tz: 0, init: false, obj: null },
          buf: [],
          replay: null,
          inputT: { charging: false, chargeT: 0, fromPtr: false, releaseCurve: 0 },
          ptr: { active: false, id: -1, sx: 0, sy: 0, x: 0, y: 0, t0: 0, moved: 0, isCharge: false, chargeEdge: false, tap: false, releaseCurve: 0 },
          btnKick: false,
          btnKickEdge: false,
          btnRun: false,
          switchEdge: false,
          edge: { shootHit: false, passHit: false, power: 0.5, curve: 0, tackleHit: false, switchHit: false },
          roll: 0,
          lastCurve: 0,
        };
        getScore = () => ({ home: m.score[0], away: m.score[1] });
        ui.score(0, 0);
        ui.clock(fmtClock(MATCH_SECONDS));
        ui.show(false);
        ui.el.pips.classList.add('mp-off');
        ui.el.stamina.classList.add('mp-show');
        ui.el.touch.classList.add('mp-show');
        setHint('Move: WASD / arrows or drag  ·  hold Kick to shoot (tap to pass)  ·  Kick without the ball to tackle  ·  Run to sprint  ·  Esc pauses');
        resetClock = () => {
          mt.acc = 0;
        };

        hooks.kickDown = () => {
          mt.btnKick = true;
          mt.btnKickEdge = true;
        };
        hooks.kickUp = () => {
          mt.btnKick = false;
        };
        hooks.runDown = () => {
          mt.btnRun = true;
        };
        hooks.runUp = () => {
          mt.btnRun = false;
        };
        hooks.switchTap = () => {
          mt.switchEdge = true;
        };
        hooks.reset = () => {
          mt.btnKick = false;
          mt.btnRun = false;
          mt.ptr.active = false;
          mt.ptr.isCharge = false;
          mt.inputT.charging = false;
          mt.inputT.chargeT = 0;
        };
        hooks.pointerDown = (px, py, id) => {
          const p = mt.ptr;
          const active = m.players[0][m.active];
          p.active = true;
          p.id = id;
          p.sx = px;
          p.sy = py;
          p.x = px;
          p.y = py;
          p.t0 = performance.now();
          p.moved = 0;
          p.tap = true;
          p.releaseCurve = 0;
          p.isCharge = m.state === 'play' && m.ball.owner === active;
          if (p.isCharge) p.chargeEdge = true;
        };
        hooks.pointerMove = (px, py, id) => {
          const p = mt.ptr;
          if (!p.active || (p.id !== id && id !== undefined)) return;
          p.x = px;
          p.y = py;
          const d = Math.hypot(px - p.sx, py - p.sy);
          if (d > p.moved) p.moved = d;
          if (p.moved > 16) p.tap = false;
        };
        hooks.pointerUp = (px, py, id) => {
          const p = mt.ptr;
          if (!p.active || (p.id !== id && id !== undefined)) return;
          const dur = (performance.now() - p.t0) / 1000;
          p.x = px;
          p.y = py;
          if (p.moved < 16) p.tap = dur < 0.38;
          if (p.isCharge) {
            p.releaseCurve = clamp((px - p.sx) / 80, -1, 1);
            mt.inputT.releaseCurve = p.releaseCurve;
          } else if (p.tap && mt.m.state === 'play') {
            const active = mt.m.players[0][mt.m.active];
            if (mt.m.ball.owner === active) mt.edge.passHit = true;
            else mt.edge.tackleHit = true;
          }
          p.active = false;
          p.id = -1;
          p.isCharge = false;
          p.chargeEdge = false;
        };
        hooks.pointerCancel = (id) => {
          const p = mt.ptr;
          if (!p.active || (p.id !== id && id !== undefined)) return;
          p.active = false;
          p.id = -1;
          p.isCharge = false;
          p.chargeEdge = false;
        };

        function computeMatchInp(dt, hits) {
          const p = mt.ptr;
          const edge = mt.edge;
          const active = m.players[0][m.active];
          const hasBall = m.ball.owner === active;
          let jx = 0;
          let jy = 0;
          if (p.active && !p.isCharge && p.moved > 16) {
            jx = clamp((p.x - p.sx) / 52, -1, 1);
            jy = clamp((p.y - p.sy) / 52, -1, 1);
            const jl = Math.hypot(jx, jy);
            if (jl > 1) {
              jx /= jl;
              jy /= jl;
            }
          }
          let mx = (rawDown('right') ? 1 : 0) - (rawDown('left') ? 1 : 0) + rawAxis(MOVE_X_AXES) + jx;
          let mz = (rawDown('back') ? 1 : 0) - (rawDown('forward') ? 1 : 0) + rawAxis(MOVE_Y_AXES) + jy;
          const ml = Math.hypot(mx, mz);
          if (ml > 1) {
            mx /= ml;
            mz /= ml;
          }
          const kickHeld = rawDown('attack') || mt.btnKick || (p.active && p.isCharge);
          const kickPress = hits.attack || mt.btnKickEdge || p.chargeEdge;
          mt.btnKickEdge = false;
          p.chargeEdge = false;
          if (kickPress && !mt.inputT.charging) {
            if (hasBall) {
              mt.inputT.charging = true;
              mt.inputT.chargeT = 0;
              mt.inputT.fromPtr = p.active && p.isCharge;
            } else {
              edge.tackleHit = true;
            }
          }
          if (mt.inputT.charging) {
            if (!hasBall) {
              mt.inputT.charging = false;
              mt.inputT.chargeT = 0;
              mt.inputT.releaseCurve = 0;
              mt.lastCurve = 0;
            } else if (kickHeld) {
              mt.inputT.chargeT += dt;
              mt.lastCurve = p.active && p.isCharge ? clamp((p.x - p.sx) / 80, -1, 1) : 0;
            } else {
              const tHeld = mt.inputT.chargeT;
              if (tHeld < 0.17) {
                edge.passHit = true;
              } else {
                const pw = clamp(tHeld / 1.05, 0, 1);
                edge.shootHit = true;
                edge.power = clamp(0.22 + pw * 0.78, 0.2, 1);
                edge.curve = mt.inputT.fromPtr ? mt.inputT.releaseCurve : mt.lastCurve;
              }
              mt.inputT.charging = false;
              mt.inputT.chargeT = 0;
              mt.inputT.releaseCurve = 0;
              mt.lastCurve = 0;
            }
          }
          let ax = mx;
          let az = mz;
          if (Math.hypot(ax, az) < 0.25) {
            ax = Math.sin(active.heading);
            az = Math.cos(active.heading);
          }
          if (press('switch') || press('camera') || mt.switchEdge) {
            edge.switchHit = true;
            mt.switchEdge = false;
          }
          return {
            mx,
            mz,
            sprint: rawDown('sprint') || mt.btnRun,
            charging: mt.inputT.charging,
            passHit: edge.passHit,
            shootHit: edge.shootHit,
            power: edge.power,
            curve: edge.curve,
            tackleHit: edge.tackleHit,
            switchHit: edge.switchHit,
            aimX: ax,
            aimZ: az,
          };
        }

        update = (dt, hits) => {
          if (resultShown) return;
          const inp = computeMatchInp(dt, hits);
          mt.acc += dt;
          const H = 1 / 60;
          let steps = 0;
          while (mt.acc >= H && steps < 4) {
            mt.acc -= H;
            steps++;
            const evs = stepMatch(m, H, inp);
            consumeMatchEvents(evs);
            inp.shootHit = false;
            inp.passHit = false;
            inp.tackleHit = false;
            inp.switchHit = false;
            mt.edge.shootHit = false;
            mt.edge.passHit = false;
            mt.edge.tackleHit = false;
            mt.edge.switchHit = false;
            if (!resultShown && (m.state === 'play' || m.state === 'goal')) {
              mt.buf.push(matchSnapshot());
              if (mt.buf.length > 98) mt.buf.shift();
            }
            if (resultShown) break;
          }
          if (resultShown) return;
          mt.roll += (Math.hypot(m.ball.vx, m.ball.vz) * dt) / PITCH.ballR;
          if (mt.replay) {
            mt.replay.t += dt;
            if (mt.replay.t >= mt.replay.dur) mt.replay = null;
          }
          updateMatchCamera(dt);
          ui.score(m.score[0], m.score[1]);
          ui.clock(fmtClock(m.clock));
          const active = m.players[0][m.active];
          ui.stamina(active ? active.stamina : 1);
          const ch = mt.inputT.charging;
          ui.show(ch);
          ui.power(ch ? clamp(mt.inputT.chargeT / 1.05, 0, 1) : 0);
          ui.el.btns.run.classList.toggle('mp-held', rawDown('sprint') || mt.btnRun);
          ui.el.btns.kick.classList.toggle('mp-held', ch || rawDown('attack') || mt.btnKick);
        };

        render = () => {
          const W = view.w;
          const H = view.h;
          ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
          ctx.clearRect(0, 0, W, H);
          if (mt.replay) {
            const rp = mt.replay;
            const frames = rp.frames;
            const idx = clamp(Math.floor(Math.min(rp.t, frames.length / 24) * 24), 0, frames.length - 1);
            const fr = frames[idx];
            const u = clamp(rp.t / rp.dur, 0, 1);
            const cam = camReplay(W, H, fr.ball, u, 'match');
            drawScene(ctx, W, H, fr, { art, cam, time: tGame, roll: mt.roll, targetSide: -1 });
            return;
          }
          if (!mt.cam.obj) updateMatchCamera(0.016);
          drawScene(ctx, W, H, m, { art, cam: mt.cam.obj, time: tGame, roll: mt.roll, targetSide: -1, trail: matchTrail() });
        };
      }

      if (mode === 'penalties') installPenalties();
      else installMatch();

      raf = requestAnimationFrame(frame);
    });
  },
};

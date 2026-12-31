/**
 * How people pass one another: pure rules without a city around them, so that tests can run them.
 *
 * Each looks a few seconds ahead: if both kept walking, how close would they come, and when? Then he moves over to the side
 * that is nearly free already, to the right if both are equal, and keeps to it. One who catches up either goes round or
 * falls into step. The idea of a side that is kept for a moment and of a limit to the turn is from
 * src/sim/pedestrian/locomotion/steering-avoidance.js of JakSim, Copyright (c) 2026 0xNihilist, MIT; the look ahead is the
 * usual closest approach of velocity obstacles. Own code.
 */
const ROOM = 0.8; // metres from middle to middle that nobody comes nearer than by choice
const AHEAD = 3.2; // seconds

/**
 * me: { x, z, side, until } (side and until are kept from call to call); (dx, dz): unit vector of the way; want: speed;
 * others: list of { pos, heading, speed } within a few metres. Writes the new direction and a factor for the speed to `out`.
 */
export function avoid(me, dx, dz, want, others, now, out, skip = null) {
  // To the right of the way: heading 0 looks along +z, and x grows to the left of it.
  const rx = -dz;
  const rz = dx;
  let ax = 0;
  let az = 0;
  let scale = 1;
  for (const o of others) {
    if (o === skip || o.gone || o.vehicle) continue;
    const ox = o.pos.x - me.x;
    const oz = o.pos.z - me.z;
    const d = Math.hypot(ox, oz);
    if (d > 5 || d < 1e-3) continue;
    const f = ox * dx + oz * dz;
    if (d < 0.75) {
      const k = (0.75 - d) * 3.4;
      ax -= (ox / d) * k;
      az -= (oz / d) * k;
      // Shoulder to shoulder one takes shorter steps.
      if (f > 0.1) scale = Math.min(scale, 0.45 + d * 0.6);
    }
    if (f < -0.15) continue;
    const his = o.speed ?? 0;
    const vx = Math.sin(o.heading) * his;
    const vz = Math.cos(o.heading) * his;
    const along = vx * dx + vz * dz;
    const l = ox * rx + oz * rz;
    // The same way, only slower, and close before the toes: in step with him while there is no way round.
    if (d < 1.3 && Math.abs(l) < 0.4 && along > 0.15 && along < want) scale = Math.min(scale, Math.max(0.4, along / want + (d - 0.8) * 0.7));
    const wx = dx * want - vx;
    const wz = dz * want - vz;
    const vv = wx * wx + wz * wz;
    if (vv < 0.03) continue;
    const t = (ox * wx + oz * wz) / vv;
    if (t <= 0 || t > AHEAD) continue;
    const mx = ox - wx * t;
    const mz = oz - wz * t;
    const m = Math.hypot(mx, mz);
    if (m >= ROOM) continue;
    const ml = mx * rx + mz * rz;
    const kept = me.until > now ? me.side : 0;
    const side = kept || (Math.abs(ml) < 0.14 ? 1 : ml > 0 ? -1 : 1);
    if (!kept) {
      me.side = side;
      me.until = now + 1.3;
    }
    const k = (1 - m / ROOM) * (1 - t / (AHEAD + 0.3)) * 1.5;
    ax += rx * side * k;
    az += rz * side * k;
  }
  let x = dx + ax;
  let z = dz + az;
  // Never further than some seventy degrees off the way, or two of them dance round each other.
  const f = x * dx + z * dz;
  const s = x * rx + z * rz;
  const least = Math.abs(s) * 0.36;
  if (f < least) {
    const up = Math.max(least, 0.05);
    x = dx * up + rx * s;
    z = dz * up + rz * s;
  }
  const n = Math.hypot(x, z) || 1;
  out.x = x / n;
  out.z = z / n;
  out.scale = scale;
  return out;
}

/** Where a companion walks beside the one who leads: metres to the right of and behind him. `narrow`: one after the other. */
export function abreast(slot, narrow) {
  const side = slot % 2 ? 1 : -1;
  const row = slot >> 1;
  return narrow ? [side * 0.16, 0.95 + slot * 0.85] : [side * 0.74, 0.12 + row * 0.95];
}

/** Speed and direction of a companion: in step with the one who leads, and gently back to his own place. */
export function keepUp(ahead, right, pace) {
  const v = Math.max(0, pace + Math.max(-0.7, Math.min(1.5, ahead * 1.25)));
  const side = Math.max(-0.75, Math.min(0.75, right * 1.1));
  return { speed: Math.hypot(v, Math.min(Math.abs(side), 0.2 + v)), turn: Math.atan2(-Math.sign(side) * Math.min(Math.abs(side), 0.2 + v), Math.max(v, 0.25)) };
}

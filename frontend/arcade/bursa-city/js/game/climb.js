import { G } from '../core/g.js';

/**
 * Takes the player into the stairwell behind `door` and hands back what a mission or a job does there.
 * `host` lends its own ways: own(clean), tick(fn) and lock() return what undoes them; load(import), until(test) and
 * fade(black) are promises that break off with it.
 */
export async function climb(host, door, { floors = 5, load = null, text } = {}) {
  const unlock = host.lock();
  await host.fade(true);
  const { stairwell } = await host.load(import('../world/stairwell.js'));
  const p = G.player;
  if (p.vehicle) p.exit();
  const house = stairwell(G.world, { x: door.x, z: door.z - 1, floors });
  let last = house.landing(0);
  const enter = (at) => {
    G.cam.yaw = at.heading;
    p.teleport(at.x, at.z, at.heading, at.y);
  };
  const remove = host.own(() => {
    unwatch();
    G.cam.room = p.load = null;
    house.remove();
    p.play('idle', { loop: true });
    if (p.pos.y > 300) enter({ ...door, heading: door.heading ?? 0, y: G.world.height(door.x, door.z) });
  });
  G.cam.room = 2.5;
  p.load = load;
  if (load) p.play('walk_carry', { loop: true });
  enter(last);
  const unwatch = host.tick(() => {
    if (!house.has(p.pos)) enter(last);
  });
  await host.fade(false);
  unlock();
  return {
    flat: house.flat,
    climb: async (i, label = text) => {
      host.objective(label);
      const at = house.landing(i);
      await host.until(() => p.pos.y > at.y - 0.1 && p.pos.z < at.z + 1.2);
      last = at;
    },
    drop: () => {
      p.load = null;
      p.play('idle', { loop: true });
    },
    leave: async () => {
      const free = host.lock();
      await host.fade(true);
      host.objective('');
      remove();
      await host.fade(false);
      free();
    },
  };
}

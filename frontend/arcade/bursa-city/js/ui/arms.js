/** Weapons on a dial: hold the key that takes the next one, point, let go. The city waits meanwhile. */
import { G } from '../core/g.js';

const HOLD = 0.32;
const ORDER = ['fists', 'bat', 'wrench', 'bottle', 'pistol', 'shotgun', 'torpil'];
const name = (id) => id === 'torpil' ? 'Bangers' : id[0].toUpperCase() + id.slice(1).replaceAll('_', ' ');

export class Arms {
  constructor() {
    this.held = 0;
  }
  update(dt) {
    const i = G.input;
    const down = i.holds('next') && G.player.free && !G.player.vehicle && !G.phone.shown && !G.shops.active;
    this.held = down ? this.held + dt : 0;
    if (this.held < HOLD || this.held > 9) return;
    this.held = 10;
    const { weapons, weapon } = G.combat;
    const have = Object.keys(weapons).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    if (have.length < 2 || G.activities.active?.id === 'fight') return;
    void this.dial(have, weapon);
  }
  async dial(have, weapon) {
    const touch = G.input.device === 'touch';
    G.pause(true);
    const at = await G.menu.wheel(have.map((id) => ({ label: weapons(id) })), { heading: 'Weapons', first: have.indexOf(weapon), until: touch ? null : () => !G.input.holds('next') });
    G.pause(false);
    G.input.clear();
    if (at !== null) G.combat.select(have[at]);
  }
}
const weapons = (id) => {
  const { ammo } = G.combat.weapons[id];
  return ammo ? `${name(id)} · ${ammo}` : name(id);
};
export const installArms = () => (G.arms = new Arms());

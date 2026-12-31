import { G } from '../core/g.js';

const sites = {
  sign: [
    [-883, -1037], [-520, -1029], [-206, -1011], [124, -980], [473, -979], [859, -1011],
    [-876, -582], [-599, -581], [-123, -620], [96, -577], [489, -537], [858, -521],
    [-919, -83], [-559, -36], [-193, -106], [90, -93], [480, -78], [870, -80],
    [-959, 390], [-548, 367], [-220, 342], [112, 371], [517, 348], [849, 408],
    [-853, 781], [-518, 760], [-199, 780], [118, 850], [495, 865], [869, 833],
    [1480, -1092], [2059, -1032], [2724, -1050], [3298, -1029], [3920, -1026], [4638, -1050],
    [1475, -533], [2090, -530], [2706, -520], [3316, -530], [3936, -539], [4533, -525],
    [1477, -5], [2084, -10], [2700, -10], [3310, 8], [3926, -10], [4572, -83],
    [1480, 462], [2069, 522], [2695, 513], [3315, 513], [3914, 510], [4572, 510],
    [1397, 982], [2108, 1061], [2706, 1030], [3331, 1042], [3962, 1103], [4462, 1069],
    [1480, 1520], [2048, 1550], [2638, 1514], [3316, 1550], [3926, 1550], [4530, 1550],
    [-954, 2483], [-3927, 6019], [-3611, 1203], [-3605, 5654], [-415, 2718], [-3104, 5326],
    [-2186, 847], [-1693, 993], [-3212, 6163], [-2942, 1139], [-3475, 5881], [-5114, 5181],
    [71, 2122], [-1958, 4893], [-1293, 3583], [-716, 2327],
  ],
  tulip: [
    [-743, -905], [-418, -910], [43, -913], [373, -920], [804, -929],
    [-831, -376], [-430, -257], [-19, -322], [441, -374], [812, -356],
    [-824, 197], [-424, 209], [0, 197], [384, 204], [855, 185],
    [-849, 733], [-396, 764], [-6, 735], [404, 769], [834, 714],
    [1600, -932], [2183, -915], [2760, -920], [3316, -878], [3920, -920], [4500, -866],
    [1600, -120], [2174, -110], [2760, -120], [3324, -129], [3915, -117], [4573, -78],
    [1631, 698], [2186, 680], [2757, 675], [3340, 680], [3920, 692], [4530, 628],
    [1590, 1474], [2190, 1486], [2805, 1558], [3322, 1480], [3910, 1486], [4494, 1480],
    [-1343, 3540], [-4142, 5878], [-3593, 2471], [-4785, 5436], [-3319, 5777], [-3163, 5145],
    [-960, 2588], [-1912, 4038], [-425, 2850], [-3066, 6082], [-3419, 762], [-3584, 5964],
  ],
  cat: [
    [-1063, 86, 767], [-688, 107, 665], [-455, 25, 769], [-181, -94, 870], [61, -419, 1134],
    [240, 513, 433], [279, 516, 434], [-547, 365, 745], [146, 1205, 219], [-480, 1047, 24],
    [699, 934, 1326], [721, 945, 1327], [871, -103, 1586], [939, 849, 1316], [618, -434, 1876],
    [1533, -778, 7895], [2115, -770, 6976], [2724, -783, 8440], [3332, -790, 3190], [3886, -789, 10446], [4499, -775, 12027],
    [1512, 242, 5672], [2160, 258, 6199], [2737, 242, 6686], [3306, 291, 3591], [3856, 246, 10361], [4517, 252, 3623],
    [1573, 1305, 7904], [2178, 1308, 5243], [2743, 1345, 8462], [3279, 1295, 3252], [3890, 1336, 10468], [4451, 1303, 11932],
    [-3642, 5555, 15546], [-1636, 3654, 18452], [-1770, 3244, 18209], [-525, 2736, 20073], [-747, 2903, 19961], [-1570, 4246, 18562],
    [-1461, 4483, 18836], [-138, 2183, 12369], [52, 2680, 13131],
  ],
  sticker: [
    [-578, -414], [-210, -417], [102, -377], [444, -372], [-618, 85], [-213, 75],
    [73, 97], [463, 58], [-592, 548], [-245, 531], [106, 547], [441, 533],
    [1710, -650], [2363, -645], [3106, -712], [3780, -650], [4490, -650],
    [1650, 330], [2360, 330], [3070, 330], [3786, 330], [4495, 333],
    [1650, 1310], [2360, 1316], [3070, 1328], [3783, 1315], [4459, 1328],
    [-1953, 4388], [-4960, 5282], [-1537, 3024], [-3259, 2470], [-2946, 5432], [-1682, 867],
    [-878, 2736], [-1760, 4849], [-3292, 5398],
  ],
};

export const totals = Object.fromEntries(Object.entries(sites).map(([kind, list]) => [kind, list.length]));

const types = {
  sign: ['Enamel street sign', '#618cc4', 0.42],
  tulip: ['Municipal tulip', '#d36c7f', 0.32],
  cat: ['Satellite-dish cat', '#eaad70', 0.45],
  sticker: ['Yeşilova football sticker', '#6daa6a', 0.28],
};

export const COLLECTIBLES = Object.entries(sites).flatMap(([kind, list]) => list.map(([x, z, building], i) => ({
  id: `${kind}_${String(i + 1).padStart(2, '0')}`, kind, x, z, building,
})));
const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

export class Collect {
  constructor() {
    G.collect?.remove?.();
    this.marks = new Map();
    this.state = null;
    this.target = null;
    this.pending = null;
    this.off = ['newGame', 'load'].map((event) => G.on(event, () => this.reset()));
  }

  reset() {
    for (const mark of this.marks.values()) mark?.remove?.();
    this.marks.clear();
    this.pending = null;
    this.target = null;
    this.state = G.state;
    this.close = null;
  }

  get list() { return COLLECTIBLES; }

  found(item) {
    const found = G.state?.collected;
    if (!found || found[item.id]) return false;
    found[item.id] = true;
    this.marks.get(item.id)?.remove?.();
    this.marks.delete(item.id);
    const n = sites[item.kind].reduce((n, _, i) => n + Number(!!found[`${item.kind}_${String(i + 1).padStart(2, '0')}`]), 0);
    const total = sites[item.kind].length;
    G.ui?.notify?.(`${types[item.kind][0]} · ${n}/${total}`, { title: 'Collection', seconds: 3 });
    G.emit('collect', { id: item.id, kind: item.kind, n, total });
    return true;
  }

  async photo(item) {
    const player = G.player;
    const b = G.world.buildings.find((b) => b.id === item.building);
    const d = b && near(player.pos, b);
    // Turning the view counts as well: on foot the body only turns with a step.
    const faces = (h) => Math.sin(h) * (b.x - player.pos.x) / d + Math.cos(h) * (b.z - player.pos.z) / d >= 0.55;
    if (!d || !(faces(player.heading) || faces(G.cam?.yaw))) {
      G.ui?.help?.('Face the block with the satellite dish, then take the photo.', 3);
      return;
    }
    const token = {};
    const state = G.state;
    this.pending = token;
    try {
      const shot = await G.captureFrame?.(800, 450);
      if (shot?.size && this.pending === token && G.state === state) this.found(item);
    } catch {
      if (this.pending === token) G.ui?.notify?.('The camera did not save a picture.');
    } finally { if (this.pending === token) this.pending = null; }
  }

  update() {
    if (this.state !== G.state) this.reset();
    if (!this.state || !G.player || G.paused || !G.world || (G.mode && G.mode !== 'play')) return;
    const p = G.player.pos;
    let closest = null;
    let best = 4.5;
    // Hundreds of them all over the town: which are near is asked a few times a second.
    const look = !this.close || !(G.frame % 10);
    if (look) this.close = [];
    for (const item of look ? COLLECTIBLES : this.close) {
      if (this.state.collected[item.id]) continue;
      const d = near(p, item);
      if (look && d < 100) this.close.push(item);
      if (d < 75 && !this.marks.has(item.id) && G.marker) {
        const [, color, r] = types[item.kind];
        this.marks.set(item.id, G.marker({ x: item.x, z: item.z, r, color, kind: item.kind }));
      } else if (d > 95 && this.marks.has(item.id)) {
        this.marks.get(item.id)?.remove?.();
        this.marks.delete(item.id);
      }
      if (d < best) { closest = item; best = d; }
    }
    if (G.player.vehicle || G.missions?.active || G.activities?.active || G.shops?.active || G.phone?.shown) closest = null;
    if (closest && this.target !== closest) {
      G.ui?.help?.(closest.kind === 'cat' ? 'Look up toward the satellite dish. Camera or Interact to photograph.'
        : `Interact: Collect · ${types[closest.kind][0]}`, 4);
    }
    this.target = closest;
    if (!closest || this.pending) return;
    const interact = G.input?.hit?.('interact');
    if (closest.kind === 'cat') {
      if (interact || G.input?.hit?.('camera')) void this.photo(closest);
    } else if (interact) this.found(closest);
  }

  remove() {
    this.reset();
    for (const off of this.off) off();
  }
}

export function installCollect() {
  return (G.collect = new Collect());
}

if (!G.collect) G.collect = new Collect();

/** Civciv Arena gaming lounge: four playable games, lounge chat, KlipTube video site, and retro corner. */
import { clamp, createChip, recordScore } from './arcade/common.js';
import { playBlocks } from './arcade/blocks.js';
import { playLanes } from './arcade/lanes.js';
import { playCounter } from './arcade/counter.js';
import { playPark } from './arcade/park.js';
import { openDesktop } from './arcade/desktop.js';

let corePromise = null;
function loadCore() {
  if (!corePromise) corePromise = import('../core/g.js');
  return corePromise;
}

const GAMES = {
  counter: playCounter,
  lanes: playLanes,
  blocks: playBlocks,
  park: playPark,
};

export default {
  id: 'arcade',
  title: 'Civciv Arena',
  async play(opts = {}) {
    const core = await loadCore();
    const G = core.G;
    const stake = Math.max(0, Number(opts.stake) || 0);
    const difficulty = clamp(Number(opts.difficulty) || 1, 0.5, 1.8);
    const direct = typeof opts.game === 'string' && GAMES[opts.game] ? opts.game : null;
    const layer = G.ui.layer('mini mini-arcade');
    layer.innerHTML = '';
    layer.classList.add('arc-live');
    layer.classList.toggle('arc-touch', G.input?.device === 'touch' || G.settings?.touch === 'on');
    let chip = null;
    try {
      chip = createChip(G);
    } catch (e) {
      chip = null;
    }
    let result = { won: false, score: 0 };
    try {
      if (direct) {
        const host = document.createElement('div');
        host.className = 'arc-direct';
        layer.appendChild(host);
        let res = null;
        try {
          res = await GAMES[direct](host, { G, chip, difficulty, stake });
        } catch (e) {
          res = null;
        }
        const score = Math.max(0, Math.round(Number(res && res.score) || 0));
        if (score > 0 && !res.left) recordScore(direct, score);
        result = { won: !!(res && res.won), score, game: direct };
        if (res && res.left) result.left = true;
      } else {
        let res = null;
        try {
          res = await openDesktop(layer, { G, chip, stake, difficulty });
        } catch (e) {
          res = null;
        }
        const score = Math.max(0, Math.round(Number(res && res.score) || 0));
        const played = Math.max(0, Math.round(Number(res && res.played) || 0));
        result = { won: !!(res && res.won), score, played };
      }
    } finally {
      try {
        if (chip) chip.dispose();
      } catch (e) {
        /* audio already closed */
      }
      try {
        layer.remove?.();
      } catch (e) {
        /* the layer may already be detached */
      }
    }
    return result;
  },
};

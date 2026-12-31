/** Saved games as a file: to keep, or to carry to another browser or another machine. */
import { G } from '../core/g.js';

const SLOTS = [0, 1, 2, 3, 4, 5, 6, 9];
export const MARK = 'bursa-city-saves';

/** Everything saved, as text; null when there is nothing. */
export function pack(read) {
  const saves = {};
  for (const slot of SLOTS) {
    const s = read(slot);
    if (s) saves[slot] = s;
  }
  return Object.keys(saves).length ? JSON.stringify({ game: MARK, version: 1, at: new Date().toISOString(), saves }) : null;
}
/** What a file holds: { slot: game }, or null when it is none of ours. */
export function unpack(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (file?.game !== MARK || typeof file.saves !== 'object' || !file.saves) return null;
  const out = {};
  for (const slot of SLOTS) if (file.saves[slot] && typeof file.saves[slot] === 'object') out[slot] = file.saves[slot];
  return Object.keys(out).length ? out : null;
}

export function download() {
  const text = pack(G.readSlot);
  if (!text) return false;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = `bursa-city-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
/** Asks for a file and puts its games into their slots; how many came in, 0 when it was none of ours, null when nobody chose one. */
export function upload() {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    document.body.append(input);
    const end = (v) => {
      input.remove();
      done(v);
    };
    input.addEventListener('cancel', () => end(null));
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return end(null);
      const games = file.size < 2e7 ? unpack(await file.text()) : null;
      let n = 0;
      for (const slot in games) if (G.putSlot(Number(slot), games[slot])) n++;
      end(n);
    });
    input.click();
  });
}

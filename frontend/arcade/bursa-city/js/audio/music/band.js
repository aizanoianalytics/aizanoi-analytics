// The line from the scores to the band in the audio worklet (band-dsp.js). Without a worklet the scores play on the
// small synthesiser of engine.js, which is made of the browser's own nodes.
import { mtof } from './engine.js';

const URL_ = new URL('./band-dsp.js', import.meta.url);
const ready = new WeakMap();
/** True once this context has the band; asked again it answers at once. */
export function loadBand(ctx) {
  if (!ctx?.audioWorklet) return Promise.resolve(false);
  if (!ready.has(ctx)) ready.set(ctx, ctx.audioWorklet.addModule(URL_).then(() => { ready.set(ctx, true); return true; }, () => false));
  return Promise.resolve(ready.get(ctx));
}
export const hasBand = (ctx) => ready.get(ctx) === true;

let next = 1;
export class BandLink {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.node = new AudioWorkletNode(ctx, 'band', { numberOfInputs: 0, outputChannelCount: [2] });
    this.out = ctx.createGain();
    this.node.connect(this.out).connect(dest);
    this.list = [];
  }
  open(layers, o) {
    const id = next++;
    this.node.port.postMessage({ do: 'song', id, layers, ...o });
    return id;
  }
  /** Notes of one bar go over together. */
  flush(id) {
    if (this.list.length) this.node.port.postMessage({ do: 'notes', id, list: this.list });
    this.list = [];
  }
  close(id, at, fade) { this.node.port.postMessage({ do: 'end', id, at, fade }); }
  dispose() { this.node.port.postMessage({ do: 'close' }); this.node.disconnect(); }
}
export { mtof };

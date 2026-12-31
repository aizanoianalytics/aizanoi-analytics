/** Models travel packed by scripts/bursa-city/pack-models.mjs; this makes the plain GLB of them again. No imports, so that tests can run it. */

const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const four = (n) => (n + 3) & ~3;

/** `file`: an ArrayBuffer. What is not packed comes back as it is. */
export async function unglb(file) {
  const front = new DataView(file);
  if (front.getUint32(0) !== 0x42434d31) return file;
  const n = front.getUint32(4, true);
  const stream = new Blob([new Uint8Array(file, 8, n)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const b = new Uint8Array(await new Response(stream).arrayBuffer());
  const h = new DataView(b.buffer).getUint32(0, true);
  const { json, about, blobs } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + h)));
  // Every accessor gets a stretch of its own, then come the pictures.
  let end = 0;
  const views = [];
  const view = (length) => {
    views.push({ buffer: 0, byteOffset: end, byteLength: length });
    end = four(end + length);
    return views.length - 1;
  };
  for (const a of json.accessors) {
    a.bufferView = view(a.count * WIDTH[a.type] * SIZE[a.componentType]);
    delete a.byteOffset;
  }
  (json.images ?? []).forEach((im, i) => (im.bufferView = view(blobs[i])));
  json.bufferViews = views;
  json.buffers = [{ byteLength: end }];
  const head = new TextEncoder().encode(JSON.stringify(json));
  const start = 28 + four(head.length);
  const out = new ArrayBuffer(start + end);
  const dv = new DataView(out);
  [0x46546c67, 2, out.byteLength, four(head.length), 0x4e4f534a].forEach((v, i) => dv.setUint32(i * 4, v, true));
  new Uint8Array(out, 20, four(head.length)).fill(32).set(head);
  dv.setUint32(start - 8, end, true);
  dv.setUint32(start - 4, 0x004e4942, true);
  let at = 4 + h;
  json.accessors.forEach((a, i) => {
    const { count } = a, w = WIDTH[a.type], { w: bytes, r } = about[i];
    const to = new TYPES[a.componentType](out, start + views[a.bufferView].byteOffset, count * w);
    const all = count * w, wide = bytes === 2;
    for (let k = 0, q = at; k < w; k++) {
      let v = 0;
      const lo = r ? r[k * 2] : 0, step = r ? r[k * 2 + 1] : 1;
      for (let c = 0, o = k; c < count; c++, q++, o += w) {
        const z = wide ? b[q] | (b[q + all] << 8) : b[q];
        v = (v + ((z >>> 1) ^ -(z & 1))) & (wide ? 65535 : 255);
        to[o] = r ? lo + v * step : v;
      }
    }
    at += all * bytes;
  });
  let from = 8 + n;
  blobs.forEach((length, i) => {
    new Uint8Array(out, start + views[json.images[i].bufferView].byteOffset, length).set(new Uint8Array(file, from, length));
    from += length;
  });
  return out;
}

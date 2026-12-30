/**
 * The published copy has its large tables packed by tools/pack.mjs: 'BCP1', length in bytes, step, then a gzip stream
 * of 16-bit differences to the value `step` places before, zigzagged, all low bytes ahead of all high ones.
 */
export async function unpack(data) {
  const head = new DataView(data);
  if (data.byteLength < 12 || head.getUint32(0) !== 0x42435031) return data;
  const size = head.getUint32(4, true);
  const step = head.getUint32(8, true);
  const stream = new Blob([new Uint8Array(data, 12)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const b = new Uint8Array(await new Response(stream).arrayBuffer());
  const n = size >> 1;
  if (b.length !== n * 2) throw new Error('A map file arrived incomplete');
  const out = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const z = b[i] | (b[n + i] << 8);
    out[i] = ((z >>> 1) ^ -(z & 1)) + (i < step ? 0 : out[i - step]);
  }
  return out.buffer;
}

#!/usr/bin/env node
/**
 * Remove the bytes of a world GLB that nothing in it refers to.
 *
 * repair-world-glb.mjs drops displaced nodes but leaves their vertex data in the
 * file ("an unused entry costs nothing"). For the visitor it did cost something:
 * temple_of_zeus.glb was 1,100,660 bytes, of which 36,000 were ever drawn. This
 * script keeps exactly the accessors, buffer views, meshes and materials that
 * the scene reaches, copies their bytes unchanged, and renumbers the references.
 *
 * It refuses files using anything it does not understand (skins, animations,
 * images, sparse accessors, extensions) rather than dropping it silently.
 *
 * Usage: node scripts/compact-world-glb.mjs [--write] <file.glb>...
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const align4 = (n) => (n + 3) & ~3;

export function readGlb(file) {
  if (file.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB: bad magic');
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
  const binAt = 20 + jsonLength;
  const binLength = file.readUInt32LE(binAt);
  if (file.toString('ascii', binAt + 4, binAt + 8) !== 'BIN\0') throw new Error('second chunk is not BIN');
  return { json, bin: file.subarray(binAt + 8, binAt + 8 + binLength) };
}

export function writeGlb(json, bin) {
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonChunk = Buffer.concat([text, Buffer.alloc(align4(text.length) - text.length, 0x20)]);
  const binChunk = Buffer.concat([bin, Buffer.alloc(align4(bin.length) - bin.length)]);
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'ascii');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + jsonChunk.length + 8 + binChunk.length, 8);
  head.writeUInt32LE(jsonChunk.length, 12);
  head.write('JSON', 16, 'ascii');
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(binChunk.length, 0);
  binHead.write('BIN\0', 4, 'ascii');
  return Buffer.concat([head, jsonChunk, binHead, binChunk]);
}

/** Bytes of the BIN chunk that no reachable accessor uses. */
export function unusedBytes({ json, bin }) {
  const views = new Set();
  for (const mesh of json.meshes || []) {
    for (const p of mesh.primitives) {
      for (const a of [p.indices, ...Object.values(p.attributes)]) if (a !== undefined) views.add(json.accessors[a].bufferView);
    }
  }
  return bin.length - [...views].reduce((sum, v) => sum + align4(json.bufferViews[v].byteLength), 0);
}

export function compactGlb(file) {
  const { json, bin } = readGlb(file);
  for (const key of ['skins', 'animations', 'images', 'textures', 'extensionsUsed']) {
    if (json[key]?.length) throw new Error(`refusing to rewrite a GLB with ${key}`);
  }
  if (json.accessors.some((a) => a.sparse)) throw new Error('refusing to rewrite sparse accessors');

  const nodes = json.nodes;
  const reached = new Set();
  const visit = (i) => { reached.add(i); (nodes[i].children || []).forEach(visit); };
  (json.scenes || []).forEach((scene) => scene.nodes.forEach(visit));
  if (reached.size !== nodes.length) throw new Error('unreachable nodes: run repair-world-glb.mjs first');

  // Renumber on first use; the order of what stays does not change.
  const keep = (list, mark) => {
    const used = [...list.keys()].filter((i) => mark.has(i));
    return { items: used.map((i) => list[i]), at: new Map(used.map((old, i) => [old, i])) };
  };
  const meshes = keep(json.meshes, new Set(nodes.map((n) => n.mesh).filter((m) => m !== undefined)));
  const primitives = meshes.items.flatMap((m) => m.primitives);
  const accessors = keep(json.accessors, new Set(primitives.flatMap((p) => [p.indices, ...Object.values(p.attributes)]).filter((a) => a !== undefined)));
  const materials = keep(json.materials || [], new Set(primitives.map((p) => p.material).filter((m) => m !== undefined)));
  const views = keep(json.bufferViews, new Set(accessors.items.map((a) => a.bufferView)));

  const parts = [];
  let offset = 0;
  views.items = views.items.map((view) => {
    const start = view.byteOffset || 0;
    const bytes = bin.subarray(start, start + view.byteLength);
    parts.push(bytes, Buffer.alloc(align4(bytes.length) - bytes.length));
    const moved = { ...view, buffer: 0, byteOffset: offset };
    offset += align4(bytes.length);
    return moved;
  });

  const out = {
    ...json,
    nodes: nodes.map((n) => (n.mesh === undefined ? n : { ...n, mesh: meshes.at.get(n.mesh) })),
    meshes: meshes.items.map((m) => ({
      ...m,
      primitives: m.primitives.map((p) => ({
        ...p,
        attributes: Object.fromEntries(Object.entries(p.attributes).map(([k, a]) => [k, accessors.at.get(a)])),
        ...(p.indices === undefined ? {} : { indices: accessors.at.get(p.indices) }),
        ...(p.material === undefined ? {} : { material: materials.at.get(p.material) }),
      })),
    })),
    accessors: accessors.items.map((a) => ({ ...a, bufferView: views.at.get(a.bufferView) })),
    bufferViews: views.items,
    buffers: [{ byteLength: offset }],
  };
  if (json.materials) out.materials = materials.items;
  return writeGlb(out, Buffer.concat(parts));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  for (const path of args.filter((a) => a !== '--write')) {
    const before = readFileSync(path);
    const after = compactGlb(before);
    console.log(`${path}: ${before.length} -> ${after.length} bytes${write ? '' : ' (dry run, pass --write)'}`);
    if (write && after.length < before.length) writeFileSync(path, after);
  }
}

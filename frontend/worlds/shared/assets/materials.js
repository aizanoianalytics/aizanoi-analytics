/**
 * materials.js — Universal PBR Material Library with Procedural Canvas Textures
 * Shared Asset Engine · Aizanoi Analytics unified worlds runtime
 *
 * Supports Classical Greek, Imperial Roman, and Aizanoi Phrygian materials.
 * Generates zero-dependency procedural textures and bump maps on CanvasTexture.
 */

import * as THREE from '../vendor/three.module.js';

/* ── Procedural Canvas Texture Generators ─────────────────── */

const textureCache = new Map();

function createProceduralTexture(name, drawFn, size = 512) {
  if (textureCache.has(name)) return textureCache.get(name);
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); // painted by the CPU: the upload reads it anyway

  drawFn(ctx, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 8; // grazing-angle sharpness on monuments — biggest single visual win
  texture.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(name, texture);
  return texture;
}

function createBumpTexture(name, drawFn, size = 512) {
  if (textureCache.has(name)) return textureCache.get(name);
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); // painted by the CPU: the upload reads it anyway
  drawFn(ctx, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  // Bump maps encode height, not color — never treat them as sRGB.
  texture.colorSpace = THREE.NoColorSpace;
  textureCache.set(name, texture);
  return texture;
}

// 1. Pentelic / Classical Marble — layered veins + warm patina blotches
function getMarbleTexture() {
  return createProceduralTexture('marble', (ctx, s) => {
    ctx.fillStyle = '#f6f0e4';
    ctx.fillRect(0, 0, s, s);

    // Broad warm patina wash (sun-aged stone, breaks the flat CG white)
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = 30 + Math.random() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const warm = Math.random() > 0.5;
      g.addColorStop(0, warm ? 'rgba(214, 192, 158, 0.10)' : 'rgba(168, 178, 190, 0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Primary mineral veins
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(180, 160, 135, 0.30)' : 'rgba(130, 120, 110, 0.20)';
      let x = (i * 45) % s;
      let y = 0;
      ctx.moveTo(x, y);
      while (y < s) {
        x += (Math.sin(y * 0.04 + i) * 6) + (Math.cos(y * 0.015) * 3);
        y += 6;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Fine secondary veins (close-up realism)
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(120, 110, 100, 0.12)';
      let x = Math.random() * s, y = 0;
      ctx.moveTo(x, y);
      while (y < s) {
        x += Math.sin(y * 0.09 + i * 2.1) * 3;
        y += 8;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

function getMarbleBump() {
  return createBumpTexture('marble_bump', (ctx, s) => {
    // Written, never read back: fetching pixels from a canvas can cost a second.
    const imgData = ctx.createImageData(s, s);
    for (let i = 0; i < imgData.data.length; i += 4) {
      imgData.data[i] = imgData.data[i + 1] = imgData.data[i + 2] = 120 + Math.random() * 16;
      imgData.data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  });
}

// 2. Travertine Stone Blocks — banded sediment + per-block tone shift
function getTravertineTexture() {
  return createProceduralTexture('travertine', (ctx, s) => {
    ctx.fillStyle = '#dfd5be';
    ctx.fillRect(0, 0, s, s);

    // Per-block tonal shift (64px coursing) — kills the wallpaper repeat read
    for (let by = 0; by < s; by += 64) {
      for (let bx = 0; bx < s; bx += 64) {
        const t = (Math.random() - 0.5) * 14;
        ctx.fillStyle = `rgba(${118 + t},${104 + t},${86 + t},0.16)`;
        ctx.fillRect(bx, by, 64, 64);
      }
    }

    // Horizontal porous lacunae bands
    for (let y = 0; y < s; y += 8) {
      ctx.fillStyle = 'rgba(160, 145, 125, 0.22)';
      for (let x = 0; x < s; x += 12) {
        if (Math.random() > 0.45) {
          const w = 4 + Math.random() * 12;
          ctx.fillRect(x, y + Math.random() * 3, w, 2);
        }
      }
    }
    // Sparse dark pits (travertine voids)
    ctx.fillStyle = 'rgba(70, 60, 50, 0.35)';
    for (let i = 0; i < 90; i++) {
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    // Block joints (every 64px)
    ctx.strokeStyle = 'rgba(90, 80, 70, 0.4)';
    ctx.lineWidth = 2;
    for (let y = 0; y < s; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    }
    for (let x = 0; x < s; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke();
    }
  });
}

function getTravertineBump() {
  return createBumpTexture('travertine_bump', (ctx, s) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#505050';
    for (let i = 0; i < 180; i++) {
      ctx.fillRect(Math.random() * s, Math.random() * s, Math.random() * 8 + 2, 2);
    }
    ctx.strokeStyle = '#202020';
    ctx.lineWidth = 3;
    for (let y = 0; y < s; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    }
  });
}

// 3. Roman Brick (Opus Testaceum)
function getRomanBrickTexture() {
  return createProceduralTexture('roman_brick', (ctx, s) => {
    ctx.fillStyle = '#dfd6c6'; // Mortar base
    ctx.fillRect(0, 0, s, s);

    const brickH = 16;
    const brickW = 48;
    const rows = s / brickH;

    for (let r = 0; r < rows; r++) {
      const y = r * brickH + 2;
      const offset = (r % 2) * (brickW / 2);
      for (let x = -brickW; x < s + brickW; x += brickW + 3) {
        const tone = Math.random() * 25 - 12;
        const rVal = Math.min(255, Math.max(0, 175 + tone));
        const gVal = Math.min(255, Math.max(0, 85 + tone * 0.6));
        const bVal = Math.min(255, Math.max(0, 55 + tone * 0.4));
        ctx.fillStyle = `rgb(${rVal},${gVal},${bVal})`;
        ctx.fillRect(x + offset, y, brickW, brickH - 3);
      }
    }
  });
}

function getRomanBrickBump() {
  return createBumpTexture('roman_brick_bump', (ctx, s) => {
    ctx.fillStyle = '#404040'; // Low mortar
    ctx.fillRect(0, 0, s, s);

    const brickH = 16;
    const brickW = 48;
    ctx.fillStyle = '#c0c0c0'; // Raised brick face
    for (let r = 0; r < s / brickH; r++) {
      const y = r * brickH + 2;
      const offset = (r % 2) * (brickW / 2);
      for (let x = -brickW; x < s + brickW; x += brickW + 3) {
        ctx.fillRect(x + offset, y, brickW, brickH - 3);
      }
    }
  });
}

// 4. Terracotta Roof Tiles (Imbrex & Tegula) — dust-worn clay, not neon brick
function getRoofTileTexture() {
  return createProceduralTexture('roof_tile', (ctx, s) => {
    ctx.fillStyle = '#a06048';
    ctx.fillRect(0, 0, s, s);

    const tileW = 20;
    for (let x = 0; x < s; x += tileW) {
      const grad = ctx.createLinearGradient(x, 0, x + tileW, 0);
      grad.addColorStop(0, 'rgba(60, 25, 10, 0.45)');
      grad.addColorStop(0.3, 'rgba(230, 130, 80, 0.3)');
      grad.addColorStop(0.7, 'rgba(200, 100, 60, 0.1)');
      grad.addColorStop(1, 'rgba(40, 15, 5, 0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, tileW, s);
    }
  });
}

/** Uneven courses of slabs that wrap at the edges: the colour and the height map must agree. */
function pavingSlabs(s) {
  const slabs = [];
  const rows = 14;
  for (let r = 0; r < rows; r++) {
    const y = (r * s) / rows;
    const count = 9 + Math.floor(pavingNoise(r, 3) * 4);
    const cuts = Array.from({ length: count }, (_, i) => ((i + 0.55 * (pavingNoise(i, r * 7) - 0.5) + (r % 2) * 0.5) * s) / count);
    cuts.forEach((x, i) => {
      const w = (i + 1 < count ? cuts[i + 1] : cuts[0] + s) - x;
      slabs.push([x, y, w, s / rows]);
      if (x + w > s) slabs.push([x - s, y, w, s / rows]);
      if (x < 0) slabs.push([x + s, y, w, s / rows]);
    });
  }
  return slabs;
}

/** Repeatable 0..1 value for a pair of numbers. */
function pavingNoise(a, b) {
  const v = Math.sin((Math.floor(a) + 512) % 512 * 12.9898 + Math.floor(b) * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** Fine light and dark grain, so a surface still has detail an arm's length away. */
function speckle(ctx, s, count, strength) {
  for (let i = 0; i < count; i++) {
    const light = Math.random() > 0.5;
    ctx.fillStyle = `rgba(${light ? '255,250,238' : '70,58,42'},${Math.random() * strength})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

// Dry plateau soil with worn patches and tufts of summer grass.
function getGroundTexture() {
  return createProceduralTexture('ground', (ctx, s) => {
    ctx.fillStyle = '#ab9a78';
    ctx.fillRect(0, 0, s, s);
    const blot = (x, y, r, rgb, alpha) => {
      // Drawn on the neighbouring tiles too, so the repeat has no seam.
      for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
        if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue;
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(${rgb},${alpha})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    };
    for (let i = 0; i < 70; i++) {
      blot(Math.random() * s, Math.random() * s, 20 + Math.random() * 70, ['128,116,74', '196,178,142', '118,98,70'][i % 3], 0.22);
    }
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * s, y = Math.random() * s;
      ctx.strokeStyle = `rgba(${Math.random() > 0.4 ? '112,112,62' : '176,160,108'},${0.25 + Math.random() * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 5, y - 2 - Math.random() * 4);
      ctx.stroke();
    }
    speckle(ctx, s, 7000, 0.16);
  });
}

// Ashlar limestone: quiet courses, no veins (those belong to marble).
function getLimestoneTexture() {
  return createProceduralTexture('limestone', (ctx, s) => {
    ctx.fillStyle = '#f0ead9';
    ctx.fillRect(0, 0, s, s);
    const rows = 10;
    for (let r = 0; r < rows; r++) {
      const y = (r * s) / rows;
      for (let i = 0; i < 6; i++) {
        const x = ((i + (r % 2) * 0.5) * s) / 6;
        const tone = pavingNoise(i + 40, r + 9);
        for (const ox of [0, -s]) {
          ctx.fillStyle = tone > 0.5 ? `rgba(255,250,236,${(tone - 0.5) * 0.5})` : `rgba(150,130,98,${(0.5 - tone) * 0.4})`;
          ctx.fillRect(x + ox, y, s / 6, s / rows);
          ctx.fillStyle = 'rgba(96,82,60,0.32)';
          ctx.fillRect(x + ox, y, 1.5, s / rows);
        }
      }
      ctx.fillStyle = 'rgba(96,82,60,0.36)';
      ctx.fillRect(0, y, s, 1.5);
    }
    speckle(ctx, s, 9000, 0.14);
  });
}

// Paving height field — deep joints between stones, gentle per-stone dome.
// Gives streets depth under raking light.
function getRoadBump() {
  return createBumpTexture('road_bump', (ctx, s) => {
    ctx.fillStyle = '#404040'; // deep mortar
    ctx.fillRect(0, 0, s, s);
    for (const [x, y, w, h] of pavingSlabs(s)) {
      const tone = 160 + pavingNoise(x, y) * 40;
      ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 5);
      ctx.fill();
    }
  });
}

// 5. Cobblestone / Roman Road Paving
function getRoadTexture() {
  return createProceduralTexture('road_stone', (ctx, s) => {
    ctx.fillStyle = '#857a66'; // Dust-filled joints
    ctx.fillRect(0, 0, s, s);
    for (const [x, y, w, h] of pavingSlabs(s)) {
      const tone = pavingNoise(x, y);
      ctx.fillStyle = `rgb(${182 + tone * 26 | 0},${171 + tone * 25 | 0},${150 + tone * 26 | 0})`;
      ctx.beginPath();
      ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, 4);
      ctx.fill();
    }
    speckle(ctx, s, 5200, 0.10);
  });
}

// 6. Wood Planks
function getWoodTexture() {
  return createProceduralTexture('wood', (ctx, s) => {
    ctx.fillStyle = '#654830';
    ctx.fillRect(0, 0, s, s);

    const plankH = 32;
    for (let y = 0; y < s; y += plankH) {
      // Plank seam
      ctx.fillStyle = 'rgba(20, 12, 6, 0.55)';
      ctx.fillRect(0, y, s, 2);

      // Grain fibers
      ctx.fillStyle = 'rgba(45, 30, 18, 0.2)';
      for (let j = 0; j < 8; j++) {
        ctx.fillRect(0, y + Math.random() * plankH, s, 1);
      }
    }
  });
}

// 8. Aged Plaster / Mudbrick Wash (residential quarters)
function getPlasterTexture() {
  return createProceduralTexture('plaster', (ctx, s) => {
    ctx.fillStyle = '#e2d8c6';
    ctx.fillRect(0, 0, s, s);
    // Trowel sweeps
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = `rgba(150, 135, 115, ${0.05 + Math.random() * 0.06})`;
      ctx.lineWidth = 2 + Math.random() * 5;
      ctx.beginPath();
      const y = Math.random() * s;
      ctx.moveTo(-10, y);
      ctx.bezierCurveTo(s * 0.3, y + (Math.random() - 0.5) * 30, s * 0.7, y + (Math.random() - 0.5) * 30, s + 10, y);
      ctx.stroke();
    }
    // Weather streaks (rain wash under eaves)
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * s;
      ctx.fillStyle = `rgba(110, 95, 75, ${0.04 + Math.random() * 0.05})`;
      ctx.fillRect(x, Math.random() * s * 0.4, 1 + Math.random() * 2, 20 + Math.random() * 60);
    }
    // Exposed brick patches where plaster failed
    for (let i = 0; i < 7; i++) {
      if (Math.random() > 0.5) continue;
      ctx.fillStyle = 'rgba(160, 90, 60, 0.25)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 12 + Math.random() * 30, 8 + Math.random() * 18);
    }
  });
}

// 9. Classical Column Fluting Bump Map
export function getColumnFlutingBump(flutes = 20) {
  const name = flutes === 20 ? 'column_fluting_bump' : `column_fluting_bump_${flutes}`;
  const texture = createBumpTexture(name, (ctx, s) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);

    // Vertical stripes: each flute is a smooth sine-valley
    for (let x = 0; x < s; x++) {
      const angle = (x / s) * flutes * Math.PI * 2;
      // High (ridge / arris) at edges, low (trough / valley) at center of flute
      const val = Math.round(128 + 120 * Math.cos(angle));
      ctx.fillStyle = `rgb(${val},${val},${val})`;
      ctx.fillRect(x, 0, 1, s);
    }
  });
  if (texture) {
    texture.repeat.set(2, 1);
  }
  return texture;
}

/**
 * Applies column fluting bump map to a column shaft mesh.
 * Clones the material so fluting applies strictly to the shaft and does not mutate shared capitals/bases.
 * @param {THREE.Mesh} mesh - Column shaft mesh
 * @param {object} [options]
 * @param {number} [options.flutes=20] - Number of flutes across circumference
 */
export function applyColumnFluting(mesh, { flutes = 20 } = {}) {
  if (!mesh || !mesh.material) return;
  const bump = getColumnFlutingBump(flutes);
  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map(m => m.clone());
    for (const m of mesh.material) {
      m.bumpMap = bump;
      m.bumpScale = 0.05;
      m.needsUpdate = true;
    }
  } else {
    mesh.material = mesh.material.clone();
    mesh.material.bumpMap = bump;
    mesh.material.bumpScale = 0.05;
    mesh.material.needsUpdate = true;
  }
  // The grooves follow the shaft's own unwrapped surface, not a grid in metres.
  for (const m of [mesh.material].flat()) m.userData.tile = undefined;
  if (bump) {
    // One full wrap of the shaft = exactly `flutes` grooves.
    bump.repeat.set(1, 1);
  }
}

/* ── Universal Material Definitions ──────────────────────── */

export const MATERIAL_DEFINITIONS = {
  // ──── Greek Classical Palette ────
  marble:          { roughness: 0.48, metalness: 0.00, color: 0xfaf3e6, bumpScale: 0.02 },
  limestone:       { roughness: 0.80, metalness: 0.00, color: 0xe6dabf },
  poros:           { roughness: 0.88, metalness: 0.00, color: 0xc8b894, bumpScale: 0.06 },
  plaster:         { roughness: 0.70, metalness: 0.00, color: 0xe8e0d4 },
  plasterAged:     { roughness: 0.82, metalness: 0.00, color: 0xc8bca6 },
  terracotta:      { roughness: 0.74, metalness: 0.00, color: 0xba663e },
  roofTile:        { roughness: 0.78, metalness: 0.00, color: 0xf0d8c4, bumpScale: 0.05 },
  // Metals reflect their surroundings and nothing else; the scene has no
  // reflection map, so a true metal is black. Half metal keeps the hue.
  bronze:          { roughness: 0.42, metalness: 0.35, color: 0xa87a3c },
  bronzePatina:    { roughness: 0.52, metalness: 0.58, color: 0x628268 },
  verdigrisBronze: { roughness: 0.65, metalness: 0.38, color: 0x42735d },
  coal:            { roughness: 0.90, metalness: 0.00, color: 0xff4400, emissive: 0xff2200, emissiveIntensity: 0.9 },
  goldLeaf:        { roughness: 0.34, metalness: 0.35, color: 0xd8aa38 },

  // ──── Roman Imperial Palette ────
  travertine:          { roughness: 0.58, metalness: 0.02, color: 0xdfd6c2, bumpScale: 0.04 },
  romanBrick:          { roughness: 0.86, metalness: 0.00, color: 0xf2dccb, bumpScale: 0.06 },
  romanBrickWeathered: { roughness: 0.90, metalness: 0.00, color: 0xc4a894, bumpScale: 0.06 },
  scorchedBrick:       { roughness: 0.88, metalness: 0.00, color: 0x4a342e, bumpScale: 0.08 },
  charredWood:     { roughness: 0.95, metalness: 0.00, color: 0x221f1c },
  rubbleStone:     { roughness: 0.92, metalness: 0.00, color: 0x9a8f82, bumpScale: 0.06 },
  overgrownGrass:  { roughness: 0.85, metalness: 0.00, color: 0x4c6b32 },
  porphyry:        { roughness: 0.35, metalness: 0.05, color: 0x6c2a38, bumpScale: 0.02 },
  tufa:            { roughness: 0.90, metalness: 0.00, color: 0x8a7862, bumpScale: 0.08 },
  concrete:        { roughness: 0.82, metalness: 0.00, color: 0x9e988e, bumpScale: 0.04 },
  marbleColosseum: { roughness: 0.55, metalness: 0.02, color: 0xdcd2be, bumpScale: 0.03 },
  frescoRed:       { roughness: 0.65, metalness: 0.00, color: 0x8c2824 },
  frescoYellow:    { roughness: 0.65, metalness: 0.00, color: 0xd2a842 },

  // ──── Contemporary Architectural ────
  glassCurtain:    { roughness: 0.08, metalness: 0.15, color: 0x82c6de, transparent: true, opacity: 0.45 },
  structuralSteel: { roughness: 0.45, metalness: 0.35, color: 0x4a5460 },
  aluminumAnodized:{ roughness: 0.22, metalness: 0.72, color: 0xc8d0d8 },
  sailFabric:      { roughness: 0.88, metalness: 0.00, color: 0xeae2cf },
  altarStone:      { roughness: 0.50, metalness: 0.02, color: 0xd6cbb8, bumpScale: 0.04 },

  // ──── Shared Environmental ────
  ground:          { roughness: 1.00, metalness: 0.00, color: 0xffffff, vertexColors: true },
  road:            { roughness: 0.92, metalness: 0.00, color: 0xe8dcc4, bumpScale: 0.06 },
  wood:            { roughness: 0.80, metalness: 0.00, color: 0xe8d6c4, bumpScale: 0.04 },
  woodPlanks:      { roughness: 0.80, metalness: 0.00, color: 0xfff0e0, bumpScale: 0.05 },
  foliage:         { roughness: 0.80, metalness: 0.00, color: 0x587844 },
  foliageDark:     { roughness: 0.82, metalness: 0.00, color: 0x2e5330, emissive: 0x2e5330, emissiveIntensity: 0.30 },
  trunk:           { roughness: 0.92, metalness: 0.00, color: 0x54402c, bumpScale: 0.06 },
  waterSurface:    { roughness: 0.08, metalness: 0.20, color: 0x3a6a7a, transparent: true, opacity: 0.75 },
};

/** Size of one texture tile in metres: course height, brick and cobble read at eye level. */
const TILE_METRES = {
  marble: 6, limestone: 6, travertine: 5, marbleColosseum: 5,
  romanBrick: 4, romanBrickWeathered: 4, roofTile: 7,
  road: 8, wood: 2.4, woodPlanks: 2.4, plaster: 6, plasterAged: 6,
};

const cache = new Map();

/**
 * Get or create a cached PBR MeshStandardMaterial with procedural textures applied.
 * @param {string} name
 * @param {object} [overrides]
 * @returns {THREE.MeshStandardMaterial}
 */
export function getMaterial(name, overrides = {}) {
  const cacheKey = overrides && Object.keys(overrides).length > 0 ? `${name}:${JSON.stringify(overrides)}` : name;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const def = MATERIAL_DEFINITIONS[name] || MATERIAL_DEFINITIONS.plaster;
  const mat = new THREE.MeshStandardMaterial({ ...def, ...overrides });

  // Attach procedural texture maps and bump maps where applicable
  if (name === 'ground') {
    mat.map = getGroundTexture();
  } else if (name === 'limestone') {
    mat.map = getLimestoneTexture();
  } else if (name === 'marble') {
    mat.map = getMarbleTexture();
    mat.bumpMap = getMarbleBump();
    mat.bumpScale = def.bumpScale || 0.02;
  } else if (name === 'travertine' || name === 'marbleColosseum') {
    mat.map = getTravertineTexture();
    mat.bumpMap = getTravertineBump();
    mat.bumpScale = def.bumpScale || 0.04;
  } else if (name === 'romanBrick' || name === 'romanBrickWeathered') {
    mat.map = getRomanBrickTexture();
    mat.bumpMap = getRomanBrickBump();
    mat.bumpScale = def.bumpScale || 0.05;
  } else if (name === 'roofTile') {
    mat.map = getRoofTileTexture();
    mat.bumpScale = def.bumpScale || 0.05;
  } else if (name === 'road') {
    mat.map = getRoadTexture();
    mat.bumpMap = getRoadBump();
    mat.bumpScale = def.bumpScale || 0.06;
  } else if (name === 'wood' || name === 'woodPlanks') {
    mat.map = getWoodTexture();
    mat.bumpScale = def.bumpScale || 0.04;
  } else if (name === 'plaster' || name === 'plasterAged') {
    mat.map = getPlasterTexture();
    mat.bumpScale = 0.02;
  }

  if (mat.map) {
    // Everything static is laid out in metres when it is batched (engine/batch.js).
    mat.userData.tile = TILE_METRES[name];
  }

  cache.set(cacheKey, mat);
  return mat;
}

// ──── Evidence Confidence Tints ────

export const EVIDENCE_COLORS = {
  archaeological:         0x77b989, // Green
  documented:             0xd2c678, // Ochre
  plausible:              0xd59a55, // Terracotta
  atmospheric:            0xc98778, // Neutral rose
  'atmospheric/inferred': 0xc98778,
  hypothetical:           0xc98778,
  disputed:               0xc66b78, // Crimson
};

const evidenceCache = new Map();

/**
 * Get color-coded material for historical certainty layers.
 * @param {string} level
 * @returns {THREE.MeshStandardMaterial}
 */
export function getEvidenceMaterial(level) {
  if (evidenceCache.has(level)) return evidenceCache.get(level);

  const color = EVIDENCE_COLORS[level] || 0xffffff;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.65,
    metalness: 0.10,
    transparent: true,
    opacity: 0.82,
  });
  evidenceCache.set(level, mat);
  return mat;
}

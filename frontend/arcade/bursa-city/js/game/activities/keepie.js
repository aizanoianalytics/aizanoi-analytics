import { G, clamp } from '../../core/g.js';
import { clock, gap } from './locations.js';

export const tiers = [
  { name: 'Warm-up · 12 touches · 450 TL', board: 'warmup', target: 12, lives: 3, gravity: 4.5, kick: 4.5, reward: 450 },
  { name: 'Matchday Crowd · 24 touches · 950 TL', board: 'crowd', target: 24, lives: 2, gravity: 5.5, kick: 4.9, reward: 950 },
  { name: 'Timsah Record · 40 touches · 1,800 TL', board: 'record', target: 40, lives: 1, gravity: 6.4, kick: 5.3, reward: 1800 },
];

function makeFootballTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f5f4ee';
  ctx.fillRect(0, 0, 256, 128);
  // Classic football panel seams & dark-green/charcoal patches (Bursa green & white feel)
  ctx.strokeStyle = '#c5c7c2';
  ctx.lineWidth = 2;
  for (let x = 0; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  const drawPatch = (cx, cy, r, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };
  const rows = [
    [24, '#136b32'], [64, '#1e2220'], [104, '#136b32'],
  ];
  for (const [cy, col] of rows) {
    for (let cx = (cy === 64 ? 16 : 0); cx <= 256; cx += 48) {
      drawPatch(cx, cy, 12, col);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBallMesh(origin) {
  if (!G.scene || !G.THREE) return null;
  const THREE = G.THREE;
  const tex = makeFootballTexture(THREE);
  const geo = new THREE.SphereGeometry(0.14, 18, 12);
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0xf4f2ea,
    map: tex || null,
    roughness: 0.45,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.position.set(origin.x, origin.y + 1.4, origin.z);
  const ringGeo = new THREE.CircleGeometry(0.26, 20);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x0b1610,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(ringGeo, ringMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(origin.x, origin.y + 0.03, origin.z);
  G.scene.add(mesh, shadow);
  return {
    mesh,
    shadow,
    dispose() {
      mesh.removeFromParent();
      shadow.removeFromParent();
      geo.dispose();
      mat.dispose();
      tex?.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}

export default {
  id: 'keepie',
  title: 'Forecourt Keepie-Uppie',
  place: 'bursa_stadium',
  brief: 'Keep the football off the stadium forecourt stones. Time each volley as the ball drops into the kick zone.',
  unlock: () => clock() >= 8 && clock() < 23,
  async run(a) {
    const spot = a.place('bursa_stadium');
    await a.goto(spot, { r: 10, vehicle: false, text: 'Step onto the stadium forecourt on foot.' });
    const tier = tiers[await a.choose('Forecourt Keepie-Uppie', tiers.map((t) => t.name))];
    const baseY = G.world.height(spot.x, spot.z);
    const heading = G.player.heading ?? 0;
    const anchor = {
      x: G.player.pos.x + Math.sin(heading) * 0.9,
      y: baseY,
      z: G.player.pos.z + Math.cos(heading) * 0.9,
    };
    const prop = makeBallMesh(anchor);
    if (prop) a.own(() => prop.dispose());
    const heightBar = a.bar('Ball drop · Kick in sweet spot');
    const ball = { y: 1.55, vy: 1.4, touches: 0, drops: 0, perfect: 0, lives: tier.lives, spin: 0 };
    const jumpKey = G.input?.label?.('jump');
    a.help(`Press Interact${jumpKey ? ` or ${jumpKey}` : ''} as the ball drops near your boot.`);
    const hitKick = () => G.input?.hit?.('interact') || G.input?.hit?.('jump') || G.input?.hit?.('ok');
    let cooldown = 0;
    await a.until('keepie', { ball, tier, spot }, (dt) => {
      if (G.player.vehicle || gap(G.player.pos, spot) > 16) a.fail('Stay on the stadium forecourt.');
      const h = G.player.heading ?? heading;
      anchor.x = G.player.pos.x + Math.sin(h) * 0.9;
      anchor.z = G.player.pos.z + Math.cos(h) * 0.9;
      anchor.y = G.world.height(anchor.x, anchor.z);
      const step = Math.min(dt, 0.08);
      cooldown = Math.max(0, cooldown - step);
      ball.vy -= tier.gravity * step;
      ball.y += ball.vy * step;
      const inZone = ball.y >= 0.05 && ball.y <= 1.2 && ball.vy <= 0.55;
      if (hitKick() && cooldown <= 0) {
        if (inZone) {
          const lowVolley = ball.y <= 0.56;
          if (lowVolley) ball.perfect++;
          ball.touches++;
          ball.vy = tier.kick + (ball.touches % 3) * 0.16;
          ball.spin = (ball.touches % 2 ? 1 : -1) * (2.5 + ball.touches * 0.06);
          cooldown = 0.18;
          G.audio?.play?.('punch', { at: anchor, rate: lowVolley ? 1.5 : 1.35, volume: 0.5 });
          if (lowVolley) G.audio?.ui?.('ok');
          if (ball.touches >= tier.target) return true;
        } else {
          a.help(ball.y > 1.2 ? 'Wait for the ball to drop closer to your foot.' : 'Too late — catch it on the way down!');
          cooldown = 0.15;
        }
      }
      if (ball.y <= 0) {
        ball.drops++;
        ball.lives--;
        G.audio?.play?.('land', { at: anchor, rate: 1.5, volume: 0.6 });
        G.audio?.ui?.('error');
        if (ball.lives <= 0) a.fail(`Ball dropped after ${ball.touches}/${tier.target} touches.`);
        ball.y = 1.55;
        ball.vy = 1.4;
        a.help(`Dropped! ${ball.lives} ${ball.lives === 1 ? 'chance' : 'chances'} left.`);
      }
      if (prop) {
        const sway = Math.sin(ball.touches * 1.1) * 0.18;
        const bx = anchor.x + sway;
        prop.mesh.position.set(bx, anchor.y + Math.max(0.14, ball.y), anchor.z);
        prop.mesh.rotation.x += step * 4.5;
        prop.mesh.rotation.z += step * ball.spin;
        const s = clamp(1.15 - ball.y * 0.35, 0.45, 1.15);
        prop.shadow.position.set(bx, anchor.y + 0.03, anchor.z);
        prop.shadow.scale.set(s, s, 1);
      }
      heightBar.set(clamp(ball.y / 2.2, 0, 1));
      const zoneTag = inZone ? ' · KICK NOW!' : '';
      a.objective(`Keepie-Uppie ${ball.touches}/${tier.target} · Drops ${ball.drops}/${tier.lives}${zoneTag}`);
      return a.pending;
    });
    heightBar.remove();
    const bonus = ball.perfect * 15;
    const grade = ball.drops === 0 ? 3 : ball.drops === 1 ? 2 : 1;
    return { reward: tier.reward + bonus, score: ball.touches * 10 + ball.perfect * 5, grade, board: tier.board };
  },
};

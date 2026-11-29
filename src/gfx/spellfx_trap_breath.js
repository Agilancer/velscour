// Channelled breath cones and the goo beam (phase 2b, docs/SPELL_FX.md "Every ability"), for the hero's beams that have
// no look of their own (bm.H null): a poison cone is a churning green-black miasma rolling out of the weapon to the
// cone's reach (flies in it, bile spat, a stained wedge of floor); an arcane cone is white light caught in a floating
// prism and fanned into six refracted spectral bands, each stopped by the walls; a goo beam is a thick ropy stream
// sagging under its own weight, lumps travelling down it, drips falling off it, a splash and a spreading pool where it
// lands. Used by spellfx_trap.js.
import { G } from '../state.js';
import { spawn, addDecal } from './vfx.js';
import { castOrigin } from './heldart.js';
import {
  glow, hot, star, floorGlow, floorPath, puffSprite, light, lowFx, deep, easeOut, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, noise1, curl,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const PI = Math.PI;
const HALF = 0.5; // the cone's hitbox half-angle (hazards.js BeamCh.fire)
const ray = (x, y, a, L) => (G.world ? G.world.map.rayLength(x, y, a, L) : L);
/** in fast, out over the channel's last moments */
const fadeOf = (bm, tin = 0.12, tout = 0.22) => clamp(Math.min(bm.t / tin, (bm.dur - bm.t) / tout), 0, 1);
const mine = (bm) => !bm.H && !bm.instant && bm.src && bm.src.isPlayer;

// ---------------------------------------------------------------- the floor wedge a cone covers (walls stop each ray)
function wedge(bm, n = 10) {
  const s = bm.src, p = new Path2D(), [x0, y0] = P(s.x, s.y);
  p.moveTo(x0, y0);
  for (let i = 0; i <= n; i++) { const a = bm.ang - HALF + (2 * HALF * i) / n, l = ray(s.x, s.y, a, bm.len); p.lineTo(...P(s.x + Math.cos(a) * l, s.y + Math.sin(a) * l)); }
  p.closePath();
  return p;
}

// ---------------------------------------------------------------- poison: the miasma
const MIASMA = ['#24360c', '#1e2c0a', '#162008', '#0e1406'];
const MIASMA_LIT = ['#a8e040', '#72b820', '#3e8410', '#1c4808'];
const swirl = (p, dt) => { const [cx, cy] = curl(p.x * 0.9 + p.max * 3, p.y * 0.9); p.vx += cx * dt * 5; p.vy += cy * dt * 5; };
const buzz = (p, dt) => { p.vx += rand(-1, 1) * 70 * dt; p.vy += rand(-1, 1) * 70 * dt; p.vz += rand(-1, 1) * 900 * dt; p.vz *= 0.9; };
function miasmaTick(bm, dt) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), L = bm.len, lo = lowFx();
  bm._m = (bm._m || 0) + dt * 60;
  while (bm._m >= 1) {
    bm._m -= 1; bm._n = (bm._n || 0) + 1;
    const n = bm._n;
    if (lo && n % 2) continue;
    for (const lit of [false, true]) { // dark volume, and a sick glow inside it
      const a = bm.ang + rand(-0.42, 0.42), sp = rand(5.2, 7.2), life = (L / sp) * rand(0.82, 1);
      spawn({ type: 'puff', x: ox + Math.cos(a) * 0.15, y: oy + Math.sin(a) * 0.15, z: oz - 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: -(oz - 12) / life, drag: 0.3, life,
        size: 4, size1: lit ? 13 + L * 2.4 : 17 + L * 3, ramp: lit ? MIASMA_LIT : MIASMA, alpha: lit ? 0.42 : 0.6, add: lit, v: randi(0, 3), rot: rand(TAU), vr: rand(-1.4, 1.4), upd: swirl });
    }
    if (n % 3 === 0) { // bile spat with it
      const a = bm.ang + rand(-0.35, 0.35), sp = rand(5, 7.5);
      spawn({ type: 'spark', x: ox, y: oy, z: oz - 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(10, 60), g: 300, drag: 0.4, life: rand(0.35, 0.55), size: rand(1.3, 1.9), len: 8, ramp: ['#e0ff80', '#9ad830', '#4a8a14'], hotV: 9999, add: false });
    }
    if (n % 4 === 0) { // flies riding the cloud
      const a = bm.ang + rand(-0.4, 0.4), sp = rand(2.5, 4.5);
      spawn({ type: 'spark', x: ox + Math.cos(a) * 0.5, y: oy + Math.sin(a) * 0.5, z: rand(12, 30), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2, life: rand(0.7, 1), size: 1.7, len: 3, stretch: 0.02, ramp: ['#0a0c04'], hotV: 9999, add: false, upd: buzz });
    }
    if (n % 5 === 0) { const a = bm.ang + rand(-0.45, 0.45), d = rand(0.4, 1) * L; spawn({ type: 'ember', x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, z: rand(2, 10), vz: rand(10, 24), drag: 0.5, life: rand(0.6, 1.1), size: rand(0.8, 1.2), ramp: ['#f0ffb0', '#a8e040', '#4a8a14'], seed: rand(9), add: true }); }
  }
  if ((bm._n || 0) % 6 === 0) light(s.x + Math.cos(bm.ang) * L * 0.5, s.y + Math.sin(bm.ang) * L * 0.5, L * 0.5, 0.5, 12, '#8ad030');
  return true;
}
function miasmaDraw(ctx, bm) {
  const s = bm.src, k = fadeOf(bm), L = bm.len, t = bm.t, fp = floorPath(s.x, s.y, L + 0.5);
  ctx.save();
  if (fp) ctx.clip(fp);
  ctx.clip(wedge(bm));
  const reach = Math.min(1, t / 0.3);
  for (let i = 1; i <= 4; i++) { // the stained wedge: darker and sicker the nearer the mouth
    const f = (i / 4) * reach, [x, y] = P(s.x + Math.cos(bm.ang) * L * f * 0.85, s.y + Math.sin(bm.ang) * L * f * 0.85), r = (10 + L * f * R2PX * 0.55);
    ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, x, y, r, '#081004', 0.4 * k);
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, r * 0.9, '#3a7a10', 0.32 * k);
  }
  ctx.globalCompositeOperation = 'lighter'; // rolling lumps of fume along the floor, out to the lip
  for (let i = 0; i < 7; i++) {
    const f = ((t * 0.9 + i / 7) % 1) * reach, a = bm.ang + noise1(i * 3.7 + t * 0.6, 4) * 0.42, [x, y] = P(s.x + Math.cos(a) * L * f, s.y + Math.sin(a) * L * f);
    const r = 6 + f * L * 6;
    ctx.globalAlpha = 0.4 * k * Math.sin(Math.PI * f); ctx.drawImage(puffSprite('#5a9a18', i % 4), x - r, y - r * ISO, r * 2, r * 2 * ISO);
  }
  ctx.restore();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- arcane: the prism and its spectrum
const BANDS = ['#ff3a6a', '#ff8a2a', '#ffe040', '#4aff7a', '#3aa8ff', '#9a5aff'];
const BAND_DEEP = BANDS.map((c) => deep(c, 0.3));
function prismGeo(bm) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), d = 0.5;
  return { ox, oy, oz, cx: ox + Math.cos(bm.ang) * d, cy: oy + Math.sin(bm.ang) * d, cz: oz + 3 };
}
function prismTick(bm, dt) {
  const s = bm.src, L = bm.len, g = prismGeo(bm);
  bm._m = (bm._m || 0) + dt * 60;
  while (bm._m >= 1) {
    bm._m -= 1; bm._n = (bm._n || 0) + 1;
    if (lowFx() && bm._n % 2) continue;
    for (let j = 0; j < 2; j++) { // glints riding the bands
      const i = randi(0, 5), a = bm.ang + (i / 5 - 0.5) * 0.78 + rand(-0.05, 0.05), sp = rand(6, 8.5), l = ray(s.x, s.y, a, L);
      spawn({ type: 'flake', x: g.cx, y: g.cy, z: g.cz, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: -((g.cz - 10) * sp) / Math.max(1, l), life: Math.max(0.1, (l - 0.5) / sp), size: rand(1.4, 2.2), long: 1.8, rot: rand(TAU), vr: rand(-14, 14), ramp: [BANDS[i], BANDS[i], deep(BANDS[i], 0.2)], add: true });
    }
  }
  if (bm._n % 5 === 0) light(s.x + Math.cos(bm.ang) * L * 0.5, s.y + Math.sin(bm.ang) * L * 0.5, L * 0.55, 0.7, 14, '#c080ff');
  return true;
}
function prismDraw(ctx, bm) {
  const s = bm.src, k = fadeOf(bm, 0.1, 0.25), L = bm.len, t = bm.t, g = prismGeo(bm), reach = easeOut(Math.min(1, t / 0.16));
  const [ax, ay] = P(g.ox, g.oy, g.oz), [cx, cy] = P(g.cx, g.cy, g.cz), fp = floorPath(s.x, s.y, L + 0.5);
  ctx.save();
  if (fp) { ctx.save(); ctx.clip(fp); ctx.clip(wedge(bm)); } // the floor under it: a dark bed, then a faint spectral wash
  for (let i = 1; i <= 3; i++) {
    const f = (i / 3) * reach * 0.8, [x, y] = P(s.x + Math.cos(bm.ang) * L * f, s.y + Math.sin(bm.ang) * L * f), r = 12 + L * f * R2PX * 0.5;
    ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, x, y, r, '#06041a', 0.32 * k);
  }
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = bm.ang + (i / 5 - 0.5) * 0.78, l = ray(s.x, s.y, a, L) * reach, [x, y] = P(s.x + Math.cos(a) * l * 0.75, s.y + Math.sin(a) * l * 0.75);
    floorGlow(ctx, x, y, 10 + l * 9, BAND_DEEP[i], 0.2 * k);
  }
  if (fp) ctx.restore();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) { // the bands: narrow at the prism, fanning out, each stopped by the walls, flickering
    const a = bm.ang + (i / 5 - 0.5) * 0.78 + noise1(t * 2.2 + i * 3.1, 2) * 0.03, l = ray(s.x, s.y, a, L) * reach;
    const [ex, ey] = P(s.x + Math.cos(a) * l, s.y + Math.sin(a) * l, 10), dx = ex - cx, dy = ey - cy, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const hw = 3 + len * 0.075, fl = (0.78 + 0.22 * noise1(t * 9 + i * 5.3, 6)) * k;
    const gr = ctx.createLinearGradient(cx, cy, ex, ey);
    gr.addColorStop(0, BANDS[i]); gr.addColorStop(0.35, BAND_DEEP[i]); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55 * fl; ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(cx + nx * 0.8, cy + ny * 0.8); ctx.lineTo(ex + nx * hw, ey + ny * hw); ctx.lineTo(ex - nx * hw * 0.7, ey - ny * hw * 0.7); ctx.lineTo(cx - nx * 0.8, cy - ny * 0.8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = BANDS[i]; ctx.lineCap = 'round'; // its bright spine, tapering out
    for (let j = 0; j < 3; j++) {
      const f0 = j / 3, f1 = (j + 1) / 3;
      ctx.globalAlpha = 0.6 * fl * (1 - f0); ctx.lineWidth = 2.2 - j * 0.6;
      ctx.beginPath(); ctx.moveTo(cx + dx * f0, cy + dy * f0); ctx.lineTo(cx + dx * f1, cy + dy * f1); ctx.stroke();
    }
  }
  // the white thread from the weapon into the prism
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d8c8ff'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.85 * k; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
  // the prism: a turning crystal, a lit face and a violet one, a dark edge
  const spin = t * 5, w = 5.5, h = 8, sx = Math.cos(spin) * w;
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.95 * k;
  const top = [cx, cy - h], bot = [cx, cy + h * 0.75], l0 = [cx - Math.abs(sx) - 1.5, cy], r0 = [cx + Math.abs(sx) + 1.5, cy], m0 = [cx + sx * 0.4, cy + 1];
  const face = (p, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(...p[0]); for (let i = 1; i < p.length; i++) ctx.lineTo(...p[i]); ctx.closePath(); ctx.fill(); };
  face([top, l0, bot, r0], '#1a0e3a');
  face([top, l0, m0], '#e8f0ff'); face([top, m0, r0], '#a890ff'); face([l0, bot, m0], '#7a5ad8'); face([m0, bot, r0], '#3a2490');
  ctx.globalCompositeOperation = 'lighter';
  star(ctx, cx, cy - 1, 9 + Math.sin(t * 13) * 1.5, '#e8d8ff', 0.6 * k, spin * 0.3);
  hot(ctx, cx, cy - 1, 3, '#ffffff', 0.8 * k);
  ctx.restore();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- acid: the sludge stream
const GOO = { ink: '#030a24', dark: '#0e2a7a', body: '#1c4ab4', mid: '#3a78e4', lit: '#9cccff', hot: '#e8f6ff' };
function streamPt(ox, oy, oz, ex, ey, u, sag) { // tiles + z along the sagging stream
  return [ox + (ex - ox) * u, oy + (ey - oy) * u, oz + (16 - oz) * u - sag * 4 * u * (1 - u)];
}
const sagOf = (L) => 6 + L * 1.2;
function sludgeTick(bm, dt) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang);
  bm._m = (bm._m || 0) + dt * 60;
  while (bm._m >= 1) {
    bm._m -= 1; bm._n = (bm._n || 0) + 1;
    const n = bm._n;
    if (lowFx() && n % 2) continue;
    for (const [ex, ey] of bm.ends) {
      const L = Math.hypot(ex - ox, ey - oy), sag = sagOf(L);
      if (n % 3 === 0) { // a drip falling off the stream
        const [x, y, z] = streamPt(ox, oy, oz, ex, ey, rand(0.15, 0.9), sag);
        spawn({ type: 'spark', x, y, z: z - 3, vz: -20, g: 520, life: 0.6, size: 2.2, len: 7, ramp: [GOO.mid, GOO.body], hotV: 9999, add: false,
          upd: (p) => { if (p.z <= 0.5) { spawn({ type: 'pop', x: p.x, y: p.y, z: 0, life: 0.3, size: 1.5, size1: 6, ramp: [GOO.mid], w: 1.2, alpha: 0.8 }); return false; } } });
      }
      for (let j = 0; j < 2; j++) { // the splash where it lands
        const a = rand(TAU), sp = rand(0.6, 2.2);
        spawn({ type: 'spark', x: ex, y: ey, z: 10, vx: Math.cos(a) * sp - Math.cos(bm.ang) * 0.8, vy: Math.sin(a) * sp - Math.sin(bm.ang) * 0.8, vz: rand(50, 120), g: 460, drag: 0.5, life: rand(0.3, 0.45), size: rand(1.6, 2.4), len: 6, ramp: [GOO.lit, GOO.mid, GOO.body], hotV: 9999, add: false });
      }
      if (n % 8 === 0) spawn({ type: 'pop', x: ex + rand(-0.2, 0.2), y: ey + rand(-0.2, 0.2), z: 0, life: 0.4, size: 3, size1: 12, ramp: [GOO.lit, GOO.mid], w: 1.5, alpha: 0.85 });
      if (n % 20 === 0 && G.world && G.world.map.isFloor(ex, ey)) addDecal(ex + rand(-0.25, 0.25), ey + rand(-0.25, 0.25), '#13308a', rand(0.3, 0.45), 'splat');
      if (n % 3 === 0) light(ex, ey, 1.6, 0.7, 14, '#4a8cff');
    }
  }
  return true;
}
function sludgeDraw(ctx, bm, ax, ay, bx, by, ex, ey) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), t = bm.t, k = fadeOf(bm, 0.08, 0.15);
  const reach = easeOut(Math.min(1, t / 0.14)), L = Math.hypot(ex - ox, ey - oy), sag = sagOf(L), N = 20;
  const land = reach >= 1;
  // the pool spreading where it lands (on the floor, under the stream)
  if (land) {
    const [px, py] = P(ex, ey), pr = (6 + 16 * Math.min(1, (t - 0.14) / 0.5)) * (0.4 + 0.6 * k), fp = floorPath(ex, ey, 1.2);
    ctx.save(); if (fp) ctx.clip(fp);
    ctx.globalCompositeOperation = 'source-over';
    const lobe = (r0, col, a) => {
      ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
      for (let i = 0; i <= 14; i++) { const an = (i / 14) * TAU, rr = r0 * (1 + 0.16 * noise1(i * 1.7 + t * 0.8, 3)); const X = px + Math.cos(an) * rr, Y = py + Math.sin(an) * rr * ISO; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.closePath(); ctx.fill();
    };
    lobe(pr + 1.5, GOO.ink, 0.6); lobe(pr, GOO.dark, 0.85); lobe(pr * 0.72, GOO.body, 0.75);
    ctx.strokeStyle = GOO.lit; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(px - pr * 0.1, py - pr * 0.1 * ISO, pr * 0.62, pr * 0.62 * ISO, 0, Math.PI * 1.1, Math.PI * 1.65); ctx.stroke();
    ctx.restore();
  }
  // the stream: a ribbon along the sagging curve, lumps travelling down it
  const left = [], right = [], mid = [];
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * reach, [x, y, z] = streamPt(ox, oy, oz, ex, ey, u, sag), [X, Y] = P(x, y, z);
    mid.push(X, Y);
  }
  for (let i = 0; i <= N; i++) {
    const j = Math.min(N, i + 1), h = Math.max(0, i - 1), tx = mid[j * 2] - mid[h * 2], ty = mid[j * 2 + 1] - mid[h * 2 + 1], tl = Math.hypot(tx, ty) || 1, u = i / N;
    const lump = Math.max(0, noise1(u * 6 - t * 7, 1.3)) * 4.2 + noise1(u * 15 - t * 11, 4.1) * 1.1;
    const w = ((3 + 4.4 * Math.pow(u, 0.6)) + lump) * (0.35 + 0.65 * k);
    left.push(mid[i * 2] - (ty / tl) * w, mid[i * 2 + 1] + (tx / tl) * w); right.push(mid[i * 2] + (ty / tl) * w, mid[i * 2 + 1] - (tx / tl) * w);
  }
  let up = 0; // 'left' is the upper edge (the lit side)
  for (let i = 0; i <= N; i++) up += left[i * 2 + 1] - right[i * 2 + 1];
  if (up > 0) for (let i = 0; i < left.length; i++) { const v = left[i]; left[i] = right[i]; right[i] = v; }
  const ribbon = (f, off, col, a) => {
    ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
    for (let i = 0; i <= N; i++) { const mx = mid[i * 2], my = mid[i * 2 + 1]; ctx[i ? 'lineTo' : 'moveTo'](mx + (left[i * 2] - mx) * (f + off), my + (left[i * 2 + 1] - my) * (f + off)); }
    for (let i = N; i >= 0; i--) { const mx = mid[i * 2], my = mid[i * 2 + 1]; ctx.lineTo(mx + (right[i * 2] - mx) * (f - off), my + (right[i * 2 + 1] - my) * (f - off)); }
    ctx.closePath(); ctx.fill();
  };
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ribbon(1.3, 0, GOO.ink, 0.75); // a dark skin round it
  ribbon(1, 0, GOO.dark, 0.95);
  ribbon(0.62, 0.2, GOO.body, 0.95); // the body, lit toward the top
  ribbon(0.24, 0.48, GOO.mid, 0.9);
  ctx.globalCompositeOperation = 'lighter'; // the wet highlight: broken, sliding down the stream
  ctx.strokeStyle = GOO.lit; ctx.lineCap = 'round'; ctx.lineWidth = 1.3;
  for (let i = 1; i < N; i++) {
    if (noise1(i * 0.9 - t * 9, 8) < -0.05) continue;
    const f = 0.62, x0 = mid[i * 2] + (left[i * 2] - mid[i * 2]) * f, y0 = mid[i * 2 + 1] + (left[i * 2 + 1] - mid[i * 2 + 1]) * f;
    const x1 = mid[i * 2 + 2] + (left[i * 2 + 2] - mid[i * 2 + 2]) * f, y1 = mid[i * 2 + 3] + (left[i * 2 + 3] - mid[i * 2 + 3]) * f;
    ctx.globalAlpha = 0.6 * k; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over'; // drips hanging off its underside, stretching till they let go
  for (let j = 0; j < 5; j++) {
    const c = (t * 1.3 + j * 0.37) % 1, u = 0.12 + ((j * 0.19 + Math.floor(t * 1.3 + j * 0.37) * 0.07) % 0.8), i = Math.min(N, Math.round(u * N * reach));
    const hx = right[i * 2], hy = right[i * 2 + 1] - 1, l = 2 + 7 * c * c, br = 1.4 + 1.2 * c;
    ctx.globalAlpha = 0.95 * k; ctx.fillStyle = GOO.ink; ctx.beginPath(); ctx.moveTo(hx - 2.2, hy); ctx.quadraticCurveTo(hx - 0.6, hy + l * 0.6, hx - br - 0.6, hy + l); ctx.arc(hx, hy + l, br + 0.6, PI, 0, true); ctx.quadraticCurveTo(hx + 0.6, hy + l * 0.6, hx + 2.2, hy); ctx.fill();
    ctx.fillStyle = GOO.body; ctx.beginPath(); ctx.moveTo(hx - 1.4, hy); ctx.quadraticCurveTo(hx - 0.3, hy + l * 0.6, hx - br, hy + l); ctx.arc(hx, hy + l, br, PI, 0, true); ctx.quadraticCurveTo(hx + 0.3, hy + l * 0.6, hx + 1.4, hy); ctx.fill();
    ctx.fillStyle = GOO.lit; ctx.fillRect(hx - br * 0.5, hy + l - br * 0.4, 1, 1);
  }
  ctx.strokeStyle = GOO.lit; ctx.lineWidth = 0.8; // bubbles carried along inside it
  for (let j = 0; j < 6; j++) {
    const u = ((t * (0.5 + j * 0.09) + j * 0.17) % 1) * reach, i = Math.min(N, Math.round(u * N)), off = (j % 3 - 1) * 0.35;
    ctx.globalAlpha = 0.55 * k; ctx.beginPath(); ctx.arc(mid[i * 2] + (left[i * 2] - mid[i * 2]) * off, mid[i * 2 + 1] + (left[i * 2 + 1] - mid[i * 2 + 1]) * off, 1 + (j % 2), 0, TAU); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 4; j++) { // glints riding the flow
    const u = ((t * 1.4 + j / 4) % 1) * reach, i = Math.min(N, Math.round(u * N));
    hot(ctx, mid[i * 2] + (left[i * 2] - mid[i * 2]) * 0.45, mid[i * 2 + 1] + (left[i * 2 + 1] - mid[i * 2 + 1]) * 0.45, 2.2, GOO.hot, 0.75 * k);
  }
  for (let i = 2; i <= N; i += 6) glow(ctx, mid[i * 2], mid[i * 2 + 1], 12, '#1a3aa0', 0.22 * k); // its own light in the dark
  if (land) { // the splash crown at the end
    const [hx, hy] = P(ex, ey, 6);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i - 2.5) * 0.42 + noise1(t * 6 + i, 9) * 0.25, l = 6 + 5 * (0.5 + 0.5 * noise1(t * 8 + i * 2.3, 11));
      ctx.strokeStyle = GOO.dark; ctx.lineWidth = 3; ctx.globalAlpha = 0.9 * k; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(a) * l, hy + Math.sin(a) * l); ctx.stroke();
      ctx.strokeStyle = GOO.mid; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(a) * l * 0.9, hy + Math.sin(a) * l * 0.9); ctx.stroke();
    }
    ctx.globalAlpha = 0.95 * k; ctx.fillStyle = GOO.dark; ctx.beginPath(); ctx.ellipse(hx, hy + 2, 7, 4.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = GOO.body; ctx.beginPath(); ctx.ellipse(hx - 1, hy + 1, 5, 3, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; hot(ctx, hx - 2, hy, 2, GOO.hot, 0.7 * k);
  }
  ctx.restore();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- hooks
export function beamTickHook(bm, dt) {
  if (!mine(bm)) return false;
  if (bm.cone) return bm.el === 'poison' ? miasmaTick(bm, dt) : bm.el === 'arcane' ? prismTick(bm, dt) : false;
  return bm.fx === 'slime' ? sludgeTick(bm, dt) : false;
}
export function coneDrawHook(ctx, bm) {
  if (!mine(bm)) return false;
  if (bm.el === 'poison') { miasmaDraw(ctx, bm); return true; }
  if (bm.el === 'arcane') { prismDraw(ctx, bm); return true; }
  return false;
}
export function beamDrawHook(ctx, bm, ax, ay, bx, by, ex, ey) {
  if (!mine(bm) || bm.cone || bm.fx !== 'slime') return false;
  sludgeDraw(ctx, bm, ax, ay, bx, by, ex, ey);
  return true;
}

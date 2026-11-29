// Spell effects, fire and explosions (docs/SPELL_FX.md): the layered blast, the refracting shockwave, the mushroom
// cloud, meteors with cooling crust, implosions, fireworks, ground slams, fire walls, fire tornadoes, the Wyrmflame
// Serpent, ember drift, burning bodies, flame rings, rolling breath, molten splashes and napalm ground.
import { G } from '../state.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { spawn, elem } from './vfx.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { castOrigin } from './heldart.js';
import { Area } from '../game/hazards.js';
import {
  glow, hot, ring, star, floorGlow, puffSprite, tongueSprite, curl, noise2, refractRing, shimmer, lens, jagPts,
  addFx, light, flash, fxN, easeOut, easeOut3, lerp, mixHex, rand, randi, TAU, clamp, isoX, isoY, ISO, R2PX,
  HOSTILE, HOSTILE_DARK, HOSTILE_HOT,
} from './fxkit.js';

// ---------------------------------------------------------------- palettes
const FIREBALL = ['#ffffff', '#fff3c0', '#ffd060', '#ff9a28', '#ff5a10', '#c02806', '#5a1606'];
const SMOKE = ['#7a6c62', '#6a5a50', '#5e5048', '#50443e']; // mid grey with a warm cast: reads on dark and bright floors
const DUST = ['#8a7864', '#766652', '#625444', '#4e4438'];
const SPARK = ['#fff8d0', '#ffc050', '#ff7a18', '#c03008'];
const EMBER = ['#fff0a0', '#ffb030', '#ff6010', '#c02808', '#601004'];
const TONGUE = ['#fff6d0', '#ffd860', '#ffa028', '#ff6010', '#d02808', '#6a0a04'];
const BLOODFIRE = ['#fff0f0', '#ff9090', '#ff3040', '#d01020', '#8a0010', '#3a0008'];
const ACID = ['#f0fff8', '#c0fff0', '#60f0d0', '#30b0d0', '#2070b0', '#103060'];
const ICEFIRE = ['#ffffff', '#e0f8ff', '#90d8ff', '#40a0ff', '#2060d0', '#102870'];
const HEART = ['#ffe9a8', '#ffc45a', '#ff9a30', '#f06a1c', '#c8420e', '#8a2608']; // a fireball's additive heart, cooling
const SOOT = '#3a1408';
const steps = (a, b, n) => Array.from({ length: n }, (_, i) => mixHex(a, b, i / (n - 1)));
const palOf = (el) => (el === 'blood' ? BLOODFIRE : el === 'acid' || el === 'poison' ? ACID : el === 'cold' ? ICEFIRE : TONGUE);
const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const lumpAt = (ctx, img, x, y, r, a) => { if (r > 0.5 && a > 0.01) { ctx.globalAlpha = a; ctx.drawImage(img, x - r, y - r, r * 2, r * 2); } };

function boom(r, o = {}, kind = 'explode') {
  if (o.shake !== false) camera.shake(Math.min(14, 2 + r * 3 * (o.shakeMul ?? 1)));
  if (o.sound !== false) sfx(kind, Math.min(1, 0.5 + r * 0.25));
}
/** a polygon of a polyline widened from w0 to w1 px (tapered seams and cracks), added to a Path2D */
function taperPath(path, p, w0, w1) {
  const n = p.length / 2;
  if (n < 2) return;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = p[b * 2] - p[a * 2], ty = p[b * 2 + 1] - p[a * 2 + 1];
    const d = Math.hypot(tx, ty) || 1, w = lerp(w0, w1, i / (n - 1)) / 2;
    tx /= d; ty /= d;
    L.push(p[i * 2] - ty * w, p[i * 2 + 1] + tx * w); R.push(p[i * 2] + ty * w, p[i * 2 + 1] - tx * w);
  }
  path.moveTo(L[0], L[1]);
  for (let i = 1; i < n; i++) path.lineTo(L[i * 2], L[i * 2 + 1]);
  for (let i = n - 1; i >= 0; i--) path.lineTo(R[i * 2], R[i * 2 + 1]);
  path.closePath();
}

// ---------------------------------------------------------------- F4 ember drift (curl-noise flow, cooling)
const T0 = Math.random() * 100;
function emberUpd(p, dt) {
  const [cx, cy] = curl(p.x * 0.9 + T0, p.y * 0.9 + (G.time || 0) * 0.35);
  p.vx += (cx * 1.6 - p.vx) * dt * 2.2; p.vy += (cy * 1.6 - p.vy) * dt * 2.2;
  p.vz += (p.rise - p.vz) * dt * 1.5;
}
export function emberDrift(x, y, n, r = 0.5, z = 6, ramp = EMBER) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r;
    spawn({ type: 'ember', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: z + rand(0, 14), vx: Math.cos(a) * rand(0.2, 1), vy: Math.sin(a) * rand(0.2, 1), vz: rand(20, 50),
      rise: rand(18, 46), life: rand(0.9, 2.2), size: rand(0.7, 1.3), ramp, add: true, seed: rand(TAU), fl: rand(14, 30), upd: emberUpd });
  }
}

// ---------------------------------------------------------------- ground marks: molten spots, cooling crust, debris
// One ground effect holds every scorch (a feathered burn, never a hard disc) and every glowing spot a molten droplet
// leaves (cheap: one object, one pass; the burns first, the spots over them).
let spots = null;
class Spots {
  constructor() { this.list = []; this.burns = []; this.add = true; }
  update(dt) {
    for (const s of this.list) s.t += dt;
    for (const b of this.burns) b.t += dt;
    this.list = this.list.filter((s) => s.t < s.life); this.burns = this.burns.filter((b) => b.t < b.life);
    if (!this.list.length && !this.burns.length) { spots = null; return false; }
    return true;
  }
  draw(ctx) {
    ctx.globalCompositeOperation = 'source-over';
    for (const b of this.burns) { // soft dark round the edge, a lumpy char in the middle
      const [x, y] = P(b.x, b.y), a = b.a * Math.min(1, (b.life - b.t) / 2.5, b.t * 12 + 0.3), R = b.R;
      floorGlow(ctx, x, y, R * 1.2, '#0a0503', a * 0.75);
      ctx.globalAlpha = a * 0.7; ctx.drawImage(puffSprite('#100805', b.v), x - R * 0.8, y - R * 0.8 * ISO, R * 1.6, R * 1.6 * ISO);
    }
    for (const s of this.list) {
      const k = s.t / s.life, [x, y] = P(s.x, s.y), r = s.r * (1 - k * 0.3);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.55 * Math.min(1, (1 - k) * 2.5); ctx.fillStyle = '#140806';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * ISO, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      const heat = Math.max(0, 1 - k * 1.5);
      if (heat > 0) floorGlow(ctx, x, y, r * 1.8, heat > 0.6 ? '#ffd060' : heat > 0.3 ? '#ff7a18' : '#c02806', heat);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function spot(x, y, r = 3, life = 2.2) { if (!spots) addFx((spots = new Spots()), 'ground'); if (spots.list.length < 160) spots.list.push({ x, y, r, life: life * rand(0.7, 1.3), t: 0 }); }
/** a scorch of r tiles that fades over `life` s (at most 40 at once: the oldest go first) */
function scorch(x, y, r, a = 0.85, life = 10) {
  if (!spots) addFx((spots = new Spots()), 'ground');
  if (spots.burns.length >= 40) spots.burns.shift();
  spots.burns.push({ x, y, R: r * R2PX, a, life, t: 0, v: randi(0, 3) });
}
// a molten droplet: an arcing ember that leaves a glowing spot where it lands
function dropUpd(p) { if (p.z <= 0.5 && p.vz <= 0) { spot(p.x, p.y, rand(1.6, 3.2) * (p.spot || 1)); return false; } }
function droplets(x, y, z, n, speed, ramp = EMBER, spotK = 1) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), s = rand(0.4, 1) * speed;
    spawn({ type: 'ember', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(90, 220), g: 520, life: 3, size: rand(0.9, 1.6), ramp: [ramp[0], ramp[1], ramp[1], ramp[2]], add: true, seed: i, fl: 40, upd: dropUpd, spot: spotK });
  }
}
// seams of a cooling crust: black (cold) .. yellow (molten); the same filled seam darkens into a crack as it cools
const SEAM = ['#120806', '#3a0c04', '#741606', '#b02a08', '#e0540e', '#ff8a1e', '#ffc650'];
const SEAM_ICE = ['#060c14', '#0a1c3a', '#10346a', '#1c58b0', '#3c90f0', '#88d0ff', '#d8f4ff'];
/** a plate of dark basalt round a molten heart: tapered seams (2-4 px) glow orange, cool through red to black over ~2 s */
class Crust {
  constructor(x, y, r, life = 3.2, pal = EMBER) {
    Object.assign(this, { x, y, r, life, t: 0, add: false, seam: pal === ICEFIRE ? SEAM_ICE : SEAM, cool: Math.min(2.4, life * 0.7) });
    const [cx, cy] = P(x, y), R = r * R2PX, n = 15;
    this.base = new Path2D(); this.lit = new Path2D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, d = R * rand(0.78, 1);
      this.base[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * d, cy + Math.sin(a) * d * ISO);
      this.lit[i ? 'lineTo' : 'moveTo'](cx - 1.5 + Math.cos(a) * d * 0.8, cy - 1.5 + Math.sin(a) * d * 0.8 * ISO);
    }
    this.base.closePath(); this.lit.closePath();
    this.wide = new Path2D(); this.core = new Path2D();
    const w = clamp(2.4 + r * 1.2, 2.6, 4), seam = (pts, w0, w1) => { taperPath(this.wide, pts, w0, w1); taperPath(this.core, pts, w0 * 0.4, w1 * 0.35); };
    const at = (a, d) => [cx + Math.cos(a) * d * R, cy + Math.sin(a) * d * R * ISO], o = rand(TAU);
    // the crust in plates: a jittered polar net of corners (rings x spokes), its edges the seams, some left out
    const K = r >= 0.5 ? 6 : 4, rings = r >= 0.5 ? [0.3, 0.64, 0.94] : [0.42, 0.92];
    const V = rings.map((d, ri) => Array.from({ length: K }, (_, k) => at(o + ((k + rand(-0.3, 0.3) + ri * 0.5) / K) * TAU, d * rand(0.82, 1.12))));
    const edge = ([x0, y0], [x1, y1], w0, w1) => seam(jagPts(x0, y0, x1, y1, 0.12, 8), w0, w1);
    for (let k = 0; k < K; k += 2) edge([cx + rand(-2, 2), cy + rand(-1, 1)], V[0][k], w, w * 0.8);
    V.forEach((ring, ri) => {
      const ww = w * (1 - ri * 0.28);
      for (let k = 0; k < K; k++) {
        if (ri < V.length - 1 && Math.random() < 0.8) edge(ring[k], ring[(k + 1) % K], ww * 0.8, ww * 0.8);
        if (ri < V.length - 1 && Math.random() < 0.75) edge(ring[k], V[ri + 1][(k + (Math.random() < 0.5 ? 0 : 1)) % K], ww, ww * 0.55);
      }
    });
    this.cx = cx; this.cy = cy; this.R = R;
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, fade = Math.min(1, (1 - k) * 3), h = clamp(1 - this.t / this.cool, 0, 1), S = this.seam;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.88 * fade; ctx.fillStyle = '#1a100c'; ctx.fill(this.base);
    ctx.globalAlpha = 0.3 * fade; ctx.fillStyle = '#3a2a22'; ctx.fill(this.lit); // a lit top-left on the plate: relief
    const beat = 0.85 + 0.15 * Math.sin(this.t * 6 + this.x * 3), i = Math.round(h * (S.length - 2) * beat);
    ctx.globalAlpha = fade; ctx.fillStyle = S[i]; ctx.fill(this.wide); // the seams: molten, then a dark crack
    if (h > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      floorGlow(ctx, this.cx, this.cy, this.R * 1.15, S[4], 0.4 * h * h * beat);
      ctx.globalAlpha = h * beat; ctx.fillStyle = S[Math.min(S.length - 1, i + 1)]; ctx.fill(this.core);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** rock chunks thrown on parabolas, each with its own ground shadow; they bounce once and settle */
const ROCK = [['#5e5246', '#a08e78'], ['#4c4239', '#8a7a68'], ['#6a5a4a', '#ae9880']], CHAR = [['#24160e', '#4a3020'], ['#1c120c', '#3a2618']];
class Debris {
  constructor(x, y, n, speed, o = {}) {
    Object.assign(this, { t: 0, life: o.life || 1.8, add: false, world: G.world });
    const cols = o.cols || ROCK;
    this.c = Array.from({ length: fxN(n) }, () => {
      const a = rand(TAU), s = speed * rand(0.35, 1), m = randi(4, 6);
      return { x, y, z: o.z ?? 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 200) * (o.up || 1), rot: rand(TAU), vr: rand(-12, 12), s: rand(1.6, 3.2) * (o.size || 1), b: 0,
        pts: Array.from({ length: m }, (_, i) => [Math.cos((i / m) * TAU) * rand(0.6, 1), Math.sin((i / m) * TAU) * rand(0.6, 1)]), col: cols[randi(0, cols.length - 1)] };
    });
  }
  update(dt) {
    this.t += dt;
    const map = this.world && this.world.map;
    for (const c of this.c) {
      if (c.rest) continue;
      const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
      if (map && !map.isFloor(nx, ny)) { c.vx *= -0.3; c.vy *= -0.3; } else { c.x = nx; c.y = ny; }
      c.vz -= 560 * dt; c.z += c.vz * dt; c.rot += c.vr * dt;
      if (c.z <= 0) { c.z = 0; if (c.vz < -70 && !c.b) { c.vz *= -0.3; c.vx *= 0.45; c.vy *= 0.45; c.vr *= 0.4; c.b = 1; } else c.rest = true; }
    }
    return this.t < this.life;
  }
  draw(ctx) {
    const fade = Math.min(1, (this.life - this.t) * 2.5);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#060302';
    for (const c of this.c) { // shadows: small and dark under a chunk on the floor, wider and fainter under one in the air
      const [gx, gy] = P(c.x, c.y), h = Math.min(0.65, c.z / 140), s = c.s * (1.2 + h);
      ctx.globalAlpha = 0.45 * fade * (1 - h); ctx.beginPath(); ctx.ellipse(gx, gy + 0.5, s * 1.2, s * 0.55, 0, 0, TAU); ctx.fill();
    }
    ctx.lineWidth = 1; ctx.strokeStyle = '#120a06'; ctx.lineJoin = 'round';
    for (const c of this.c) {
      const [x, y] = P(c.x, c.y, c.z + c.s * 0.6), co = Math.cos(c.rot), si = Math.sin(c.rot), s = c.s;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      c.pts.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo'](x + (u * co - v * si) * s * 1.25, y + (u * si + v * co) * s));
      ctx.closePath(); ctx.fillStyle = c.col[0]; ctx.fill(); ctx.stroke();
      ctx.fillStyle = c.col[1]; ctx.beginPath(); // the lit top face
      c.pts.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo'](x - s * 0.35 + (u * co - v * si) * s * 0.7, y - s * 0.4 + (u * si + v * co) * s * 0.5));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- E2 shockwave (refraction + bright leading edge)
class Shock {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: -(o.delay || 0), dur: o.dur || 0.5, add: false, col: o.color || '#ffd8a0', k: o.k ?? 0.07, dust: !!o.dust, edge: o.edge !== false });
  }
  update(dt) {
    this.t += dt;
    if (this.t >= 0 && !this.dusted && this.dust) {
      this.dusted = true;
      const n = fxN(Math.min(16, 6 + this.r * 3));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rand(0.3), s = this.r * rand(1.4, 2);
        spawn({ type: 'puff', x: this.x + Math.cos(a) * 0.3, y: this.y + Math.sin(a) * 0.3, z: rand(0, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(3, 10), drag: 2.8, life: rand(0.6, 1),
          size: rand(4, 6), size1: rand(9, 13), ramp: DUST, alpha: 0.3, v: randi(0, 3), rot: rand(TAU), sq: 0.65 });
      }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    if (this.t < 0) return;
    const k = this.t / this.dur, e = easeOut3(k), [x, y] = P(this.x, this.y), R = this.r * R2PX * (0.1 + 0.9 * e), f = 1 - k;
    // the refraction: the floor and bodies in a band behind the front pushed outward by 6-10 px
    const bw = 8 + this.r * 1.5;
    if (this.k > 0 && R > 14) refractRing(ctx, x, y, R - 6, bw, Math.min(0.3, clamp(this.k * 120, 7, 10) / R) * Math.sqrt(f));
    if (!this.edge) return;
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.col; ctx.lineWidth = 1; ctx.globalAlpha = 0.3 * f; // the band's inner face catching the light
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(1, R - 6 - bw), Math.max(1, (R - 6 - bw) * ISO), 0, 0.3, Math.PI - 0.3); ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    ring(ctx, x, y, R * 0.88, '#140a06', 0.3 * f); // the rarefied band behind the front, a touch darker
    ctx.strokeStyle = '#140a06'; ctx.globalAlpha = 0.4 * f; ctx.lineWidth = 1.5; // a dark hairline ahead of the bright edge
    ctx.beginPath(); ctx.ellipse(x, y + 1, R + 1.5, (R + 1.5) * ISO, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    ring(ctx, x, y, R, this.col, 0.45 * f * f); // a soft glow riding the front
    ctx.strokeStyle = this.col; ctx.lineCap = 'round'; // the leading edge: thick on the near side, thin on the far side
    ctx.globalAlpha = 0.95 * f; ctx.lineWidth = Math.round(1 + 2.4 * f);
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, Math.PI); ctx.stroke();
    ctx.globalAlpha = 0.65 * f; ctx.lineWidth = 1 + Math.round(f);
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, Math.PI, TAU); ctx.stroke();
    if (k < 0.35) { ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.6 * (1 - k / 0.35); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0.5, Math.PI - 0.5); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** a refracting shockwave racing out to r tiles (big moments only) */
export function shockwave(x, y, r, o) { return addFx(new Shock(x, y, r, o)); }

// ---------------------------------------------------------------- E1 the layered fire explosion
// The fireball is the hero beat (0.35-0.5 s): an additive heart wrapped in soot that swallows it as it cools and climbs,
// then turns to lingering grey smoke. The flash is short and small, and one per 150 ms at most (Fireball spam).
let flashT = -9;
class FireBlast {
  constructor(x, y, r, o = {}) {
    const pal = o.pal || FIREBALL, big = r >= 1, tn = G.time || 0;
    Object.assign(this, { x, y, r, t: 0, add: false, R: r * R2PX, noRing: o.noRing || r < 0.7, fb: clamp(0.3 + r * 0.1, 0.36, 0.5) });
    this.dur = this.fb + 0.3;
    this.heart = pal === FIREBALL ? HEART : [pal[1], pal[2], pal[3], pal[4], pal[5] || pal[4], pal[pal.length - 1]];
    this.soot = pal === FIREBALL ? SOOT : mixHex(pal[pal.length - 1], '#000000', 0.45);
    this.fl = tn - flashT > 0.15 || tn < flashT ? (r < 1.6 ? 2 : 3) / 60 : 0;
    if (this.fl) flashT = tn;
    this.flR = this.R * (r < 1.6 ? 1.3 : 1.8);
    const n = clamp(Math.round(4 + r * 3), 5, 11);
    this.lumps = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.4, 0.4), d = i ? rand(0.32, 0.62) : 0;
      return { dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.8 - (i ? rand(0, 0.15) : 0.12), s: i ? rand(0.4, 0.55) : 0.66, v: i % 4, up: rand(0.6, 1.4), hs: rand(0.85, 1.1) };
    });
    if (o.sparks !== false) for (let i = 0; i < fxN(Math.min(24, 5 + r * 6)); i++) { // sparks: fast, velocity-stretched, falling
      const a = rand(TAU), s = rand(2.5, 7) * (0.7 + r * 0.25);
      spawn({ type: 'spark', x, y, z: rand(6, 16), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 200), g: 380, drag: 1.4, life: rand(0.25, 0.55), size: rand(1, 1.6), ramp: SPARK, add: true });
    }
    if (big) addFx(new Debris(x, y, Math.min(10, 3 + r * 3), 1.2 + r, { cols: CHAR, size: 0.9, life: 1.4 }));
    if (r >= 0.4) { // the scorch: a dark burn and a few cinders cooling in it
      scorch(x, y, r * 0.9, 0.9);
      for (let i = 0; i < fxN(Math.min(8, 2 + r * 3)); i++) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.6; spot(x + Math.cos(a) * d, y + Math.sin(a) * d, rand(1.6, 3) * (0.8 + r * 0.3), rand(1.2, 2)); }
    }
    if (r >= 0.9) emberDrift(x, y, Math.min(14, 4 + r * 4), r * 0.6, 10);
    if (o.flash && r >= 1.6 && this.fl) flash(Math.min(0.12, 0.04 * r));
  }
  geo() { // the ball: grows in 5 frames, swells and climbs while it burns
    const t = this.t, fbk = Math.min(1, t / this.fb), g = easeOut3(Math.min(1, t / 0.08)), [x, y] = P(this.x, this.y);
    return { x, y, fbk, cy: y - 6 - this.R * (0.34 + 0.3 * easeOut(fbk)), sz: this.R * 0.54 * (0.45 + 0.55 * g + 0.3 * fbk) };
  }
  update(dt) {
    this.t += dt;
    if (!this.smoked && this.t > this.fb * 0.65) { // the soot becomes the smoke: grey puffs where the lumps are, lingering 1.5-2.5 s
      this.smoked = true;
      const { cy, y, sz } = this.geo();
      for (const L of this.lumps) {
        if (Math.random() < 0.3 && this.r < 1) continue;
        const ox = L.dx * sz, z = y - (cy + L.dy * sz), lr = sz * L.s * 1.15;
        spawn({ type: 'puff', x: this.x + ox / 64, y: this.y - ox / 64, z, vx: rand(-0.15, 0.15), vy: rand(-0.15, 0.15), vz: rand(10, 24) * (0.8 + this.r * 0.2), drag: 0.5, life: rand(1.5, 2.5),
          size: lr * 0.85, size1: lr * 1.7, ramp: SMOKE, alpha: 0.6, v: L.v, rot: rand(TAU), vr: rand(-0.4, 0.4) });
      }
    }
    if (this.t < 0.3) light(this.x, this.y, (2 + this.r * 1.8) * (1 - this.t / 0.3), 1.3, 20, '#ff9040');
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, R = this.R, { x, y, fbk, cy, sz } = this.geo();
    ctx.globalCompositeOperation = 'source-over'; // a feathered dark underlay: the flame reads on bright floors
    floorGlow(ctx, x, y, R * 1.05, '#100604', 0.55 * Math.max(0, 1 - t / (this.fb + 0.2)));
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, x, y, R * 0.9, '#ff6a18', 0.4 * Math.max(0, 1 - t / this.fb)); // its light on the floor
    if (t < this.fl) { glow(ctx, x, cy, this.flR, '#ffcf88', 0.5); hot(ctx, x, cy, R * 0.32, '#fff0c8', 0.7); } // the flash: 2-3 frames
    const rt = (t - 0.06) / 0.26; // the shock ring a beat after the flash, inside the blast radius
    if (!this.noRing && rt > 0 && rt < 1) ring(ctx, x, y, R * (0.35 + 0.65 * easeOut3(rt)), '#ffc890', 0.6 * (1 - rt) * (1 - rt));
    const off = Math.max(0, (t - this.fb) / 0.22), fa = 1 - off;
    if (fa > 0) {
      ctx.globalCompositeOperation = 'source-over'; // the soot rim: heavier as it cools
      const sa = Math.min(0.9, 0.25 + fbk * 0.9) * fa, soot = this.soot;
      for (const L of this.lumps) lumpAt(ctx, puffSprite(soot, L.v), x + L.dx * sz + 2, cy + L.dy * sz - L.up * fbk * R * 0.1 + 3, sz * L.s * 1.38, sa);
      ctx.globalCompositeOperation = 'lighter'; // the heart: yellow-white to deep orange, shrinking inside its soot
      for (const L of this.lumps) {
        const c = this.heart[Math.min(5, Math.floor(fbk * 4.6 + (L.dx || L.dy > -0.1 ? 0.7 : 0)))];
        lumpAt(ctx, puffSprite(c, (L.v + 1) % 4), x + L.dx * sz - 1, cy + L.dy * sz - L.up * fbk * R * 0.1 - 1.5, sz * L.s * (1.05 - 0.5 * fbk) * L.hs, 0.9 * (1 - fbk * fbk * 0.5) * fa);
      }
      hot(ctx, x, cy, sz * 0.4 * (1 - fbk), '#ffe8b0', 0.85 * (1 - fbk));
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    if (this.t > 0.1) return;
    const { x, cy } = this.geo();
    hot(ctx, x, cy, this.R * 0.18, '#fff0c0', 1 - this.t / 0.1);
    ctx.globalAlpha = 1;
  }
}
export function fireBlast(x, y, r, o = {}) { addFx(new FireBlast(x, y, r, o)); if (r >= 2) shockwave(x, y, r, { delay: 0.06, k: 0.07 }); }

// ---------------------------------------------------------------- E3 mushroom cloud
// Dark smoke lit from below: the cap's top is dark, its underside and the inside of the roll glow orange while hot,
// and the whole cloud greys into smoke as it cools.
const CAP = [steps('#241a16', '#5e544c', 6), steps('#36281f', '#6a5a50', 6), steps('#4a3024', '#746258', 6)]; // top, side, underside
const UNDERLIT = ['#ff9a40', '#f07020', '#d04e10', '#a0320a', '#6a1e06'];
class Mushroom {
  constructor(x, y, r, pal = FIREBALL) {
    Object.assign(this, { x, y, r, t: 0, dur: 4.6, add: false, pal, hot: pal === FIREBALL ? '#ff8a30' : pal[3] });
    this.lit = pal === FIREBALL ? UNDERLIT : [pal[1], pal[2], pal[3], pal[4], pal[5]];
    this.Hm = 95 + r * 26; this.Rc = r * R2PX * 0.5;
    this.stem = Array.from({ length: fxN(16) }, (_, i) => ({ f: i / 15 + rand(-0.02, 0.02), j: rand(-1, 1), v: randi(0, 3), s: rand(0.8, 1.2), w: rand(TAU) }));
    const nc = fxN(40);
    this.cap = Array.from({ length: nc }, (_, i) => ({ th: (i / nc) * TAU * 2 + rand(-0.15, 0.15), ph: rand(TAU), v: randi(0, 3), s: rand(0.75, 1.25) }));
    flash(0.15);
    for (let i = 0; i < fxN(24); i++) { // the ground skirt racing out
      const a = (i / 24) * TAU + rand(0.15), s = r * rand(2.6, 3.4);
      spawn({ type: 'puff', x, y, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(2, 10), drag: 1.5, life: rand(1.4, 2.2), size: 8, size1: 22 + r * 3, ramp: DUST, alpha: 0.45, v: randi(0, 3), rot: rand(TAU), sq: 0.65 });
    }
    scorch(x, y, r * 0.95, 0.9, 14);
    emberDrift(x, y, 26, r * 0.7, 20, pal === FIREBALL ? EMBER : pal);
  }
  update(dt) {
    this.t += dt;
    for (const c of this.cap) c.ph += dt * (2.4 - Math.min(1.6, this.t * 0.4)); // the cap rolls: up the outside, in over the top
    light(this.x, this.y, (3 + this.r * 1.6) * Math.max(0.25, 1 - this.t / this.dur), 1.1 * Math.max(0.25, 1 - this.t / 1.5), 30, this.hot);
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, k = t / this.dur, [X, Y] = P(this.x, this.y), heat = Math.max(0, 1 - t / 2.2), fade = Math.min(1, (1 - k) * 2.2);
    const H = this.Hm * (easeOut(Math.min(1, t / 1.3)) + 0.18 * k), Rr = this.Rc * (easeOut(Math.min(1, t / 1.5)) + 0.2 * k), rt = Rr * 0.56;
    const age = Math.min(5, Math.round(clamp((t - 0.8) / 3, 0, 1) * 5)), li = Math.min(4, Math.floor((1 - heat) * 5));
    if (t > 0.15 && t < 2.8) shimmer(ctx, X - this.Rc * 1.6, Y - H - rt * 2.5, this.Rc * 3.2, H + rt * 3, 2.2 * (1 - t / 2.8), t);
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, X, Y, this.Rc * 2.4, this.hot, 0.5 * Math.max(0, 1 - t / 3));
    if (t < 0.35) glow(ctx, X, Y - 20, this.Rc * 1.6 * easeOut(t / 0.35 + 0.2), this.pal[2], 0.6 * (1 - t / 0.35));
    const puff = (px, py, sz, v, band, lit, a) => { // dark smoke, and its lower half lit from below while it's hot
      ctx.globalCompositeOperation = 'source-over';
      lumpAt(ctx, puffSprite(CAP[band][age], v), px, py, sz, a * 0.92);
      if (lit > 0.02 && heat > 0.02) { ctx.globalCompositeOperation = 'lighter'; lumpAt(ctx, puffSprite(this.lit[li], v), px, py + sz * 0.35, sz * 0.65, a * heat * lit * 0.65); }
    };
    for (const s of this.stem) { // the stem: narrow in the middle, flared at the foot and under the cap, fire inside it low down
      const z = H * s.f * 0.94, w = (10 + this.r * 3.2) * (1.6 - Math.sin(Math.min(1, s.f) * Math.PI) * 0.8) * s.s;
      puff(X + s.j * 4 + Math.sin(t * 2 + s.w) * 3 * s.f, Y - z, w, s.v, 1, Math.max(0, 0.7 - s.f * 1.4), fade * Math.min(1, t * 4));
    }
    const ord = this.cap.slice().sort((a, b) => Math.sin(a.th) - Math.sin(b.th)); // the cap: a vortex ring of puffs, back half first
    for (const c of ord) {
      const up = Math.sin(c.ph), rr = Rr + rt * Math.cos(c.ph), px = X + rr * Math.cos(c.th), py = Y - H - rt * up * 0.9 + rr * Math.sin(c.th) * 0.32;
      puff(px, py, rt * 1.1 * c.s, c.v, up > 0.35 ? 0 : up < -0.3 ? 2 : 1, clamp(-0.1 - up * 0.9, 0, 1), fade * Math.min(1, t * 3));
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    if (this.t > 0.15) return;
    const [X, Y] = P(this.x, this.y, 20);
    hot(ctx, X, Y, this.Rc * 0.7 * (1 - this.t / 0.15), '#fff4d0', 1 - this.t / 0.15);
    ctx.globalAlpha = 1;
  }
}
export function mushroom(x, y, r, pal) {
  addFx(new Mushroom(x, y, r, pal));
  addFx(new FireBlast(x, y, r * 0.8, { pal: pal || FIREBALL, noRing: true }));
  shockwave(x, y, r * 1.4, { delay: 0.1, k: 0.1, dur: 0.8, dust: true });
}

// ---------------------------------------------------------------- E4 meteor
/** a falling meteor of Delayed d (fx 'meteor'): its rock, ionised streak and the shadow growing under it.
 *  parts: 'all' | 'sky' (rock and streak) | 'ground' (shadow and heat) */
export function drawMeteorFall(ctx, d, parts = 'all') {
  const k = Math.min(1, d.t / d.delay), r = d.r || 1.4, E = d.E || elem(d.el || 'fire');
  const pos = (kk) => P(d.x - (1 - kk) * 4.1, d.y + (1 - kk) * 0.6, (1 - kk) * 250 + 8);
  const [gx, gy] = P(d.x, d.y), op = ctx.globalCompositeOperation;
  if (parts !== 'sky') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.12 + 0.4 * k * k; ctx.fillStyle = '#0a0604';
    ctx.beginPath(); ctx.ellipse(gx, gy, r * R2PX * (0.25 + 0.6 * k), r * R2PX * (0.25 + 0.6 * k) * ISO, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, gx, gy, r * R2PX * 1.2, E.glow, 0.55 * k * k * k);
  }
  if (parts !== 'ground' && k < 1) {
    const [x, y] = pos(k), [x2, y2] = pos(Math.max(0, k - 0.08)), a = Math.atan2(y - y2, x - x2), s = 0.8 + r * 0.35;
    meteorRock(ctx, x, y, a, s, E, d.t);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
}
/** a meteor at (x, y) world px heading `a`: a tapering ionised tail, a lumpy dark rock with an incandescent leading face */
function meteorRock(ctx, x, y, a, s, E, t, L = 95) {
  const c = Math.cos(a), sn = Math.sin(a), nx = -sn, ny = c;
  ctx.globalCompositeOperation = 'lighter';
  for (const [col, w, al, f] of [[E.dark, 11, 0.45, 1], [E.glow, 6.5, 0.7, 0.72], ['#fff2c8', 2.6, 0.95, 0.42]]) { // tapered tails
    const tl = L * s * f, tx = x - c * tl, ty = y - sn * tl, g = ctx.createLinearGradient(x, y, tx, ty);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.globalAlpha = al;
    ctx.beginPath(); ctx.moveTo(x + nx * w * s, y + ny * w * s); ctx.lineTo(tx, ty); ctx.lineTo(x - nx * w * s, y - ny * w * s); ctx.closePath(); ctx.fill();
  }
  glow(ctx, x, y, 30 * s, E.glow, 0.85);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.fillStyle = '#24160e'; ctx.beginPath();
  for (let i = 0; i < 9; i++) { const q = (i / 9) * TAU + t * 3, d = 7 * s * (0.78 + 0.22 * Math.sin(i * 2.7)); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, y + Math.sin(q) * d); }
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = E.glow; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(x + c * 2.6 * s, y + sn * 2.6 * s, 4.8 * s, a - 1.3, a + 1.3); ctx.closePath(); ctx.fill();
  hot(ctx, x + c * 4 * s, y + sn * 4 * s, 6 * s, E.core, 0.9);
  ctx.globalAlpha = 1;
}
// the falling rock above everything, while its Delayed lasts
class MeteorSky {
  constructor(d) { this.d = d; this.add = true; }
  update() { return !this.d.dead && this.d.t < this.d.delay && this.d.world && this.d.world.hazards.includes(this.d); }
  draw(ctx) { drawMeteorFall(ctx, this.d, 'sky'); }
}
function meteorTrail(x, y, z, E, dt, s = 1) {
  if (Math.random() < dt * 30) spawn({ type: 'puff', x: x + rand(-0.06, 0.06), y: y + rand(-0.06, 0.06), z, vz: rand(4, 14), drag: 0.8, life: rand(0.6, 1.1), size: 4 * s, size1: 12 * s, ramp: SMOKE, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) });
  if (Math.random() < dt * 45) spawn({ type: 'ember', x, y, z, vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-30, 20), life: rand(0.2, 0.45), size: rand(0.8, 1.3) * s, ramp: EMBER, add: true, seed: rand(TAU) });
}
function meteorImpact(x, y, r, el, o = {}) {
  const E = elem(el), pal = el === 'cold' ? ICEFIRE : FIREBALL;
  addFx(new FireBlast(x, y, r * 1.05, { pal, flash: true }));
  droplets(x, y, 12, Math.min(26, 10 + r * 6), 2.2 + r * 1.2, pal === FIREBALL ? EMBER : ICEFIRE);
  addFx(new Crust(x, y, r * 0.75, 3.4, pal === FIREBALL ? EMBER : ICEFIRE), 'ground');
  shockwave(x, y, r * 1.4, { delay: 0.08, k: 0.08, color: E.core });
  addFx(new Debris(x, y, Math.min(14, 6 + r * 3), 1.5 + r, { cols: CHAR }));
  boom(r, o);
}
const meteorDelayed = {
  delayedTick(d, dt) {
    if (!d._sky) d._sky = addFx(new MeteorSky(d));
    const k = d.t / d.delay, [x, y] = [d.x - (1 - k) * 4.1, d.y + (1 - k) * 0.6];
    meteorTrail(x, y, (1 - k) * 250 + 8, d.E, dt, 0.8 + d.r * 0.3);
    return true;
  },
  delayedDraw(ctx, d) { // the hero's own target: a soft element ring, filling as it falls, and the shadow
    const k = Math.min(1, d.t / d.delay), [x, y] = P(d.x, d.y), R = d.r * R2PX;
    ctx.globalCompositeOperation = 'lighter';
    ring(ctx, x, y, R, d.E.glow, 0.35 + 0.35 * k);
    floorGlow(ctx, x, y, R * k, d.E.glow, 0.25 * k);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    drawMeteorFall(ctx, d, 'ground');
    return true;
  },
  blast(x, y, r, el, fx, o) { meteorImpact(x, y, r, el, o); return true; },
};
const meteorRain = {
  rainDraw(ctx, rn, f, x, y) {
    const E = rn.E, [px, py] = P(x, y, f.z);
    meteorRock(ctx, px, py, Math.PI / 2 + 0.12, 0.62, E, rn.t + f.x, 80); // (rain falls straight down the screen)
    ctx.globalCompositeOperation = 'source-over';
    const [gx, gy] = P(f.x, f.y), k = 1 - f.z / 300; // its shadow growing as it falls
    ctx.globalAlpha = 0.1 + 0.3 * k; ctx.fillStyle = '#0a0604'; ctx.beginPath(); ctx.ellipse(gx, gy, 6 + 12 * k, (6 + 12 * k) * ISO, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    if (Math.random() < 0.25) spawn({ type: 'ember', x, y, z: f.z, vz: 30, life: 0.3, size: 1, ramp: EMBER, add: true });
    return true;
  },
  blast(x, y, r, el, fx, o) {
    addFx(new FireBlast(x, y, r, { pal: FIREBALL }));
    droplets(x, y, 10, 6, 2.2);
    if (Math.random() < 0.5) addFx(new Crust(x, y, r * 0.6, 2.4), 'ground');
    boom(r, o);
    return true;
  },
};

// ---------------------------------------------------------------- E5 implode -> nova
// In: motes spiral in on staggered, tapered comet paths onto a gathering core (a lensing dark heart for the void, a
// swelling ember for the sun) with a tilted accretion arc; out: a pop grown from nothing, a star, a ring and sparks.
class Implode {
  constructor(x, y, r, pal) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.75, add: false, pal, R: r * R2PX, popT: 0.15, dark: pal === VOIDPAL, tilt: rand(-0.5, 0.5) });
    const tw = Math.random() < 0.5 ? -1 : 1;
    this.motes = Array.from({ length: fxN(20) }, () => ({ a: rand(TAU), d: rand(0.8, 1.7), z: rand(-14, 34), w: rand(1, 2.6), tw: tw * rand(0.9, 2), dl: rand(0, 0.06), c: Math.random() < 0.6 ? 1 : 2 }));
  }
  update(dt) {
    this.t += dt;
    if (!this.popped && this.t >= this.popT) {
      this.popped = true;
      for (let i = 0; i < fxN(26); i++) {
        const a = rand(TAU), s = rand(3, 8) * (0.6 + this.r * 0.25);
        spawn({ type: 'spark', x: this.x, y: this.y, z: 20, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-40, 120), g: 120, drag: 2, life: rand(0.3, 0.6), size: rand(1, 2), ramp: [this.pal[0], this.pal[1], this.pal[2]], add: true });
      }
      flash(0.08);
    }
    light(this.x, this.y, this.popped ? (4 + this.r * 3) * Math.max(0, 1 - (this.t - this.popT) * 2) : 2, this.popped ? 1.6 : 0.6, 20, this.pal[2]);
    return this.t < this.dur;
  }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), z = 20, R = this.R, cy = y - z;
    if (this.t < this.popT) {
      const k = this.t / this.popT, e = easeOut3(k);
      if (this.dark && this.r >= 1.4) lens(ctx, x, cy, R * 0.45 * (0.4 + 0.6 * e), 0.3 + 0.2 * e, 5); // the void bends the room inward
      ctx.globalCompositeOperation = 'source-over'; // the gathering core's dark halo (soft, not a disc)
      glow(ctx, x, cy, R * (0.5 - 0.25 * e), this.dark ? '#06020a' : '#2a0c04', 0.75 * Math.min(1, k * 3));
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      const pos = (m, kk) => { const d = R * m.d * (1 - kk), a = m.a + m.tw * kk * 1.4; return [x + Math.cos(a) * d, cy + Math.sin(a) * d * 0.55 - m.z * (1 - kk)]; };
      for (const m of this.motes) { // comet motes: thick at the head (nearest the core), thin tail, each on its own clock
        const kk = clamp((this.t - m.dl) / (this.popT - m.dl), 0, 1);
        if (kk <= 0) continue;
        const h = easeOut3(kk), tl = Math.max(0, h - 0.22), [hx, hy] = pos(m, h), [mx, my] = pos(m, (h + tl) / 2), [tx, ty] = pos(m, tl);
        ctx.strokeStyle = this.pal[m.c]; ctx.globalAlpha = 0.9 * Math.min(1, kk * 3);
        ctx.lineWidth = m.w * 0.5; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(mx, my); ctx.stroke();
        ctx.lineWidth = m.w; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(hx, hy); ctx.stroke();
      }
      const cr = 3 + 7 * e; // the accretion arc: a tilted, broken ellipse round the core
      ctx.strokeStyle = this.pal[2]; ctx.globalAlpha = 0.85 * e; ctx.lineWidth = 1.5 + e;
      ctx.beginPath(); ctx.ellipse(x, cy, cr * 2.2, cr * 0.7, this.tilt, this.t * 9, this.t * 9 + 3.6); ctx.stroke();
      if (this.dark) { ctx.globalCompositeOperation = 'source-over'; glow(ctx, x, cy, cr * 1.6, '#020004', 0.95); ctx.globalCompositeOperation = 'lighter'; hot(ctx, x + cr * 0.6, cy - cr * 0.2, 2.5, this.pal[1], 0.8 * e); }
      else hot(ctx, x, cy, cr * 1.5, this.pal[1], 0.5 + 0.4 * e);
    } else { // out: a pop grown from nothing, a ring, a star
      const k = (this.t - this.popT) / (this.dur - this.popT), g = k < 0.15 ? k / 0.15 : 1, f = 1 - k;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x, cy, R * 1.0 * g, this.pal[2], 0.55 * f * f);
      hot(ctx, x, cy, R * 0.2 * g * (1 - k * 0.6), this.pal[1], 0.8 * f);
      star(ctx, x, cy, R * 1.1 * g * (1 - k * 0.5), this.pal[2], 0.7 * f, 0.2);
      ring(ctx, x, y, R * (0.2 + 0.8 * easeOut3(k)), this.pal[2], 0.9 * f * f);
      ring(ctx, x, y, R * (0.15 + 0.75 * easeOut3(k)), this.pal[1], 0.5 * f * f);
      floorGlow(ctx, x, y, R * 1.1, this.pal[2], 0.3 * f);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t > this.popT && this.t < this.popT + 0.05) { const [x, y] = P(this.x, this.y, 20); hot(ctx, x, y, this.R * 0.14, '#ffffff', 1 - (this.t - this.popT) / 0.05); ctx.globalAlpha = 1; } }
}
const VOIDPAL = ['#ffffff', '#f0d0ff', '#c060ff', '#5a10c0'];
const SUNPAL = ['#ffffff', '#fff0a0', '#ff9a28', '#c03008'];
export function implode(x, y, r, pal = VOIDPAL) { addFx(new Implode(x, y, r, pal)); if (r >= 2) shockwave(x, y, r, { delay: 0.16, k: 0.07 }); }

// ---------------------------------------------------------------- E6 fireworks
// A shell bursts high (z 90+): for a quarter second its stars are radial streaks from the heart, then heads with drooping
// tails, white -> colour -> dim, crackling out. Stars move on drag and gravity in screen px (a sphere seen from afar).
const SHELLS = [['#ffffff', '#ffd0dc', '#ff4060'], ['#ffffff', '#d0f0ff', '#40b0ff'], ['#ffffff', '#fff2b0', '#ffc020'], ['#ffffff', '#d8ffd8', '#40e060'], ['#ffffff', '#f0d8ff', '#b050ff'], ['#ffffff', '#ffe0c0', '#ff8020']];
const SH_DRAG = 3.2, SH_G = 38;
function glitterUpd(p) { if (Math.random() < 0.06) p.seed = rand(TAU); }
class Shell {
  constructor(x, y, z, s, pal) {
    Object.assign(this, { x, y, z, s, pal, t: 0, dur: 2, add: true, dim: mixHex(pal[2], '#000000', 0.45) });
    const n = fxN(Math.min(48, Math.round(38 * s))), S = 250 * s;
    this.st = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.05, 0.05), pr = Math.sqrt(1 - Math.random() ** 2) * rand(0.92, 1.06);
      return { vx: Math.cos(a) * S * pr, vy: Math.sin(a) * S * pr, die: rand(1.3, 1.85), seed: rand(TAU) };
    });
  }
  at(s, t) { const e = (1 - Math.exp(-SH_DRAG * t)) / SH_DRAG; return [s.vx * e, s.vy * e + SH_G * t * t]; }
  update(dt) {
    this.t += dt;
    if (this.t < 0.5) light(this.x, this.y, 4.5, 1.3 * (1 - this.t / 0.5), this.z, this.pal[2]);
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [cx, cy] = P(this.x, this.y, this.z), [gx, gy] = P(this.x, this.y);
    if (t < 0.5) { // the lift charge's trail: from the ground up to the burst, bright at the top, fading
      const f = 1 - t / 0.5;
      ctx.strokeStyle = '#ffc070';
      for (let i = 0; i < 4; i++) { ctx.globalAlpha = 0.45 * f * ((i + 1) / 4); ctx.lineWidth = 0.6 + i * 0.4; ctx.beginPath(); ctx.moveTo(gx, lerp(gy, cy, i / 4)); ctx.lineTo(gx, lerp(gy, cy, (i + 1) / 4)); ctx.stroke(); }
    }
    if (t < 0.15) glow(ctx, cx, cy, 46 * this.s * (0.6 + t * 3), this.pal[2], 0.45 * (1 - t / 0.15)); // the bloom
    if (t < 0.035) hot(ctx, cx, cy, 9, '#ffffff', 1);
    ctx.lineCap = 'round';
    const streak = t < 0.25, col = t < 0.07 ? this.pal[1] : t < 1 ? this.pal[2] : this.dim;
    ctx.strokeStyle = col;
    for (let pass = 0; pass < 2; pass++) { // tails: a faint long one, then a short bright one at the head
      ctx.globalAlpha = (pass ? 0.95 : 0.4) * Math.min(1, 2.2 - t);
      ctx.lineWidth = pass ? 1.6 : 1;
      ctx.beginPath();
      for (const s of this.st) {
        if (t > s.die) continue;
        const [hx, hy] = this.at(s, t), back = streak ? (pass ? t * 0.45 : t * 0.08) : Math.max(0, t - (pass ? 0.06 : 0.22)), [bx, by] = this.at(s, back);
        if (!streak && !pass) { const [mx, my] = this.at(s, (t + back) / 2); ctx.moveTo(cx + bx, cy + by); ctx.lineTo(cx + mx, cy + my); ctx.lineTo(cx + hx, cy + hy); } else { ctx.moveTo(cx + bx, cy + by); ctx.lineTo(cx + hx, cy + hy); }
      }
      ctx.stroke();
    }
    for (const s of this.st) { // the heads: white first, the colour, then crackling out
      if (t > s.die) continue;
      const late = t > s.die - 0.45;
      if (late && Math.sin(t * 47 + s.seed * 9) < 0.1) continue;
      const [hx, hy] = this.at(s, t);
      hot(ctx, cx + hx, cy + hy, late && Math.random() < 0.15 ? 5 : 2.6, t < 0.06 || (late && Math.random() < 0.3) ? '#ffffff' : this.pal[1], late ? 0.9 : 1);
    }
    ctx.globalAlpha = 1;
  }
}
function fireworkShell(x, y, z, s = 1) {
  const pal = SHELLS[randi(0, SHELLS.length - 1)];
  addFx(new Shell(x, y, z, s, pal));
  for (let i = 0; i < fxN(Math.round(12 * s)); i++) { // crackling glitter left hanging and drifting down
    const a = rand(TAU), sp = rand(0.6, 2.4) * s;
    spawn({ type: 'ember', x, y, z: z + rand(-25, 15), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-30, 10), g: 30, drag: 2.5, life: rand(1.2, 2), size: rand(0.8, 1.2), ramp: ['#ffffff', '#fff4d0', pal[1]], add: true, seed: rand(TAU), fl: 70, upd: glitterUpd, free: true });
  }
}
export function fireworks(x, y, r, o = {}) {
  const n = r >= 1.4 ? 3 : r >= 0.9 ? 2 : 1;
  for (let i = 0; i < n; i++) fireworkShell(x + (i ? rand(-0.7, 0.7) * r : 0), y + (i ? rand(-0.7, 0.7) * r : 0), rand(95, 130) + i * 12, 0.8 + r * 0.25);
  for (let i = 0; i < fxN(8); i++) { const a = rand(TAU), s = rand(1, 3) * r; spawn({ type: 'spark', x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(20, 90), g: 300, drag: 2, life: rand(0.2, 0.4), size: 1.2, ramp: SPARK, add: true }); }
  boom(r * 0.6, o, 'explode');
}

// ---------------------------------------------------------------- E7 ground slam
/** radial cracks (tapered dark seams with a lit lip) racing out to r tiles in a few frames, and a dark dent at the centre */
class Cracks {
  constructor(x, y, r, life = 4) {
    Object.assign(this, { x, y, r, life, t: 0, add: false });
    const [cx, cy] = P(x, y), R = r * R2PX, nc = 6 + Math.round(r * 2.5), w = clamp(2.4 + r * 0.6, 2.6, 4.2);
    this.path = new Path2D(); this.lip = new Path2D();
    for (let i = 0; i < nc; i++) {
      const a = (i / nc) * TAU + rand(-0.25, 0.25), d = R * rand(0.62, 0.98);
      const pts = jagPts(cx + Math.cos(a) * R * 0.06, cy + Math.sin(a) * R * 0.06 * ISO, cx + Math.cos(a) * d, cy + Math.sin(a) * d * ISO, 0.22, 7);
      taperPath(this.path, pts, w, 0.6);
      taperPath(this.lip, pts.map((v, j) => (j % 2 ? v - 1.4 : v)), w * 0.45, 0.3);
      if (pts.length >= 8 && Math.random() < 0.65) {
        const j = (pts.length / 4) | 0, b = a + (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 0.9), l = d * rand(0.25, 0.4);
        taperPath(this.path, jagPts(pts[j * 2], pts[j * 2 + 1], pts[j * 2] + Math.cos(b) * l, pts[j * 2 + 1] + Math.sin(b) * l * ISO, 0.25, 6), w * 0.55, 0.4);
      }
    }
    this.cx = cx; this.cy = cy; this.R = R;
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, grow = easeOut3(Math.min(1, this.t / 0.14)), fade = Math.min(1, (1 - k) * 3);
    ctx.globalCompositeOperation = 'source-over';
    if (this.t < 0.8) floorGlow(ctx, this.cx, this.cy, this.R * 0.45, '#0a0604', 0.6 * (1 - this.t / 0.8)); // the dent
    ctx.save();
    ctx.beginPath(); ctx.ellipse(this.cx, this.cy, this.R * 1.08 * grow + 2, (this.R * 1.08 * grow + 2) * ISO, 0, 0, TAU); ctx.clip();
    ctx.globalAlpha = 0.9 * fade; ctx.fillStyle = '#0c0705'; ctx.fill(this.path);
    ctx.globalAlpha = 0.35 * fade; ctx.fillStyle = '#ffe8cc'; ctx.fill(this.lip);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
/** a ground slam out to r tiles over `dur` s: radial cracks, rock chunks on parabolas with shadows, low dust where it breaks */
export function groundSlam(x, y, r, o = {}) {
  const dur = o.dur || 0.45;
  for (let i = 0; i < fxN(Math.min(14, 5 + r * 3)); i++) { // low dust kicked up along the cracks (no ring)
    const a = rand(TAU), d = r * rand(0.05, 0.3), s = r * rand(1.2, 2.4);
    spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(0, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(10, 26), drag: 3, life: rand(0.8, 1.4),
      size: 7 + r * 1.5, size1: 16 + r * 4, ramp: o.dust || DUST, alpha: 0.55, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.7 });
  }
  addFx(new Debris(x, y, Math.min(18, 8 + r * 4), 1 + r * 0.8, { size: 1.35 + r * 0.15 }));
  addFx(new Cracks(x, y, r * 0.95, 3.8), 'ground');
  if (r >= 2) addFx(new Shock(x, y, r, { dur, k: 0.06, edge: false }));
  light(x, y, 2 + r, 0.6);
  if (o.boom !== false) boom(r, o, 'thud');
}

// ---------------------------------------------------------------- F1 fire wall of tongues
function tongueAt(x, y, h, pal = TONGUE, z = 0) {
  spawn({ type: 'tongue', x: x + rand(-0.12, 0.12), y: y + rand(-0.12, 0.12), z, vz: rand(16, 40), life: rand(0.3, 0.55), size: h * rand(0.75, 1.1), size1: h * 0.35, ramp: pal, add: true, v: randi(0, 2), seed: rand(TAU) });
}
function wallTick(ar, dt) {
  const w = ar.wall || { born: 0, env: 1 }, age = ar.t - (w.born || 0);
  if (age < 0) return true;
  const grow = Math.min(1, age / 0.18) * Math.min(1, (ar.dur - ar.t) * 1.8), h = 7 * w.env * grow;
  if (Math.random() < dt * 22 * grow) tongueAt(ar.x, ar.y, h + 2, palOf(ar.el));
  if (Math.random() < dt * 4 * grow) spawn({ type: 'ember', x: ar.x + rand(-0.2, 0.2), y: ar.y + rand(-0.2, 0.2), z: 20 * w.env, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(30, 60), rise: 40, life: rand(0.6, 1.2), size: 0.9, ramp: EMBER, add: true, seed: rand(TAU), upd: emberUpd });
  if (w.mid && Math.random() < dt * 2) spawn({ type: 'puff', x: ar.x, y: ar.y, z: 34 * w.env, vz: rand(14, 28), life: rand(1, 1.6), size: 6, size1: 18, ramp: SMOKE, alpha: 0.28, v: randi(0, 3), rot: rand(TAU) });
  light(ar.x, ar.y, 1.8, 0.55 * grow, 20, '#ff8020');
  return true;
}
function wallDraw(ctx, ar) {
  const w = ar.wall || { born: 0, env: 1, ph: 0 }, age = ar.t - (w.born || 0);
  if (age < 0) return true;
  const grow = easeOut(Math.min(1, age / 0.2)) * Math.min(1, (ar.dur - ar.t) * 1.8), [x, y] = P(ar.x, ar.y), pal = palOf(ar.el);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * grow; ctx.fillStyle = '#140a06'; // ash and char under the flames
  ctx.beginPath(); ctx.ellipse(x, y, 17, 8, 0, 0, TAU); ctx.fill();
  if (w.mid && w.box && ar.t < ar.dur - 0.3) shimmer(ctx, w.box[0], w.box[1], w.box[2], w.box[3], 1.6, ar.t, 0.5);
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, x, y, 34, pal[3], 0.6 * grow);
  hot(ctx, x, y - 4, 12, pal[1], 0.5 * grow);
  for (let i = 0; i < 5; i++) { // out-of-phase tongues: long and short tips taking turns over a steady base, overlapping the next segment's
    const ph = ar.t * (6.5 + i * 1.3) + (w.ph || 0) + i * 1.9, h = (26 + 15 * Math.sin(ph) + 8 * Math.sin(ph * 2.3)) * w.env * grow * (i === 2 ? 1.2 : i % 4 === 0 ? 0.75 : 1), ox = (i - 2) * 8 + Math.sin(ph * 0.7) * 2, oy = (i % 2) * 3 - 1.5;
    if (h <= 2) continue;
    ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[3 - (i % 2)], i % 3), x + ox - h * 0.3, y + oy - h + 4, h * 0.6, h);
    ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[1], (i + 1) % 3), x + ox - h * 0.15, y + oy - h * 0.62 + 3, h * 0.3, h * 0.62);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const fireWall = {
  wall(p, segs, info) {
    const n = segs.length, mid = (n - 1) / 2;
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    segs.forEach((s, i) => {
      const d = info.ring ? 0 : Math.abs(i - mid) / Math.max(1, mid);
      s.wall = { born: d * 0.32, env: info.ring ? 0.9 : 1.05 - 0.45 * d * d, ph: rand(TAU), mid: Math.abs(i - mid) < 0.6 };
      const [x, y] = P(s.x, s.y); bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y);
    });
    const m = segs[Math.round(mid)];
    if (m) { m.wall.mid = true; m.wall.box = [bx0 - 20, by0 - 70, bx1 - bx0 + 40, by1 - by0 + 76]; }
    sfx('fire', 0.8);
  },
  areaTick: wallTick,
  areaDraw: wallDraw,
};

// ---------------------------------------------------------------- F2 fire tornado
// A funnel silhouette: a narrow white-hot foot, fire licking up the lower half, a dark smoke body widening ~3.5x to the
// top and a smoke crown rolling over it; the whole column sways.
const NADO_DARK = ['#2c201a', '#3a2e27', '#4c4038', '#5e5249'], NADO_SMOKE = ['#3a2e28', '#463a33', '#54483f', '#5e5249'];
function nadoTick(ar, dt) {
  const r = ar.r, pal = palOf(ar.el);
  if (Math.random() < dt * 22) { // fire licking round its foot
    const a = rand(TAU), d = r * rand(0.08, 0.28);
    tongueAt(ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d, rand(5, 8), pal);
  }
  if (Math.random() < dt * 12) { // embers flung off the funnel
    const a = rand(TAU), h = rand(20, 80), rr = (0.2 + h / 110) * r;
    spawn({ type: 'ember', x: ar.x + Math.cos(a) * rr, y: ar.y + Math.sin(a) * rr, z: h, vx: -Math.sin(a) * 3 + Math.cos(a), vy: Math.cos(a) * 3 + Math.sin(a), vz: rand(10, 40), drag: 1.2, life: rand(0.5, 1), size: rand(0.8, 1.3), ramp: EMBER, add: true, seed: rand(TAU) });
  }
  if (Math.random() < dt * 3) spawn({ type: 'puff', x: ar.x + rand(-0.3, 0.3), y: ar.y + rand(-0.3, 0.3), z: 128 + ar.r * 10, vz: rand(10, 22), vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), life: rand(1.2, 2), size: 10, size1: 22, ramp: NADO_SMOKE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), free: true });
  light(ar.x, ar.y, r * 2.2, 0.9, 40, '#ff8020');
  return true;
}
function nadoDraw(ctx, ar) {
  const t = ar.t, k = Math.min(1, t * 3) * Math.min(1, (ar.dur - t) * 1.6), [X, Y] = P(ar.x, ar.y), R = ar.r * R2PX, pal = palOf(ar.el);
  const ph = ar._ph ?? (ar._ph = rand(TAU)), H = (118 + ar.r * 10) * (0.35 + 0.65 * k), rf = 8, rt = Math.min(46, R * 0.62);
  const rad = (f) => rf + (rt - rf) * Math.pow(f, 0.95) + 1.5 * Math.sin(t * 7 + f * 8), sway = (f) => Math.sin(t * 2.1 + f * 2.6 + ph) * 9 * f * f;
  shimmer(ctx, X - rt * 1.3, Y - H - 20, rt * 2.6, H + 24, 1.8, t, 0.45 * k);
  ctx.globalCompositeOperation = 'source-over';
  floorGlow(ctx, X, Y, R * 1.05, '#140a06', 0.55 * k); // char under its foot
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, X, Y, R * 0.8, pal[3], 0.45 * k);
  // the funnel's silhouette: an inverted cone of dark smoke, clear at the foot, thick at the top
  const N = 12, edge = (f, side) => X + sway(f) + side * rad(f) * (1 + 0.1 * noise2(t * 3 + f * 6, side + ph));
  const g = ctx.createLinearGradient(0, Y, 0, Y - H);
  g.addColorStop(0, 'rgba(36,24,18,0)'); g.addColorStop(0.25, 'rgba(36,24,18,0.7)'); g.addColorStop(0.6, 'rgba(40,30,25,0.92)'); g.addColorStop(1, 'rgba(52,42,36,0.95)');
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = k; ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) ctx.lineTo(edge(i / N, -1), Y - 4 - (H * i) / N);
  for (let i = N; i >= 0; i--) ctx.lineTo(edge(i / N, 1), Y - 4 - (H * i) / N);
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; // its flanks lit by the fire inside, fading up the funnel
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    const f0 = i / N, f1 = (i + 1) / N;
    ctx.strokeStyle = pal[i < 2 ? 2 : 3]; ctx.globalAlpha = 0.75 * k * (1 - i / 7); ctx.lineWidth = Math.max(1, 3 - i * 0.35);
    ctx.beginPath(); ctx.moveTo(edge(f0, side), Y - 4 - H * f0); ctx.lineTo(edge(f1, side), Y - 4 - H * f1); ctx.stroke();
  }
  const S = 10, M = 4;
  for (let pass = 0; pass < 2; pass++) { // puffs spinning round it for texture: the back half, then the front
    for (let i = 0; i < S; i++) {
      const f = i / (S - 1), cx = X + sway(f), cy = Y - 4 - H * f, rr = rad(f), spin = t * (8 - 4 * f) + ph, sz = rr * 0.5 + 3;
      for (let j = 0; j < M; j++) {
        const th = spin + (j / M) * TAU + f * 2.4, sn = Math.sin(th), front = sn > 0;
        if (front !== (pass === 1)) continue;
        const px = cx + Math.cos(th) * rr * 0.85, py = cy + sn * rr * ISO * 0.8, v = (i + j) % 4;
        if (f > 0.3) { ctx.globalCompositeOperation = 'source-over'; lumpAt(ctx, puffSprite(NADO_DARK[Math.min(3, Math.floor((f - 0.3) * 4.5))], v), px, py, sz, k * Math.min(0.8, (f - 0.3) * 2.6) * (front ? 1 : 0.8)); }
        if (f < 0.55) { ctx.globalCompositeOperation = 'lighter'; lumpAt(ctx, puffSprite(pal[f < 0.14 ? 1 : f < 0.34 ? 2 : 3], (v + 1) % 4), px, py - 2, sz * 0.75, k * (front ? 0.7 : 0.35) * (1 - f / 0.55)); }
      }
    }
    if (!pass) { ctx.globalCompositeOperation = 'lighter'; hot(ctx, X, Y - 8, rf * 2.2, pal[1], 0.8 * k); glow(ctx, X + sway(0.25), Y - H * 0.25, rt * 0.55, pal[3], 0.3 * k); }
  }
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; // two flame licks wrapping the lower funnel, tapering as they climb
  for (let b = 0; b < 2; b++) {
    for (let i = 0; i < 10; i++) {
      const f0 = (i / 10) * 0.75, f1 = ((i + 1) / 10) * 0.75, th = (f) => t * 9 + b * Math.PI + f * 10, at = (f) => [X + sway(f) + Math.cos(th(f)) * rad(f), Y - 4 - H * f + Math.sin(th(f)) * rad(f) * ISO * 0.9];
      if (Math.sin(th((f0 + f1) / 2)) < 0) continue;
      const [x0, y0] = at(f0), [x1, y1] = at(f1);
      ctx.strokeStyle = pal[f0 < 0.25 ? 1 : 2]; ctx.globalAlpha = 0.95 * k * (1 - f0 * 0.8); ctx.lineWidth = Math.max(1, Math.round(5 * (1 - f0 / 0.75)));
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = 'source-over'; // the crown: smoke rolling over the top
  for (let j = 0; j < 6; j++) {
    const th = t * 1.3 + (j / 6) * TAU + ph, px = X + sway(1) + Math.cos(th) * rt * 0.9, py = Y - 4 - H + Math.sin(th) * rt * ISO * 0.7 - 3 * Math.cos(th * 2);
    lumpAt(ctx, puffSprite(NADO_DARK[2 + (j % 2)], j % 4), px, py, rt * 0.42, 0.85 * k);
  }
  ctx.globalAlpha = 1;
  return true;
}
const firenado = { areaTick: nadoTick, areaDraw: nadoDraw };

// ---------------------------------------------------------------- F3 the Wyrmflame Serpent
// The projectile itself weaves on an S (22 px either side on screen, ~2 Hz); its body follows the head's own path: dark scale
// plates with glowing notched seams and a flame mane, a horned skull silhouette with a hot rim and burning eyes, and a
// wake of tongues every 0.4 tiles that burn ~1.5 s.
const SERP_A = 22, SERP_L = 125, SERP_SEG = 4.4, SERP_N = 32; // the S on screen: 22 px either side (0.5-1 tile), 125 px long (~2 Hz)
class Wake {
  constructor(pal) { Object.assign(this, { list: [], pal, add: false, idle: 0, open: true }); }
  push(x, y) { this.list.push({ x, y, t: 0, life: rand(1.3, 1.7), ph: rand(TAU), h: rand(0.8, 1.2) }); }
  update(dt) {
    this.idle += dt;
    if (this.idle > 0.25) this.open = false;
    for (const w of this.list) w.t += dt;
    this.list = this.list.filter((w) => w.t < w.life);
    return this.open || this.list.length > 0;
  }
  draw(ctx) {
    const pal = this.pal;
    ctx.globalCompositeOperation = 'source-over';
    for (const w of this.list) { const [x, y] = P(w.x, w.y); floorGlow(ctx, x, y, 17, '#140806', 0.5 * (1 - w.t / w.life * 0.6)); }
    ctx.globalCompositeOperation = 'lighter';
    for (const w of this.list) {
      const k = w.t / w.life, env = Math.min(1, w.t * 8) * (1 - k) ** 0.7, [x, y] = P(w.x, w.y);
      floorGlow(ctx, x, y, 18, pal[3], 0.5 * env);
      const h = 20 * w.h * env * (0.75 + 0.25 * Math.sin(w.t * 13 + w.ph)), h2 = 13 * w.h * env * (0.75 + 0.25 * Math.sin(w.t * 17 + w.ph * 2));
      if (h > 2) { ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[3], (w.ph * 3) | 0), x - h * 0.3 - 3, y - h + 2, h * 0.6, h); }
      if (h2 > 2) { ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[2], (w.ph * 5) | 0), x - h2 * 0.25 + 4, y - h2 + 3, h2 * 0.5, h2); ctx.drawImage(tongueSprite(pal[1], 1), x - h2 * 0.12 + 4, y - h2 * 0.55 + 3, h2 * 0.25, h2 * 0.55); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function serpentTick(pr, dt) {
  const pal = palOf(pr.el);
  if (!pr.wake) { pr.wph = Math.random() < 0.5 ? 0 : Math.PI; pr.wakeD = 0.2; pr.dmgT = 0.1; pr.wake = addFx(new Wake(pal)); }
  // on the S, laid out on the screen (an S in tiles would be flattened or turned to a zigzag by the iso view): held to its
  // point on the path whatever else steered it this frame, its velocity the path's tangent; the forward speed is the
  // skill's, so its range is too
  const c = Math.cos(pr.ang), s = Math.sin(pr.ang), sx = (c - s) * 32, sy = (c + s) * 16, sl = Math.hypot(sx, sy), ux = sx / sl, uy = sy / sl;
  const V = pr.speed * sl, d = V * pr.t, w = (TAU * d) / SERP_L + pr.wph, ramp = Math.min(1, d / 30);
  const lat = SERP_A * Math.sin(w) * ramp, dl = SERP_A * ((TAU / SERP_L) * Math.cos(w) * ramp + (d < 30 ? Math.sin(w) / 30 : 0)) * V;
  const tile = (ox, oy) => [(ox / 32 + oy / 16) / 2, (oy / 16 - ox / 32) / 2];
  const [ox, oy] = tile(ux * d - uy * lat, uy * d + ux * lat), [vx, vy] = tile(ux * V - uy * dl, uy * V + ux * dl);
  const mv = Math.hypot(pr.vx, pr.vy) * dt, nx = pr.sx + ox, ny = pr.sy + oy;
  if (!pr.world || !pr.world.map.solid(nx, ny)) { pr.x = nx; pr.y = ny; }
  pr.vx = vx; pr.vy = vy;
  pr.path = { ux, uy, V, d }; // the body is drawn along this same path behind the head
  if (Math.random() < dt * 30) spawn({ type: 'ember', x: pr.x + rand(-0.1, 0.1), y: pr.y + rand(-0.1, 0.1), z: pr.z + rand(-4, 6), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(10, 40), rise: 30, life: rand(0.4, 0.9), size: rand(0.8, 1.3), ramp: pal.slice(1), add: true, seed: rand(TAU), upd: emberUpd });
  const onFloor = pr.world && pr.world.map.isFloor(pr.x, pr.y);
  pr.wake.idle = 0;
  if ((pr.wakeD -= mv) <= 0 && onFloor) { pr.wakeD = 0.4; pr.wake.push(pr.x, pr.y); } // the wake's look: tongues every 0.4 tiles
  if ((pr.dmgT -= dt) <= 0 && onFloor && pr.src) { // the wake's bite (unchanged: a small burning patch every 0.25 s)
    pr.dmgT = 0.25;
    const w = new Area({ world: pr.world, src: pr.src, x: pr.x, y: pr.y, r: 0.6, dur: 1.6, tick: 0.5, dmg: pr.dmg.map((v) => v * 0.15), el: pr.el, fx: 'fire', o: { burn: pr.el === 'fire' } });
    w.serpentWake = true;
    pr.world.addHazard(w);
  }
  light(pr.x, pr.y, 2.4, 0.85, pr.z, pal[3]);
}
const SB = { P: new Float32Array(80), L: new Float32Array(80), R: new Float32Array(80), C: new Float32Array(80) };
function serpentDraw(ctx, x, y, a, s, E, t, extra) {
  const pr = extra.pr, pal = palOf(pr ? pr.el : 'fire'), Q = pr && pr.path, p = SB.P;
  let n = 0;
  if (Q) { // the body: points back along the head's own path (exactly on it, however fast the frames come)
    const [x0, y0] = P(pr.sx, pr.sy, pr.z), sk = SERP_SEG * (pr.size || 1);
    for (let i = 0; i < SERP_N; i++) {
      const dd = Q.d - i * sk;
      if (dd < 0) break;
      const lat = SERP_A * Math.sin((TAU * dd) / SERP_L + pr.wph) * Math.min(1, dd / 30);
      p[i * 2] = i ? x0 + Q.ux * dd - Q.uy * lat : x; p[i * 2 + 1] = i ? y0 + Q.uy * dd + Q.ux * lat : y; n++;
    }
  }
  if (n >= 3) {
    const { L, R, C } = SB;
    for (let i = 0; i < n; i++) { // the outline: tapering to the tail, notched at every seam
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let tx = p[i0 * 2] - p[i1 * 2], ty = p[i0 * 2 + 1] - p[i1 * 2 + 1];
      const d = Math.hypot(tx, ty) || 1, f = i / (n - 1), w = s * (1.2 + 6.3 * (1 - Math.pow(f, 1.25))) * (i % 3 === 1 ? 0.72 : 1) * (i < 2 ? 0.8 : 1);
      tx /= d; ty /= d;
      L[i * 2] = p[i * 2] - ty * w; L[i * 2 + 1] = p[i * 2 + 1] + tx * w; R[i * 2] = p[i * 2] + ty * w; R[i * 2 + 1] = p[i * 2 + 1] - tx * w;
      C[i * 2] = p[i * 2] - tx * 3 * s; C[i * 2 + 1] = p[i * 2 + 1] - ty * 3 * s;
    }
    ctx.globalCompositeOperation = 'lighter'; // the heat round it, kept low
    for (let i = 1; i < n; i += 2) glow(ctx, p[i * 2], p[i * 2 + 1], (9 + 7 * (1 - i / n)) * s, pal[3], 0.28 * (1 - i / n));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.95; ctx.fillStyle = '#2a0d05'; // the dark scaled body
    ctx.beginPath(); ctx.moveTo(L[0], L[1]);
    for (let i = 1; i < n; i++) ctx.lineTo(L[i * 2], L[i * 2 + 1]);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i * 2], R[i * 2 + 1]);
    ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = pal[3]; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9; // hot rims down both flanks
    for (const S of [L, R]) { ctx.beginPath(); ctx.moveTo(S[0], S[1]); for (let i = 1; i < n; i++) ctx.lineTo(S[i * 2], S[i * 2 + 1]); ctx.stroke(); }
    for (let i = 1; i < n - 1; i += 3) { // scale bands: glowing chevron seams pointing down the tail
      const f = i / n;
      ctx.strokeStyle = pal[2]; ctx.globalAlpha = 0.95 * (1 - f * 0.6); ctx.lineWidth = Math.max(1, Math.round(2.4 * s * (1 - f * 0.6)));
      ctx.beginPath(); ctx.moveTo(L[i * 2], L[i * 2 + 1]); ctx.lineTo(C[i * 2], C[i * 2 + 1]); ctx.lineTo(R[i * 2], R[i * 2 + 1]); ctx.stroke();
      if (f < 0.5) { ctx.strokeStyle = pal[1]; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo((L[i * 2] + C[i * 2]) / 2, (L[i * 2 + 1] + C[i * 2 + 1]) / 2); ctx.lineTo(C[i * 2], C[i * 2 + 1]); ctx.lineTo((R[i * 2] + C[i * 2]) / 2, (R[i * 2 + 1] + C[i * 2 + 1]) / 2); ctx.stroke(); }
    }
    for (let i = 2; i < n - 2; i += 3) { // a flame mane licking up off its spine
      const f = i / n, h = (17 - 10 * f) * s * (0.7 + 0.3 * Math.sin(t * 19 + i * 1.7));
      ctx.globalAlpha = 0.8 * (1 - f * 0.7); ctx.drawImage(tongueSprite(i % 2 ? pal[3] : pal[2], i % 3), p[i * 2] - h * 0.22, p[i * 2 + 1] - h - 2 * s, h * 0.44, h);
    }
  }
  // the head: a dark horned skull seen from above, jaws snapping, a hot rim, burning eyes, fire in its mouth
  const c = Math.cos(a), sn = Math.sin(a), L = 28 * s, W = 10.5 * s, jaw = (0.5 + 0.5 * Math.sin(t * 13)) * 4.5 * s;
  const pt = (f, g, dy = 0) => [x + c * f - sn * g, y + sn * f + c * g + dy];
  const poly = (q, dy = 0) => { ctx.beginPath(); q.forEach(([f, g], i) => { const [qx, qy] = pt(f * L, g * W, dy); ctx[i ? 'lineTo' : 'moveTo'](qx, qy); }); ctx.closePath(); };
  const SKULL = [[-0.36, 0], [-0.3, -0.62], [-0.04, -1], [0.3, -0.82], [0.62, -0.52], [0.95, -0.32], [1.02, 0], [0.95, 0.32], [0.62, 0.52], [0.3, 0.82], [-0.04, 1], [-0.3, 0.62]];
  const JAW = [[0.05, -0.62], [0.88, -0.3], [0.95, 0], [0.88, 0.3], [0.05, 0.62]];
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x + c * L * 0.3, y + sn * L * 0.3, 13 * s, pal[3], 0.4);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#1c0803';
  for (const side of [-1, 1]) { // horns swept back
    const [h0x, h0y] = pt(-0.1 * L, side * 0.7 * W), [h1x, h1y] = pt(-0.95 * L, side * 1.55 * W), [h2x, h2y] = pt(0.12 * L, side * 0.95 * W);
    ctx.beginPath(); ctx.moveTo(h0x, h0y); ctx.quadraticCurveTo((h0x + h1x) / 2 - sn * side * 3, (h0y + h1y) / 2 + c * side * 3, h1x, h1y); ctx.lineTo(h2x, h2y); ctx.closePath(); ctx.fill();
  }
  poly(JAW, jaw); ctx.fill(); // the lower jaw, dropped
  ctx.globalCompositeOperation = 'lighter';
  const [mx, my] = pt(L * 0.7, 0, jaw * 0.5);
  hot(ctx, mx, my, 4.5 * s, pal[1], 0.85); glow(ctx, mx, my, 8 * s, pal[2], 0.5); // the fire in its throat
  ctx.strokeStyle = pal[3]; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.8; poly(JAW, jaw); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#2a0d05'; poly(SKULL); ctx.fill();
  ctx.strokeStyle = '#0c0402'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1; // a dark edge outside the hot rim
  ctx.fillStyle = '#44160a'; ctx.beginPath(); { const [ax, ay] = pt(-0.2 * L, 0), [bx, by] = pt(0.55 * L, -0.35 * W), [dx, dy] = pt(0.85 * L, 0), [ex, ey] = pt(0.55 * L, 0.35 * W); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(dx, dy); ctx.lineTo(ex, ey); ctx.closePath(); } ctx.fill(); // the snout ridge
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = pal[3]; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.95; poly(SKULL); ctx.stroke(); // the hot rim
  ctx.strokeStyle = pal[1]; ctx.lineWidth = 1; ctx.globalAlpha = 0.85; ctx.beginPath();
  for (const side of [-1, 1]) { const [ax, ay] = pt(0.3 * L, side * 0.82 * W), [bx, by] = pt(0.62 * L, side * 0.52 * W), [dx, dy] = pt(0.95 * L, side * 0.32 * W); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(dx, dy); }
  ctx.stroke();
  for (const side of [-1, 1]) { // burning eyes under the brow
    const [ex, ey] = pt(0.3 * L, side * 0.5 * W);
    glow(ctx, ex, ey, 6 * s, pal[2], 0.85); hot(ctx, ex, ey, 2.6 * s, '#fff2b0', 1);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
const serpent = { projTick: serpentTick };

// ---------------------------------------------------------------- F5 burning bodies
function burningStatus(c, dt) {
  const b = c.status && c.status.burn;
  if (!b || b.t <= 0 || c.dead) return;
  const h = Math.min(70, (c.spriteH || 40) * (c.scale || 1));
  light(c.x, c.y, 1.6, 0.7 + 0.2 * Math.random(), h * 0.5, '#ff7020'); // it lights the dark round it
  if (Math.random() < dt * 13) {
    spawn({ type: 'tongue', x: c.x + rand(-0.16, 0.16), y: c.y + rand(-0.16, 0.16), z: rand(2, h * 0.65), vz: rand(20, 45), life: rand(0.25, 0.42), size: rand(3.5, 6) * Math.min(1.5, 0.8 + h / 90), size1: 1.5, ramp: TONGUE, add: true, v: randi(0, 2), seed: rand(TAU) });
  }
  if (Math.random() < dt * 2.2) spawn({ type: 'puff', x: c.x + rand(-0.1, 0.1), y: c.y + rand(-0.1, 0.1), z: h * 0.8, vz: rand(14, 26), life: rand(0.8, 1.3), size: 3, size1: 9, ramp: SMOKE, alpha: 0.25, v: randi(0, 3), rot: rand(TAU) });
}

// ---------------------------------------------------------------- F6 flame ring nova
class FlameRing {
  constructor(nw, pal) {
    Object.assign(this, { nw, x: nw.x, y: nw.y, r: nw.r, dur: nw.dur + 0.35, run: nw.dur, t: 0, add: true, pal, last: 0 });
    for (let i = 0; i < fxN(10); i++) { const a = rand(TAU), s = rand(3, 6); spawn({ type: 'spark', x: nw.x, y: nw.y, z: 14, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(30, 120), g: 300, drag: 1, life: rand(0.3, 0.5), size: 1.4, ramp: SPARK, add: true }); }
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.run), rr = this.r * easeOut(k);
    if (this.t < this.run) { // the wall of tongues on the ring as it races out
      const n = fxN(Math.round(5 + rr * 9) * dt * 60 * 0.5);
      for (let i = 0; i < n; i++) {
        const a = rand(TAU);
        spawn({ type: 'tongue', x: this.x + Math.cos(a) * rr, y: this.y + Math.sin(a) * rr, z: 0, vz: rand(10, 30), vx: Math.cos(a) * 1.2, vy: Math.sin(a) * 1.2, drag: 3, life: rand(0.22, 0.4), size: rand(5, 8) * (1 - k * 0.35), size1: 2, ramp: this.pal, add: true, v: randi(0, 2), seed: rand(TAU) });
      }
    }
    light(this.x, this.y, 2 + rr * 1.5, 1.3 * (1 - this.t / this.dur), 20, this.pal[3]);
    return this.t < this.dur;
  }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), k = Math.min(1, this.t / this.run), f = 1 - this.t / this.dur, R = this.r * R2PX * easeOut(k);
    if (this.t < 0.12) hot(ctx, x, y - 14, 50, this.pal[1], 1 - this.t / 0.12);
    ring(ctx, x, y, R, this.pal[2], 0.85 * f);
    ring(ctx, x, y, R * 0.96, this.pal[0], 0.45 * f * (1 - k));
    floorGlow(ctx, x, y, R * 1.1, this.pal[3], 0.35 * f);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- F7 rolling breath
// Light yellow only in the first fifth of the cone; the puffs cool through orange and red (additive, deep colours,
// low alpha so they never stack to white) and a normal-blend smoke stream takes over at the far end.
const BREATH = ['#ffe2a0', '#ffb848', '#ff8a24', '#e85a14', '#b83a0c', '#7a2208', '#3a1004'];
const BREATH_BLOOD = ['#ffc8c8', '#ff7080', '#ff3040', '#d01020', '#a00818', '#600010', '#2a0008'];
const BREATH_SMOKE = ['#4a3a32', '#564840', '#62544c', '#6a5c54'];
class BreathRoot {
  constructor(bm, pal) { this.bm = bm; this.pal = pal; this.add = true; this.t = 0; }
  update(dt) { this.t += dt; const bm = this.bm; return !bm.src.dead && bm.t < bm.dur && (!bm.src.channel || bm.src.channel === bm); }
  mouth() { const bm = this.bm, s = bm.src; return s.isPlayer ? castOrigin(s, bm.ang) : [s.x + Math.cos(bm.ang) * 0.4, s.y + Math.sin(bm.ang) * 0.4, 24]; }
  draw(ctx) {
    const [mx, my, mz] = this.mouth(), [x, y] = P(mx, my, mz), bm = this.bm, a = bm.ang;
    const [ex, ey] = P(mx + Math.cos(a) * bm.len * 0.55, my + Math.sin(a) * bm.len * 0.55, 10);
    shimmer(ctx, Math.min(x, ex) - 40, Math.min(y, ey) - 50, Math.abs(ex - x) + 80, Math.abs(ey - y) + 80, 1.6, this.t, 0.45);
    glow(ctx, x, y, 16, this.pal[2], 0.75);
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const [mx, my, mz] = this.mouth(), [x, y] = P(mx, my, mz); hot(ctx, x, y, 6 + Math.sin(this.t * 40), '#fff6e0', 0.9); ctx.globalAlpha = 1; }
}
function breathTick(bm, dt) {
  if (bm.el !== 'fire' && bm.el !== 'blood') return false;
  const blood = bm.el === 'blood', pal = blood ? BREATH_BLOOD : BREATH;
  if (!bm._root) bm._root = addFx(new BreathRoot(bm, pal));
  const s = bm.src, [mx, my, mz] = s.isPlayer ? castOrigin(s, bm.ang) : [s.x + Math.cos(bm.ang) * 0.4, s.y + Math.sin(bm.ang) * 0.4, 24];
  for (const [, , a] of bm.ends) {
    const n = fxN(G.touch ? 1 : 2);
    for (let i = 0; i < n; i++) { // turbulent puffs: launched fast, braking, growing and cooling along the cone
      const aa = a + rand(-0.3, 0.3), sp = rand(8, 12), life = rand(0.5, 0.75);
      spawn({ type: 'puff', x: mx + Math.cos(aa) * 0.15, y: my + Math.sin(aa) * 0.15, z: mz, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, vz: rand(-mz * 0.9, 10), drag: 2.4, life,
        size: rand(3, 5), size1: rand(16, 23), ramp: pal, add: true, alpha: 0.48, v: randi(0, 3), rot: rand(TAU), vr: rand(-3, 3) });
    }
    if (Math.random() < dt * 26) { // smoke rolling off the back half of the cone and on past its end
      const d = bm.len * rand(0.45, 0.8), aa = a + rand(-0.3, 0.3);
      spawn({ type: 'puff', x: mx + Math.cos(aa) * d, y: my + Math.sin(aa) * d, z: rand(8, 20), vx: Math.cos(aa) * 2.4, vy: Math.sin(aa) * 2.4, vz: rand(10, 26), drag: 1.6, life: rand(0.9, 1.4), size: 8, size1: 22, ramp: BREATH_SMOKE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1) });
    }
    if (Math.random() < dt * 14) { const d = bm.len * rand(0.2, 0.9), aa = a + rand(-0.4, 0.4); emberDrift(mx + Math.cos(aa) * d, my + Math.sin(aa) * d, 1, 0.2, 14, blood ? BLOODFIRE : EMBER); }
    light(mx + Math.cos(a) * bm.len * 0.5, my + Math.sin(a) * bm.len * 0.5, bm.len * 0.5, 1.1, 20, pal[3]);
  }
  return true;
}

// ---------------------------------------------------------------- F8 molten splash
// The column: stacked blobs of lava 20-30 px wide, each in a dark crust shell, punching up then falling back.
const LAVA = ['#fff0a0', '#ffc850', '#ff9428', '#f0601a', '#c8380c', '#8a2008'];
const LAVA_CRUST = ['#3a1206', '#2a0c04', '#1c0803'];
class Geyser {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 1, add: false, H: 44 + r * 34, W: clamp(10 + r * 3.5, 10, 15), ph: rand(9) });
    this.crown = Array.from({ length: 4 }, (_, i) => ({ a: (i / 4) * TAU + rand(0.5), v: i % 4, s: rand(0.55, 0.8) }));
  }
  update(dt) { this.t += dt; light(this.x, this.y, 2 + this.r * 2, 1.3 * (1 - this.t / this.dur), 30, '#ff7a18'); return this.t < this.dur; }
  draw(ctx) {
    const t = this.t, [x, y] = P(this.x, this.y), up = easeOut3(Math.min(1, t / 0.16)), fall = clamp((t - 0.3) / 0.6, 0, 1);
    const top = this.H * up * (1 - fall * fall), a = 1 - fall * fall * fall, heat = Math.max(0, 1 - t / 0.85), W = this.W, N = 9;
    ctx.globalCompositeOperation = 'source-over';
    floorGlow(ctx, x, y, W * 2.6, '#140806', 0.55 * (1 - fall * 0.6));
    if (top > 3) {
      // both edges of the jet, wobbling on noise and narrowing up; the crust is the same shape 3 px wider
      const L = [], R = [];
      for (let i = 0; i <= N; i++) {
        const f = i / N, z = top * f, cx = x + Math.sin(t * 7 + f * 4 + this.ph) * 4 * f, w = W * (1 - 0.3 * f) * (0.82 + 0.18 * noise2(t * 7 + f * 3, this.ph)), j = 2.5 * noise2(t * 9 + f * 5, this.ph + 3);
        L.push(cx - w + j, y - 4 - z); R.push(cx + w + j, y - 4 - z);
      }
      const shape = (grow, dy) => { ctx.beginPath(); for (let i = 0; i <= N; i++) ctx.lineTo(L[i * 2] - grow, L[i * 2 + 1] + dy); for (let i = N; i >= 0; i--) ctx.lineTo(R[i * 2] + grow, R[i * 2 + 1] + dy); ctx.closePath(); };
      ctx.globalAlpha = 0.95 * a; ctx.fillStyle = LAVA_CRUST[Math.min(2, Math.floor(t * 3))]; shape(3, 1); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(0, y, 0, y - top), hi = Math.floor((1 - heat) * 2.4);
      g.addColorStop(0, LAVA[hi]); g.addColorStop(0.45, LAVA[hi + 1]); g.addColorStop(1, LAVA[hi + 3]);
      ctx.globalAlpha = 0.95 * a; ctx.fillStyle = g; shape(-0.5, 0); ctx.fill();
      ctx.globalAlpha = 0.6 * heat * a; ctx.fillStyle = LAVA[0]; shape(-W * 0.55, 0); ctx.fill(); // the white-hot core of the jet
      const [cx, cy] = [L[N * 2] + (R[N * 2] - L[N * 2]) / 2, L[N * 2 + 1]]; // the splash crown at its top: crusted lumps
      for (const c of this.crown) { ctx.globalCompositeOperation = 'source-over'; lumpAt(ctx, puffSprite(LAVA_CRUST[1], c.v), cx + Math.cos(c.a) * W * 0.7, cy + Math.sin(c.a) * W * 0.35 - 2, W * c.s * 1.25, 0.9 * a); }
      for (const c of this.crown) { ctx.globalCompositeOperation = 'lighter'; lumpAt(ctx, puffSprite(LAVA[2 + hi], (c.v + 1) % 4), cx + Math.cos(c.a) * W * 0.7 - 1, cy + Math.sin(c.a) * W * 0.35 - 3, W * c.s * 0.9, 0.95 * a); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function magmaSplash(x, y, r, o = {}) {
  addFx(new Geyser(x, y, r));
  addFx(new FireBlast(x, y, r * 0.55, { noRing: true, sparks: false })); // (molten droplets, not sparks)
  droplets(x, y, 16, Math.min(22, 8 + r * 7), 1.8 + r * 1.2, EMBER, 1);
  addFx(new Crust(x, y, r * 0.65, 3, EMBER), 'ground');
  for (let i = 0; i < fxN(4); i++) spawn({ type: 'puff', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: 20, vz: rand(18, 36), life: rand(1.2, 2), size: 6, size1: 18, ramp: SMOKE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU) });
  boom(r, o, 'explode');
}

// ---------------------------------------------------------------- F9 napalm / fire ground
// The hero's fire ground: charred blotches, standing flame patches and a burning edge of small tongues (no fill, no
// bright rim). A monster's fire pool gets the same fire plus the hostile outline (HOSTILE, 3 px, crawling sparks).
function infernoInit(ar) {
  const r = ar.r, hostile = ar.team === 'enemy', np = Math.round(clamp(4 + r * 4, 5, 14) * (G.touch ? 0.6 : 1) * (hostile ? 0.7 : 1)), ne = Math.round(clamp(8 + r * 9, 10, 30) * (G.touch ? 0.6 : 1));
  ar._inf = {
    hostile, seed: rand(9),
    char: Array.from({ length: 6 }, (_, i) => { const a = rand(TAU), d = i ? Math.sqrt(Math.random()) * r * 0.6 : 0; return [Math.cos(a) * d, Math.sin(a) * d, r * (i ? rand(0.4, 0.6) : 0.85)]; }),
    patch: Array.from({ length: np }, () => { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.78; return { x: Math.cos(a) * d, y: Math.sin(a) * d, h: rand(18, 30) * (1.1 - d / r * 0.4), ph: rand(TAU), v: randi(0, 2) }; }),
    edge: Array.from({ length: ne }, (_, i) => ({ a: (i / ne) * TAU + rand(-0.1, 0.1), h: rand(9, 15), ph: rand(TAU), v: i % 3 })),
  };
  return ar._inf;
}
function infernoTick(ar, dt) {
  const r = ar.r, k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 1.5), pal = palOf(ar.el), rate = Math.min(10, 2 + r * r * 2) * (G.touch ? 0.5 : 1);
  if (Math.random() < dt * rate * k) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.9; tongueAt(ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d, rand(4, 7), pal); }
  if (Math.random() < dt * (1 + r) * k) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.8; spawn({ type: 'puff', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: 24, vz: rand(14, 28), life: rand(1.3, 2.1), size: 7, size1: 20, ramp: SMOKE, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) }); }
  if (Math.random() < dt * 4 * k) emberDrift(ar.x + rand(-r, r) * 0.6, ar.y + rand(-r, r) * 0.6, 1, 0.2, 6);
  light(ar.x, ar.y, r * 1.6, 0.7 * k, 20, pal[3]);
  return true;
}
function infernoDraw(ctx, ar) {
  const [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, t = ar.t, k = Math.min(1, t * 3) * Math.min(1, (ar.dur - t) * 1.5), pal = palOf(ar.el), I = ar._inf || infernoInit(ar);
  ctx.globalCompositeOperation = 'source-over'; // char: feathered dark blotches, not a filled ellipse
  for (const [cx, cy, cr] of I.char) floorGlow(ctx, x + (cx - cy) * 32, y + (cx + cy) * 16, cr * R2PX, '#120806', 0.7 * k);
  if (ar.r >= 1.2 && I.seed < 4) shimmer(ctx, x - R, y - 46, R * 2, 46 + R * ISO, 1.3, t, 0.4 * k);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) { // embers breathing in the char
    const c = I.char[i + 1], f = 0.55 + 0.45 * noise2(t * 1.3 + i * 7, I.seed);
    floorGlow(ctx, x + (c[0] - c[1]) * 32, y + (c[0] + c[1]) * 16, c[2] * R2PX * 0.8, pal[4], 0.55 * k * f);
  }
  for (const q of I.patch) floorGlow(ctx, x + (q.x - q.y) * 32, y + (q.x + q.y) * 16, q.h * 0.9, pal[3], 0.4 * k); // the ground lit where it burns
  for (const q of I.patch) { // standing flames
    const px = x + (q.x - q.y) * 32, py = y + (q.x + q.y) * 16, n = 0.75 + 0.25 * noise2(t * 3 + q.ph, q.ph), h = q.h * n * k;
    if (h < 3) continue;
    ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[3], q.v), px - h * 0.32, py - h + 2, h * 0.64, h);
    ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[1], (q.v + 1) % 3), px - h * 0.14, py - h * 0.55 + 2, h * 0.28, h * 0.55);
  }
  for (const e of I.edge) { // the burning edge: small tongues taking turns round the rim
    const ex = Math.cos(e.a) * ar.r * 0.96, ey = Math.sin(e.a) * ar.r * 0.96, px = x + (ex - ey) * 32, py = y + (ex + ey) * 16, h = e.h * k * (0.55 + 0.45 * Math.sin(t * 7 + e.ph));
    if (h < 2.5) continue;
    ctx.globalAlpha = 0.75; ctx.drawImage(tongueSprite(I.hostile ? pal[4] : pal[3], e.v), px - h * 0.3, py - h + 1, h * 0.6, h);
  }
  if (I.hostile) { // a monster's pool: the hostile outline and sparks crawling round it
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = 1; ctx.globalAlpha = 0.85 * k;
    ctx.beginPath(); ctx.ellipse(x, y, R + 2, (R + 2) * ISO, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = HOSTILE; ctx.lineWidth = 3; ctx.globalAlpha = (0.7 + 0.2 * Math.sin(t * 6)) * k;
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = HOSTILE_HOT; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9 * k;
    ctx.setLineDash([3, 13]); ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const inferno = { areaTick: infernoTick, areaDraw: infernoDraw };
const noDraw = () => true;

// ---------------------------------------------------------------- the generic hooks
function blastHook(x, y, r, el, fx, o) {
  if (o.lightFx) return false;
  if (el === 'fire' && fx === 'explosion') { fireBlast(x, y, r, { flash: r >= 1.6 }); boom(r, o); return true; }
  if (el === 'fire' && fx === 'eruption') { magmaSplash(x, y, r, o); return true; }
  if (fx === 'meteor') { // monsters' meteors and other meteor blasts: lighter than the hero's own
    addFx(new FireBlast(x, y, r, { pal: el === 'cold' ? ICEFIRE : FIREBALL, flash: false }));
    droplets(x, y, 10, 8, 2.4);
    addFx(new Crust(x, y, r * 0.6, 2.6), 'ground');
    boom(r, o);
    return true;
  }
  if (fx === 'firework') { fireworks(x, y, r, o); return true; }
  if (fx === 'eruption' && el === 'phys') { groundSlam(x, y, r, { ...o, dur: 0.4 }); return true; }
  return false;
}
function areaHook(ar, dt) {
  if (ar.serpentWake) { ar.fxDraw = noDraw; return true; } // (drawn by the serpent's own Wake)
  if (ar.fx !== 'fire') return false;
  if (ar.mode === 'zone' && (ar.r >= 1 || (ar.team === 'enemy' && ar.r >= 0.5))) { if (!ar.fxDraw) ar.fxDraw = infernoDraw; return infernoTick(ar, dt); }
  if (ar.mode === 'wallseg') { // other walls of fire: the same tongues, lighter
    if (!ar._fw) { ar._fw = true; ar.wall = { born: 0, env: 0.85, ph: rand(TAU) }; ar.draw = function (ctx) { wallDraw(ctx, this); }; }
    if (Math.random() < 0.5) return wallTick(ar, dt * 2);
    return true;
  }
  return false;
}
const shockNova = {
  nova(nw) {
    groundSlam(nw.x, nw.y, nw.r, { dur: nw.dur + 0.05, sound: false, shakeMul: 0.6 });
    sfx(nw.E.sfx); sfx('thud', 0.6);
    return true;
  },
};
const flameNova = (pal) => ({ nova(nw) { addFx(new FlameRing(nw, pal || palOf(nw.el))); sfx('fire'); return true; } });

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
function cast(p, name, tx, ty, t = null) {
  const sk = (CLASS_SKILLS[p.classId] || []).find((s) => s.name === name);
  if (!sk) throw new Error('no skill ' + name + ' for ' + p.classId);
  G.char.skills[sk.id] = Math.max(10, G.char.skills[sk.id] || 0);
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null; p.aim = [tx, ty];
  return p.tryUseSkill(sk, tx, ty, t);
}
const mid = (foes) => { let x = 0, y = 0; for (const f of foes) { x += f.x; y += f.y; } return [x / foes.length, y / foes.length]; };
const near = (foes, i) => foes[i % foes.length];

export const DEFS = {
  fx: {
    layered: {
      name: 'Layered Fire Explosion', cat: 'explosion', biome: 'cathedral', at: [2, 16, 70],
      desc: 'A 2-3 frame flash at 1.3x radius (one per 150 ms), then the hero beat: a fireball of lumps, an additive yellow-white heart wrapped in a normal-blend soot rim that swallows it as it climbs and cools, over a feathered dark underlay; a shock ring inside the radius, sparks, charred debris with shadows, grey smoke lingering 1.5-2.5 s, a scorch with cooling cinders.',
      uses: 'Every fire explosion: Combustion, Fireball and rocket impacts, grenades, mines, Explosive Trap, monsters\' fire blasts.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireBlast(x, y, 1.6, { flash: true }); boom(1.6, {}); const f = near(foes, 4); fireBlast(f.x, f.y, 0.8); },
    },
    shockwave: {
      name: 'Refraction Shockwave', cat: 'explosion', biome: 'crystal', at: [6, 14, 26], focus: [3, 0],
      desc: 'A crisp leading edge (thick on the near side, thin on the far side, a dark hairline ahead of it) with the floor and bodies behind it copied GPU to GPU and pushed out 6-10 px (real refraction), a faintly darker rarefied band behind.',
      uses: 'Big blasts only: meteors, the nuke, fire blasts of radius 2+, Supernova Barrage, Black Hole Arrow, Thunderhead.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireBlast(x, y, 0.7); shockwave(x, y, 3, { k: 0.1, dur: 0.6, delay: 0.03 }); },
    },
    mushroom: {
      name: 'Mushroom Cloud', cat: 'explosion', cls: 'gunner', biome: 'ashen', at: [6, 50, 150], focus: [3.2, -2.4],
      desc: 'A fireball at the foot, a stem of dark smoke with fire low inside, a toroidal cap whose puffs circulate round a vortex ring: dark on top, the underside and the inside of the roll lit orange from below while hot, the whole cloud greying into smoke; a dust skirt, heat shimmer.',
      uses: 'Tactical Nuke, The Grand Finale, Primordial Singularity (in acid green).',
      demo(w, p, foes) { const [x, y] = mid(foes); mushroom(x, y, 2.6); boom(3, {}); },
    },
    meteor: {
      name: 'Meteor and Cooling Crust', cat: 'explosion', biome: 'molten', at: [36, 52, 130], focus: [3, -1.2],
      desc: 'An incandescent rock with an ionised streak and smoke contrail falls steeply while its shadow grows; the impact\'s fireball, molten droplets landing as glowing spots, charred rocks, a refracting shockwave and a basalt crust whose tapered seams cool orange -> red -> black.',
      uses: 'Meteor, Meteor Impact, Cataclysmic Dragon Slam; Armageddon, Cataclysm of Flame, Judgment of the Dragon King (rain); monsters\' meteors (lighter).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Meteor', f.x + 0.5, f.y); },
    },
    implode: {
      name: 'Implode to Nova', cat: 'explosion', biome: 'void', at: [5, 11, 26],
      desc: 'Motes spiral in on staggered, tapered comet paths onto a gathering core (a lensing dark heart for the void, a swelling ember for the sun) circled by a tilted accretion arc, then a pop grown from nothing, a star, a ring and sparks.',
      uses: 'Supernova Barrage (sun palette), Black Hole Arrow (void palette, as its pull ends).',
      demo(w, p, foes) { const [x, y] = mid(foes); implode(x, y, 2.5, SUNPAL); const f = near(foes, 5); implode(f.x, f.y, 1.6, VOIDPAL); },
    },
    firework: {
      name: 'Peony Fireworks', cat: 'explosion', cls: 'bard', biome: 'shadow', at: [6, 30, 90], focus: [3, -2.4],
      desc: 'A lift trail, then shells bursting at z 95+: radial streaks from the heart for a quarter second, then star heads with drooping tails on drag and gravity, white -> colour -> dim, crackling out; glitter drifting down.',
      uses: 'Pyrotechnics, Firework Finale, every firework blast.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireworks(x, y, 1.6, {}); },
    },
    groundslam: {
      name: 'Ground Slam', cat: 'explosion', cls: 'barbarian', at: [4, 16, 60],
      desc: 'Radial cracks (tapered dark seams with a lit lip) racing out to the radius in a few frames round a dark dent, rock chunks on parabolas with their own shadows bouncing once, low dust where it breaks; a refraction pulse when big.',
      uses: 'Ground Stomp, Primal Stomp, War Cry, Tiger Roar (sized to their radius and timing); monsters\' slams and quakes (phys eruptions).',
      demo(w, p, foes) { const [x, y] = mid(foes); groundSlam(x, y, 2.6, {}); },
    },
    tongues: {
      name: 'Fire Wall of Tongues', cat: 'fire', at: [8, 30, 90],
      desc: 'The wall grows from its middle out, tallest in the middle; each segment burns three out-of-phase flame tongues over char and ash, with sparks, a smoke column and heat shimmer.',
      uses: 'Fire Wall (and, lighter, any other wall of fire).',
      demo(w, p, foes) { cast(p, 'Fire Wall', p.x + 2.2, p.y - 0.2); },
    },
    firenado: {
      name: 'Fire Tornado', cat: 'fire', cls: 'monk', biome: 'frozen', at: [20, 60, 110], focus: [2.6, -1.4],
      desc: 'A funnel silhouette: a narrow white-hot foot, fire puffs and two flame licks wrapping the lower half, a dark smoke body widening ~3.5x to the top, a smoke crown rolling over it, the column swaying; embers, heat shimmer, char at its foot.',
      uses: 'Dragon Tempest (Monk and Dragon Knight).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Dragon Tempest', f.x, f.y); },
    },
    serpent: {
      name: 'Wyrmflame Serpent', cat: 'fire', cls: 'dragon_knight', biome: 'obsidian', at: [14, 30, 50],
      desc: 'NEW ABILITY. A serpent of fire weaves an S through the pack (22 px either side on screen, 0.5-1 tile, ~2 Hz), its body on the head\'s own path: dark scale plates with glowing notched chevron seams and a flame mane; a horned skull silhouette with a hot rim, burning eyes and fire in its snapping jaws; a wake of tongues every 0.4 tiles burning ~1.5 s.',
      uses: 'Wyrmflame Serpent (Dragon Knight, replaces the second breath, Inferno Breath).',
      demo(w, p, foes) { const f = near(foes, 1); cast(p, 'Wyrmflame Serpent', f.x, f.y); },
    },
    embers: {
      name: 'Ember Drift', cat: 'fire', at: [10, 40, 90],
      desc: 'Embers flicker on a sine and ride a curl-noise flow (swirling without clumping), rising and cooling yellow to orange to red.',
      uses: 'After every big fire blast, over burning ground, off breath and the serpent.',
      demo(w, p, foes) { const [x, y] = mid(foes); emberDrift(x, y, 90, 1.6, 4); addFx(new FireBlast(x, y, 0.6, { noRing: true })); },
    },
    burning: {
      name: 'Burning Bodies', cat: 'fire', at: [20, 40, 70],
      desc: 'Flame tongues lick up a burning body from foot to shoulder, sized to its height, with a thin smoke above.',
      uses: 'Every creature with the Burn status (fire skills, monsters\' fire).',
      demo(w, p, foes) { for (const f of foes) f.status.burn = { t: 5, dps: 0.0001, src: p }; },
    },
    flamering: {
      name: 'Ring of Fire Nova', cat: 'fire', cls: 'dragon_knight', at: [4, 13, 26], focus: [1.2, 0],
      desc: 'A wall of flame tongues races out on the nova\'s own front at its speed, a hot flash at the centre, a ring and floor glow, sparks.',
      uses: 'Flame Nova, Solar Flare, Bloodfire Nova (blood-red flames).',
      demo(w, p, foes) { const f = near(foes, 0); p.x = f.x - 1.6; p.y = f.y; cast(p, 'Flame Nova', f.x, f.y); },
    },
    breath: {
      name: 'Rolling Dragon Breath', cat: 'fire', cls: 'dragon_knight', biome: 'cathedral', at: [12, 34, 66],
      desc: 'Turbulent puffs from a small white-hot mouth: light yellow only in the first fifth, cooling orange -> red at low additive alpha (no white stacking), a normal-blend smoke stream rolling off the back half and past the end, embers, heat shimmer over the cone.',
      uses: 'Fire Breath, Dragon Breath, Breath of the Wyrm, Flame Wave (the hero\'s own mouth/weapon as the root).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Fire Breath', f.x, f.y); },
    },
    magma: {
      name: 'Molten Splash', cat: 'fire', biome: 'molten', at: [8, 24, 100],
      desc: 'A blobby lava column 20-30 px wide in a dark crust punches up and falls back, droplets arc out and land as glowing spots, a basalt crust whose tapered 2-4 px seams cool orange -> red -> black over ~2 s, smoke.',
      uses: 'Magma Geyser, Volcano, Lava Burst impacts, Molten Fissure, every fire eruption.',
      demo(w, p, foes) { const [x, y] = mid(foes); magmaSplash(x, y, 1.4, {}); const f = near(foes, 4); magmaSplash(f.x, f.y, 0.9, { sound: false }); },
    },
    inferno: {
      name: 'Napalm Firestorm', cat: 'fire', cls: 'gunner', biome: 'ashen', at: [24, 70, 160],
      desc: 'The hero\'s fire ground: charred blotches with embers breathing in them, standing flame patches, a burning edge of small tongues taking turns (no fill, no bright rim), dark smoke, heat shimmer. A monster\'s fire pool (left) adds the hostile outline: 3 px HOSTILE, a dark hairline, sparks crawling round it.',
      uses: 'Napalm Zone, every fire zone of radius 1+ (meteor burns, morph trails); monsters\' fire pools (hostile outline).',
      demo(w, p, foes) {
        const f = near(foes, 0); cast(p, 'Napalm Zone', f.x, f.y);
        const g = near(foes, 5); w.addHazard(new Area({ world: w, src: g, x: p.x + 1.2, y: p.y - 2.8, r: 1.1, dur: 4, tick: 99, dmg: [0, 0], el: 'fire', fx: 'fire' }));
      },
    },
  },
  shapes: { serpent: { draw: serpentDraw, trail() {} } },
  skill: {
    'Tactical Nuke': { blast(x, y, r, el, fx, o) { mushroom(x, y, r); boom(r, o); return true; } },
    'The Grand Finale': { blast(x, y, r, el, fx, o) { mushroom(x, y, r); boom(r, o); return true; } },
    'Primordial Singularity': { blast(x, y, r, el, fx, o) { mushroom(x, y, r, ACID); boom(r, o); return true; } },
    Meteor: meteorDelayed,
    'Meteor Impact': meteorDelayed,
    'Cataclysmic Dragon Slam': meteorDelayed,
    Armageddon: meteorRain,
    'Cataclysm of Flame': meteorRain,
    'Judgment of the Dragon King': meteorRain,
    'Black Hole Arrow': { blast(x, y, r, el, fx, o) { implode(x, y, r, VOIDPAL); boom(r * 0.6, o, 'arcane'); return true; } },
    'Supernova Barrage': { blast(x, y, r, el, fx, o) { implode(x, y, r, SUNPAL); fireBlast(x, y, r * 0.6, { noRing: true }); boom(r, o); return true; } },
    Pyrotechnics: { blast(x, y, r, el, fx, o) { fireworks(x, y, r, o); return true; } },
    'Firework Finale': {
      rainDraw(ctx, rn, f) { if (f.z < 40 && !f.fw) { f.fw = true; fireworkShell(f.x, f.y, 95, 0.65); } return false; },
    },
    'Ground Stomp': shockNova, 'Primal Stomp': shockNova, 'War Cry': shockNova, 'Tiger Roar': shockNova,
    'Fire Wall': fireWall,
    'Dragon Tempest': firenado,
    'dragon_knight:Wyrmflame Serpent': serpent,
    'Flame Nova': flameNova(), 'Solar Flare': flameNova(), 'Bloodfire Nova': flameNova(BLOODFIRE),
    'Fire Breath': { beamTick: breathTick }, 'Dragon Breath': { beamTick: breathTick }, 'Breath of the Wyrm': { beamTick: breathTick }, 'Flame Wave': { beamTick: breathTick },
    'Magma Geyser': { blast(x, y, r, el, fx, o) { magmaSplash(x, y, r, o); return true; } },
    Volcano: { blast(x, y, r, el, fx, o) { magmaSplash(x, y, r, o); return true; } },
    'Lava Burst': { blast(x, y, r, el, fx, o) { magmaSplash(x, y, r * 0.8, o); return true; } },
    'Molten Fissure': {
      erupt(fs, x, y) {
        addFx(new Geyser(x, y, 0.5));
        droplets(x, y, 8, 3, 1.4);
        if (Math.random() < 0.5) addFx(new Crust(x, y, 0.45, 2.4), 'ground');
        if (Math.random() < 0.3) sfx('fire', 0.4);
        return true;
      },
    },
    'Napalm Zone': inferno,
  },
  hooks: { blast: [blastHook], area: [areaHook], status: [burningStatus] },
};

// Spell effects, arcane / void / shadow (docs/SPELL_FX.md): inscribed glyph circles, rift tears, gravitational lensing,
// orbiting runes, the chromatic nova, soul wisps, void tendrils, the ink wave, the hex shield and the dither dissolve.
import { G } from '../state.js';
import { spawn, elem, addDecal } from './vfx.js';
import { SKILLS } from '../data/skills.js';
import { sfx } from '../core/audio.js';
import { camera } from '../core/view.js';
import { kill } from '../game/combat.js';
import { NovaWave, AuraFx } from '../game/hazards.js';
import {
  glow, hot, ring, streak, star, floorGlow, floorEllipse, runePath, RUNE_N, lens, refractRing, Ribbon, addFx, light, flash, fxN, deep,
  easeOut, easeOut3, pulse, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, makeCanvas, mixHex,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const idOf = (name, cls) => { for (const id in SKILLS) { const s = SKILLS[id]; if (s.name === name && (!cls || s.classId === cls)) return id; } return null; };
/** a spell's palette by element: the glow, a near-white core, a deep body colour */
function pal(el) {
  const E = elem(el);
  if (el === 'shadow') return { glow: '#b070ff', core: '#f0dcff', dark: '#3a0a64', E };
  if (el === 'blood') return { glow: '#ff3040', core: '#ffd0d0', dark: '#5a0010', E };
  return { glow: E.glow, core: E.core, dark: deep(E.glow, 0.6), E };
}

// ================================================================ A1 glyph: an inscribed arcane circle
/**
 * Draws a glyph circle on the floor at world px (px, py), outer radius R px. g: { on 0..1 how much is inscribed,
 * a alpha, rot, col, dk (deep colour), n star points, seed, hot 0..1 the flare, runes on 0..1 }.
 */
export function drawGlyph(ctx, px, py, R, g) {
  const a = g.a ?? 1, on = g.on ?? 1, rot = g.rot || 0, col = g.col, dk = g.dk || deep(col, 0.55), n = g.n || 7, hotK = g.hot || 0;
  if (a <= 0.01 || R < 2) return;
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, px, py, R * 1.25, col, (0.18 + 0.3 * hotK) * a * on);
  ctx.save(); ctx.translate(px, py); ctx.scale(1, ISO);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const s1 = K(on, 0, 0.35), s2 = K(on, 0.1, 0.45), s3 = K(on, 0.2, 0.65), s4 = K(on, 0.35, 0.9);
  const lines = (w, c, al) => {
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al * a;
    ctx.beginPath();
    if (s1 > 0) { ctx.moveTo(Math.cos(rot - Math.PI / 2) * R, Math.sin(rot - Math.PI / 2) * R); ctx.arc(0, 0, R, rot - Math.PI / 2, rot - Math.PI / 2 + s1 * TAU); }
    if (s2 > 0) { const r2 = R * 0.78, a0 = -rot * 1.3 + Math.PI / 2; ctx.moveTo(Math.cos(a0) * r2, Math.sin(a0) * r2); ctx.arc(0, 0, r2, a0, a0 - s2 * TAU, true); }
    if (s2 > 0) { const r3 = R * 0.3, a0 = rot * 2; ctx.moveTo(Math.cos(a0) * r3, Math.sin(a0) * r3); ctx.arc(0, 0, r3, a0, a0 + s2 * TAU); }
    if (s3 > 0) { // the polygram {n/k} inside the inner ring, stroke by stroke
      const step = n === 5 ? 2 : 3, r2 = R * 0.78, tot = s3 * n, q0 = -rot * 0.6;
      for (let i = 0; i < Math.ceil(tot); i++) {
        const f = Math.min(1, tot - i), qa = q0 + (i * step * TAU) / n, qb = q0 + ((i + 1) * step * TAU) / n;
        const ax = Math.cos(qa) * r2, ay = Math.sin(qa) * r2, bx = Math.cos(qb) * r2, by = Math.sin(qb) * r2;
        ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f);
      }
    }
    for (let i = 0; i < 24 && s1 >= 1; i++) { // ticks between the rings
      const q = rot + (i * TAU) / 24, r0 = R * 0.8, r1 = R * (i % 3 ? 0.84 : 0.88);
      ctx.moveTo(Math.cos(q) * r0, Math.sin(q) * r0); ctx.lineTo(Math.cos(q) * r1, Math.sin(q) * r1);
    }
    ctx.stroke();
  };
  lines(R > 40 ? 5 : 3.5, dk, 0.55 + 0.3 * hotK);
  lines(1.4, col, 0.9);
  if (hotK > 0) lines(0.8, '#ffffff', hotK);
  // runes popping in one by one round the band, the newest flaring white
  const nr = Math.max(6, Math.min(14, Math.round(R / 7))), shown = s4 * nr, rs = Math.max(2.2, R * 0.055);
  for (let i = 0; i < Math.floor(shown + 0.999); i++) {
    const f = Math.min(1, shown - i), q = rot * 0.7 + (i * TAU) / nr + 0.13, rx = Math.cos(q) * R * 0.92, ry = Math.sin(q) * R * 0.92;
    ctx.globalAlpha = a * f; ctx.strokeStyle = f < 1 ? '#ffffff' : g.runeCol || col; ctx.lineWidth = 1.1;
    ctx.beginPath(); runePath(ctx, (g.seed || 0) + i * 5, rx, ry, rs * (1 + (1 - f) * 0.8), q + Math.PI / 2); ctx.stroke();
  }
  ctx.restore();
  if (hotK > 0) { hot(ctx, px, py, R * 0.35 * (1 + hotK), '#ffffff', 0.6 * hotK * a); floorGlow(ctx, px, py, R * 1.6, col, 0.5 * hotK * a); }
  ctx.globalAlpha = 1;
}
/** a curse's glyph: inscribed fast, a pulse, a flare at ~0.55 s with motes, fading to a held ring at radius r */
export class Glyph {
  constructor(x, y, r, el, o = {}) {
    const C = o.col ? { glow: o.col, dark: deep(o.col, 0.55) } : pal(el);
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 1.25, add: true, col: C.glow, dk: C.dark, n: o.n || [5, 7, 8][randi(0, 2)], seed: randi(0, 50), spin: rand(0.5, 0.9) * (Math.random() < 0.5 ? -1 : 1), flared: false });
    light(x, y, r * 1.5, 0.8, 4, this.col);
  }
  update(dt) {
    this.t += dt;
    if (!this.flared && this.t > 0.5) {
      this.flared = true;
      const n = fxN(Math.min(40, 10 + this.r * 8));
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), d = this.r * (Math.random() < 0.6 ? 1 : 0.78);
        spawn({ type: 'ember', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: 1, vz: rand(25, 70), life: rand(0.4, 0.8), size: rand(0.8, 1.6), ramp: ['#ffffff', this.col, this.dk], add: true, seed: i });
      }
      light(this.x, this.y, this.r * 2.2, 1.2, 6, this.col);
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y), R = this.r * R2PX;
    const a = Math.min(1, t / 0.05) * (t > this.dur - 0.4 ? (this.dur - t) / 0.4 : 1);
    const beat = 0.5 + 0.5 * Math.sin(t * 18);
    drawGlyph(ctx, px, py, R * (1 + 0.04 * pulse(K(t, 0.45, 0.8))), { on: K(t, 0, 0.5), a, rot: t * this.spin, col: this.col, dk: this.dk, n: this.n, seed: this.seed, hot: pulse(K(t, 0.46, 0.8), 0.2) + 0.12 * beat * K(t, 0.2, 0.45) });
  }
}

// ================================================================ A2 rift: a tear in the world
export class Rift {
  constructor(x, y, o = {}) {
    Object.assign(this, { x, y, t: 0, dur: o.dur || 0.6, h: o.h || 74, w: o.w || 20, z: o.z ?? 4, col: o.col || '#b070ff', add: false, wait: o.delay || 0 });
    const n = 14;
    this.jl = Array.from({ length: n + 1 }, () => rand(0.55, 1.15)); this.jr = Array.from({ length: n + 1 }, () => rand(0.55, 1.15));
    this.jx = Array.from({ length: n + 1 }, () => rand(-1.6, 1.6));
    this.stars = Array.from({ length: 7 }, () => [rand(0.15, 0.85), rand(-0.5, 0.5), rand(0.6, 1.6), rand(TAU)]);
    this.started = false;
  }
  start() {
    this.started = true;
    const c = this.col;
    for (let i = 0; i < fxN(16); i++) { // drawn in from round about
      const a = rand(TAU), d = rand(0.6, 1.4);
      spawn({ type: 'ember', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: rand(5, this.h), life: rand(0.3, 0.5), size: rand(0.7, 1.3), ramp: [c, '#ffffff'], add: true, seed: i,
        drag: 0, upd: (p) => { p.vx = (this.x - p.x) * 6; p.vy = (this.y - p.y) * 6; p.vz = (this.z + this.h / 2 - p.z) * 6; } });
    }
    light(this.x, this.y, 2.6, 1.1, this.h / 2, c);
  }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; return true; }
    if (!this.started) this.start();
    this.t += dt;
    const k = this.t / this.dur;
    if (k > 0.15 && k < 0.8 && Math.random() < dt * 40) { // sparks spilling off the lips
      const u = rand(0.2, 0.8), side = Math.random() < 0.5 ? -1 : 1;
      spawn({ type: 'spark', x: this.x, y: this.y, z: this.z + this.h * (1 - u), vx: side * rand(0.6, 1.8), vy: -side * rand(0.6, 1.8), vz: rand(-10, 60), g: 260, drag: 1, life: rand(0.25, 0.45), size: rand(0.8, 1.3), ramp: ['#ffffff', this.col, deep(this.col)], add: true });
    }
    if (!this.snapped && k > 0.82) { this.snapped = true; light(this.x, this.y, 3.2, 1.5, this.h / 2, '#ffffff'); }
    return this.t < this.dur;
  }
  open() { const k = this.t / this.dur; return k < 0.25 ? easeOut3(k / 0.25) : k < 0.8 ? 1 + 0.06 * Math.sin(this.t * 30) : Math.max(0, 1 - (k - 0.8) / 0.08); }
  edge(px, top, side) {
    const n = this.jl.length - 1, o = this.open(), out = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, hw = (this.w / 2) * Math.sin(Math.PI * u) * o * (side < 0 ? this.jl[i] : this.jr[i]);
      out.push(px + this.jx[i] * Math.sin(Math.PI * u) + side * hw, top + this.h * u);
    }
    return out;
  }
  draw(ctx) {
    if (!this.started) return;
    const [px, gy] = P(this.x, this.y), top = gy - this.z - this.h, k = this.t / this.dur, o = this.open();
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, px, gy, 26 * (0.4 + o), this.col, 0.45 * o);
    glow(ctx, px, top + this.h / 2, this.h * 0.55, this.col, 0.35 * o);
    if (o > 0.02) {
      const L = this.edge(px, top, -1), Rr = this.edge(px, top, 1);
      const shape = () => { ctx.beginPath(); ctx.moveTo(L[0], L[1]); for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]); for (let i = Rr.length - 2; i >= 0; i -= 2) ctx.lineTo(Rr[i], Rr[i + 1]); ctx.closePath(); };
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#07020e'; shape(); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5; ctx.fillStyle = deep(this.col, 0.7); shape(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (const [u, v, s, ph] of this.stars) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.t * 9 + ph); ctx.fillRect(px + v * this.w * o * 0.6, top + this.h * u, s, s); }
      const lip = (pts, dx, c, w, al) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al; ctx.beginPath(); ctx.moveTo(pts[0] + dx, pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] + dx, pts[i + 1]); ctx.stroke(); };
      ctx.lineJoin = 'round';
      lip(L, -1.4, '#ff2a50', 2, 0.8); lip(Rr, 1.4, '#2ae0ff', 2, 0.8); // the chromatic lips
      lip(L, 0, this.col, 4, 0.35); lip(Rr, 0, this.col, 4, 0.35);
      lip(L, 0, '#ffffff', 1, 0.9); lip(Rr, 0, '#ffffff', 1, 0.9);
    }
    if (k > 0.78) { // snapped shut: a flash line down the seam
      const f = 1 - K(k, 0.8, 1);
      streak(ctx, px, top + this.h / 2, this.h * 1.5 * (0.6 + f * 0.6), 1.4, '#ffffff', f, Math.PI / 2);
      streak(ctx, px, top + this.h / 2, this.h * 1.2, 0.9, this.col, f * 0.8);
      star(ctx, px, top + this.h / 2, 18 * f + 6, '#ffffff', f);
    }
    ctx.globalAlpha = 1;
  }
}
/** a rift at (x0, y0) as one leaves, and at (x1, y1) as one arrives */
export function riftPair(x0, y0, x1, y1, col, s = 1) {
  addFx(new Rift(x0, y0, { col, h: 74 * s, w: 20 * s, dur: 0.5 }));
  addFx(new Rift(x1, y1, { col, h: 74 * s, w: 20 * s, dur: 0.6, delay: 0.08 }));
}

// ================================================================ A3 lens: a singularity bending the light round it
class Singularity {
  constructor(x, y, r, col) {
    Object.assign(this, { x, y, r, col, t: 0, dur: 0.95, add: false, popped: false, z: 18 });
    const n = fxN(Math.min(110, 50 + r * 22));
    for (let i = 0; i < n; i++) {
      const p0 = { ang: rand(TAU), rad: r * rand(0.55, 1.35), w: rand(1.6, 2.6), wait: rand(0, 0.25) };
      spawn({ type: 'spark', x, y, z: this.z + rand(-4, 4), life: rand(0.55, 0.7), size: rand(1.1, 2), len: 22, stretch: 0.07, ramp: ['#ffffff', col, deep(col)], add: true, drag: 0,
        upd: (p, dt) => {
          if (p0.wait > 0) { p0.wait -= dt; p.vx = p.vy = 0; p.life = Math.max(p.life, 0.3); return true; }
          p0.rad -= dt * (0.6 + 1.6 / Math.max(0.25, p0.rad)) * r * 0.45; p0.ang += dt * p0.w * 1.6 / Math.max(0.2, p0.rad);
          if (p0.rad < 0.1) return false;
          const nx = x + Math.cos(p0.ang) * p0.rad, ny = y + Math.sin(p0.ang) * p0.rad;
          p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; p.vz = 0;
          return true;
        } });
    }
    light(x, y, r * 2, 0.9, 20, col);
  }
  update(dt) {
    this.t += dt;
    if (!this.popped && this.t > 0.62) {
      this.popped = true;
      for (let i = 0; i < fxN(28); i++) {
        const a = rand(TAU), s = rand(3, 7);
        spawn({ type: 'spark', x: this.x, y: this.y, z: this.z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-30, 60), g: 0, drag: 2.5, life: rand(0.25, 0.5), size: rand(1, 1.8), ramp: ['#ffffff', this.col, deep(this.col)], add: true });
      }
      light(this.x, this.y, this.r * 3, 1.8, 20, this.col); flash(0.08); camera.shake(5);
      sfx('arcane', 0.8);
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y, this.z), R = this.r * R2PX;
    const grow = easeOut(K(t, 0, 0.18)), collapse = K(t, 0.45, 0.62), live = t < 0.62;
    if (live) lens(ctx, px, py, R * (0.9 + 0.2 * grow) * (1 - collapse * 0.6), 0.45 * grow * (1 - collapse * 0.5), 7);
    const core = R * 0.24 * grow * (1 - collapse) + (live ? 2 : 0);
    ctx.globalCompositeOperation = 'lighter';
    if (live) {
      glow(ctx, px, py, R * 0.9, deep(this.col, 0.5), 0.5 * grow);
      ring(ctx, px, py, core * 2.4, this.col, 0.5 * grow, 0.8); // the accretion glow round the hole
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#000000';
      ctx.beginPath(); ctx.ellipse(px, py, core, core * 0.92, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.9 * grow; // the photon ring
      ctx.beginPath(); ctx.ellipse(px, py, core + 1.5, core * 0.92 + 1.5, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = this.col; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 * grow;
      ctx.beginPath(); ctx.ellipse(px, py, core * 1.9, core * 0.55, -0.25, 0, TAU); ctx.stroke(); // the disc, edge-on
    } else {
      const k = K(t, 0.62, this.dur);
      ring(ctx, px, py + this.z, R * (0.3 + 1.1 * easeOut3(k)), this.col, (1 - k) * 0.9);
      ring(ctx, px, py + this.z, R * (0.2 + 0.8 * easeOut3(k)), '#ffffff', (1 - k) * 0.6);
      star(ctx, px, py, 40 * (1 - k) + 6, '#ffffff', 1 - k, t);
      glow(ctx, px, py, R * 0.8 * (1 - k), this.col, 1 - k);
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A4 orbitrunes: runes circling the caster
const ORBITS = [[-0.5, 26, 1.6], [0.35, 34, -1.15], [0.95, 42, 0.8]]; // [tilt, radius px, speed]
function orbitRunes(ctx, au, front) {
  const s = au.src, t = au.t, E = elem(au.el), col = au.el === 'shadow' ? '#b070ff' : E.glow;
  const a = Math.min(1, t / 0.35) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
  if (a <= 0.01) return;
  const [px, gy] = P(s.x, s.y), cy = gy - 34;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  ORBITS.forEach(([tilt, r, sp], j) => {
    const c = Math.cos(tilt), sn = Math.sin(tilt);
    if (!front) { // the orbit's faint track
      ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = 0.22 * a;
      ctx.beginPath(); ctx.ellipse(px, cy, r, r * 0.3, tilt, 0, TAU); ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const q = t * sp + (i * TAU) / 3 + j, ex = Math.cos(q) * r, ey = Math.sin(q) * r * 0.3;
      if ((Math.sin(q) > 0) !== front) continue; // the near half in front of him, the far half behind
      const x = px + ex * c - ey * sn, y = cy + ex * sn + ey * c, life = 0.55 + 0.45 * Math.sin(t * 2.3 + i * 2 + j); // each fades in and out
      ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.45 * a * life; // a comet tail along the orbit
      ctx.beginPath(); ctx.ellipse(px, cy, r, r * 0.3, tilt, q - 0.7 * Math.sign(sp), q, sp < 0); ctx.stroke();
      glow(ctx, x, y, 14, col, 0.7 * a * life);
      ctx.strokeStyle = front ? '#ffffff' : E.core; ctx.lineWidth = 1.5; ctx.globalAlpha = a * life * (front ? 1 : 0.75);
      ctx.beginPath(); runePath(ctx, j * 3 + i * 4, x, y, front ? 5 : 4.2, Math.sin(t + i) * 0.3); ctx.stroke();
    }
  });
  if (!front) { // a slow rune ring on the floor
    ctx.save(); ctx.translate(px, gy); ctx.scale(1, ISO);
    ctx.strokeStyle = col; ctx.globalAlpha = 0.45 * a; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.moveTo(31, 0); ctx.arc(0, 0, 31, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.8 * a; ctx.beginPath();
    for (let i = 0; i < 12; i++) { const q = -t * 0.4 + (i * TAU) / 12; runePath(ctx, i * 7, Math.cos(q) * 35.5, Math.sin(q) * 35.5, 3, q + Math.PI / 2); }
    ctx.stroke(); ctx.restore();
    floorGlow(ctx, px, gy, 46, col, 0.25 * a);
  }
  ctx.globalAlpha = 1;
}
/** a recast makes a second AuraFx on the same buff: only the newest draws */
function newest(au, key) { if (!au._born) { au._born = true; au.src[key] = au; } return au.src[key] === au; }
function companion(au, key, draw) { // a 'top' layer part of an aura (the aura itself draws under the bodies)
  if (au[key]) return;
  au[key] = addFx({ add: true, update: () => !(au.src.dead || !au.buff || au.buff.t <= 0 || au.gone), draw: (ctx) => draw(ctx, au) });
}

// ================================================================ A5 chromawave: the chromatic split nova
class ChromaWave {
  constructor(x, y, r, dur, o = {}) {
    Object.assign(this, { x, y, r, dur: dur + 0.25, t: 0, add: true, z: o.z || 4, rays: o.rays ?? 12, a0: rand(TAU), burst: o.burst ?? 1 });
    const n = fxN(Math.min(60, 18 + r * 9) * this.burst), RB = ['#ff3a3a', '#ffb020', '#f8ff40', '#40ff60', '#30d8ff', '#4060ff', '#c040ff'];
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), s = (r / dur) * rand(0.7, 1.05);
      spawn({ type: 'flake', x, y, z: rand(4, 22), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(10, 50), g: 60, drag: 1.2, life: rand(0.4, 0.7), size: rand(1.4, 2.6), long: 2, color: RB[i % RB.length], rot: rand(TAU), vr: rand(-12, 12), add: true });
    }
    light(x, y, r * 1.8, 1.4, 20, '#e0b0ff');
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = Math.min(1, this.t / (this.dur - 0.25)), f = 1 - K(this.t, 0, this.dur), [px, py] = P(this.x, this.y, this.z), R = this.r * R2PX * easeOut3(k);
    const off = 7 * (1 - k) + 1.2, q = this.a0 + this.t * 3;
    const ch = [['#ff2030', 0], ['#20ff50', TAU / 3], ['#2050ff', (2 * TAU) / 3]];
    ctx.lineWidth = 16 * (1 - k * 0.5); ctx.strokeStyle = '#a060ff'; ctx.globalAlpha = 0.16 * f; // a soft violet halo
    ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke();
    for (const [c, ph] of ch) { // three offset rings: their overlap sums to white at the edge
      const ox = Math.cos(q + ph) * off, oy = Math.sin(q + ph) * off * ISO;
      ctx.strokeStyle = c; ctx.lineWidth = 4.5 * (1 - k * 0.45); ctx.globalAlpha = 0.85 * f;
      ctx.beginPath(); floorEllipse(ctx, px + ox, py + oy, R); ctx.stroke();
    }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.7 * f;
    ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke();
    floorGlow(ctx, px, py, R * 1.05, '#c080ff', 0.1 * f * (1 - k));
    if (this.t < 0.22) { // the starburst at the heart
      const sb = 1 - this.t / 0.22;
      for (let i = 0; i < this.rays; i++) {
        const a = this.a0 + (i * TAU) / this.rays, L = 26 + R * 0.6;
        streak(ctx, px + Math.cos(a) * L * 0.4, py - 14 + Math.sin(a) * L * 0.4 * 0.7, L, 0.8, ch[i % 3][0], sb * 0.9, a);
      }
      star(ctx, px, py - 14, 30 * sb + 8, '#ffffff', sb, this.a0);
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A6 souls: wisps drawn out of the fallen into the hero
let wisps = 0, wispT = -1, wispN = 0;
class Wisp {
  constructor(x, y, hero, col) {
    Object.assign(this, { x, y, z: 22, hero, col, t: 0, add: true, vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), ph: rand(TAU), rib: new Ribbon(18), done: false, pop: 0 });
    wisps++;
  }
  update(dt) {
    this.t += dt;
    if (this.pop > 0) { this.pop -= dt; if (this.pop <= 0) { wisps--; return false; } return true; }
    const h = this.hero;
    if (this.t < 0.45 || !h || h.dead) { // rising, swaying
      this.z += (58 - this.z) * dt * 3; this.x += this.vx * dt; this.y += this.vy * dt; this.vx *= 0.96; this.vy *= 0.96;
      if (this.t > 2.4 || !h || h.dead) { wisps--; return false; }
    } else { // to the hero, ever faster
      const dx = h.x - this.x, dy = h.y - this.y, d = Math.hypot(dx, dy), sp = 2 + (this.t - 0.45) * 14;
      if (d < 0.25 || this.t > 2.4) { this.pop = 0.25; light(h.x, h.y, 1.8, 1, 36, this.col); return true; }
      this.x += (dx / d) * Math.min(d, sp * dt); this.y += (dy / d) * Math.min(d, sp * dt); this.z += (38 - this.z) * dt * 5;
    }
    const sw = Math.sin(this.t * 11 + this.ph) * 7; // the sinuous tail
    this.rib.push(isoX(this.x, this.y) + sw, isoY(this.x, this.y) - this.z);
    if (Math.random() < dt * 20) spawn({ type: 'ember', x: this.x, y: this.y, z: this.z, vz: rand(-5, 10), life: rand(0.2, 0.4), size: 0.8, ramp: [this.col, deep(this.col)], add: true });
    return true;
  }
  draw(ctx) {
    if (this.pop > 0) {
      const k = 1 - this.pop / 0.25, [hx, hy] = P(this.hero.x, this.hero.y, 38);
      ring(ctx, hx, hy, 6 + 18 * k, this.col, 1 - k, 0.8); glow(ctx, hx, hy, 18 * (1 - k), this.col, 1 - k);
      ctx.globalAlpha = 1;
      return;
    }
    const a = Math.min(1, this.t / 0.15);
    this.rib.draw(ctx, [[deep(this.col, 0.3), 12, 0.4 * a], [this.col, 6, 0.85 * a], ['#ffffff', 2, 0.9 * a]]);
    const p = this.rib.p;
    if (p.length >= 2) { glow(ctx, p[0], p[1], 20, this.col, 0.9 * a); hot(ctx, p[0], p[1], 7, '#ffffff', a); }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const p = this.rib.p; if (this.pop <= 0 && p.length >= 2) hot(ctx, p[0], p[1], 3, '#ffffff', Math.min(1, this.t / 0.15)); ctx.globalAlpha = 1; }
}
function soulsOnDeath(tgt, src, info) {
  const hero = src && (src.isPlayer ? src : src.owner && src.owner.isPlayer ? src.owner : null);
  if (!hero || !(info.el === 'shadow' || hero.classId === 'necromancer' || hero.classId === 'death_knight')) return false;
  const now = G.time || 0;
  if (now - wispT > 0.25) { wispT = now; wispN = 0; } // at most 4 bodies give up souls a quarter second
  if (wisps >= (G.touch ? 4 : 8) || wispN++ >= 4) return false;
  const col = hero.classId === 'death_knight' && info.el !== 'shadow' ? '#7ad8ff' : '#c690ff';
  const n = tgt.rank && tgt.rank !== 'normal' ? 2 : 1;
  for (let i = 0; i < n; i++) addFx(new Wisp(tgt.x + rand(-0.2, 0.2), tgt.y + rand(-0.2, 0.2), hero, col));
  return false;
}

// ================================================================ A7 tendrils: void tentacles out of the floor
class Tendrils {
  constructor(x, y, r, o = {}) {
    const n = o.n || Math.round(Math.min(11, 6 + r * 1.5));
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 1.05, add: false, grab: o.grab ?? 0.38, hold: o.hold || 0, col: o.col || '#a060ff' });
    this.ts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.25, 0.25), d = r * rand(0.55, 1);
      return { a, d, h: rand(34, 52) * Math.min(1.3, 0.7 + r * 0.2), curl: rand(0.7, 1.4) * (Math.random() < 0.5 ? -1 : 1), wait: rand(0, 0.12), ph: rand(TAU), w: rand(5, 8) };
    });
    for (const T of this.ts) {
      const bx = x + Math.cos(T.a) * T.d, by = y + Math.sin(T.a) * T.d;
      for (let i = 0; i < 2; i++) spawn({ type: 'puff', x: bx, y: by, z: 2, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 20), life: rand(0.6, 1), size: rand(6, 9), size1: 14, v: randi(0, 3), ramp: ['#1a0828', '#120618', '#0a040e'], alpha: 0.55 });
      addDecal(bx, by, 'rgba(18,4,30,0.6)', 0.22, 'scorch', 0.6);
    }
    light(x, y, r * 1.6, 0.7, 10, this.col);
  }
  update(dt) { this.t += dt; return this.t < this.dur + this.hold; }
  pts(T, t) { // a tentacle's spine: up out of the floor, curling, then reaching in to the centre and sinking
    const [gx, gy] = P(this.x + Math.cos(T.a) * T.d, this.y + Math.sin(T.a) * T.d), [cx, cy] = P(this.x, this.y);
    const u = Math.max(0, t - T.wait), rise = easeOut3(K(u, 0, 0.2)), grab = easeOut(K(u, this.grab, this.grab + 0.25)), sink = K(u, this.dur - 0.35 + this.hold, this.dur + this.hold);
    const H = T.h * rise * (1 - sink), out = [];
    const ix = (cx - gx) * 0.75 * grab, iy = (cy - gy) * 0.75 * grab;
    for (let i = 0; i <= 9; i++) {
      const s = i / 9, sway = Math.sin(u * 7 + T.ph + s * 3) * 4 * s, hook = T.curl * Math.pow(s, 2.2) * 14 * (1 - grab * 0.6);
      out.push(gx + ix * s * s + sway + hook, gy + iy * s * s - H * Math.sin(s * Math.PI * (0.5 + 0.18 * grab)) * (1 - 0.3 * s * grab) - s * H * 0.15);
    }
    return out;
  }
  draw(ctx) {
    ctx.lineCap = 'round';
    for (const T of this.ts) {
      const p = this.pts(T, this.t);
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#08020e';
      for (let i = 0; i < 9; i++) { ctx.globalAlpha = 0.95; ctx.lineWidth = Math.max(1, T.w * (1 - i / 9.5)); ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[i * 2 + 2], p[i * 2 + 3]); ctx.stroke(); }
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.col; // a thin rim of violet light on the upper side
      for (let i = 0; i < 9; i++) { ctx.globalAlpha = 0.55 * (1 - i / 12); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p[i * 2] - 1, p[i * 2 + 1] - T.w * 0.35 * (1 - i / 9)); ctx.lineTo(p[i * 2 + 2] - 1, p[i * 2 + 3] - T.w * 0.35 * (1 - (i + 1) / 9)); ctx.stroke(); }
      glow(ctx, p[18], p[19], 5, this.col, 0.5);
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A8 inkwave: a nova of darkness
class InkWave {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 0.95, add: false, col: o.col || '#b070ff', feathers: o.feathers });
    for (let i = 0; i < fxN(14 + r * 3); i++) {
      const a = rand(TAU), d = rand(0.2, r);
      spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(0, 6), vx: Math.cos(a) * 0.4, vy: Math.sin(a) * 0.4, vz: rand(10, 28), life: rand(0.7, 1.2), size: rand(3, 6), size1: rand(8, 12), v: randi(0, 3), ramp: ['#14061e', '#0c0412', '#060208'], alpha: 0.6 });
    }
    if (this.feathers) for (let i = 0; i < fxN(14); i++) { const a = rand(TAU), s = rand(1.5, 4); spawn({ type: 'flake', x, y, z: rand(10, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(20, 60), g: 30, drag: 1.4, life: rand(0.8, 1.3), size: rand(2, 3), long: 2.4, color: '#120a18', rot: rand(TAU), vr: rand(-6, 6) }); }
    light(x, y, r * 1.4, 0.6, 10, this.col);
  }
  update(dt) { this.t += dt; return this.t < this.dur + 0.45; }
  draw(ctx) {
    const k = Math.min(1, this.t / this.dur), fade = 1 - K(this.t, this.dur, this.dur + 0.45), [px, py] = P(this.x, this.y), R = this.r * R2PX * easeOut3(k), band = 14 + this.r * 3;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply'; // the darkness that eats the light
    ctx.globalAlpha = 0.75 * (1 - k * 0.3) * fade; ctx.fillStyle = '#20102c';
    ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.fill();
    ctx.globalAlpha = 0.8 * (1 - k * 0.5) * fade; ctx.strokeStyle = '#1a0a24'; ctx.lineWidth = band;
    ctx.beginPath(); floorEllipse(ctx, px, py, Math.max(1, R - band * 0.4)); ctx.stroke();
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter'; // a thin violet rim on the front
    ctx.strokeStyle = this.col; ctx.lineWidth = 1.6; ctx.globalAlpha = (k < 1 ? 0.9 : 0.4) * fade;
    ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke();
    ring(ctx, px, py, R + 2, deep(this.col, 0.3), 0.25 * fade * (1 - k * 0.6));
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A9 hexshield: a hex-celled energy dome
const HEX = (() => { // hex cell centres in a unit disc (the dome seen face on)
  const out = [], s = 0.21;
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
    const x = (i + (j & 1) * 0.5) * s * Math.sqrt(3), y = j * s * 1.5;
    if (x * x + y * y < 0.93) out.push([x, y]);
  }
  return out;
})();
function hexDome(ctx, au) {
  const s = au.src, t = au.t, el = au.el, E = elem(el), col = el === 'shadow' ? '#9050ff' : E.glow;
  const a = Math.min(1, t / 0.3) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
  if (a <= 0.01) return;
  const [px, gy] = P(s.x, s.y), cx = px, cy = gy - 36, rx = 32, ry = 42;
  const hits = s._hexHits || [], now = G.time || 0;
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, cx, cy, 48, col, 0.22 * a);
  ctx.lineWidth = 1.2;
  const cell = 0.21 * 0.92, sweep = Math.sin(t * 1.7) * 0.9; // a bright band sweeps slowly across
  for (const [hx, hy] of HEX) {
    const r2 = hx * hx + hy * hy, bulge = 1 - 0.18 * (1 - r2), X = cx + hx * rx * bulge, Y = cy + hy * ry * bulge;
    let al = 0.14 + 0.5 * r2 * r2 + 0.35 * Math.max(0, 1 - Math.abs(hx - sweep) * 3);
    for (const hb of hits) { const age = now - hb.t; if (age > 0.45) continue; const d = Math.hypot(hx - hb.x, hy - hb.y); if (d < 0.55) al += (1 - age / 0.45) * (1 - d / 0.55) * 1.6; }
    ctx.globalAlpha = Math.min(1, al) * a; ctx.strokeStyle = al > 0.8 ? '#ffffff' : col;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) { const q = (k * TAU) / 6 + Math.PI / 6, X1 = X + Math.cos(q) * cell * rx * 0.58 * bulge, Y1 = Y + Math.sin(q) * cell * ry * 0.58 * bulge; k ? ctx.lineTo(X1, Y1) : ctx.moveTo(X1, Y1); }
    ctx.stroke();
  }
  ctx.globalAlpha = 0.75 * a; ctx.strokeStyle = col; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx - 1, ry - 1, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke(); // a specular arc
  for (const hb of hits) { // ripples from where he was struck
    const age = now - hb.t; if (age > 0.45) continue;
    const k = age / 0.45, X = cx + hb.x * rx, Y = cy + hb.y * ry;
    ctx.globalAlpha = (1 - k) * a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(X, Y, 3 + 16 * k, 3 + 16 * k, 0, 0, TAU); ctx.stroke();
    hot(ctx, X, Y, 9 * (1 - k), col, 1 - k);
  }
  ctx.globalAlpha = 1;
}
function hexHit(src, tgt) {
  if (!tgt || !tgt.isPlayer || !tgt._hexAu || tgt._hexAu.gone || !(tgt._hexAu.buff?.t > 0)) return;
  const a = src && src !== tgt ? Math.atan2((isoY(src.x, src.y) - 30) - (isoY(tgt.x, tgt.y) - 30), isoX(src.x, src.y) - isoX(tgt.x, tgt.y)) : rand(TAU);
  const hits = tgt._hexHits || (tgt._hexHits = []);
  hits.push({ x: Math.cos(a) * 0.8, y: Math.sin(a) * 0.8, t: G.time || 0 });
  if (hits.length > 6) hits.shift();
}

// ================================================================ A10 dissolve: a pixel-dither erosion into motes or ash
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
let bayer = null, scratch = null, maskC = null, pats = null, dissolving = 0;
function bayerMasks() { // 16 levels: level L keeps the cells whose Bayer value is >= L (2 px cells, chunky like pixel art)
  if (bayer) return bayer;
  bayer = [];
  for (let L = 0; L <= 16; L++) {
    const c = makeCanvas(8, 8), x = c.getContext('2d');
    x.fillStyle = '#fff';
    for (let i = 0; i < 16; i++) if (BAYER[i] >= L) x.fillRect((i % 4) * 2, ((i / 4) | 0) * 2, 2, 2);
    bayer.push(c);
  }
  return bayer;
}
class Dissolve {
  constructor(c, ash) {
    const img = c.spriteImage(), [w, h] = c.spriteDims(img), ax = img._art ? (c.flip ? 1 - img._art.fx / img.width : img._art.fx / img.width) : 0.5;
    const z = (c.z || 0) + (c.fly ? 16 : 0);
    Object.assign(this, { x: c.x, y: c.y, img, w, h, ax, z, flip: c.flip, ash, t: 0, dur: ash ? 0.85 : 0.65, add: false, col: ash ? '#ff7a20' : '#d890ff' });
    dissolving++;
    light(c.x, c.y, 2, 0.9, h * 0.5, this.col);
  }
  update(dt) {
    this.t += dt;
    const k = this.t / this.dur, front = this.z + this.h * (1 - k); // the erosion front, height above the floor (px)
    if (Math.random() < dt * (this.ash ? 50 : 60)) {
      const ox = rand(-0.5, 0.5) * this.w * 0.6, [dx, dy] = [(ox / 32) / 2, -(ox / 32) / 2];
      if (this.ash) spawn({ type: 'flake', x: this.x + dx, y: this.y + dy, z: front, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-10, 20), g: 40, drag: 1, life: rand(0.6, 1.1), size: rand(1.2, 2.2), color: Math.random() < 0.3 ? '#ff8030' : '#2a221e', rot: rand(TAU), vr: rand(-6, 6) });
      else spawn({ type: 'ember', x: this.x + dx, y: this.y + dy, z: front, vz: rand(20, 50), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), life: rand(0.4, 0.8), size: rand(0.8, 1.4), ramp: ['#ffffff', this.col, '#5a20a0'], add: true, seed: this.t * 99 });
    }
    if (this.t >= this.dur) { dissolving--; return false; }
    return true;
  }
  draw(ctx) {
    const k = clamp(this.t / this.dur, 0, 1), W = Math.ceil(this.w), H = Math.ceil(this.h);
    if (!this.img || W < 2 || H < 2) return;
    if (!scratch || scratch.width < W || scratch.height < H) {
      scratch = makeCanvas(Math.max(W, scratch?.width || 0, 64), Math.max(H, scratch?.height || 0, 64)); maskC = makeCanvas(scratch.width, scratch.height);
      const m = maskC.getContext('2d'); pats = bayerMasks().map((c) => m.createPattern(c, 'repeat'));
    }
    const sx = scratch.getContext('2d'), mx = maskC.getContext('2d');
    sx.globalCompositeOperation = 'copy'; sx.globalAlpha = 1;
    if (this.flip) { sx.setTransform(-1, 0, 0, 1, W, 0); sx.drawImage(this.img, 0, 0, W, H); sx.setTransform(1, 0, 0, 1, 0, 0); } else sx.drawImage(this.img, 0, 0, W, H);
    sx.globalCompositeOperation = 'source-atop'; // tinted as it goes: arcane light or charred black
    sx.globalAlpha = this.ash ? 0.35 + 0.5 * k : 0.25 + 0.35 * k; sx.fillStyle = this.ash ? '#1a120e' : '#c070ff'; sx.fillRect(0, 0, W, H);
    // the mask: gone above the front, a band of dither levels below it, solid under that
    mx.globalCompositeOperation = 'copy'; mx.fillStyle = 'rgba(0,0,0,0)'; mx.fillRect(0, 0, W, H);
    mx.globalCompositeOperation = 'source-over';
    const front = H * (k * 1.25 - 0.12), band = H * 0.22;
    for (let L = 1; L <= 16; L++) {
      const y0 = Math.max(0, front + ((L - 1) / 16) * band), y1 = Math.min(H, front + (L / 16) * band);
      if (y1 <= y0) continue;
      mx.fillStyle = pats[17 - L]; mx.fillRect(0, y0, W, y1 - y0);
    }
    if (front + band < H) { mx.fillStyle = '#fff'; mx.fillRect(0, Math.max(0, front + band), W, H - Math.max(0, front + band)); }
    sx.globalCompositeOperation = 'destination-in'; sx.globalAlpha = 1; sx.drawImage(maskC, 0, 0);
    sx.globalCompositeOperation = 'source-over';
    const [px, py] = P(this.x, this.y), dx = px - this.w * this.ax, dy = py - this.h - this.z;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(scratch, 0, 0, W, H, dx, dy, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter'; // the glowing front
    const fy = dy + Math.max(0, front + band * 0.3);
    if (front + band * 0.3 < H) { streak(ctx, px, fy, this.w * 1.3, 1.6, this.col, 0.9 * (1 - k * 0.5)); glow(ctx, px, fy, this.w * 0.5, this.col, 0.35); }
    ctx.globalAlpha = 1;
  }
}
function dissolveOnDeath(tgt, src, info) {
  const hero = src && (src.isPlayer ? src : src.owner && src.owner.isPlayer ? src.owner : null);
  if (!hero || dissolving >= (G.touch ? 2 : 4) || tgt.isPlayer || tgt.summonKey || tgt.beastKey || tgt.slime || (tgt.artFrame && tgt.artFrame())) return false;
  const beam = hero.channel && hero.channel.o && hero.channel.o.sk && SKILLS[hero.channel.o.sk];
  const arcane = info.el === 'arcane' || (beam && (beam.name === 'Disintegrate Beam' || beam.name === 'Annihilator Beam'));
  const ash = !arcane && info.el === 'fire' && tgt.rank !== 'boss' && (info.ash || Math.random() < 0.3);
  if (!arcane && !ash) return false;
  if (arcane && tgt.rank === 'boss') return false;
  try { addFx(new Dissolve(tgt, ash)); } catch (e) { return false; }
  return true;
}

// ================================================================ wiring
const glyphCurse = (el) => ({ curse(x, y, r, E, p) { addFx(new Glyph(x, y, r, el), 'ground'); return true; } });
const shadowBlink = { blink(p, x0, y0, x1, y1) { riftPair(x0, y0, x1, y1, '#b070ff'); sfx('shadow', 0.5); return true; } };
const runesAura = { auraDraw(ctx, au) { if (!newest(au, '_runesAu')) return true; companion(au, '_front', (c, a) => au.src._runesAu === a && orbitRunes(c, a, true)); orbitRunes(ctx, au, false); return true; } };
const hexAura = {
  auraDraw(ctx, au) {
    if (!newest(au, '_hexAu')) return true;
    companion(au, '_dome', (c, a) => au.src._hexAu === a && hexDome(c, a));
    const [px, gy] = P(au.src.x, au.src.y), col = elem(au.el).glow, a = Math.min(1, au.t / 0.3);
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, gy, 34, col, 0.3 * a); ring(ctx, px, gy, 30, col, 0.45 * a);
    ctx.globalAlpha = 1;
    return true;
  },
};
const inkCurse = { curse(x, y, r, E, p) { addFx(new InkWave(x, y, r)); sfx('shadow', 0.7); return true; } };
const tendrilNova = { nova(nw) { addFx(new Tendrils(nw.x, nw.y, nw.r), 'top'); light(nw.x, nw.y, nw.r * 1.5, 1, 10, '#9040ff'); sfx('shadow'); return true; } };

const skill = {
  'Amplify Damage': glyphCurse('shadow'), Decrepify: glyphCurse('shadow'), 'Life Tap': glyphCurse('blood'), Conviction: glyphCurse('holy'),
  Inquisition: glyphCurse('fire'), Hex: glyphCurse('shadow'), 'Withering Hex': glyphCurse('poison'), 'Blood Hex': glyphCurse('blood'),
  'Mass Hysteria': glyphCurse('shadow'), Puppeteer: glyphCurse('arcane'), 'Marked for Death': glyphCurse('blood'), 'Blood Moon Hex': glyphCurse('blood'),
  Terror: inkCurse, Doom: { curse(x, y, r, E, p) { addFx(new InkWave(x, y, Math.max(1.4, r), { col: '#d050ff' })); addFx(new Glyph(x, y, r, 'shadow', { dur: 1.4 }), 'ground'); sfx('shadow', 0.8); return true; } },
  'Eclipse of Wings': { nova(nw) { addFx(new InkWave(nw.x, nw.y, nw.r, { dur: nw.dur + 0.4, feathers: true })); sfx('shadow', 0.6); return true; } },
  "Gorefiend's Grasp": tendrilNova,
  'Shadow Bind': { curse(x, y, r, E, p) { addFx(new Tendrils(x, y, Math.max(0.9, r * 0.8), { n: 7, grab: 0.2, hold: 0.8 })); sfx('shadow', 0.6); return true; } },
  Backstab: shadowBlink, Shadowstep: shadowBlink, 'ranger:Shadow Step': shadowBlink, 'ninja:Shadow Step': shadowBlink, 'Night Wings': shadowBlink,
  'Ancestral Step': { blink(p, x0, y0, x1, y1) { riftPair(x0, y0, x1, y1, '#80c8ff'); sfx('arcane', 0.5); return true; } },
  'Singularity Lens': { blast(x, y, r, el, fx, opts) { addFx(new Singularity(x, y, r, '#c070ff')); sfx('shadow', 0.6); return true; } },
  'Archon Form': runesAura, 'Soul Drum': runesAura, 'Witching Hour': runesAura, 'Dark Pact': runesAura, 'Unholy Command': runesAura,
  'Anti-Magic Shell': hexAura, 'Runic Shield': hexAura, 'Spirit Shield': hexAura, 'Prismatic Ward': hexAura, 'Ice Armor': hexAura, 'Wyrmfire Barrier': hexAura, 'Gale Barrier': hexAura,
  'Chromatic Wave': { nova(nw) { addFx(new ChromaWave(nw.x, nw.y, nw.r, nw.dur)); sfx('arcane'); return true; } },
  'Prismatic Cataclysm': { blast(x, y, r, el, fx, opts) {
    addFx(new ChromaWave(x, y, r, 0.3, { rays: 8, burst: 0.6, z: 2 }));
    addDecal(x, y, 'rgba(30,10,40,0.5)', r * 0.5, 'scorch', 0.6); camera.shake(3);
    if (opts.sound !== false && Math.random() < 0.5) sfx('arcane', 0.6);
    return true;
  } },
};

// ================================================================ showcase (tools/tests/spellfx.js)
const mid = (p, foes) => { let x = 0, y = 0; for (const f of foes) { x += f.x; y += f.y; } return foes.length ? [x / foes.length, y / foes.length] : [p.x + 4, p.y]; };
const aura = (w, p, name, el, cls) => { const id = idOf(name, cls); w.addHazard(new AuraFx({ world: w, src: p, el, buff: { id, t: 12, max: 12 } })); };
export const DEFS = {
  fx: {
    glyph: {
      name: 'Inscribed Glyph Circle', cat: 'arcane', cls: 'necromancer', at: [8, 26, 44], focus: [4, -0.2],
      desc: 'Rings drawn on by a 0->360 sweep, a polygram stroked edge by edge, runes popping in one by one round the band (each flaring white as it lands), counter-rotating; a flare with rising motes, then the ring holds and fades.',
      uses: 'The sigil curses (Amplify Damage, Decrepify, Life Tap, Conviction, Inquisition, Hex, Withering/Blood/Blood Moon Hex, Mass Hysteria, Puppeteer, Marked for Death, Doom); cultists\' rune blasts in the hostile palette.',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Glyph(x, y, 2.2, 'shadow'), 'ground'); addFx(new Glyph(p.x + 1, p.y + 1.6, 1.1, 'blood', { n: 5 }), 'ground'); },
    },
    rift: {
      name: 'Rift Tear', cat: 'arcane', cls: 'rogue', at: [6, 16, 32], focus: [2, -0.6],
      desc: 'A ragged lens-shaped slit tears open standing on the floor: black inside with twinkling stars and a violet haze, red and cyan chromatic lips, a white seam, sparks spilling off, motes sucked in; it snaps shut with a flash line down the seam.',
      uses: 'Shadow blinks (Backstab, Shadowstep, Shadow Step, Night Wings, Ancestral Step) at both ends; monsters\' blink and phase in their element.',
      demo(w, p, foes) { riftPair(p.x, p.y, p.x + 3.6, p.y - 0.4, '#b070ff'); const f = foes[1]; if (f) addFx(new Rift(f.x + 0.6, f.y + 1, { col: '#ff5040', delay: 0.05 })); },
    },
    lens: {
      name: 'Gravitational Lens', cat: 'arcane', cls: 'wizard', at: [12, 34, 46], focus: [4, -0.4],
      desc: 'The scene round the singularity is bent by a screen-space lens (an Einstein ring), streaks spiral in faster as they near the core (angular speed ~1/r), a black hole with a photon ring and an edge-on disc; it collapses, then pops in a ring and star.',
      uses: 'Singularity Lens (Wizard). (The Astronomer\'s black holes keep their own cosmic look.)',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Singularity(x, y, 1.7 * 1.3, '#c070ff')); },
    },
    orbitrunes: {
      name: 'Orbiting Runes', cat: 'arcane', cls: 'wizard', at: [20, 50, 90], focus: [0, -0.6],
      desc: 'Runes ride three tilted orbits round the caster at different speeds, fading in and out, passing in front of and behind him (the far half drawn under his body), over a slow rune ring on the floor.',
      uses: 'Arcane and shadow empowerments: Archon Form, Soul Drum, Witching Hour, Dark Pact, Unholy Command.',
      demo(w, p) { aura(w, p, 'Archon Form', 'arcane', 'wizard'); },
    },
    chromawave: {
      name: 'Chromatic Nova', cat: 'arcane', cls: 'wizard', at: [4, 12, 22], focus: [1, -0.2],
      desc: 'Red, green and blue rings expand a few px apart and converge, summing to white at the front; a 12-ray starburst at the heart for a few frames; rainbow glass chips flung out.',
      uses: 'Chromatic Wave (nova), Prismatic Cataclysm (each falling prism\'s impact).',
      demo(w, p) { const id = idOf('Chromatic Wave', 'wizard'); w.addHazard(new NovaWave({ world: w, src: p, x: p.x, y: p.y, r: 3 * 1.65, dmg: [1, 1], el: 'arcane', fx: 'prism', o: { sk: id } })); },
    },
    souls: {
      name: 'Soul Wisps', cat: 'shadow', cls: 'necromancer', at: [14, 36, 62], focus: [2, -0.6],
      desc: 'Wisps with sinuous ribbon tails rise out of the slain, sway a moment, then streak home to the hero ever faster and pop into him in a ring of violet light.',
      uses: 'Kills by the hero with shadow, and every Necromancer and Death Knight kill (rate-limited).',
      demo(w, p, foes) { foes.slice(0, 3).forEach((f) => kill(f, p, { el: 'shadow' })); },
    },
    tendrils: {
      name: 'Void Tendrils', cat: 'shadow', cls: 'death_knight', at: [8, 24, 44], focus: [4, -0.4],
      desc: 'Inky tentacles erupt from the floor round the edge (normal blend, never additive), curl and sway with a thin violet rim light on their upper side, then reach in to the centre and sink back, leaving dark puffs and stains.',
      uses: "Gorefiend's Grasp (Death Knight), Shadow Bind (Ninja).",
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Tendrils(x, y, 1.9 * 1.4)); },
    },
    inkwave: {
      name: 'Ink Wave', cat: 'shadow', cls: 'necromancer', at: [8, 24, 50], focus: [3, -0.2],
      desc: 'A negative nova: a band that multiplies the scene dark rolls outward with a thin violet rim on its front, black puffs rising in its wake, ending in a faint purple ring.',
      uses: 'Terror, Doom (with a glyph), Eclipse of Wings (with black feathers).',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new InkWave(x, y, 2.6)); },
    },
    hexshield: {
      name: 'Hex Shield', cat: 'arcane', cls: 'death_knight', at: [12, 30, 52], focus: [0.6, -0.7],
      desc: 'A bubble of hex cells over the hero, brighter at the rim (fresnel) with a band sweeping across; cells flare white where a blow lands and ripples spread from the spot.',
      uses: 'Shield buffs: Anti-Magic Shell, Runic Shield, Spirit Shield, Prismatic Ward, Ice Armor, Wyrmfire Barrier, Gale Barrier.',
      demo(w, p, foes) {
        aura(w, p, 'Anti-Magic Shell', 'shadow', 'death_knight');
        let n = 0;
        w.addHazard({ t: 0, update(dt) { this.t += dt; if (this.t > 0.12 * (n + 1) && n < 6) { const f = foes[n % foes.length]; hexHit(f, p); n++; } return this.t < 1; }, draw() {} });
      },
    },
    dissolve: {
      name: 'Dither Dissolve', cat: 'arcane', cls: 'wizard', at: [8, 20, 34], focus: [4, -0.6],
      desc: 'A foe slain by arcane erodes from the head down through 16 Bayer dither levels (2 px cells, pixel-art crisp), its body tinting violet, a glowing front shedding motes; fire kills sometimes crumble the same way into black ash with embers.',
      uses: 'Hero kills with arcane damage (Disintegrate, Annihilator Beam, arcane spells); 30% of fire kills crumble to ash. No gore, no corpse.',
      demo(w, p, foes) { foes.slice(0, 2).forEach((f) => kill(f, p, { el: 'arcane' })); if (foes[2]) kill(foes[2], p, { el: 'fire', ash: true }); },
    },
  },
  skill,
  hooks: { death: [dissolveOnDeath, soulsOnDeath], hit: [hexHit] },
};

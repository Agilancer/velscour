// Spell effects, arcane / void / shadow (docs/SPELL_FX.md): inscribed glyph circles with each curse's own sigil, rift
// tears, a black hole with its accretion disc and lensing, orbiting rune seals, the glass nova, soul wisps, void tendrils,
// the ink wave, the hex dome in its element skins and the dither dissolve. One palette each: shadow is ink black with a
// cold teal rim, void is black with a white rim, arcane is magenta and cyan.
import { G } from '../state.js';
import { spawn, elem, addDecal } from './vfx.js';
import { SKILLS } from '../data/skills.js';
import { sfx } from '../core/audio.js';
import { camera } from '../core/view.js';
import { kill } from '../game/combat.js';
import { NovaWave, AuraFx } from '../game/hazards.js';
import {
  glow, hot, ring, streak, star, floorGlow, floorEllipse, runePath, lens, refractRing, Ribbon, addFx, light, flash, fxN, deep,
  easeOut, easeOut3, pulse, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, HW, makeCanvas, mixHex, puffSprite, noise1,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const easeIn3 = (k) => k * k * k;
const sstep = (a, b, v) => { const k = K(v, a, b); return k * k * (3 - 2 * k); };
const idOf = (name, cls) => { for (const id in SKILLS) { const s = SKILLS[id]; if (s.name === name && (!cls || s.classId === cls)) return id; } return null; };
export const SHADOW = { rim: '#4fe8d6', hot: '#d4fff8', deep: '#0a4a48', ink: '#04080a' }; // ink black, a cold teal rim
export const VOID = { rim: '#f2f0ff', hot: '#ffffff', deep: '#3a3a5a', ink: '#000000' }; // black, a white rim
export const ARC = { mag: '#ff46d2', cyan: '#3ee4ff', hot: '#ffe6fa', deep: '#5a0a58' }; // arcane: magenta and cyan
/** a spell's palette by element: the glow, a near-white core, a deep body colour */
function pal(el) {
  if (el === 'shadow') return { glow: SHADOW.rim, core: SHADOW.hot, dark: SHADOW.deep };
  if (el === 'arcane') return { glow: ARC.mag, core: ARC.hot, dark: ARC.deep };
  if (el === 'blood') return { glow: '#ff3040', core: '#ffd0d0', dark: '#5a0010' };
  const E = elem(el);
  return { glow: E.glow, core: E.core, dark: deep(E.glow, 0.6) };
}
/** a stroke in whole pixels with a dark hairline 1 px under it (bright lines crossing a bright floor) */
function underline(ctx, path, w, ink, a) {
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = ink; ctx.lineWidth = w + 1; ctx.globalAlpha = a;
  ctx.translate(0, 1.2); path(); ctx.stroke(); ctx.translate(0, -1.2);
}

// ================================================================ A1 glyph: an inscribed arcane circle, each curse its sigil
const arrowIn = (c, q, s) => { // an arrow from the rim driving in to the centre
  const ax = Math.cos(q), ay = Math.sin(q), tx = ax * s * 0.32, ty = ay * s * 0.32;
  c.moveTo(ax * s * 1.05, ay * s * 1.05); c.lineTo(tx, ty);
  for (const b of [-0.55, 0.55]) { const bq = q + b; c.moveTo(tx + Math.cos(bq) * s * 0.3, ty + Math.sin(bq) * s * 0.3); c.lineTo(tx, ty); }
};
/** the curses' central sigils, stroked round (0, 0) at size s (unit -1..1; drawn lying on the floor) */
export const SIGILS = {
  amp(c, s) { for (let i = 0; i < 4; i++) { const q = (i * TAU) / 4; c.moveTo(Math.cos(q + 0.35) * s * 0.62, Math.sin(q + 0.35) * s * 0.62); c.arc(0, 0, s * 0.62, q + 0.35, q + 1.22); arrowIn(c, q + Math.PI / 4 + 0.0, s); } },
  decrep(c, s) { for (let j = 0; j < 3; j++) { const y = (-0.85 + j * 0.55) * s; c.moveTo(-0.75 * s, y); c.lineTo(0, y + 0.45 * s); c.lineTo(0.75 * s, y); } c.moveTo(-0.5 * s, 0.95 * s); c.lineTo(0.5 * s, 0.95 * s); },
  tap(c, s) { c.moveTo(0, -s); c.quadraticCurveTo(s * 0.8, -0.05 * s, s * 0.6, s * 0.35); c.arc(0, s * 0.35, s * 0.6, 0, Math.PI); c.quadraticCurveTo(-s * 0.8, -0.05 * s, 0, -s); c.moveTo(-0.22 * s, 0.1 * s); c.lineTo(0, 0.62 * s); c.lineTo(0.22 * s, 0.1 * s); },
  conv(c, s) { c.moveTo(0, -s); c.lineTo(0, s); c.moveTo(-0.6 * s, -0.3 * s); c.lineTo(0.6 * s, -0.3 * s); for (let i = 0; i < 4; i++) { const q = Math.PI / 4 + (i * TAU) / 4; c.moveTo(Math.cos(q) * s * 0.55, Math.sin(q) * s * 0.55 - 0.3 * s); c.lineTo(Math.cos(q) * s * 0.85, Math.sin(q) * s * 0.85 - 0.3 * s); } },
  inq(c, s) { c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.95, s, 0); c.quadraticCurveTo(0, s * 0.95, -s, 0); c.moveTo(s * 0.3, 0); c.arc(0, 0, s * 0.3, 0, TAU); for (const q of [-2.2, -1.57, -0.94]) { c.moveTo(Math.cos(q) * s * 0.62, Math.sin(q) * s * 0.62); c.lineTo(Math.cos(q) * s * 0.95, Math.sin(q) * s * 0.95); } },
  hex(c, s) { c.moveTo(0, 0); for (let i = 1; i <= 30; i++) { const u = i / 30, q = u * TAU * 2.2; c.lineTo(Math.cos(q) * s * u, Math.sin(q) * s * u); } },
  wither(c, s) { c.moveTo(-0.6 * s, -s); c.lineTo(0.6 * s, -s); c.lineTo(-0.6 * s, s); c.lineTo(0.6 * s, s); c.lineTo(-0.6 * s, -s); c.moveTo(0, 0.1 * s); c.lineTo(0, 0.55 * s); },
  bhex(c, s) { c.moveTo(s * 0.55, 0); c.arc(0, 0, s * 0.55, 0, TAU); for (let i = 0; i < 7; i++) { const q = (i * TAU) / 7; c.moveTo(Math.cos(q - 0.2) * s * 0.55, Math.sin(q - 0.2) * s * 0.55); c.lineTo(Math.cos(q) * s, Math.sin(q) * s); c.lineTo(Math.cos(q + 0.2) * s * 0.55, Math.sin(q + 0.2) * s * 0.55); } },
  hyst(c, s) { for (let i = 0; i < 3; i++) { const q = (i * TAU) / 3, cx = Math.cos(q) * s * 0.42, cy = Math.sin(q) * s * 0.42; c.moveTo(cx + Math.cos(q + Math.PI) * s * 0.42, cy + Math.sin(q + Math.PI) * s * 0.42); c.arc(cx, cy, s * 0.42, q + Math.PI, q + Math.PI + 4.2); } },
  pup(c, s) { c.moveTo(-0.85 * s, -0.75 * s); c.lineTo(0.85 * s, -0.75 * s); c.moveTo(0, -s); c.lineTo(0, -0.5 * s); for (const x of [-0.65, 0, 0.65]) { c.moveTo(x * s, -0.75 * s); c.lineTo(x * 0.7 * s, x ? 0.55 * s : 0.1 * s); } c.moveTo(0.2 * s, 0.32 * s); c.arc(0, 0.32 * s, 0.2 * s, 0, TAU); c.moveTo(0, 0.52 * s); c.lineTo(0, 0.95 * s); },
  mark(c, s) { c.moveTo(s * 0.7, 0); c.arc(0, 0, s * 0.7, 0, TAU); for (let i = 0; i < 4; i++) { const q = (i * TAU) / 4; c.moveTo(Math.cos(q) * s * 0.45, Math.sin(q) * s * 0.45); c.lineTo(Math.cos(q) * s, Math.sin(q) * s); } c.moveTo(-0.18 * s, -0.18 * s); c.lineTo(0.18 * s, 0.18 * s); c.moveTo(0.18 * s, -0.18 * s); c.lineTo(-0.18 * s, 0.18 * s); },
  moon(c, s) { c.moveTo(Math.cos(Math.PI * 0.3) * s, Math.sin(Math.PI * 0.3) * s); c.arc(0, 0, s, Math.PI * 0.3, Math.PI * 1.7); c.arc(s * 0.4, 0, s * 0.78, Math.PI * 1.6, Math.PI * 0.4, true); },
  doom(c, s) {
    c.moveTo(-0.62 * s, 0.32 * s); c.arc(0, -0.15 * s, 0.78 * s, Math.PI * 0.8, Math.PI * 2.2); c.lineTo(0.42 * s, 0.8 * s); c.lineTo(-0.42 * s, 0.8 * s); c.closePath();
    for (const x of [-0.32, 0.32]) { c.moveTo((x + 0.2) * s, -0.1 * s); c.arc(x * s, -0.1 * s, 0.2 * s, 0, TAU); }
    c.moveTo(-0.1 * s, 0.32 * s); c.lineTo(0, 0.14 * s); c.lineTo(0.1 * s, 0.32 * s);
    for (const x of [-0.2, 0, 0.2]) { c.moveTo(x * s, 0.55 * s); c.lineTo(x * s, 0.8 * s); }
  },
};
/**
 * Draws a glyph circle on the floor at world px (px, py), outer radius R px. g: { on 0..1 how much is inscribed,
 * a alpha, rot, col, dk (deep colour), ink (the dark hairline), n star points, seed, hot 0..1 the flare, sigil (SIGILS key) }.
 */
export function drawGlyph(ctx, px, py, R, g) {
  const a = g.a ?? 1, on = g.on ?? 1, rot = g.rot || 0, col = g.col, dk = g.dk || deep(col, 0.55), ink = g.ink || '#05030a', n = g.n || 7, hotK = g.hot || 0;
  if (a <= 0.01 || R < 2) return;
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, px, py, R * 1.2, col, (0.14 + 0.26 * hotK) * a * on);
  ctx.save(); ctx.translate(px, py); ctx.scale(1, ISO);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const s1 = K(on, 0, 0.35), s2 = K(on, 0.1, 0.45), s3 = K(on, 0.2, 0.65), s4 = K(on, 0.35, 0.9), sg = easeOut3(K(on, 0.3, 0.7));
  const sig = g.sigil && SIGILS[g.sigil], ss = R * 0.2 * (0.6 + 0.4 * sg);
  const path = () => {
    ctx.beginPath();
    if (s1 > 0) { ctx.moveTo(Math.cos(rot - Math.PI / 2) * R, Math.sin(rot - Math.PI / 2) * R); ctx.arc(0, 0, R, rot - Math.PI / 2, rot - Math.PI / 2 + s1 * TAU); }
    if (s2 > 0) { const r2 = R * 0.78, a0 = -rot * 1.3 + Math.PI / 2; ctx.moveTo(Math.cos(a0) * r2, Math.sin(a0) * r2); ctx.arc(0, 0, r2, a0, a0 - s2 * TAU, true); }
    if (s2 > 0) { const r3 = R * 0.3, a0 = rot * 2; ctx.moveTo(Math.cos(a0) * r3, Math.sin(a0) * r3); ctx.arc(0, 0, r3, a0, a0 + s2 * TAU); }
    if (s3 > 0) { // the polygram {n/k} between the rings, stroke by stroke
      const step = n === 5 ? 2 : 3, r2 = R * 0.78, tot = s3 * n, q0 = -rot * 0.6;
      for (let i = 0; i < Math.ceil(tot); i++) {
        const f = Math.min(1, tot - i), qa = q0 + (i * step * TAU) / n, qb = q0 + ((i + 1) * step * TAU) / n;
        const ax = Math.cos(qa) * r2, ay = Math.sin(qa) * r2, bx = Math.cos(qb) * r2, by = Math.sin(qb) * r2;
        const cut = sig ? 0.32 / 0.78 : 0; // with a sigil, the star's lines stop at the inner ring
        if (!cut) { ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); continue; }
        ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * Math.min(f, 0.5 - cut * 0.5), ay + (by - ay) * Math.min(f, 0.5 - cut * 0.5));
        if (f > 0.5 + cut * 0.5) { ctx.moveTo(ax + (bx - ax) * (0.5 + cut * 0.5), ay + (by - ay) * (0.5 + cut * 0.5)); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); }
      }
    }
    for (let i = 0; i < 24 && s1 >= 1; i++) { // ticks between the rings
      const q = rot + (i * TAU) / 24, r0 = R * 0.8, r1 = R * (i % 3 ? 0.84 : 0.88);
      ctx.moveTo(Math.cos(q) * r0, Math.sin(q) * r0); ctx.lineTo(Math.cos(q) * r1, Math.sin(q) * r1);
    }
  };
  const sigPath = () => { ctx.beginPath(); if (sig && sg > 0) sig(ctx, ss); };
  const stroke = (pth, w, c, al) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al * a; pth(); ctx.stroke(); };
  // a dark hairline under every bright stroke (1 px down on screen), then the deep body, the colour, the white-hot flare
  ctx.globalCompositeOperation = 'source-over'; ctx.translate(0, 1.2 / ISO);
  stroke(path, 2.6, ink, 0.5); if (sig) stroke(sigPath, 3.6, ink, 0.65 * sg);
  ctx.translate(0, -1.2 / ISO); ctx.globalCompositeOperation = 'lighter';
  stroke(path, R > 40 ? 5 : 3.5, dk, 0.55 + 0.3 * hotK);
  stroke(path, 1.4, col, 0.9);
  if (hotK > 0) stroke(path, 0.8, '#ffffff', hotK * 0.8);
  if (sig && sg > 0) { // the curse's own mark, the focal point: thicker, brightest
    stroke(sigPath, 5, dk, 0.7 * sg); stroke(sigPath, 2.2, col, sg); stroke(sigPath, 0.9, g.core || '#ffffff', (0.35 + 0.65 * hotK) * sg);
  }
  // runes popping in one by one round the band, the newest flaring white
  const nr = Math.max(6, Math.min(14, Math.round(R / 7))), shown = s4 * nr, rs = Math.max(2.2, R * 0.055);
  for (let i = 0; i < Math.floor(shown + 0.999); i++) {
    const f = Math.min(1, shown - i), q = rot * 0.7 + (i * TAU) / nr + 0.13, rx = Math.cos(q) * R * 0.92, ry = Math.sin(q) * R * 0.92;
    ctx.globalAlpha = a * f; ctx.strokeStyle = f < 1 ? '#ffffff' : g.runeCol || col; ctx.lineWidth = 1.1;
    ctx.beginPath(); runePath(ctx, (g.seed || 0) + i * 5, rx, ry, rs * (1 + (1 - f) * 0.8), q + Math.PI / 2); ctx.stroke();
  }
  ctx.restore();
  if (hotK > 0) { hot(ctx, px, py, R * 0.22 * (1 + hotK), g.core || '#ffffff', 0.45 * hotK * a); floorGlow(ctx, px, py, R * 1.4, col, 0.4 * hotK * a); }
  ctx.globalAlpha = 1;
}
/** a curse's glyph: inscribed fast, a pulse, a flare at ~0.55 s with motes, fading to a held ring at radius r */
export class Glyph {
  constructor(x, y, r, el, o = {}) {
    const C = o.col ? { glow: o.col, dark: deep(o.col, 0.55), core: mixHex(o.col, '#ffffff', 0.7) } : pal(el);
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 1.25, add: true, col: C.glow, dk: C.dark, core: C.core, sigil: o.sigil, n: o.n || [5, 7, 8][randi(0, 2)], seed: randi(0, 50), spin: rand(0.5, 0.9) * (Math.random() < 0.5 ? -1 : 1), flared: false });
    light(x, y, r * 1.5, 0.8, 4, this.col);
  }
  update(dt) {
    this.t += dt;
    if (!this.flared && this.t > 0.5) {
      this.flared = true;
      const n = fxN(Math.min(40, 10 + this.r * 8));
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), d = this.r * (Math.random() < 0.6 ? 1 : 0.78);
        spawn({ type: 'ember', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: 1, vz: rand(25, 70), life: rand(0.4, 0.8), size: rand(0.8, 1.6), ramp: [this.core, this.col, this.dk], add: true, seed: i });
      }
      if (this.sigil) for (let i = 0; i < fxN(8); i++) spawn({ type: 'ember', x: this.x + rand(-0.25, 0.25), y: this.y + rand(-0.25, 0.25), z: 2, vz: rand(40, 80), life: rand(0.5, 0.9), size: rand(1, 1.6), ramp: [this.core, this.col], add: true, seed: i * 3 });
      light(this.x, this.y, this.r * 2.2, 1.2, 6, this.col);
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y), R = this.r * R2PX;
    const a = Math.min(1, t / 0.05) * (t > this.dur - 0.4 ? (this.dur - t) / 0.4 : 1);
    const beat = 0.5 + 0.5 * Math.sin(t * 18);
    drawGlyph(ctx, px, py, R * (1 + 0.03 * pulse(K(t, 0.45, 0.8))), { on: K(t, 0, 0.5), a, rot: t * this.spin, col: this.col, dk: this.dk, core: this.core, n: this.n, seed: this.seed, sigil: this.sigil, hot: pulse(K(t, 0.46, 0.8), 0.2) + 0.12 * beat * K(t, 0.2, 0.45) });
  }
}

// ================================================================ A2 rift: a tear in the world
export class Rift {
  constructor(x, y, o = {}) {
    Object.assign(this, { x, y, t: 0, dur: o.dur || 0.6, h: o.h || 74, w: o.w || 20, z: o.z ?? 4, col: o.col || SHADOW.rim, add: false, wait: o.delay || 0 });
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
      spawn({ type: 'ember', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: rand(5, this.h), life: rand(0.3, 0.5), size: rand(0.7, 1.3), ramp: [c, mixHex(c, '#ffffff', 0.6)], add: true, seed: i,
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
      spawn({ type: 'spark', x: this.x, y: this.y, z: this.z + this.h * (1 - u), vx: side * rand(0.6, 1.8), vy: -side * rand(0.6, 1.8), vz: rand(-10, 60), g: 260, drag: 1, life: rand(0.25, 0.45), size: rand(0.8, 1.3), ramp: [mixHex(this.col, '#ffffff', 0.6), this.col, deep(this.col)], hot: mixHex(this.col, '#ffffff', 0.6), add: true });
    }
    if (!this.snapped && k > 0.82) { this.snapped = true; light(this.x, this.y, 3.2, 1.5, this.h / 2, mixHex(this.col, '#ffffff', 0.5)); }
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
    floorGlow(ctx, px, gy, 26 * (0.4 + o), this.col, 0.4 * o);
    glow(ctx, px, top + this.h / 2, this.h * 0.5, deep(this.col, 0.5), 0.4 * o);
    if (o > 0.02) {
      const L = this.edge(px, top, -1), Rr = this.edge(px, top, 1);
      const shape = () => { ctx.beginPath(); ctx.moveTo(L[0], L[1]); for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]); for (let i = Rr.length - 2; i >= 0; i -= 2) ctx.lineTo(Rr[i], Rr[i + 1]); ctx.closePath(); };
      ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.55; ctx.strokeStyle = '#020104'; ctx.lineWidth = 3.5; shape(); ctx.stroke(); // a dark outline: reads on any floor
      ctx.globalAlpha = 0.96; ctx.fillStyle = '#030206'; shape(); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.4; ctx.fillStyle = deep(this.col, 0.75); shape(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (const [u, v, s, ph] of this.stars) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.t * 9 + ph); ctx.fillRect(Math.round(px + v * this.w * o * 0.6), Math.round(top + this.h * u), s, s); }
      const lip = (pts, dx, c, w, al) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al; ctx.beginPath(); ctx.moveTo(pts[0] + dx, pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] + dx, pts[i + 1]); ctx.stroke(); };
      lip(L, -1.5, '#ff2a6a', 2, 0.75); lip(Rr, 1.5, '#2ae0ff', 2, 0.75); // the chromatic lips
      lip(L, 0, this.col, 4, 0.4); lip(Rr, 0, this.col, 4, 0.4);
      lip(L, 0, mixHex(this.col, '#ffffff', 0.75), 1, 0.9); lip(Rr, 0, mixHex(this.col, '#ffffff', 0.75), 1, 0.9);
    }
    if (k > 0.78) { // snapped shut: a flash line down the seam
      const f = 1 - K(k, 0.8, 1);
      streak(ctx, px, top + this.h / 2, this.h * 1.3 * (0.6 + f * 0.6), 1.2, mixHex(this.col, '#ffffff', 0.7), f, Math.PI / 2);
      streak(ctx, px, top + this.h / 2, this.h * 1.1, 0.9, this.col, f * 0.8);
      star(ctx, px, top + this.h / 2, 14 * f + 5, '#ffffff', f);
    }
    ctx.globalAlpha = 1;
  }
}
/** a rift at (x0, y0) as one leaves, and at (x1, y1) as one arrives */
export function riftPair(x0, y0, x1, y1, col, s = 1) {
  addFx(new Rift(x0, y0, { col, h: 74 * s, w: 20 * s, dur: 0.5 }));
  addFx(new Rift(x1, y1, { col, h: 74 * s, w: 20 * s, dur: 0.6, delay: 0.08 }));
}

// ================================================================ A3 lens: a black hole, its disc and the light bent round it
const DOP_HOT = '#e0fcff', DOP_NEAR = '#46dcff', DOP_FAR = '#e83ac4'; // the disc: blue-shifted where it comes at us, red-shifted where it goes
class Singularity {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 1.12, add: false, popped: false, z: 22, spin: Math.random() < 0.5 ? 1 : -1, tilt: rand(-0.14, 0.14) });
    const n = fxN(Math.min(80, 36 + r * 16));
    for (let i = 0; i < n; i++) {
      const p0 = { ang: rand(TAU), rad: r * rand(0.5, 1), w: rand(1.6, 2.6), wait: rand(0, 0.35) }, near = Math.random() < 0.5;
      spawn({ type: 'spark', x, y, z: this.z + rand(-3, 3), life: rand(0.55, 0.7), size: rand(1, 1.7), len: 18, stretch: 0.06, ramp: near ? [DOP_HOT, DOP_NEAR, deep(DOP_NEAR)] : [DOP_HOT, DOP_FAR, deep(DOP_FAR)], hot: DOP_HOT, add: true, drag: 0,
        upd: (p, dt) => {
          if (p0.wait > 0) { p0.wait -= dt; p.vx = p.vy = 0; p.life = Math.max(p.life, 0.3); return true; }
          p0.rad -= dt * (0.6 + 1.6 / Math.max(0.25, p0.rad)) * r * 0.45; p0.ang += this.spin * dt * p0.w * 1.6 / Math.max(0.2, p0.rad);
          if (p0.rad < 0.18) return false;
          const nx = x + Math.cos(p0.ang) * p0.rad, ny = y + Math.sin(p0.ang) * p0.rad;
          p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; p.vz = 0;
          return true;
        } });
    }
    light(x, y, r * 2, 0.9, 20, DOP_NEAR);
  }
  update(dt) {
    this.t += dt;
    if (!this.popped && this.t > 0.76) {
      this.popped = true;
      for (let i = 0; i < fxN(26); i++) {
        const a = rand(TAU), s = rand(3, 6) * Math.min(1, this.r / 1.6);
        spawn({ type: 'spark', x: this.x, y: this.y, z: this.z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-30, 60), g: 0, drag: 2.5, life: rand(0.25, 0.45), size: rand(1, 1.7), ramp: [DOP_HOT, i % 2 ? DOP_NEAR : DOP_FAR, '#1a1030'], hot: DOP_HOT, add: true });
      }
      light(this.x, this.y, this.r * 3, 1.8, 20, DOP_NEAR); flash(0.08); camera.shake(5);
      sfx('arcane', 0.8);
    }
    return this.t < this.dur;
  }
  /** the Doppler ramp across the disc (local x): blue-white where it comes at us, violet, then a dim magenta going away */
  dopGrad(ctx, R) {
    const g = ctx.createLinearGradient(-R * this.spin, 0, R * this.spin, 0);
    g.addColorStop(0, 'rgba(150,236,255,0.85)'); g.addColorStop(0.22, 'rgba(60,205,255,0.8)'); g.addColorStop(0.55, 'rgba(138,120,255,0.5)'); g.addColorStop(1, 'rgba(232,58,196,0.32)');
    return g;
  }
  /** the accretion disc seen nearly edge on (rings and bands foreshortened): its far half behind the hole or its near half over it */
  disc(ctx, rh, s, front, G0) {
    const bands = 5, rin = rh * 1.5, rout = rh * 4.4, w = ((rout - rin) / bands) * 1.05, t = this.t, sq = 0.27, q0 = front ? 0 : Math.PI;
    ctx.save(); ctx.rotate(this.tilt); ctx.scale(1, sq);
    ctx.lineCap = 'butt'; ctx.strokeStyle = G0;
    for (let b = 0; b < bands; b++) { // the bands, the inner ones hottest
      const rr = rin + ((b + 0.5) / bands) * (rout - rin);
      ctx.lineWidth = w; ctx.globalAlpha = (0.3 + 0.7 * (1 - b / bands)) * 0.8 * s;
      ctx.beginPath(); ctx.arc(0, 0, rr, q0, q0 + Math.PI); ctx.stroke();
      ctx.setLineDash([rr * 0.42, rr * 0.3]); ctx.lineDashOffset = -t * 70 * this.spin * (1.6 - b * 0.2); // streaks of gas flowing round
      ctx.lineWidth = w * 0.35; ctx.globalAlpha = 0.45 * s; ctx.beginPath(); ctx.arc(0, 0, rr - w * 0.2, q0, q0 + Math.PI); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.lineWidth = 1.6; ctx.globalAlpha = 0.75 * s; ctx.strokeStyle = DOP_HOT; // the white-hot inner edge (a pixel or two)
    ctx.beginPath(); ctx.arc(0, 0, rin, q0, q0 + Math.PI); ctx.stroke();
    ctx.restore();
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y, this.z), R = this.r * R2PX;
    const grow = easeOut(K(t, 0, 0.2)), collapse = easeIn3(K(t, 0.6, 0.76)), live = t < 0.76;
    if (live) {
      const s = grow * (1 - collapse * 0.85), rh = Math.max(1.5, Math.min(8.5, 4 + R * 0.06) * s);
      // the light bent round it: a lens over the floor and an Einstein ring that shoves what's behind it ~6-10 px
      lens(ctx, px, py, R * 0.8 * s, 0.3 * grow * (1 - collapse), 7);
      refractRing(ctx, px, py, rh * 4.6, 6 * s + 1, 0.2 * grow * (1 - collapse));
      ctx.globalCompositeOperation = 'source-over'; // a dark halo: the hole reads on the brightest floor
      glow(ctx, px, py, rh * 4, '#000000', 0.6 * s);
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, px, py, rh * 7, deep(DOP_NEAR, 0.6), 0.3 * s);
      ctx.save(); ctx.translate(px, py);
      const G0 = this.dopGrad(ctx, rh * 4.4);
      this.disc(ctx, rh, s, false, G0); // the far half, behind the hole
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#000000';
      ctx.beginPath(); ctx.arc(0, 0, rh, 0, TAU); ctx.fill(); // the event horizon
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = G0; ctx.lineCap = 'butt';
      // the far side of the disc seen bent up over the top of the hole, and a thin image of its underside below it
      for (const [rr, lw, al] of [[2.2, 2.6, 0.55], [1.8, 3.6, 1], [1.45, 1.4, 1]]) { ctx.lineWidth = lw; ctx.globalAlpha = al * s; ctx.beginPath(); ctx.ellipse(0, 0, rh * rr, rh * rr * 0.9, 0, Math.PI, TAU); ctx.stroke(); }
      ctx.lineWidth = 1; ctx.globalAlpha = 0.45 * s; ctx.beginPath(); ctx.ellipse(0, 0, rh * 1.4, rh * 1.15, 0, 0.2, Math.PI - 0.2); ctx.stroke();
      ctx.strokeStyle = DOP_HOT; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.45 * s; // the photon ring
      ctx.beginPath(); ctx.arc(0, 0, rh + 0.6, 0, TAU); ctx.stroke();
      this.disc(ctx, rh, s, true, G0); // the near half, over the hole
      ctx.restore();
    } else {
      const k = K(t, 0.76, this.dur), e = easeOut3(k);
      ring(ctx, px, py + this.z, (R * (0.25 + 0.75 * e)) / 0.87, DOP_NEAR, (1 - k) * 0.7);
      ring(ctx, px, py + this.z, (R * (0.2 + 0.6 * e)) / 0.87, DOP_FAR, (1 - k) * 0.5);
      star(ctx, px, py, 10 * (1 - k) + 3, DOP_HOT, (1 - k) * (k < 0.1 ? 1 : 0.55), t);
      glow(ctx, px, py, R * 0.45 * (1 - k), deep(DOP_NEAR, 0.4), 0.8 * (1 - k));
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A4 orbitrunes: rune seals circling the caster
const ORB = [[-0.3, 31, 1.15, 3], [0.36, 43, -0.8, 3]]; // [tilt, radius px, speed, runes]
function runePal(au) {
  const sk = au.buff && SKILLS[au.buff.id], nm = sk && sk.name;
  if (nm === 'Unholy Command') return { col: '#86ff4a', hot: '#eaffd8', trail: '#3aa018', ink: '#040a02' };
  if (au.el === 'shadow') return { col: SHADOW.rim, hot: SHADOW.hot, trail: '#1aa098', ink: SHADOW.ink };
  if (au.el === 'arcane') return { col: ARC.mag, hot: ARC.hot, trail: ARC.cyan, ink: '#0c0210' };
  const E = elem(au.el); return { col: E.glow, hot: E.core, trail: E.dark, ink: '#06040a' };
}
function orbitRunes(ctx, au, front) {
  const s = au.src, t = au.t, C = au._rc || (au._rc = runePal(au));
  const a = Math.min(1, t / 0.35) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
  if (a <= 0.01) return;
  const [px, gy] = P(s.x, s.y), cy = gy - 36;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ORB.forEach(([tilt, r, sp, nr], j) => {
    const c = Math.cos(tilt), sn = Math.sin(tilt), h0 = front ? 0 : Math.PI;
    const track = () => { ctx.beginPath(); ctx.ellipse(px, cy, r, r * 0.32, tilt, h0, h0 + Math.PI); };
    underline(ctx, track, 1, C.ink, 0.35 * a); // the orbit: this side of him, a hairline of light
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C.col; ctx.lineWidth = 1; ctx.globalAlpha = (front ? 0.5 : 0.3) * a; track(); ctx.stroke();
    for (let i = 0; i < nr; i++) {
      const q = t * sp + (i * TAU) / nr + j * 1.1, ex = Math.cos(q) * r, ey = Math.sin(q) * r * 0.32;
      if ((Math.sin(q) > 0) !== front) continue; // the near half in front of him, the far half behind
      const x = px + ex * c - ey * sn, y = cy + ex * sn + ey * c, life = 0.7 + 0.3 * Math.sin(t * 2.3 + i * 2 + j), dim = front ? 1 : 0.65;
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C.trail; // a comet tail along the orbit, thinning
      for (let m = 0; m < 3; m++) {
        const b0 = q - Math.sign(sp) * m * 0.22, b1 = b0 - Math.sign(sp) * 0.24;
        ctx.lineWidth = 3 - m; ctx.globalAlpha = 0.5 * (1 - m / 3) * a * life * dim;
        ctx.beginPath(); ctx.ellipse(px, cy, r, r * 0.32, tilt, Math.min(b0, b1), Math.max(b0, b1)); ctx.stroke();
      }
      // the seal: a dark disc so the rune reads, a ring round it, the rune in colour with a white-hot spine
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = C.ink; ctx.globalAlpha = 0.55 * a * dim;
      ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x, y, 15, C.col, 0.35 * a * life * dim);
      ctx.strokeStyle = C.col; ctx.lineWidth = 1; ctx.globalAlpha = 0.7 * a * dim;
      ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.stroke();
      const rr = Math.sin(t * 0.9 + i) * 0.25, rune = () => { ctx.beginPath(); runePath(ctx, j * 3 + i * 4, x, y, 5, rr); };
      ctx.strokeStyle = C.col; ctx.lineWidth = 2.2; ctx.globalAlpha = a * life * dim; rune(); ctx.stroke();
      ctx.strokeStyle = C.hot; ctx.lineWidth = 0.9; ctx.globalAlpha = a * life * (front ? 0.95 : 0.6); rune(); ctx.stroke();
    }
  });
  if (!front) { // a slow rune ring on the floor
    ctx.save(); ctx.translate(px, gy); ctx.scale(1, ISO);
    const rings = () => { ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.moveTo(31, 0); ctx.arc(0, 0, 31, 0, TAU); };
    const runes = () => { ctx.beginPath(); for (let i = 0; i < 12; i++) { const q = -t * 0.4 + (i * TAU) / 12; runePath(ctx, i * 7, Math.cos(q) * 35.5, Math.sin(q) * 35.5, 3, q + Math.PI / 2); } };
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = C.ink; ctx.lineWidth = 2.4; ctx.globalAlpha = 0.4 * a;
    ctx.translate(0, 1.2 / ISO); rings(); ctx.stroke(); runes(); ctx.stroke(); ctx.translate(0, -1.2 / ISO);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = C.col; ctx.globalAlpha = 0.5 * a; ctx.lineWidth = 1.4; rings(); ctx.stroke();
    ctx.globalAlpha = 0.85 * a; runes(); ctx.stroke();
    ctx.restore();
    floorGlow(ctx, px, gy, 46, C.col, 0.2 * a);
  }
  ctx.globalAlpha = 1;
}
/** a recast makes a second AuraFx on the same buff: only the newest draws */
function newest(au, key) { if (!au._born) { au._born = true; au.src[key] = au; } return au.src[key] === au; }
function companion(au, key, draw, tick) { // a 'top' layer part of an aura (the aura itself draws under the bodies)
  if (au[key]) return;
  au[key] = addFx({ add: true, update: (dt) => { const on = !(au.src.dead || !au.buff || au.buff.t <= 0 || au.gone); if (on && tick) tick(au, dt); return on; }, draw: (ctx) => draw(ctx, au) });
}

// ================================================================ A5 chromawave: a ring of glass light and flying shards
const SPEC = ['#ff5ad8', '#5ae8ff', '#fff0a0', '#9affc8', '#b48cff']; // the glints' spectral colours
class ChromaWave {
  constructor(x, y, r, dur, o = {}) {
    Object.assign(this, { x, y, r, rd: dur, dur: dur + 0.35, t: 0, add: false, z: o.z ?? 2, burst: o.burst ?? 1, a0: rand(TAU), refr: o.refr ?? true });
    const n = Math.max(2, fxN(Math.round(8 * this.burst)));
    this.shards = Array.from({ length: n }, (_, i) => {
      const a = this.a0 + (i / n) * TAU + rand(-0.3, 0.3), sz = rand(11, 18) * (0.6 + 0.4 * this.burst), nv = randi(3, 4), pts = [];
      for (let k = 0; k < nv; k++) { const q = (k / nv) * TAU + rand(-0.35, 0.35); pts.push(Math.cos(q) * sz * (k ? rand(0.4, 0.75) : 1), Math.sin(q) * sz * rand(0.3, 0.55)); } // long slivers
      return { a, d: 0.15, sp: (r / Math.max(0.2, dur)) * rand(0.5, 0.85), z: rand(16, 28), vz: rand(50, 120), rot: rand(TAU), vr: rand(-9, 9), pts, ph: rand(TAU), hue: i % SPEC.length, land: -1 };
    });
    light(x, y, r * 1.6, 1.2, 20, '#e6d0ff');
  }
  update(dt) {
    this.t += dt;
    for (const s of this.shards) {
      if (s.land >= 0) continue;
      s.d = Math.min(this.r * 0.92, s.d + s.sp * dt); s.z += s.vz * dt; s.vz -= 380 * dt; s.rot += s.vr * dt;
      if (s.z <= 0) { // it lands and shivers into chips
        s.z = 0; s.land = this.t;
        const gx = this.x + Math.cos(s.a) * s.d, gy = this.y + Math.sin(s.a) * s.d;
        for (let i = 0; i < 3; i++) { const q = rand(TAU), v = rand(0.4, 1.2); spawn({ type: 'flake', x: gx, y: gy, z: 1, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(20, 50), g: 220, drag: 1.5, life: rand(0.25, 0.45), size: rand(0.8, 1.4), long: 1.8, color: i ? '#cfe8ff' : SPEC[s.hue], rot: rand(TAU), vr: rand(-12, 12), add: true }); }
      }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, k = Math.min(1, t / this.rd), f = 1 - K(t, this.rd * 0.75, this.dur), [px, py] = P(this.x, this.y, this.z), R = this.r * R2PX * easeOut3(k);
    if (this.refr && k > 0.06 && k < 0.97 && R > 12) refractRing(ctx, px, py, R, 6, 0.07 * f); // the glass front bends the floor behind it
    if (R > 2) {
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#08040e'; ctx.lineWidth = 2; ctx.globalAlpha = 0.45 * f; // a dark hairline under it
      ctx.beginPath(); floorEllipse(ctx, px, py + 1.5, R); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ring(ctx, px, py, R / 0.87, deep('#c8d8ff', 0.4), 0.45 * f); // the soft body of the ring: cold glass light
      ctx.lineWidth = 1; // a thin spectral fringe: magenta outside, cyan inside
      ctx.strokeStyle = ARC.mag; ctx.globalAlpha = 0.65 * f; ctx.beginPath(); floorEllipse(ctx, px, py, R + 2.5); ctx.stroke();
      ctx.strokeStyle = ARC.cyan; ctx.globalAlpha = 0.65 * f; ctx.beginPath(); floorEllipse(ctx, px, py, Math.max(1, R - 2.5)); ctx.stroke();
      ctx.strokeStyle = '#f2f4ff'; ctx.lineWidth = 2.5; // the bright edge, glinting unevenly round
      for (let i = 0; i < 28; i++) {
        const q0 = (i / 28) * TAU, g = 0.5 + 0.5 * Math.max(0, noise1(i * 0.7 + t * 5, 3));
        ctx.globalAlpha = 0.95 * g * f; ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, q0, q0 + TAU / 28 + 0.01); ctx.stroke();
      }
      for (let i = 0; i < 4; i++) { const q = this.a0 + t * 1.6 + (i * TAU) / 4; star(ctx, px + Math.cos(q) * R, py + Math.sin(q) * R * ISO, 9 * f, SPEC[i], 0.8 * f, 0.3); }
    }
    if (t < 0.22) { // the heart: two frames of white, then a prism's spectral flare
      const sb = 1 - t / 0.22;
      star(ctx, px, py - 12, t < 0.035 ? 16 : 9 * sb + 3, '#ffffff', t < 0.035 ? 1 : sb * 0.7, this.a0);
      streak(ctx, px, py - 12, 60 * sb + 10, 0.8, ARC.mag, sb * 0.7); streak(ctx, px, py - 10, 46 * sb + 8, 0.7, ARC.cyan, sb * 0.6);
    }
    for (const s of this.shards) { // the glass: a faint body, one lit edge, a spectral glint when a facet turns to us
      const gx = this.x + Math.cos(s.a) * s.d, gy = this.y + Math.sin(s.a) * s.d, [sx, sy] = P(gx, gy), a = f * (s.land >= 0 ? 1 - K(t, s.land, s.land + 0.3) : 1);
      if (a <= 0.01) continue;
      if (s.z > 1) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000000'; ctx.globalAlpha = 0.3 * a * (1 - Math.min(1, s.z / 60)); ctx.beginPath(); ctx.ellipse(sx, sy, 5, 2.2, 0, 0, TAU); ctx.fill(); }
      const T = ctx.getTransform(), c = Math.cos(s.rot), sn = Math.sin(s.rot), p = s.pts, nv = p.length / 2;
      ctx.translate(sx, sy - s.z); ctx.transform(c, sn, -sn, c, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#d8ecff'; ctx.globalAlpha = 0.22 * a;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 1; i < nv; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#0a0814'; ctx.lineWidth = 1; ctx.globalAlpha = 0.4 * a; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 1;
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.9 * a; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke();
      ctx.strokeStyle = '#9ad8ff'; ctx.globalAlpha = 0.45 * a; ctx.beginPath(); ctx.moveTo(p[2], p[3]); for (let i = 2; i < nv; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      ctx.setTransform(T);
      const g = Math.pow(Math.max(0, Math.cos(s.rot * 2 + s.ph)), 6);
      if (g > 0.05) { const vx = sx + p[0] * c - p[1] * sn, vy = sy - s.z + p[0] * sn + p[1] * c; star(ctx, vx, vy, 4 + 9 * g, SPEC[(s.hue + ((t * 4) | 0)) % SPEC.length], g * a, 0.4); }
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
    const sw = Math.sin(this.t * 11 + this.ph) * 6 + Math.sin(this.t * 4.3 + this.ph * 2) * 3; // the sinuous tail
    this.rib.push(isoX(this.x, this.y) + sw, isoY(this.x, this.y) - this.z);
    if (Math.random() < dt * 20) spawn({ type: 'ember', x: this.x, y: this.y, z: this.z, vz: rand(-5, 10), life: rand(0.2, 0.4), size: 0.8, ramp: [this.col, deep(this.col)], add: true });
    return true;
  }
  draw(ctx) {
    if (this.pop > 0) {
      const k = 1 - this.pop / 0.25, [hx, hy] = P(this.hero.x, this.hero.y, 38);
      ring(ctx, hx, hy, 6 + 16 * k, this.col, 1 - k, 0.8); glow(ctx, hx, hy, 16 * (1 - k), this.col, 0.8 * (1 - k));
      ctx.globalAlpha = 1;
      return;
    }
    const a = Math.min(1, this.t / 0.15);
    this.rib.draw(ctx, [[deep(this.col, 0.45), 11, 0.45 * a], [this.col, 5, 0.8 * a], [mixHex(this.col, '#ffffff', 0.7), 1.6, 0.85 * a]]);
    const p = this.rib.p;
    if (p.length >= 2) { glow(ctx, p[0], p[1], 16, this.col, 0.8 * a); hot(ctx, p[0], p[1], 5, mixHex(this.col, '#ffffff', 0.6), a); }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const p = this.rib.p; if (this.pop <= 0 && p.length >= 2) hot(ctx, p[0], p[1], 2.5, '#ffffff', Math.min(1, this.t / 0.15)); ctx.globalAlpha = 1; }
}
function soulsOnDeath(tgt, src, info) {
  const hero = src && (src.isPlayer ? src : src.owner && src.owner.isPlayer ? src.owner : null);
  if (!hero || !(info.el === 'shadow' || hero.classId === 'necromancer' || hero.classId === 'death_knight')) return false;
  const now = G.time || 0;
  if (now - wispT > 0.25) { wispT = now; wispN = 0; } // at most 4 bodies give up souls a quarter second
  if (wisps >= (G.touch ? 4 : 8) || wispN++ >= 4) return false;
  const col = hero.classId === 'death_knight' && info.el !== 'shadow' ? '#8ad4ff' : '#62f0d4'; // a cold soul-light: teal, the Death Knight's frost blue
  const n = tgt.rank && tgt.rank !== 'normal' ? 2 : 1;
  for (let i = 0; i < n; i++) addFx(new Wisp(tgt.x + rand(-0.2, 0.2), tgt.y + rand(-0.2, 0.2), hero, col));
  return false;
}

// ================================================================ A7 tendrils: void tentacles out of cracks in the floor
class Crack { // a jagged crack in the floor with light seeping out of it, under a tendril's root
  constructor(x, y, wait, dur, C) {
    Object.assign(this, { x, y, t: -wait, dur, C, add: false });
    const nb = randi(3, 5);
    this.br = Array.from({ length: nb }, (_, i) => {
      const q = (i / nb) * TAU + rand(-0.4, 0.4), L = rand(9, 18), pts = [0, 0];
      let x0 = 0, y0 = 0;
      for (let k = 1; k <= 4; k++) { const qq = q + rand(-0.5, 0.5); x0 += Math.cos(qq) * L / 4; y0 += Math.sin(qq) * L / 4 * ISO; pts.push(Math.round(x0), Math.round(y0)); }
      return pts;
    });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    if (this.t < 0) return;
    const [px, py] = P(this.x, this.y), open = easeOut(K(this.t, 0, 0.12)), fade = 1 - K(this.t, this.dur - 0.6, this.dur), seep = (1 - K(this.t, 0.3, 1.4) * 0.7) * fade;
    const path = () => { ctx.beginPath(); for (const p of this.br) { ctx.moveTo(px, py); for (let k = 1; k <= Math.ceil(4 * open); k++) ctx.lineTo(px + p[k * 2], py + p[k * 2 + 1]); } };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#020304'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.85 * fade; path(); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.C.rim; ctx.lineWidth = 1; ctx.globalAlpha = 0.75 * seep; path(); ctx.stroke();
    floorGlow(ctx, px, py, 14, this.C.rim, 0.25 * seep);
    ctx.globalAlpha = 1;
  }
}
const TN = 14; // spine points
class Tendrils {
  constructor(x, y, r, o = {}) {
    const n = o.n || Math.round(Math.min(11, 6 + r * 1.5));
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 1.1, add: false, grab: o.grab ?? 0.38, hold: o.hold || 0, C: o.C || SHADOW, L: new Float32Array((TN + 1) * 2), R: new Float32Array((TN + 1) * 2), S: new Float32Array((TN + 1) * 2) });
    this.ts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.25, 0.25), d = r * rand(0.6, 0.95);
      return { a, d, h: rand(40, 58) * Math.min(1.3, 0.7 + r * 0.2), curl: rand(0.7, 1.4) * (Math.random() < 0.5 ? -1 : 1), wait: rand(0, 0.12), ph: rand(TAU), w: rand(8.5, 11), sd: rand(100) };
    });
    for (const T of this.ts) {
      const bx = x + Math.cos(T.a) * T.d, by = y + Math.sin(T.a) * T.d;
      addFx(new Crack(bx, by, T.wait, this.dur + this.hold + 0.9, this.C), 'ground');
      for (let i = 0; i < 2; i++) spawn({ type: 'puff', x: bx, y: by, z: 2, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 20), life: rand(0.6, 1), size: rand(5, 8), size1: 13, v: randi(0, 3), ramp: ['#000000', '#020304', '#060809'], alpha: 0.7, rot: rand(TAU) });
    }
    light(x, y, r * 1.6, 0.7, 10, this.C.rim);
  }
  update(dt) { this.t += dt; return this.t < this.dur + this.hold; }
  spine(T, t) { // up out of the floor, leaning and rippling (two sways), curling, then reaching in to the centre and sinking
    const [gx, gy] = P(this.x + Math.cos(T.a) * T.d, this.y + Math.sin(T.a) * T.d), [cx, cy] = P(this.x, this.y), S = this.S;
    const u = Math.max(0, t - T.wait), rise = easeOut3(K(u, 0, 0.2)), grab = easeOut(K(u, this.grab, this.grab + 0.25)), sink = K(u, this.dur - 0.35 + this.hold, this.dur + this.hold);
    const H = T.h * rise * (1 - sink), ix = (cx - gx) * 0.75 * grab, iy = (cy - gy) * 0.75 * grab;
    for (let i = 0; i <= TN; i++) {
      const s = i / TN, sway = noise1(u * 1.3 + s * 1.1, T.sd) * 8 * s + Math.sin(u * 10 + T.ph + s * 7) * 2.4 * s * s, hook = T.curl * Math.pow(s, 2.2) * 15 * (1 - grab * 0.6);
      S[i * 2] = gx + ix * s * s + sway + hook; S[i * 2 + 1] = gy + iy * s * s - H * Math.sin(s * Math.PI * (0.5 + 0.18 * grab)) * (1 - 0.3 * s * grab) - s * H * 0.15;
    }
    return H;
  }
  draw(ctx) {
    const { S, L, R, C } = this;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const T of this.ts) {
      if (this.spine(T, this.t) < 1) continue;
      const lit = new Array(TN + 1);
      for (let i = 0; i <= TN; i++) { // the outline: 10 px at the root (a little flared) to 1 px at the tip
        const i0 = Math.max(0, i - 1), i1 = Math.min(TN, i + 1), dx = S[i1 * 2] - S[i0 * 2], dy = S[i1 * 2 + 1] - S[i0 * 2 + 1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
        const s = i / TN, hw = (1 + (T.w - 1) * Math.pow(1 - s, 0.9) * (1 + 0.35 * Math.pow(1 - s, 5))) / 2;
        L[i * 2] = S[i * 2] + nx * hw; L[i * 2 + 1] = S[i * 2 + 1] + ny * hw; R[i * 2] = S[i * 2] - nx * hw; R[i * 2 + 1] = S[i * 2 + 1] - ny * hw;
        lit[i] = nx + ny < 0; // the side facing the light (up and left)
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.97; ctx.fillStyle = C.ink;
      ctx.beginPath(); ctx.moveTo(L[0], L[1]); for (let i = 1; i <= TN; i++) ctx.lineTo(L[i * 2], L[i * 2 + 1]); for (let i = TN; i >= 0; i--) ctx.lineTo(R[i * 2], R[i * 2 + 1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = C.deep; ctx.lineWidth = 1; ctx.globalAlpha = 0.5; // a dull sheen down the middle: it has volume
      ctx.beginPath(); for (let i = 1; i < TN - 2; i++) { const j = i * 2, k = (lit[i] ? 0.45 : -0.45); const x = S[j] + (L[j] - S[j]) * k, y = S[j + 1] + (L[j + 1] - S[j + 1]) * k; i > 1 ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C.rim; // the rim light on its lit edge, tapering
      for (let i = 0; i < TN; i++) {
        const E0 = lit[i] ? L : R, E1 = lit[i + 1] ? L : R, s = i / TN;
        ctx.lineWidth = Math.max(0.6, 1.8 * (1 - s)); ctx.globalAlpha = 0.9 - 0.25 * s;
        ctx.beginPath(); ctx.moveTo(E0[i * 2], E0[i * 2 + 1]); ctx.lineTo(E1[i * 2 + 2], E1[i * 2 + 3]); ctx.stroke();
      }
      hot(ctx, S[TN * 2], S[TN * 2 + 1], 3, C.hot, 0.75);
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A8 inkwave: a nova of darkness
class InkWave {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 0.95, add: false, C: o.C || SHADOW, feathers: o.feathers, emit: 0 });
    const nb = fxN(44);
    this.blobs = Array.from({ length: nb }, (_, i) => ({ a: (i / nb) * TAU + rand(-0.06, 0.06), off: rand(0, 1), s: rand(0.75, 1.3), v: randi(0, 3), rot: rand(TAU), sd: rand(50) }));
    if (this.feathers) for (let i = 0; i < fxN(14); i++) { const a = rand(TAU), s = rand(1.5, 4); spawn({ type: 'flake', x, y, z: rand(10, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(20, 60), g: 30, drag: 1.4, life: rand(0.8, 1.3), size: rand(2, 3), long: 2.4, color: '#0a0c10', rot: rand(TAU), vr: rand(-6, 6) }); }
    light(x, y, r * 1.4, 0.6, 10, this.C.rim);
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.dur);
    if (k < 1) { // ink lifting off the front as it passes
      this.emit += dt * fxN(64);
      const Rf = this.r * easeOut3(k);
      for (; this.emit >= 1; this.emit--) {
        const a = rand(TAU), d = Rf * rand(0.78, 1);
        spawn({ type: 'puff', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: rand(0, 4), vx: Math.cos(a) * 0.3, vy: Math.sin(a) * 0.3, vz: rand(16, 38), drag: 0.8, life: rand(0.7, 1.3), size: rand(3, 5), size1: rand(9, 14), v: randi(0, 3), rot: rand(TAU), ramp: ['#000000', '#020304', '#050607'], alpha: 0.75 });
      }
    }
    return this.t < this.dur + 0.5;
  }
  draw(ctx) {
    const t = this.t, k = Math.min(1, t / this.dur), fade = 1 - K(t, this.dur, this.dur + 0.5), [px, py] = P(this.x, this.y), R = this.r * R2PX * easeOut3(k), band = 0.3 * R, lift = K(t, this.dur * 0.85, this.dur + 0.5);
    if (R < 2) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.3 * fade; ctx.fillStyle = '#000000'; // the wake: the floor stays a shade darker
    ctx.beginPath(); floorEllipse(ctx, px, py, R * 0.9); ctx.fill();
    for (const b of this.blobs) { // the front: a turbulent band of black ink puffs, ~0.3 R deep (a dense black core, a lumpy puff over it)
      const n = noise1(b.a * 3 + t * 2.2, b.sd), rr = R - band * (0.1 + 0.8 * b.off) + n * band * 0.22, sz = band * 0.62 * b.s * (0.85 + 0.3 * n) + 3;
      const x = px + Math.cos(b.a) * rr, y = py + Math.sin(b.a) * rr * ISO - sz * 0.3 - lift * 18 * (1 - b.off), al = fade * (1 - 0.3 * b.off) * (1 - lift * 0.6);
      hot(ctx, x, y, sz * 0.95, '#000000', 0.5 * al);
      ctx.globalAlpha = 0.85 * al;
      const T = ctx.getTransform(), c = Math.cos(b.rot + t * 0.8), s = Math.sin(b.rot + t * 0.8);
      ctx.transform(c, s, -s, c, x, y); ctx.drawImage(puffSprite('#000000', b.v), -sz, -sz * 0.8, sz * 2, sz * 1.6); ctx.setTransform(T);
    }
    // a thin, broken rim of cold light on the leading edge, a dark hairline under it
    ctx.strokeStyle = '#000000'; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 * fade * (1 - lift);
    ctx.beginPath(); floorEllipse(ctx, px, py + 1.2, R); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.C.rim; ctx.lineWidth = 1.2;
    for (let i = 0; i < 32; i++) {
      const q0 = (i / 32) * TAU, g = 0.25 + 0.75 * Math.max(0, noise1(i * 0.55 + t * 3, 11));
      ctx.globalAlpha = 0.9 * g * fade * (1 - lift * 0.8); ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, q0, q0 + TAU / 32 + 0.01); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A9 hexshield: a dome of hex cells, skinned by its element
const HEX = (() => { // hex cell centres in a unit disc (the dome seen face on)
  const out = [], s = 0.135;
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
    const x = (i + (j & 1) * 0.5) * s * Math.sqrt(3), y = j * s * 1.5;
    if (x * x + y * y < 1.02) out.push([x, y, Math.hypot(x, y), (i * 7 + j * 13) & 15]);
  }
  return out;
})();
const HEXR = 0.135 * 0.97; // a cell's corner radius in the disc
const DOMES = { // per skill: the dome's skin
  shadow: { col: SHADOW.rim, hot: SHADOW.hot, ink: SHADOW.ink, veil: 0.22 },
  runic: { col: '#5fd8ff', hot: '#e0f8ff', ink: '#020810', veil: 0.18, runes: true },
  arcane: { col: ARC.mag, alt: ARC.cyan, hot: ARC.hot, ink: '#0a0210', veil: 0.08 },
  ice: { col: '#8ad8ff', hot: '#f0fcff', ink: '#04121c', veil: 0.06, facet: true, frost: '#d8f6ff' },
  fire: { col: '#ff9a30', hot: '#fff0c0', ink: '#1a0602', veil: 0.05, scale: true, heat: '#ff6a10' },
  holy: { col: '#ffd860', hot: '#fffbe0', ink: '#1a1002', veil: 0.04, rays: true },
  storm: { col: '#a8d0ff', hot: '#ffffff', ink: '#060a18', veil: 0.04, wind: true },
};
/** a point of the dome from the face-on disc: a sphere's foreshortening (cells thin out towards the rim) */
function domePt(D, hx, hy) {
  let r = Math.hypot(hx, hy);
  if (r > 1) { hx /= r; hy /= r; r = 1; }
  const k = r > 1e-4 ? Math.sin(r * Math.PI / 2) / r : Math.PI / 2;
  return [D.px + hx * k * D.rx, D.cy + hy * k * (hy < 0 ? D.su : D.sd)];
}
function domeOf(s) {
  const [px, gy] = P(s.x, s.y), rx = 38, H = 68, cy = gy - H * 0.12;
  return { px, gy, rx, cy, su: H * 0.88, sd: H * 0.12 + rx * ISO, H };
}
function silhouette(ctx, D, f = 1) { ctx.beginPath(); ctx.ellipse(D.px, D.cy, D.rx * f, D.su * f, 0, Math.PI, TAU); ctx.ellipse(D.px, D.cy, D.rx * f, D.sd * f, 0, 0, Math.PI); }
function hexDome(ctx, au) {
  const s = au.src, t = au.t, Sk = au._skin || DOMES.shadow;
  const a = Math.min(1, t / 0.3) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
  if (a <= 0.01) return;
  const D = domeOf(s), hits = s._hexHits || [], now = au.t, rise = easeOut3(Math.min(1, t / 0.3));
  const col = Sk.col;
  // the shell: a faint veil, then the rim far brighter than the middle (fresnel), as strokes stepping in from the edge
  if (Sk.veil) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Sk.veil * a; ctx.fillStyle = Sk.ink; silhouette(ctx, D); ctx.fill(); }
  ctx.globalCompositeOperation = 'lighter';
  if (Sk.heat) { ctx.globalAlpha = 0.07 * a; ctx.fillStyle = Sk.heat; silhouette(ctx, D); ctx.fill(); }
  for (const [f, w, al] of [[0.95, 5, 0.14], [0.88, 7, 0.07], [0.985, 2.5, 0.32]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = al * a; silhouette(ctx, D, f); ctx.stroke(); }
  // the cells: only towards the rim, squeezed by the sphere, flaring where a blow lands
  ctx.lineJoin = 'round'; ctx.lineWidth = 1;
  for (const [hx, hy, r, n] of HEX) {
    const rim = sstep(0.5, 0.95, r) * rise;
    let fl = 0, white = false;
    for (const hb of hits) { const age = now - hb.t; if (age < 0 || age > 0.45) continue; const d = Math.hypot(hx - hb.x, hy - hb.y); if (d < 0.5) { fl += (1 - age / 0.45) * (1 - d / 0.5) * 1.6; if (age < 0.05 && d < 0.25) white = true; } }
    const al = Math.min(1, rim * (0.55 + 0.15 * Math.sin(t * 2.6 + n)) + fl);
    if (al < 0.04) continue;
    const c = Sk.alt ? (Math.sin(Math.atan2(hy, hx) + t * 0.8) > 0 ? col : Sk.alt) : col;
    const cell = () => {
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) { const q = (k * TAU) / 6 + Math.PI / 6, [X, Y] = domePt(D, hx + Math.cos(q) * HEXR, hy + Math.sin(q) * HEXR); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    };
    if (Sk.scale) { // the wyrm's scales: overlapping arcs
      const [X0, Y0] = domePt(D, hx - HEXR * 0.9, hy), [X1, Y1] = domePt(D, hx + HEXR * 0.9, hy), [Xb, Yb] = domePt(D, hx, hy + HEXR * 1.15);
      ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.quadraticCurveTo((X0 + X1) / 2 + (Xb - (X0 + X1) / 2) * 2, Yb + (Yb - (Y0 + Y1) / 2), X1, Y1);
    } else cell();
    ctx.strokeStyle = white ? '#ffffff' : fl > 0.6 ? Sk.hot : c; ctx.globalAlpha = al * a; ctx.stroke();
    if (fl > 0.15) { ctx.fillStyle = white ? Sk.hot : c; ctx.globalAlpha = Math.min(0.45, fl * 0.3) * a; if (Sk.scale) cell(); ctx.fill(); }
    if (Sk.facet && (n & 1) && rim > 0.2) { // ice: each cell split into crystal facets, a few glinting
      const [X, Y] = domePt(D, hx, hy);
      ctx.beginPath(); for (let k = 0; k < 3; k++) { const q = (k * TAU) / 3 + Math.PI / 6 + (n & 2 ? Math.PI / 3 : 0), [Xv, Yv] = domePt(D, hx + Math.cos(q) * HEXR, hy + Math.sin(q) * HEXR); ctx.moveTo(X, Y); ctx.lineTo(Xv, Yv); }
      ctx.globalAlpha = al * 0.6 * a; ctx.stroke();
      if (((n + ((t * 3) | 0)) & 15) === 0) star(ctx, X, Y, 6, Sk.frost, 0.8 * a * rim, 0.2);
    }
    if (Sk.runes && n % 5 === 0 && rim > 0.4) { const [X, Y] = domePt(D, hx, hy); ctx.beginPath(); runePath(ctx, n, X, Y, 2.4, 0); ctx.globalAlpha = al * 0.9 * a; ctx.strokeStyle = Sk.hot; ctx.stroke(); }
  }
  // the outline and a specular arc at its upper left
  ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85 * a; ctx.beginPath(); ctx.ellipse(D.px, D.cy, D.rx, D.su, 0, Math.PI, TAU); ctx.stroke();
  ctx.strokeStyle = Sk.hot; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6 * a; ctx.beginPath(); ctx.ellipse(D.px, D.cy, D.rx - 4, D.su - 4, 0, Math.PI * 1.12, Math.PI * 1.42); ctx.stroke();
  glow(ctx, D.px - D.rx * 0.45, D.cy - D.su * 0.55, 9, Sk.hot, 0.25 * a);
  ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.7 * a; // its foot on the floor, the near half (in front of him)
  ctx.beginPath(); ctx.ellipse(D.px, D.gy, D.rx, D.rx * ISO, 0, 0.1, Math.PI - 0.1); ctx.stroke();
  if (Sk.facet) { // icicles standing round its foot
    for (let i = 0; i < 7; i++) {
      const q = 0.25 + (i / 6) * (Math.PI - 0.5), x = D.px + Math.cos(q) * D.rx, y = D.gy + Math.sin(q) * D.rx * ISO, h = (8 + ((i * 5) % 7)) * rise, w = 2.5;
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#bfeaff'; ctx.globalAlpha = 0.5 * a;
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + (i & 1 ? 1 : -1), y - h); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.globalAlpha = 0.7 * a; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + (i & 1 ? 1 : -1), y - h); ctx.stroke();
    }
  }
  if (Sk.rays) for (let i = 0; i < 4; i++) { const x = D.px + (i - 1.5) * 9, f = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7); streak(ctx, x, D.cy - D.su - 10, 34, 0.9, col, 0.35 * f * a, Math.PI / 2); }
  if (Sk.wind) { // gusts curling round it at three heights
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const z = D.H * (0.2 + i * 0.25), w = D.rx * Math.sqrt(1 - Math.pow(z / D.H, 2)) + 3, q = t * (2.4 + i * 0.5) + i * 2.1;
      for (let m = 0; m < 4; m++) { ctx.strokeStyle = m ? col : Sk.hot; ctx.lineWidth = 2 - m * 0.4; ctx.globalAlpha = (0.6 - m * 0.12) * a; ctx.beginPath(); ctx.ellipse(D.px, D.gy - z, w, w * 0.3, 0, q - m * 0.3, q - m * 0.3 + 0.35); ctx.stroke(); }
    }
  }
  for (const hb of hits) { // a ripple running over the shell from where he was struck
    const age = now - hb.t; if (age < 0 || age > 0.45) continue;
    const k = age / 0.45, rr = 0.08 + 0.5 * easeOut(k);
    ctx.beginPath(); for (let i = 0; i <= 16; i++) { const q = (i * TAU) / 16, [X, Y] = domePt(D, hb.x + Math.cos(q) * rr, hb.y + Math.sin(q) * rr); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.strokeStyle = Sk.hot; ctx.lineWidth = 1.4; ctx.globalAlpha = (1 - k) * a; ctx.stroke();
    const [X, Y] = domePt(D, hb.x, hb.y); hot(ctx, X, Y, 7 * (1 - k), col, 0.8 * (1 - k) * a);
  }
  ctx.globalAlpha = 1;
}
function domeTick(au, dt) { // the skins' particles: flames licking up the fire dome's foot, frost, motes of holy light
  const Sk = au._skin, s = au.src;
  if (!Sk || !(Sk.heat || Sk.facet || Sk.rays) || Math.random() > dt * (Sk.heat ? 16 : 5)) return;
  const q = rand(TAU), x = s.x + Math.cos(q) * 0.72, y = s.y + Math.sin(q) * 0.72;
  if (Sk.heat) spawn({ type: 'tongue', x, y, z: 0, vz: rand(10, 24), life: rand(0.3, 0.45), size: rand(2.5, 4), size1: 1, v: randi(0, 2), ramp: ['#fff0b0', '#ffb030', '#ff5a10', '#801808'], add: true, seed: q });
  else if (Sk.facet) spawn({ type: 'flake', x, y, z: rand(10, 60), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: rand(-8, 4), life: rand(0.8, 1.2), size: rand(0.9, 1.5), color: '#e8faff', rot: rand(TAU), vr: rand(-4, 4), alpha: 0.85 });
  else spawn({ type: 'ember', x, y, z: rand(4, 40), vz: rand(20, 40), life: rand(0.6, 1), size: rand(0.8, 1.2), ramp: ['#fffbe0', '#ffd860', '#a07000'], add: true, seed: q });
}
function hexHit(src, tgt) {
  if (!tgt || !tgt._hexAu || tgt._hexAu.gone || !(tgt._hexAu.buff?.t > 0)) return;
  const a = src && src !== tgt ? Math.atan2((isoY(src.x, src.y) - 30) - (isoY(tgt.x, tgt.y) - 30), isoX(src.x, src.y) - isoX(tgt.x, tgt.y)) : rand(TAU);
  const hits = tgt._hexHits || (tgt._hexHits = []);
  hits.push({ x: Math.cos(a) * 0.8, y: Math.sin(a) * 0.8, t: tgt._hexAu.t }); // (the aura's own clock)
  if (hits.length > 6) hits.shift();
}

// ================================================================ A10 dissolve: a pixel-dither erosion into motes or ash
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
let bayer = null, scratch = null, maskC = null, edgeC = null, pats = null, dissolving = 0;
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
    Object.assign(this, { x: c.x, y: c.y, img, w, h, ax, z, flip: c.flip, ash, t: 0, dur: ash ? 0.9 : 0.75, add: false, col: ash ? '#ff7a20' : ARC.mag, alt: ash ? '#ffd080' : ARC.cyan });
    dissolving++;
    light(c.x, c.y, 2, 0.9, h * 0.5, this.col);
  }
  update(dt) {
    this.t += dt;
    const k = this.t / this.dur, front = this.z + this.h * (1 - (k * 1.3 - 0.15)) - this.h * 0.05; // the eroding edge, height above the floor (px)
    if (front > this.z && Math.random() < dt * (this.ash ? 50 : 55)) {
      const ox = rand(-0.5, 0.5) * this.w * 0.6, d = ox / (2 * HW);
      if (this.ash) spawn({ type: 'flake', x: this.x + d, y: this.y - d, z: front, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-10, 20), g: 40, drag: 1, life: rand(0.6, 1.1), size: rand(1.2, 2.2), color: Math.random() < 0.3 ? '#ff8030' : '#2a221e', rot: rand(TAU), vr: rand(-6, 6) });
      else spawn({ type: 'ember', x: this.x + d, y: this.y - d, z: front, vz: rand(25, 55), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), life: rand(0.4, 0.8), size: rand(0.7, 1.2), ramp: [ARC.hot, Math.random() < 0.5 ? ARC.mag : ARC.cyan, ARC.deep], add: true, seed: this.t * 99 });
    }
    if (this.t >= this.dur) { dissolving--; return false; }
    return true;
  }
  draw(ctx) {
    const k = clamp(this.t / this.dur, 0, 1), W = Math.ceil(this.w), H = Math.ceil(this.h);
    if (!this.img || W < 2 || H < 2) return;
    if (!scratch || scratch.width < W || scratch.height < H) {
      const cw = Math.max(W, scratch?.width || 0, 64), ch = Math.max(H, scratch?.height || 0, 64);
      scratch = makeCanvas(cw, ch); maskC = makeCanvas(cw, ch); edgeC = makeCanvas(cw, ch);
      const m = maskC.getContext('2d'); pats = bayerMasks().map((c) => m.createPattern(c, 'repeat'));
    }
    const sx = scratch.getContext('2d'), mx = maskC.getContext('2d'), ex = edgeC.getContext('2d');
    sx.globalCompositeOperation = 'copy'; sx.globalAlpha = 1;
    if (this.flip) { sx.setTransform(-1, 0, 0, 1, W, 0); sx.drawImage(this.img, 0, 0, W, H); sx.setTransform(1, 0, 0, 1, 0, 0); } else sx.drawImage(this.img, 0, 0, W, H);
    if (this.ash) { sx.globalCompositeOperation = 'source-atop'; sx.globalAlpha = 0.3 + 0.5 * k; sx.fillStyle = '#1a120e'; sx.fillRect(0, 0, W, H); } // charring as it goes
    // the mask: gone above the front, a deep band of dither levels below it, solid under that
    mx.globalCompositeOperation = 'copy'; mx.fillStyle = 'rgba(0,0,0,0)'; mx.fillRect(0, 0, W, H);
    mx.globalCompositeOperation = 'source-over';
    const front = H * (k * 1.3 - 0.15), band = H * 0.34;
    for (let L = 1; L <= 16; L++) {
      const y0 = Math.max(0, front + ((L - 1) / 16) * band), y1 = Math.min(H, front + (L / 16) * band);
      if (y1 <= y0) continue;
      mx.fillStyle = pats[17 - L]; mx.fillRect(0, y0, W, y1 - y0);
    }
    if (front + band < H) { mx.fillStyle = '#fff'; mx.fillRect(0, Math.max(0, front + band), W, H - Math.max(0, front + band)); }
    sx.globalCompositeOperation = 'destination-in'; sx.globalAlpha = 1; sx.drawImage(maskC, 0, 0);
    sx.globalCompositeOperation = 'source-over';
    // the glow: only the cells on the eroding edge, white-hot at the front, magenta (embers) down the band
    const e0 = Math.max(0, front), e1 = Math.min(H, front + band * 0.45);
    if (e1 > e0 + 1) {
      ex.globalCompositeOperation = 'copy'; ex.drawImage(scratch, 0, 0);
      ex.globalCompositeOperation = 'source-in';
      const gr = ex.createLinearGradient(0, e0, 0, e1);
      gr.addColorStop(0, this.ash ? 'rgba(255,220,150,1)' : 'rgba(255,230,250,1)'); gr.addColorStop(0.25, this.ash ? 'rgba(255,122,32,0.95)' : 'rgba(255,70,210,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ex.fillStyle = gr; ex.fillRect(0, 0, W, H);
      ex.globalCompositeOperation = 'source-over';
    }
    const [px, py] = P(this.x, this.y), dx = Math.round(px - this.w * this.ax), dy = Math.round(py - this.h - this.z);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(scratch, 0, 0, W, H, dx, dy, this.w, this.h);
    if (e1 > e0 + 1) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(edgeC, 0, 0, W, H, dx, dy, this.w, this.h); glow(ctx, px, dy + e0 + 2, this.w * 0.22, this.col, 0.25 * (1 - k)); }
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
const glyphCurse = (el, sigil, col) => ({ curse(x, y, r, E, p) { addFx(new Glyph(x, y, r, el, { sigil, col }), 'ground'); return true; } });
const shadowBlink = { blink(p, x0, y0, x1, y1) { riftPair(x0, y0, x1, y1, SHADOW.rim); sfx('shadow', 0.5); return true; } };
const runesAura = { auraDraw(ctx, au) { if (!newest(au, '_runesAu')) return true; companion(au, '_front', (c, a) => au.src._runesAu === a && orbitRunes(c, a, true)); orbitRunes(ctx, au, false); return true; } };
const hexAura = (skin) => ({
  auraDraw(ctx, au) {
    if (!newest(au, '_hexAu')) return true;
    au._skin = DOMES[skin];
    companion(au, '_dome', (c, a) => au.src._hexAu === a && hexDome(c, a), domeTick);
    const D = domeOf(au.src), col = au._skin.col, a = Math.min(1, au.t / 0.3) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, D.px, D.gy, D.rx * 1.1, col, 0.3 * a); // its foot on the floor, under him
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.55 * a; ctx.beginPath(); ctx.ellipse(D.px, D.gy, D.rx, D.rx * ISO, 0, Math.PI, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    return true;
  },
});
const inkCurse = { curse(x, y, r, E, p) { addFx(new InkWave(x, y, r)); sfx('shadow', 0.7); return true; } };
const tendrilNova = { nova(nw) { addFx(new Tendrils(nw.x, nw.y, nw.r), 'top'); light(nw.x, nw.y, nw.r * 1.5, 1, 10, SHADOW.rim); sfx('shadow'); return true; } };
const DOOM = '#5cffb0';

const skill = {
  'Amplify Damage': glyphCurse('shadow', 'amp', '#ff3d6e'), Decrepify: glyphCurse('shadow', 'decrep', '#c8c24a'), 'Life Tap': glyphCurse('blood', 'tap', '#ff2a3a'),
  Conviction: glyphCurse('holy', 'conv', '#ffd860'), Inquisition: glyphCurse('fire', 'inq', '#ffae3a'), Hex: glyphCurse('shadow', 'hex', SHADOW.rim),
  'Withering Hex': glyphCurse('poison', 'wither', '#9ad040'), 'Blood Hex': glyphCurse('blood', 'bhex', '#e8203e'), 'Mass Hysteria': glyphCurse('shadow', 'hyst', '#b47aff'),
  Puppeteer: glyphCurse('arcane', 'pup', ARC.mag), 'Marked for Death': glyphCurse('blood', 'mark', '#ff3a52'), 'Blood Moon Hex': glyphCurse('blood', 'moon', '#ff4a66'),
  Terror: inkCurse,
  Doom: { curse(x, y, r, E, p) { addFx(new InkWave(x, y, Math.max(1.4, r), { C: { ...SHADOW, rim: DOOM } })); addFx(new Glyph(x, y, r, 'shadow', { dur: 1.4, sigil: 'doom', col: DOOM }), 'ground'); sfx('shadow', 0.8); return true; } },
  'Eclipse of Wings': { nova(nw) { addFx(new InkWave(nw.x, nw.y, nw.r, { dur: nw.dur + 0.4, feathers: true })); sfx('shadow', 0.6); return true; } },
  "Gorefiend's Grasp": tendrilNova,
  'Shadow Bind': { curse(x, y, r, E, p) { addFx(new Tendrils(x, y, Math.max(0.9, r * 0.8), { n: 7, grab: 0.2, hold: 0.8 })); sfx('shadow', 0.6); return true; } },
  Backstab: shadowBlink, Shadowstep: shadowBlink, 'ranger:Shadow Step': shadowBlink, 'ninja:Shadow Step': shadowBlink, 'Night Wings': shadowBlink,
  'Ancestral Step': { blink(p, x0, y0, x1, y1) { riftPair(x0, y0, x1, y1, '#80c8ff'); sfx('arcane', 0.5); return true; } },
  'Singularity Lens': { blast(x, y, r, el, fx, opts) { addFx(new Singularity(x, y, r)); sfx('shadow', 0.6); return true; } },
  'Archon Form': runesAura, 'Soul Drum': runesAura, 'Witching Hour': runesAura, 'Dark Pact': runesAura, 'Unholy Command': runesAura,
  'Anti-Magic Shell': hexAura('shadow'), 'Runic Shield': hexAura('runic'), 'Spirit Shield': hexAura('holy'), 'Prismatic Ward': hexAura('arcane'),
  'Ice Armor': hexAura('ice'), 'Wyrmfire Barrier': hexAura('fire'), 'Gale Barrier': hexAura('storm'),
  'Chromatic Wave': { nova(nw) { addFx(new ChromaWave(nw.x, nw.y, nw.r, nw.dur)); sfx('arcane'); return true; } },
  'Prismatic Cataclysm': { blast(x, y, r, el, fx, opts) {
    addFx(new ChromaWave(x, y, r, 0.3, { burst: 0.45, z: 2, refr: false }));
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
      name: 'Inscribed Glyph Circle', cat: 'arcane', cls: 'necromancer', biome: 'crystal', at: [8, 26, 44], focus: [3.2, 0.2],
      desc: 'Rings drawn on by a 0->360 sweep, a polygram stroked edge by edge, runes popping in round the band, and in the middle the curse\'s own sigil in its own colour (arrows in for Amplify Damage, chevrons for Decrepify, a skull for Doom...); a dark hairline under every bright stroke, a flare with rising motes, then the ring holds and fades.',
      uses: 'The sigil curses (Amplify Damage, Decrepify, Life Tap, Conviction, Inquisition, Hex, Withering/Blood/Blood Moon Hex, Mass Hysteria, Puppeteer, Marked for Death, Doom); cultists\' rune blasts in the hostile palette.',
      demo(w, p, foes) {
        const [x, y] = mid(p, foes);
        addFx(new Glyph(x, y, 1.6, 'shadow', { sigil: 'amp', col: '#ff3d6e' }), 'ground');
        addFx(new Glyph(p.x + 1.4, p.y + 1.4, 1.0, 'shadow', { n: 5, sigil: 'decrep', col: '#c8c24a' }), 'ground');
        addFx(new Glyph(x + 1.6, y + 1.6, 1.1, 'shadow', { dur: 1.4, sigil: 'doom', col: DOOM }), 'ground');
      },
    },
    rift: {
      name: 'Rift Tear', cat: 'shadow', cls: 'rogue', biome: 'void', at: [6, 16, 32], focus: [2, -0.6],
      desc: 'A ragged lens-shaped slit tears open standing on the floor: a dark outline, black inside with twinkling stars and a cold haze, red and cyan chromatic lips round a pale seam, sparks spilling off, motes sucked in; it snaps shut with a flash line down the seam.',
      uses: 'Shadow blinks (Backstab, Shadowstep, Shadow Step, Night Wings, Ancestral Step) at both ends; monsters\' blink and phase in their element.',
      demo(w, p, foes) { riftPair(p.x, p.y, p.x + 3.6, p.y - 0.4, SHADOW.rim); const f = foes[1]; if (f) addFx(new Rift(f.x + 0.6, f.y + 1, { col: ARC.mag, delay: 0.05 })); },
    },
    lens: {
      name: 'Gravitational Lens', cat: 'void', cls: 'wizard', biome: 'crystal', at: [14, 34, 50], focus: [4, -0.6],
      desc: 'A small black event horizon (<= 13 px) inside a thick additive accretion disc, blue-white on the side that comes at us and magenta on the side going away (Doppler), its far half bent up over the top of the hole; a screen-space lens and an Einstein ring shove the floor and foes behind it ~6-10 px; streaks spiral in faster near the core; it collapses and pops in a ring at the pull radius.',
      uses: 'Singularity Lens (Wizard). (The Astronomer\'s black holes keep their own cosmic look.)',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Singularity(x, y, 1.7 * 1.3)); },
    },
    orbitrunes: {
      name: 'Orbiting Runes', cat: 'arcane', cls: 'wizard', biome: 'crystal', at: [20, 50, 90], focus: [0, -0.7],
      desc: 'Rune seals (a dark disc, a ring, a rune with a white-hot spine) ride two tilted orbits round the caster with tapering comet tails, the far half drawn behind him, over a slow rune ring on the floor; magenta for arcane, teal for shadow, green for Unholy Command.',
      uses: 'Arcane and shadow empowerments: Archon Form, Soul Drum, Witching Hour, Dark Pact, Unholy Command.',
      demo(w, p) { aura(w, p, 'Archon Form', 'arcane', 'wizard'); },
    },
    chromawave: {
      name: 'Chromatic Nova', cat: 'arcane', cls: 'wizard', biome: 'void', at: [5, 14, 24], focus: [1.4, -0.2],
      desc: 'One strong ring of glass light running out to the hitbox radius (it refracts the floor behind it, a thin magenta/cyan fringe either side, glints running round), a few big glass shards flung out on arcs with a lit edge and a spectral glint when a facet turns to us, shivering into chips where they land; two frames of white at the heart.',
      uses: 'Chromatic Wave (nova), Prismatic Cataclysm (each falling prism\'s impact).',
      demo(w, p) { const id = idOf('Chromatic Wave', 'wizard'); w.addHazard(new NovaWave({ world: w, src: p, x: p.x, y: p.y, r: 3 * 1.65, dmg: [1, 1], el: 'arcane', fx: 'prism', o: { sk: id } })); },
    },
    souls: {
      name: 'Soul Wisps', cat: 'shadow', cls: 'necromancer', biome: 'shadow', at: [14, 36, 62], focus: [2, -0.6],
      desc: 'Cold teal wisps with sinuous ribbon tails rise out of the slain, sway a moment, then streak home to the hero ever faster and pop into him in a ring of light (frost blue for the Death Knight).',
      uses: 'Kills by the hero with shadow, and every Necromancer and Death Knight kill (rate-limited).',
      demo(w, p, foes) { foes.slice(0, 3).forEach((f) => kill(f, p, { el: 'shadow' })); },
    },
    tendrils: {
      name: 'Void Tendrils', cat: 'shadow', cls: 'death_knight', biome: 'catacombs', at: [8, 24, 44], focus: [4, -0.4],
      desc: 'Ink-black tentacles (filled, 10 px at the root to 1 px at the tip) burst out of cracks that glow in the floor, sway on two motions (a slow lean and a quick ripple to the tip), a teal rim light on their lit edge, reach in to the centre and sink back, leaving dark puffs.',
      uses: "Gorefiend's Grasp (Death Knight), Shadow Bind (Ninja).",
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Tendrils(x, y, 1.9 * 1.4)); },
    },
    inkwave: {
      name: 'Ink Wave', cat: 'shadow', cls: 'necromancer', biome: 'cathedral', at: [10, 30, 58], focus: [3, -0.2],
      desc: 'A negative nova: a turbulent front band (~0.3 R deep) of black ink puffs (normal blend) rolls out to the curse radius under a thin broken rim of cold teal light, ink lifting off it as it passes; the band lifts and thins away.',
      uses: 'Terror, Doom (with its skull glyph), Eclipse of Wings (with black feathers).',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new InkWave(x, y, 2.6)); },
    },
    hexshield: {
      name: 'Hex Shield', cat: 'arcane', cls: 'death_knight', biome: 'shadow', at: [12, 30, 52], focus: [1.8, -0.6],
      desc: 'A dome on the floor round him: a veil, a rim far brighter than the middle (fresnel), hex cells foreshortened by the sphere and shown only towards the rim, flaring (and filling) where a blow lands with a ripple running over the shell; skins per skill: teal ink (Anti-Magic Shell), runes (Runic Shield), magenta/cyan (Prismatic Ward), ice facets and icicles (Ice Armor), wyrm scales and flames (Wyrmfire Barrier), gold rays (Spirit Shield), gusts (Gale Barrier).',
      uses: 'Shield buffs: Anti-Magic Shell, Runic Shield, Spirit Shield, Prismatic Ward, Ice Armor, Wyrmfire Barrier, Gale Barrier.',
      demo(w, p, foes) {
        aura(w, p, 'Anti-Magic Shell', 'shadow', 'death_knight');
        [['Ice Armor', 'cold', 'wizard'], ['Wyrmfire Barrier', 'arcane', null], ['Spirit Shield', 'holy', null]].forEach(([nm, el, cls], i) => {
          const f = foes[i]; if (!f) return;
          const id = idOf(nm, cls); w.addHazard(new AuraFx({ world: w, src: f, el, buff: { id, t: 12, max: 12 } }));
        });
        let n = 0;
        w.addHazard({ t: 0, update(dt) { this.t += dt; if (this.t > 0.12 * (n + 1) && n < 6) { const f = foes[(n % 3) + 3] || foes[0]; hexHit(f, p); if (foes[n % 3]) hexHit(p, foes[n % 3]); n++; } return this.t < 1; }, draw() {} });
      },
    },
    dissolve: {
      name: 'Dither Dissolve', cat: 'arcane', cls: 'wizard', biome: 'crystal', at: [10, 24, 38], focus: [4, -0.6],
      desc: 'A foe slain by arcane is eaten from the head down through a deep band of 16 Bayer dither levels (2 px cells, pixel-art crisp) with no tint over the body: only the cells on the eroding edge glow, white-hot at the front and magenta below, shedding magenta and cyan motes; fire kills sometimes char and crumble the same way into black ash with an ember edge.',
      uses: 'Hero kills with arcane damage (Disintegrate, Annihilator Beam, arcane spells); 30% of fire kills crumble to ash. No gore, no corpse.',
      demo(w, p, foes) { const ok = foes.filter((f) => !(f.artFrame && f.artFrame())); ok.slice(0, 2).forEach((f) => kill(f, p, { el: 'arcane' })); if (ok[2]) kill(ok[2], p, { el: 'fire', ash: true }); },
    },
  },
  skill,
  hooks: { death: [dissolveOnDeath, soulsOnDeath], hit: [hexHit] },
};

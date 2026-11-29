// Spell effects, lightning and holy light (docs/SPELL_FX.md). One canonical bolt (forkBolt in fxkit.js) used everywhere
// lightning shows: struck on ones, held 2-1-3 frames, the branches fading before the trunk, the end eroding into motes.
// The Totem Master's storm tree (Thunderroot, Storm Lattice, Thunderhead) is built on it.
import { G } from '../state.js';
import { spawn, addDecal, addEffect, particles } from './vfx.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { hit } from '../game/combat.js';
import { castSkill } from '../game/skillrun.js';
import { explosionFx } from './shapes.js';
import { SKILLS } from '../data/skills.js';
import { castOrigin } from './heldart.js';
import {
  forkBolt, jagPts, drawBolt, strokePts, hot, glow, ring, streak, star, floorGlow, addFx, light, flash, deep, castFlare, refractRing,
  puffSprite, rand, randi, clamp, TAU, isoX, isoY, HW, HH, ISO, R2PX, fxN, noise2, hitStop, mixHex,
} from './fxkit.js';
import { spriteCanvas, frozen } from '../core/util.js';

const LIGHT = '#a8ccff', BLUE = '#5b8cff', GOLD = '#ffe08a';
const wp = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const tileOf = (px, py) => [(px / HW + py / HH) / 2, (py / HH - px / HW) / 2];
const roll = (d) => (Array.isArray(d) ? rand(d[0], d[1]) : d);
const fromHero = (src) => src && (src.isPlayer || (src.owner && src.owner.isPlayer));
// Sparks with white-hot heads and coloured tails (their own last few spots, so a fast one stretches and a slow one is a
// dot), thrown on gravity arcs, bouncing twice on the floor, dying in walls. Drawn above the dark: they are the light.
class SparkSpray {
  constructor(x, y, z, n, col, force, up) {
    Object.assign(this, { col, tail: mixHex(col, '#2848ff', 0.6), add: true, ps: [] });
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), s = rand(1.2, 4.6) * force, z0 = Math.max(0, z + rand(-3, 3));
      this.ps.push({ x, y, z: z0, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 200) * up, age: 0, life: rand(0.3, 0.7), b: 0, h: [isoX(x, y), isoY(x, y) - z0] });
    }
  }
  update(dt) {
    if (dt <= 0) return true; // (a paused frame: the tail must not fill with one spot)
    const map = G.world && G.world.map, dr = Math.exp(-1.3 * dt);
    let live = 0;
    for (const p of this.ps) {
      if (p.age >= p.life) continue;
      p.age += dt; p.vx *= dr; p.vy *= dr; p.vz -= 560 * dt;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (map && p.z < 60 && !map.isFloor(nx, ny)) { p.age = p.life; continue; }
      p.x = nx; p.y = ny; p.z += p.vz * dt;
      if (p.z < 0) { p.z = 0; if (p.vz < -60 && p.b < 2) { p.vz *= -0.36; p.vx *= 0.6; p.vy *= 0.6; p.b++; } else { p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; } }
      p.h.unshift(isoX(p.x, p.y), isoY(p.x, p.y) - p.z); if (p.h.length > 14) p.h.length = 14;
      live++;
    }
    return live > 0;
  }
  draw() {}
  drawCore(ctx) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const p of this.ps) {
      if (p.age >= p.life || p.h.length < 4) continue;
      const k = p.age / p.life, a = k < 0.6 ? 1 : (1 - k) / 0.4, h = p.h;
      ctx.globalAlpha = a * 0.8; ctx.strokeStyle = this.tail; ctx.lineWidth = 1; // the cooling tail
      ctx.beginPath(); ctx.moveTo(h[2], h[3]); for (let i = 4; i < h.length; i += 2) ctx.lineTo(h[i], h[i + 1]); ctx.stroke();
      ctx.globalAlpha = a; ctx.strokeStyle = this.col; ctx.lineWidth = 2 - k; // the coloured neck
      ctx.beginPath(); ctx.moveTo(h[0], h[1]); ctx.lineTo(h[2], h[3]); if (h.length > 5) ctx.lineTo(h[4], h[5]); ctx.stroke();
      ctx.fillStyle = k < 0.45 ? '#ffffff' : this.col; ctx.fillRect(Math.round(h[0]) - 1, Math.round(h[1]) - 1, 2, 2); // the hot head
    }
    ctx.globalAlpha = 1;
  }
}
function sparks(x, y, z, n, col, force = 1, up = 1) { n = fxN(n); if (n > 0) addFx(new SparkSpray(x, y, z, n, col, force, up)); }
// lightning's own edge on the floor: a broken ring of crackle at R px, re-jagged on the bolt's frame holds (not a soft halo)
function crackle(ctx, x, y, R, a, col, t, seed = 0) {
  if (R < 3 || a <= 0) return;
  const n = Math.max(14, Math.round(R / 4)), st = Math.floor(t * 30) + seed * 13, op = ctx.globalCompositeOperation, pts = [], map = R >= 40 && G.world && G.world.map, m = Math.ceil(R / 20);
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * TAU, rr = R * (1 + 0.07 * noise2(i * 0.9, st * 1.7) + 0.03 * noise2(i * 2.7, st * 3.1)), px = x + Math.cos(th) * rr, py = y + Math.sin(th) * rr * ISO;
    let ok = noise2(i * 0.31 + seed, st * 0.6) > -0.25;
    for (let j = 1; ok && map && j <= m; j++) ok = map.isFloor(...tileOf(x + ((px - x) * j) / m, y + ((py - y) * j) / m)); // floor all the way from the centre: no rim behind a wall
    pts.push(px, py, ok);
  }
  const run = (w) => { ctx.lineWidth = w; ctx.beginPath(); for (let i = 0; i < n; i++) if (pts[i * 3 + 2]) { ctx.moveTo(pts[i * 3], pts[i * 3 + 1]); ctx.lineTo(pts[i * 3 + 3], pts[i * 3 + 4]); } ctx.stroke(); };
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#060818'; ctx.globalAlpha = 0.35 * a; run(3); // the hairline bed
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(col, 0.3); ctx.globalAlpha = 0.6 * a; run(2.5);
  ctx.strokeStyle = col; ctx.globalAlpha = a; run(1);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
}
// a white core line that tapers like drawBolt's trunk (thick where it leaves and where it strikes)
function coreLine(ctx, p, w, a) {
  const n = p.length / 2 - 1, N = n < 10 ? 1 : 5;
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (let c = 0; c < N; c++) {
    const i0 = Math.floor((n * c) / N), i1 = Math.floor((n * (c + 1)) / N), f = (c + 0.5) / N;
    if (i0 >= i1) continue;
    ctx.lineWidth = Math.max(0.8, w * (N === 1 ? 1 : 0.7 + 0.8 * Math.pow(Math.abs(f - 0.5) * 2, 2)));
    ctx.beginPath(); ctx.moveTo(p[i0 * 2], p[i0 * 2 + 1]); for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]); ctx.stroke();
  }
}
function puffs(x, y, z, n, col = '#24263a', size = 9, alpha = 0.45) {
  for (let i = 0; i < fxN(n); i++) {
    spawn({ type: 'puff', v: randi(0, 3), x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: z + rand(0, 8), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 26), drag: 1, life: rand(0.9, 1.6), size: size * rand(0.6, 1), size1: size * rand(1.8, 2.4), ramp: [col], alpha, rot: rand(TAU), vr: rand(-0.6, 0.6) });
  }
}
function boltPath(ctx, p) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
function underlay(ctx, segs, w, a) { // the dark bed under an additive bolt: it reads on a bright floor
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#060818'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const s of segs) { ctx.globalAlpha = 0.28 * a * s.w; ctx.lineWidth = w * 3.4 * s.w; ctx.beginPath(); boltPath(ctx, s.p); ctx.stroke(); }
  ctx.globalCompositeOperation = 'lighter';
}

// ---------------------------------------------------------------- L1 forked lightning
// The canonical bolt: a trunk with peeling branches, re-jagged on a 2-1-3 frame hold pattern, a white-hot core on the
// emissive layer, a dark underlay for bright floors, a contact split, a scorch, sparks spat from the contact.
const HOLDS = [2, 1, 3, 1, 2];
export class ForkStrike {
  constructor(x0, y0, z0, x1, y1, z1, o = {}) {
    Object.assign(this, { x0, y0, z0, x1, y1, z1, t: 0, dur: o.dur || 0.3, col: o.color || LIGHT, w: o.w || 3, n: o.branches ?? 3, add: true, hold: 0, hi: 0, contact: o.contact !== false, wait: o.delay || 0, rough: o.rough || 0.24 });
    this.body = deep(this.col);
    this.build();
    if (this.wait <= 0) this.strike();
  }
  strike() {
    const { x1, y1, z1 } = this;
    this.struck = true;
    if (this.contact) {
      sparks(x1, y1, z1, 5, this.col, 0.8);
      if (z1 < 12) addDecal(x1, y1, 'rgba(10,12,30,0.55)', 0.28, 'scorch', 0.6);
    }
    light(x1, y1, 3.2, 1.3, z1, this.col);
  }
  build() {
    const [ax, ay] = wp(this.x0, this.y0, this.z0), [bx, by] = wp(this.x1, this.y1, this.z1);
    this.segs = forkBolt(ax, ay, bx, by, this.n, this.rough, 0.8);
    this.end = [bx, by];
  }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.strike(); return true; }
    this.t += dt;
    if ((this.hold -= dt * 60) <= 0) { this.hold = HOLDS[this.hi++ % HOLDS.length]; if (this.t < this.dur * 0.7) this.build(); }
    if (this.t > this.dur * 0.75 && !this.eroded) { // the bolt breaks up into motes along its trunk
      this.eroded = true;
      const p = this.segs[0].p, n = p.length / 2;
      for (let i = 1; i < n - 1; i += 2) {
        if (Math.random() < 0.5) continue;
        const [tx, ty] = tileOf(p[i * 2], p[i * 2 + 1]);
        spawn({ type: 'ember', x: tx, y: ty, z: 0, vz: rand(10, 30), life: rand(0.2, 0.4), size: rand(0.8, 1.4), ramp: ['#ffffff', this.col], add: true, seed: i });
      }
    }
    return this.t < this.dur;
  }
  alpha() { const k = this.t / this.dur; return k < 0.06 ? 1 : (1 - k) * (0.75 + 0.25 * Math.sin(this.t * 90)); }
  draw(ctx) {
    if (!this.struck) return;
    const a = this.alpha(), k = this.t / this.dur, branchA = Math.max(0, 1 - k * 2.2);
    underlay(ctx, [this.segs[0]], this.w, a);
    drawBolt(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', 1, 1, this.body);
    if (branchA > 0 && this.segs.length > 1) drawBolt(ctx, this.segs.slice(1), this.col, a * branchA, this.w, '#ffffff', 1, 0.8, this.body);
    const [ex, ey] = this.end;
    if (this.contact) { // a small contact: the bolt stays the brightest thing, not the body it strikes
      glow(ctx, ex, ey, 11, this.body, 0.55 * a);
      if (this.t < 0.034) star(ctx, ex, ey, 10, this.col, 0.9, this.t * 3);
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { // the white-hot core above the darkness
    if (!this.struck) return;
    const a = this.alpha();
    coreLine(ctx, this.segs[0].p, Math.max(1, Math.round(this.w * 0.5)), a * 0.95);
    if (this.contact && this.t < 0.034) hot(ctx, this.end[0], this.end[1], 6, '#ffffff', 1); // 6 px, two frames
    ctx.globalAlpha = 1;
  }
}
export function forkStrike(x0, y0, z0, x1, y1, z1, o) { return addFx(new ForkStrike(x0, y0, z0, x1, y1, z1, o)); }

// ---------------------------------------------------------------- L2 step-leader sky strike
// Faint step leaders creep down out of the sky, find the ground, and the return stroke answers: a blinding trunk with
// branches, a white flash disc on the floor, a shock ring a beat later, sparks and a scorch. `gold` paints it holy.
class SkyStrike {
  constructor(x, y, o = {}) {
    Object.assign(this, { x, y, t: 0, lead: o.lead ?? 0.12, dur: (o.lead ?? 0.12) + 0.42, r: o.r || 1, col: o.color || LIGHT, w: o.w || 4, big: o.big || 1, add: true, hold: 0, hi: 0 });
    this.disc = Math.min(46 * this.big, o.disc || 1e9); // the impact bloom's radius (Thunderhead caps it at 0.6 of its radius)
    this.halo = o.halo ?? 0.8;
    this.body = deep(this.col);
    const [gx, gy] = wp(x, y), top = gy - 300 * this.big, sx = gx - 50 * this.big + rand(-20, 20);
    this.g = [gx, gy];
    this.leaders = [0, 1, 2].map((i) => jagPts(sx + (i - 1) * rand(10, 24), top, gx + (i - 1) * rand(10, 30), gy - rand(20, 60), 0.3, 10)); // never quite reach the ground
    this.top = [sx, top];
    this.build();
  }
  build() { this.segs = forkBolt(this.top[0], this.top[1], this.g[0], this.g[1], 3 + Math.round(this.big * 2), 0.26, 0.9); }
  update(dt) {
    const was = this.t;
    this.t += dt;
    if (was < this.lead && this.t >= this.lead) { // the return stroke
      sparks(this.x, this.y, 2, 16 * this.big, this.col, 1.1 * this.big, 1);
      puffs(this.x, this.y, 2, 3, '#2a2c3c', 10 * this.big, 0.38);
      addDecal(this.x, this.y, 'rgba(8,10,26,0.6)', 0.45 * this.big, 'scorch', 0.7);
      flash(0.05 * this.big); camera.shake(3 + 3 * this.big);
    }
    if (this.t >= this.lead) {
      light(this.x, this.y, 4 * this.big, Math.max(0, 1.6 - (this.t - this.lead) * 5), 30, this.col);
      if ((this.hold -= dt * 60) <= 0 && this.t < this.dur - 0.15) { this.hold = HOLDS[this.hi++ % HOLDS.length]; this.build(); }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const [gx, gy] = this.g;
    ctx.globalCompositeOperation = 'lighter';
    if (this.t < this.lead + 0.04) { // the leaders feel their way down
      const f = Math.min(1, this.t / this.lead);
      ctx.lineJoin = 'round';
      for (const p of this.leaders) {
        const fl = 0.55 + 0.3 * Math.sin(this.t * 120 + p[1]), n = p.length / 2 - 1, e = Math.min(n, Math.floor(n * f * 0.9));
        drawBolt(ctx, [{ p, w: 0.5 }], this.col, fl, 3, '#e8f0ff', f * 0.78, 0.7, this.body); // thinning to the feeling head
        glow(ctx, p[e * 2], p[e * 2 + 1], 10, this.col, fl * 0.8); hot(ctx, p[e * 2], p[e * 2 + 1], 2.5, '#ffffff', fl);
      }
      floorGlow(ctx, gx, gy, 18 * this.big * f, this.body, 0.45 * f); // the ground waits for it
    }
    if (this.t >= this.lead) {
      const u = this.t - this.lead, k = u / (this.dur - this.lead), a = u < 0.05 ? 1 : (1 - k) * (0.7 + 0.3 * Math.sin(u * 80));
      const branchA = Math.max(0, 1 - k * 2.4);
      underlay(ctx, [this.segs[0]], this.w, a);
      drawBolt(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', 1, this.halo, this.body);
      if (branchA > 0) drawBolt(ctx, this.segs.slice(1), this.col, a * branchA, this.w, '#ffffff', 1, 1, this.body);
      // the flash disc on the floor, then the shock ring a beat later
      if (u < 0.034) floorGlow(ctx, gx, gy, this.disc, '#ffffff', 0.6); // two frames of white, no more
      floorGlow(ctx, gx, gy, this.disc * 0.85, this.body, 0.5 * (1 - k));
      if (u > 0.08) { const q = Math.min(1, (u - 0.08) / 0.3), e = 1 - (1 - q) * (1 - q); crackle(ctx, gx, gy, this.r * R2PX * (0.2 + 0.8 * e), 1 - q, this.col, u, 3); }
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) {
    if (this.t < this.lead) return;
    const u = this.t - this.lead, a = Math.max(0, 1 - u / (this.dur - this.lead));
    coreLine(ctx, this.segs[0].p, Math.round(this.w * 0.55), a);
    hot(ctx, this.g[0], this.g[1] - 3, u < 0.05 ? 7 * this.big : 4, '#ffffff', a);
    ctx.globalAlpha = 1;
  }
}
export function skyStrike(x, y, o) { return addFx(new SkyStrike(x, y, o)); }

// ---------------------------------------------------------------- H3 holy cross flare
// A cruciform impact: an anamorphic cross (long level streak, shorter upright one), an eight-point star and a thin ring.
class CrossFlare {
  constructor(x, y, z, o = {}) { Object.assign(this, { x, y, z, t: 0, dur: o.dur || 0.3, s: o.s || 1, col: o.color || GOLD, vx: o.vx || 0, vy: o.vy || 0, add: true, rot: rand(-0.15, 0.15) }); this.body = deep(this.col, 0.3); }
  update(dt) { this.t += dt; this.x += this.vx * dt; this.y += this.vy * dt; if (this.vx) light(this.x, this.y, 1.6, 0.6, this.z, this.col); return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9, [x, y] = wp(this.x, this.y, this.z), s = this.s * (0.7 + 0.5 * Math.sqrt(k));
    glow(ctx, x, y, 12 * s, this.body, 0.5 * a); // a gold body, not a white blot
    streak(ctx, x, y, 96 * s, 5 * s, this.body, 0.7 * a, this.rot); // the cross: a deep gold band ...
    streak(ctx, x, y, 58 * s, 4.2 * s, this.body, 0.7 * a, this.rot + Math.PI / 2);
    streak(ctx, x, y, 110 * s, 2 * s, this.col, a, this.rot); // ... a bright gold line inside it
    streak(ctx, x, y, 66 * s, 1.8 * s, this.col, a, this.rot + Math.PI / 2);
    star(ctx, x, y, 15 * s, this.col, a * 0.55, Math.PI / 4 + this.rot); // the diagonal spikes of the eight-point star
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const k = this.t / this.dur, [x, y] = wp(this.x, this.y, this.z); hot(ctx, x, y, 3.5 * this.s + 1, '#ffffff', Math.max(0, 1 - k * 2.5)); ctx.globalAlpha = 1; }
}
export function crossFlare(x, y, z, o) { return addFx(new CrossFlare(x, y, z, o)); }

// ---------------------------------------------------------------- L3 Lichtenberg figure on the floor
// A discharge tree grown step by step along the floor (a dielectric-breakdown look: a biased trunk, forks peeling off
// it with shrinking budgets), tapering to its tips, blazing white as it grows, then cooling white -> cyan -> violet -> a
// thin steel-blue thread gone in a third of a second, leaving only a faint scorch. As
// it reaches a foe the foe is struck once (Thunderroot). `radial` grows n tips out from the centre (Thunderhead).
class Lichtenberg {
  constructor(o) {
    Object.assign(this, { t: 0, step: 0.28, growT: 0.3, cool: 2, col: LIGHT, segs: [], acc: 0, done: false, hitSet: new Set(), add: false }, o);
    const tips = [];
    if (this.radial) for (let i = 0; i < this.radial; i++) { const a = (i / this.radial) * TAU + rand(-0.3, 0.3), l = this.len * rand(0.75, 1); tips.push({ x: this.x, y: this.y, a, aim: a, left: l, l0: l, g: 0 }); }
    else tips.push({ x: this.x, y: this.y, a: this.ang, aim: this.ang, left: this.len, l0: this.len, g: 0 });
    this.bk = Array.from({ length: 21 }, () => []); // segments sorted per frame into (age band x width) buckets
    this.tips = tips;
    this.rate = (this.len / this.step) / this.growT; // rounds of growth a second
  }
  grow() {
    const map = this.w && this.w.map, out = [];
    for (const tp of this.tips) {
      if (tp.left <= 0 || this.segs.length > 170) continue;
      let a = tp.a * 0.55 + tp.aim * 0.45 + rand(-0.85, 0.85), nx, ny, ok = false;
      for (let k = 0; k < 3 && !ok; k++) {
        if (k) a = tp.aim + rand(-1.4, 1.4);
        nx = tp.x + Math.cos(a) * this.step; ny = tp.y + Math.sin(a) * this.step;
        ok = !map || map.isFloor(nx, ny);
      }
      if (!ok) { tp.left = 0; continue; }
      const [ax, ay] = wp(tp.x, tp.y), [bx, by] = wp(nx, ny), lw = clamp(Math.round([2.6, 1.6, 1][tp.g] * (0.45 + 0.75 * tp.left / tp.l0)), 1, 3);
      this.segs.push({ ax, ay, bx, by, b: this.t, lw });
      tp.x = nx; tp.y = ny; tp.a = a; tp.left -= this.step;
      this.reach(nx, ny);
      const fork = tp.g === 0 ? 0.3 : tp.g === 1 ? 0.17 : 0;
      if (Math.random() < fork) { const s = Math.random() < 0.5 ? -1 : 1, ba = a + s * rand(0.5, 1.1), l = tp.left * rand(0.3, 0.6); out.push({ x: nx, y: ny, a: ba, aim: ba, left: l, l0: l + this.step, g: tp.g + 1 }); }
    }
    this.tips = this.tips.filter((tp) => tp.left > 0).concat(out);
  }
  reach(x, y) {
    if (!this.dmg || !this.w) return;
    for (const c of this.w.hostiles(this.team, x, y, 0.6)) {
      if (this.hitSet.has(c.id)) continue;
      this.hitSet.add(c.id);
      hit(this.src, c, roll(this.dmg), 'light', { ...this.o, ang: Math.atan2(c.y - this.y, c.x - this.x) });
      forkStrike(x, y, 0, c.x, c.y, 26, { color: this.col, w: 1.8, branches: 1, dur: 0.16, contact: false });
    }
  }
  update(dt) {
    this.t += dt;
    if (this.tips.length) {
      for (this.acc += dt * this.rate; this.acc >= 1 && this.tips.length; this.acc--) this.grow();
      const lead = this.tips[0];
      if (lead) light(lead.x, lead.y, 2.8, 1.3, 6, this.col);
      if (!this.tips.length) this.end = this.t;
    }
    if (this.end == null && this.t > this.growT * 3) this.end = this.t;
    if (this.end != null && this.t < this.end + 0.25) light(this.x + Math.cos(this.ang || 0) * this.len * 0.4, this.y + Math.sin(this.ang || 0) * this.len * 0.4, this.len * 0.6, 0.9 * (1 - (this.t - this.end) / 0.25), 4, this.col);
    return this.end == null || this.t < this.end + this.cool;
  }
  draw(ctx) {
    const fade = this.end == null ? 1 : clamp(1 - (this.t - this.end) / this.cool, 0, 1), bk = this.bk;
    for (const b of bk) b.length = 0;
    for (const sg of this.segs) { const age = this.t - sg.b, band = age < 0.07 ? 0 : age < 0.15 ? 1 : age < 0.25 ? 2 : age < 0.33 ? 3 : age < 0.43 ? 4 : age < 0.55 ? 5 : 6; bk[band * 3 + sg.lw - 1].push(sg); }
    const stroke = (list, w) => { if (!list.length) return false; ctx.lineWidth = w; ctx.beginPath(); for (const sg of list) { ctx.moveTo(sg.ax, sg.ay); ctx.lineTo(sg.bx, sg.by); } ctx.stroke(); return true; };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#05060f'; // the burn left in the stone (and the bed under the bright strands)
    for (let w = 1; w <= 3; w++) { ctx.globalAlpha = 0.34 * fade; const all = []; for (let b = 0; b < 7; b++) all.push(...bk[b * 3 + w - 1]); stroke(all, w * 2 + 1); }
    ctx.globalCompositeOperation = 'lighter';
    // age bands: blazing white in a blue halo, cyan, violet, then a 1 px steel-blue thread fading out
    const BANDS = [[this.col, 0.4, 3.2, '#ffffff', 1, 1], [deep('#6fe0ff', 0.25), 0.3, 2.4, '#8fe8ff', 0.95, 1], [null, 0, 0, '#9a7cff', 0.8, 0.85], [null, 0, 0, '#6a86b8', 0.4, 0], [null, 0, 0, '#6a86b8', 0.26, 0], [null, 0, 0, '#6a86b8', 0.12, 0]];
    BANDS.forEach(([hc, ha, hw, cc, ca, cw], b) => {
      for (let w = 1; w <= 3; w++) {
        const list = bk[b * 3 + w - 1];
        if (!list.length) continue;
        if (hc) { ctx.strokeStyle = hc; ctx.globalAlpha = ha; stroke(list, w * hw); }
        ctx.strokeStyle = cc; ctx.globalAlpha = ca; stroke(list, cw ? Math.max(1, w * cw) : 1);
      }
    });
    for (const tp of this.tips) { const [x, y] = wp(tp.x, tp.y); glow(ctx, x, y, 9, this.col, 0.6); hot(ctx, x, y, 3, '#ffffff', 0.9); } // the crawling heads
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- Thunderroot (new: Totem Master)
function thunderroot(p, sk, L, tx, ty, c) {
  const w = p.world, a = c.ang, [ox, oy, oz] = castOrigin(p, a);
  let lx = p.x + Math.cos(a) * 0.6, ly = p.y + Math.sin(a) * 0.6;
  if (!w.map.isFloor(lx, ly)) { lx = p.x; ly = p.y; }
  castFlare(ox, oy, oz, LIGHT, 0.85);
  forkStrike(ox, oy, oz, lx, ly, 0, { color: LIGHT, w: 2.6, branches: 2, dur: 0.24 });
  addFx(new Lichtenberg({ w, src: p, team: p.team, x: lx, y: ly, ang: a, len: 8 * (sk.m.range ?? 1) * Math.sqrt(c.area || 1), dmg: c.dmg, o: c.o, growT: 0.3 }), 'ground');
  sfx('light'); camera.shake(3);
  p.lunge = 0.5;
  return true;
}

// ---------------------------------------------------------------- L4 Storm Lattice (new: Totem Master)
// A web of lightning strung between every foe in reach: the links snap in one after another, then crackle for 1.5 s,
// pulses running along them, the nodes glowing, each node shocked every 0.3 s.
class Lattice {
  constructor(o) { Object.assign(this, { t: 0, dur: 1.5, tick: 0.3, tickT: 0.3, add: true, hold: 0, hi: 0 }, o); this.paths = this.links.map(() => null); this.rebuild(); }
  pos(n) { return n.pt ? n.pt : [n.x, n.y, 26]; }
  rebuild() {
    this.links.forEach(([A, B], i) => {
      const [ax, ay, az] = this.pos(A), [bx, by, bz] = this.pos(B), [x0, y0] = wp(ax, ay, az), [x1, y1] = wp(bx, by, bz);
      this.paths[i] = jagPts(x0, y0, x1, y1, 0.2, 8);
    });
  }
  alive(n) { return n.pt || !n.dead; }
  update(dt) {
    this.t += dt;
    if ((this.hold -= dt * 60) <= 0) { this.hold = HOLDS[this.hi++ % HOLDS.length]; this.rebuild(); }
    if (this.t < this.dur && (this.tickT -= dt) <= 0) {
      this.tickT = this.tick;
      for (const n of this.nodes) if (!n.dead) hit(this.src, n, roll(this.dmg) * 0.4, 'light', { ...this.o, noArc: true, lightFx: true });
      sfx('light', 0.35);
    }
    const c = this.nodes.find((n) => !n.dead);
    if (c && this.t < this.dur) light(c.x, c.y, 4, 0.8, 26, LIGHT);
    return this.t < this.dur + 0.2;
  }
  draw(ctx) {
    const end = this.t > this.dur ? 1 - (this.t - this.dur) / 0.2 : 1;
    this.links.forEach(([A, B], i) => {
      if (!this.alive(A) || !this.alive(B)) return;
      const on = this.t - i * 0.035; // the web spins in, link by link
      if (on < 0) return;
      const snap = Math.min(1, on / 0.05), a = end * (on < 0.08 ? 1 : 0.75 + 0.25 * Math.sin(this.t * 70 + i * 2));
      const seg = [{ p: this.paths[i], w: 1 }];
      underlay(ctx, seg, 2, a);
      drawBolt(ctx, seg, LIGHT, a, 2, '#ffffff', snap, 0.6, BLUE);
      // pulses run along the link
      const [ax, ay, az] = this.pos(A), [bx, by, bz] = this.pos(B), [x0, y0] = wp(ax, ay, az), [x1, y1] = wp(bx, by, bz);
      for (let j = 0; j < 2; j++) { const f = (this.t * 2.2 + j * 0.5 + i * 0.37) % 1; if (f > snap) continue; hot(ctx, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 4.5, '#dceaff', a * 0.85); }
    });
    for (const n of this.nodes) { // each node: a small cold glow at the body, a tight crackle at its feet
      if (n.dead) continue;
      const [x, y] = wp(n.x, n.y, 26), [fx, fy] = wp(n.x, n.y);
      glow(ctx, x, y, 9 + 2 * Math.sin(this.t * 20 + n.id), BLUE, 0.4 * end);
      crackle(ctx, fx, fy, 13, 0.6 * end, LIGHT, this.t, n.id % 7);
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) {
    const end = this.t > this.dur ? 1 - (this.t - this.dur) / 0.2 : 1;
    for (const n of this.nodes) { if (n.dead) continue; const [x, y] = wp(n.x, n.y, 26); hot(ctx, x, y, 2.5, '#ffffff', end * 0.8); }
    ctx.globalAlpha = 1;
  }
}
function stormLattice(p, sk, L, tx, ty, c) {
  const w = p.world, want = (sk.m.n || 5) + 1 + Math.floor((p.st && p.st.chainPlus) || 0);
  const nodes = w.hostiles(p.team, tx, ty, 4.5).filter((n) => n.targetable !== false).sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty)).slice(0, want);
  if (!nodes.length) return undefined;
  const [ox, oy, oz] = castOrigin(p, c.ang), hand = { pt: [ox, oy, oz], id: -1 };
  castFlare(ox, oy, oz, LIGHT, 0.85);
  const pairs = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
    if (d <= 4) pairs.push([d, nodes[i], nodes[j]]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const links = [[hand, nodes[0]]], deg = new Map();
  for (const [, A, B] of pairs) { if (links.length >= 13) break; links.push([A, B]); deg.set(A, 1); deg.set(B, 1); }
  for (const n of nodes) if (!deg.has(n) && n !== nodes[0]) { // a loose foe joins its nearest node
    let best = nodes[0], bd = 1e9;
    for (const m of nodes) { if (m === n) continue; const d = Math.hypot(m.x - n.x, m.y - n.y); if (d < bd) { bd = d; best = m; } }
    links.push([best, n]);
  }
  addFx(new Lattice({ src: p, nodes, links, dmg: c.dmg, o: c.o }));
  sfx('light'); p.lunge = 0.4;
  return true;
}

// ---------------------------------------------------------------- L5 Thunderhead (new: Totem Master)
// A storm cloud gathers over the spot (dark churning puffs lit from inside, drizzle, a ground ring filling to the
// strike), then one great forked bolt, a Lichtenberg spread over the radius, a refracting shock ring and smoke.
class StormCloud {
  constructor(d) {
    Object.assign(this, { d, t: 0, add: false, gone: 0 });
    const R = d.r * R2PX * 0.72, n = fxN(24);
    this.puffs = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU * 3 + rand(-0.3, 0.3), rr = R * Math.sqrt(rand(0.02, 1)); return { a, rr, s: rand(20, 30) * (0.75 + d.r * 0.15), v: randi(0, 3), seed: rand(100), lift: rand(-8, 10) }; });
    this.puffs.sort((p, q) => Math.sin(p.a) * p.rr - Math.sin(q.a) * q.rr); // far puffs first
    this.flick = [];
  }
  update(dt) {
    this.t += dt;
    const d = this.d, k = Math.min(1, d.t / d.delay);
    if (d.t >= d.delay) this.gone += dt;
    if (Math.random() < dt * (4 + 18 * k)) this.flick.push({ i: randi(0, this.puffs.length - 1), t: 0, life: rand(0.05, 0.12), bolt: k > 0.5 && Math.random() < 0.4 });
    for (const f of this.flick) f.t += dt;
    this.flick = this.flick.filter((f) => f.t < f.life);
    if (k > 0.2 && Math.random() < dt * 25) { // drizzle
      const a = rand(TAU), rr = Math.sqrt(Math.random()) * d.r * 0.9;
      spawn({ type: 'spark', x: d.x + Math.cos(a) * rr, y: d.y + Math.sin(a) * rr, z: 80, vz: -420, g: 0, life: 0.2, size: 0.8, ramp: ['#8aa0c8'], hot: '#8aa0c8', len: 14, add: false });
    }
    light(d.x, d.y, d.r * 1.3, 0.25 + 0.4 * k, 90, '#6080c0');
    return this.gone < 0.5 && this.t < d.delay + 3;
  }
  puffAt(p, k) {
    const d = this.d, n = noise2(p.seed + this.t * 0.6, p.a);
    const a = p.a + this.t * 0.35 + n * 0.3, rr = p.rr * (0.55 + 0.45 * k) * (1 + 0.15 * n);
    const [x, y] = wp(d.x, d.y, 0);
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr * ISO - 96 - n * 6 - p.lift];
  }
  draw(ctx) {
    const d = this.d, k = Math.min(1, d.t / d.delay), fade = Math.max(0, 1 - this.gone / 0.5), grow = Math.min(1, d.t / 0.3);
    ctx.globalCompositeOperation = 'source-over';
    const [cx, cy] = wp(d.x, d.y);
    ctx.globalAlpha = 0.5 * fade * grow; ctx.drawImage(puffSprite('#0a0b12', 0), cx - d.r * R2PX * 0.8, cy - 96 - d.r * 8, d.r * R2PX * 1.6, d.r * 16 + 20); // the cloud's dark belly
    for (const p of this.puffs) {
      const [x, y] = this.puffAt(p, k), s = p.s * (0.65 + 0.35 * k) * grow;
      ctx.globalAlpha = 0.85 * fade * grow; // slate billows that merge into one heavy body
      ctx.drawImage(puffSprite('#2a2c3a', p.v), x - s, y - s * 0.7, s * 2, s * 1.4);
      ctx.globalAlpha = 0.5 * fade * grow; // shadowed undersides
      ctx.drawImage(puffSprite('#101119', (p.v + 2) % 4), x - s * 0.8, y - s * 0.2, s * 1.6, s * 0.8);
      ctx.globalAlpha = 0.18 * fade * grow; // a faint cold rim on top
      ctx.drawImage(puffSprite('#5a6488', (p.v + 1) % 4), x - s * 0.55, y - s * 0.95, s * 1.1, s * 0.6);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flick) { // lit from inside
      const p = this.puffs[f.i], [x, y] = this.puffAt(p, k), a = (1 - f.t / f.life) * fade;
      glow(ctx, x, y, p.s * 1.8, '#3c5cd0', a * 0.8); // the lightning inside lights the billow from within
      hot(ctx, x, y, p.s * 0.35, '#b8d0ff', a * 0.6);
      if (f.bolt) { ctx.strokeStyle = '#dceaff'; ctx.lineWidth = 1.2; ctx.globalAlpha = a; strokePts(ctx, jagPts(x - p.s * 0.6, y, x + p.s * 0.6, y + rand(-6, 6), 0.35, 5)); }
    }
    ctx.globalAlpha = 1;
  }
}
// its ground telegraph: the ring of the strike's radius, filling toward the moment it lands
function cloudRing(ctx, d) {
  const k = Math.min(1, d.t / d.delay), [x, y] = wp(d.x, d.y), R = d.r * R2PX, grow = Math.min(1, d.t / 0.3);
  ctx.globalCompositeOperation = 'source-over'; // the cloud's shadow falls on the floor under it
  floorGlow(ctx, x, y, R * 1.15, '#020308', (0.35 + 0.3 * k) * grow);
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, x, y, R * (0.3 + 0.7 * k), deep(BLUE, 0.5), 0.2 + 0.25 * k); // charge gathering toward the strike
  crackle(ctx, x, y, R, (0.35 + 0.6 * k) * grow, LIGHT, d.t, 5);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
class Refract { // the shock ring bending the scene round it
  constructor(x, y, r, dur = 0.4, k = 0.08) { Object.assign(this, { x, y, r, dur, k, t: 0, add: false }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const q = this.t / this.dur, e = 1 - (1 - q) * (1 - q), [x, y] = wp(this.x, this.y), R = this.r * R2PX * (0.15 + 0.85 * e);
    refractRing(ctx, x, y, R, 8, this.k * (1 - q));
    ctx.globalCompositeOperation = 'lighter';
    crackle(ctx, x, y, R, 0.9 * (1 - q), LIGHT, this.t, 9);
    ctx.globalAlpha = 1;
  }
}
function thunderheadBlast(x, y, r, el, fx, opts) {
  skyStrike(x, y, { lead: 0.03, r, w: 5.5, big: 1.2 + r * 0.06, color: LIGHT, disc: r * R2PX * 0.6, halo: 0.55 });
  addFx(new Lichtenberg({ w: G.world, x, y, len: r * 0.95, radial: 6, growT: 0.16, cool: 1.6 }), 'ground');
  setTimeout0(() => addFx(new Refract(x, y, r, 0.42, 0.1)), 0.06);
  sparks(x, y, 4, 22, LIGHT, 1.2, 1.1);
  puffs(x, y, 2, 6, '#262838', 14, 0.5);
  flash(0.08); light(x, y, r * 2.2, 1.6, 30, LIGHT); hitStop(0.04);
  if (opts.shake !== false) camera.shake(10);
  if (opts.sound !== false) { sfx('light'); sfx('explode', 0.8); }
  return true;
}
// a delayed call on the effect clock (stepped tests advance it; no real timers)
function setTimeout0(fn, delay) { addFx({ t: 0, update(dt) { this.t += dt; if (this.t >= delay) { fn(); return false; } return true; }, draw() {} }); }

// ---------------------------------------------------------------- L6 plasma (Ball Lightning)
// A churning ball: arcs turning inside a glow, its size breathing +-10%, a halo; every 0.2 s it throws a zap of two
// frames to up to three foes within 1.8 tiles, or to the floor when none is near.
class Zap {
  constructor(x0, y0, z0, x1, y1, z1) { this.t = 0; this.add = true; const [a, b] = wp(x0, y0, z0), [c, d] = wp(x1, y1, z1); this.p = jagPts(a, b, c, d, 0.3, 6); this.e = [c, d]; }
  update(dt) { this.t += dt; return this.t < 0.075; }
  draw(ctx) {
    const s = [{ p: this.p, w: 1 }];
    drawBolt(ctx, s, LIGHT, 1, 2, '#ffffff', 1, 0.8, BLUE);
    glow(ctx, this.e[0], this.e[1], 7, BLUE, 0.5); if (this.t < 0.02) hot(ctx, this.e[0], this.e[1], 3, '#ffffff', 1);
    ctx.globalAlpha = 1;
  }
}
const plasmaShape = {
  draw(ctx, x, y, a, s, E, t, extra) {
    const op = ctx.globalCompositeOperation, b = 1 + 0.1 * noise2(t * 9, 3.1), r = 12 * s * b;
    ctx.globalCompositeOperation = 'source-over'; // a dark bed so the arcs read on any floor
    ctx.globalAlpha = 0.45; ctx.drawImage(puffSprite('#060a24', 1), x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y, 30 * s, deep(BLUE, 0.45), 0.4);
    glow(ctx, x, y, 14 * s * b, '#2c48d8', 0.5);
    for (let i = 0; i < 5; i++) { // arcs churning inside the ball and licking past its skin, on noisy (not even) turns
      const q = t * (6 + i * 2.3) * (i % 2 ? 1 : -1) + i * 1.7 + noise2(t * 3 + i, i * 5.1) * 1.6, q2 = q + 1.8 + noise2(t * 5, i * 3.3) * 0.9, out = i < 2 ? 1.55 : 1;
      const pts = jagPts(x + Math.cos(q) * r * out, y + Math.sin(q) * r * 0.85 * out, x + Math.cos(q2) * r * 0.5, y + Math.sin(q2) * r * 0.5, 0.45, 3);
      drawBolt(ctx, [{ p: pts, w: 0.7 }], LIGHT, 0.9, 2.2, '#e8f0ff', 1, 0.6, deep(BLUE, 0.3));
    }
    hot(ctx, x, y, 7 * s * b, LIGHT, 0.45);
    hot(ctx, x, y, 3 * s, '#ffffff', 1); // the only white: a pinpoint heart
    ctx.globalAlpha = 0.35 + 0.2 * noise2(t * 13, 7); ctx.strokeStyle = LIGHT; ctx.lineWidth = 1; // a broken skin
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.2, r * 1.05, 0, t * 3, t * 3 + 3.6); ctx.stroke();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
  },
  trail(x, y, z, E, dt, s) {
    if (Math.random() < dt * 30) spawn({ type: 'ember', x: x + rand(-0.08, 0.08), y: y + rand(-0.08, 0.08), z: z + rand(-4, 4), vz: rand(-10, 10), life: rand(0.2, 0.4), size: rand(0.6, 1.1), ramp: ['#ffffff', LIGHT, BLUE], add: true, seed: rand(9) });
  },
};
function plasmaTick(pr, dt) {
  if ((pr.zapT = (pr.zapT ?? 0.05) - dt) > 0) return;
  pr.zapT = 0.2;
  const w = pr.world, foes = w.hostiles(pr.team, pr.x, pr.y, 1.8).slice(0, 3);
  if (foes.length) for (const f of foes) addFx(new Zap(pr.x, pr.y, pr.z, f.x, f.y, 24));
  else for (let i = 0; i < 2; i++) { const a = rand(TAU), d = rand(0.5, 1.2), x = pr.x + Math.cos(a) * d, y = pr.y + Math.sin(a) * d; if (w.map.isFloor(x, y)) { addFx(new Zap(pr.x, pr.y, pr.z, x, y, 0)); sparks(x, y, 0, 2, LIGHT, 0.5); } }
  light(pr.x, pr.y, 3, 1, pr.z, LIGHT);
}

// ---------------------------------------------------------------- L7 arcs crawling on shocked bodies
class ArcCrawl { // one small, crisp arc crawling over the body, re-jagged every 2-3 frames
  constructor(c) { Object.assign(this, { c, t: 0, left: 0.5, add: true, hold: 0, arc: null }); }
  update(dt) {
    const c = this.c;
    this.t += dt; this.left -= dt;
    if (Math.random() < dt * 3) sparks(c.x, c.y, rand(14, 36), 1, LIGHT, 0.4);
    if (c.dead || this.left <= 0) { c._arc = null; return false; }
    if ((this.hold -= dt * 60) <= 0) {
      this.hold = randi(2, 3);
      const sc = c.scale || 1, h = Math.min(110, (c.spriteH || 40) * sc * 0.8), bw = 7 * sc, [x, y] = wp(c.x, c.y);
      const z0 = rand(h * 0.3, h * 0.9), a = rand(TAU), len = h * rand(0.3, 0.45), x0 = x + rand(-bw, bw);
      this.arc = jagPts(x0, y - z0, x0 + Math.cos(a) * len * 0.6, y - clamp(z0 + Math.sin(a) * len, 6, h), 0.45, 3);
    }
    return true;
  }
  draw(ctx) {
    if (!this.arc) return;
    const a = Math.min(1, this.left / 0.15);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.7 * a; ctx.lineWidth = 3; strokePts(ctx, this.arc);
    ctx.strokeStyle = '#e8f0ff'; ctx.globalAlpha = a; ctx.lineWidth = 1.2; strokePts(ctx, this.arc);
    ctx.globalAlpha = 1;
  }
}
function tameHit(tgt, col) { // combat's own hit motes (white 'glow' puffs) for this element: smaller, in its colour
  for (let i = particles.length - 1, n = 0; i >= 0 && n < 30; i--, n++) {
    const q = particles[i];
    if (q.type === 'glow' && q.add && Math.abs(q.x - tgt.x) < 0.7 && Math.abs(q.y - tgt.y) < 0.7 && /^#fff/i.test(q.color || '')) { q.color = col; q.size *= 0.55; q.size1 *= 0.55; }
  }
}
let arcLive = 0;
function arcHit(src, tgt, dmg, el) {
  if (el !== 'light' || !fromHero(src) || tgt.isPlayer || tgt.dead) return;
  tgt.flash = Math.min(tgt.flash || 0, 0.05); // (combat's white silhouette flash: a 3-frame beat, not a cotton ball)
  tameHit(tgt, BLUE);
  if (tgt._arc) { tgt._arc.left = 0.5; return; }
  if (arcLive >= (G.touch ? 6 : 14)) return;
  arcLive++;
  const e = new ArcCrawl(tgt), up = e.update.bind(e);
  e.update = (dt) => { const r = up(dt); if (!r) arcLive--; return r; };
  tgt._arc = addFx(e);
}

// ---------------------------------------------------------------- L8 Static Field dome
// A hemisphere of tight crackle over the caster: no shell, no fog, only arcs. Many short jagged arcs skitter over the
// dome's skin (the far side dimmer), a few run the whole way from the crackling floor rim to the crown, re-struck on
// frame holds; a small star flares at the crown as they meet.
class StaticDome {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.5, add: true, arcs: [] }); this.R = r * R2PX; this.H = this.R * 0.62;
    addFx({ add: true, update: () => this.t < this.dur, draw: (ctx) => { // the rim on the floor layer: walls in front hide it
      const k = this.t / this.dur, [x, y] = wp(this.x, this.y); crackle(ctx, x, y, this.R, k < 0.08 ? k / 0.08 : 1 - (k - 0.08) / 0.92, LIGHT, this.t, 2);
    } }, 'ground');
  }
  at(th, ph) { const [x, y] = wp(this.x, this.y); return [x + Math.cos(th) * this.R * Math.cos(ph), y + Math.sin(th) * this.R * ISO * Math.cos(ph) - this.H * Math.sin(ph)]; }
  path(arc) { // along the dome from ph0 to ph1, every span jagged tight
    const out = [], n = arc.long ? 6 : 3;
    let [px, py] = this.at(arc.th, arc.ph0);
    out.push(px, py);
    for (let i = 1; i <= n; i++) {
      const f = i / n, ph = arc.ph0 + (arc.ph1 - arc.ph0) * f, [x, y] = this.at(arc.th + arc.tw * f, ph);
      const seg = jagPts(px, py, x, y, 0.42, 3); for (let j = 2; j < seg.length; j++) out.push(seg[j]);
      px = x; py = y;
    }
    return out;
  }
  update(dt) {
    this.t += dt;
    const go = (long) => {
      const th = rand(TAU), ph0 = long ? 0 : rand(0, 1.2), [gx, gy] = this.at(th, 0), map = G.world && G.world.map;
      if (map && !map.isFloor(...tileOf(gx + (wp(this.x, this.y)[0] - gx) * Math.sin(ph0) * 0.5, gy + (wp(this.x, this.y)[1] - gy) * Math.sin(ph0) * 0.5))) return; // (not over a wall)
      const arc = { th, long, ph0, ph1: long ? Math.PI / 2 * 0.98 : Math.min(Math.PI / 2, ph0 + rand(0.25, 0.5)), tw: long ? rand(-0.3, 0.3) : rand(-0.35, 0.35), t: 0, life: rand(0.05, 0.11), hold: 0 };
      arc.far = Math.sin(th) < -0.2; // the far side of the dome, behind the caster: dimmer
      arc.p = this.path(arc); this.arcs.push(arc);
      if (long && Math.random() < 0.6) { const [tx, ty] = tileOf(...this.at(th, 0)); sparks(tx, ty, 0, 2, LIGHT, 0.6); }
    };
    if (this.t < 0.32 && Math.random() < dt * 18) go(true); // the whole way, rim to crown
    if (this.t < 0.36) for (let i = 0; i < 3; i++) if (Math.random() < dt * 40) go(false); // skittering over the skin
    for (const a of this.arcs) { a.t += dt; if ((a.hold -= dt * 60) <= 0) { a.hold = HOLDS[randi(0, 4)]; a.p = this.path(a); } }
    this.arcs = this.arcs.filter((a) => a.t < a.life);
    light(this.x, this.y, this.r * 1.3, 0.9 * (1 - this.t / this.dur), 30, LIGHT);
    return this.t < this.dur;
  }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.08 ? k / 0.08 : 1 - (k - 0.08) / 0.92, [x, y] = wp(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter'; // (the radius is a crackling rim on the floor layer, not a halo)
    for (const arc of this.arcs) drawBolt(ctx, [{ p: arc.p, w: arc.long ? 0.8 : 0.55 }], LIGHT, (1 - arc.t / arc.life) * (arc.far ? 0.45 : 1), 2.4, '#ffffff', 1, 0.5, deep(BLUE, 0.3));
    const st = this.t - 0.2;
    if (st > 0 && st < 0.22) { const q = st / 0.22, [cx, cy] = this.at(0, Math.PI / 2); glow(ctx, cx, cy, 12, BLUE, 0.6 * (1 - q)); star(ctx, cx, cy, 18 * (0.7 + 0.5 * q), LIGHT, 0.85 * (1 - q), 0.3); }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const st = this.t - 0.2; if (st > 0 && st < 0.05) { const [cx, cy] = this.at(0, Math.PI / 2); hot(ctx, cx, cy, 3.5, '#ffffff', 1); ctx.globalAlpha = 1; } }
}

// ---------------------------------------------------------------- L9 spark shower (lightning blasts)
class Pop { // a lightning blast's pop: two frames of white, a short blue star, a crackling edge out to the blast radius
  constructor(x, y, r, col) { Object.assign(this, { x, y, r, col, t: 0, add: true, seed: randi(0, 9) }); }
  update(dt) { this.t += dt; return this.t < 0.3; }
  draw(ctx) {
    const k = this.t / 0.3, [x, y] = wp(this.x, this.y), e = 1 - (1 - k) * (1 - k), rr = Math.min(1.3, this.r);
    if (k < 0.3) star(ctx, x, y - 8, 20 * rr, this.col, 0.85 * (1 - k / 0.3), 0.4);
    glow(ctx, x, y - 6, 14 * rr, BLUE, 0.5 * (1 - k));
    crackle(ctx, x, y, this.r * R2PX * (0.25 + 0.75 * e), 1 - k, this.col, this.t, this.seed);
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { if (this.t < 0.034) { const [x, y] = wp(this.x, this.y); hot(ctx, x, y - 8, 4 + 3 * Math.min(1.3, this.r), '#ffffff', 1); ctx.globalAlpha = 1; } }
}
function sparkBlast(x, y, r, el, fx, opts) {
  if (el !== 'light' || !(fx === 'explosion' || fx === 'lightning' || fx === 'storm')) return false;
  addFx(new Pop(x, y, r, LIGHT));
  sparks(x, y, 10, Math.min(30, 10 + r * 11), LIGHT, 0.9 + r * 0.45, 1.2);
  light(x, y, 3 + r * 2.5, 1.4, 20, LIGHT);
  if (opts.shake !== false) camera.shake(Math.min(10, 2 + r * 3 * (opts.shakeMul ?? 1)));
  if (opts.sound !== false) sfx(r > 1.2 ? 'explode' : 'light', Math.min(1, 0.5 + r * 0.25));
  return true;
}

// ---------------------------------------------------------------- L10 braided lightning beam
// Three bolts braid round the beam's line on noisy turns (no even sine), tapering to both ends, a dark hairline under
// them; pulses run down it, a small star caps the far end. No white bar: the braid itself is the beam.
const BRAID = [[], [], []];
function braidDraw(ctx, bm, ax, ay, bx, by) {
  const t = bm.t, L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L, n = Math.max(8, Math.floor(L / 8));
  // (the Lancer's own energy lance fills the line itself: the braid winds round it, never over its middle)
  const lance = !!SKILLS[bm.o?.sk]?.m?.lance, amp = lance ? 20 : 12, step = Math.floor(t * 30);
  for (let s = 0; s < 3; s++) {
    const pts = BRAID[s]; pts.length = 0;
    for (let i = 0; i <= n; i++) {
      const f = i / n, env = Math.sin(Math.PI * Math.min(1, f * 1.12)), ph = f * L * 0.045 - t * 22 + (s * TAU) / 3;
      const off = (Math.sin(ph + 0.8 * noise2(f * 4 + s * 7, t * 3)) * 0.75 + noise2(f * L * 0.05 + s * 11, step * 0.7) * 0.45) * amp * env;
      pts.push(ax + (bx - ax) * f + nx * off, ay + (by - ay) * f + ny * off);
    }
  }
  const run = (pts, w, prof) => { // tapered: chunks of a few points, thick mid-beam, thin at both ends
    const m = pts.length / 2 - 1;
    for (let c = 0; c < m; c += 3) {
      const e = Math.sin(Math.PI * Math.min(1, ((c + 1.5) / m) * 1.12));
      ctx.lineWidth = Math.max(1, Math.round(w * (prof + (1 - prof) * e)));
      ctx.beginPath(); ctx.moveTo(pts[c * 2], pts[c * 2 + 1]);
      for (let i = c + 1; i <= Math.min(m, c + 3); i++) ctx.lineTo(pts[i * 2], pts[i * 2 + 1]);
      ctx.stroke();
    }
  };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#060818'; ctx.globalAlpha = lance ? 0.2 : 0.3;
  for (const pts of BRAID) run(pts, 4, 0.4);
  ctx.globalCompositeOperation = 'lighter';
  if (!lance) { ctx.strokeStyle = deep(BLUE, 0.5); ctx.globalAlpha = 0.22; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  BRAID.forEach((pts, s) => {
    ctx.strokeStyle = BLUE; ctx.globalAlpha = lance ? 0.5 : 0.6; run(pts, 4, 0.3);
    ctx.strokeStyle = s ? '#6f9cff' : '#bcd4ff'; ctx.globalAlpha = 0.95; run(pts, s ? 1.4 : 1.8, 0.55);
  });
  for (let j = 0; j < 3; j++) { const f = (t * 3 + j / 3) % 1, i = Math.round(f * n) * 2, pts = BRAID[j]; hot(ctx, pts[i], pts[i + 1], 4.5, '#cfe0ff', 0.8); } // pulses riding the strands
  glow(ctx, ax, ay, 11, BLUE, 0.6); hot(ctx, ax, ay, 3, '#ffffff', 1);
  glow(ctx, bx, by, 16, BLUE, 0.6); star(ctx, bx, by, 14 + 3 * noise2(t * 20, 1), LIGHT, 0.85, t * 5); hot(ctx, bx, by, 3, '#ffffff', 1);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
function braidTick(bm, dt) {
  const s = bm.src;
  for (const [ex, ey] of bm.ends) {
    if (Math.random() < dt * 14) { // arcs leap off the beam to the floor
      const f = rand(0.25, 0.9), bx = s.x + (ex - s.x) * f, by = s.y + (ey - s.y) * f, a = Math.atan2(ey - s.y, ex - s.x) + (Math.random() < 0.5 ? 1 : -1) * rand(1, 1.9), d = rand(0.6, 1.3);
      const gx = bx + Math.cos(a) * d, gy = by + Math.sin(a) * d;
      if (bm.world.map.isFloor(gx, gy)) forkStrike(bx, by, 22, gx, gy, 0, { color: LIGHT, w: 1.6, branches: 1, dur: 0.12 });
    }
    if (Math.random() < dt * 40) sparks(ex, ey, 16, 1, LIGHT, 0.7);
    light(ex, ey, 2.8, 1.1, 16, LIGHT);
  }
  return true;
}

// ---------------------------------------------------------------- L11 lightning warp
// The caster's spot squashes into a column of light, a bolt joins both spots for three frames, the arrival bursts.
class Warp {
  constructor(x, y, col) { Object.assign(this, { x, y, col, t: 0, add: true }); }
  update(dt) { this.t += dt; return this.t < 0.22; }
  draw(ctx) {
    const k = this.t / 0.22, [x, y] = wp(this.x, this.y), h = 60 + 110 * k, w = 1.8 * (1 - k) + 0.4;
    streak(ctx, x, y - 30 - h * 0.25, h, w * 2.2, this.col, 1 - k, Math.PI / 2);
    streak(ctx, x, y - 30 - h * 0.25, h * 0.8, w, '#ffffff', 1 - k, Math.PI / 2);
    ctx.globalAlpha = 1;
  }
}
function warpBlink(p, x0, y0, x1, y1) {
  addFx(new Warp(x0, y0, LIGHT));
  forkStrike(x0, y0, 30, x1, y1, 30, { color: LIGHT, w: 2.4, branches: 1, dur: 0.07, contact: false });
  addFx(new Pop(x1, y1, 1.1, LIGHT));
  sparks(x1, y1, 20, 10, LIGHT, 0.9);
  light(x1, y1, 3.5, 1.5, 30, LIGHT);
  return true;
}

// ---------------------------------------------------------------- H1 god rays on holy ground
// Soft shafts of light slant down from above onto the zone, dust motes drifting in them; a clear ring of its radius.
let shaftImg = null;
function shaftSprite() { // 32 x 128: warm light fading down its length, soft at the sides
  if (shaftImg) return shaftImg;
  const c = spriteCanvas(32, 128), x = c.getContext('2d');
  for (let i = 0; i < 32; i++) {
    const side = Math.pow(Math.sin((Math.PI * (i + 0.5)) / 32), 1.6), g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,236,170,0)'); g.addColorStop(0.35, `rgba(255,236,170,${0.55 * side})`); g.addColorStop(1, `rgba(255,248,220,${0.9 * side})`);
    x.fillStyle = g; x.fillRect(i, 0, 1, 128);
  }
  return (shaftImg = frozen(c));
}
class Shafts {
  constructor(ar) {
    Object.assign(this, { ar, t: 0, add: true });
    this.s = Array.from({ length: Math.max(3, Math.round(ar.r * 2.2)) }, () => ({ a: rand(TAU), d: Math.sqrt(Math.random()) * ar.r * 0.8, ph: rand(TAU), w: rand(22, 40), sp: rand(0.5, 1.1) }));
  }
  update(dt) { this.t += dt; const ar = this.ar; return !(ar.t >= ar.dur || (ar.follow && ar.follow.dead) || !ar.world.hazards.includes(ar)); }
  draw(ctx) {
    const ar = this.ar, k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), img = shaftSprite();
    for (const s of this.s) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.t * s.sp + s.ph)), [x, y] = wp(ar.x + Math.cos(s.a) * s.d, ar.y + Math.sin(s.a) * s.d), h = 190;
      floorGlow(ctx, x, y, s.w * 0.9, '#ffe9a0', 0.35 * k * a); // where the shaft lands
      ctx.globalAlpha = 0.75 * k * a;
      const T = ctx.getTransform();
      ctx.translate(x, y); ctx.transform(1, 0, -0.32, 1, 0, 0); // slanting in from the upper left
      ctx.drawImage(img, -s.w / 2, -h, s.w, h);
      ctx.setTransform(T);
    }
    ctx.globalAlpha = 1;
  }
}
const godrays = {
  areaTick(ar, dt) {
    if (!ar._shafts) ar._shafts = addFx(new Shafts(ar));
    if (Math.random() < dt * 14 * ar.r) { // dust motes in the light
      const a = rand(TAU), d = Math.sqrt(Math.random()) * ar.r;
      spawn({ type: 'ember', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: rand(20, 90), vx: rand(0.1, 0.25), vy: rand(-0.05, 0.05), vz: rand(-12, -4), life: rand(1, 1.8), size: rand(0.5, 0.9), ramp: ['#fff6d8', '#ffd860'], add: true, fl: 6, seed: rand(9) });
    }
    light(ar.x, ar.y, ar.r * 1.4, 0.4, 20, '#ffd860');
    return true;
  },
  areaDraw(ctx, ar) {
    const k = Math.min(1, ar.t * 4) * Math.min(1, (ar.dur - ar.t) * 2), [x, y] = wp(ar.x, ar.y), R = ar.r * R2PX;
    ctx.globalCompositeOperation = 'source-over'; // a dark groove under the gold ring: it reads on any floor
    ctx.strokeStyle = '#1a0e02'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, x, y, R * 1.05, '#ffd860', 0.16 * k);
    ring(ctx, x, y, R, '#ffc848', 0.9 * k);
    ctx.strokeStyle = '#fff0b0'; ctx.globalAlpha = 0.9 * k; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#fff3c8'; ctx.lineWidth = 1; ctx.globalAlpha = 0.5 * k; // a fine engraved ring inside, turning
    ctx.setLineDash([10, 7]); ctx.lineDashOffset = -ar.t * 14;
    ctx.beginPath(); ctx.ellipse(x, y, R * 0.82, R * 0.82 * ISO, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    return true;
  },
};

// ---------------------------------------------------------------- H2 holy feathers
function featherFall(x, y, n, spread = 0.9, z0 = 90) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * spread;
    spawn({ type: 'flake', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: z0 + rand(0, 60), vx: rand(-0.25, 0.25), vy: rand(-0.25, 0.25), vz: rand(-34, -18), g: 0, drag: 0.4, life: rand(1.2, 2), size: rand(2.4, 3.4), long: 3.4, rot: rand(TAU), vr: rand(-3, 3), ramp: ['#fffaf0', '#fff0c0', '#ffd88a'], alpha: 0.95,
      upd: (p, dt) => { p.vx += Math.sin(p.life * 4 + p.rot) * dt * 0.8; if (p.z < 1) { p.z = 1; p.vz = 0; p.vr *= 0.9; } } });
    if (i % 3 === 0) spawn({ type: 'ember', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: z0 * 0.6 + rand(0, 40), vz: rand(-20, -8), life: rand(0.6, 1.1), size: rand(0.6, 1), ramp: ['#ffffff', '#ffd860'], add: true, seed: i });
  }
}
class HolyColumn {
  constructor(x, y) { Object.assign(this, { x, y, t: 0, add: true }); }
  update(dt) { this.t += dt; light(this.x, this.y, 3, 1 - this.t / 0.7, 40, '#ffe9a0'); return this.t < 0.7; }
  draw(ctx) {
    const k = this.t / 0.7, a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85, [x, y] = wp(this.x, this.y), img = shaftSprite();
    ctx.globalAlpha = 0.42 * a; ctx.drawImage(img, x - 22, y - 200, 44, 200);
    floorGlow(ctx, x, y, 36, deep('#ffd860', 0.3), 0.45 * a);
    ctx.globalAlpha = 1;
  }
}
class FeatherTrail { // feathers shed along a dash
  constructor(p) { Object.assign(this, { p, t: 0, add: true }); }
  update(dt) { this.t += dt; if (Math.random() < dt * 30) featherFall(this.p.x, this.p.y, 1, 0.3, 30); return this.t < 0.45; }
  draw() {}
}
function featherBlade(ctx, rn, f, x, y) {
  const [px, py] = wp(x, y, f.z), op = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  streak(ctx, px + 6, py - 18, 46, 1.2, '#ffd860', 0.6, Math.PI / 2 + 0.25);
  glow(ctx, px, py, 16, '#ffd860', 0.7);
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff6dc';
  ctx.save(); ctx.translate(px, py); ctx.rotate(0.25);
  ctx.beginPath(); ctx.ellipse(0, -8, 3.2, 11, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#c89020'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -18); ctx.stroke();
  ctx.restore();
  hot(ctx, px, py + 2, 5, '#ffffff', 1);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
  return true;
}

// ---------------------------------------------------------------- holy crosses on hits, Fist of the Heavens
let lastCross = -1, crossTok = 4;
function crossHit(src, tgt, dmg, el) {
  if (el !== 'holy' || !fromHero(src) || tgt.isPlayer) return;
  tgt.flash = Math.min(tgt.flash || 0, 0.05);
  tameHit(tgt, '#d0a030');
  const now = G.time || 0;
  crossTok = Math.min(3, crossTok + Math.max(0, now - lastCross) * 10); lastCross = now; // a few at once, a dozen a second
  if (crossTok < 1 || (tgt._xf && now - tgt._xf < 0.3)) return;
  crossTok--; tgt._xf = now;
  crossFlare(tgt.x, tgt.y, Math.min(60, (tgt.spriteH || 40) * (tgt.scale || 1) * 0.55), { s: 0.6 });
}
function fistStrike(x, y, E, p, i) {
  skyStrike(x, y, { color: '#ffc040', w: 4, r: 0.95, big: 0.85, halo: 0.6 });
  setTimeout0(() => { // holy bolts radiate out from the strike
    const n = 5, a0 = rand(TAU);
    for (let j = 0; j < n; j++) { const a = a0 + (j / n) * TAU; crossFlare(x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 10, { s: 0.55, dur: 0.38, vx: Math.cos(a) * 4.2, vy: Math.sin(a) * 4.2 }); }
  }, 0.14);
  sfx('light', 0.6); sfx('holy', 0.4);
  return true;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
const near = (foes, i) => foes[i % foes.length];
const sk = (cls, name) => Object.values(SKILLS).find((s) => s.classId === cls && s.name === name);
const cast = (p, cls, name, x, y) => { const s = sk(cls, name); p.aim = [x, y]; p.castLock = 0; return castSkill(p, s, 10, x, y); };
const mid = (foes) => [foes.reduce((a, f) => a + f.x, 0) / foes.length, foes.reduce((a, f) => a + f.y, 0) / foes.length];

export const DEFS = {
  fx: {
    forkbolt: {
      name: 'Forked Chain Lightning', cat: 'lightning', biome: 'storm', cls: 'wizard', at: [3, 9, 18],
      desc: 'The canonical bolt: a trunk with peeling branches re-jagged on a 2-1-3 frame hold; branches fade before the trunk, which erodes into motes. Dark underlay, emissive white core, contact sparks and scorch; chain hops 60 ms apart.',
      uses: 'Every lightning and holy chain (Chain Lightning, Constellation Shot, Radiant Cascade, Storm Wolves, Thundering rings), Lightning Bolt.',
      demo(w, p, foes) { cast(p, 'wizard', 'Chain Lightning', foes[0].x, foes[0].y); },
    },
    stepleader: {
      name: 'Step-Leader Sky Strike', cat: 'lightning', biome: 'void', cls: 'wizard', at: [5, 10, 24],
      desc: 'Faint leaders feel their way down out of the sky; the return stroke answers with a blinding forked trunk, a white flash disc on the floor, a shock ring a beat later, sparks, smoke and a scorch.',
      uses: 'Wrath of the Sky (Wizard), Fist of the Heavens (Paladin, in gold), Thunderhead.',
      demo(w, p, foes) { skyStrike(foes[0].x, foes[0].y, { r: 1 }); skyStrike(foes[3].x, foes[3].y, { r: 1, lead: 0.2 }); },
    },
    lichtenberg: {
      name: 'Thunderroot (Lichtenberg Figure)', cat: 'lightning', biome: 'storm', cls: 'totem_master', at: [8, 18, 60],
      desc: 'NEW ABILITY. An arc drops from the staff to the floor, then a branching discharge tree grows along the floor toward the aim, tapering to its tips, blazing white, striking every foe it reaches, then cooling white -> cyan -> violet -> a 1 px steel-blue thread gone in 0.3 s, leaving a faint scorch.',
      uses: 'Thunderroot (Totem Master, replaces his Lightning Bolt).',
      demo(w, p, foes) { cast(p, 'totem_master', 'Thunderroot', foes[1].x, foes[1].y); },
    },
    lattice: {
      name: 'Storm Lattice', cat: 'lightning', biome: 'void', cls: 'totem_master', at: [6, 30, 80],
      desc: 'NEW ABILITY. A web of lightning snaps in link by link between every foe in reach (and the staff), then crackles for 1.5 s, pulses running along the links, the nodes glowing and shocked every 0.3 s.',
      uses: 'Storm Lattice (Totem Master, replaces his Chain Lightning).',
      demo(w, p, foes) { cast(p, 'totem_master', 'Storm Lattice', foes[0].x, foes[0].y); },
    },
    thunderhead: {
      name: 'Thunderhead', cat: 'lightning', biome: 'storm', cls: 'totem_master', at: [40, 73, 92], focus: [3.6, -0.4],
      desc: 'NEW ABILITY. A heavy slate storm cloud gathers over the spot, churning and lit from inside, its shadow on the floor, drizzle falling, a crackling edge at the radius; then one great forked bolt (bloom capped at 0.6 of the radius, a beat of hit-stop), a Lichtenberg spread, a refracting crackle ring, sparks and smoke.',
      uses: 'Thunderhead (Totem Master, replaces his Earthquake).',
      demo(w, p, foes) { const [x, y] = mid(foes); cast(p, 'totem_master', 'Thunderhead', x, y); },
    },
    plasma: {
      name: 'Plasma Ball Lightning', cat: 'lightning', biome: 'void', cls: 'wizard', at: [12, 24, 40],
      desc: 'A churning plasma ball: tapered arcs on noisy turns inside a deep blue breathing body, white only in a pinpoint heart; every 0.2 s it zaps up to three foes within 1.8 tiles for two frames, or the floor when none is near.',
      uses: 'Ball Lightning (Wizard).',
      demo(w, p, foes) { cast(p, 'wizard', 'Ball Lightning', foes[1].x, foes[1].y); },
    },
    arccrawl: {
      name: 'Electrified Bodies', cat: 'lightning', biome: 'storm', cls: 'wizard', at: [3, 12, 28],
      desc: 'One small, crisp arc crawls over a body for 0.5 s after a lightning hit, re-jagged every 2-3 frames at a new spot on its silhouette, a spark falling now and then.',
      uses: 'Every lightning hit by the hero or his pets.',
      demo(w, p, foes) { for (const f of foes.slice(0, 4)) hit(p, f, 1, 'light', { silent: true }); },
    },
    staticdome: {
      name: 'Static Field Dome', cat: 'lightning', biome: 'storm', cls: 'wizard', at: [6, 14, 26], focus: [0.8, -0.6],
      desc: 'A hemisphere of tight crackle, no shell and no fog: jagged arcs jump from a crackling floor rim (the radius) up the dome to its crown, re-struck on frame holds, where a small star flares.',
      uses: 'Static Field (Wizard).',
      demo(w, p, foes) { cast(p, 'wizard', 'Static Field', foes[0].x, foes[0].y); },
    },
    sparkshower: {
      name: 'Welding Spark Shower', cat: 'lightning', biome: 'void', cls: 'wizard', at: [2, 8, 20],
      desc: 'Lightning blasts pop (two frames of white, a blue star) and throw sparks with white-hot heads and blue tails on gravity arcs that bounce twice on the floor; a crackling edge runs out to the blast radius.',
      uses: 'Every lightning explosion (Lightning Kick, Storm Dive, shocking procs, monsters).',
      demo(w, p, foes) { explosionFx(foes[0].x, foes[0].y, 1.2, 'light', 'explosion'); explosionFx(foes[3].x, foes[3].y, 0.8, 'light', 'lightning'); },
    },
    braidbeam: {
      name: 'Braided Arc Beam', cat: 'lightning', biome: 'storm', cls: 'lancer', at: [6, 16, 30],
      desc: 'A channelled lightning beam as three blue bolts braiding round its line on noisy turns, tapering to both ends over a dark hairline, pulses riding the strands, a small star capping the far end; arcs leap off it to the floor.',
      uses: 'Storm Lance (Lancer).',
      demo(w, p, foes) { cast(p, 'lancer', 'Storm Lance', foes[0].x, foes[0].y); },
    },
    warpstreak: {
      name: 'Lightning Warp', cat: 'lightning', biome: 'void', cls: 'wizard', at: [2, 5, 12], focus: [2, -0.4],
      desc: 'The caster squashes into a column of light, a bolt joins both spots for three frames, the arrival bursts in sparks and a ring.',
      uses: 'Teleport (Wizard), Tempest Dash (Boomerang Knight).',
      demo(w, p, foes) { cast(p, 'wizard', 'Teleport', p.x + 3.5, p.y + 0.2); },
    },
    godrays: {
      name: 'God Rays', cat: 'holy', biome: 'cathedral', cls: 'paladin', at: [20, 50, 90],
      desc: 'Soft shafts of light slant down from above onto holy ground, dust motes drifting in them; a clear gold ring marks the zone, a fine engraved ring turns inside it.',
      uses: 'Consecration, Sanctuary, Lightwell (Paladin), Inner Peace (Monk).',
      demo(w, p, foes) { const [x, y] = mid(foes); cast(p, 'paladin', 'Consecration', x, y); },
    },
    feathers: {
      name: 'Falling Feathers', cat: 'holy', biome: 'cathedral', cls: 'paladin', at: [12, 30, 60], focus: [1.4, -0.4],
      desc: 'Glowing feathers flutter down in a soft column of light; the Wings of Judgment rain falls as holy feather-blades with streaks of light behind them.',
      uses: 'Guardian Angel, Seraph Wings, Wings of Judgment (Paladin).',
      demo(w, p, foes) { cast(p, 'paladin', 'Guardian Angel', p.x + 1, p.y); const [x, y] = mid(foes); cast(p, 'paladin', 'Wings of Judgment', x, y); },
    },
    crossflare: {
      name: 'Holy Cross Flare', cat: 'holy', biome: 'cathedral', cls: 'paladin', at: [3, 8, 16],
      desc: 'A cruciform impact: a deep gold band with a bright gold line in it, level and (shorter) upright, gold diagonal spikes, white only in a pinpoint for a few frames; holy hits flare with it, and Fist of the Heavens throws them out across the floor.',
      uses: 'Every holy hit by the hero (rate-limited), Fist of the Heavens.',
      demo(w, p, foes) { for (const f of foes.slice(0, 3)) hit(p, f, 1, 'holy', { silent: true }); cast(p, 'paladin', 'Fist of the Heavens', foes[4].x, foes[4].y); },
    },
  },
  shapes: { plasma: plasmaShape },
  skill: {
    'wizard:Lightning Bolt': { beamHit(bm, ox, oy, ex, ey, oz) { forkStrike(ox, oy, oz, ex, ey, 20, { color: LIGHT, w: 3.4, branches: 4, dur: 0.32 }); return true; } },
    'wizard:Wrath of the Sky': { strike(x, y) { skyStrike(x, y, { r: 0.95 }); sfx('light', 0.6); return true; } },
    'Fist of the Heavens': { strike: fistStrike },
    'totem_master:Thunderroot': { cast: thunderroot },
    'totem_master:Storm Lattice': { cast: stormLattice },
    'totem_master:Thunderhead': {
      delayedTick(d) { if (!d._cloud) d._cloud = addEffect(new StormCloud(d), 'emissive'); return false; },
      delayedDraw(ctx, d) { cloudRing(ctx, d); return true; },
      blast: thunderheadBlast,
    },
    'wizard:Ball Lightning': { fx: 'plasma', projTick: plasmaTick },
    'wizard:Static Field': { nova(nw) { addFx(new StaticDome(nw.x, nw.y, nw.r)); sfx('light'); return true; } },
    'lancer:Storm Lance': { beamDraw: braidDraw, beamTick: braidTick },
    'wizard:Teleport': { blink: warpBlink },
    'boomerang_knight:Tempest Dash': { blink: warpBlink },
    Consecration: godrays, Sanctuary: godrays, Lightwell: godrays, 'Inner Peace': godrays,
    'Guardian Angel': { cast(p) { addFx(new HolyColumn(p.x, p.y)); featherFall(p.x, p.y, 16, 1); return undefined; } },
    'Seraph Wings': { cast(p) { featherFall(p.x, p.y, 8, 0.5, 40); addFx(new FeatherTrail(p)); return undefined; } },
    'Wings of Judgment': { rainDraw: featherBlade },
  },
  hooks: {
    // every lightning chain hops on the canonical bolt (holy ones in gold)
    chain: [(x0, y0, z0, x1, y1, z1, color, i, el) => {
      if (el !== 'light' && el !== 'holy') return false;
      forkStrike(x0, y0, z0, x1, y1, z1, { color: el === 'holy' ? GOLD : color || LIGHT, w: 3.2, branches: 2, delay: i * 0.06 });
      return true;
    }],
    blast: [sparkBlast],
    hit: [arcHit, crossHit],
  },
};

// Spell effects, lightning and holy light (docs/SPELL_FX.md). One canonical bolt (forkBolt in fxkit.js) used everywhere
// lightning shows: struck on ones, held 2-1-3 frames, the branches fading before the trunk, the end eroding into motes.
// The Totem Master's storm tree (Thunderroot, Storm Lattice, Thunderhead) is built on it.
import { G } from '../state.js';
import { spawn, addDecal } from './vfx.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { hit } from '../game/combat.js';
import { castSkill } from '../game/skillrun.js';
import { explosionFx } from './shapes.js';
import { SKILLS } from '../data/skills.js';
import { castOrigin } from './heldart.js';
import {
  forkBolt, jagPts, drawBolt, strokePts, hot, glow, ring, streak, star, floorGlow, addFx, light, flash, deep, castFlare, refractRing,
  puffSprite, rand, randi, clamp, TAU, isoX, isoY, HW, HH, ISO, R2PX, fxN, noise2,
} from './fxkit.js';
import { spriteCanvas, frozen } from '../core/util.js';

const LIGHT = '#a8ccff', BLUE = '#5b8cff', GOLD = '#ffe08a';
const wp = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const tileOf = (px, py) => [(px / HW + py / HH) / 2, (py / HH - px / HW) / 2];
const roll = (d) => (Array.isArray(d) ? rand(d[0], d[1]) : d);
const fromHero = (src) => src && (src.isPlayer || (src.owner && src.owner.isPlayer));
function sparks(x, y, z, n, col, force = 1, up = 1) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), s = rand(1.2, 4.6) * force;
    spawn({ type: 'spark', x, y, z: z + rand(-3, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(30, 170) * up, g: 480, drag: 1.1, life: rand(0.25, 0.6), size: rand(0.9, 1.7), ramp: ['#ffffff', col, deep(col, 0.3)], add: true });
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
      sparks(x1, y1, z1, 7, this.col, 0.9);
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
    if (this.contact) {
      glow(ctx, ex, ey, 26 * (1 - k * 0.5), this.col, 0.8 * a);
      if (k < 0.3) star(ctx, ex, ey, 22, '#ffffff', 1 - k / 0.3, this.t * 3);
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { // the white-hot core above the darkness
    if (!this.struck) return;
    const a = this.alpha();
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a * 0.9; ctx.lineWidth = Math.max(0.8, this.w * 0.5); ctx.lineJoin = 'round';
    ctx.beginPath(); boltPath(ctx, this.segs[0].p); ctx.stroke();
    if (this.contact) hot(ctx, this.end[0], this.end[1], 10, '#ffffff', a);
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
      light(this.x, this.y, 5 * this.big, Math.max(0, 2 - (this.t - this.lead) * 5), 30, this.col);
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
        ctx.strokeStyle = this.col; ctx.globalAlpha = 0.25 * fl; ctx.lineWidth = 4; strokePts(ctx, p, f * 0.9);
        ctx.strokeStyle = '#e8f0ff'; ctx.globalAlpha = fl; ctx.lineWidth = 1.2; strokePts(ctx, p, f * 0.9);
        glow(ctx, p[e * 2], p[e * 2 + 1], 12, this.col, fl); // the leader's feeling head
      }
      floorGlow(ctx, gx, gy, 18 * this.big * f, this.col, 0.35 * f); // the ground waits for it
    }
    if (this.t >= this.lead) {
      const u = this.t - this.lead, k = u / (this.dur - this.lead), a = u < 0.05 ? 1 : (1 - k) * (0.7 + 0.3 * Math.sin(u * 80));
      const branchA = Math.max(0, 1 - k * 2.4);
      underlay(ctx, [this.segs[0]], this.w, a);
      drawBolt(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', 1, 0.8, this.body);
      if (branchA > 0) drawBolt(ctx, this.segs.slice(1), this.col, a * branchA, this.w, '#ffffff', 1, 1, this.body);
      // the flash disc on the floor, then the shock ring a beat later
      if (u < 0.05) floorGlow(ctx, gx, gy, 50 * this.big, '#ffffff', 0.7 * (1 - u / 0.05));
      floorGlow(ctx, gx, gy, 40 * this.big, this.col, 0.55 * (1 - k));
      if (u > 0.08) { const q = Math.min(1, (u - 0.08) / 0.3), e = 1 - (1 - q) * (1 - q); ring(ctx, gx, gy, (14 + this.r * R2PX * 1.1) * e, this.col, 0.9 * (1 - q)); }
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) {
    if (this.t < this.lead) return;
    const u = this.t - this.lead, a = Math.max(0, 1 - u / (this.dur - this.lead));
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineWidth = this.w * 0.55; ctx.lineJoin = 'round';
    ctx.beginPath(); boltPath(ctx, this.segs[0].p); ctx.stroke();
    hot(ctx, this.g[0], this.g[1] - 4, 11 * this.big, '#ffffff', a);
    ctx.globalAlpha = 1;
  }
}
export function skyStrike(x, y, o) { return addFx(new SkyStrike(x, y, o)); }

// ---------------------------------------------------------------- H3 holy cross flare
// A cruciform impact: an anamorphic cross (long level streak, shorter upright one), an eight-point star and a thin ring.
class CrossFlare {
  constructor(x, y, z, o = {}) { Object.assign(this, { x, y, z, t: 0, dur: o.dur || 0.3, s: o.s || 1, col: o.color || GOLD, vx: o.vx || 0, vy: o.vy || 0, add: true, rot: rand(-0.15, 0.15) }); }
  update(dt) { this.t += dt; this.x += this.vx * dt; this.y += this.vy * dt; if (this.vx) light(this.x, this.y, 1.6, 0.6, this.z, this.col); return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9, [x, y] = wp(this.x, this.y, this.z), s = this.s * (0.7 + 0.5 * Math.sqrt(k));
    glow(ctx, x, y, 13 * s, this.col, 0.6 * a);
    for (let i = 0; i < 2; i++) { // the cross, laid twice: a hot thin core inside a wider gold band
      streak(ctx, x, y, (i ? 120 : 100) * s, (i ? 2.4 : 6) * s, i ? '#ffffff' : this.col, a, this.rot);
      streak(ctx, x, y, (i ? 72 : 60) * s, (i ? 2 : 5) * s, i ? '#ffffff' : this.col, a, this.rot + Math.PI / 2);
    }
    star(ctx, x, y, 20 * s, '#ffffff', a * 0.8, Math.PI / 4 + this.rot); // the diagonal spikes of the eight-point star
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const k = this.t / this.dur, [x, y] = wp(this.x, this.y, this.z); hot(ctx, x, y, 7 * this.s, '#ffffff', Math.max(0, 1 - k * 1.6)); ctx.globalAlpha = 1; }
}
export function crossFlare(x, y, z, o) { return addFx(new CrossFlare(x, y, z, o)); }

// ---------------------------------------------------------------- L3 Lichtenberg figure on the floor
// A discharge tree grown step by step along the floor (a dielectric-breakdown look: a biased trunk, forks peeling off
// it with shrinking budgets), blazing white-blue as it grows, then cooling through blue into faint glowing scorch. As
// it reaches a foe the foe is struck once (Thunderroot). `radial` grows n tips out from the centre (Thunderhead).
class Lichtenberg {
  constructor(o) {
    Object.assign(this, { t: 0, step: 0.28, growT: 0.3, cool: 2, col: LIGHT, segs: [], acc: 0, done: false, hitSet: new Set(), add: false }, o);
    const tips = [];
    if (this.radial) for (let i = 0; i < this.radial; i++) { const a = (i / this.radial) * TAU + rand(-0.3, 0.3); tips.push({ x: this.x, y: this.y, a, aim: a, left: this.len * rand(0.75, 1.05), g: 0 }); }
    else tips.push({ x: this.x, y: this.y, a: this.ang, aim: this.ang, left: this.len, g: 0 });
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
      this.segs.push({ x0: tp.x, y0: tp.y, x1: nx, y1: ny, b: this.t, g: tp.g });
      tp.x = nx; tp.y = ny; tp.a = a; tp.left -= this.step;
      this.reach(nx, ny);
      const fork = tp.g === 0 ? 0.3 : tp.g === 1 ? 0.17 : 0;
      if (Math.random() < fork) { const s = Math.random() < 0.5 ? -1 : 1, ba = a + s * rand(0.5, 1.1); out.push({ x: nx, y: ny, a: ba, aim: ba, left: tp.left * rand(0.3, 0.6), g: tp.g + 1 }); }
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
  path(ctx, g, lo, hi) { // the segments of generation g born between ages lo..hi
    ctx.beginPath();
    let any = false;
    for (const s of this.segs) {
      if (s.g !== g) continue;
      const age = this.t - s.b;
      if (age < lo || age >= hi) continue;
      const [ax, ay] = wp(s.x0, s.y0), [bx, by] = wp(s.x1, s.y1);
      ctx.moveTo(ax, ay); ctx.lineTo(bx, by); any = true;
    }
    return any;
  }
  draw(ctx) {
    const fade = this.end == null ? 1 : clamp(1 - (this.t - this.end) / this.cool, 0, 1), W = [2.6, 1.6, 1];
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#05060f'; // the burn left in the stone
    for (let g = 0; g < 3; g++) if (this.path(ctx, g, 0, 1e9)) { ctx.globalAlpha = 0.6 * fade; ctx.lineWidth = W[g] * 2.2; ctx.stroke(); }
    ctx.globalCompositeOperation = 'lighter';
    for (let g = 0; g < 3; g++) {
      if (this.path(ctx, g, 0, 0.16)) { // blazing
        ctx.strokeStyle = this.col; ctx.globalAlpha = 0.35; ctx.lineWidth = W[g] * 4.5; ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 1; ctx.lineWidth = W[g] * 1.1; ctx.stroke();
      }
      if (this.path(ctx, g, 0.16, 0.7)) { ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.75; ctx.lineWidth = W[g] * 1.4; ctx.stroke(); }
      if (this.path(ctx, g, 0.7, 1e9)) { ctx.strokeStyle = '#3a5ad8'; ctx.globalAlpha = 0.8 * fade * (0.8 + 0.2 * Math.sin(this.t * 7 + g)); ctx.lineWidth = W[g] * 1.15; ctx.stroke(); }
    }
    for (const tp of this.tips) { const [x, y] = wp(tp.x, tp.y); glow(ctx, x, y, 14, this.col, 0.9); } // the crawling heads
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- Thunderroot (new: Totem Master)
function thunderroot(p, sk, L, tx, ty, c) {
  const w = p.world, a = c.ang, [ox, oy, oz] = castOrigin(p, a);
  let lx = p.x + Math.cos(a) * 0.6, ly = p.y + Math.sin(a) * 0.6;
  if (!w.map.isFloor(lx, ly)) { lx = p.x; ly = p.y; }
  castFlare(ox, oy, oz, LIGHT, 1.2);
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
      underlay(ctx, seg, 1.6, a);
      drawBolt(ctx, seg, LIGHT, a, 1.6, '#ffffff', snap, 0.9, BLUE);
      // pulses run along the link
      const [ax, ay, az] = this.pos(A), [bx, by, bz] = this.pos(B), [x0, y0] = wp(ax, ay, az), [x1, y1] = wp(bx, by, bz);
      for (let j = 0; j < 2; j++) { const f = (this.t * 2.2 + j * 0.5 + i * 0.37) % 1; if (f > snap) continue; hot(ctx, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 7, '#dceaff', a); }
    });
    for (const n of this.nodes) {
      if (n.dead) continue;
      const [x, y] = wp(n.x, n.y, 26), [fx, fy] = wp(n.x, n.y);
      glow(ctx, x, y, 14 + 3 * Math.sin(this.t * 20 + n.id), LIGHT, 0.5 * end);
      ring(ctx, fx, fy, 16, LIGHT, 0.45 * end);
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) {
    const end = this.t > this.dur ? 1 - (this.t - this.dur) / 0.2 : 1;
    for (const n of this.nodes) { if (n.dead) continue; const [x, y] = wp(n.x, n.y, 26); hot(ctx, x, y, 4, '#ffffff', end * 0.8); }
    ctx.globalAlpha = 1;
  }
}
function stormLattice(p, sk, L, tx, ty, c) {
  const w = p.world, want = (sk.m.n || 5) + 1 + Math.floor((p.st && p.st.chainPlus) || 0);
  const nodes = w.hostiles(p.team, tx, ty, 4.5).filter((n) => n.targetable !== false).sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty)).slice(0, want);
  if (!nodes.length) return undefined;
  const [ox, oy, oz] = castOrigin(p, c.ang), hand = { pt: [ox, oy, oz], id: -1 };
  castFlare(ox, oy, oz, LIGHT, 1.2);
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
    ctx.globalAlpha = 0.35 * fade * grow; ctx.drawImage(puffSprite('#05060c', 0), cx - d.r * R2PX, cy - 100 - d.r * 10, d.r * R2PX * 2, d.r * 20 + 24); // the cloud's dark belly
    for (const p of this.puffs) {
      const [x, y] = this.puffAt(p, k), s = p.s * (0.65 + 0.35 * k) * grow;
      ctx.globalAlpha = 0.62 * fade * grow; // soft billows that merge into one body
      ctx.drawImage(puffSprite('#0e0f18', p.v), x - s, y - s * 0.7, s * 2, s * 1.4);
      ctx.globalAlpha = 0.32 * fade * grow; // a cold lit crown on each billow
      ctx.drawImage(puffSprite('#6a76a0', (p.v + 1) % 4), x - s * 0.6, y - s * 0.95, s * 1.2, s * 0.7);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flick) { // lit from inside
      const p = this.puffs[f.i], [x, y] = this.puffAt(p, k), a = (1 - f.t / f.life) * fade;
      glow(ctx, x, y, p.s * 2.2, '#7fa0ff', a);
      hot(ctx, x, y, p.s * 0.6, '#dceaff', a * 0.7);
      if (f.bolt) { ctx.strokeStyle = '#dceaff'; ctx.lineWidth = 1.2; ctx.globalAlpha = a; strokePts(ctx, jagPts(x - p.s * 0.6, y, x + p.s * 0.6, y + rand(-6, 6), 0.35, 5)); }
    }
    ctx.globalAlpha = 1;
  }
}
// its ground telegraph: the ring of the strike's radius, filling toward the moment it lands
function cloudRing(ctx, d) {
  const k = Math.min(1, d.t / d.delay), [x, y] = wp(d.x, d.y), R = d.r * R2PX;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.25 + 0.5 * k; ctx.strokeStyle = LIGHT; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
  floorGlow(ctx, x, y, R * k * 1.15, BLUE, 0.35 + 0.25 * k);
  ctx.globalAlpha = 0.18 + 0.12 * Math.sin(d.t * 18); ctx.fillStyle = '#9fc0ff';
  ctx.beginPath(); ctx.ellipse(x, y, R * k, R * k * ISO, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
class Refract { // the shock ring bending the scene round it
  constructor(x, y, r, dur = 0.4, k = 0.08) { Object.assign(this, { x, y, r, dur, k, t: 0, add: false }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const q = this.t / this.dur, e = 1 - (1 - q) * (1 - q), [x, y] = wp(this.x, this.y), R = (0.3 + this.r * 1.25 * e) * R2PX;
    refractRing(ctx, x, y, R, 9, this.k * (1 - q));
    ctx.globalCompositeOperation = 'lighter';
    ring(ctx, x, y, R, '#dceaff', 0.8 * (1 - q));
    ctx.globalAlpha = 1;
  }
}
function thunderheadBlast(x, y, r, el, fx, opts) {
  skyStrike(x, y, { lead: 0.03, r, w: 5, big: 1.2 + r * 0.06, color: LIGHT });
  addFx(new Lichtenberg({ w: G.world, x, y, len: r * 1.05, radial: 6, growT: 0.16, cool: 1.6 }), 'ground');
  setTimeout0(() => addFx(new Refract(x, y, r, 0.42, 0.1)), 0.06);
  sparks(x, y, 4, 34, LIGHT, 1.4, 1.2);
  puffs(x, y, 2, 6, '#262838', 14, 0.5);
  flash(0.08); light(x, y, r * 3.5, 2.4, 30, LIGHT);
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
    drawBolt(ctx, s, LIGHT, 1, 1.9, '#ffffff', 1, 1, BLUE);
    hot(ctx, this.e[0], this.e[1], 8, LIGHT, 0.9);
    ctx.globalAlpha = 1;
  }
}
const plasmaShape = {
  draw(ctx, x, y, a, s, E, t, extra) {
    const op = ctx.globalCompositeOperation, b = 1 + 0.1 * noise2(t * 9, 3.1), r = 13 * s * b;
    ctx.globalCompositeOperation = 'source-over'; // a dark bed so the arcs read on any floor
    ctx.globalAlpha = 0.35; ctx.drawImage(puffSprite('#060a24', 1), x - r * 1.5, y - r * 1.5, r * 3, r * 3);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y, 40 * s, BLUE, 0.55);
    glow(ctx, x, y, 17 * s * b, '#3a60ff', 0.7);
    ctx.lineJoin = 'round';
    for (let i = 0; i < 5; i++) { // arcs churning inside the ball and licking past its skin
      const q = t * (7 + i * 2.3) * (i % 2 ? 1 : -1) + i * 1.7, q2 = q + rand(1.6, 2.8), out = i < 2 ? 1.5 : 1;
      const pts = jagPts(x + Math.cos(q) * r * out, y + Math.sin(q) * r * 0.85 * out, x + Math.cos(q2) * r * 0.75, y + Math.sin(q2) * r * 0.75, 0.45, 4);
      ctx.strokeStyle = LIGHT; ctx.globalAlpha = 0.5; ctx.lineWidth = 3.4; strokePts(ctx, pts);
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.7 + 0.3 * Math.random(); ctx.lineWidth = 1.3; strokePts(ctx, pts);
    }
    hot(ctx, x, y, 6 * s * b, '#ffffff', 1);
    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 31); ctx.strokeStyle = LIGHT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.2, r * 1.05, 0, t * 3, t * 3 + 4.2); ctx.stroke();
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
class ArcCrawl {
  constructor(c) { Object.assign(this, { c, t: 0, left: 0.6, add: true, hold: 0, arcs: [] }); }
  update(dt) {
    const c = this.c;
    this.t += dt; this.left -= dt;
    if (Math.random() < dt * 8) sparks(c.x, c.y, rand(10, 40), 1, LIGHT, 0.5);
    if (c.dead || this.left <= 0) { c._arc = null; return false; }
    if ((this.hold -= dt * 60) <= 0) {
      this.hold = randi(2, 3);
      const h = Math.min(120, (c.spriteH || 40) * (c.scale || 1) * 0.85), bw = 9 * (c.scale || 1), [x, y] = wp(c.x, c.y);
      this.arcs = [0, 1, 2].map(() => { const z0 = rand(6, h), z1 = clamp(z0 + rand(-h * 0.6, h * 0.6), 4, h); return jagPts(x + rand(-bw, bw), y - z0, x + rand(-bw, bw) * 1.4, y - z1, 0.4, 4); });
      this.mid = [x, y - h * 0.5, h];
    }
    return true;
  }
  draw(ctx) {
    const a = Math.min(1, this.left / 0.2);
    ctx.lineJoin = 'round';
    if (this.mid) glow(ctx, this.mid[0], this.mid[1], this.mid[2] * 0.6, BLUE, 0.35 * a); // a cold sheen on the body
    for (const p of this.arcs) {
      ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.6 * a; ctx.lineWidth = 4.5; strokePts(ctx, p);
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineWidth = 1.4; strokePts(ctx, p);
    }
    ctx.globalAlpha = 1;
  }
}
let arcLive = 0;
function arcHit(src, tgt, dmg, el) {
  if (el !== 'light' || !fromHero(src) || tgt.isPlayer || tgt.dead) return;
  if (tgt._arc) { tgt._arc.left = 0.6; return; }
  if (arcLive >= (G.touch ? 6 : 14)) return;
  arcLive++;
  const e = new ArcCrawl(tgt), up = e.update.bind(e);
  e.update = (dt) => { const r = up(dt); if (!r) arcLive--; return r; };
  tgt._arc = addFx(e);
}

// ---------------------------------------------------------------- L8 Static Field dome
// A hemisphere of crackle over the caster: arcs pop from the rim and climb the dome to its crown, where a star flares.
class StaticDome {
  constructor(x, y, r) { Object.assign(this, { x, y, r, t: 0, dur: 0.55, add: true, arcs: [] }); this.R = r * R2PX; this.H = this.R * 0.62; }
  at(th, ph) { const [x, y] = wp(this.x, this.y); return [x + Math.cos(th) * this.R * Math.cos(ph), y + Math.sin(th) * this.R * ISO * Math.cos(ph) - this.H * Math.sin(ph)]; }
  update(dt) {
    this.t += dt;
    if (this.t < 0.32 && Math.random() < dt * 40) { // an arc from the rim to the crown
      const th = rand(TAU), pts = [];
      for (let i = 0; i <= 7; i++) { const ph = (i / 7) * (Math.PI / 2) * 0.98, [x, y] = this.at(th + rand(-0.12, 0.12) * (1 - i / 7), ph); pts.push(x + rand(-3, 3), y + rand(-3, 3)); }
      this.arcs.push({ p: pts, t: 0, life: rand(0.08, 0.14) });
      const [tx, ty] = tileOf(...this.at(th, 0));
      if (Math.random() < 0.5) sparks(tx, ty, 0, 2, LIGHT, 0.6);
    }
    for (const a of this.arcs) a.t += dt;
    this.arcs = this.arcs.filter((a) => a.t < a.life);
    light(this.x, this.y, this.r * 1.4, 1.2 * (1 - this.t / this.dur), 30, LIGHT);
    return this.t < this.dur;
  }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9, [x, y] = wp(this.x, this.y);
    ctx.strokeStyle = LIGHT; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.35 * a; // the dome's shell and its rim on the floor
    ctx.beginPath(); ctx.ellipse(x, y, this.R, this.H, 0, Math.PI, TAU); ctx.stroke();
    ring(ctx, x, y, this.R, LIGHT, 0.6 * a);
    floorGlow(ctx, x, y, this.R, BLUE, 0.1 * a);
    for (const arc of this.arcs) drawBolt(ctx, [{ p: arc.p, w: 1 }], LIGHT, 1 - arc.t / arc.life, 1.5, '#ffffff', 1, 0.8, BLUE);
    const st = this.t - 0.22;
    if (st > 0 && st < 0.25) { const q = st / 0.25, [cx, cy] = this.at(0, Math.PI / 2); glow(ctx, cx, cy, 30, LIGHT, 1 - q); star(ctx, cx, cy, 34 * (0.6 + q), '#ffffff', 1 - q, 0.3); }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- L9 spark shower (lightning blasts)
class Pop {
  constructor(x, y, r, col) { Object.assign(this, { x, y, r, col, t: 0, add: true }); }
  update(dt) { this.t += dt; return this.t < 0.28; }
  draw(ctx) {
    const k = this.t / 0.28, [x, y] = wp(this.x, this.y), e = 1 - (1 - k) * (1 - k);
    if (k < 0.25) { hot(ctx, x, y - 10, 24 * this.r, '#ffffff', 1 - k / 0.25); star(ctx, x, y - 10, 30 * this.r, '#dceaff', 1 - k / 0.25, 0.4); }
    ring(ctx, x, y, this.r * R2PX * e, this.col, 0.85 * (1 - k));
    floorGlow(ctx, x, y, this.r * R2PX * 0.8, BLUE, 0.4 * (1 - k));
    ctx.globalAlpha = 1;
  }
}
function sparkBlast(x, y, r, el, fx, opts) {
  if (el !== 'light' || !(fx === 'explosion' || fx === 'lightning' || fx === 'storm')) return false;
  addFx(new Pop(x, y, r, LIGHT));
  sparks(x, y, 10, Math.min(34, 12 + r * 12), LIGHT, 0.9 + r * 0.45, 1.2);
  light(x, y, 3 + r * 2.5, 1.4, 20, LIGHT);
  if (opts.shake !== false) camera.shake(Math.min(10, 2 + r * 3 * (opts.shakeMul ?? 1)));
  if (opts.sound !== false) sfx(r > 1.2 ? 'explode' : 'light', Math.min(1, 0.5 + r * 0.25));
  return true;
}

// ---------------------------------------------------------------- L10 braided lightning beam
// Three thin bolts braid round the beam's line, bright pulses run down it, a flare caps each end.
function braidDraw(ctx, bm, ax, ay, bx, by) {
  const t = bm.t, L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L, n = Math.max(6, Math.floor(L / 9));
  ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // (the Lancer's own energy lance fills the line itself: the braid winds round it, never over its middle)
  const lance = !!SKILLS[bm.o?.sk]?.m?.lance, amp = lance ? 22 : 13;
  if (!lance) { ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.25; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  for (let s = 0; s < 3; s++) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n, env = Math.sin(Math.PI * Math.min(1, f * 1.15)), off = Math.sin(f * L * 0.05 - t * 26 + (s * TAU) / 3) * amp * env + (i && i < n ? rand(-2, 2) : 0);
      pts.push(ax + (bx - ax) * f + nx * off, ay + (by - ay) * f + ny * off);
    }
    ctx.strokeStyle = deep(BLUE, 0.3); ctx.globalAlpha = lance ? 0.4 : 0.55; ctx.lineWidth = 4; strokePts(ctx, pts);
    ctx.strokeStyle = s ? LIGHT : '#e8f0ff'; ctx.globalAlpha = lance ? 0.8 : 0.95; ctx.lineWidth = 1.5; strokePts(ctx, pts);
  }
  if (!lance) { ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  for (let j = 0; j < 3; j++) { const f = (t * 3 + j / 3) % 1; hot(ctx, ax + (bx - ax) * f, ay + (by - ay) * f, lance ? 6 : 9, '#e8f0ff', lance ? 0.6 : 0.9); }
  glow(ctx, ax, ay, 16, LIGHT, 0.8); hot(ctx, ax, ay, 6, '#ffffff', 1);
  glow(ctx, bx, by, 26, LIGHT, 0.9); star(ctx, bx, by, 22 + 4 * Math.sin(t * 40), '#ffffff', 0.9, t * 5);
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
    ctx.globalAlpha = 0.6 * a; ctx.drawImage(img, x - 26, y - 200, 52, 200);
    floorGlow(ctx, x, y, 40, '#ffd860', 0.5 * a);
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
  const now = G.time || 0;
  crossTok = Math.min(4, crossTok + Math.max(0, now - lastCross) * 12); lastCross = now; // a few at once, a dozen a second
  if (crossTok < 1 || (tgt._xf && now - tgt._xf < 0.3)) return;
  crossTok--; tgt._xf = now;
  crossFlare(tgt.x, tgt.y, Math.min(60, (tgt.spriteH || 40) * (tgt.scale || 1) * 0.55), { s: 0.8 });
}
function fistStrike(x, y, E, p, i) {
  skyStrike(x, y, { color: '#ffc040', w: 4, r: 0.95, big: 0.85 });
  setTimeout0(() => { // holy bolts radiate out from the strike
    const n = 7, a0 = rand(TAU);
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
      name: 'Forked Chain Lightning', cat: 'lightning', cls: 'wizard', at: [3, 9, 18],
      desc: 'The canonical bolt: a trunk with peeling branches re-jagged on a 2-1-3 frame hold; branches fade before the trunk, which erodes into motes. Dark underlay, emissive white core, contact sparks and scorch; chain hops 60 ms apart.',
      uses: 'Every lightning and holy chain (Chain Lightning, Constellation Shot, Radiant Cascade, Storm Wolves, Thundering rings), Lightning Bolt.',
      demo(w, p, foes) { cast(p, 'wizard', 'Chain Lightning', foes[0].x, foes[0].y); },
    },
    stepleader: {
      name: 'Step-Leader Sky Strike', cat: 'lightning', cls: 'wizard', at: [5, 10, 24],
      desc: 'Faint leaders feel their way down out of the sky; the return stroke answers with a blinding forked trunk, a white flash disc on the floor, a shock ring a beat later, sparks, smoke and a scorch.',
      uses: 'Wrath of the Sky (Wizard), Fist of the Heavens (Paladin, in gold), Thunderhead.',
      demo(w, p, foes) { skyStrike(foes[0].x, foes[0].y, { r: 1 }); skyStrike(foes[3].x, foes[3].y, { r: 1, lead: 0.2 }); },
    },
    lichtenberg: {
      name: 'Thunderroot (Lichtenberg Figure)', cat: 'lightning', cls: 'totem_master', at: [8, 18, 60],
      desc: 'NEW ABILITY. An arc drops from the staff to the floor, then a branching discharge tree grows along the floor toward the aim, blazing white-blue, striking every foe it reaches, then cooling through blue into a glowing scorch.',
      uses: 'Thunderroot (Totem Master, replaces his Lightning Bolt).',
      demo(w, p, foes) { cast(p, 'totem_master', 'Thunderroot', foes[1].x, foes[1].y); },
    },
    lattice: {
      name: 'Storm Lattice', cat: 'lightning', cls: 'totem_master', at: [6, 30, 80],
      desc: 'NEW ABILITY. A web of lightning snaps in link by link between every foe in reach (and the staff), then crackles for 1.5 s, pulses running along the links, the nodes glowing and shocked every 0.3 s.',
      uses: 'Storm Lattice (Totem Master, replaces his Chain Lightning).',
      demo(w, p, foes) { cast(p, 'totem_master', 'Storm Lattice', foes[0].x, foes[0].y); },
    },
    thunderhead: {
      name: 'Thunderhead', cat: 'lightning', cls: 'totem_master', at: [40, 68, 84], focus: [3.6, -0.4],
      desc: 'NEW ABILITY. A dark storm cloud gathers over the spot, churning and lit from inside, drizzle falling, the ground ring filling toward the strike; then one great forked bolt, a Lichtenberg spread over the radius, a refracting shock ring, sparks and smoke.',
      uses: 'Thunderhead (Totem Master, replaces his Earthquake).',
      demo(w, p, foes) { const [x, y] = mid(foes); cast(p, 'totem_master', 'Thunderhead', x, y); },
    },
    plasma: {
      name: 'Plasma Ball Lightning', cat: 'lightning', cls: 'wizard', at: [12, 24, 40],
      desc: 'A churning plasma ball: arcs turning inside a breathing glow and halo; every 0.2 s it zaps up to three foes within 1.8 tiles for two frames, or the floor when none is near.',
      uses: 'Ball Lightning (Wizard).',
      demo(w, p, foes) { cast(p, 'wizard', 'Ball Lightning', foes[1].x, foes[1].y); },
    },
    arccrawl: {
      name: 'Electrified Bodies', cat: 'lightning', cls: 'wizard', at: [3, 12, 28],
      desc: 'Arcs crawl over a body for 0.6 s after a lightning hit: two short bolts re-jagged every 2-3 frames between points on its silhouette.',
      uses: 'Every lightning hit by the hero or his pets.',
      demo(w, p, foes) { for (const f of foes.slice(0, 4)) hit(p, f, 1, 'light', { silent: true }); },
    },
    staticdome: {
      name: 'Static Field Dome', cat: 'lightning', cls: 'wizard', at: [6, 14, 26], focus: [0.8, -0.6],
      desc: 'A hemisphere of crackle: arcs pop from the rim and climb the dome to its crown, where a four-point star flares; the dome shell and its floor ring mark the radius.',
      uses: 'Static Field (Wizard).',
      demo(w, p, foes) { cast(p, 'wizard', 'Static Field', foes[0].x, foes[0].y); },
    },
    sparkshower: {
      name: 'Welding Spark Shower', cat: 'lightning', cls: 'wizard', at: [2, 8, 20],
      desc: 'Lightning blasts pop white, throw velocity-stretched sparks that bounce (white when fast, blue as they slow) and a quick floor ring.',
      uses: 'Every lightning explosion (Lightning Kick, Storm Dive, shocking procs, monsters).',
      demo(w, p, foes) { explosionFx(foes[0].x, foes[0].y, 1.2, 'light', 'explosion'); explosionFx(foes[3].x, foes[3].y, 0.8, 'light', 'lightning'); },
    },
    braidbeam: {
      name: 'Braided Arc Beam', cat: 'lightning', cls: 'lancer', at: [6, 16, 30],
      desc: 'A channelled lightning beam as three thin bolts braiding round its line, bright pulses running down it, flares capping both ends, motes spat from the far end.',
      uses: 'Storm Lance (Lancer).',
      demo(w, p, foes) { cast(p, 'lancer', 'Storm Lance', foes[0].x, foes[0].y); },
    },
    warpstreak: {
      name: 'Lightning Warp', cat: 'lightning', cls: 'wizard', at: [2, 5, 12], focus: [2, -0.4],
      desc: 'The caster squashes into a column of light, a bolt joins both spots for three frames, the arrival bursts in sparks and a ring.',
      uses: 'Teleport (Wizard), Tempest Dash (Boomerang Knight).',
      demo(w, p, foes) { cast(p, 'wizard', 'Teleport', p.x + 3.5, p.y + 0.2); },
    },
    godrays: {
      name: 'God Rays', cat: 'holy', cls: 'paladin', at: [20, 50, 90],
      desc: 'Soft shafts of light slant down from above onto holy ground, dust motes drifting in them; a clear gold ring marks the zone, a fine engraved ring turns inside it.',
      uses: 'Consecration, Sanctuary, Lightwell (Paladin), Inner Peace (Monk).',
      demo(w, p, foes) { const [x, y] = mid(foes); cast(p, 'paladin', 'Consecration', x, y); },
    },
    feathers: {
      name: 'Falling Feathers', cat: 'holy', cls: 'paladin', at: [12, 30, 60], focus: [1.4, -0.4],
      desc: 'Glowing feathers flutter down in a soft column of light; the Wings of Judgment rain falls as holy feather-blades with streaks of light behind them.',
      uses: 'Guardian Angel, Seraph Wings, Wings of Judgment (Paladin).',
      demo(w, p, foes) { cast(p, 'paladin', 'Guardian Angel', p.x + 1, p.y); const [x, y] = mid(foes); cast(p, 'paladin', 'Wings of Judgment', x, y); },
    },
    crossflare: {
      name: 'Holy Cross Flare', cat: 'holy', cls: 'paladin', at: [3, 8, 16],
      desc: 'A cruciform impact: a long level streak and a shorter upright one, an eight-point star and a thin ring; holy hits flare with it, and Fist of the Heavens throws them out across the floor.',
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
      delayedTick(d) { if (!d._cloud) d._cloud = addFx(new StormCloud(d)); return false; },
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
      forkStrike(x0, y0, z0, x1, y1, z1, { color: el === 'holy' ? GOLD : color || LIGHT, w: 2.6, branches: 2, delay: i * 0.06 });
      return true;
    }],
    blast: [sparkBlast],
    hit: [arcHit, crossHit],
  },
};

// Melee swings and motion, every class (phase 2: docs/SPELL_FX.md "Every ability"). A swing leaves a weapon SMEAR: a
// crescent swept along the swing's own plane (a conic ramp, thick and hot at the leading edge, a soft tapering tail
// brushed with speed lines), steel-white with a cool rim for physical blows and the element's colour otherwise, its far
// half sorted behind the hero; as the edge passes each foe a thin cut flashes across it and sparks fly along the swing.
// Smashes come down overhead into cracked floor and a dust ring, palms and shields push a shock front, thrusts fire a
// lance streak with a tip flare and a wake, spins draw a full ring and its ghost, claws rake three times, jaws snap.
// Flurries alternate sides, lighter each blow, the finisher strongest. Dashes and leaps leave tinted after-images of the
// hero's own art, speed lines, a dust kick and a skid; a leap's landing is the blast hooks' (spellfx_fire.js and co).
import { G } from '../state.js';
import { spawn, elem, addEffect } from './vfx.js';
import { camera } from '../core/view.js';
import { castOrigin } from './heldart.js';
import { SKILLS } from '../data/skills.js';
import { castSkill } from '../game/skillrun.js';
import { coneTargets } from '../game/hazards.js';
import { groundSlam } from './spellfx_fire.js';
import { spriteCanvas, frozen } from '../core/util.js';
import {
  glow, hot, star, ring, addFx, light, deep, mixHex, rand, randi, clamp, TAU, isoX, isoY, HW, HH, ISO, R2PX, fxN, fxK,
  easeOut3, onFloor, noise1, refractRing,
} from './fxkit.js';

// ---------------------------------------------------------------- palettes
const DUST = ['#8a7864', '#766652', '#625444', '#4e4438'];
const STEEL_SPARK = ['#fffbe8', '#ffe2a0', '#ffb050', '#c86a20'];
const PALS = {};
/** a swing's colours: body (additive, or ink: a dark normal-blend body for shadow and blood), hot edge, rim, dark bed */
function palOf(el) {
  el = el || 'phys';
  if (PALS[el]) return PALS[el];
  if (el === 'phys') return (PALS.phys = { body: '#6f8cc8', deep: deep('#6f8cc8', 0.25), edge: '#cfdcf6', rim: '#4a7ef0', dark: '#070a12', glow: '#a8c0ff', ghost: '#5e92ff', spark: STEEL_SPARK, ink: false });
  const E = elem(el), ink = el === 'shadow' || el === 'blood';
  const body = ink ? mixHex(E.dark, '#000000', 0.3) : E.glow;
  return (PALS[el] = { body, deep: ink ? body : deep(E.glow, 0.3), edge: mixHex(E.core, E.glow, ink ? 0.5 : 0.35), rim: ink ? E.glow : E.dark,
    dark: mixHex(E.dark, '#000000', 0.7), glow: E.glow, ghost: ink ? mixHex(E.glow, E.dark, 0.3) : mixHex(E.glow, E.dark, 0.25), spark: [E.core, mixHex(E.core, E.glow, 0.5), E.glow, E.dark], ink });
}

// ---------------------------------------------------------------- helpers
const scr = (a) => [(Math.cos(a) - Math.sin(a)) * HW, (Math.cos(a) + Math.sin(a)) * HH]; // a tile direction in world px
const sAng = (a) => { const [x, y] = scr(a); return Math.atan2(y, x); };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RGB = new Map();
function rgba(h, a) {
  let v = RGB.get(h);
  if (!v) { const n = parseInt(h.slice(1), 16); v = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},`; RGB.set(h, v); }
  return v + clamp(a, 0, 1).toFixed(3) + ')';
}
const isHero = (s) => !!(s && s.isPlayer);
const ownShadows = (s) => s.classId === 'ninja' || s.classId === 'rogue'; // their own after-images (game/ninja.js, rogue.js)
const bodyH = (c) => { const h = c.screenTop != null ? isoY(c.x, c.y) - c.screenTop : 0; return h > 10 && h < 260 ? h : 46; };
const weaponZ = (p, a) => clamp(castOrigin(p, a)[2] - 2, 18, 34);
/** run fn after s seconds of game time (an effect that waits) */
function after(s, fn) { addEffect({ t: 0, update(dt) { this.t += dt; if (this.t >= s) { fn(); return false; } return true; }, draw() {} }); }

/** thickness along a smear: nothing at the tail, swelling to the leading edge, a short rounded nose */
const prof = (f) => (f < 0.82 ? Math.pow(f / 0.82, 1.45) : 1 - 0.55 * ((f - 0.82) / 0.18) ** 2);
const heavy = (f) => (f < 0.86 ? Math.pow(f / 0.86, 0.75) : 1 - 0.5 * ((f - 0.86) / 0.14) ** 2); // a smash: full-bodied most of the way
const sym = (f) => Math.pow(Math.sin(Math.PI * clamp(f, 0, 1)), 0.8);
/** a crescent in a unit circle's space: the outer edge from angle ta (tail) to ha (head) at r0, the inner edge in by th * pf */
function crescent(ctx, ta, ha, r0, th, seed, pf = prof, nose = true) {
  const n = 18, d = ha - ta, sg = d >= 0 ? 1 : -1;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { const f = i / n, q = ta + d * f, r = r0 * (1 + (nose ? 0.03 * f : 0)); ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
  if (nose) { const q = ha + sg * 0.06, r = r0 * (1 - th * 0.3); ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
  for (let i = n; i >= 0; i--) {
    const f = i / n, q = ta + d * f, r = r0 * (1 - th * pf(f) * (1 + 0.14 * noise1(f * 4.5, seed)));
    ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r);
  }
  ctx.closePath();
}
/** a conic ramp along an arc (stops: [f 0 tail .. 1 head, alpha]), a little past the head for the nose */
function arcGrad(ctx, ta, ha, col, stops) {
  const span = Math.min(TAU - 0.1, Math.abs(ha - ta)), N = 0.08;
  if (!ctx.createConicGradient || span < 1e-3) return rgba(col, stops[stops.length - 1][1] * 0.5);
  const fw = ha >= ta, g = ctx.createConicGradient(fw ? ta : ha - N, 0, 0), last = stops[stops.length - 1][1];
  if (fw) { for (const [f, a] of stops) g.addColorStop((f * span) / TAU, rgba(col, a)); g.addColorStop((span + N) / TAU, rgba(col, last)); }
  else { g.addColorStop(0, rgba(col, last)); for (let i = stops.length - 1; i >= 0; i--) g.addColorStop((N + (1 - stops[i][0]) * span) / TAU, rgba(col, stops[i][1])); }
  return g;
}
/** a thin tapered sliver x0 -> x1 (widest a little before the middle) */
function sliver(ctx, x0, y0, x1, y1, w, op, col, a) {
  if (a <= 0.01 || w <= 0.2) return;
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = (-dy / L) * w, ny = (dx / L) * w, mx = x0 + dx * 0.42, my = y0 + dy * 0.42;
  ctx.globalCompositeOperation = op; ctx.globalAlpha = a; ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx + nx, my + ny, x1, y1); ctx.quadraticCurveTo(mx - nx, my - ny, x0, y0); ctx.fill();
}

// The far half of an effect, sorted with the bodies: what lies behind the hero is drawn before him (his body covers it).
class Back {
  constructor(e) { this.e = e; this.x = e.x; this.y = e.y; }
  get depth() { return this.e.x + this.e.y - 0.05; }
  update() { this.x = this.e.x; this.y = this.e.y; return !this.e.done; }
  draw(ctx) { this.e.drawPart(ctx, -1); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
}

// ---------------------------------------------------------------- the weapon smear
// A crescent in a unit circle mapped onto the swing's plane (u down the aim, v across it; a flat swing tilted T px, or
// an overhead one standing up rz px): it follows the hero, the head sweeps fast (ease out), the tail chases it and the
// whole fades. Passes: a dark bed 1.5 px under it (bright floors), the deep body, two brushed speed lines, the rim
// (cool blue on steel), the hot edge; a 3 px white glint rides the head on the emissive layer.
class Smear {
  constructor(o) {
    Object.assign(this, { t: 0, z: 26, th: 0.4, k: 1, sweep: 0.1, dur: 0.28, T: 0, vert: false, rz: 44, side: 1, span: 1, seed: rand(50), add: false, done: false, delay: 0, pf: prof }, o);
    this.t = -this.delay;
    const a = this.a, R = this.r, [ux, uy] = scr(a), [vx, vy] = scr(a + Math.PI / 2), sv = 0.35 * this.side;
    this.M = this.vert ? [ux * R, uy * R, vx * R * sv, vy * R * sv - this.rz] : [ux * R, uy * R, vx * R, vy * R - this.T];
    const nu = Math.cos(a) + Math.sin(a), nv = (Math.cos(a) - Math.sin(a)) * (this.vert ? sv : 1), nl = Math.hypot(nu, nv) || 1;
    this.n = [nu / nl, nv / nl]; // the depth of the plane's axes: n . (u, v) < 0 lies behind the hero
    this.x = this.p.x; this.y = this.p.y; this.cg = null;
  }
  state() {
    const t = this.t;
    if (t <= 0) return null;
    const h = easeOut3(Math.min(1, t / this.sweep)), lag = this.sweep * 0.45;
    let tl = Math.pow(clamp((t - lag) / (this.dur - lag), 0, 1), 0.75);
    tl = Math.max(0, Math.min(Math.max(tl, h - this.span), h - 0.02));
    const al = Math.min(1, t / 0.022) * (1 - smooth(0.5, 1, t / this.dur)), d = this.a1 - this.a0;
    return [this.a0 + d * tl, this.a0 + d * h, al];
  }
  /** world px of local angle q at radius r */
  pt(q, r = 1) {
    const M = this.M, c = Math.cos(q) * r, s = Math.sin(q) * r;
    return [isoX(this.x, this.y) + M[0] * c + M[2] * s, isoY(this.x, this.y) - this.z + M[1] * c + M[3] * s];
  }
  tileAt(q) { // tiles + z of local angle q (its light)
    const a = this.a, c = Math.cos(q) * this.r, s = Math.sin(q) * this.r * (this.vert ? 0.35 * this.side : 1);
    return [this.x + Math.cos(a) * c - Math.sin(a) * s, this.y + Math.sin(a) * c + Math.cos(a) * s, this.z + (this.vert ? this.rz * Math.sin(q) : 0)];
  }
  update(dt) {
    this.t += dt;
    if (!this.p.dead) { this.x = this.p.x; this.y = this.p.y; }
    const s = this.state();
    if (s && this.t < this.sweep + 0.05) { const [x, y, z] = this.tileAt(s[1]); light(x, y, 1.2 + this.k * 0.4, 0.4 * this.k * s[2], z, this.pal.glow); }
    if (this.t >= this.dur) { this.done = true; return false; }
    return true;
  }
  grads(ctx, ta, ha) {
    if (this.cg && this.cta === ta && this.cha === ha) return this.cg;
    const P = this.pal, k = this.k;
    this.cta = ta; this.cha = ha;
    return (this.cg = {
      bed: arcGrad(ctx, ta, ha, P.dark, [[0, 0], [0.55, 0.16], [1, 0.36]]),
      body: P.ink ? arcGrad(ctx, ta, ha, P.body, [[0, 0], [0.5, 0.3], [1, 0.6]]) : arcGrad(ctx, ta, ha, P.deep, this.vert ? [[0, 0], [0.4, 0.2], [0.8, 0.42], [1, 0.5]] : [[0, 0], [0.45, 0.12], [0.85, 0.3], [1, 0.4]]),
      lines: arcGrad(ctx, ta, ha, P.edge, [[0, 0], [0.6, 0.16], [1, 0.4]]),
      rim: arcGrad(ctx, ta, ha, P.rim, [[0.25, 0], [1, 0.55]]),
      edge: arcGrad(ctx, ta, ha, P.edge, [[0, 0], [0.5, 0.25 + 0.1 * k], [0.9, 0.8], [1, 0.95]]),
      hot: arcGrad(ctx, ta, ha, '#ffffff', [[0.55, 0], [0.92, 0.5], [1, 0.85]]),
    });
  }
  drawPart(ctx, which) {
    const s = this.state();
    if (!s) return;
    const [ta, ha, al] = s, n = this.n;
    if (al <= 0.01 || Math.abs(ha - ta) < 0.01) return;
    let any = false;
    for (let i = 0; i <= 8 && !any; i++) { const q = ta + ((ha - ta) * i) / 8; any = (n[0] * Math.cos(q) + n[1] * Math.sin(q)) * which > -0.03; }
    if (!any) return;
    const T = ctx.getTransform(), ox = isoX(this.x, this.y), oy = isoY(this.x, this.y) - this.z, M = this.M;
    const at = (dy) => { ctx.setTransform(T); ctx.translate(ox, oy + dy); ctx.transform(M[0], M[1], M[2], M[3], 0, 0); };
    ctx.save();
    at(0);
    const L = 4, tx = -n[1] * L, ty = n[0] * L, sx = n[0] * L * which, sy = n[1] * L * which; // this half of the plane
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + sx, ty + sy); ctx.lineTo(-tx + sx, -ty + sy); ctx.lineTo(-tx, -ty); ctx.closePath(); ctx.clip();
    const P = this.pal, th = this.th, sd = this.seed, g = this.grads(ctx, ta, ha);
    at(1.5);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = al;
    const pf = this.pf;
    ctx.fillStyle = g.bed; crescent(ctx, ta, ha, 1, th, sd, pf); ctx.fill();
    at(0);
    if (P.ink) { ctx.fillStyle = g.body; crescent(ctx, ta, ha, 1, th, sd, pf); ctx.fill(); }
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK();
    if (!P.ink) { ctx.fillStyle = g.body; crescent(ctx, ta, ha, 1, th, sd, pf); ctx.fill(); }
    ctx.fillStyle = g.lines;
    crescent(ctx, ta + (ha - ta) * 0.3, ha, 1 - th * 0.5, 0.035, sd + 3, prof, false); ctx.fill();
    crescent(ctx, ta + (ha - ta) * 0.5, ha, 1 - th * 0.78, 0.03, sd + 7, prof, false); ctx.fill();
    ctx.fillStyle = g.rim; crescent(ctx, ta, ha, 1.055, 0.05, sd); ctx.fill();
    ctx.fillStyle = g.edge; crescent(ctx, ta, ha, 1.0, th * 0.2, sd + 1); ctx.fill();
    ctx.fillStyle = g.hot; crescent(ctx, ta + (ha - ta) * 0.5, ha, 1.0, Math.min(0.05, th * 0.1), sd + 2); ctx.fill(); // the white-hot line on the leading edge (a pixel or two)
    ctx.restore();
  }
  draw(ctx) { this.drawPart(ctx, 1); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  drawCore(ctx) { // the white-hot glint riding the head (not where it passes behind the hero)
    const s = this.state();
    if (!s || this.t > this.sweep + 0.03 || this.n[0] * Math.cos(s[1]) + this.n[1] * Math.sin(s[1]) < 0) return;
    const [hx, hy] = this.pt(s[1], 1 - this.th * 0.08);
    glow(ctx, hx, hy, 7 * this.k, this.pal.edge, 0.3 * s[2]);
    hot(ctx, hx, hy, 2.4 + this.k, '#ffffff', 0.75 * s[2]);
    ctx.globalAlpha = 1;
  }
}
function smear(o) {
  const s = new Smear(o);
  if (o.p.world) o.p.world.addHazard(new Back(s));
  return addFx(s);
}

// ---------------------------------------------------------------- contact: a cut across the foe and sparks
class Impact {
  constructor(c, cut, dir, P, k, delay, o = {}) { // cut: the cut's screen angle; dir: the tile angle the sparks fly along
    const H = bodyH(c);
    Object.assign(this, { c, x: c.x, y: c.y, z: clamp(H * 0.5, 12, 60), cut, dir, P, k, t: -delay, len: clamp(H * 0.7, 24, 58) * (0.75 + 0.3 * k), w: 1.6 + 1.2 * k, add: false, done: false, fired: false, up: 1, round: false }, o);
    this.wid = clamp(H * 0.32, 8, 22);
  }
  update(dt) {
    this.t += dt;
    if (this.t >= 0 && !this.fired) {
      this.fired = true;
      if (!this.c.dead) { this.x = this.c.x; this.y = this.c.y; }
      sparks(this.x, this.y, this.z, this.dir, fxN(Math.round(4 + 4 * this.k)), this.P, this.up);
    }
    if (this.t >= 0 && this.t < 0.06) light(this.x, this.y, 1.1, 0.45 * this.k, this.z, this.P.glow);
    if (this.t >= 0.22) { this.done = true; return false; }
    return true;
  }
  draw(ctx) {
    const t = this.t;
    if (t < 0) return;
    const fade = 1 - smooth(0.05, 0.22, t), cx = isoX(this.x, this.y), cy = isoY(this.x, this.y) - this.z;
    if (fade <= 0) return;
    if (this.round) { // a blow that lands flat: a tight shock ring round the contact (<= 0.6 of the body's width)
      const r = this.wid * (0.35 + 0.65 * easeOut3(Math.min(1, t / 0.1)));
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.35 * fade; ctx.strokeStyle = this.P.dark; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy + 1, r, r * 0.7, 0, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7 * fade * fxK(); ctx.strokeStyle = this.P.rim; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.7, 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.8 * fade * fxK(); ctx.strokeStyle = this.P.edge; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.94, r * 0.66, 0, 0, TAU); ctx.stroke();
    } else {
      const grow = easeOut3(Math.min(1, t / 0.035)), L = this.len, ca = Math.cos(this.cut), sa = Math.sin(this.cut);
      const x0 = cx - (ca * L) / 2, y0 = cy - (sa * L) / 2, x1 = x0 + ca * L * grow, y1 = y0 + sa * L * grow, w = this.w * (0.45 + 0.55 * fade);
      sliver(ctx, x0, y0 + 1, x1, y1 + 1, w * 1.4, 'source-over', this.P.dark, 0.45 * fade);
      sliver(ctx, x0, y0, x1, y1, w * 2.2, this.P.ink ? 'source-over' : 'lighter', this.P.deep, (this.P.ink ? 0.6 : 0.5 * fxK()) * fade);
      sliver(ctx, x0, y0, x1, y1, w * 0.75, 'lighter', this.P.edge, 0.95 * fade * fxK());
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    const t = this.t;
    if (t < 0 || t > 0.05) return;
    const cx = isoX(this.x, this.y), cy = isoY(this.x, this.y) - this.z, f = 1 - t / 0.05;
    glow(ctx, cx, cy, Math.min(this.wid, 9 * this.k), this.P.edge, 0.3 * f);
    hot(ctx, cx, cy, 2.5 + this.k, '#ffffff', 0.8 * f);
    ctx.globalAlpha = 1;
  }
}
/** hot streaks thrown along tile angle dir: white heads, the palette's ramp as they slow, gravity, short */
function sparks(x, y, z, dir, n, P, up = 1, spread = 0.75, sp = 1) {
  for (let i = 0; i < n; i++) {
    const a = dir + rand(-spread, spread), s = rand(2.2, 5.2) * sp;
    spawn({ type: 'spark', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-10, 90) * up, g: 320, drag: 2.2, life: rand(0.16, 0.34), size: rand(0.9, 1.5), len: 14, ramp: P.spark, hot: '#ffffff', hotV: 240, add: true });
  }
}
/** the foes a swing reaches get their contact when its edge gets to them (o: a0/a1 local angles + sweep, or delay) */
function contacts(p, a, range, arc, P, k, o = {}) {
  const w = p.world;
  if (!w) return;
  const list = arc >= TAU * 0.95 ? w.hostiles(p.team, p.x, p.y, range) : coneTargets(w, p.team, p.x, p.y, a, range + 0.25, arc / 2);
  let n = 0;
  for (const c of list) {
    if (c.dead) continue;
    if (n++ >= (o.max || 3)) break;
    const q = wrapA(Math.atan2(c.y - p.y, c.x - p.x) - a), sg = Math.sign((o.a1 ?? 0) - (o.a0 ?? 0)) || 1, span = Math.abs((o.a1 ?? 0) - (o.a0 ?? 0));
    let delay = o.delay ?? 0;
    if (o.delay == null && span > 0.01) {
      const f = clamp(span > TAU * 0.9 ? (((((q - o.a0) * sg) % TAU) + TAU) % TAU) / span : ((q - o.a0) * sg) / span, 0, 1);
      delay = o.sweep * (1 - Math.cbrt(1 - f)); // the moment the eased head passes it
    }
    const tan = a + q + sg * Math.PI / 2, cut = o.cut ?? sAng(tan) + (o.slant || 0);
    addFx(new Impact(c, cut, o.dir ?? tan, P, k, delay + n * 0.012, { up: o.up || 1, round: !!o.round }));
  }
}

// ---------------------------------------------------------------- lance streak (thrusts) and shock front (palms)
class Thrust {
  constructor(p, a, range, P, k, o = {}) {
    const [ox, oy, oz] = castOrigin(p, a), lat = o.lat || 0, nx = -Math.sin(a) * lat, ny = Math.cos(a) * lat;
    Object.assign(this, { p, a, P, k, t: 0, dur: o.dur || 0.24, ext: o.ext || 0.055, add: false, done: false, lance: !!o.lance, wake: o.wake !== false, x: p.x, y: p.y,
      bx: ox - p.x + nx, by: oy - p.y + ny, z: clamp(oz, 16, 40), tx: Math.cos(a) * range * 0.97 + nx, ty: Math.sin(a) * range * 0.97 + ny, W: (o.w || 4) + 2.5 * k });
    this.behind = Math.cos(a) + Math.sin(a) < -0.25;
    if (this.behind && p.world) p.world.addHazard(new Back(this));
  }
  update(dt) {
    this.t += dt;
    if (!this.p.dead) { this.x = this.p.x; this.y = this.p.y; }
    if (this.t > this.ext * 0.7 && this.t < this.ext + 0.06) light(this.x + this.tx, this.y + this.ty, 1.2, 0.5 * this.k, this.z, this.P.glow);
    if (this.t >= this.dur) { this.done = true; return false; }
    return true;
  }
  ends() {
    const bx = isoX(this.x + this.bx, this.y + this.by), by = isoY(this.x + this.bx, this.y + this.by) - this.z;
    const ex = isoX(this.x + this.tx, this.y + this.ty), ey = isoY(this.x + this.tx, this.y + this.ty) - this.z;
    return [bx, by, ex, ey];
  }
  drawPart(ctx, which) {
    if ((which < 0) !== this.behind) return;
    const t = this.t, [bx, by, ex, ey] = this.ends(), e = easeOut3(Math.min(1, t / this.ext));
    const hx = bx + (ex - bx) * e, hy = by + (ey - by) * e, s = Math.pow(clamp((t - this.ext * 1.3) / (this.dur - this.ext * 1.3), 0, 1), 0.7);
    const tx = bx + (hx - bx) * s, ty = by + (hy - by) * s, al = Math.min(1, t / 0.02) * (1 - smooth(0.55, 1, t / this.dur));
    const L = Math.hypot(hx - tx, hy - ty), dx = (ex - bx) / (Math.hypot(ex - bx, ey - by) || 1), dy = (ey - by) / (Math.hypot(ex - bx, ey - by) || 1), nx = -dy, ny = dx;
    const P = this.P;
    if (!this.lance && L > 2 && al > 0.01) {
      const spear = (w, oy = 0) => { // tail (a point) -> neck (widest) -> tip (a point)
        const kx = tx + (hx - tx) * 0.8, ky = ty + (hy - ty) * 0.8;
        ctx.beginPath(); ctx.moveTo(tx, ty + oy); ctx.lineTo(kx + nx * w, ky + ny * w + oy); ctx.lineTo(hx, hy + oy); ctx.lineTo(kx - nx * w, ky - ny * w + oy); ctx.closePath();
      };
      const W = this.W * (0.6 + 0.4 * al);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * al; ctx.fillStyle = P.dark; spear(W * 0.7, 1.5); ctx.fill();
      const gb = ctx.createLinearGradient(tx, ty, hx, hy);
      gb.addColorStop(0, rgba(P.deep, 0)); gb.addColorStop(0.7, rgba(P.deep, P.ink ? 0.5 : 0.4)); gb.addColorStop(1, rgba(P.deep, P.ink ? 0.7 : 0.55));
      ctx.globalCompositeOperation = P.ink ? 'source-over' : 'lighter'; ctx.globalAlpha = al * (P.ink ? 1 : fxK()); ctx.fillStyle = gb; spear(W); ctx.fill();
      const ge = ctx.createLinearGradient(tx, ty, hx, hy);
      ge.addColorStop(0, rgba(P.edge, 0)); ge.addColorStop(0.6, rgba(P.edge, 0.35)); ge.addColorStop(1, rgba(P.edge, 0.95));
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK(); ctx.fillStyle = ge; spear(W * 0.34); ctx.fill();
      for (const sd of [-1, 1]) { // speed lines riding beside it
        const o = W * 1.7 * sd, a0 = 0.35 + 0.1 * sd, a1 = 0.86;
        sliver(ctx, tx + (hx - tx) * a0 + nx * o, ty + (hy - ty) * a0 + ny * o, tx + (hx - tx) * a1 + nx * o, ty + (hy - ty) * a1 + ny * o, 0.9, 'lighter', P.edge, 0.4 * al * fxK());
      }
      const fl = 1 - smooth(this.ext, this.ext + 0.07, t); // the tip's flare as it reaches its length
      if (t > this.ext * 0.6 && fl > 0) { ctx.globalCompositeOperation = 'lighter'; star(ctx, hx, hy, 4 + 5 * this.k, P.edge, 0.55 * fl * Math.min(1, this.k), Math.atan2(dy, dx)); }
    }
    if (this.wake && t > this.ext * 0.8) { // the air it parts: two chevrons opening behind the tip
      const wk = clamp((t - this.ext * 0.8) / 0.17, 0, 1), px = bx + (ex - bx) * Math.min(1, e), py = by + (ey - by) * Math.min(1, e);
      ctx.lineCap = 'round';
      for (let j = 0; j < 2; j++) {
        const ap = 4 + j * 11 + wk * 8, sp = (4 + wk * 12) * (1 + j * 0.5), bk = 8 + wk * 10, a = 0.55 * (1 - wk) * (1 - j * 0.35) * (0.6 + 0.4 * this.k);
        if (a <= 0.01) continue;
        const qx = px - dx * ap, qy = py - dy * ap, lx = qx - dx * bk + nx * sp, ly = qy - dy * bk + ny * sp, rx = qx - dx * bk - nx * sp, ry = qy - dy * bk - ny * sp;
        for (const [op, col, al2, lw, oy] of [['source-over', P.dark, a * 0.5, 2.5, 1], ['lighter', P.edge, a * fxK(), 1.5, 0]]) {
          ctx.globalCompositeOperation = op; ctx.globalAlpha = al2; ctx.strokeStyle = col; ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(lx, ly + oy); ctx.quadraticCurveTo(qx + dx * 3, qy + dy * 3 + oy, rx, ry + oy); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) { this.drawPart(ctx, 1); }
  drawCore(ctx) {
    if (this.lance || this.behind || this.t < this.ext * 0.6 || this.t > this.ext + 0.04) return;
    const [, , ex, ey] = this.ends();
    hot(ctx, ex, ey, 2.4 + this.k, '#ffffff', 0.8);
    ctx.globalAlpha = 1;
  }
}

// A palm (or a shield) pushes the air: a lens-shaped front, widest at its middle, opens out ahead of the blow.
class Front {
  constructor(p, a, range, P, k, o = {}) {
    const lat = o.lat || 0;
    Object.assign(this, { p, a, P, k, t: 0, dur: 0.22, add: false, done: false, big: !!o.big, z: o.z || 26, h: o.h || 0.85, r1: range * 0.85, seed: rand(50),
      ox: Math.cos(a) * 0.3 - Math.sin(a) * lat, oy: Math.sin(a) * 0.3 + Math.cos(a) * lat, x: p.x, y: p.y });
    this.behind = Math.cos(a) + Math.sin(a) < -0.25;
    if (this.behind && p.world) p.world.addHazard(new Back(this));
  }
  update(dt) { this.t += dt; if (!this.p.dead) { this.x = this.p.x; this.y = this.p.y; } if (this.t >= this.dur) { this.done = true; return false; } return true; }
  drawPart(ctx, which) {
    if ((which < 0) !== this.behind) return;
    const t = this.t, g = easeOut3(Math.min(1, t / 0.16)), R = 0.2 + (this.r1 - 0.2) * g, al = Math.min(1, t / 0.02) * (1 - smooth(0.35, 1, t / this.dur));
    if (al <= 0.01) return;
    const cx = isoX(this.x + this.ox, this.y + this.oy), cy = isoY(this.x + this.ox, this.y + this.oy) - this.z, [ux, uy] = scr(this.a), [vx, vy] = scr(this.a + Math.PI / 2), P = this.P;
    if (this.big && t > 0.03 && t < 0.16) refractRing(ctx, cx, cy, R * R2PX * 0.8, 6, 0.05);
    const T = ctx.getTransform(), h = this.h, th = 0.34 * (1 - 0.4 * g);
    const at = (dy) => { ctx.setTransform(T); ctx.translate(cx, cy + dy); ctx.transform(ux * R, uy * R, vx * R, vy * R, 0, 0); };
    ctx.save();
    at(1.5);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = al;
    ctx.fillStyle = arcGrad(ctx, -h, h, P.dark, [[0, 0], [0.5, 0.3], [1, 0]]); crescent(ctx, -h, h, 1, th, this.seed, sym, false); ctx.fill();
    at(0);
    ctx.globalCompositeOperation = P.ink ? 'source-over' : 'lighter'; ctx.globalAlpha = al * (P.ink ? 1 : fxK());
    ctx.fillStyle = arcGrad(ctx, -h, h, P.deep, [[0, 0], [0.5, P.ink ? 0.55 : 0.45], [1, 0]]); crescent(ctx, -h, h, 1, th, this.seed, sym, false); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK();
    ctx.fillStyle = arcGrad(ctx, -h, h, P.edge, [[0, 0], [0.5, 0.85], [1, 0]]); crescent(ctx, -h, h, 1, th * 0.3, this.seed + 1, sym, false); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) { this.drawPart(ctx, 1); }
}

// ---------------------------------------------------------------- claws and jaws (screen-space marks at the foe)
class Rakes {
  constructor(p, a, range, P, k, side) {
    const d = range * 0.62, sa = sAng(a);
    Object.assign(this, { P, k, t: 0, dur: 0.3, add: false, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, z: 26, ang: sa + side * 1.15, step: [Math.cos(sa) * 8, Math.sin(sa) * 8], len: 46 * (0.8 + 0.25 * k), W: 3 + 1.6 * k, bow: side * 6 });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  mark(ctx, sx, sy, ex, ey, cx, cy, grow, w, op, col, a, oy = 0) {
    if (a <= 0.01) return;
    const n = 9, pts = [];
    for (let i = 0; i <= n; i++) { const v = i / n, f = v * grow, u = 1 - f; pts.push([u * u * sx + 2 * u * f * cx + f * f * ex, u * u * sy + 2 * u * f * cy + f * f * ey + oy, w * Math.pow(Math.sin(Math.PI * v), 0.7) * (1.15 - 0.3 * v)]); }
    ctx.globalCompositeOperation = op; ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
    for (let i = 0; i <= n; i++) { const [x, y, ww] = pts[i], [x2, y2] = pts[Math.min(n, i + 1)], [x1, y1] = pts[Math.max(0, i - 1)], dl = Math.hypot(x2 - x1, y2 - y1) || 1; ctx.lineTo(x - ((y2 - y1) / dl) * ww, y + ((x2 - x1) / dl) * ww); }
    for (let i = n; i >= 0; i--) { const [x, y, ww] = pts[i], [x2, y2] = pts[Math.min(n, i + 1)], [x1, y1] = pts[Math.max(0, i - 1)], dl = Math.hypot(x2 - x1, y2 - y1) || 1; ctx.lineTo(x + ((y2 - y1) / dl) * ww, y - ((x2 - x1) / dl) * ww); }
    ctx.fill();
  }
  draw(ctx) {
    const P = this.P, ca = Math.cos(this.ang), sa = Math.sin(this.ang), X = isoX(this.x, this.y), Y = isoY(this.x, this.y) - this.z;
    for (let j = 0; j < 3; j++) {
      const t = this.t - j * 0.028;
      if (t <= 0) continue;
      const grow = easeOut3(Math.min(1, t / 0.05)), fade = 1 - smooth(0.08, this.dur - j * 0.028, t), L = this.len * (j === 1 ? 1.08 : 0.94);
      const ox = X + this.step[0] * (j - 1), oy = Y + this.step[1] * (j - 1), sx = ox - (ca * L) / 2, sy = oy - (sa * L) / 2, ex = ox + (ca * L) / 2, ey = oy + (sa * L) / 2;
      const cx = ox - sa * this.bow, cy = oy + ca * this.bow, w = this.W * (0.5 + 0.5 * fade);
      this.mark(ctx, sx, sy, ex, ey, cx, cy, grow, w * 1.2, 'source-over', P.dark, 0.45 * fade, 1.5);
      this.mark(ctx, sx, sy, ex, ey, cx, cy, grow, w * 1.5, P.ink ? 'source-over' : 'lighter', P.deep, (P.ink ? 0.65 : 0.6 * fxK()) * fade);
      this.mark(ctx, sx, sy, ex, ey, cx, cy, grow, w * 0.32, 'lighter', P.edge, 0.9 * fade * fxK());
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
class Jaws {
  constructor(p, a, range, P, k) {
    const d = range * 0.6;
    Object.assign(this, { P, k, t: 0, dur: 0.3, snap: 0.075, add: false, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, z: 22, hw: 18 * (0.8 + 0.3 * k), fired: false });
  }
  update(dt) {
    this.t += dt;
    if (this.t >= this.snap && !this.fired) { this.fired = true; sparks(this.x, this.y, this.z, rand(TAU), fxN(7), this.P, 1.2, Math.PI); light(this.x, this.y, 1.2, 0.5, this.z, this.P.glow); }
    return this.t < this.dur;
  }
  draw(ctx) {
    const P = this.P, t = this.t, X = isoX(this.x, this.y), Y = isoY(this.x, this.y) - this.z, hw = this.hw;
    const c = Math.min(1, t / this.snap), gap = 3 + 15 * (1 - c * c), fade = 1 - smooth(this.snap + 0.04, this.dur, t), al = Math.min(1, t / 0.02) * fade;
    if (al <= 0.01) return;
    const jaw = (sg, oy) => { // a band bowed toward the other jaw, teeth along its inner edge
      const y0 = Y + sg * gap + oy;
      ctx.beginPath(); ctx.moveTo(X - hw, y0 + sg * 5);
      ctx.quadraticCurveTo(X, y0 - sg * 10, X + hw, y0 + sg * 5); ctx.quadraticCurveTo(X, y0 - sg * 3, X - hw, y0 + sg * 5);
      for (let i = 0; i < 4; i++) { const f = (i + 0.5) / 4, tx = X - hw + 2 * hw * f, ty = y0 + sg * 5 - sg * 13 * f * (1 - f) * 1.55; ctx.moveTo(tx - 3, ty); ctx.lineTo(tx, ty - sg * 6); ctx.lineTo(tx + 3, ty); ctx.closePath(); }
    };
    for (const sg of [-1, 1]) {
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * al; ctx.fillStyle = P.dark; jaw(sg, 1.5); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * al * fxK(); ctx.fillStyle = P.deep; jaw(sg, 0); ctx.fill();
      ctx.globalAlpha = 0.85 * al * fxK(); ctx.strokeStyle = P.edge; ctx.lineWidth = 1; jaw(sg, 0); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    const t = this.t - this.snap;
    if (t < 0 || t > 0.05) return;
    hot(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - this.z, 3.5, '#ffffff', 0.8 * (1 - t / 0.05));
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- ground: dust, rings, cracks, skids
function dust(x, y, n, ang, spread, speed, size = 6) {
  for (let i = 0; i < fxN(n); i++) {
    const a = ang + rand(-spread, spread), s = speed * rand(0.45, 1.15);
    spawn({ type: 'puff', x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), z: rand(0, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(6, 22), drag: 3.2, life: rand(0.5, 0.95),
      size: size * rand(0.7, 1), size1: size * rand(1.8, 2.4), ramp: DUST, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1.5, 1.5), sq: 0.7 });
  }
}
/** a ring of dust thrown out low from (x, y) to about r tiles, a floor ripple in the swing's colour */
function dustRing(x, y, r, P, n = 9) {
  for (let i = 0; i < fxN(n); i++) {
    const a = (i / n) * TAU + rand(-0.25, 0.25), s = r * rand(2.2, 3);
    spawn({ type: 'puff', x: x + Math.cos(a) * 0.15, y: y + Math.sin(a) * 0.15, z: rand(0, 2), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(4, 16), drag: 4, life: rand(0.55, 0.9),
      size: 5 + r * 2, size1: 11 + r * 5, ramp: DUST, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.65 });
  }
  spawn({ type: 'pop', x, y, z: 1, size: 3, size1: r * R2PX, life: 0.28, w: 2.2, ramp: [P.edge, P.rim], add: true, alpha: 0.7 });
}
function chips(x, y, n, up = 1) { // floor grit flicked up
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), s = rand(0.6, 2);
    spawn({ type: 'flake', x, y, z: 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(60, 150) * up, g: 420, drag: 0.8, life: rand(0.4, 0.7), size: rand(1, 1.8), long: 1.1, rot: rand(TAU), vr: rand(-14, 14), color: '#5e5040', ramp: ['#8a7a64', '#5e5040'] });
  }
}
// two dark marks the feet drag where a dash brakes, a glint of the dash's colour along them at first
class Skid {
  constructor(x, y, ang, P) {
    const L = 0.75, nx = -Math.sin(ang) * 0.11, ny = Math.cos(ang) * 0.11;
    this.m = [-1, 1].map((s) => [x + nx * s - Math.cos(ang) * L, y + ny * s - Math.sin(ang) * L, x + nx * s, y + ny * s]);
    Object.assign(this, { x, y, P, t: 0, life: 1.4, add: false });
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, fade = Math.min(1, (1 - k) * 2.5), P = this.P;
    onFloor(ctx, this.x, this.y, 1.1, () => {
      for (const [x0, y0, x1, y1] of this.m) {
        const ax = isoX(x0, y0), ay = isoY(x0, y0), bx = isoX(x1, y1), by = isoY(x1, y1);
        sliver(ctx, ax, ay, bx, by, 1.6, 'source-over', '#0c0806', 0.32 * fade);
        if (this.t < 0.3) sliver(ctx, ax, ay, bx, by, 1, 'lighter', P.edge, 0.4 * (1 - this.t / 0.3) * fxK());
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** where a smash comes down: cracked floor (the fire file's ground slam), a dust ring, grit, a shake */
function groundHit(w, x, y, P, k, exp) {
  if (!w || !w.map.isFloor(x, y)) return;
  if (!exp) groundSlam(x, y, 0.5 + 0.15 * k, { boom: false, dur: 0.3 });
  dustRing(x, y, 0.7 * k, P);
  chips(x, y, 5);
  light(x, y, 1.6, 0.5 * k, 6, P.glow);
  camera.shake(1.5 + 2 * k);
}

// ---------------------------------------------------------------- after-images, speed lines, the leap's streak
const sils = new Map();
/** the hero's art as a tinted copy (80% the colour, a vertical ramp lighter at the head; a fifth of his own detail) */
function silhouette(img, col) {
  if (!img || !img.width) return null;
  let m = sils.get(col);
  if (!m) sils.set(col, (m = new WeakMap()));
  let c = m.get(img);
  if (!c) {
    const s = spriteCanvas(img.width, img.height, img), x = s.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.8;
    const g = x.createLinearGradient(0, 0, 0, img.height);
    g.addColorStop(0, mixHex(col, '#ffffff', 0.3)); g.addColorStop(1, deep(col, 0.25));
    x.fillStyle = g; x.fillRect(0, 0, img.width, img.height);
    c = frozen(s); m.set(img, c);
  }
  return c;
}
class Ghost { // a copy of the hero where he was (a hazard: sorts with the bodies), fading
  constructor(p, L, img, life, a) {
    Object.assign(this, { L: { ...L }, A: L.a, img, life, a, t: 0, x: p.x, y: p.y, tx: p.x, ty: p.y });
  }
  get depth() { return this.tx + this.ty - 0.03; }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = 1 - this.t / this.life, L = this.L, a = this.A;
    if (k <= 0) return;
    ctx.save();
    ctx.translate(L.x, L.y);
    if (L.ar) { ctx.translate(0, -L.mid); ctx.rotate(L.ar); ctx.translate(0, L.mid); }
    if (L.flip) ctx.scale(-1, 1);
    if (L.rot) ctx.rotate(L.rot);
    const w = a.cw * L.k, h = a.ch * L.k, dx = -a.ax * L.k, dy = -a.ay * L.k, sx = (a.frame || 0) * a.cw;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = this.a * 0.45 * k * k;
    ctx.drawImage(this.img, sx, 0, a.cw, a.ch, dx, dy, w, h);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.a * 0.55 * k * fxK();
    ctx.drawImage(this.img, sx, 0, a.cw, a.ch, dx, dy, w, h);
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function ghost(s, col, life, a) {
  const L = s.lastArt;
  if (!L || !L.a || !L.a.img || !s.world) return;
  const img = silhouette(L.a.img, col);
  if (img) s.world.addHazard(new Ghost(s, L, img, life, a));
}
// Lines the body leaves hanging in the air behind it (world px, still): bright at the front, thinning back, fading.
class SpeedLines {
  constructor(P) { Object.assign(this, { P, list: [], fed: 0, t: 0, add: false }); }
  line(x, y, dx, dy, len, w, life) { if (this.list.length < 40) this.list.push({ x, y, dx, dy, len, w, life, t: 0 }); }
  feed(s, ang, n = 1) { // the body moving along tile angle ang
    this.fed = this.t;
    const [ux, uy] = scr(ang), ul = Math.hypot(ux, uy), dx = ux / ul, dy = uy / ul, L = s.lastArt, bx = L ? L.x : isoX(s.x, s.y), by = L ? L.y : isoY(s.x, s.y) - (s.z || 0);
    for (let i = 0; i < n; i++) {
      const off = rand(-13, 13), z = rand(6, 50);
      this.line(bx - dy * off + dx * rand(-4, 6), by - z + dx * off * 0.5, dx, dy, rand(22, 46), rand(1.3, 2.2), rand(0.14, 0.24));
    }
  }
  update(dt) {
    this.t += dt;
    for (const l of this.list) l.t += dt;
    this.list = this.list.filter((l) => l.t < l.life);
    return this.list.length > 0 || this.t - this.fed < 0.1;
  }
  draw(ctx) {
    const P = this.P;
    for (const l of this.list) {
      const k = l.t / l.life, a = (1 - k) * (1 - k), len = l.len * (1 - 0.6 * k), x1 = l.x, y1 = l.y, x0 = x1 - l.dx * len, y0 = y1 - l.dy * len;
      sliver(ctx, x0, y0 + 1, x1, y1 + 1, l.w * 0.9, 'source-over', P.dark, 0.3 * a);
      sliver(ctx, x0, y0, x1, y1, l.w * 0.7, 'lighter', P.edge, 0.6 * a * fxK());
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
// The leap's streak: a ribbon through the body's past spots in the air, tapering back, cut off from the tail on landing.
class LeapTrail {
  constructor(lp, P) { Object.assign(this, { lp, P, p: [], t: 0, add: false }); }
  update(dt) {
    this.t += dt;
    const s = this.lp.src, L = s.lastArt;
    if (dt <= 0) return true; // (a paused frame)
    if (!this.lp.done && !s.dead && L) { this.p.unshift(L.x, L.y - (L.mid || 30) * 0.9); if (this.p.length > 40) this.p.length = 40; }
    else if (this.p.length) this.p.length = Math.max(0, this.p.length - 4);
    return this.p.length >= 4 || (!this.lp.done && this.t < 2);
  }
  draw(ctx) {
    const p = this.p, n = p.length / 2, P = this.P;
    if (n < 2) return;
    ctx.lineCap = 'round';
    for (const [op, col, w, a] of [['source-over', P.dark, 8, 0.18], ['lighter', P.deep, 11, 0.4], ['lighter', P.edge, 3, 0.7]]) {
      ctx.globalCompositeOperation = op; ctx.strokeStyle = col;
      for (let i = 0; i < n - 1; i++) {
        const f = 1 - i / (n - 1);
        ctx.globalAlpha = a * f * (op === 'lighter' ? fxK() : 1); ctx.lineWidth = Math.max(0.6, Math.round(w * f * 2) / 2);
        ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[i * 2 + 2], p[i * 2 + 3]); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- the swings
/** which side the first blow starts from: the side his weapon is on (+1: the aim's +90 side), else from above */
function weaponSide(p, a) {
  const [ox, oy] = castOrigin(p, a), wx = isoX(ox, oy) - isoX(p.x, p.y), sw = Math.abs(wx) > 1 ? Math.sign(wx) : p.flip ? -1 : 1;
  const [ax, ay] = scr(a + Math.PI / 2), [bx, by] = scr(a - Math.PI / 2);
  return ax * sw - ay * 0.4 >= bx * sw - by * 0.4 ? 1 : -1;
}
function slash(p, a, range, arc, P, k, side, fx, fin) {
  const axe = fx === 'axe', scythe = fx === 'blade', h = Math.min(Math.PI * 0.96, arc / 2 + 0.12), r = range * 0.93 * (fin ? 1.05 : 1);
  const sweep = clamp(0.055 + h * 0.03, 0.07, 0.12) * (axe ? 1.15 : 1), dur = sweep + 0.17 + (scythe ? 0.06 : 0);
  smear({ p, a, r, a0: side * h, a1: -side * h, pal: P, k, sweep, dur, z: weaponZ(p, a), T: side * (axe ? 22 : 11) * (0.7 + 0.3 * k), th: (axe ? 0.5 : scythe ? 0.3 : 0.42) * (0.8 + 0.2 * k), span: 0.95 });
  contacts(p, a, range, arc, P, k, { a0: side * h, a1: -side * h, sweep, slant: side * 0.3 });
}
function spin(p, a, range, arc, P, k, side) {
  const full = arc >= TAU * 0.9, h = full ? Math.PI : arc / 2 + 0.1, r = range * 0.9, sweep = full ? 0.15 : 0.12, z = weaponZ(p, a) - 4;
  const a0 = full ? side * 0.6 : side * h, a1 = full ? a0 - side * TAU : -side * h;
  smear({ p, a, r, a0, a1, pal: P, k, sweep, dur: sweep + 0.2, z, T: side * 6, th: 0.34, span: full ? 0.8 : 0.95 });
  if (full) { // the trailing ghost ring, and the reach marked low on the floor
    smear({ p, a, r: r * 0.84, a0, a1, pal: P, k: k * 0.55, sweep, dur: sweep + 0.16, z: z - 4, T: side * 4, th: 0.24, span: 0.6, delay: 0.05 });
    const x = p.x, y = p.y, R = range;
    addFx({ t: 0, add: false, update(dt) { this.t += dt; return this.t < 0.3; }, draw(ctx) {
      const g = easeOut3(Math.min(1, this.t / 0.18)), a = 0.35 * (1 - this.t / 0.3);
      onFloor(ctx, x, y, R + 0.2, () => { ctx.globalCompositeOperation = 'lighter'; ring(ctx, isoX(x, y), isoY(x, y), R * R2PX * (0.75 + 0.25 * g), P.edge, a); });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    } }, 'ground');
    for (let i = 0; i < fxN(6); i++) { const q = rand(TAU); dust(p.x + Math.cos(q) * R * 0.8, p.y + Math.sin(q) * R * 0.8, 1, q + side * 1.2, 0.4, 1.2, 5); }
  }
  contacts(p, a, range, full ? TAU : arc, P, k, { a0, a1, sweep, max: 4, slant: side * 0.2 });
}
function smash(p, a, range, P, k, side, exp) {
  const r = range * 0.72, a0 = 2.1, a1 = -0.8, z = 36, rz = 52, sweep = 0.11;
  smear({ p, a, r, a0, a1, vert: true, rz, side, z, pal: P, k: k * 1.1, th: 0.5, sweep, dur: sweep + 0.22, span: 1, pf: heavy });
  const cu = Math.cos(a1) * r, sv = Math.sin(a1) * r * 0.35 * side, w = p.world;
  const hx = p.x + Math.cos(a) * cu - Math.sin(a) * sv, hy = p.y + Math.sin(a) * cu + Math.cos(a) * sv;
  after(sweep * 0.92, () => groundHit(w, hx, hy, P, k, exp));
  contacts(p, a, range, 1.3, P, k, { delay: sweep * 0.85, cut: Math.PI / 2 + side * 0.35, dir: a, up: 1.4 });
}
function palm(p, a, range, P, k, side, big) {
  const lat = side * 0.15;
  addFx(new Thrust(p, a, range * 0.5, P, k * 0.7, { lat, dur: 0.15, ext: 0.04, wake: false, w: 2.5 }));
  addFx(new Front(p, a, range, P, k, { lat, big }));
  contacts(p, a, range, 1.4, P, k, { delay: 0.04, dir: a, round: true });
}
function slam(p, a, range, P, k) { // the Slime Lord comes down with his whole body: an ooze splash, no weapon
  const d = range * 0.55, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
  after(0.05, () => {
    if (!p.world || !p.world.map.isFloor(x, y)) return;
    dustRing(x, y, 0.8 * k, P, 6);
    for (let i = 0; i < fxN(10); i++) { const q = rand(TAU), s = rand(1, 3); spawn({ type: 'ember', x, y, z: 6, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(60, 160), g: 380, drag: 0.6, life: rand(0.35, 0.6), size: rand(1, 1.8), ramp: P.spark, add: true, seed: rand(TAU) }); }
    spawn({ type: 'pop', x, y, z: 1, size: 4, size1: 0.9 * R2PX, life: 0.35, w: 3, ramp: [P.edge, P.glow], add: true });
    camera.shake(2 + k);
  });
  contacts(p, a, range, 1.4, P, k, { delay: 0.05, dir: a, round: true });
}
function thrust(p, a, range, P, k, side, lance, n, i) {
  const lat = n > 1 ? side * (0.06 + 0.05 * (i % 3)) : 0, jit = n > 1 && i < n - 1 ? rand(-0.06, 0.06) : 0;
  addFx(new Thrust(p, a + jit, range, P, k, { lat, lance }));
  contacts(p, a, range, 0.7, P, k, { delay: 0.045, cut: sAng(a) + side * 0.25, dir: a });
}

/** every melee strike of the hero's skills (skillrun.js 'melee'): true = drawn here */
function meleeHook(p, a, range, arc, fx, E, i, sk, el) {
  if (!isHero(p) || !sk || sk.classId === 'arcane_sorcerer') return false;
  const m = sk.m || {}, cls = sk.classId, n = Math.max(1, m.n || 1), P = palOf(el);
  const fin = n > 1 && i === n - 1, k = n === 1 ? 1 : fin ? 1.2 : 0.95 - 0.4 * (i / (n - 1)), side = weaponSide(p, a) * (i % 2 ? -1 : 1);
  const big = !!(m.cd || (m.dmg || 0) >= 2);
  if (cls === 'ninja' && m.nin) { contacts(p, a, range, arc, P, k, { delay: 0.05, slant: side * 0.3 }); return true; } // his katana's own crescents (game/ninja.js)
  switch (fx) {
    case 'smash':
      if (cls === 'slime_lord') slam(p, a, range, P, k);
      else if (cls === 'monk' || cls === 'totem_master' || cls === 'lancer' || cls === 'rogue') palm(p, a, range, P, k * (big ? 1.25 : 1), side, big);
      else smash(p, a, range, P, k * (big ? 1.15 : 1), side, !!m.exp);
      break;
    case 'thrust': thrust(p, a, range, P, k * (big ? 1.15 : 1), side, !!m.lance, n, i); break;
    case 'spin': spin(p, a, range, arc, P, k, side); break;
    case 'claw': addFx(new Rakes(p, a, range, P, k, side)); contacts(p, a, range, arc, P, k, { delay: 0.04, cut: sAng(a) + side * 1.15, dir: a }); break;
    case 'bite': addFx(new Jaws(p, a, range, P, k)); contacts(p, a, range, arc, P, k, { delay: 0.075, dir: a, round: true }); break;
    default: slash(p, a + (n > 1 && !fin ? rand(-0.12, 0.12) : 0), range, arc, P, k * (big ? 1.12 : 1), side, fx, fin);
  }
  return true;
}

// ---------------------------------------------------------------- dashes and leaps
const ghostGap = () => (G.touch ? 0.06 : 0.032);
function kick(x, y, ang, P, k = 1) { // the push-off: dust thrown back, grit, a ripple
  dust(x, y, 7 * k, ang + Math.PI, 0.9, 2.4);
  chips(x, y, 3 * k, 0.7);
  spawn({ type: 'pop', x, y, z: 1, size: 3, size1: 0.6 * R2PX, life: 0.24, w: 2, ramp: [P.edge, P.rim], add: true, alpha: 0.6 });
}
function dashTick(d, dt) {
  const s = d.src;
  if (!isHero(s) || s.classId === 'arcane_sorcerer') return false; // (the Astronomer's Shooting Star is his cosmos')
  if (dt <= 0) return true; // (a paused frame)
  const P = palOf(d.el);
  let M = d._mfx;
  if (!M) { M = d._mfx = { acc: 1, lx: s.x, ly: s.y, ang: d.ang, lines: addFx(new SpeedLines(P)) }; kick(s.x, s.y, d.ang, P); }
  if (M.ang !== d.ang) { M.ang = d.ang; kick(s.x, s.y, d.ang, P, 0.6); } // a multi-dash turns: a new push-off
  M.acc += dt;
  if (M.acc >= ghostGap() && !ownShadows(s)) { M.acc = 0; ghost(s, P.ghost, 0.24, 0.5); }
  M.lines.feed(s, d.ang, G.touch ? 1 : 2);
  if (d.el !== 'phys' && Math.random() < 0.5) spawn({ type: 'ember', x: s.x + rand(-0.15, 0.15), y: s.y + rand(-0.15, 0.15), z: rand(10, 44), vx: -Math.cos(d.ang) * 1.5, vy: -Math.sin(d.ang) * 1.5, vz: rand(10, 40), drag: 2, life: rand(0.25, 0.45), size: rand(0.8, 1.3), ramp: P.spark, add: true, seed: rand(TAU) });
  const moved = Math.hypot(s.x - M.lx, s.y - M.ly) > 1e-4;
  M.lx = s.x; M.ly = s.y;
  if (d.left <= 0.01 || (!moved && d.t > dt * 1.5)) { // the brakes: a skid and dust thrown ahead
    dust(s.x, s.y, 6, d.ang, 1.1, 1.8, 5);
    addFx(new Skid(s.x, s.y, d.ang, P), 'ground');
  }
  return true;
}
function dashHit(d, c) {
  if (!isHero(d.src)) return false;
  const P = palOf(d.el), side = Math.random() < 0.5 ? -1 : 1;
  addFx(new Impact(c, sAng(d.ang) + side * 0.75, d.ang, P, 1, 0, { up: 1 }));
  return true;
}
function leapTick(lp, dt) {
  const s = lp.src;
  if (!isHero(s)) return false;
  if (dt <= 0 && lp._mfx) return true;
  const P = palOf(lp.el), own = lp.lance || ownShadows(s); // the Dragoon's lances and the Ninja's and Rogue's shadows are their own
  let M = lp._mfx;
  if (!M) { // the take-off: a dust ring, grit, lines rising from the spot
    M = lp._mfx = { acc: 1 };
    dustRing(lp.sx, lp.sy, 0.75, P, 8); chips(lp.sx, lp.sy, 5);
    const S = addFx(new SpeedLines(P)), bx = isoX(lp.sx, lp.sy), by = isoY(lp.sx, lp.sy);
    for (let i = 0; i < (G.touch ? 2 : 4); i++) S.line(bx + rand(-14, 14), by - rand(10, 30), 0, -1, rand(26, 44), rand(1.4, 2), rand(0.2, 0.3));
    if (!own) addFx(new LeapTrail(lp, P));
  }
  if (!own) { M.acc += dt; if (M.acc >= ghostGap() * 2.2 && lp.k > 0.1 && lp.k < 0.9) { M.acc = 0; ghost(s, P.ghost, 0.2, 0.5); } }
  return true;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
const skOf = (cls, name) => Object.values(SKILLS).find((s) => s.classId === cls && s.name === name);
const cast = (p, cls, name, x, y) => { const s = skOf(cls, name); p.aim = [x, y]; p.castLock = 0; p.cooldowns = {}; return castSkill(p, s, 10, x, y); };
// The swing demos bring the first foe (grown in already) to arm's length, a few more round him for spins, and hold his
// aim on it for a second of game time (the showcase parks the mouse once; the camera then drifts and would steer a
// flurry's later blows off): the pin lets go of itself.
const closeIn = (p, foes, ring = 0) => {
  for (const c of foes) c.spawnT = 9;
  foes[0].x = p.x + 1.1; foes[0].y = p.y - 0.12;
  for (let i = 1; i <= ring && i < foes.length; i++) { const q = -0.1 + (i * TAU) / (ring + 1); foes[i].x = p.x + Math.cos(q) * 1.2; foes[i].y = p.y + Math.sin(q) * 1.2; }
  if (p.world) p.world.rebuildGrid();
};
function pinAim(p, x, y, secs = 1) {
  const own = Object.getOwnPropertyDescriptor(p, 'aim');
  if (own && own.get) delete p.aim;
  const w = p.world, now = () => (w && w.time) || 0, until = now() + secs, v = [x, y], free = (n) => { delete p.aim; p.aim = n; return n; };
  Object.defineProperty(p, 'aim', { configurable: true, enumerable: true, get: () => (now() > until || p.world !== w ? free(v) : v), set: (n) => { if (now() > until || p.world !== w) free(n); } });
}
const swingDemo = (cls, name, ring = 0) => (w, p, foes) => { closeIn(p, foes, ring); pinAim(p, foes[0].x, foes[0].y); cast(p, cls, name, foes[0].x, foes[0].y); };
// (the showcase steps the game by hand and holds it with dt = 0 between shots, which a Dash takes for a wall: let it wait)
const holdDash = (w, p) => { for (const h of w.hazards) if (h.src === p && h.hitSet && h.left !== undefined && !h._held) { const up = h.update.bind(h); h.update = (dt) => (dt > 0 ? up(dt) : true); h._held = true; } };

export const DEFS = {
  fx: {
    melee_slash: {
      name: 'Weapon Smear', cat: 'melee', biome: 'catacombs', cls: 'barbarian', at: [3, 7, 14], focus: [0.6, -0.4],
      desc: 'A crescent swept along the swing\'s tilted plane from his weapon side: a conic ramp (soft tail to a hot, thick leading edge with a rounded nose), two brushed speed lines, a cool blue rim on steel (the element\'s colour otherwise; shadow and blood swing a dark ink body), a 1.5 px dark bed under it, the far half sorted behind him; a 3 px white glint rides the head. As the edge reaches each foe a thin tapered cut flashes across it and sparks fly along the swing. Flurries alternate sides, lighter each blow, the finisher biggest.',
      uses: 'Every melee slash, axe and scythe swing of the heroes (Frenzy, Cleave, Zeal, Frost Strike, Massacre, Flame Lash, Blood Strike...); spins (Sweep, Whirling Slash, Tail Swipe) as a full ring and its ghost; thrusts as a lance streak with a tip flare and a wake; claws as three rakes; Engulf as snapping jaws.',
      demo: swingDemo('barbarian', 'Frenzy'),
    },
    melee_smash: {
      name: 'Overhead Smash', cat: 'melee', biome: 'cathedral', cls: 'paladin', at: [5, 9, 20], focus: [0.6, -0.4],
      desc: 'The smear stands up: an overhead arc from behind his shoulder down to the floor ahead, thick and gold for holy; where it comes down the floor cracks (the ground slam\'s seams and slabs), a low dust ring and a ripple run out, grit flies, the camera bumps. Monks, Totem Masters, Lancers\' shields and Rogues land a palm instead: a short streak and a lens-shaped shock front opening ahead, a tight ring on the foe.',
      uses: 'Smite, Vengeance, Final Judgment, Bash, Obliterate, Death Strike (smash); Fist of Fury, Hundred Fists, Iron Palm, Quivering Palm, Ghostpalm Strike, Shield Slam (palm); Body Slam (an ooze splash).',
      demo: swingDemo('paladin', 'Smite'),
    },
    melee_dash: {
      name: 'Dash After-images', cat: 'melee', biome: 'molten', cls: 'barbarian', at: [6, 12, 24], focus: [1.6, -0.4],
      desc: 'Copies of the hero\'s own art (tinted steel-blue, or the element\'s colour, a fifth of his detail kept) left every 32 ms along the path and fading; speed lines hang in the air behind him; dust is kicked back at the start and a skid with dust thrown ahead marks the stop. Each foe he runs through gets a slash flash and sparks.',
      uses: 'Every hero dash and charge (Furious Charge, Crusader\'s Charge, Lance Charge, Flying Kick, Tiger Pounce, Spearstep, Phalanx Breaker, Dragon Charge, Gale Rush, Swashbuckle, Rolling Blob...); the Ninja and Rogue keep their own shadows.',
      demo(w, p, foes) { for (const c of foes) c.spawnT = 9; cast(p, 'barbarian', 'Furious Charge', foes[1].x, foes[1].y); holdDash(w, p); },
    },
    melee_leap: {
      name: 'Leap Streak', cat: 'melee', biome: 'frozen', cls: 'barbarian', at: [4, 16, 34], focus: [1.6, -0.9],
      desc: 'A dust ring, grit and rising lines at take-off; in the air a tapered ribbon through his body\'s past spots and tinted after-images; the landing is the blast hooks\' own (ground slam, meteor, holy).',
      uses: 'Every hero leap (Leap Attack, Falling Sword, Valiant Leap, Fiery Ascent, Dragon Leap, Stage Dive, Bounce...); the Dragoon\'s leaps keep their lances (take-off dust only).',
      demo(w, p, foes) { for (const c of foes) c.spawnT = 9; cast(p, 'barbarian', 'Leap Attack', foes[1].x, foes[1].y); },
    },
  },
  hooks: { melee: [meleeHook], dashTick: [dashTick], dashHit: [dashHit], leapTick: [leapTick] },
};

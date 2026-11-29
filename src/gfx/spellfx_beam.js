// Spell effects: beams, frost, blood and poison (docs/SPELL_FX.md). The layered laser, the orbital strike, the judgment
// ray, the rail shot's helix, the Prismatic Refractor, the life siphon, the freezing breath and the monsters' charged
// lasers; frost ferns, freeze shatters, the blizzard and frost bursts; blood orbs, toxic pools, miasma and contagion.
import { G } from '../state.js';
import { spawn, addDecal, elem } from './vfx.js';
import { sfx } from '../core/audio.js';
import { camera } from '../core/view.js';
import { castOrigin } from './heldart.js';
import { lineTargets } from '../game/hazards.js';
import { hit, kill } from '../game/combat.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { glow, hot, ring, streak, star, floorGlow, addFx, light, flash, fxN, deep, refractRing, shimmer, noise2, curl, castFlare,
  rand, randi, TAU, clamp, isoX, isoY, ISO, R2PX, easeOut, easeOut3, lerp } from './fxkit.js';

const ICE = ['#eafaff', '#9ad8ff', '#3a8ae0']; // ice shards over their life: they read blue on the bright floors, not white
const MIST = ['#d8f0ff', '#9ccaf0', '#6a9cd0'];
const RAINBOW = ['#ff3a30', '#ff9a20', '#ffe830', '#48ff60', '#30d8ff', '#4a60ff', '#c440ff'];
const roll = (d) => rand(d[0], d[1]);
/** a channel still running (BeamCh: its caster still holds it) */
const beamOn = (bm) => !bm.src.dead && bm.src.channel === bm && bm.t <= bm.dur;
const line = (ctx, ax, ay, bx, by) => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); };
/** a ring on the floor of fixed width at any radius (the ring sprite's band grows with its radius): glow, body, core */
function floorRing(ctx, px, py, R, col, a = 1, w = 1, core = '#ffffff') {
  if (R <= 1 || a <= 0) return;
  for (const [ww, c, al] of [[12 * w, col, 0.2], [4.5 * w, col, 0.7], [1.6 * w, core, 0.85]]) {
    ctx.globalAlpha = al * a; ctx.strokeStyle = c; ctx.lineWidth = ww;
    ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.stroke();
  }
}
const done = (ctx) => { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setLineDash([]); };
const gore = () => G.settings.gore !== 0;

// ================================================================ B1 the layered laser
// A dark underlay, a wide soft glow, a deep body with energy dashes scrolling out along it, a width pulse, a white
// core; a flare where it leaves the weapon and a churning impact at the far end, the brightest point of all.
const LASERS = {
  'Disintegrate Beam': { glow: '#c060ff', body: '#7a20e0', core: '#fff0ff', w: 7 },
  'Inferno Beam': { glow: '#ff8020', body: '#e03800', core: '#fff6c8', w: 8, scorch: true },
  'Prismatic Lance': { rainbow: true, glow: '#ffffff', body: '#8080ff', core: '#ffffff', w: 6 },
  'Lunar Flare': { glow: '#b8d0ff', body: '#5a6ad0', core: '#f6f8ff', w: 6 },
  'Annihilator Beam': { glow: '#80e0ff', body: '#1c60ff', core: '#ffffff', w: 10, scorch: true },
};
function hueOf(pal, t, k = 0) { return pal.rainbow ? RAINBOW[(((t * 10) | 0) + k) % 7] : pal.glow; }
export function drawLaser(ctx, ax, ay, bx, by, pal, t, a = 1, wm = 1) {
  const col = hueOf(pal, t), body = pal.rainbow ? deep(col, 0.35) : pal.body, w = pal.w * wm * (1 + 0.15 * Math.sin(t * 20));
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; // the dark underlay: the beam reads on a bright floor
  ctx.globalAlpha = 0.32 * a; ctx.strokeStyle = '#0a0412'; ctx.lineWidth = w * 3.1; line(ctx, ax, ay, bx, by);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.2 * a; ctx.strokeStyle = col; ctx.lineWidth = w * 3; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = body; ctx.lineWidth = w; line(ctx, ax, ay, bx, by);
  ctx.setLineDash([w * 2.4, w * 1.7]); ctx.lineDashOffset = -t * 460; // energy flowing out along it
  ctx.globalAlpha = 0.8 * a; ctx.strokeStyle = col; ctx.lineWidth = w * 0.6; line(ctx, ax, ay, bx, by);
  ctx.setLineDash([]);
  ctx.globalAlpha = a; ctx.strokeStyle = pal.core; ctx.lineWidth = Math.max(1.2, w * 0.26); line(ctx, ax, ay, bx, by);
  glow(ctx, ax, ay, w * 3.2, col, 0.8 * a); star(ctx, ax, ay, w * 2.2, '#ffffff', 0.75 * a, t * 5);
  glow(ctx, bx, by, w * 5.5, col, a); hot(ctx, bx, by, w * 2.3, '#ffffff', a); // the impact: the focal point
  for (let i = 0; i < 3; i++) streak(ctx, bx, by, w * (5 + 2.5 * Math.sin(t * 13 + i * 2)), 1.1, i ? hueOf(pal, t, i * 2) : '#ffffff', 0.7 * a, t * (5 + i * 3) + i * 2.1);
  done(ctx);
}
function laserTick(bm, dt, pal) {
  const [ox, oy, oz] = castOrigin(bm.src, bm.ang);
  for (const [ex, ey, a] of bm.ends) {
    const col = hueOf(pal, bm.t, randi(0, 6));
    for (let n = Math.random() * dt * 55; n > 0.5 || Math.random() < n; n--) { // sparks spraying back off the impact
      const aa = a + Math.PI + rand(-1.4, 1.4), s = rand(2, 5.5);
      spawn({ type: 'spark', x: ex, y: ey, z: 16, vx: Math.cos(aa) * s, vy: Math.sin(aa) * s, vz: rand(30, 150), g: 380, drag: 1, life: rand(0.2, 0.45), size: rand(1, 1.7), ramp: ['#ffffff', col, deep(col)], add: true });
      if (n < 1) break;
    }
    if (Math.random() < dt * 34) { // motes peeling off its sides
      const u = Math.random(), pa = a + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2, v = rand(0.3, 1);
      spawn({ type: 'ember', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, 16, u), vx: Math.cos(pa) * v, vy: Math.sin(pa) * v, vz: rand(-8, 26), drag: 1.5, life: rand(0.3, 0.6), size: rand(0.7, 1.3), ramp: ['#ffffff', col], add: true, seed: rand(9) });
    }
    if (pal.scorch && Math.random() < dt * 8) addDecal(ex + rand(-0.15, 0.15), ey + rand(-0.15, 0.15), 'rgba(16,8,6,0.6)', rand(0.18, 0.3), 'scorch', 0.7);
    light(ex, ey, 3.2, 1.3, 16, pal.glow); light((ox + ex) / 2, (oy + ey) / 2, 2.4, 0.7, 20, pal.glow);
  }
  return true;
}
const laserSkill = (pal) => ({
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawLaser(ctx, ax, ay, bx, by, pal, bm.t, Math.min(1, bm.t / 0.08)); return true; },
  beamTick: (bm, dt) => laserTick(bm, dt, pal),
});

// ================================================================ B2 the orbital strike
// The caster's beam turns into a thin targeting laser; a column of light falls from the top of the screen onto its
// end, follows the aim, scorches a trail on the floor, flares, and kicks up debris and smoke.
const ORB = { glow: '#ff7a20', body: '#d02800', core: '#ffe8c0', w: 2.2 };
class OrbitalColumn {
  constructor(bm) { const [x, y] = orbitalAt(bm); Object.assign(this, { bm, x, y, t: 0, fade: 0, add: false, lx: x, ly: y }); }
  update(dt) {
    this.t += dt;
    const bm = this.bm;
    if (beamOn(bm) && bm.ends[0]) {
      const [ex, ey] = orbitalAt(bm), k = Math.min(1, dt * 12);
      this.x += (ex - this.x) * k; this.y += (ey - this.y) * k;
      if (Math.hypot(this.x - this.lx, this.y - this.ly) > 0.28) { // the scorched trail it leaves
        this.lx = this.x; this.ly = this.y;
        addDecal(this.x + rand(-0.08, 0.08), this.y + rand(-0.08, 0.08), 'rgba(18,7,3,0.78)', rand(0.34, 0.46), 'scorch', 0.85);
        for (let i = 0; i < 3; i++) spawn({ type: 'ember', x: this.x + rand(-0.3, 0.3), y: this.y + rand(-0.3, 0.3), z: 1, vz: rand(2, 10), life: rand(0.9, 1.8), size: rand(0.8, 1.3), ramp: ['#ffe080', '#ff7020', '#a02000'], add: true, seed: rand(9), fl: 11 });
      }
      if (Math.random() < dt * 40) { const a = rand(TAU), s = rand(2, 5); spawn({ type: 'spark', x: this.x, y: this.y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 220), g: 420, drag: 0.6, life: rand(0.3, 0.6), size: rand(1, 1.8), ramp: ['#ffffff', '#ffb040', '#ff5010'], add: true }); }
      if (Math.random() < dt * 14) spawn({ type: 'shard', x: this.x, y: this.y, z: 2, vx: rand(-2, 2), vy: rand(-2, 2), vz: rand(90, 170), g: 420, life: rand(0.5, 0.8), size: rand(1.6, 2.6), color: '#2a1c14', rot: rand(TAU), vr: rand(-9, 9) });
      if (Math.random() < dt * 9) spawn({ type: 'puff', x: this.x + rand(-0.3, 0.3), y: this.y + rand(-0.3, 0.3), z: 6, vz: rand(18, 34), life: rand(1, 1.6), size: 6, size1: 18, ramp: ['#3a2a22', '#241a16', '#141010'], alpha: 0.45, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.6, 0.6) });
      light(this.x, this.y, 4.5, 1.6, 30, '#ff8030');
    } else this.fade += dt;
    return this.fade < 0.35;
  }
  draw(ctx) {
    const a = Math.min(1, this.t / 0.12) * (1 - this.fade / 0.35), t = this.t;
    const x = isoX(this.x, this.y), y = isoY(this.x, this.y), top = camera.viewRect().y0 - 60;
    const w = 20 * (1 + 0.1 * Math.sin(t * 31)) * (0.35 + 0.65 * easeOut(Math.min(1, t / 0.18)));
    shimmer(ctx, x - w * 2.2, y - 70, w * 4.4, 76, 2.2, t, 0.5); // the air over the strike boils
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.25 * a; ctx.strokeStyle = '#120402'; ctx.lineWidth = w * 2.6; line(ctx, x, top, x, y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16 * a; ctx.strokeStyle = '#ff7020'; ctx.lineWidth = w * 3.4; line(ctx, x, top, x, y);
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = '#d83000'; ctx.lineWidth = w; line(ctx, x, top, x, y);
    for (let i = 0; i < 7; i++) { // knots of light pouring down the shaft, quickening as they near the ground
      const u = ((t * 1.9 + i / 7) % 1), yy = top + (y - top) * u * u;
      glow(ctx, x, yy, w * (0.9 + 0.5 * u), '#ffc070', 0.55 * a * (0.4 + 0.6 * u));
    }
    floorGlow(ctx, x, y, w * 4.4, '#ff6010', 0.9 * a);
    for (let i = 0; i < 2; i++) { const k = ((t * 2.2 + i * 0.5) % 1); ring(ctx, x, y, w * (1 + k * 3.4), '#ffb060', (1 - k) * 0.8 * a); }
    for (let i = 0; i < 3; i++) streak(ctx, x, y - 4, w * (3.5 + Math.sin(t * 17 + i * 2)), 1.4, i ? '#ff9040' : '#ffffff', 0.6 * a, i * 1.05 + Math.sin(t * 3) * 0.2);
    done(ctx);
  }
  drawCore(ctx) {
    const a = Math.min(1, this.t / 0.12) * (1 - this.fade / 0.35), x = isoX(this.x, this.y), y = isoY(this.x, this.y), top = camera.viewRect().y0 - 60;
    ctx.globalAlpha = a; ctx.strokeStyle = '#fff4e0'; ctx.lineWidth = 5 + Math.sin(this.t * 40) * 1.2; ctx.lineCap = 'butt';
    line(ctx, x, top, x, y);
    hot(ctx, x, y, 16, '#ffffff', a);
    ctx.globalAlpha = 1;
  }
}
/** where the strike falls: on the aim, out along the beam (no further than its wall) */
function orbitalAt(bm) {
  const s = bm.src, e = bm.ends[0];
  if (!e) return [s.x, s.y];
  const L = Math.hypot(e[0] - s.x, e[1] - s.y), d = s.aim ? Math.min(L, Math.max(1, Math.hypot(s.aim[0] - s.x, s.aim[1] - s.y))) : L;
  return [s.x + Math.cos(bm.ang) * d, s.y + Math.sin(bm.ang) * d];
}
const orbitalSkill = {
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawLaser(ctx, ax, ay, bx, by, ORB, bm.t, 0.75 * Math.min(1, bm.t / 0.08)); return true; },
  beamTick: (bm) => {
    if (!bm.orbital) { bm.orbital = addFx(new OrbitalColumn(bm)); flash(0.05); sfx('explode', 0.5); }
    return true;
  },
};

// ================================================================ B3 the judgment ray
// A wide soft god-ray widening from the weapon, gold, its edges shimmering on noise, bands of light scrolling down its
// length, dust motes and a few feathers drifting in it, a radiant burst where it lands.
const SUN = { glow: '#ffd860', body: '#d89a10', core: '#fffbe8' };
export function drawSunray(ctx, ax, ay, bx, by, t, a = 1, wide = 1) {
  const len = Math.hypot(bx - ax, by - ay) || 1, nx = (bx - ax) / len, ny = (by - ay) / len, qx = -ny, qy = nx;
  const w0 = 4 * wide, w1 = 22 * wide, N = 14;
  ctx.globalCompositeOperation = 'lighter';
  for (const [wk, al] of [[1.7, 0.05], [1.15, 0.08], [0.6, 0.1]]) { // the soft body in three falling layers, its edges shimmering
    ctx.beginPath();
    for (let i = 0; i <= N; i++) { const u = i / N, h = lerp(w0, w1, u) * wk + noise2(u * 5 - t * 3, 1.7) * 4 * u; ctx[i ? 'lineTo' : 'moveTo'](ax + nx * len * u + qx * h, ay + ny * len * u + qy * h); }
    for (let i = N; i >= 0; i--) { const u = i / N, h = lerp(w0, w1, u) * wk + noise2(u * 5 - t * 3, 4.1) * 4 * u; ctx.lineTo(ax + nx * len * u - qx * h, ay + ny * len * u - qy * h); }
    ctx.closePath();
    const g = ctx.createLinearGradient(ax, ay, bx, by);
    g.addColorStop(0, `rgba(255,236,170,${0.5 * a})`); g.addColorStop(0.15, `rgba(255,220,120,${0.85 * a})`); g.addColorStop(0.75, `rgba(255,200,80,${0.6 * a})`); g.addColorStop(1, `rgba(255,170,40,${0.15 * a})`);
    ctx.globalAlpha = al * 4; ctx.fillStyle = g; ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) { // thin rays fanning inside it, flickering
    const s = (i / 4 - 0.5) * 1.6, f = 0.5 + 0.5 * noise2(t * 4 + i * 3.1, 9.2);
    ctx.globalAlpha = (0.15 + 0.35 * f) * a; ctx.strokeStyle = '#fff2c0'; ctx.lineWidth = 1.2 + f * 1.4;
    line(ctx, ax + qx * s * w0, ay + qy * s * w0, bx + qx * s * w1, by + qy * s * w1);
  }
  ctx.setLineDash([10, 34]); ctx.lineDashOffset = -t * 320; // bands of light running down it
  ctx.globalAlpha = 0.3 * a; ctx.strokeStyle = '#fff6d0'; ctx.lineWidth = 10 * wide; line(ctx, ax, ay, bx, by);
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.6 * a; ctx.strokeStyle = '#ffc840'; ctx.lineWidth = 6 * wide; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#fffdf0'; ctx.lineWidth = 2.2 * wide; line(ctx, ax, ay, bx, by);
  glow(ctx, ax, ay, 12 * wide, '#ffe080', 0.6 * a);
  floorGlow(ctx, bx, by + 12, 70 * wide, '#ffc040', 0.6 * a);
  glow(ctx, bx, by, 34 * wide, '#ffe070', a);
  for (let i = 0; i < 4; i++) streak(ctx, bx, by, 60 * wide * (0.7 + 0.3 * Math.sin(t * 6 + i)), 1.2, '#fff0b0', 0.55 * a, (i * Math.PI) / 4 + t * 0.6);
  star(ctx, bx, by, 26 * wide, '#ffffff', a, t * 1.5);
  done(ctx);
}
function sunTick(bm, dt, wide) {
  const [ox, oy, oz] = castOrigin(bm.src, bm.ang);
  for (const [ex, ey, a] of bm.ends) {
    if (Math.random() < dt * 40 * wide) { // dust motes hanging in the light
      const u = Math.random(), off = rand(-0.4, 0.4) * u * wide, pa = a + Math.PI / 2;
      spawn({ type: 'ember', x: lerp(ox, ex, u) + Math.cos(pa) * off, y: lerp(oy, ey, u) + Math.sin(pa) * off, z: lerp(oz, 16, u) + rand(-6, 6), vx: rand(-0.15, 0.15), vy: rand(-0.15, 0.15), vz: rand(-6, 10), life: rand(0.7, 1.3), size: rand(0.5, 1), ramp: ['#fffbe0', '#ffd860'], add: true, seed: rand(9), fl: 7 });
    }
    if (Math.random() < dt * 2.5) { // a feather now and then
      const u = rand(0.3, 1);
      spawn({ type: 'flake', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, 16, u) + 10, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: -12, g: 0, life: rand(1, 1.6), size: rand(2.2, 3), long: 2.4, color: '#fffaf0', rot: rand(TAU), vr: rand(-3, 3), alpha: 0.85 });
    }
    light(ex, ey, 4, 1.3, 16, SUN.glow); light((ox + ex) / 2, (oy + ey) / 2, 3, 0.8, 20, SUN.glow);
  }
  return true;
}
const sunSkill = (wide = 1) => ({
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawSunray(ctx, ax, ay, bx, by, bm.t, Math.min(1, bm.t / 0.1), wide); return true; },
  beamTick: (bm, dt) => sunTick(bm, dt, wide),
});

// ================================================================ B4 the rail shot
// A white-hot line wound with a double helix of two cyan strands corkscrewing out from the muzzle, a punch-through
// flare at the far end; it leaves an ionised trail that breaks up into motes.
export function drawRail(ctx, ax, ay, bx, by, t, a = 1) {
  const len = Math.hypot(bx - ax, by - ay) || 1, nx = (bx - ax) / len, ny = (by - ay) / len, qx = -ny, qy = nx;
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.3 * a; ctx.strokeStyle = '#02080e'; ctx.lineWidth = 12; line(ctx, ax, ay, bx, by);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.22 * a; ctx.strokeStyle = '#40c8ff'; ctx.lineWidth = 15; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#1878ff'; ctx.lineWidth = 4.5; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; line(ctx, ax, ay, bx, by);
  const n = Math.max(10, (len / 5) | 0);
  for (let s = 0; s < 2; s++) { // the two strands; the near half of each turn bright and thick, the far half thin
    let px = ax, py = ay;
    for (let i = 1; i <= n; i++) {
      const u = i / n, ph = u * len * 0.085 - t * 24 + s * Math.PI, amp = 7 * Math.min(1, u * 5), c = Math.cos(ph);
      const x = ax + nx * len * u + qx * Math.sin(ph) * amp, y = ay + ny * len * u + qy * Math.sin(ph) * amp;
      ctx.globalAlpha = a * (0.45 + 0.45 * c); ctx.strokeStyle = c > 0 ? '#d8faff' : '#38a8ff'; ctx.lineWidth = 1 + c * 0.9 + 0.6;
      line(ctx, px, py, x, y); px = x; py = y;
    }
  }
  glow(ctx, ax, ay, 16, '#60d0ff', 0.9 * a); ring(ctx, ax, ay, 10 + (t * 60) % 14, '#a8ecff', 0.6 * a, 1);
  streak(ctx, bx, by, 64, 1.6, '#a8ecff', 0.8 * a, Math.atan2(ny, nx) + Math.PI / 2); // the punch-through
  glow(ctx, bx, by, 26, '#40c8ff', a); star(ctx, bx, by, 18, '#ffffff', a, t * 6);
  done(ctx);
}
class RailTrail { // the ionised trail after the shot: the line fades, the helix loosens, motes break off
  constructor(ox, oy, oz, ex, ey, ez = 16, dur = 0.4) {
    Object.assign(this, { t: 0, dur, add: true, ax: isoX(ox, oy), ay: isoY(ox, oy) - oz, bx: isoX(ex, ey), by: isoY(ex, ey) - ez });
    for (let i = 0; i < fxN(26); i++) { const u = Math.random(); spawn({ type: 'ember', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, ez, u) + rand(-4, 4), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(4, 18), drag: 1, life: rand(0.4, 0.9), size: rand(0.6, 1.2), ramp: ['#ffffff', '#7ae0ff', '#2060ff'], add: true, seed: rand(9) }); }
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, a = (1 - k) * (1 - k);
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = '#40b0ff'; ctx.lineWidth = 6 + k * 10; line(ctx, this.ax, this.ay, this.bx, this.by);
    ctx.globalAlpha = a; ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 1.5; line(ctx, this.ax, this.ay, this.bx, this.by);
    done(ctx);
  }
}
const railSkill = {
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawRail(ctx, ax, ay, bx, by, bm.t, Math.min(1, bm.t / 0.05)); return true; },
  beamTick: (bm, dt) => {
    const [ox, oy, oz] = castOrigin(bm.src, bm.ang);
    if (!bm.railFx) bm.railFx = addFx({ t: 0, update(d) { this.t += d; if (beamOn(bm)) { const e = bm.ends[0]; if (e) this.last = [...castOrigin(bm.src, bm.ang), e[0], e[1]]; return true; } if (this.last) addFx(new RailTrail(...this.last)); return false; }, draw() {} });
    for (const [ex, ey] of bm.ends) {
      if (Math.random() < dt * 30) { const u = Math.random(); spawn({ type: 'ember', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, 16, u), vz: rand(2, 12), life: rand(0.35, 0.7), size: rand(0.6, 1.1), ramp: ['#ffffff', '#7ae0ff'], add: true, seed: rand(9) }); }
      if (Math.random() < dt * 40) { const a = rand(TAU), s = rand(2, 4); spawn({ type: 'spark', x: ex, y: ey, z: 16, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 140), g: 400, life: rand(0.2, 0.4), size: 1.2, ramp: ['#ffffff', '#60d0ff'], add: true }); }
      light(ex, ey, 3, 1.2, 16, '#60d0ff'); light((ox + ex) / 2, (oy + ey) / 2, 2.4, 0.7, 20, '#60d0ff');
    }
    return true;
  },
  beamHit: (bm, ox, oy, ex, ey, oz = 26) => { addFx(new RailShot(ox, oy, oz, ex, ey)); return true; },
};
class RailShot { // an instant rail shot: the helix line for a few frames, then its ionised trail
  constructor(ox, oy, oz, ex, ey) { Object.assign(this, { ox, oy, oz, ex, ey, t: 0, dur: 0.12, add: true }); light(ex, ey, 3.5, 1.4, 16, '#60d0ff'); }
  update(dt) { this.t += dt; if (this.t >= this.dur) { addFx(new RailTrail(this.ox, this.oy, this.oz, this.ex, this.ey)); return false; } return true; }
  draw(ctx) { drawRail(ctx, isoX(this.ox, this.oy), isoY(this.ox, this.oy) - this.oz, isoX(this.ex, this.ey), isoY(this.ex, this.ey) - 16, this.t, 1); }
}

// ================================================================ B5 the Prismatic Refractor
// A spinning faceted crystal with a white light core and rainbow glints; on the first foe it strikes, the white light
// it carries splits into seven spectral rays fanning forward, each a hit on whatever stands on it.
function drawPrism(ctx, x, y, a, s, E, t) {
  const r = 8 * s, spin = t * 7;
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, r * 2.6, '#c8b0ff', 0.55);
  for (let i = 0; i < 3; i++) glow(ctx, x + Math.cos(spin + i * 2.1) * r * 0.9, y + Math.sin(spin + i * 2.1) * r * 0.5, r * 0.9, RAINBOW[(i * 2 + ((t * 8) | 0)) % 7], 0.5);
  ctx.globalCompositeOperation = 'source-over';
  const pts = [];
  for (let i = 0; i < 6; i++) { const q = spin + (i * TAU) / 6; pts.push([x + Math.cos(q) * r * 0.62, y + Math.sin(q) * r * 0.36]); }
  const top = [x, y - r * 1.05], bot = [x, y + r * 0.95];
  for (let i = 0; i < 6; i++) { // the facets, lit by how they face the light
    const p = pts[i], q = pts[(i + 1) % 6], lit = 0.5 + 0.5 * Math.cos(spin + (i * TAU) / 6 - 0.8);
    for (const tip of [top, bot]) {
      ctx.fillStyle = `rgba(${200 + 55 * lit | 0},${210 + 45 * lit | 0},255,${0.5 + 0.4 * lit})`;
      ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(40,20,90,0.7)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(top[0], top[1]); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.lineTo(bot[0], bot[1]); ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  hot(ctx, x, y, r * 0.9, '#ffffff', 0.95);
  star(ctx, pts[((t * 5) | 0) % 6][0], pts[((t * 5) | 0) % 6][1], r * 1.2, RAINBOW[((t * 9) | 0) % 7], 0.9, t * 4);
  done(ctx);
}
class Refraction {
  constructor(x, y, rays, base) {
    Object.assign(this, { x, y, rays, base, t: 0, dur: 0.38, add: true });
    const bx = x - Math.cos(base) * 1.7, by = y - Math.sin(base) * 1.7;
    this.in = [isoX(bx, by), isoY(bx, by) - 26]; this.at = [isoX(x, y), isoY(x, y) - 26];
    for (const r of rays) r.px = [isoX(r.ex, r.ey), isoY(r.ex, r.ey) - 16];
    light(x, y, 3.5, 1.4, 26, '#ffffff');
    for (let i = 0; i < fxN(18); i++) { const c = RAINBOW[i % 7], q = base + rand(-0.8, 0.8), v = rand(1.5, 4); spawn({ type: 'ember', x, y, z: 26, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(-20, 50), drag: 2, life: rand(0.25, 0.55), size: rand(0.8, 1.4), ramp: ['#ffffff', c], add: true, seed: i }); }
  }
  update(dt) {
    this.t += dt;
    if (this.t < 0.2) for (const r of this.rays) light(lerp(this.x, r.ex, 0.6), lerp(this.y, r.ey, 0.6), 1.8, 0.6, 18, r.col);
    return this.t < this.dur;
  }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.12 ? 1 : 1 - (k - 0.12) / 0.88, grow = easeOut3(Math.min(1, this.t / 0.07));
    const [sx, sy] = this.at;
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5 * (1 - k * 0.6); line(ctx, this.in[0], this.in[1], sx, sy);
    for (const r of this.rays) {
      const bx = lerp(sx, r.px[0], grow), by = lerp(sy, r.px[1], grow);
      ctx.globalAlpha = 0.28 * a; ctx.strokeStyle = r.col; ctx.lineWidth = 9; line(ctx, sx, sy, bx, by);
      ctx.globalAlpha = 0.95 * a; ctx.lineWidth = 2.6; line(ctx, sx, sy, bx, by);
      ctx.globalAlpha = 0.8 * a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.9; line(ctx, sx, sy, bx, by);
      if (grow >= 1) glow(ctx, bx, by, 10, r.col, a);
    }
    for (let i = 0; i < 3; i++) glow(ctx, sx + (i - 1) * 2.5, sy, 22, ['#ff4040', '#40ff60', '#4060ff'][i], 0.5 * a); // a chromatic split
    star(ctx, sx, sy, 26 * (1 + k), '#ffffff', a, this.base);
    done(ctx);
  }
  drawCore(ctx) { const a = 1 - this.t / this.dur; hot(ctx, this.at[0], this.at[1], 12, '#ffffff', a); ctx.globalAlpha = 1; }
}
/** split the crystal's light at (x, y): 7 rays over ~70 degrees ahead of `base`, 6 tiles, a hit each (2 at most per foe) */
export function refract(w, src, team, x, y, base, dmg, o, skip) {
  const rays = [], hits = new Map();
  for (let i = 0; i < 7; i++) {
    const a = base + (i / 6 - 0.5) * 1.22, L = w.map.rayLength(x, y, a, 6), ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L;
    rays.push({ ex, ey, col: RAINBOW[i] });
    if (!src || !dmg) continue;
    for (const c of lineTargets(w, team, x, y, ex, ey, 0.45)) {
      if (skip && skip.has(c.id)) continue;
      const n = hits.get(c) || 0;
      if (n >= 2 || c.dead) continue;
      hits.set(c, n + 1);
      hit(src, c, roll(dmg) * 0.5, 'arcane', { ...o, ang: a });
    }
  }
  addFx(new Refraction(x, y, rays, base));
  sfx('arcane', 0.8);
}
const refractorSkill = {
  projTick: (pr) => {
    if (pr.refracted || !pr.hitSet.size) return;
    pr.refracted = true;
    refract(pr.world, pr.src, pr.team, pr.x, pr.y, Math.atan2(pr.vy, pr.vx), pr.dmg, pr.o, pr.hitSet);
  },
};

// ================================================================ B6 the life siphon
// A wavy dark-red ribbon from the victim to the caster, two strands twisting, blood droplets running along it to the
// caster, and a pulse at the caster as each one arrives.
function siphonVictim(bm) {
  const s = bm.src, e = bm.ends[0];
  if (!e) return null;
  const L = lineTargets(bm.world, bm.team, s.x, s.y, e[0], e[1], 0.55);
  let best = null, bd = 1e9;
  for (const c of L) { const d = (c.x - s.x) ** 2 + (c.y - s.y) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}
const siphonPt = (ax, ay, vx, vy, u, t, ph) => { // a point on the ribbon, u = 0 at the caster
  const len = Math.hypot(vx - ax, vy - ay) || 1, qx = -(vy - ay) / len, qy = (vx - ax) / len, off = Math.sin(u * 9 - t * 12 + ph) * 7 * Math.sin(u * Math.PI);
  return [lerp(ax, vx, u) + qx * off, lerp(ay, vy, u) + qy * off];
};
const siphonSkill = {
  beamTick: (bm, dt) => {
    const v = siphonVictim(bm);
    bm.vic = v;
    bm.drops = bm.drops || [];
    if ((bm.dropT = (bm.dropT || 0) - dt) <= 0 && v) { bm.dropT = 0.07; bm.drops.push({ u: 1, sp: rand(1.6, 2.4), ph: rand(TAU) }); }
    for (let i = bm.drops.length - 1; i >= 0; i--) { const d = bm.drops[i]; d.u -= d.sp * dt; if (d.u <= 0) { bm.drops.splice(i, 1); bm.pulse = 1; } }
    bm.pulse = Math.max(0, (bm.pulse || 0) - dt * 4);
    const s = bm.src;
    if (v) {
      light(v.x, v.y, 2.5, 1, 26, '#ff2020');
      if (Math.random() < dt * 10) { if (gore()) spawn({ type: 'blood', x: v.x, y: v.y, z: 26, vx: rand(-1, 1), vy: rand(-1, 1), vz: rand(10, 50), g: 260, life: 1, size: rand(1.2, 2), color: v.bloodColor || '#8a0b08' }); }
    }
    if (bm.pulse > 0.9) for (let i = 0; i < 3; i++) spawn({ type: 'ember', x: s.x + rand(-0.2, 0.2), y: s.y + rand(-0.2, 0.2), z: rand(18, 40), vz: rand(10, 30), life: 0.5, size: 1, ramp: ['#ffb0b0', '#ff2020'], add: true, seed: i });
    light(s.x, s.y, 2.2, 0.7 + 0.5 * bm.pulse, 26, '#ff3030');
    return true;
  },
  beamDraw: (ctx, bm, ax, ay, bx, by) => {
    const v = bm.vic, t = bm.t, a = Math.min(1, t / 0.12);
    const vx = v ? isoX(v.x, v.y) : bx, vy = v ? isoY(v.x, v.y) - 26 : by, n = 18;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const strand = (ph, w, col, al, mode) => {
      ctx.globalCompositeOperation = mode; ctx.globalAlpha = al * a; ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const [x, y] = siphonPt(ax, ay, vx, vy, i / n, t, ph); ctx[i ? 'lineTo' : 'moveTo'](x, y); }
      ctx.stroke();
    };
    strand(0, 8, '#1a0004', 0.5, 'source-over');
    strand(0, 4, '#b01020', 0.95, 'lighter'); strand(2.4, 2.2, '#e02030', 0.8, 'lighter');
    strand(0, 1.2, '#ffa0a0', 0.9, 'lighter');
    for (const d of bm.drops || []) { const [x, y] = siphonPt(ax, ay, vx, vy, d.u, t, 0); glow(ctx, x, y, 7, '#ff2020', 0.8 * a); hot(ctx, x, y, 3.2, '#ffd0d0', a); }
    glow(ctx, vx, vy, 18 + Math.sin(t * 9) * 3, '#a00010', 0.85 * a);
    const pz = bm.pulse || 0;
    glow(ctx, ax, ay, 14 + pz * 14, '#ff3030', (0.5 + 0.5 * pz) * a);
    if (pz > 0) ring(ctx, isoX(bm.src.x, bm.src.y), isoY(bm.src.x, bm.src.y), 14 + (1 - pz) * 26, '#ff4040', pz * 0.8 * a);
    done(ctx);
    return true;
  },
};

// ================================================================ B7 the freezing breath
// A cone of rolling frost mist, a cyan-white core streaming from the weapon, ice crystals forming in the air and
// glinting, frost spreading on the floor under it.
class FrostCone {
  constructor(bm) { Object.assign(this, { bm, t: 0, fade: 0, add: true }); }
  update(dt) { this.t += dt; if (!beamOn(this.bm)) this.fade += dt; return this.fade < 0.25; }
  draw(ctx) {
    const bm = this.bm, a = Math.min(1, this.t / 0.1) * (1 - this.fade / 0.25), [ox, oy, oz] = castOrigin(bm.src, bm.ang), L = bm.len * 0.7;
    const ax = isoX(ox, oy), ay = isoY(ox, oy) - oz;
    ctx.globalCompositeOperation = 'lighter';
    for (const [half, al, col] of [[0.42, 0.13, '#5ab8ff'], [0.22, 0.22, '#bff0ff']]) {
      ctx.beginPath(); ctx.moveTo(ax, ay);
      for (let i = 0; i <= 10; i++) {
        const q = bm.ang - half + (i / 10) * half * 2, r = L * (0.85 + 0.15 * noise2(i * 0.7 + this.t * 4, 3.3)), x = ox + Math.cos(q) * r, y = oy + Math.sin(q) * r;
        ctx.lineTo(isoX(x, y), isoY(x, y) - 12);
      }
      ctx.closePath(); ctx.globalAlpha = al * a; ctx.fillStyle = col; ctx.fill();
    }
    const ex = ox + Math.cos(bm.ang) * L * 0.8, ey = oy + Math.sin(bm.ang) * L * 0.8, bx = isoX(ex, ey), by = isoY(ex, ey) - 14;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = '#7ad8ff'; ctx.lineWidth = 8; line(ctx, ax, ay, bx, by);
    ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#f0fdff'; ctx.lineWidth = 2.4; line(ctx, ax, ay, lerp(ax, bx, 0.7), lerp(ay, by, 0.7));
    glow(ctx, ax, ay, 16, '#a8e8ff', a);
    done(ctx);
  }
}
const frostBreathSkill = {
  beamTick: (bm, dt) => {
    if (!bm.frostCone) bm.frostCone = addFx(new FrostCone(bm));
    const [ox, oy, oz] = castOrigin(bm.src, bm.ang), a = bm.ang;
    for (let i = 0; i < (G.touch ? 1 : 2); i++) { // mist rolling out, growing and slowing
      const q = a + rand(-0.42, 0.42), sp = rand(5, 8.5);
      const add = Math.random() < 0.5;
      spawn({ type: 'puff', x: ox, y: oy, z: oz, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(-14, 4), drag: 1.6, life: bm.len / sp * rand(0.7, 1), size: 3, size1: rand(12, 18), ramp: add ? ['#bfeeff', '#4aa8ff', '#1a5ad0', '#0a2a80'] : MIST, alpha: add ? 0.5 : 0.36, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), add });
    }
    if (Math.random() < dt * 26) { // crystals forming in the air, glinting
      const q = a + rand(-0.4, 0.4), r = rand(0.25, 0.85) * bm.len * 0.8, x = ox + Math.cos(q) * r, y = oy + Math.sin(q) * r;
      spawn({ type: 'flake', x, y, z: rand(6, 26), vx: Math.cos(q) * 0.6, vy: Math.sin(q) * 0.6, vz: -4, life: rand(0.6, 1.1), size: rand(1.6, 2.8), long: 2.2, ramp: ICE, rot: rand(TAU), vr: rand(-2, 2), alpha: 0.9 });
      spawn({ type: 'ember', x, y, z: rand(6, 26), life: 0.22, size: 1.4, ramp: ['#ffffff', '#bff0ff'], add: true, seed: rand(9) });
    }
    if (Math.random() < dt * 9) { const q = a + rand(-0.4, 0.4), r = rand(0.4, 0.95) * bm.len * 0.75; addDecal(ox + Math.cos(q) * r, oy + Math.sin(q) * r, '#b0e0ff', rand(0.35, 0.6), 'frost', 0.55); }
    const ex = ox + Math.cos(a) * bm.len * 0.5, ey = oy + Math.sin(a) * bm.len * 0.5;
    light(ex, ey, 3.5, 1.1, 18, '#8ad8ff');
    return true;
  },
};

// ================================================================ B8 the monsters' charged lasers
// The eye charges (motes drawn in, a growing glow) through the wind-up; then a hostile beam: a dark underlay, a red-
// magenta (or its element's) glow, a thin white-hot core, sparks where it touches the floor, a scorched trail. A
// boss's beam is a single huge blast with a flash and a refracting shock where it lands.
const HOSTILE = '#ff2a6a';
const hostileCol = (el) => (!el || el === 'phys' || el === 'arcane' ? HOSTILE : elem(el).glow);
const eyeZ = (m) => clamp((m.artH || m.spriteH || 40) * (m.scale || 1) * 0.72, 22, 140) + (m.fly ? 18 : 0);
const eyeXY = (m) => [m.x + Math.cos(m.facing || 0) * 0.2, m.y + Math.sin(m.facing || 0) * 0.2];
class EyeCharge {
  constructor(m, act) { Object.assign(this, { m, act, t: 0, add: true, col: hostileCol(m.el), dur: act.windup || 0.6 }); }
  update(dt) {
    this.t += dt;
    const m = this.m, alive = !m.dead && m.action === this.act && m.state === 'windup';
    if (alive && Math.random() < dt * 40) {
      const [x, y] = eyeXY(m), z = eyeZ(m), q = rand(TAU), r = rand(0.7, 1.3);
      spawn({ type: 'ember', x: x + Math.cos(q) * r, y: y + Math.sin(q) * r, z: z + rand(-20, 20), life: 0.3, size: rand(0.8, 1.3), ramp: ['#ffffff', this.col], add: true, seed: q,
        upd: (p, d) => { p.x += (x - p.x) * d * 9; p.y += (y - p.y) * d * 9; p.z += (z - p.z) * d * 9; } });
    }
    return alive && this.t < this.dur + 0.1;
  }
  draw(ctx) {
    const m = this.m, [x, y] = eyeXY(m), k = Math.min(1, this.t / this.dur), px = isoX(x, y), py = isoY(x, y) - eyeZ(m);
    glow(ctx, px, py, 8 + 22 * k, this.col, 0.4 + 0.5 * k);
    hot(ctx, px, py, 3 + 6 * k, '#ffffff', 0.4 + 0.6 * k);
    if (k > 0.6) star(ctx, px, py, 10 + 18 * k, '#ffffff', (k - 0.6) * 2.5, this.t * 6);
    done(ctx);
  }
}
class EyeSweep {
  constructor(m, act, el) { Object.assign(this, { m, act, el, col: hostileCol(el), t: 0, seen: 0, fade: 0, add: true, ex: m.x, ey: m.y, lx: null, ly: null }); }
  feed(a) { this.ex = a.ex; this.ey = a.ey; this.seen = 0; }
  update(dt) {
    this.t += dt; this.seen += dt;
    if (this.seen > 0.08 || this.m.dead) { this.fade += dt; return this.fade < 0.15; }
    const { ex, ey } = this;
    if (this.lx == null || Math.hypot(ex - this.lx, ey - this.ly) > 0.3) {
      this.lx = ex; this.ly = ey;
      addDecal(ex, ey, 'rgba(20,6,10,0.7)', rand(0.18, 0.26), 'scorch', 0.75);
      spawn({ type: 'ember', x: ex, y: ey, z: 1, vz: 4, life: rand(0.6, 1.2), size: 1, ramp: ['#ffe0e0', this.col, '#400010'], add: true, seed: rand(9), fl: 13 });
    }
    if (Math.random() < dt * 45) { const a = rand(TAU), s = rand(1.5, 4); spawn({ type: 'spark', x: ex, y: ey, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(50, 150), g: 420, life: rand(0.2, 0.4), size: 1.2, ramp: ['#ffffff', this.col], add: true }); }
    light(ex, ey, 2.6, 1.1, 8, this.col);
    return true;
  }
  draw(ctx) {
    const m = this.m, a = (1 - this.fade / 0.15) * Math.min(1, this.t / 0.06), [x, y] = eyeXY(m);
    const ax = isoX(x, y), ay = isoY(x, y) - eyeZ(m), bx = isoX(this.ex, this.ey), by = isoY(this.ex, this.ey) - 4;
    drawFoeLaser(ctx, ax, ay, bx, by, this.col, this.t, a, 1);
  }
  drawCore(ctx) {
    const m = this.m, a = 1 - this.fade / 0.15, [x, y] = eyeXY(m);
    ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
    line(ctx, isoX(x, y), isoY(x, y) - eyeZ(m), isoX(this.ex, this.ey), isoY(this.ex, this.ey) - 4);
    ctx.globalAlpha = 1;
  }
}
/** a hostile laser from (ax, ay) to (bx, by) world px: underlay, glow, body, core; the eye and contact points lit */
export function drawFoeLaser(ctx, ax, ay, bx, by, col, t, a = 1, wm = 1) {
  const w = 4 * wm * (1 + 0.12 * Math.sin(t * 40));
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * a; ctx.strokeStyle = '#14000a'; ctx.lineWidth = w * 3.2; line(ctx, ax, ay, bx, by);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.25 * a; ctx.strokeStyle = col; ctx.lineWidth = w * 3.4; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = 0.95 * a; ctx.strokeStyle = deep(col, 0.3); ctx.lineWidth = w; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = a; ctx.strokeStyle = '#fff4f8'; ctx.lineWidth = Math.max(1, w * 0.3); line(ctx, ax, ay, bx, by);
  glow(ctx, ax, ay, 14 * wm, col, a); hot(ctx, ax, ay, 5 * wm, '#ffffff', a);
  glow(ctx, bx, by, 18 * wm, col, a); star(ctx, bx, by, 14 * wm, '#ffffff', 0.8 * a, t * 7);
  done(ctx);
}
class BossBeam {
  constructor(m, a) {
    const [x, y] = eyeXY(m), z = eyeZ(m);
    Object.assign(this, { m, x, y, z, ex: a.ex, ey: a.ey, col: hostileCol(a.el), t: 0, dur: 0.45, add: true });
    flash(0.15);
    const L = Math.hypot(a.ex - x, a.ey - y);
    for (let d = 0.6; d < L; d += 0.5) { const u = d / L; addDecal(lerp(x, a.ex, u) + rand(-0.1, 0.1), lerp(y, a.ey, u) + rand(-0.1, 0.1), 'rgba(22,6,12,0.72)', rand(0.3, 0.45), 'scorch', 0.8); }
    for (let i = 0; i < fxN(40); i++) { const u = Math.random(), q = rand(TAU), s = rand(1.5, 5); spawn({ type: 'spark', x: lerp(x, a.ex, u), y: lerp(y, a.ey, u), z: lerp(z, 6, u), vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(40, 180), g: 420, life: rand(0.3, 0.6), size: rand(1.2, 2), ramp: ['#ffffff', this.col], add: true }); }
    for (let i = 0; i < fxN(10); i++) spawn({ type: 'puff', x: a.ex + rand(-0.5, 0.5), y: a.ey + rand(-0.5, 0.5), z: 6, vz: rand(14, 30), life: rand(0.9, 1.5), size: 8, size1: 20, ramp: ['#3a2028', '#1a1014'], alpha: 0.5, v: randi(0, 3), rot: rand(TAU) });
  }
  update(dt) {
    this.t += dt;
    const k = 1 - this.t / this.dur;
    for (let u = 0; u <= 1; u += 0.34) light(lerp(this.x, this.ex, u), lerp(this.y, this.ey, u), 3.5, 1.6 * k, 20, this.col);
    return this.t < this.dur;
  }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.1 ? 1 : 1 - (k - 0.1) / 0.9, wm = 3.4 * (1 - k * 0.5);
    const ax = isoX(this.x, this.y), ay = isoY(this.x, this.y) - this.z, bx = isoX(this.ex, this.ey), by = isoY(this.ex, this.ey) - 6;
    if (k < 0.5) refractRing(ctx, bx, by + 6, 30 + k * 160, 14, 0.09 * (1 - k * 2));
    ctx.globalCompositeOperation = 'lighter';
    drawFoeLaser(ctx, ax, ay, bx, by, this.col, this.t, a, wm);
    ring(ctx, bx, by + 6, 20 + easeOut(k) * 70, this.col, a);
    done(ctx);
  }
  drawCore(ctx) {
    const a = 1 - this.t / this.dur;
    ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4 * a + 1; ctx.lineCap = 'round';
    line(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - this.z, isoX(this.ex, this.ey), isoY(this.ex, this.ey) - 6);
    ctx.globalAlpha = 1;
  }
}
function foeBeams(kind, m, a) {
  if (kind === 'windup') { if (a && (a.kind === 'mv_sweep' || a.kind === 'boss_beam')) addFx(new EyeCharge(m, a)); return false; }
  if (kind === 'sweep') {
    const act = a.act;
    if (!act.eyeFx || act.eyeFx.fade > 0) act.eyeFx = addFx(new EyeSweep(m, act, a.el));
    act.eyeFx.feed(a);
    return true;
  }
  if (kind === 'boss_beam') { addFx(new BossBeam(m, a)); return true; }
  return false;
}

// ================================================================ C1 frost ferns
// Dendritic ice: six arms from the centre with side branches at 60 degrees (and twigs off those), grown out to the
// edge over the nova's own time, glinting at the tips, then melting back from the tips.
export class FrostFern {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: 0, grow: o.grow || 0.35, hold: o.hold ?? 1, melt: o.melt || 0.8, add: true, a: o.alpha ?? 1, segs: [], tips: [] });
    this.dur = this.grow + this.hold + this.melt;
    this.map = o.map || (G.world && G.world.map); // the frost crazes the floor only, never up a wall or off the edge
    const arms = o.arms || 6, a0 = rand(TAU);
    for (let i = 0; i < arms; i++) this.arm(0, 0, a0 + (i * TAU) / arms + rand(-0.15, 0.15), r * rand(0.85, 1), 0);
  }
  arm(x0, y0, a, len, depth) {
    const steps = depth ? 2 + (this.r > 3 ? 1 : 0) : 4 + Math.min(4, Math.round(this.r));
    let x = x0, y = y0;
    for (let s = 1; s <= steps; s++) {
      const q = a + rand(-0.16, 0.16), l = len / steps, nx = x + Math.cos(q) * l, ny = y + Math.sin(q) * l;
      if (this.map && !this.map.isFloor(this.x + nx, this.y + ny)) break;
      this.segs.push([x, y, nx, ny, Math.hypot(x, y) / this.r, depth]);
      if (depth < 2) for (const side of [-1, 1]) if (Math.random() < (depth ? 0.55 : 0.85)) this.arm(nx, ny, a + side * Math.PI / 3, len * (1 - s / (steps + 1)) * 0.42, depth + 1);
      x = nx; y = ny;
    }
    if (depth < 2) this.tips.push([x, y]);
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  path(ctx, frac, depthMax) {
    ctx.beginPath();
    const X = this.x, Y = this.y;
    for (const [x0, y0, x1, y1, d0, depth] of this.segs) {
      if (depth > depthMax || d0 > frac) continue;
      const f = Math.min(1, (frac - d0) * 4);
      ctx.moveTo(isoX(X + x0, Y + y0), isoY(X + x0, Y + y0)); ctx.lineTo(isoX(X + lerp(x0, x1, f), Y + lerp(y0, y1, f)), isoY(X + lerp(x0, x1, f), Y + lerp(y0, y1, f)));
    }
  }
  draw(ctx) {
    const t = this.t, melt = Math.max(0, (t - this.grow - this.hold) / this.melt), frac = t < this.grow ? easeOut(t / this.grow) * 1.05 : 1.05 - melt * 1.05;
    const a = this.a * (melt > 0 ? 1 - melt * 0.6 : Math.min(1, t / 0.05) * 1);
    const cx = isoX(this.x, this.y), cy = isoY(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, cx, cy, this.r * R2PX * 1.05 * Math.min(1, frac), '#3a90ff', 0.22 * a);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.3 * a; ctx.strokeStyle = '#2a80ff'; ctx.lineWidth = 2.6; this.path(ctx, frac, 2); ctx.stroke();
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = '#9ad8ff'; ctx.lineWidth = 1; this.path(ctx, frac, 2); ctx.stroke();
    ctx.globalAlpha = 0.75 * a; ctx.strokeStyle = '#f0fbff'; ctx.lineWidth = 1.2; this.path(ctx, frac, 0); ctx.stroke();
    if (frac > 0.9) for (let i = 0; i < this.tips.length; i++) { // glints on the tips, twinkling
      const [x, y] = this.tips[i], tw = 0.5 + 0.5 * Math.sin(t * 9 + i * 2.3);
      star(ctx, isoX(this.x + x, this.y + y), isoY(this.x + x, this.y + y), 7 + 5 * tw, '#ffffff', a * tw * (1 - melt), t * 2 + i);
    }
    done(ctx);
  }
}
class IceRing { // the nova's front: a bright ring opening to its radius, a wall of snow riding on it
  constructor(x, y, r, dur) { Object.assign(this, { x, y, r, dur, t: 0, add: true }); }
  update(dt) { this.t += dt; return this.t < this.dur + 0.3; }
  draw(ctx) {
    const k = Math.min(1, this.t / this.dur), out = Math.max(0, (this.t - this.dur) / 0.3), px = isoX(this.x, this.y), py = isoY(this.x, this.y);
    const R = Math.max(1, this.r * R2PX * easeOut(k)), a = 1 - out;
    if (k < 1) floorGlow(ctx, px, py, R, '#4aa0ff', 0.14 * (1 - k));
    for (const [w, col, al] of [[14, '#3a90ff', 0.22], [6, '#9ad8ff', 0.6], [2, '#ffffff', 0.9]]) {
      ctx.globalAlpha = al * a; ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.stroke();
    }
    done(ctx);
  }
}
function frostNova(x, y, r, dur, big = 1) {
  addFx(new FrostFern(x, y, r, { grow: dur, hold: 0.9 + 0.3 * big, melt: 0.8 }), 'ground');
  addFx(new IceRing(x, y, r, dur));
  const n = fxN(Math.min(70, 18 + r * 12));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.1, 0.1), sp = (r / dur) * rand(0.75, 1.02);
    spawn({ type: 'flake', x, y, z: rand(8, 20), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(10, 40), g: 90, drag: 0.6, life: dur * rand(1, 1.3), size: rand(1.1, 2), long: 2.2, ramp: ICE, rot: a, vr: rand(-6, 6), alpha: 0.9 });
    if (i % 2 === 0) spawn({ type: 'ember', x, y, z: rand(8, 20), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(0, 20), drag: 0.6, life: dur * rand(0.9, 1.2), size: rand(0.8, 1.3), ramp: ['#ffffff', '#7ac8ff'], add: true, seed: i });
    if (i % 3 === 0) spawn({ type: 'puff', x: x + Math.cos(a) * r * 0.85, y: y + Math.sin(a) * r * 0.85, z: 4, vx: Math.cos(a) * 0.6, vy: Math.sin(a) * 0.6, vz: rand(6, 16), life: rand(0.7, 1.1), size: 4, size1: 11, ramp: MIST, alpha: 0.32, v: randi(0, 3), rot: rand(TAU) });
  }
  light(x, y, r * 1.7, 1.2, 20, '#8ad0ff');
}
const frostNovaSkill = { nova: (nw) => { frostNova(nw.x, nw.y, nw.r, nw.dur, nw.r > 2 ? 2 : 1); sfx('cold'); return true; } };

// Remorseless Winter: snow wheeling round the knight, small ferns crazing the floor about him
const winterSkill = {
  areaTick: (ar, dt) => {
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2);
    if (Math.random() < dt * 40 * k) {
      const q0 = rand(TAU), r0 = ar.r * rand(0.5, 1), w = rand(2.2, 3.4);
      spawn({ type: 'flake', x: ar.x, y: ar.y, z: rand(4, 50), life: rand(0.8, 1.4), size: rand(1.2, 2.2), long: 1.3, ramp: ['#ffffff', '#d0f0ff'], rot: rand(TAU), vr: rand(-5, 5), alpha: 0.9,
        upd: (p, d) => { const q = q0 + w * (p.max - p.life); p.x = ar.x + Math.cos(q) * r0; p.y = ar.y + Math.sin(q) * r0; p.vx = p.vy = 0; p.z += 6 * d; } });
    }
    if ((ar.fernT = (ar.fernT || 0) - dt) <= 0 && k > 0.5) {
      ar.fernT = 0.45;
      const q = rand(TAU), d = rand(0.3, ar.r * 0.85);
      addFx(new FrostFern(ar.x + Math.cos(q) * d, ar.y + Math.sin(q) * d, rand(0.45, 0.7), { grow: 0.25, hold: 0.35, melt: 0.5, arms: 6, alpha: 0.85 }), 'ground');
    }
    light(ar.x, ar.y, ar.r * 1.6, 0.6 * k, 20, '#9ad8ff');
    return true;
  },
  areaDraw: (ctx, ar) => {
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), px = isoX(ar.x, ar.y), py = isoY(ar.x, ar.y), R = ar.r * R2PX;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.16 * k; ctx.fillStyle = '#d8f2ff';
    ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    floorRing(ctx, px, py, R, '#4aa0ff', 0.6 * k, 0.6, '#e8f8ff');
    ctx.strokeStyle = '#e8f8ff'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) { const a0 = ar.t * 2.6 + i * 2.1; ctx.globalAlpha = 0.35 * k; ctx.beginPath(); ctx.ellipse(px, py, R * (0.6 + i * 0.15), R * (0.6 + i * 0.15) * ISO, 0, a0, a0 + 1.4); ctx.stroke(); }
    done(ctx);
    return true;
  },
};

// ================================================================ C2 freeze shatter
// A frozen foe killed bursts into angular ice: shards with specular glints flung out on parabolas, a snow puff, frost
// on the floor. No blood, no corpse.
export function shatter(x, y, z = 24, s = 1, tint = '#7ac4ff') {
  const n = fxN(Math.round(22 * s));
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), sp = rand(1.5, 5) * Math.sqrt(s);
    spawn({ type: 'flake', x, y, z: z + rand(-12, 12) * s, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(40, 160), g: 420, drag: 0.4, life: rand(0.7, 1.2), size: rand(1.6, 3.4) * Math.sqrt(s), long: rand(1.3, 2.4), ramp: ['#d8f4ff', tint, '#3a80d8'], rot: rand(TAU), vr: rand(-12, 12), alpha: 0.9 });
    if (i % 3 === 0) spawn({ type: 'ember', x, y, z: z + rand(-10, 10), vx: Math.cos(a) * sp * 0.7, vy: Math.sin(a) * sp * 0.7, vz: rand(30, 120), g: 300, life: rand(0.25, 0.5), size: rand(1, 1.6), ramp: ['#ffffff', '#e0f8ff'], add: true, seed: i });
  }
  for (let i = 0; i < fxN(6); i++) spawn({ type: 'puff', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: z * 0.6, vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), vz: rand(4, 18), life: rand(0.6, 1), size: 5 * s, size1: 14 * s, ramp: MIST, alpha: 0.42, v: randi(0, 3), rot: rand(TAU) });
  addFx(new ShatterFlash(x, y, z, s));
  addDecal(x, y, '#b0e0ff', 0.7 * s, 'frost', 0.7);
  light(x, y, 2.5 * s, 1.2, z, '#a8e0ff');
}
class ShatterFlash {
  constructor(x, y, z, s) { Object.assign(this, { x, y, z, s, t: 0, dur: 0.16, add: true }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) { const k = this.t / this.dur, x = isoX(this.x, this.y), y = isoY(this.x, this.y) - this.z; glow(ctx, x, y, 26 * this.s, '#bfe8ff', 1 - k); star(ctx, x, y, 30 * this.s * (0.6 + k), '#ffffff', 1 - k, 0.4); done(ctx); }
}
function shatterDeath(tgt, src, info) {
  const frozen = tgt.status && tgt.status.freeze && tgt.status.freeze.t > 0;
  const own = src && (src.isPlayer || (src.owner && src.owner.isPlayer));
  if (!frozen && !(own && info.el === 'cold' && Math.random() < 0.25)) return false;
  const s = clamp((tgt.r || 0.4) / 0.4, 0.8, 2.2), z = clamp((tgt.artH || tgt.spriteH || 40) * (tgt.scale || 1) * 0.45, 14, 70);
  shatter(tgt.x, tgt.y, z, s);
  sfx('cold', 0.9); sfx('crit', 0.4);
  return true;
}

// ================================================================ C3 the blizzard
// Wind-driven snow: streaks slanting down out of the sky, flakes eddying on curl noise, ice shards falling fast and
// bursting into a white puff and a frost glint where they land, the ground frosting under it.
const blizzardSkill = {
  areaTick: (ar, dt) => {
    ar.onTick = null; // (castSkill's falling-shard flavour: this draws its own)
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), r = ar.r;
    const pick = () => { const a = rand(TAU), d = Math.sqrt(Math.random()) * r; return [ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d]; };
    for (let n = dt * 110 * k * (G.touch ? 0.5 : 1); n > 0; n--) { // the snow, driven slanting by the wind
      if (n < 1 && Math.random() > n) break;
      const [x, y] = pick(), z = rand(50, 150), vz = -rand(170, 230), T = z / -vz;
      spawn({ type: 'spark', x: x - WX * T, y: y - WY * T, z, vx: WX, vy: WY, vz, g: 0, life: T, size: rand(0.9, 1.5), stretch: 0.05, len: 14, ramp: ['#ffffff', '#d8f2ff'], hot: '#ffffff', hotV: 9999, add: true });
    }
    if (Math.random() < dt * 22 * k) { // flakes eddying
      const [x, y] = pick();
      spawn({ type: 'flake', x, y, z: rand(10, 70), vz: -rand(8, 20), life: rand(1, 1.6), size: rand(1, 1.8), long: 1.1, color: '#ffffff', rot: rand(TAU), vr: rand(-6, 6), alpha: 0.85,
        upd: (p, d) => { const c = curl(p.x * 0.8 + ar.t * 0.4, p.y * 0.8); p.vx = WX * 0.5 + c[0] * 2.5; p.vy = WY * 0.5 + c[1] * 2.5; } });
    }
    if (Math.random() < dt * 7 * k) { // the falling shards
      const [x, y] = pick(), z = rand(150, 220), vz = -380, T = z / 380;
      spawn({ type: 'flake', x: x - WX * T, y: y - WY * T, z, vx: WX, vy: WY, vz, g: 0, life: T + 0.05, size: rand(2.2, 3), long: 2.6, ramp: ['#ffffff', '#9ad8ff'], rot: 0.35, vr: 0,
        upd: (p) => {
          if (p.z > 3) return true;
          spawn({ type: 'pop', x: p.x, y: p.y, z: 1, life: 0.35, size: 3, size1: 18, ramp: ['#ffffff', '#a8dcff'], add: true, w: 1.6 });
          spawn({ type: 'puff', x: p.x, y: p.y, z: 3, vz: 10, life: 0.5, size: 3, size1: 9, color: '#f0faff', alpha: 0.55, v: randi(0, 3) });
          addFx(new Glint(p.x, p.y, 4));
          return false;
        } });
    }
    light(ar.x, ar.y, r * 1.6, 0.55 * k, 30, '#a8dcff');
    return true;
  },
  areaDraw: (ctx, ar) => {
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), px = isoX(ar.x, ar.y), py = isoY(ar.x, ar.y), R = ar.r * R2PX;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.2 * k * Math.min(1, ar.t / 1.2); ctx.fillStyle = '#e4f6ff';
    ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    floorRing(ctx, px, py, R, '#4aa0ff', 0.55 * k, 0.6, '#e8f8ff');
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) { const a0 = ar.t * 1.8 + i * 1.6; ctx.globalAlpha = 0.35 * k; ctx.beginPath(); ctx.ellipse(px, py, R * (0.4 + i * 0.16), R * (0.4 + i * 0.16) * ISO, 0, a0, a0 + 1.1); ctx.stroke(); }
    done(ctx);
    return true;
  },
};
const WX = 2.6, WY = -1.2; // the blizzard's wind (tiles/s): it drives the snow slanting across the screen
class Glint { // a frost star for a few frames
  constructor(x, y, z) { Object.assign(this, { x, y, z, t: 0, dur: 0.22, add: true, rot: rand(TAU) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) { const k = this.t / this.dur; star(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - this.z, 12 * (1 - k * 0.5), '#ffffff', 1 - k, this.rot); ctx.globalAlpha = 1; }
}

// ================================================================ E8 frost burst
// A cold explosion: a short white flash, crystal shards flung out glinting, a ring of frost, ferns crazing the floor,
// frost vapour that lingers and rises.
export function frostBurst(x, y, r, opts = {}) {
  if (opts.lightFx) { for (let i = 0; i < 4; i++) { const a = rand(TAU); spawn({ type: 'flake', x, y, z: 14, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, vz: rand(30, 80), g: 300, life: 0.4, size: 1.8, long: 1.8, ramp: ['#ffffff', '#9ad8ff'], rot: a }); } return; }
  addFx(new FrostFern(x, y, r * 0.95, { grow: 0.22, hold: 0.8, melt: 0.7 }), 'ground');
  addFx(new IceRing(x, y, r, 0.22));
  addFx(new ShatterFlash(x, y, 14, Math.min(2.2, 0.7 + r * 0.5)));
  const n = fxN(Math.min(70, 14 + r * 16));
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), sp = rand(1.5, 4.5) * (0.6 + r * 0.4);
    spawn({ type: 'flake', x, y, z: rand(6, 20), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(50, 170), g: 420, drag: 0.5, life: rand(0.6, 1), size: rand(1.4, 3), long: rand(1.4, 2.4), ramp: ICE, rot: rand(TAU), vr: rand(-12, 12), alpha: 0.9 });
    if (i % 4 === 0) spawn({ type: 'spark', x, y, z: 12, vx: Math.cos(a) * sp * 1.2, vy: Math.sin(a) * sp * 1.2, vz: rand(30, 110), g: 300, life: rand(0.2, 0.4), size: 1.1, ramp: ['#ffffff', '#bff0ff'], add: true });
  }
  for (let i = 0; i < fxN(Math.round(5 + r * 3)); i++) { const a = rand(TAU), d = rand(0, r * 0.8); spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: 6, vx: Math.cos(a) * 0.4, vy: Math.sin(a) * 0.4, vz: rand(6, 18), life: rand(0.9, 1.5), size: 5, size1: 12 + r * 4, ramp: MIST, alpha: 0.36, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.5, 0.5) }); }
  addDecal(x, y, '#b0e0ff', r * 0.8, 'frost', 0.6);
  light(x, y, 3 + r * 2.5, 1.4, 20, '#9ad8ff');
  if (r >= 1.6) flash(0.05);
  if (opts.shake !== false) camera.shake(Math.min(12, 2 + r * 2.6 * (opts.shakeMul ?? 1)));
  if (opts.sound !== false) sfx(r > 1.2 ? 'explode' : 'cold', Math.min(1, 0.5 + r * 0.25));
}
function coldBlast(x, y, r, el, fx, opts) {
  if (el !== 'cold') return false;
  if (opts.sk && String(opts.sk).startsWith('arcane_sorcerer')) return false; // the Astronomer's moons and comets are his own
  frostBurst(x, y, r, opts);
  return true;
}

// ================================================================ P1 blood orbs
// Droplets gather into two rings of blood orbs turning against each other, then lash out to the nova's edge trailing
// streaks, bursting into spatter where they land.
class BloodOrbit {
  constructor(x, y, r, n = 8) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.62, add: false, orbs: [] });
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) this.orbs.push({ a: (i / n) * TAU + ring * (Math.PI / n), dir: ring ? -1 : 1, rr: ring ? 0.32 : 0.52, s: rand(0.8, 1.2), burst: false });
    light(x, y, r * 1.6, 1, 20, '#ff2020');
  }
  pos(o) {
    const t = this.t, A = 0.24;
    const ang = o.a + o.dir * (t < A ? t * 6 : A * 6 + (t - A) * 2);
    const g = Math.min(this.r * o.rr, 0.8 + o.rr * 1.2), rad = t < A ? g * easeOut(t / A) : lerp(g, this.r, easeOut3(Math.min(1, (t - A) / 0.16)));
    return [this.x + Math.cos(ang) * rad, this.y + Math.sin(ang) * rad, ang, rad];
  }
  update(dt) {
    this.t += dt;
    for (const o of this.orbs) {
      if (o.burst || this.t < 0.4) continue;
      o.burst = true;
      const [x, y, ang] = this.pos(o);
      if (gore()) for (let i = 0; i < 4; i++) { const q = ang + rand(-0.6, 0.6), s = rand(1, 3); spawn({ type: 'blood', x, y, z: 16, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(20, 80), g: 260, drag: 0.6, life: 2, size: rand(1.2, 2.4), color: i % 2 ? '#8a0b08' : '#5a0404' }); }
      spawn({ type: 'pop', x, y, z: 1, life: 0.35, size: 2, size1: 12, ramp: ['#ff6060', '#a00010'], add: true, w: 1.6 });
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, fade = t > 0.4 ? 1 - (t - 0.4) / (this.dur - 0.4) : Math.min(1, t / 0.08);
    for (const o of this.orbs) {
      const [x, y, ang, rad] = this.pos(o), px = isoX(x, y), py = isoY(x, y) - 18 - Math.sin(ang * 2 + t * 6) * 3, s = 4.2 * o.s;
      if (t > 0.24 && !o.burst) { // the lash: a short streak trailing back toward the centre
        const back = Math.max(0, rad - 0.75), bx = this.x + Math.cos(ang) * back, by = this.y + Math.sin(ang) * back;
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.7 * fade; ctx.strokeStyle = '#4a0004'; ctx.lineWidth = s * 1.1; ctx.lineCap = 'round';
        line(ctx, isoX(bx, by), isoY(bx, by) - 18, px, py);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * fade; ctx.strokeStyle = '#c01020'; ctx.lineWidth = s * 0.45; line(ctx, isoX(bx, by), isoY(bx, by) - 18, px, py);
      }
      if (o.burst) continue;
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, px, py, s * 3, '#d01020', 0.6 * fade);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = fade;
      ctx.fillStyle = '#5a0006'; ctx.beginPath(); ctx.arc(px, py, s, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b01020'; ctx.beginPath(); ctx.arc(px - s * 0.15, py - s * 0.15, s * 0.7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb0b0'; ctx.beginPath(); ctx.arc(px - s * 0.35, py - s * 0.4, s * 0.25, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    const cx = isoX(this.x, this.y), cy = isoY(this.x, this.y);
    floorGlow(ctx, cx, cy, Math.min(this.r, 1.6) * R2PX * Math.min(1, t * 3), '#a00010', 0.3 * fade);
    if (t > 0.3) floorRing(ctx, cx, cy, this.r * R2PX * easeOut(Math.min(1, (t - 0.24) / 0.2)), '#d01020', 0.8 * fade, 0.8, '#ffb0b0');
    done(ctx);
  }
}
const bloodNovaSkill = { nova: (nw) => { addFx(new BloodOrbit(nw.x, nw.y, nw.r, nw.r > 1.8 ? 10 : 8)); sfx('blood'); return true; } };

// ================================================================ P2 the bubbling pool
// A toxic pool: a dark body, a bright rim pulsing slowly so it never reads as invisible, bubbles swelling and popping
// (rings and droplets), low wisps curling off it. Monsters' pools wear a hostile yellow-green rim.
const POOLS = {
  poison: { dark: '#10280a', mid: '#3a7a14', rim: '#a8ff40', hi: '#eaffb0', wisp: '#5a8a20' },
  witch: { dark: '#16200a', mid: '#6a9a10', rim: '#d8ff50', hi: '#f8ffc0', wisp: '#8a9a30' },
  acid: { dark: '#06143a', mid: '#1c50c0', rim: '#5aa8ff', hi: '#d8eeff', wisp: '#3a70c0' },
  foe: { dark: '#202a04', mid: '#6a7a10', rim: '#f0ff30', hi: '#ffffc0', wisp: '#7a8020', hostile: true },
};
function poolTick(ar, dt, P) {
  const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), r = ar.r;
  const bub = ar.bub || (ar.bub = []);
  if (bub.length < (G.touch ? 6 : 12) && Math.random() < dt * 14 * k * Math.min(2, r)) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.85;
    bub.push({ x: ar.x + Math.cos(a) * d - (ar.follow ? ar.x : 0), y: ar.y + Math.sin(a) * d - (ar.follow ? ar.y : 0), t: 0, life: rand(0.5, 1.1), s: rand(4, 8.5) });
  }
  for (let i = bub.length - 1; i >= 0; i--) {
    const b = bub[i];
    b.t += dt;
    if (b.t < b.life) continue;
    bub.splice(i, 1);
    const x = b.x + (ar.follow ? ar.x : 0), y = b.y + (ar.follow ? ar.y : 0);
    spawn({ type: 'pop', x, y, z: 1, life: 0.3, size: b.s * 0.8, size1: b.s * 3.2, ramp: [P.hi, P.rim], add: true, w: 1.3 });
    for (let j = 0; j < 3; j++) { const q = rand(TAU), v = rand(0.4, 1); spawn({ type: 'dot', x, y, z: 2, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(30, 60), g: 200, life: 0.4, size: 1.4, color: P.rim }); }
  }
  if (Math.random() < dt * 5 * k) { // low wisps curling off
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.8;
    spawn({ type: 'puff', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: 2, vz: rand(5, 12), life: rand(1, 1.6), size: 4, size1: 13, ramp: [P.wisp, P.mid, P.dark], alpha: 0.32, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.5, 0.5),
      upd: (p, d2) => { const c = curl(p.x * 0.7, p.y * 0.7 + ar.t * 0.3); p.vx = c[0] * 0.8; p.vy = c[1] * 0.8; } });
  }
  light(ar.x, ar.y, r * 1.5, 0.7 * k, 10, P.rim);
  return true;
}
function poolDraw(ctx, ar, P) {
  const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), px = isoX(ar.x, ar.y), py = isoY(ar.x, ar.y), R = ar.r * R2PX, pu = 0.5 + 0.5 * Math.sin(ar.t * 2.6);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.5 * k; ctx.fillStyle = P.dark; ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, px, py, R * 1.1, P.mid, (0.55 + 0.2 * pu) * k);
  for (let i = 0; i < 3; i++) { // a slow sheen sliding over the surface
    const q = ar.t * (0.4 + i * 0.17) + i * 2.1, d = R * 0.45;
    floorGlow(ctx, px + Math.cos(q) * d, py + Math.sin(q) * d * ISO, R * 0.45, P.rim, 0.12 * k);
  }
  ctx.globalAlpha = (0.55 + 0.35 * pu) * k; ctx.strokeStyle = P.rim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.stroke();
  if (P.hostile) { ctx.globalAlpha = 0.5 * k; ctx.strokeStyle = '#ff5020'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(px, py, R + 2.5, (R + 2.5) * ISO, 0, 0, TAU); ctx.stroke(); }
  ctx.globalAlpha = 0.3 * k; ctx.lineWidth = 1; ctx.setLineDash([5, 7]); ctx.lineDashOffset = -ar.t * 14;
  ctx.beginPath(); ctx.ellipse(px, py, R * 0.72, R * 0.72 * ISO, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  for (const b of ar.bub || []) { // the bubbles swelling
    const x = isoX(b.x + (ar.follow ? ar.x : 0), b.y + (ar.follow ? ar.y : 0)), y = isoY(b.x + (ar.follow ? ar.x : 0), b.y + (ar.follow ? ar.y : 0)), s = b.s * easeOut(Math.min(1, b.t / b.life));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.85 * k; ctx.fillStyle = P.mid;
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.4, s, s * 0.75, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * k; ctx.fillStyle = P.hi;
    ctx.beginPath(); ctx.arc(x - s * 0.35, y - s * 0.75, Math.max(0.6, s * 0.25), 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.6 * k; ctx.strokeStyle = P.rim; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(x, y - s * 0.4, s, s * 0.75, 0, 0, TAU); ctx.stroke();
  }
  done(ctx);
  return true;
}
const poolSkill = (P) => ({ areaTick: (ar, dt) => poolTick(ar, dt, P), areaDraw: (ctx, ar) => poolDraw(ctx, ar, P) });
function foePool(ar, dt) {
  if (ar.fx !== 'poison' || ar.mode !== 'zone' || ar.team !== 'enemy') return false;
  if (!ar.fxDraw) ar.fxDraw = (ctx, a) => poolDraw(ctx, a, POOLS.foe);
  return poolTick(ar, dt, POOLS.foe);
}

// ================================================================ P3 miasma
// A nova of plague smoke: puffs racing out to the nova's edge and curling in eddies on curl noise, a bright green body
// over darker edges, a low haze lingering after.
function miasma(x, y, r, dur, P = POOLS.poison) {
  const n = fxN(Math.min(60, 22 + r * 14));
  const swirl = (p, d) => { const c = curl(p.x * 0.9, p.y * 0.9 + (G.time || 0) * 0.5); p.vx += c[0] * d * 7; p.vy += c[1] * d * 7; };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.15, 0.15), sp = (r / dur) * rand(0.55, 0.85), dark = i % 2 === 0;
    spawn({ type: 'puff', x, y, z: rand(4, 14), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-4, 8), drag: 1.4, life: rand(0.8, 1.3), size: rand(6, 9), size1: rand(18, 28), v: randi(0, 3), rot: rand(TAU), vr: rand(-1.5, 1.5),
      ramp: dark ? ['#3a5a10', '#24400a', '#122006'] : [P.rim, P.mid, P.wisp, P.dark], alpha: dark ? 0.55 : 0.32, add: !dark, upd: swirl });
  }
  for (let i = 0; i < fxN(10); i++) { const a = rand(TAU), d = r * rand(0.5, 0.95); spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: 3, vz: rand(2, 6), life: rand(1.6, 2.4), size: 8, size1: 24, ramp: [P.mid, P.wisp, P.dark], alpha: 0.4, v: randi(0, 3), rot: rand(TAU), upd: swirl }); }
  addFx(new class { constructor() { Object.assign(this, { t: 0, add: true }); } update(dt) { this.t += dt; return this.t < dur + 0.25; } draw(ctx) { const k = Math.min(1, this.t / dur), px = isoX(x, y), py = isoY(x, y); floorRing(ctx, px, py, r * R2PX * easeOut(k), P.mid, 0.8 * (1 - Math.max(0, (this.t - dur) / 0.25)), 0.8, P.hi); floorGlow(ctx, px, py, r * R2PX * easeOut(k), P.mid, 0.18 * (1 - k)); done(ctx); } }());
  light(x, y, r * 1.6, 1, 16, P.rim);
}
const miasmaSkill = { nova: (nw) => { miasma(nw.x, nw.y, nw.r, nw.dur); sfx('poison'); return true; } };

// ================================================================ P4 contagion
// Green tendrils draw out from the cursed point to every foe the curse took, wriggling, a puff of plague on each host.
class Contagion {
  constructor(x, y, r, hosts) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.85, add: false, hosts: hosts.slice(0, 10).map((h) => ({ h, bend: rand(-1, 1) * 0.9, hit: false, ph: rand(TAU) })) });
    light(x, y, r * 1.5, 0.9, 10, '#a8ff40');
  }
  update(dt) {
    this.t += dt;
    for (const o of this.hosts) if (!o.hit && this.t > 0.15) {
      o.hit = true;
      const h = o.h;
      for (let i = 0; i < fxN(5); i++) spawn({ type: 'puff', x: h.x + rand(-0.2, 0.2), y: h.y + rand(-0.2, 0.2), z: rand(16, 32), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(6, 16), life: rand(0.6, 1), size: 4, size1: 11, ramp: ['#d8ff80', '#70c020', '#2a5008'], alpha: 0.5, v: randi(0, 3), rot: rand(TAU), add: i % 2 === 0 });
      spawn({ type: 'pop', x: h.x, y: h.y, z: 1, life: 0.35, size: 3, size1: 16, ramp: ['#d8ff80', '#70c020'], add: true, w: 1.8 });
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, grow = easeOut(Math.min(1, t / 0.15)), a = t < 0.5 ? 1 : 1 - (t - 0.5) / (this.dur - 0.5);
    const ax = isoX(this.x, this.y), ay = isoY(this.x, this.y) - 4;
    ctx.globalCompositeOperation = 'lighter';
    floorRing(ctx, ax, ay + 4, this.r * R2PX * easeOut(Math.min(1, t / 0.25)), '#5aa018', 0.7 * a, 0.7, '#e8ffa0');
    floorGlow(ctx, ax, ay + 4, this.r * R2PX * 0.8, '#3a7a10', 0.25 * a);
    ctx.lineCap = 'round';
    for (const o of this.hosts) {
      const h = o.h, bx = isoX(h.x, h.y), by = isoY(h.x, h.y) - 24, len = Math.hypot(bx - ax, by - ay) || 1, qx = -(by - ay) / len, qy = (bx - ax) / len;
      const N = 12, pts = [];
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * grow, bend = Math.sin(u * Math.PI) * (o.bend * len * 0.35 + Math.sin(u * 10 - t * 18 + o.ph) * 4);
        pts.push(lerp(ax, bx, u) + qx * bend, lerp(ay, by, u) + qy * bend);
      }
      for (const [col, w, al, mode] of [['#0e1a04', 7, 0.55, 'source-over'], ['#4a9a10', 3.6, 0.95, 'lighter'], ['#e8ffa0', 1.2, 0.9, 'lighter']]) {
        ctx.globalCompositeOperation = mode; ctx.strokeStyle = col;
        for (let i = 2; i < pts.length; i += 2) { // thick at the root, thin at the host
          const k = 1 - (i / pts.length) * 0.7;
          ctx.globalAlpha = al * a; ctx.lineWidth = w * k;
          ctx.beginPath(); ctx.moveTo(pts[i - 2], pts[i - 1]); ctx.lineTo(pts[i], pts[i + 1]); ctx.stroke();
        }
      }
      if (o.hit) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, bx, by, 14, '#a8ff40', 0.7 * a); }
    }
    done(ctx);
  }
}
const infestSkill = { curse: (x, y, r, E, p) => { addFx(new Contagion(x, y, r, p.world ? p.world.hostiles(p.team, x, y, r) : [])); sfx('poison', 0.7); return true; } };

// ================================================================ demos (tools/tests/spellfx.js)
/** the demos cast the real skill at foe f (aimed there: channels follow the aim) */
function cast(p, name, f) {
  const sk = CLASS_SKILLS[p.classId].find((s) => s.name === name);
  if (!sk) throw new Error('no skill ' + name + ' for ' + p.classId);
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null;
  p.aim = [f.x, f.y];
  p.tryUseSkill(sk, f.x, f.y, f);
}
const far = (foes) => foes.reduce((b, f) => (f.x > b.x ? f : b), foes[0]);
class Driver { // runs fn(t, dt) every frame for dur seconds (the demos' fake monster moves)
  constructor(dur, fn) { Object.assign(this, { dur, fn, t: 0 }); }
  update(dt) { this.t += dt; this.fn(this.t, dt); return this.t < this.dur; }
  draw() {}
}

export const DEFS = {
  fx: {
    disintegrate: { name: 'Layered Laser', cat: 'beam', cls: 'wizard', at: [8, 30, 70], focus: [2.4, -0.4],
      desc: 'Dark underlay, wide soft glow, deep body with energy dashes scrolling out along it, a width pulse, a white core; a flare at the staff tip and a churning impact (the brightest point) spraying sparks, motes peeling off its sides.',
      uses: 'Disintegrate Beam, Inferno Beam (fire), Prismatic Lance (hue-shifting), Lunar Flare, Annihilator Beam.',
      demo(w, p, foes) { cast(p, 'Disintegrate Beam', foes[1]); } },
    orbital: { name: 'Orbital Strike', cat: 'beam', cls: 'gunner', at: [10, 40, 100], focus: [2.6, -1.2],
      desc: 'The beam becomes a thin targeting laser; a column of light falls from the top of the screen onto its end, follows the aim, scorches a trail of glowing embers, flares, and kicks up debris and smoke.',
      uses: 'Orbital Death Laser (Gunner).',
      demo(w, p, foes) { cast(p, 'Orbital Death Laser', foes[0]); const a = foes[0], b = foes[4]; w.addHazard(new Driver(2.6, (t) => { const k = Math.min(1, t / 2); p.aim = [lerp(a.x, b.x, k), lerp(a.y, b.y, k)]; })); } },
    sunray: { name: 'Judgment Ray', cat: 'beam', cls: 'paladin', at: [10, 40, 80], focus: [2.4, -0.6],
      desc: 'A wide soft god-ray widening from the weapon, its edges shimmering on noise, bands of light running down it, dust motes and feathers drifting in it, a radiant burst where it lands.',
      uses: 'Judgment Beam, Pillar of Nirvana, Lance of Light, Final Lance.',
      demo(w, p, foes) { cast(p, 'Judgment Beam', foes[1]); } },
    railgun: { name: 'Rail Shot', cat: 'beam', cls: 'gunner', at: [6, 30, 75], focus: [2.6, -0.4],
      desc: 'A white-hot line wound with a double helix corkscrewing out of the muzzle (the near half of each turn bright, the far half dim), a punch-through flare; it leaves an ionised trail that breaks into motes.',
      uses: 'Rail Shot (Gunner); any instant laser beam.',
      demo(w, p, foes) { cast(p, 'Rail Shot', foes[1]); } },
    refractor: { name: 'Prismatic Refractor', cat: 'beam', cls: 'wizard', at: [12, 26, 42], focus: [3, -0.4],
      desc: 'NEW ABILITY. A spinning faceted crystal with a white core and rainbow glints; on its first foe the white light splits into seven spectral rays fanning 70 degrees ahead, each one a hit, with a chromatic flare at the split.',
      uses: 'Prismatic Refractor (Wizard, replaces Chromatic Orb).',
      demo(w, p, foes) { cast(p, 'Prismatic Refractor', foes[0]); } },
    siphon: { name: 'Life Siphon', cat: 'beam', cls: 'necromancer', at: [10, 36, 70], focus: [1.8, -0.4],
      desc: 'Two dark-red strands twisting from the victim to the caster over a dark underlay, blood droplets running along them, a pulse at the caster as each arrives, the victim bleeding.',
      uses: 'Blood Drain (Necromancer).',
      demo(w, p, foes) { cast(p, 'Blood Drain', foes[0]); } },
    frostray: { name: 'Freezing Breath', cat: 'beam', cls: 'death_knight', at: [12, 50, 110], focus: [2.2, -0.4],
      desc: 'A cone of rolling frost mist (additive and normal puffs), a cyan-white core streaming from the weapon, ice crystals forming in the air and glinting, frost spreading on the floor.',
      uses: "Sindragosa's Fury (Death Knight).",
      demo(w, p, foes) { cast(p, "Sindragosa's Fury", foes[0]); } },
    eyelaser: { name: 'Charged Eye Laser', cat: 'enemy', cls: 'wizard', at: [12, 45, 66], focus: [2.5, -0.6],
      desc: "A monster's eye charges (motes drawn in, a growing glow, a star) through the wind-up, then a hostile red-magenta laser sweeps: dark underlay, white core, sparks at the floor, a scorched trail. A boss's beam is one huge blast with a flash and a refracting shock.",
      uses: "Monsters' sweep move (eyes), boss_beam pattern.",
      demo(w, p, foes) {
        // stand-ins for the monsters (a real one handed a half-made action would run it)
        const stand = (f) => ({ x: f.x, y: f.y, facing: Math.atan2(p.y - f.y, p.x - f.x), artH: f.artH, spriteH: f.spriteH, scale: f.scale, fly: f.fly, el: 'phys' });
        const m = stand(far(foes)), act = { kind: 'mv_sweep', windup: 0.3 };
        m.action = act; m.state = 'windup';
        foeBeams('windup', m, act);
        const a0 = Math.atan2(p.y - m.y, p.x - m.x) - 0.8;
        w.addHazard(new Driver(1.4, (t, dt) => {
          if (t < 0.3) return;
          m.state = 'act';
          const a = a0 + (t - 0.3) * 1.5, L = w.map.rayLength(m.x, m.y, a, 6);
          foeBeams('sweep', m, { ex: m.x + Math.cos(a) * L, ey: m.y + Math.sin(a) * L, el: 'phys', act, dt });
        }));
        const b = stand(foes[0]);
        w.addHazard(new Driver(1.05, (t) => { if (t >= 1 && !b.bossed) { b.bossed = true; const a = Math.atan2(p.y - b.y, p.x - b.x) + 0.5, L = w.map.rayLength(b.x, b.y, a, 9); foeBeams('boss_beam', b, { ex: b.x + Math.cos(a) * L, ey: b.y + Math.sin(a) * L, el: 'fire', ang: a }); } }));
      } },
    frostfern: { name: 'Frost Ferns', cat: 'frost', cls: 'wizard', at: [6, 20, 70], focus: [0.6, -0.2],
      desc: 'Dendritic ice: six arms from the centre with side branches at 60 degrees, grown out to the nova radius over the nova\'s own time, white trunks over a cyan halo, glinting at the tips, melting back; a ring and a wall of snow on the front.',
      uses: 'Frost Nova, Absolute Zero, Howling Blast; Remorseless Winter (small ferns crazing the floor round the knight); every frost burst.',
      demo(w, p, foes) { cast(p, 'Absolute Zero', foes[0]); } },
    shatter: { name: 'Freeze Shatter', cat: 'frost', cls: 'wizard', at: [3, 14, 40], focus: [3.6, -0.2],
      desc: 'A frozen foe killed bursts into angular ice shards with specular glints flung on parabolas, a white star flash, a snow puff and frost on the floor; no blood and no corpse.',
      uses: 'Every kill of a frozen foe; 25% of the hero\'s cold kills.',
      demo(w, p, foes) { for (const f of foes.slice(0, 3)) { f.status.freeze = { t: 2 }; kill(f, p, { el: 'cold' }); } } },
    blizzard: { name: 'Wind-driven Blizzard', cat: 'frost', cls: 'wizard', at: [30, 90, 160], focus: [3.4, -0.4],
      desc: 'Snow streaks slanting down out of the sky, flakes eddying on curl noise, ice shards falling fast and bursting into a ring, a puff and a frost glint where they land, the ground frosting under a turning wind.',
      uses: 'Blizzard (Wizard).',
      demo(w, p, foes) { cast(p, 'Blizzard', foes[2]); } },
    frostburst: { name: 'Frost Burst', cat: 'frost', cls: 'wizard', at: [3, 12, 40], focus: [3.4, -0.2],
      desc: 'A cold explosion: a short white star flash, crystal shards flung out glinting, a ring of frost, ferns crazing the floor, frost vapour that lingers and rises.',
      uses: 'Every cold explosion (Frozen Orb, cold traps, Glacial Frost morphs, monsters\' cold blasts).',
      demo(w, p, foes) { frostBurst(foes[1].x, foes[1].y, 1.8); } },
    bloodorbit: { name: 'Blood Orbs', cat: 'blood', cls: 'necromancer', at: [8, 20, 32], focus: [0.6, -0.4],
      desc: 'Two rings of glossy blood orbs gather and turn against each other, then lash out to the nova\'s edge trailing dark streaks and burst into spatter and rings.',
      uses: 'Blood Nova, Exsanguinate, Blood Boil, Bloodletting Nova, Crimson Tempest.',
      demo(w, p, foes) { cast(p, 'Exsanguinate', foes[0]); } },
    bubbles: { name: 'Bubbling Toxic Pool', cat: 'poison', cls: 'necromancer', at: [30, 90, 180], focus: [3.2, -0.4],
      desc: 'A dark pool with a bright rim pulsing slowly (it never reads as invisible), bubbles swelling and popping into rings and droplets, low wisps curling on curl noise; monsters\' pools wear a hostile yellow-green rim with a red hairline.',
      uses: 'Plague Cloud (both), Witchlight Zone, Pestilence Aura, Primordial Soup (blue acid); monsters\' poison pools.',
      demo(w, p, foes) { cast(p, 'Plague Cloud', foes[2]); } },
    miasma: { name: 'Curl-noise Miasma', cat: 'poison', cls: 'necromancer', at: [6, 20, 50], focus: [0.8, -0.4],
      desc: 'Plague smoke racing out to the nova\'s edge and curling in eddies on curl noise, bright green puffs over darker ones, a ring at the edge and a low haze lingering after.',
      uses: 'Poison Nova, Pestilence, Pandemic.',
      demo(w, p, foes) { cast(p, 'Poison Nova', foes[0]); } },
    contagion: { name: 'Contagion Tendrils', cat: 'poison', cls: 'carrion_witch', at: [5, 12, 30], focus: [3.4, -0.4],
      desc: 'Green tendrils wriggle out from the cursed point to every foe the curse took (dark underlay, green body, pale core), a puff of plague and a ring on each host.',
      uses: 'Infest (Carrion Witch).',
      demo(w, p, foes) { cast(p, 'Infest', foes[2]); } },
  },
  skill: {
    ...Object.fromEntries(Object.entries(LASERS).map(([k, pal]) => [k, laserSkill(pal)])),
    'gunner:Orbital Death Laser': orbitalSkill,
    'Judgment Beam': sunSkill(1), 'Pillar of Nirvana': sunSkill(1.2), 'Lance of Light': sunSkill(0.8), 'Final Lance': sunSkill(1.3),
    'gunner:Rail Shot': railSkill,
    'wizard:Prismatic Refractor': refractorSkill,
    'Blood Drain': siphonSkill,
    "Sindragosa's Fury": frostBreathSkill,
    'Frost Nova': frostNovaSkill, 'Absolute Zero': frostNovaSkill, 'Howling Blast': frostNovaSkill,
    'Remorseless Winter': winterSkill,
    'wizard:Blizzard': blizzardSkill,
    'Blood Nova': bloodNovaSkill, 'necromancer:Exsanguinate': bloodNovaSkill, 'Blood Boil': bloodNovaSkill, 'Bloodletting Nova': bloodNovaSkill, 'Crimson Tempest': bloodNovaSkill,
    'Plague Cloud': poolSkill(POOLS.poison), 'Pestilence Aura': poolSkill(POOLS.poison), 'Witchlight Zone': poolSkill(POOLS.witch), 'Primordial Soup': poolSkill(POOLS.acid),
    'Poison Nova': miasmaSkill, 'Pestilence': miasmaSkill, 'Pandemic': miasmaSkill,
    'Infest': infestSkill,
  },
  shapes: {
    prism: { draw: drawPrism, trail: (x, y, z, E, dt, s) => { if (Math.random() < dt * 45) spawn({ type: 'ember', x, y, z, vz: rand(-6, 10), life: rand(0.2, 0.4), size: rand(0.7, 1.2) * s, ramp: ['#ffffff', RAINBOW[randi(0, 6)]], add: true, seed: rand(9) }); } },
  },
  hooks: { blast: [coldBlast], death: [shatterDeath], area: [foePool], foe: [foeBeams] },
};

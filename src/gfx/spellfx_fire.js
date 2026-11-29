// Spell effects, fire and explosions (docs/SPELL_FX.md): the layered blast, the refracting shockwave, the mushroom
// cloud, meteors with cooling crust, implosions, fireworks, ground slams, fire walls, fire tornadoes, the Wyrmflame
// Serpent, ember drift, burning bodies, flame rings, rolling breath, molten splashes and napalm ground.
import { G } from '../state.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { spawn, addDecal, elem } from './vfx.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { castOrigin } from './heldart.js';
import { Area } from '../game/hazards.js';
import {
  glow, hot, ring, star, streak, floorGlow, puffSprite, tongueSprite, Ribbon, curl, noise2, refractRing, shimmer, jagPts,
  addFx, light, flash, fxN, easeOut, easeOut3, lerp, mixHex, rand, randi, TAU, clamp, isoX, isoY, ISO, R2PX,
} from './fxkit.js';

// ---------------------------------------------------------------- palettes
const FIREBALL = ['#ffffff', '#fff3c0', '#ffd060', '#ff9a28', '#ff5a10', '#c02806', '#5a1606'];
const SMOKE = ['#6a5e54', '#564a40', '#463c34', '#3a322c'];
const ROAST = ['#ffd890', '#ff9a30', '#e05a14', '#a02a0a', '#5a2210', '#3a2a22']; // a fireball's outer, shaded puffs
const DUST = ['#a08c74', '#8a7862', '#6e604e', '#54483a'];
const SPARK = ['#fff8d0', '#ffc050', '#ff7a18', '#c03008'];
const EMBER = ['#fff0a0', '#ffb030', '#ff6010', '#c02808', '#601004'];
const TONGUE = ['#fff6d0', '#ffd860', '#ffa028', '#ff6010', '#d02808', '#6a0a04'];
const BLOODFIRE = ['#fff0f0', '#ff9090', '#ff3040', '#d01020', '#8a0010', '#3a0008'];
const ACID = ['#f0fff8', '#c0fff0', '#60f0d0', '#30b0d0', '#2070b0', '#103060'];
const ICEFIRE = ['#ffffff', '#e0f8ff', '#90d8ff', '#40a0ff', '#2060d0', '#102870'];
const palOf = (el) => (el === 'blood' ? BLOODFIRE : el === 'acid' || el === 'poison' ? ACID : el === 'cold' ? ICEFIRE : TONGUE);
const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const toTile = (wx, wy) => [(wx / 32 + wy / 16) / 2, (wy / 16 - wx / 32) / 2];
const lightFor = (r) => 4 + r * 3;

function boom(r, o = {}, kind = 'explode') {
  if (o.shake !== false) camera.shake(Math.min(14, 2 + r * 3 * (o.shakeMul ?? 1)));
  if (o.sound !== false) sfx(kind, Math.min(1, 0.5 + r * 0.25));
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

// ---------------------------------------------------------------- ground marks: molten spots and cooling crust
// One ground effect holds every glowing spot a molten droplet leaves (cheap: one object, one pass).
let spots = null;
class Spots {
  constructor() { this.list = []; this.add = true; }
  update(dt) { for (const s of this.list) s.t += dt; this.list = this.list.filter((s) => s.t < s.life); if (!this.list.length) { spots = null; return false; } return true; }
  draw(ctx) {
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
// a molten droplet: an arcing ember that leaves a glowing spot where it lands
function dropUpd(p) { if (p.z <= 0.5 && p.vz <= 0) { spot(p.x, p.y, rand(1.6, 3.2) * (p.spot || 1)); return false; } }
function droplets(x, y, z, n, speed, ramp = EMBER, spotK = 1) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), s = rand(0.4, 1) * speed;
    spawn({ type: 'ember', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(90, 220), g: 520, life: 3, size: rand(0.9, 1.6), ramp: [ramp[0], ramp[1], ramp[1], ramp[2]], add: true, seed: i, fl: 40, upd: dropUpd, spot: spotK });
  }
}
/** a crust of cooled rock with cracks that pulse orange and cool over `life` s (meteor craters, magma vents) */
class Crust {
  constructor(x, y, r, life = 3.2, pal = EMBER) {
    Object.assign(this, { x, y, r, life, t: 0, add: false, pal });
    const [cx, cy] = P(x, y), R = r * R2PX;
    this.poly = []; const n = 14;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, d = R * rand(0.72, 1); this.poly.push(cx + Math.cos(a) * d, cy + Math.sin(a) * d * ISO); }
    this.cracks = [];
    for (let i = 0; i < 7; i++) { const a = rand(TAU), d = R * rand(0.6, 1.25); this.cracks.push(jagPts(cx + rand(-3, 3), cy + rand(-2, 2), cx + Math.cos(a) * d, cy + Math.sin(a) * d * ISO, 0.3, 6)); }
    this.cx = cx; this.cy = cy; this.R = R;
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, fade = Math.min(1, (1 - k) * 3);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.6 * fade; ctx.fillStyle = '#120806';
    ctx.beginPath(); for (let i = 0; i < this.poly.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](this.poly[i], this.poly[i + 1]); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    const heat = Math.max(0, 1 - k * 1.15), beat = 0.7 + 0.3 * Math.sin(this.t * 7 + this.x);
    floorGlow(ctx, this.cx, this.cy, this.R * 1.2, this.pal[2], 0.45 * heat * beat);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [col, w, a] of [[this.pal[3], 4, 0.45], [this.pal[1], 1.6, 0.9]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = a * heat * beat;
      for (const c of this.cracks) { ctx.beginPath(); ctx.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) ctx.lineTo(c[i], c[i + 1]); ctx.stroke(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- E2 shockwave (refraction + edge + dust)
class Shock {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: -(o.delay || 0), dur: o.dur || 0.5, add: false, col: o.color || '#fff0d0', k: o.k ?? 0.07, dust: o.dust !== false });
  }
  update(dt) {
    this.t += dt;
    if (this.t >= 0 && !this.dusted && this.dust) {
      this.dusted = true;
      const n = fxN(Math.min(28, 10 + this.r * 5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rand(0.2), s = this.r * rand(1.6, 2.4);
        spawn({ type: 'puff', x: this.x + Math.cos(a) * 0.3, y: this.y + Math.sin(a) * 0.3, z: rand(0, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(4, 14), drag: 2.6, life: rand(0.7, 1.2),
          size: rand(5, 8) * (0.7 + this.r * 0.15), size1: rand(12, 18) * (0.7 + this.r * 0.15), ramp: DUST, alpha: 0.42, v: randi(0, 3), rot: rand(TAU), sq: 0.7 });
      }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    if (this.t < 0) return;
    const k = this.t / this.dur, e = easeOut3(k), [x, y] = P(this.x, this.y), R = this.r * R2PX * (0.12 + 0.98 * e);
    if (this.k > 0) refractRing(ctx, x, y, R, 8 + this.r * 3, this.k * (1 - k));
    ctx.globalCompositeOperation = 'lighter';
    ring(ctx, x, y, R, this.col, 0.75 * (1 - k) * (1 - k));
    ring(ctx, x, y, R * 0.94, '#ffffff', 0.4 * (1 - k) * (1 - k));
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** a refracting shockwave racing out to r tiles (big moments only) */
export function shockwave(x, y, r, o) { return addFx(new Shock(x, y, r, o)); }

// ---------------------------------------------------------------- E1 the layered fire explosion
class FireBlast {
  constructor(x, y, r, o = {}) {
    const pal = o.pal || FIREBALL, big = r >= 1;
    Object.assign(this, { x, y, r, t: 0, dur: 0.55 + r * 0.12, add: true, pal, smoked: !big && r < 0.7, R: r * R2PX, glowC: pal[3], ringC: pal[1], noRing: o.noRing });
    const n = fxN(Math.min(30, 4 + r * 9));
    for (let i = 0; i < n; i++) { // the fireball: lumpy puffs blown out and braking hard; shaded ones outside, glowing ones in the heart
      const a = rand(TAU), inner = i % 3 === 0, s = r * rand(1.2, 3.4) * (inner ? 0.55 : 1);
      spawn({ type: 'puff', x, y, z: rand(4, 14) + r * 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(10, 70) * (0.6 + r * 0.3), drag: 5.5, life: rand(0.32, 0.62) * (0.8 + r * 0.15),
        size: this.R * rand(0.13, 0.22), size1: this.R * rand(0.34, 0.5) * (inner ? 0.8 : 1), ramp: inner ? pal : (o.outer || ROAST), add: inner, alpha: inner ? 0.75 : 0.9, v: randi(0, 3), rot: rand(TAU), vr: rand(-2, 2) });
    }
    for (let i = 0; i < fxN(Math.min(30, 6 + r * 8)); i++) { // sparks: fast, velocity-stretched, falling
      const a = rand(TAU), s = rand(2.5, 7) * (0.7 + r * 0.25);
      spawn({ type: 'spark', x, y, z: rand(6, 16), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 200), g: 380, drag: 1.4, life: rand(0.25, 0.6), size: rand(1, 1.8), ramp: SPARK, add: true });
    }
    if (big) for (let i = 0; i < fxN(Math.min(10, 2 + r * 3)); i++) { // debris on parabolas
      const a = rand(TAU), s = rand(1.5, 4) * r;
      spawn({ type: 'shard', x, y, z: 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(90, 220), g: 520, life: rand(0.9, 1.5), size: rand(1.6, 3), color: i % 2 ? '#3a2a20' : '#5a3a24', rot: rand(TAU), vr: rand(-10, 10) });
    }
    if (r >= 0.6) addDecal(x, y, 'rgba(14,7,4,0.78)', r * 0.72, 'scorch', 0.8);
    if (r >= 0.9) emberDrift(x, y, Math.min(14, 4 + r * 4), r * 0.6, 10);
    if (o.flash && r >= 1.6) flash(Math.min(0.12, 0.04 * r));
  }
  update(dt) {
    this.t += dt;
    if (!this.smoked && this.t > 0.13) { // smoke arrives late and outlives everything; the top of the plume grows faster
      this.smoked = true;
      const n = fxN(Math.min(14, 3 + this.r * 4));
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), d = rand(0, 0.5) * this.r, up = rand(14, 40) * (0.7 + this.r * 0.25);
        spawn({ type: 'puff', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: rand(8, 22), vx: Math.cos(a) * 0.25, vy: Math.sin(a) * 0.25, vz: up, drag: 0.6, life: rand(1.2, 2.2),
          size: this.R * rand(0.16, 0.26), size1: this.R * rand(0.45, 0.7) * (up / 30), ramp: SMOKE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.6, 0.6) });
      }
    }
    if (this.t < 0.4) light(this.x, this.y, lightFor(this.r) * (1 - this.t * 1.5), 1.6, 20, '#ff9a40');
    return this.t < this.dur;
  }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), z = 10 + this.r * 4, k = this.t / this.dur, R = this.R;
    ctx.globalCompositeOperation = 'source-over'; // a dark scorch-shadow under the fireball: the flame reads on bright floors
    if (this.t < 0.35) { ctx.globalAlpha = 0.3 * (1 - this.t / 0.35); ctx.fillStyle = '#100604'; ctx.beginPath(); ctx.ellipse(x, y, R * 0.8, R * 0.8 * ISO, 0, 0, TAU); ctx.fill(); }
    ctx.globalCompositeOperation = 'lighter';
    if (this.t < 0.05) { glow(ctx, x, y - z, R * 2.2, '#fff0c8', 0.6); hot(ctx, x, y - z, R * 0.6, '#ffffff', 0.85); } // the flash: 2-3 frames, 2.5x the fireball
    const fb = Math.max(0, 1 - this.t / 0.32);
    if (fb > 0) { glow(ctx, x, y - z, R * (0.6 + 0.4 * easeOut(1 - fb)), this.glowC, 0.6 * fb); hot(ctx, x, y - z, R * 0.3 * fb, this.ringC, 0.8 * fb); }
    const rt = (this.t - 0.08) / 0.3; // the shock ring a beat after the flash
    if (!this.noRing && rt > 0 && rt < 1) ring(ctx, x, y, R * (0.3 + 1.05 * easeOut3(rt)), '#ffe0b0', 0.85 * (1 - rt) * (1 - rt));
    floorGlow(ctx, x, y, R * 1.3, '#ff7a20', 0.4 * Math.max(0, 1 - k * 1.6));
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    if (this.t > 0.14) return;
    const [x, y] = P(this.x, this.y, 10 + this.r * 4);
    hot(ctx, x, y, this.R * 0.55 * (1 - this.t / 0.14), '#ffffff', 1 - this.t / 0.14);
    ctx.globalAlpha = 1;
  }
}
export function fireBlast(x, y, r, o = {}) { addFx(new FireBlast(x, y, r, o)); if (r >= 2) shockwave(x, y, r * 1.2, { delay: 0.06, k: 0.06 }); }

// ---------------------------------------------------------------- E3 mushroom cloud
class Mushroom {
  constructor(x, y, r, pal = FIREBALL) {
    Object.assign(this, { x, y, r, t: 0, dur: 4.4, add: false, pal, hot: pal === FIREBALL ? '#ff8a30' : pal[3] });
    this.Hm = 95 + r * 26; this.Rc = r * R2PX * 0.5;
    this.stem = Array.from({ length: fxN(18) }, (_, i, a) => ({ f: i / 17 + rand(-0.02, 0.02), j: rand(-1, 1), v: randi(0, 3), s: rand(0.8, 1.2), w: rand(TAU) }));
    const nc = fxN(40);
    this.cap = Array.from({ length: nc }, (_, i) => ({ th: (i / nc) * TAU * 2 + rand(-0.15, 0.15), ph: rand(TAU), v: randi(0, 3), s: rand(0.7, 1.3), b: rand(-0.12, 0.12) }));
    flash(0.2);
    for (let i = 0; i < fxN(24); i++) { // the ground skirt racing out
      const a = (i / 24) * TAU + rand(0.15), s = r * rand(2.6, 3.4);
      spawn({ type: 'puff', x, y, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(2, 10), drag: 1.5, life: rand(1.4, 2.2), size: 8, size1: 22 + r * 3, ramp: DUST, alpha: 0.45, v: randi(0, 3), rot: rand(TAU), sq: 0.65 });
    }
    addDecal(x, y, 'rgba(10,5,3,0.8)', r * 0.9, 'scorch', 0.85);
    emberDrift(x, y, 26, r * 0.7, 20, pal === FIREBALL ? EMBER : pal);
  }
  update(dt) {
    this.t += dt;
    for (const c of this.cap) c.ph += dt * (2.4 - Math.min(1.6, this.t * 0.4)); // the cap rolls: up the outside, in over the top
    light(this.x, this.y, (5 + this.r * 3) * Math.max(0.25, 1 - this.t / this.dur), 1.8 * Math.max(0.3, 1 - this.t / 2), 60, this.hot);
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, k = t / this.dur, [X, Y] = P(this.x, this.y), heat = Math.max(0, 1 - t / 1.7), fade = Math.min(1, (1 - k) * 2.2);
    const H = this.Hm * (easeOut(Math.min(1, t / 1.3)) + 0.18 * k), Rr = this.Rc * (easeOut(Math.min(1, t / 1.5)) + 0.2 * k), rt = Rr * 0.56;
    if (t > 0.15 && t < 2.8) shimmer(ctx, X - this.Rc * 1.6, Y - H - rt * 2.5, this.Rc * 3.2, H + rt * 3, 2.2 * (1 - t / 2.8), t);
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, X, Y, this.Rc * 2.6, this.hot, 0.6 * Math.max(0, 1 - t / 3));
    if (t < 0.6) glow(ctx, X, Y - 20, this.Rc * 2.2 * easeOut(t / 0.6 + 0.2), this.pal[2], 0.9 * (1 - t / 0.6));
    const col = (h, b = 0) => mixHex(this.pal[Math.min(this.pal.length - 1, 2 + Math.floor((1 - h) * 3))], b > 0 ? '#5a4c42' : '#2e2622', Math.min(1, (1 - h) * 1.1));
    const puff = (px, py, sz, v, h, a, b = 0) => {
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a * 0.72;
      ctx.drawImage(puffSprite(col(h, b), v), px - sz, py - sz, sz * 2, sz * 2);
      if (h > 0.02) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * h * (0.55 + b); ctx.drawImage(puffSprite(h > 0.6 ? '#ffd070' : this.hot, v), px - sz * 0.75, py - sz * 0.75, sz * 1.5, sz * 1.5); }
    };
    // the stem: narrow in the middle, flared at the foot and under the cap, wavering
    for (const s of this.stem) {
      const z = H * s.f * 0.94, w = (11 + this.r * 3.5) * (1.6 - Math.sin(Math.min(1, s.f) * Math.PI) * 0.75) * s.s;
      puff(X + s.j * 4 + Math.sin(t * 2 + s.w) * 3 * s.f, Y - z, w, s.v, Math.max(0, heat * (1.15 - s.f * 0.4)), fade * Math.min(1, t * 4), 0.1);
    }
    // the cap: a vortex ring of puffs, back half first
    const ord = this.cap.slice().sort((a, b) => Math.sin(a.th) - Math.sin(b.th));
    for (const c of ord) {
      const rr = Rr + rt * Math.cos(c.ph), px = X + rr * Math.cos(c.th), py = Y - H - rt * Math.sin(c.ph) * 0.9 + rr * Math.sin(c.th) * 0.32;
      const inner = 0.5 + 0.5 * Math.cos(c.ph); // the inside of the roll stays hotter
      puff(px, py, rt * 1.1 * c.s, c.v, heat * (0.35 + 0.65 * inner), fade * Math.min(1, t * 3), c.b);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    if (this.t > 0.5) return;
    const [X, Y] = P(this.x, this.y, 24);
    hot(ctx, X, Y, this.Rc * 2.4 * (1 - this.t * 1.6), '#ffffff', 1 - this.t * 2);
    ctx.globalAlpha = 1;
  }
}
export function mushroom(x, y, r, pal) {
  addFx(new Mushroom(x, y, r, pal));
  addFx(new FireBlast(x, y, r * 0.8, { pal: pal || FIREBALL, noRing: true }));
  shockwave(x, y, r * 1.6, { delay: 0.1, k: 0.1, dur: 0.8 });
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
  shockwave(x, y, r * 1.5, { delay: 0.08, k: 0.08, color: E.core });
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
class Implode {
  constructor(x, y, r, pal) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.75, add: false, pal, R: r * R2PX, popT: 0.14 });
    this.streaks = Array.from({ length: fxN(22) }, () => ({ a: rand(TAU), d: rand(1.1, 1.6), z: rand(-10, 30), w: rand(1, 2.4) }));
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
    const [x, y] = P(this.x, this.y), z = 20, R = this.R;
    if (this.t < this.popT) { // in: streaks rushing to a point, braking at the end (no overshoot)
      const k = this.t / this.popT, e = easeOut3(k);
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (const s of this.streaks) {
        const d0 = R * s.d * (1 - e), d1 = Math.max(0, d0 - R * 0.35 * (1 - k)), c = Math.cos(s.a), sn = Math.sin(s.a);
        ctx.strokeStyle = this.pal[1]; ctx.lineWidth = s.w; ctx.globalAlpha = 0.85 * Math.min(1, k * 4);
        ctx.beginPath(); ctx.moveTo(x + c * d0, y - z + sn * d0 * 0.6 - s.z * (1 - e)); ctx.lineTo(x + c * d1, y - z + sn * d1 * 0.6 - s.z * (1 - e) * 0.8); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9; ctx.fillStyle = '#06020a'; // the dark pinpoint
      ctx.beginPath(); ctx.arc(x, y - z, 3 + 6 * e, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.pal[2]; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(x, y - z, 3 + 6 * e, 0, TAU); ctx.stroke();
    } else { // out: a pop grown from nothing, a ring, a star
      const k = (this.t - this.popT) / (this.dur - this.popT), g = k < 0.15 ? k / 0.15 : 1, f = 1 - k;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x, y - z, R * 1.1 * g, this.pal[2], 0.6 * f * f);
      hot(ctx, x, y - z, R * 0.32 * g * (1 - k * 0.6), this.pal[1], f);
      star(ctx, x, y - z, R * 1.2 * g * (1 - k * 0.5), this.pal[1], 0.8 * f, 0.2);
      ring(ctx, x, y, R * (0.2 + 1.05 * easeOut3(k)), this.pal[2], 0.9 * f * f);
      ring(ctx, x, y, R * (0.15 + 0.95 * easeOut3(k)), this.pal[1], 0.5 * f * f);
      floorGlow(ctx, x, y, R * 1.2, this.pal[2], 0.35 * f);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t > this.popT && this.t < this.popT + 0.12) { const [x, y] = P(this.x, this.y, 20); hot(ctx, x, y, this.R * 0.5, '#ffffff', 1 - (this.t - this.popT) / 0.12); ctx.globalAlpha = 1; } }
}
const VOIDPAL = ['#ffffff', '#f0d0ff', '#c060ff', '#5a10c0'];
const SUNPAL = ['#ffffff', '#fff0a0', '#ff9a28', '#c03008'];
export function implode(x, y, r, pal = VOIDPAL) { addFx(new Implode(x, y, r, pal)); if (r >= 2) shockwave(x, y, r * 1.2, { delay: 0.16, k: 0.07 }); }

// ---------------------------------------------------------------- E6 fireworks
const SHELLS = [['#ffffff', '#ffd0dc', '#ff4060'], ['#ffffff', '#d0f0ff', '#40b0ff'], ['#ffffff', '#fff2b0', '#ffc020'], ['#ffffff', '#d8ffd8', '#40e060'], ['#ffffff', '#f0d8ff', '#b050ff'], ['#ffffff', '#ffe0c0', '#ff8020']];
function glitterUpd(p) { if (Math.random() < 0.06) p.seed = rand(TAU); }
function fireworkShell(x, y, z, s = 1) {
  const pal = SHELLS[randi(0, SHELLS.length - 1)], n = fxN(Math.round(34 * s));
  for (let i = 0; i < n; i++) { // a peony: an even sphere of stars, streaking and falling
    const a = (i / n) * TAU + rand(-0.05, 0.05), el = rand(-1, 1), sp = rand(3.2, 4.2) * s, h = Math.sqrt(1 - el * el);
    const vx = Math.cos(a) * h * sp, vy = Math.sin(a) * h * sp, vz = el * sp * 28, life = rand(0.9, 1.3);
    spawn({ type: 'spark', x, y, z, vx, vy, vz, g: 55, drag: 1.9, life, size: rand(1.4, 2.1), ramp: [pal[2], pal[2], pal[2]], hot: pal[1], hotV: 200, stretch: 0.07, len: 22, add: true });
    if (i % 2 === 0) spawn({ type: 'ember', x, y, z, vx, vy, vz, g: 55, drag: 1.9, life: life * 0.9, size: rand(1.1, 1.6), ramp: [pal[0], pal[1], pal[2]], add: true, seed: rand(TAU), fl: 9 });
  }
  for (let i = 0; i < fxN(Math.round(18 * s)); i++) { // crackling glitter left hanging where the stars passed
    const a = rand(TAU), sp = rand(1, 3.4) * s;
    spawn({ type: 'ember', x, y, z: z + rand(-20, 20), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-30, 40), g: 30, drag: 2.5, life: rand(1.1, 1.9), size: rand(0.9, 1.4), ramp: ['#ffffff', '#fff4d0', pal[1]], add: true, seed: rand(TAU), fl: 70, upd: glitterUpd });
  }
  addFx(new Bloom(x, y, z, pal[2]));
}
class Bloom {
  constructor(x, y, z, col) { Object.assign(this, { x, y, z, col, t: 0, dur: 0.5, add: true }); }
  update(dt) { this.t += dt; light(this.x, this.y, 4, 1.2 * (1 - this.t / this.dur), this.z, this.col); return this.t < this.dur; }
  draw(ctx) { const [x, y] = P(this.x, this.y, this.z), k = this.t / this.dur; glow(ctx, x, y, 40 * (0.6 + k), this.col, 0.8 * (1 - k)); if (this.t < 0.06) hot(ctx, x, y, 22, '#ffffff', 1); ctx.globalAlpha = 1; }
}
export function fireworks(x, y, r, o = {}) {
  const n = r >= 1.4 ? 3 : r >= 0.9 ? 2 : 1;
  for (let i = 0; i < n; i++) fireworkShell(x + (i ? rand(-0.7, 0.7) * r : 0), y + (i ? rand(-0.7, 0.7) * r : 0), rand(55, 95), 0.8 + r * 0.25);
  boom(r * 0.6, o, 'explode');
}

// ---------------------------------------------------------------- E7 ground slam
class Cracks {
  constructor(x, y, r, life = 4) {
    Object.assign(this, { x, y, r, life, t: 0, add: false });
    const [cx, cy] = P(x, y), R = r * R2PX;
    const nc = 6 + Math.round(r * 2);
    this.c = Array.from({ length: nc }, (_, i) => { const a = (i / nc) * TAU + rand(-0.3, 0.3), d = R * rand(0.55, 1.05); return jagPts(cx, cy, cx + Math.cos(a) * d, cy + Math.sin(a) * d * ISO, 0.28, 5); });
    this.cx = cx; this.cy = cy;
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, grow = easeOut3(Math.min(1, this.t / 0.16));
    ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [col, w, a] of [['rgba(255,240,220,1)', 3, 0.18], ['#0e0806', 1.8, 0.85]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = a * Math.min(1, (1 - k) * 3);
      for (const c of this.c) { const n = Math.max(2, Math.round((c.length / 2) * grow)); ctx.beginPath(); ctx.moveTo(c[0], c[1]); for (let i = 1; i < n; i++) ctx.lineTo(c[i * 2], c[i * 2 + 1]); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }
}
/** a ground slam out to r tiles over `dur` s: dust rolling out along the floor, chips, cracks, a refract ring when big */
export function groundSlam(x, y, r, o = {}) {
  const n = fxN(Math.min(32, 12 + r * 6)), dur = o.dur || 0.45;
  for (let i = 0; i < n; i++) { // the dust ring: low, rolling, braking at the radius
    const a = (i / n) * TAU + rand(-0.12, 0.12), s = (r / dur) * rand(0.75, 1.0);
    spawn({ type: 'puff', x: x + Math.cos(a) * 0.2, y: y + Math.sin(a) * 0.2, z: rand(1, 5), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(6, 18), drag: 1 / dur, life: rand(0.8, 1.4),
      size: 6 + r * 1.5, size1: 14 + r * 4, ramp: o.dust || DUST, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1.5, 1.5), sq: 0.75 });
  }
  for (let i = 0; i < fxN(Math.min(16, 5 + r * 3)); i++) { // rock chips on parabolas
    const a = rand(TAU), s = rand(1, 3) * (0.6 + r * 0.3);
    spawn({ type: 'shard', x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 200), g: 520, life: rand(0.7, 1.2), size: rand(1.4, 2.6), color: i % 3 ? '#5a4e42' : '#7a6a58', rot: rand(TAU), vr: rand(-12, 12) });
  }
  addFx(new Cracks(x, y, Math.min(2.4, r * 0.75), 3.5), 'ground');
  addFx(new Shock(x, y, r, { dur, k: r >= 2 ? 0.06 : 0, dust: false, color: '#ffe8c8' }));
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
function nadoTick(ar, dt) {
  const r = ar.r, pal = palOf(ar.el);
  if (Math.random() < dt * 26) { // fire licking round its foot
    const a = rand(TAU), d = r * rand(0.3, 0.75);
    tongueAt(ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d, rand(5, 8), pal);
  }
  if (Math.random() < dt * 16) { // embers flung off the funnel
    const a = rand(TAU), h = rand(20, 90), rr = (0.3 + h / 100) * r;
    spawn({ type: 'ember', x: ar.x + Math.cos(a) * rr, y: ar.y + Math.sin(a) * rr, z: h, vx: -Math.sin(a) * 3 + Math.cos(a), vy: Math.cos(a) * 3 + Math.sin(a), vz: rand(10, 40), drag: 1.2, life: rand(0.5, 1), size: rand(0.8, 1.3), ramp: EMBER, add: true, seed: rand(TAU) });
  }
  if (Math.random() < dt * 5) spawn({ type: 'puff', x: ar.x + rand(-0.3, 0.3), y: ar.y + rand(-0.3, 0.3), z: 100, vz: rand(12, 26), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), life: rand(0.9, 1.5), size: 8, size1: 22, ramp: SMOKE, alpha: 0.35, v: randi(0, 3), rot: rand(TAU) });
  light(ar.x, ar.y, r * 2.4, 0.9, 40, '#ff8020');
  return true;
}
function nadoDraw(ctx, ar) {
  const t = ar.t, k = Math.min(1, t * 3) * Math.min(1, (ar.dur - t) * 1.6), [X, Y] = P(ar.x, ar.y), r = ar.r * HWr, H = 104 * k + 10, pal = palOf(ar.el);
  shimmer(ctx, X - r * 1.6, Y - H - 10, r * 3.2, H + 14, 1.8, t, 0.5 * k);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * k; ctx.fillStyle = '#140a06';
  ctx.beginPath(); ctx.ellipse(X, Y, r * 1.1, r * 1.1 * ISO, 0, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, X, Y, r * 1.8, pal[3], 0.6 * k);
  ring(ctx, X, Y, r * 1.05, pal[2], 0.5 * k);
  ctx.lineCap = 'round';
  const RIB = 4, STEPS = 16;
  for (let pass = 0; pass < 2; pass++) { // the back of the funnel, dim; then the front, bright
    for (let b = 0; b < RIB; b++) {
      for (let i = 0; i < STEPS; i++) {
        const f0 = i / STEPS, f1 = (i + 1) / STEPS, th = (f) => t * 9 + b * (TAU / RIB) + f * 5.2;
        const rad = (f) => r * (0.22 + 0.95 * f * f + 0.08 * Math.sin(t * 6 + f * 9 + b)), at = (f) => [X + Math.cos(th(f)) * rad(f), Y - H * f + Math.sin(th(f)) * rad(f) * ISO];
        const front = Math.sin(th((f0 + f1) / 2)) > 0;
        if (front !== (pass === 1)) continue;
        const [x0, y0] = at(f0), [x1, y1] = at(f1);
        const col = f0 < 0.25 ? pal[1] : f0 < 0.55 ? pal[2] : f0 < 0.8 ? pal[3] : pal[4];
        ctx.strokeStyle = col; ctx.globalAlpha = k * (front ? 0.85 : 0.35) * (1 - f0 * 0.55); ctx.lineWidth = (front ? 4.5 : 3) * (1 - f0 * 0.4) + 1;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
  }
  glow(ctx, X, Y - H * 0.3, r * 1.4, pal[2], 0.55 * k);
  hot(ctx, X, Y - 6, r * 0.7, pal[1], 0.7 * k);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const HWr = 32 * 1.2;
const firenado = { areaTick: nadoTick, areaDraw: nadoDraw };

// ---------------------------------------------------------------- F3 the Wyrmflame Serpent
function serpentTick(pr, dt) {
  if (!pr.rib) { pr.rib = new Ribbon(34); pr.wph = rand(TAU); pr.wakeT = 0.1; pr.base = Math.atan2(pr.vy, pr.vx); }
  // weave: the heading swings about its line of flight, fast enough that the body always shows a full S
  const sp = Math.hypot(pr.vx, pr.vy), off = Math.sin(pr.t * 11 + pr.wph) * 0.75, a = pr.base + off;
  pr.vx = Math.cos(a) * sp; pr.vy = Math.sin(a) * sp;
  const [x, y] = P(pr.x, pr.y, pr.z), q = pr.rib.p;
  if (!q.length || Math.hypot(x - q[0], y - q[1]) > 4.5 * (pr.size || 1)) pr.rib.push(x, y); // a body of fixed length, whatever the frame rate
  const pal = palOf(pr.el);
  if (Math.random() < dt * 40) spawn({ type: 'ember', x: pr.x + rand(-0.1, 0.1), y: pr.y + rand(-0.1, 0.1), z: pr.z + rand(-4, 6), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(10, 40), rise: 30, life: rand(0.4, 0.9), size: rand(0.8, 1.3), ramp: pal.slice(1), add: true, seed: rand(TAU), upd: emberUpd });
  if ((pr.wakeT -= dt) <= 0 && pr.world && pr.src && pr.world.map.isFloor(pr.x, pr.y)) { // a burning wake
    pr.wakeT = 0.25;
    const w = new Area({ world: pr.world, src: pr.src, x: pr.x, y: pr.y, r: 0.6, dur: 1.6, tick: 0.5, dmg: pr.dmg.map((v) => v * 0.15), el: pr.el, fx: 'fire', o: { burn: pr.el === 'fire' } });
    w.serpentWake = true;
    pr.world.addHazard(w);
  }
  light(pr.x, pr.y, 2.6, 0.9, pr.z, pal[3]);
}
function serpentDraw(ctx, x, y, a, s, E, t, extra) {
  const pr = extra.pr, pal = palOf(pr ? pr.el : 'fire');
  if (pr && pr.rib) { // the body: a tapering flame ribbon with ember scales along its back
    const p = pr.rib.p;
    p[0] = x; p[1] = y;
    ctx.globalCompositeOperation = 'source-over';
    pr.rib.draw(ctx, [['rgba(20,6,2,1)', 17 * s, 0.4]]); // a dark core line: the body has weight on bright floors
    ctx.globalCompositeOperation = 'lighter';
    pr.rib.draw(ctx, [[pal[4], 18 * s, 0.5], [pal[3], 11 * s, 0.85], [pal[1], 3.5 * s, 0.95]]);
    for (let i = 2; i < p.length / 2 - 1; i += 2) { // scales: a beat of hot dots down the spine, banded dark between
      const k = 1 - (i * 2) / p.length;
      hot(ctx, p[i * 2], p[i * 2 + 1], (4 + 4 * k) * s, (i / 2) % 2 ? pal[1] : pal[2], 0.85 * k * (0.7 + 0.3 * Math.sin(t * 20 + i)));
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(40,8,0,1)';
    for (let i = 3; i < p.length / 2 - 1; i += 2) { const k = 1 - (i * 2) / p.length; ctx.globalAlpha = 0.35 * k; ctx.beginPath(); ctx.arc(p[i * 2], p[i * 2 + 1], (2 + 3 * k) * s, 0, TAU); ctx.fill(); }
  }
  // the head: a wedge skull along its heading, jaws working, two white-hot eyes
  const c = Math.cos(a), sn = Math.sin(a), L = 19 * s, W = 8.5 * s, jaw = (0.25 + 0.2 * Math.sin(t * 14)) * W;
  const pt = (f, g) => [x + c * f - sn * g, y + sn * f + c * g];
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, 30 * s, pal[3], 0.9);
  ctx.globalAlpha = 1;
  for (const [col, sc] of [[pal[3], 1.15], [pal[1], 0.8]]) {
    ctx.fillStyle = col; ctx.beginPath();
    const q = [pt(-L * 0.45 * sc, -W * sc), pt(L * 0.55 * sc, -W * 0.55 * sc), pt(L * sc, -jaw * sc), pt(L * 0.35 * sc, 0), pt(L * sc, jaw * sc), pt(L * 0.55 * sc, W * 0.55 * sc), pt(-L * 0.45 * sc, W * sc)];
    q.forEach(([qx, qy], i) => ctx[i ? 'lineTo' : 'moveTo'](qx, qy)); ctx.closePath(); ctx.fill();
  }
  for (const side of [-1, 1]) { // horns swept back
    const [h0x, h0y] = pt(-L * 0.2, side * W * 0.8), [h1x, h1y] = pt(-L * 0.9, side * W * 1.5);
    ctx.strokeStyle = pal[2]; ctx.lineWidth = 2.2 * s; ctx.beginPath(); ctx.moveTo(h0x, h0y); ctx.lineTo(h1x, h1y); ctx.stroke();
    const [ex, ey] = pt(L * 0.2, side * W * 0.45);
    hot(ctx, ex, ey, 4 * s, '#ffffff', 1);
  }
  const [mx, my] = pt(L * 0.95, 0);
  hot(ctx, mx, my, 9 * s, pal[0], 0.8);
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
class BreathRoot {
  constructor(bm, pal) { this.bm = bm; this.pal = pal; this.add = true; this.t = 0; }
  update(dt) { this.t += dt; const bm = this.bm; return !bm.src.dead && bm.t < bm.dur && (!bm.src.channel || bm.src.channel === bm); }
  mouth() { const bm = this.bm, s = bm.src; return s.isPlayer ? castOrigin(s, bm.ang) : [s.x + Math.cos(bm.ang) * 0.4, s.y + Math.sin(bm.ang) * 0.4, 24]; }
  draw(ctx) {
    const [mx, my, mz] = this.mouth(), [x, y] = P(mx, my, mz), bm = this.bm, a = bm.ang;
    const [ex, ey] = P(mx + Math.cos(a) * bm.len * 0.55, my + Math.sin(a) * bm.len * 0.55, 10);
    shimmer(ctx, Math.min(x, ex) - 40, Math.min(y, ey) - 50, Math.abs(ex - x) + 80, Math.abs(ey - y) + 80, 1.6, this.t, 0.45);
    glow(ctx, x, y, 22, this.pal[2], 0.9);
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const [mx, my, mz] = this.mouth(), [x, y] = P(mx, my, mz); hot(ctx, x, y, 10 + Math.sin(this.t * 40) * 1.5, '#ffffff', 0.95); ctx.globalAlpha = 1; }
}
function breathTick(bm, dt) {
  if (bm.el !== 'fire' && bm.el !== 'blood') return false;
  const pal = bm.el === 'blood' ? BLOODFIRE : FIREBALL;
  if (!bm._root) bm._root = addFx(new BreathRoot(bm, pal));
  const s = bm.src, [mx, my, mz] = s.isPlayer ? castOrigin(s, bm.ang) : [s.x + Math.cos(bm.ang) * 0.4, s.y + Math.sin(bm.ang) * 0.4, 24];
  for (const [, , a] of bm.ends) {
    const n = fxN(G.touch ? 2 : 4);
    for (let i = 0; i < n; i++) { // turbulent puffs: launched fast, braking, growing, cooling to smoke at the far end
      const aa = a + rand(-0.32, 0.32), sp = rand(8, 12), life = rand(0.45, 0.7);
      spawn({ type: 'puff', x: mx + Math.cos(aa) * 0.15, y: my + Math.sin(aa) * 0.15, z: mz, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, vz: rand(-mz * 0.9, 10), drag: 2.4, life,
        size: rand(3, 5), size1: rand(14, 22), ramp: pal, add: true, alpha: 0.85, v: randi(0, 3), rot: rand(TAU), vr: rand(-3, 3) });
    }
    if (Math.random() < dt * 10) { // smoke rolling off the far end
      const d = bm.len * rand(0.6, 0.95), aa = a + rand(-0.4, 0.4);
      spawn({ type: 'puff', x: mx + Math.cos(aa) * d, y: my + Math.sin(aa) * d, z: rand(10, 24), vx: Math.cos(aa) * 0.8, vy: Math.sin(aa) * 0.8, vz: rand(14, 30), life: rand(0.8, 1.3), size: 8, size1: 20, ramp: SMOKE, alpha: 0.32, v: randi(0, 3), rot: rand(TAU) });
    }
    if (Math.random() < dt * 14) { const d = bm.len * rand(0.2, 0.9), aa = a + rand(-0.4, 0.4); emberDrift(mx + Math.cos(aa) * d, my + Math.sin(aa) * d, 1, 0.2, 14, pal === FIREBALL ? EMBER : BLOODFIRE); }
    light(mx + Math.cos(a) * bm.len * 0.5, my + Math.sin(a) * bm.len * 0.5, bm.len * 0.5, 1.2, 20, pal[3]);
  }
  return true;
}

// ---------------------------------------------------------------- F8 molten splash
class Geyser {
  constructor(x, y, r) { Object.assign(this, { x, y, r, t: 0, dur: 0.6, add: true }); }
  update(dt) { this.t += dt; light(this.x, this.y, 2 + this.r * 2, 1.3 * (1 - this.t / this.dur), 30, '#ff7a18'); return this.t < this.dur; }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), k = this.t / this.dur, h = (50 + this.r * 30) * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (1 - k * 0.6), w = 9 + this.r * 4;
    ctx.globalAlpha = 0.9 * (1 - k); // the column of lava punching up
    ctx.drawImage(tongueSprite('#ff7a18', 1), x - w, y - h, w * 2, h);
    ctx.drawImage(tongueSprite('#ffd060', 0), x - w * 0.5, y - h * 0.8, w, h * 0.8);
    hot(ctx, x, y - 6, w * 1.6, '#fff0c0', 0.8 * (1 - k));
    ctx.globalAlpha = 1;
  }
}
function magmaSplash(x, y, r, o = {}) {
  addFx(new Geyser(x, y, r));
  addFx(new FireBlast(x, y, r * 0.55, { noRing: true }));
  droplets(x, y, 16, Math.min(22, 8 + r * 7), 1.8 + r * 1.2, EMBER, 1);
  addFx(new Crust(x, y, r * 0.65, 3, EMBER), 'ground');
  for (let i = 0; i < fxN(4); i++) spawn({ type: 'puff', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: 20, vz: rand(18, 36), life: rand(1, 1.6), size: 6, size1: 18, ramp: SMOKE, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) });
  boom(r, o, 'explode');
}

// ---------------------------------------------------------------- F9 napalm / fire ground
function infernoTick(ar, dt) {
  const r = ar.r, k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 1.5), pal = palOf(ar.el), rate = Math.min(20, 5 + r * r * 4) * (G.touch ? 0.5 : 1);
  if (Math.random() < dt * rate * k) { // patches of flame, densest at the centre
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.92;
    tongueAt(ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d, rand(4, 7) * (1.1 - d / r * 0.4), pal);
  }
  if (Math.random() < dt * (1 + r) * k) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r; spawn({ type: 'puff', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: 26, vz: rand(14, 28), life: rand(1.1, 1.8), size: 7, size1: 20, ramp: SMOKE, alpha: 0.32, v: randi(0, 3), rot: rand(TAU) }); }
  if (Math.random() < dt * 4 * k) emberDrift(ar.x + rand(-r, r) * 0.6, ar.y + rand(-r, r) * 0.6, 1, 0.2, 6);
  light(ar.x, ar.y, r * 1.6, 0.7 * k, 20, pal[3]);
  return true;
}
function infernoDraw(ctx, ar) {
  const [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, t = ar.t, k = Math.min(1, t * 3) * Math.min(1, (ar.dur - t) * 1.5), pal = palOf(ar.el);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.42 * k; ctx.fillStyle = '#140806';
  ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.fill();
  if (ar.r >= 1.2 && (ar.seed ?? (ar.seed = rand(1))) < 0.5) shimmer(ctx, x - R, y - 46, R * 2, 46 + R * ISO, 1.3, t, 0.4 * k);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) { // hot patches breathing on noise
    const a = i * 2.4 + (ar.seed || 0) * 9, d = R * (i ? 0.5 : 0), f = 0.6 + 0.4 * noise2(t * 1.3 + i * 7, i);
    floorGlow(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * ISO, R * 0.6, pal[3], 0.5 * k * f);
  }
  ring(ctx, x, y, R, pal[2], (0.45 + 0.2 * Math.sin(t * 3)) * k); // the bright rim: the hazard reads
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const inferno = { areaTick: infernoTick, areaDraw: infernoDraw };
function wakeDraw(ctx, ar) {
  const [x, y] = P(ar.x, ar.y), k = Math.min(1, ar.t * 5) * Math.min(1, (ar.dur - ar.t) * 2), pal = palOf(ar.el);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.3 * k; ctx.fillStyle = '#140806';
  ctx.beginPath(); ctx.ellipse(x, y, 18, 9, 0, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, x, y, 24, pal[3], 0.6 * k * (0.75 + 0.25 * Math.sin(ar.t * 11 + ar.x)));
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}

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
  if (ar.serpentWake) { if (!ar.fxDraw) ar.fxDraw = wakeDraw; if (Math.random() < dt * 9) tongueAt(ar.x, ar.y, rand(3, 5), palOf(ar.el)); light(ar.x, ar.y, 1.2, 0.5, 10, '#ff8020'); return true; }
  if (ar.fx !== 'fire') return false;
  if (ar.mode === 'zone' && ar.r >= 1) { if (!ar.fxDraw) ar.fxDraw = infernoDraw; return infernoTick(ar, dt); }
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
      name: 'Layered Fire Explosion', cat: 'explosion', at: [2, 9, 40],
      desc: '1-3 frame flash at 2.5x radius, a lumpy fireball of textured puffs braking hard on a white-to-red ramp, the shock ring a beat later, velocity-stretched sparks, debris on parabolas, late lingering smoke whose top grows fastest, embers, a scorch.',
      uses: 'Every fire explosion: Combustion, Fireball and rocket impacts, grenades, mines, Explosive Trap, monsters\' fire blasts.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireBlast(x, y, 1.6, { flash: true }); boom(1.6, {}); fireBlast(near(foes, 4).x, near(foes, 4).y, 0.8); },
    },
    shockwave: {
      name: 'Refraction Shockwave', cat: 'explosion', at: [6, 14, 26], focus: [3, 0],
      desc: 'The floor and bodies are copied GPU to GPU and redrawn magnified inside a racing ring (real refraction), with a thin bright leading edge and dust rolling out along the floor.',
      uses: 'Big blasts only: meteors, the nuke, ground slams of radius 2+, Supernova Barrage, Thunderhead.',
      demo(w, p, foes) { const [x, y] = mid(foes); shockwave(x, y, 3.2, { k: 0.12, dur: 0.6 }); groundSlam(x, y, 1, { sound: false, shake: false }); },
    },
    mushroom: {
      name: 'Mushroom Cloud', cat: 'explosion', cls: 'gunner', at: [6, 50, 150], focus: [3.2, -2.4],
      desc: 'A blinding flash, a stem of puffs rising, a toroidal cap whose puffs circulate round a vortex ring (rolling up the outside), a dust skirt racing out, heat shimmer over it all and a long cooling glow.',
      uses: 'Tactical Nuke, The Grand Finale, Primordial Singularity (in acid green).',
      demo(w, p, foes) { const [x, y] = mid(foes); mushroom(x, y, 2.6); boom(3, {}); },
    },
    meteor: {
      name: 'Meteor and Cooling Crust', cat: 'explosion', at: [36, 52, 100], focus: [3, -1.2],
      desc: 'An incandescent rock with an ionised streak and smoke contrail falls steeply while its shadow grows; the impact flashes, throws molten droplets that land as glowing spots, refracts a shockwave and leaves a crust whose cracks pulse and cool.',
      uses: 'Meteor, Meteor Impact, Cataclysmic Dragon Slam; Armageddon, Cataclysm of Flame, Judgment of the Dragon King (rain); monsters\' meteors (lighter).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Meteor', f.x + 0.5, f.y); },
    },
    implode: {
      name: 'Implode to Nova', cat: 'explosion', at: [4, 11, 26],
      desc: 'Streaks rush inward and brake on a dark pinpoint with a lit rim, then a pop grown from nothing, a star, a ring and sparks.',
      uses: 'Supernova Barrage (sun palette), Black Hole Arrow (void palette, as its pull ends).',
      demo(w, p, foes) { const [x, y] = mid(foes); implode(x, y, 2.5, SUNPAL); const f = near(foes, 5); implode(f.x, f.y, 1.4, VOIDPAL); },
    },
    firework: {
      name: 'Peony Fireworks', cat: 'explosion', cls: 'bard', at: [4, 24, 60], focus: [3, -1.6],
      desc: 'Peony shells: an even sphere of stars streaking on drag and gravity, crackling glitter left hanging in the air, a coloured bloom that lights the room - in real colours (the old firework\'s hsl() colours drew black).',
      uses: 'Pyrotechnics, Firework Finale, every firework blast.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireworks(x, y, 1.6, {}); fireworkShell(x + 1, y - 1.2, 110, 1); },
    },
    groundslam: {
      name: 'Ground Slam Dust Ring', cat: 'explosion', cls: 'barbarian', at: [3, 14, 50],
      desc: 'A low dust ring rolling out along the floor and braking at the radius, rock chips on parabolas, radial cracks that grow in a few frames and stay, a refracting ring when big.',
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
      name: 'Fire Tornado', cat: 'fire', cls: 'monk', at: [20, 60, 110],
      desc: 'Four flame ribbons spiral up a widening funnel (dim behind, bright in front, white at the foot, red and smoke at the top), a ring of fire at its foot, embers flung off, heat shimmer.',
      uses: 'Dragon Tempest (Monk and Dragon Knight).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Dragon Tempest', f.x, f.y); },
    },
    serpent: {
      name: 'Wyrmflame Serpent', cat: 'fire', cls: 'dragon_knight', at: [12, 28, 48],
      desc: 'NEW ABILITY. A serpent of fire weaves through the pack: a horned wedge head with white-hot eyes and working jaws, a tapering flame-ribbon body with ember scales down its spine, a burning wake.',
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
      name: 'Rolling Dragon Breath', cat: 'fire', cls: 'dragon_knight', at: [12, 34, 66],
      desc: 'Turbulent puffs launched from a white-hot mouth brake, grow and cool to smoke at the far end, embers swirl off, heat shimmer over the cone.',
      uses: 'Fire Breath, Dragon Breath, Breath of the Wyrm, Flame Wave (the hero\'s own mouth/weapon as the root).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Fire Breath', f.x, f.y); },
    },
    magma: {
      name: 'Molten Splash', cat: 'fire', at: [6, 24, 90],
      desc: 'A column of lava punches up, droplets arc out and land as glowing spots that cool, a crust whose cracks pulse, smoke.',
      uses: 'Magma Geyser, Volcano, Lava Burst impacts, Molten Fissure, every fire eruption.',
      demo(w, p, foes) { const [x, y] = mid(foes); magmaSplash(x, y, 1.4, {}); const f = near(foes, 4); magmaSplash(f.x, f.y, 0.9, { sound: false }); },
    },
    inferno: {
      name: 'Napalm Firestorm', cat: 'fire', cls: 'gunner', at: [24, 70, 160],
      desc: 'Patches of flame tongues densest at the centre, charred ground, hot patches breathing on noise, dark smoke, embers, heat shimmer and a bright pulsing rim so the hazard reads.',
      uses: 'Napalm Zone, every fire zone of radius 1+ (meteor burns, morph trails, monsters\' fire pools).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Napalm Zone', f.x, f.y); },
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
      rainDraw(ctx, rn, f) { if (f.z < 40 && !f.fw) { f.fw = true; fireworkShell(f.x, f.y, 50, 0.65); } return false; },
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

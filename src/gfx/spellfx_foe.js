// Spell effects, monsters (docs/SPELL_FX.md): the hostile telegraph, elite enchantments, the summoning gate and a boss
// gathering itself (with rifts for monsters that blink or phase).
import { G } from '../state.js';
import { spawn, elem, addDecal } from './vfx.js';
import { sfx } from '../core/audio.js';
import { drawShape } from './shapes.js';
import { Delayed } from '../game/hazards.js';
import * as FIRE from './spellfx_fire.js';
import { drawGlyph, Rift, riftPair } from './spellfx_arcane.js';
import {
  glow, hot, ring, streak, star, floorGlow, glowSprite, hotSprite, floorEllipse, runePath, forkBolt, drawBolt, addFx, light, flash, fxN, deep,
  easeOut, easeOut3, pulse, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const HOSTILE = '#ff5418', HOT = '#ffd2a0';
const bodyH = (m) => (m.artH || m.spriteH || 40) * (m.scale || 1);
const near = (m) => { const p = m.world && m.world.player; return !p || Math.abs(p.x - m.x) + Math.abs(p.y - m.y) < 22; };

// ================================================================ X1 telegraph: where a monster's blow will land
function telegraph(ctx, d) {
  if (d.team !== 'enemy') return false;
  const k = clamp(d.t / d.delay, 0, 1), [px, py] = P(d.x, d.y), R = d.r * R2PX, t = d.t;
  if (d.glyph) { // a cultist's rune circle, inscribed in the hostile palette, flaring as it strikes
    drawGlyph(ctx, px, py, R, { on: Math.min(1, k * 1.8), a: Math.min(1, t / 0.08), rot: t * 0.8, col: HOSTILE, dk: '#5a0a04', n: 5, seed: (d.x * 7) | 0, hot: K(k, 0.82, 1), runeCol: HOT });
    edgeRing(ctx, px, py, R, k, t);
    ctx.globalAlpha = 1;
    return true;
  }
  ctx.globalCompositeOperation = 'source-over'; // a dim hostile wash over the footprint
  ctx.globalAlpha = 0.16 + 0.1 * k; ctx.fillStyle = '#5a0c04';
  ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.22 + 0.25 * k; ctx.fillStyle = '#ff3a10'; // the fill sweeping out to the edge right as it lands
  ctx.beginPath(); floorEllipse(ctx, px, py, R * easeOut(k)); ctx.fill();
  ctx.strokeStyle = HOT; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.5 + 0.5 * k; // its leading edge
  ctx.beginPath(); floorEllipse(ctx, px, py, Math.max(1, R * easeOut(k))); ctx.stroke();
  edgeRing(ctx, px, py, R, k, t);
  if (d.fx === 'meteor') {
    if (!(FIRE.drawMeteorFall && FIRE.drawMeteorFall(ctx, d) !== false)) { // the fire worker's falling rock, else the plain one
      const mx = isoX(d.x - (1 - k) * 2.5, d.y - (1 - k) * 2.5), my = isoY(d.x - (1 - k) * 2.5, d.y - (1 - k) * 2.5) - (1 - k) * 320;
      ctx.globalCompositeOperation = 'source-over';
      drawShape(ctx, 'meteor', mx, my, 0.8, 0.8 + d.r * 0.5, d.E, d.t);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
/** the bright hostile outline: sparks crawling round it, a snap flash in the last frames */
function edgeRing(ctx, px, py, R, k, t) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = HOSTILE; ctx.lineWidth = 3; ctx.globalAlpha = 0.35 + 0.35 * k;
  ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke();
  ctx.strokeStyle = HOT; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6 + 0.4 * k;
  ctx.setLineDash([R * 0.18, R * 0.12]); ctx.lineDashOffset = -t * R * 0.9;
  ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke(); ctx.setLineDash([]);
  for (let i = 0; i < 3; i++) { // sparks running round the rim
    const q = t * (3 + i) + (i * TAU) / 3, x = px + Math.cos(q) * R, y = py + Math.sin(q) * R * ISO;
    hot(ctx, x, y, 5 + 3 * k, HOT, 0.8);
  }
  if (k > 0.88) { const f = K(k, 0.88, 1); ring(ctx, px, py, R * (1 + 0.08 * f), '#ffffff', 0.7 * f); floorGlow(ctx, px, py, R * 1.2, HOSTILE, 0.5 * f); }
}

// ================================================================ X2 enchant: elite affixes burning, freezing, crackling round them
class BodyArc { // a short arc crawling over a body
  constructor(m, col) {
    const h = bodyH(m), [px, gy] = P(m.x, m.y), w = h * 0.35;
    const ax = px + rand(-w, w), ay = gy - rand(h * 0.15, h * 0.9), bx = ax + rand(-w, w), by = ay + rand(-h * 0.35, h * 0.35);
    Object.assign(this, { segs: forkBolt(ax, ay, bx, by, 1, 0.3, 0.9), t: 0, dur: rand(0.06, 0.12), col, add: true });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) { drawBolt(ctx, this.segs, this.col, 1 - this.t / this.dur, 1.4, '#ffffff', 1, 0.8, deep(this.col)); }
}
function enchant(m, dt) {
  if (m.dead || !near(m)) return;
  const h = bodyH(m), A = m.affixes;
  const at = (lo, hi) => ({ x: m.x + rand(-0.25, 0.25), y: m.y + rand(-0.25, 0.25), z: rand(h * lo, h * hi) });
  // an enchanted elite carries its own light (the dungeon's dark would swallow its flames and frost otherwise)
  const glowCol = A.includes('fiery') ? '#ff7a20' : A.includes('frozen') ? '#8ad0ff' : A.includes('vampiric') ? '#ff3040' : A.includes('teleport') ? '#b070ff' : null;
  if (glowCol) light(m.x, m.y, 2.2, 0.85 + 0.15 * Math.sin((G.time || 0) * 7 + (+m.id || 0)), h * 0.5, glowCol);
  if (A.includes('fiery') && Math.random() < dt * 34) { // flame tongues licking off the body, embers above
    const s = at(0.05, 0.75);
    spawn({ type: 'tongue', ...s, vz: rand(18, 40), life: rand(0.3, 0.5), size: rand(4, 7), size1: 1.5, v: randi(0, 2), ramp: ['#fff2b0', '#ffb030', '#ff5a10', '#a01808'], add: true, seed: rand(9) });
    if (Math.random() < 0.3) spawn({ type: 'ember', ...at(0.6, 1), vz: rand(30, 60), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), life: rand(0.5, 1), size: rand(0.8, 1.3), ramp: ['#fff0a0', '#ff8020', '#a02010'], add: true, seed: rand(9) });
  }
  if (A.includes('frozen')) {
    if (Math.random() < dt * 12) { // snow circling it
      const a0 = rand(TAU), r0 = rand(0.5, 0.9), w0 = rand(1.5, 2.6), z0 = rand(h * 0.1, h * 0.9);
      spawn({ type: 'flake', x: m.x, y: m.y, z: z0, life: rand(0.8, 1.3), size: rand(1, 1.8), color: '#e8f8ff', rot: rand(TAU), vr: rand(-5, 5), drag: 0, alpha: 0.9,
        upd: (p, d) => { const q = a0 + w0 * (p.max - p.life); p.vx = (m.x + Math.cos(q) * r0 - p.x) / Math.max(d, 1e-3) * 0.5; p.vy = (m.y + Math.sin(q) * r0 - p.y) / Math.max(d, 1e-3) * 0.5; p.vz = -6; } });
    }
    if (Math.random() < dt * 1.6) spawn({ type: 'pop', x: m.x, y: m.y, z: 1, life: 0.9, size: 8, size1: 34, color: '#a8e4ff', w: 1.6, alpha: 0.7, add: true });
  }
  if (A.includes('shocking') && Math.random() < dt * 11) { addFx(new BodyArc(m, '#9cc8ff')); if (Math.random() < 0.3) light(m.x, m.y, 1.6, 0.9, h * 0.5, '#9cc8ff'); }
  if (A.includes('vampiric') && Math.random() < dt * 22) { // blood motes drawn in to it
    const a0 = rand(TAU), d0 = rand(1.2, 2), z1 = h * 0.55;
    spawn({ type: 'ember', x: m.x + Math.cos(a0) * d0, y: m.y + Math.sin(a0) * d0, z: rand(4, 24), life: 0.55, size: rand(1.2, 1.9), ramp: ['#ff4050', '#c01020', '#600008'], add: true, seed: a0, drag: 0,
      upd: (p) => { p.vx = (m.x - p.x) * 3.2; p.vy = (m.y - p.y) * 3.2; p.vz = (z1 - p.z) * 3.2; } });
  }
  if (A.includes('teleport') && Math.random() < dt * 8) spawn({ type: 'ember', ...at(0.1, 1), vz: rand(5, 18), life: rand(0.4, 0.7), size: rand(0.8, 1.2), ramp: ['#e8c8ff', '#9a50ff'], add: true, seed: rand(9) });
  if (A.includes('thorns') && Math.random() < dt * 6) { // dark spikes bristling out of the ground round it
    const a0 = rand(TAU);
    spawn({ type: 'flake', x: m.x + Math.cos(a0) * 0.5, y: m.y + Math.sin(a0) * 0.5, z: 0, vx: Math.cos(a0) * 0.6, vy: Math.sin(a0) * 0.6, vz: 30, g: 120, life: 0.45, size: 1.6, long: 4, color: '#2a1a14', rot: rand(-0.3, 0.3) });
  }
}

// ================================================================ X3 summongate: monsters arriving through a burning ring
class SummonGate {
  constructor(x, y, m) {
    Object.assign(this, { x, y, m, t: 0, dur: 1.1, add: false, n: randi(0, 50) });
    if (m) m.alpha = 0;
    for (let i = 0; i < fxN(8); i++) spawn({ type: 'puff', x: x + rand(-0.5, 0.5), y: y + rand(-0.5, 0.5), z: rand(0, 6), vz: rand(12, 30), life: rand(0.8, 1.3), size: rand(5, 8), size1: 15, v: randi(0, 3), ramp: ['#3a0806', '#200404', '#0c0404'], alpha: 0.55 });
    addDecal(x, y, 'rgba(30,4,2,0.6)', 0.7, 'scorch', 0.7);
    light(x, y, 3, 1.2, 10, HOSTILE);
  }
  update(dt) {
    this.t += dt;
    const m = this.m, k = K(this.t, 0.25, 0.75);
    if (m && !m.dead) m.alpha = k >= 1 ? undefined : k;
    if (Math.random() < dt * 30 && this.t < 0.8) {
      const a = rand(TAU);
      spawn({ type: 'tongue', x: this.x + Math.cos(a) * 0.9, y: this.y + Math.sin(a) * 0.9, z: 0, vz: rand(10, 30), life: rand(0.3, 0.45), size: rand(2.5, 4), size1: 1, v: randi(0, 2), ramp: ['#ffe0a0', '#ff8020', '#c02008'], add: true, seed: a });
    }
    if (this.t >= this.dur && m && m.alpha !== undefined) m.alpha = undefined;
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y), R = 0.95 * R2PX, a = Math.min(1, t / 0.1) * (1 - K(t, 0.8, this.dur));
    drawGlyph(ctx, px, py, R, { on: Math.min(1, t / 0.3), a, rot: -t * 1.2, col: HOSTILE, dk: '#4a0804', n: 5, seed: this.n, hot: pulse(K(t, 0.15, 0.6), 0.3) * 0.8, runeCol: HOT });
    ctx.globalCompositeOperation = 'lighter'; // a column of light the thing rises through
    const h = 150 * easeOut(Math.min(1, t / 0.25)), cw = 18 * (1 - K(t, 0.5, this.dur));
    if (cw > 0.5) { // soft-edged: a wide glow and a hot core, both fading up into the dark
      ctx.globalAlpha = 0.55 * a; ctx.drawImage(glowSprite(HOSTILE), px - cw * 1.6, py - h, cw * 3.2, h * 1.15);
      ctx.globalAlpha = 0.75 * a; ctx.drawImage(hotSprite(HOT), px - cw * 0.45, py - h * 0.95, cw * 0.9, h * 1.05);
      streak(ctx, px, py - 2, 70, 1.6, HOT, 0.7 * a);
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ X4 windup: a boss gathering itself before a great blow
class Windup {
  constructor(m, a) {
    const E = elem(m.el || 'fire');
    Object.assign(this, { m, a, t: 0, dur: a.windup, col: m.el && m.el !== 'phys' ? E.glow : HOSTILE, add: true, fired: false });
  }
  update(dt) {
    this.t += dt;
    const m = this.m, alive = !m.dead && m.action === this.a && m.state === 'windup';
    const h = bodyH(m);
    if (alive && Math.random() < dt * 50) { // motes pulled in from round about
      const a0 = rand(TAU), d0 = rand(1.4, 2.6), z1 = h * 0.6;
      spawn({ type: 'spark', x: m.x + Math.cos(a0) * d0, y: m.y + Math.sin(a0) * d0, z: rand(5, h), life: 0.4, size: rand(1, 1.6), len: 14, ramp: ['#ffffff', this.col], add: true, drag: 0,
        upd: (p) => { p.vx = (m.x - p.x) * 4; p.vy = (m.y - p.y) * 4; p.vz = (z1 - p.z) * 4; } });
    }
    if (!alive || this.t >= this.dur) {
      if (!this.fired && !m.dead && this.t >= this.dur - 0.05) { // the release
        this.fired = true;
        light(m.x, m.y, 4, 1.6, h * 0.5, this.col); flash(0.06);
        for (let i = 0; i < fxN(16); i++) { const q = rand(TAU), s = rand(2, 5); spawn({ type: 'spark', x: m.x, y: m.y, z: h * 0.5, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(-20, 60), g: 120, drag: 2, life: rand(0.25, 0.45), size: 1.4, ramp: ['#ffffff', this.col], add: true }); }
        this.rel = 0;
      }
      if (this.rel === undefined) return false;
      this.rel += dt;
      return this.rel < 0.25;
    }
    light(m.x, m.y, 2 + 2 * (this.t / this.dur), 0.6 + 0.6 * (this.t / this.dur), 20, this.col);
    return true;
  }
  draw(ctx) {
    const m = this.m, [px, gy] = P(m.x, m.y), h = bodyH(m), R = Math.max(30, h * 0.75);
    if (this.rel !== undefined) { // the release: a flash on the body and a ring snapping out
      const k = this.rel / 0.25;
      ring(ctx, px, gy, R * (1 + 1.2 * k), this.col, 1 - k);
      star(ctx, px, gy - h * 0.55, 40 * (1 - k) + 10, '#ffffff', 1 - k);
      ctx.globalAlpha = 1;
      return;
    }
    const k = clamp(this.t / this.dur, 0, 1), beat = 0.5 + 0.5 * Math.sin(this.t * (10 + 14 * k));
    floorGlow(ctx, px, gy, R * 1.6, this.col, (0.2 + 0.35 * k) * (0.7 + 0.3 * beat));
    ring(ctx, px, gy, R * (1.5 - 0.6 * k), this.col, 0.3 + 0.5 * k); // a ring closing in on its feet as the blow nears
    glow(ctx, px, gy - h * 0.55, h * (0.5 + 0.4 * k), this.col, 0.25 * k * beat);
    ctx.globalAlpha = 1;
  }
}

// ================================================================ wiring
function onFoe(kind, m, a) {
  if (kind === 'summon') { addFx(new SummonGate(a.x, a.y, a.m), 'ground'); return true; }
  if (kind === 'blink' || kind === 'phase') {
    const el = m.el && m.el !== 'phys' ? m.el : 'arcane', col = el === 'arcane' || el === 'shadow' ? '#b060ff' : elem(el).glow;
    riftPair(a.x0, a.y0, a.x1, a.y1, col, Math.min(1.5, 0.75 + bodyH(m) / 120));
    if (kind === 'phase') light(a.x1, a.y1, 3, 1, 30, col);
    return true;
  }
  if (kind === 'windup') {
    if (!(m.rank === 'boss' || m.ai === 'boss' || m.ai === 'raid' || m.raid) || !(a.windup >= 0.4)) return false;
    addFx(new Windup(m, a), 'ground');
    return false;
  }
  return false;
}

// ================================================================ showcase
const setAffix = (f, list) => { f.affixes = list; };
export const DEFS = {
  fx: {
    telegraph: {
      name: 'Hostile Telegraph', cat: 'enemy', cls: 'paladin', at: [24, 52, 64], focus: [3.5, -0.2],
      desc: 'Monsters\' blasts mark the floor in a hostile red-orange only foes use: a dim wash, a bright outline with sparks crawling round it, a fill that reaches the edge exactly when the blow lands, a white snap; cultist runes inscribe a hostile glyph, meteors fall into theirs.',
      uses: 'Every monster Delayed blast: rune casters, meteor and rain moves, bosses\' meteors, raid wards.',
      demo(w, p, foes) {
        const f = foes[0], spots = [[p.x + 3.4, p.y - 1.3, 'explosion', false], [p.x + 4.6, p.y + 1.2, 'explosion', true], [p.x + 2.2, p.y + 0.8, 'meteor', false]];
        spots.forEach(([x, y, fx, glyph], i) => w.addHazard(new Delayed({ world: w, src: f, x, y, r: 1.3, delay: 1.05 + i * 0.05, fx, el: 'fire', dmg: [1, 1], glyph, o: glyph ? { glyph: true } : {} })));
      },
    },
    enchant: {
      name: 'Elite Enchantments', cat: 'enemy', cls: 'paladin', at: [30, 60, 90], focus: [4, -0.2],
      desc: 'Elite affixes show on the body: Fire Enchanted licks flame tongues and sheds embers, Cold Aura circles snow over a pulsing frost ring, Lightning Enchanted crawls with arcs, Vampiric draws blood motes in, Teleporting shimmers violet, Thorns bristles dark spikes.',
      uses: 'Champions and uniques with the fiery, frozen, shocking, vampiric, teleport and thorns affixes.',
      demo(w, p, foes) { [['fiery'], ['frozen'], ['shocking'], ['vampiric'], ['teleport'], ['thorns']].forEach((a, i) => foes[i] && setAffix(foes[i], a)); },
    },
    summongate: {
      name: 'Summoning Gate', cat: 'enemy', cls: 'paladin', at: [8, 24, 44], focus: [3.5, -0.2],
      desc: 'Each summoned monster arrives through a hostile glyph ring licked with flames, under a column of light, fading in out of dark smoke over half a second.',
      uses: 'Boss summons (and Velscour\'s).',
      demo(w, p, foes) {
        const f = foes[0]; f.rank = 'boss';
        try { f.bossPerform({ kind: 'boss_summon' }); } catch (e) { /* fallback below */ }
        if (!w.hazards.length && !foes.length) addFx(new SummonGate(p.x + 3, p.y, null), 'ground');
      },
    },
    windup: {
      name: 'Boss Wind-up', cat: 'enemy', cls: 'paladin', at: [20, 52, 66], focus: [3.5, -0.4],
      desc: 'A boss gathers itself before a great blow: motes stream into it, the floor under it glows and a ring closes in on its feet as the blow nears, then a flash and a snapping ring at the release.',
      uses: 'Bosses and raid bosses\' wind-ups of 0.4 s or more (meteors, novas, beams, summons...).',
      demo(w, p, foes) { const f = foes[0]; f.rank = 'boss'; f.atkCd = 999; f.startAction('boss_meteor', 1.0, { target: p }); },
    },
  },
  skill: {},
  hooks: { delayed: [telegraph], elite: [enchant], foe: [onFoe] },
};
export { Rift };

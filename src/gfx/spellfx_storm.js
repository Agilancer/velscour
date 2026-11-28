// Spell effects, lightning (docs/SPELL_FX.md). One canonical bolt (forkBolt in fxkit.js) used everywhere lightning
// shows: struck on ones, held 2-1-3 frames, the branches fading before the trunk, the end eroding into sparks.
import { G } from '../state.js';
import { spawn, addDecal, elem } from './vfx.js';
import { forkBolt, drawBolt, hot, glow, star, floorGlow, addFx, light, flash, deep, rand, randi, TAU, isoX, isoY, ISO, R2PX, fxN } from './fxkit.js';

// ---------------------------------------------------------------- L1 forked lightning
// The canonical bolt: a trunk with peeling branches, re-jagged on a 2-1-3 frame hold pattern, a white-hot core on the
// emissive layer, a dark underlay for bright floors, a contact split, a scorch, sparks spat from the contact.
const HOLDS = [2, 1, 3, 1, 2];
export class ForkStrike {
  constructor(x0, y0, z0, x1, y1, z1, o = {}) {
    Object.assign(this, { x0, y0, z0, x1, y1, z1, t: 0, dur: o.dur || 0.3, col: o.color || '#a8ccff', w: o.w || 3, n: o.branches ?? 3, add: true, hold: 0, hi: 0, contact: o.contact !== false, wait: o.delay || 0 });
    this.body = deep(this.col);
    this.build();
    if (this.wait <= 0) this.strike();
  }
  strike() {
    const { x1, y1, z1 } = this;
    this.struck = true;
    if (this.contact) {
      const E = this.col;
      for (let i = 0; i < fxN(7); i++) {
        const a = rand(TAU), s = rand(1.5, 4.5);
        spawn({ type: 'spark', x: x1, y: y1, z: z1 + rand(-4, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 160), g: 420, drag: 1.2, life: rand(0.25, 0.5), size: rand(1, 1.8), ramp: ['#ffffff', E, E], add: true });
      }
      if (z1 < 12) addDecal(x1, y1, 'rgba(10,12,30,0.55)', 0.28, 'scorch', 0.6);
    }
    light(x1, y1, 3.2, 1.3, z1, this.col);
  }
  build() {
    const ax = isoX(this.x0, this.y0), ay = isoY(this.x0, this.y0) - this.z0, bx = isoX(this.x1, this.y1), by = isoY(this.x1, this.y1) - this.z1;
    this.segs = forkBolt(ax, ay, bx, by, this.n, 0.24, 0.8);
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
        const [dx, dy] = [p[i * 2], p[i * 2 + 1]];
        // back to tiles: world px -> tile (ground plane at the bolt's height is close enough for motes)
        const tx = (dx / 32 + dy / 16) / 2, ty = (dy / 16 - dx / 32) / 2;
        if (Math.random() < 0.5) spawn({ type: 'ember', x: tx, y: ty, z: 0, vz: rand(10, 30), life: rand(0.2, 0.4), size: rand(0.8, 1.4), ramp: ['#ffffff', this.col], add: true, seed: i });
      }
    }
    return this.t < this.dur;
  }
  alpha() { const k = this.t / this.dur; return k < 0.06 ? 1 : (1 - k) * (0.75 + 0.25 * Math.sin(this.t * 90)); }
  draw(ctx) {
    if (!this.struck) return;
    const a = this.alpha(), k = this.t / this.dur, branchA = Math.max(0, 1 - k * 2.2);
    // dark underlay: the bolt reads on a bright floor
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(6,8,24,1)'; ctx.globalAlpha = 0.28 * a; ctx.lineWidth = this.w * 3.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); const p = this.segs[0].p; ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    drawBolt(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', 1, 1, this.body);
    if (branchA > 0) drawBolt(ctx, this.segs.slice(1), this.col, a * branchA, this.w, '#ffffff', 1, 0.8, this.body);
    const [ex, ey] = this.end;
    glow(ctx, ex, ey, 26 * (1 - k * 0.5), this.col, 0.8 * a);
    if (k < 0.3) star(ctx, ex, ey, 22, '#ffffff', 1 - k / 0.3, this.t * 3);
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { // the white-hot core above the darkness
    if (!this.struck) return;
    const a = this.alpha();
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a * 0.9; ctx.lineWidth = Math.max(0.8, this.w * 0.5); ctx.lineJoin = 'round';
    ctx.beginPath(); const p = this.segs[0].p; ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke();
    hot(ctx, this.end[0], this.end[1], 10, '#ffffff', a);
    ctx.globalAlpha = 1;
  }
}
export function forkStrike(x0, y0, z0, x1, y1, z1, o) { return addFx(new ForkStrike(x0, y0, z0, x1, y1, z1, o)); }

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
const near = (foes, i) => foes[i % foes.length];
export const DEFS = {
  fx: {
    forkbolt: {
      name: 'Forked Chain Lightning', cat: 'lightning', cls: 'wizard', at: [3, 9, 18],
      desc: 'Canonical bolt: trunk + peeling branches, re-jagged on a 2-1-3 frame hold, branches fade first, the trunk erodes into motes; dark underlay, emissive core, contact sparks and scorch.',
      uses: 'Every lightning chain (Chain Lightning, Constellation Shot, Radiant Cascade, Storm Wolves, Thundering rings), instant lightning beams.',
      demo(w, p, foes) {
        let x = p.x, y = p.y, z = 30;
        for (let i = 0; i < 4; i++) { const f = near(foes, i); forkStrike(x, y, z, f.x, f.y, 28, { color: '#a8ccff', delay: i * 0.06 }); x = f.x; y = f.y; z = 28; }
      },
    },
  },
  skill: {},
  hooks: {
    // every lightning chain hops on the canonical bolt
    chain: [(x0, y0, z0, x1, y1, z1, color, i, el) => {
      if (el !== 'light' && el !== 'holy') return false;
      forkStrike(x0, y0, z0, x1, y1, z1, { color: el === 'holy' ? '#ffe9a0' : color || '#a8ccff', w: 2.6, branches: 2, delay: i * 0.06 });
      return true;
    }],
  },
};

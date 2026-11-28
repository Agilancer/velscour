// Quest, event and boss-fight objects modelled in Blender (docs/PROPS_3D.md): tools/blender/props3d.py builds each in
// code with the repo's own textures and renders it from the game's camera in Cycles; `python tools/props3d.py` packs
// assets/sprites/props3d/<id>.webp and the index assets/sprites/props3d.json. Each prop has a base (unlit, with its
// ground shadow), its glow (only its own light, added with 'lighter'; white in a tinted prop, coloured here), and may
// have a broken state and a floating part that turns (spin frames). drawProp3D returns false until the index and the
// prop's image have loaded, and every caller keeps its old drawing as the fallback.
import { G } from '../state.js';
import { rasterSprites, decoded, spriteCanvas, frozen, clamp } from '../core/util.js';
import { glowSprite, addLight } from './vfx.js';
import { isoX, isoY } from '../core/view.js';

let index = null, indexP = null;
const imgs = new Map();   // id -> image (or 'loading' / 'failed')
const tints = new Map();  // id + colour -> the prop's image coloured (only its glow rects are drawn from it)

function loadIndex() {
  indexP = fetch('assets/sprites/props3d.json').then((r) => r.json()).then((j) => { index = j; })
    .catch((e) => { console.warn('props3d index', e); index = {}; });
  return indexP;
}
function loadImg(id) {
  imgs.set(id, 'loading');
  const im = new Image();
  im.onload = () => Promise.resolve(rasterSprites() ? decoded(im) : im).then((b) => imgs.set(id, b));
  im.onerror = () => { imgs.set(id, 'failed'); console.warn('props3d art', id); };
  im.src = `assets/sprites/props3d/${id}.webp`;
}
function ready(id) {
  if (!index) { if (!indexP) loadIndex(); return null; }
  const m = index[id];
  if (!m) return null;
  const im = imgs.get(id);
  if (!im) { loadImg(id); return null; }
  return typeof im === 'string' ? null : im;
}
/** Start loading props (a level's, before they are seen). */
export function preloadProps3D(ids) {
  const go = () => { for (const id of ids) if (index[id] && !imgs.has(id)) loadImg(id); };
  if (index) go(); else (indexP || loadIndex()).then(go);
}
/** Is there baked art for id (once the index is in)? */
export const hasProp3D = (id) => !!(index && index[id]);
export const prop3DMeta = (id) => index && index[id];

function tintOf(id, img, col) {
  const k = id + col;
  let c = tints.get(k);
  if (!c) {
    c = spriteCanvas(img.width, img.height, img);
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, img.width, img.height);
    c = frozen(c);
    tints.set(k, c);
  }
  return c;
}

/** Where a named effect point of a prop falls, in world px from its tile centre (scaled), or null. points[name] may be
 *  a list: i picks one. */
export function prop3DPoint(id, name, scale = 1, i = 0) {
  const m = index && index[id], p = m && m.points[name];
  if (!p) return null;
  const q = Array.isArray(p[0]) ? p[i % p.length] : p;
  return [q[0] * scale, q[1] * scale];
}
/** The screen box [x0, y0, x1, y1] the prop covers when drawn at (x, y), for click targets (sbox). */
export function prop3DBox(id, x, y, scale = 1) {
  const m = index && index[id];
  if (!m) return null;
  const k = scale / m.S, [ax, ay] = m.anchor, [w, h] = m.size;
  return [x - ax * k + w * k * 0.12, y - ay * k + h * k * 0.04, x - ax * k + w * k * 0.88, y - ay * k + h * k * 0.94];
}

function layer(ctx, img, r, X, Y, k) { ctx.drawImage(img, r[0], r[1], r[2], r[3], X, Y, r[2] * k, r[3] * k); }

/**
 * Draw prop `id` with its tile centre at screen (x, y). Options:
 *   lit      0..1 how much of its glow shows (default 1)        color   tint for a tinted prop's glow (default its own)
 *   broken   0..1 cross-fade to what is left of it               scale   size (1 = as baked)
 *   alpha    overall opacity                                     flip    mirrored
 *   spin     0..1 the floating part's turn (default: time)       bob     px the floating part rises (default a slow bob)
 *   flash    0..1 a white hit flash                              halo    0..1 an extra soft halo at its 'gem' point
 *   pulse    multiplies the glow (a heartbeat)                    sink    px the floating part drops (spent shrines)
 *   noSpin   leave the floating part out (a relic taken)
 */
export function drawProp3D(ctx, id, x, y, o = {}) {
  const img = ready(id);
  if (!img) return false;
  const m = index[id], scale = o.scale ?? 1, k = scale / m.S, [ax, ay] = m.anchor;
  const lit = clamp((o.lit ?? 1) * (o.pulse ?? 1), 0, 2), brk = clamp(o.broken || 0, 0, 1), alpha = o.alpha ?? 1;
  const col = o.color || (m.tint ? '#ffffff' : null), t = G.time;
  ctx.save();
  if (o.flip) { ctx.translate(x, y); ctx.scale(-1, 1); x = 0; y = 0; }
  const X = x - ax * k, Y = y - ay * k, R = m.rects;
  const gimg = col && col !== '#ffffff' ? tintOf(id, img, col) : img;
  ctx.globalAlpha = alpha * (1 - brk);
  if (brk < 1) {
    layer(ctx, img, R.base, X, Y, k);
    if (o.flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * (1 - brk) * o.flash * 0.6; layer(ctx, img, R.base, X, Y, k); ctx.globalCompositeOperation = 'source-over'; }
  }
  // the floating part: its frame, bobbing (sinks when spent)
  let sx = 0, sy = 0, f = 0;
  if (m.spin && brk < 1 && !o.noSpin) {
    const sp = m.spin, n = sp.base.length;
    f = Math.floor(((o.spin ?? t * 0.22) % 1 + 1) % 1 * n) % n;
    sy = (o.bob ?? Math.sin(t * 1.6 + x * 0.01) * 2.2) * -1 + (o.sink || 0);
    const [sax, say] = sp.anchor, [sw, sh] = sp.size, SX = x - sax * k, SY = y - say * k + sy;
    ctx.globalAlpha = alpha * (1 - brk);
    ctx.drawImage(img, sp.base[f][0], sp.base[f][1], sw, sh, SX, SY, sw * k, sh * k);
    if (o.flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * o.flash * 0.6; ctx.drawImage(img, sp.base[f][0], sp.base[f][1], sw, sh, SX, SY, sw * k, sh * k); ctx.globalCompositeOperation = 'source-over'; }
  }
  if (brk > 0 && R.broken) { ctx.globalAlpha = alpha * brk; layer(ctx, img, R.broken, X, Y, k); }
  // light: the glow (tinted), the spin part's glow, a touch of white in the cores
  ctx.globalCompositeOperation = 'lighter';
  const g = lit * alpha * (1 - brk);
  if (g > 0.01) {
    ctx.globalAlpha = Math.min(1, g); layer(ctx, gimg, R.glow, X, Y, k);
    if (g > 1) { ctx.globalAlpha = g - 1; layer(ctx, gimg, R.glow, X, Y, k); }
    if (m.tint && col !== '#ffffff') { ctx.globalAlpha = Math.min(1, g) * 0.22; layer(ctx, img, R.glow, X, Y, k); }
    if (m.spin && !o.noSpin) {
      const sp = m.spin, [sax, say] = sp.anchor, [sw, sh] = sp.size, SX = x - sax * k, SY = y - say * k + sy;
      ctx.globalAlpha = Math.min(1, g); ctx.drawImage(gimg, sp.glow[f][0], sp.glow[f][1], sw, sh, SX, SY, sw * k, sh * k);
      if (m.tint && col !== '#ffffff') { ctx.globalAlpha = Math.min(1, g) * 0.3; ctx.drawImage(img, sp.glow[f][0], sp.glow[f][1], sw, sh, SX, SY, sw * k, sh * k); }
    }
  }
  if (brk > 0 && R.brokenglow && lit > 0.01) { ctx.globalAlpha = lit * alpha * brk; layer(ctx, gimg, R.brokenglow, X, Y, k); }
  const halo = (o.halo ?? 0) * g;
  if (halo > 0.01 && m.points.gem) {
    const [gx, gy] = m.points.gem, r = 24 * scale;
    ctx.globalAlpha = clamp(halo, 0, 1) * 0.5;
    ctx.drawImage(glowSprite(o.color || m.glow || '#ffffff'), x + gx * scale - r, y + gy * scale + sy - r, r * 2, r * 2);
  }
  ctx.restore();
  return true;
}

/**
 * A monster that is an object (Monster.prop3d = id; prop3dColor, prop3dScale, prop3dLit): Velscour's seals, Heart
 * Shards and obelisks, BOSS ROOM crystals, frozen corpses, organ pipes, reliquaries and candles, the dunes' relics, the
 * Summit's cairns. Creature.draw asks here first; false while the art loads (the old sprite is drawn instead).
 */
export function drawPropCreature(ctx, c) {
  const id = c.prop3d;
  if (!ready(id)) return false;
  const m = index[id], scale = c.prop3dScale || 1, k = scale / m.S;
  const px = isoX(c.x, c.y), py = isoY(c.x, c.y) - (c.z || 0);
  const col = c.prop3dColor || (m.tint ? c.aura || m.glow : null);
  const appear = c.spawnT !== undefined && c.spawnT < 0.3 ? Math.max(0, c.spawnT / 0.3) : 1;
  const pulse = 0.85 + Math.sin((G.time + (c.id || 0) * 0.37) * 3) * 0.15;
  const lit = (c.prop3dLit ?? 1) * pulse;
  drawProp3D(ctx, id, px, py, { color: col, lit, alpha: (c.alpha ?? 1) * appear, scale: scale * (0.6 + 0.4 * appear), flip: c.prop3dFlip,
    flash: c.flash > 0 ? Math.min(1, c.flash * 8) : 0, halo: m.spin ? 0.7 : 0.35, spin: c.prop3dSpin });
  const [ax, ay] = m.anchor, [w, h] = m.size;
  const top = py - ay * k + h * k * 0.06;
  c._propDims = [w * k * 0.6, ay * k * 0.94];
  c.screenTop = top;
  if (c._plf !== G.frame && col && lit > 0.05) { c._plf = G.frame; addLight(c.x, c.y, 2.2 * scale, 0.45 * lit, ay * k * 0.6, col); }
  if (c.drawOverhead) c.drawOverhead(ctx, px, top - 4, w * k * 0.45);
  return true;
}

/** What is left of a prop monster (its corpse): the broken layer, fading out with the corpse. False: no broken art. */
export function drawPropCorpse(ctx, c, alpha) {
  const id = c.prop3d, m = index && index[id];
  if (!m || !m.rects.broken || !ready(id)) return false;
  drawProp3D(ctx, id, isoX(c.x, c.y), isoY(c.x, c.y), { broken: 1, lit: 0.35, color: c.prop3dColor, alpha, scale: c.prop3dScale || 1, flip: c.prop3dFlip });
  return true;
}

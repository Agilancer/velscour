// Settings > High-resolution player sprites: every armor and helmet has high-res art that lines up with the pixel art,
// finishes recolour it without losing pixels, the setting switches both ways, and shots (out/hires_*.png).
//   node tools/tests/hires.js [classes|all] [noshots]
const { openGame, report, ALL_CLASSES } = require('./harness');
const path = require('path');
const arg = process.argv[2] || 'all', SHOTS = !process.argv.includes('noshots');
const CLASSES = arg === 'all' ? ALL_CLASSES : arg.split(',');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1280, height: 800 });
  const out = (n) => path.join(__dirname, 'out', n);
  let failed = false;
  for (const cls of CLASSES) {
    const r = await page.evaluate(async (cls) => {
      const { G, game } = window.VELSCOUR;
      G.settings.hiResHero = false;
      await game.loadClassPack(cls);
      const ga = await import('/src/core/gearart.js');
      const meta = ga.gearMeta(cls), src = ga.gearSrc(cls), issues = [], helms = src.helmetHelms.meta.designs;
      const W = 128, H = 192, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
      const sil = (img) => { x.clearRect(0, 0, W, H); x.drawImage(img, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data; return Array.from({ length: W * H }, (_, i) => d[i * 4 + 3] > 127); };
      const iou = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { if (a[k] && b[k]) i++; if (a[k] || b[k]) u++; } return i / u; };
      const body = (id, fin = 0) => ({ type: 'gear', slot: 'body', rarity: 0, look: [id, fin, -1, 2] });
      const head = (id) => ({ type: 'gear', slot: 'head', rarity: helms[id - 1].rarity, look: [id, 0, -1, 2] });
      const look = async (b, h, on) => { G.settings.hiResHero = on; if (on) await ga.hiResReady(cls, b, h); return ga.heroLook(cls, b, h, null, new Map()); };
      let worst = 1, worstH = 1;
      for (let i = 1; i <= meta.armor.n; i++) {
        const lo = sil(await look(body(i), null, false)), hiImg = await look(body(i), null, true), hi = sil(hiImg), v = iou(lo, hi);
        worst = Math.min(worst, v);
        if (v < 0.93) issues.push(`armor ${i}: overlap ${v.toFixed(3)}`);
        if (hiImg.width !== 512 || hiImg.height !== 768) issues.push(`armor ${i}: ${hiImg.width}x${hiImg.height}`);
        const rec = sil(await look(body(i, 1 + (i % 60)), null, true));
        if (iou(hi, rec) < 0.999) issues.push(`armor ${i}: a finish changes the silhouette`);
        // it really is other art, not the pixel art again
        if (i === 1) { const g = document.createElement('canvas').getContext('2d'); g.canvas.width = 512; g.canvas.height = 768; g.drawImage(hiImg, 0, 0); const d = g.getImageData(0, 0, 512, 768).data; let soft = 0; for (let k = 3; k < d.length; k += 4) if (d[k] && d[k] < 250) soft++; if (soft < 200) issues.push('armor 1: no soft edges: still pixel art?'); }
      }
      for (const d of helms) {
        const b = body(d.armor || meta.armor.bands[['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'][d.rarity]][0]);
        const v = iou(sil(await look(b, head(d.id), false)), sil(await look(b, head(d.id), true)));
        worstH = Math.min(worstH, v);
        if (v < 0.92) issues.push(`helm ${d.id}: overlap ${v.toFixed(3)}`);
      }
      G.settings.hiResHero = false;
      return { n: meta.armor.n, h: helms.length, worst, worstH, issues };
    }, cls);
    console.log(cls.padEnd(18), r.n, 'armors', r.h, 'helms', 'worst overlap', r.worst.toFixed(3), r.worstH.toFixed(3), r.issues.length ? r.issues.slice(0, 5) : 'ok');
    if (r.issues.length) failed = true;
  }
  { // held gear at 4x (assets/sprites/held/hd, tools/heldhd_bake.js): every set and design, lined up with its pixel sprite
    const r = await page.evaluate(async () => {
      const B = '/assets/sprites/held/', idx = await (await fetch(B + 'hd/index.json')).json(), names = Object.keys((await (await fetch(B + 'index.json')).json()).sets), bad = [], out = [];
      const bmp = async (u) => createImageBitmap(await (await fetch(u)).blob());
      for (const n of names) if (!idx.sets[n]) bad.push(n + ': no high-res sheets');
      for (const [set, at] of Object.entries(idx.sets)) {
        const meta = await (await fetch(B + set + '.json')).json(), lo = await bmp(B + set + '.webp'), sheets = [];
        if (at.length !== meta.designs.length) bad.push(`${set}: ${at.length} high-res designs, ${meta.designs.length} pixel`);
        for (let k = 0; k < 6; k++) { const s = await bmp(`${B}hd/${set}_${k}.webp`), m = await bmp(`${B}hd/${set}_${k}.png`); sheets.push(s); if (m.width !== s.width || m.height !== s.height) bad.push(`${set}_${k}: mask size`); }
        let sum = 0, worst = 1, wi = 0;
        for (let i = 0; i < meta.designs.length; i++) {
          const d = meta.designs[i], [x, y, w, h, ox, oy] = at[i], W = d.size[0] + 2, H = d.size[1] + 2, g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
          const al = (f, min) => { g.clearRect(0, 0, W, H); f(); const p = g.getImageData(0, 0, W, H).data; return Array.from({ length: W * H }, (_, k) => p[k * 4 + 3] > min); };
          const a = al(() => g.drawImage(lo, ...d.held, 1, 1, d.size[0], d.size[1]), 127), b = al(() => g.drawImage(sheets[d.rarity], x, y, w, h, 1 + ox, 1 + oy, w / 4, h / 4), 60);
          let n = 0, u = 0; for (let k = 0; k < a.length; k++) { if (a[k] && b[k]) n++; if (a[k] || b[k]) u++; }
          const v = n / u; sum += v; if (v < worst) { worst = v; wi = i; }
          if (v < 0.6 && set + i !== 'holyshields27') bad.push(`${set} ${i} ${d.name}: ${v.toFixed(2)}`); // (that buckler's quarters fly off it in the pixel art; the bake cuts them to the rim)
        }
        out.push(`${set} ${(sum / meta.designs.length).toFixed(2)} (${worst.toFixed(2)} #${wi})`);
      }
      // the hero holds them: the composite switches to them with the setting, and back
      const { G, game } = window.VELSCOUR, ga = await import('/src/core/gearart.js'), ha = await import('/src/gfx/heldart.js'), { rollItem } = await import('/src/data/items.js');
      await game.newChar('paladin', 'HeldHD'); await game.loadClassPack('paladin');
      const roll = (slot) => { for (let i = 0; i < 4000; i++) { const it = rollItem(80, { rarity: 4, slot }); if (it && it.slot === slot) return it; } };
      const eq = { body: G.char.equip.body, weapon: roll('weapon'), offhand: roll('offhand') };
      const comp = async (on) => { G.settings.hiResHero = on; if (on) await ga.hiResReady('paladin', eq.body, null); const base = ga.heroLook('paladin', eq.body, null, null, new Map()); let h = null;
        for (let t = 0; t < 60; t++) { h = ha.heldHero(base, 'paladin', eq); await new Promise((r) => setTimeout(r, 50)); } // (each call starts what is still to load)
        return { base, h }; };
      const lo = await comp(false), hi = await comp(true);
      // where the gear changed the image: share of its 4x4 cells (one art px) that are not one flat colour (pixel art: none)
      const px = (img) => { const c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0); return c.getImageData(0, 0, img.width, img.height).data; };
      const fine = ({ base, h }) => {
        const a = px(base), b = px(h.img), w = base.width; let n = 0, f = 0;
        for (let y = 0; y < base.height; y += 4) for (let x = 0; x < w; x += 4) {
          let all = true, flat = true; const o = (y * w + x) * 4;
          for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const i = ((y + v) * w + x + u) * 4; if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) all = false; if (b[i] !== b[o] || b[i + 1] !== b[o + 1] || b[i + 2] !== b[o + 2] || b[i + 3] !== b[o + 3]) flat = false; }
          if (all) { n++; if (!flat) f++; }
        }
        return n ? f / n : 0;
      };
      if (!hi.base._hd) bad.push('the high-res hero image is not marked _hd'); if (lo.base._hd) bad.push('the pixel hero image is marked _hd');
      const gain = fine(hi), gain0 = fine(lo);
      if (gain < 0.5) bad.push(`only ${(gain * 100).toFixed(0)}% of the high-res hero's held gear is finer than an art px: still the pixel sprites?`);
      if (gain0 > 0.02) bad.push(`${(gain0 * 100).toFixed(0)}% of the pixel hero's held gear is finer than an art px`);
      G.settings.hiResHero = false;
      return { out, bad, gain, gain0 };
    });
    console.log('held pieces, overlap with the pixel art: mean (worst)\n  ' + r.out.join(', '));
    console.log('held gear finer than an art px: hd', r.gain.toFixed(2), 'pixel', r.gain0.toFixed(2), r.bad.length ? r.bad.slice(0, 12) : 'ok');
    if (r.bad.length) failed = true;
  }
  if (SHOTS) { // in town: the same hero in both, zoomed; then a Magitek armor
    for (const cls of CLASSES.slice(0, 2)) {
      await page.evaluate(async (cls) => {
        const { G, game } = window.VELSCOUR;
        await game.newChar(cls, 'Hires');
        const { rollItem } = await import('/src/data/items.js');
        for (const slot of ['body', 'head']) for (let i = 0; i < 4000; i++) { const it = rollItem(80, { rarity: 5, slot }); if (it && it.slot === slot) { it.look = null; G.char.equip[slot] = it; break; } }
        if (G.char.equip.body) G.char.equip.body.look = [(await import('/src/core/gearart.js')).gearMeta(cls).armor.n, 0, -1, 2];
      }, cls);
      for (const on of [false, true]) {
        await page.evaluate((on) => { window.VELSCOUR.G.settings.hiResHero = on; }, on);
        await page.waitForTimeout(2500);
        await page.screenshot({ path: out(`hires_${cls}_${on ? 'hd' : 'px'}.png`) });
        const url = await page.evaluate(() => { const { G } = window.VELSCOUR, a = G.player.artFrame().img, c = document.createElement('canvas'); c.width = a.width; c.height = a.height; c.getContext('2d').drawImage(a, 0, 0); return c.toDataURL(); });
        require('fs').writeFileSync(out(`hires_${cls}_${on ? 'hd' : 'px'}_hero.png`), Buffer.from(url.split(',')[1], 'base64'));
      }
    }
  }
  report(errors, 20);
  await browser.close();
  if (failed) { console.log("FAIL"); process.exitCode = 1; }
})();

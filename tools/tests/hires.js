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

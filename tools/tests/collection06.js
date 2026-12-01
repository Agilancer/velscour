// Collection 06 (tools/equipmentgear.py) as items: every class but the Wizard rolls all 18 armors and 18 helms on loot of
// their rarity, looks stay in their rarity, every one has a name that the tooltip shows, the Wizard has none of them, and
// old looks are kept. Shots: out/collection06_<class>.png (a hero per rarity, pixel art over high-res) and the tooltip.
//   node tools/tests/collection06.js [classes|all]
const { openGame, report, ALL_CLASSES, OUT_DIR } = require('./harness');
const path = require('path'), fs = require('fs');
const arg = process.argv[2] || 'all', CLASSES = arg === 'all' ? ALL_CLASSES : arg.split(',');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1280, height: 800 });
  let failed = false;
  for (const cls of CLASSES) {
    const r = await page.evaluate(async (cls) => {
      const { G, game } = window.VELSCOUR, ga = await import('/src/core/gearart.js'), issues = [];
      const { rollItem } = await import('/src/data/items.js'), { itemTooltip: tooltipHTML } = await import('/src/ui/itemui.js').catch(() => ({}));
      G.settings.hiResHero = false;
      await game.newChar(cls, 'Six');
      await game.loadClassPack(cls);
      const meta = ga.gearMeta(cls), src = ga.gearSrc(cls), designs = src.helmetHelms.meta.designs, wiz = cls === 'wizard';
      const R = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'], rarOf = {};
      R.forEach((n, i) => meta.armor.bands[n].forEach((id) => { rarOf[id] = i; }));
      const c6 = meta.armor.names.map((n, i) => (n.includes('_c06_') ? i + 1 : 0)).filter(Boolean), h6 = designs.filter((d) => d.set === 6).map((d) => d.id);
      if (c6.length !== (wiz ? 0 : 18) || h6.length !== (wiz ? 0 : 18)) issues.push(`${c6.length} armors, ${h6.length} helms`);
      const seen = { body: new Set(), head: new Set() }, named = new Set();
      for (let rar = 0; rar < 6; rar++) for (const slot of ['body', 'head']) {
        let rolled = 0;
        for (let i = 0; i < 260; i++) {
          const it = rollItem(80, { rarity: rar, slot });
          if (!it || it.slot !== slot) continue;
          rolled++;
          const l = ga.itemLook(it, src), id = l[0];
          seen[slot].add(id);
          const own = slot === 'body' ? rarOf[id] : designs[id - 1].rarity;
          if (own !== rar && !(wiz && slot === 'head')) issues.push(`${slot} ${id} is ${R[own]}, the item ${R[rar]}`);
          const six = (slot === 'body' ? c6 : h6).includes(id), name = ga.designName(it);
          if (six !== !!name) issues.push(`${slot} ${id}: name ${name}`);
          if (name) named.add(name);
        }
        if (rolled < 100) issues.push(`only ${rolled} ${R[rar]} ${slot} items rolled`);
      }
      const miss = [...c6.filter((i) => !seen.body.has(i)).map((i) => 'armor ' + i), ...h6.filter((i) => !seen.head.has(i)).map((i) => 'helm ' + i)];
      if (miss.length) issues.push('never rolled: ' + miss);
      if (!wiz && named.size !== 18) issues.push(named.size + ' names');
      // a Legendary helm that rolled a Mythic design before this set keeps it
      const oldMythic = designs.find((d) => d.set < 5 && d.rarity === 5);
      if (oldMythic) { const it = { type: 'gear', slot: 'head', rarity: 4, look: [oldMythic.id, 3, -1, 2] }; if (ga.itemLook(it, src)[0] !== oldMythic.id) issues.push('an old Legendary helm lost its look'); }
      let shot = null;
      if (!wiz) {
        const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 18 * 150; c.height = 3 * 290;
        x.fillStyle = '#3c403c'; x.fillRect(0, 0, c.width, c.height);
        for (let k = 0; k < 18; k++) for (let row = 0; row < 3; row++) {
          G.settings.hiResHero = row === 2;
          const b = { type: 'gear', slot: 'body', rarity: Math.floor(k / 3), look: [c6[k], row ? 0 : 1 + k * 3, -1, 2] }, h = { type: 'gear', slot: 'head', rarity: Math.floor(k / 3), look: [h6[k], row ? 0 : 1 + k * 3, -1, 2] };
          await ga.hiResReady(cls, b, row ? h : null);
          const im = ga.heroLook(cls, b, row ? h : null, null, new Map());
          x.imageSmoothingQuality = 'high'; x.drawImage(im, 512 * 0.13, 768 * 0.3, 512 * 0.74, 768 * 0.7, k * 150, row * 290, 150, 290 * 0.98);
        }
        G.settings.hiResHero = false;
        shot = c.toDataURL('image/png');
        const it = rollItem(80, { rarity: 5, slot: 'body' }); it.look = [c6[17], 0, 0, 2];
        if (tooltipHTML && !tooltipHTML(it, {}).includes(meta.armor.titles[c6[17]].slice(0, 6))) issues.push('the tooltip does not name the design');
      }
      return { issues, n: meta.armor.n, h: designs.length, shot, tip: !!tooltipHTML };
    }, cls);
    console.log(cls.padEnd(18), r.n, 'armors', r.h, 'helms', r.tip ? '' : '(no tooltip check)', r.issues.length ? [...new Set(r.issues)].slice(0, 6) : 'ok');
    if (r.issues.length) failed = true;
    if (r.shot) fs.writeFileSync(path.join(OUT_DIR, `collection06_${cls}.png`), Buffer.from(r.shot.split(',')[1], 'base64'));
  }
  report(errors, 20);
  await browser.close();
  if (failed) { console.log('FAIL'); process.exitCode = 1; }
})();

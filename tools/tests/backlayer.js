// What a hero wears on his back stays behind him, on every map: the signatures' back layers (the Dragon Knight's 3D
// wings, the Lancer's banner, the Dragoon's spears: game/signature.js SigBack, drawn in the hero's own slot of the sorted
// pass, render.js `behind`) are drawn just before the hero, and a Lancer's orbiting shields fall on the right side of him
// (far ones before, near ones after). A height map re-keys the sort by the tile stood on (gfx/terrain.js standKey), which
// once put the back layer in front of the hero at about half of the spots in a tile: he flickered under his own wings.
// Steps the hero over a grid of 64 spots inside a tile on flat and height-mapped maps and logs the draw order; shots
// backlayer_<class>_<biome>.png.
//   node tools/tests/backlayer.js [class:biome,...]   (e.g. dragon_knight:mountainside: the order is checked; the shot misses him in the 3D view)
const { openGame, report, OUT_DIR } = require('./harness');
const CASES = (process.argv[2] || 'lancer:castle,dragon_knight:castle,dragoon:overworld,lancer:catacombs,dragon_knight:overworld').split(',');
let bad = 0;
const fail = (m) => { console.log('FAIL ' + m); bad++; };

(async () => {
  const { browser, page, errors } = await openGame({ width: 900, height: 600 });
  try {
    for (const cs of CASES) {
      const [cls, biome] = cs.split(':');
      const r = await page.evaluate(async ([cls, biome]) => {
        const { G, game } = window.VELSCOUR;
        await game.newChar(cls, 'Back');
        document.querySelectorAll('.screen').forEach((s) => s.remove()); G.ui.modalCount = 0;
        const { BIOME_BY_ID } = await import('/src/data/biomes.js');
        G.godMode = true;
        await game.loadLevelArt(BIOME_BY_ID[biome]); game.buildDungeon(19, BIOME_BY_ID[biome]);
        await new Promise((r) => setTimeout(r, 1000));
        const p = G.player, w = G.world, out = { hgt: !!w.map.hgt, spots: 0, backAfter: 0, noBack: 0, shields: 0, shieldWrong: 0, bad: [] };
        for (const c of w.creatures) if (c.team === 'enemy') c.dead = true;
        const s = p.sig && p.sig.s;
        if (s) { if ('valor' in s) { s.valor = 80; s.busy = 99; } if ('heat' in s) { s.heat = 60; s.open = 1; } if ('n' in s) s.n = 8; }
        if (cls === 'lancer') { // a ring of Tower Shields round him
          const { SKILLS } = await import('/src/data/skills.js');
          const sk = Object.values(SKILLS).find((k) => k.classId === 'lancer' && k.name === 'Tower Shield');
          G.char.skills[sk.id] = 5; p.mana = 1e6; p.cooldowns = {}; p.tryUseSkill(sk.id, p.x + 1, p.y);
        }
        let log = [];
        const pd = p.draw; p.draw = function (ctx) { log.push('hero'); return pd.call(this, ctx); };
        const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
        const hx = Math.floor(p.x), hy = Math.floor(p.y);
        for (let i = 0; i < 64; i++) {
          const x = hx + 0.04 + (i % 8) * 0.12, y = hy + 0.04 + Math.floor(i / 8) * 0.12;
          if (!w.map.walkable(x, y)) continue;
          p.x = x; p.y = y; p.moving = false;
          await raf();
          const b = p._sigBack;
          if (b && !b.__log) { b.__log = 1; const d = b.draw; b.draw = function (ctx) { log.push('back'); return d.call(this, ctx); }; }
          for (const h of w.hazards) if (h.shieldVariant && h.src === p && !h.__log) {
            h.__log = 1; const ds = h.drawShield;
            h.drawShield = function (ctx, k) { const a = this.pos[k] && this.pos[k][2]; log.push(Math.cos(a) + Math.sin(a) < 0 ? 'far' : 'near'); return ds.call(this, ctx, k); };
          }
          log = []; await raf();
          const hi = log.indexOf('hero'); // the sorted pass draws him first (the see-through layer and the Castle's silhouette come after)
          if (hi < 0) continue;
          out.spots++;
          const bi = log.indexOf('back');
          if (bi < 0) out.noBack++;
          else if (bi > hi) { out.backAfter++; if (out.bad.length < 3) out.bad.push([+x.toFixed(2), +y.toFixed(2)]); }
          log.forEach((e, k) => { if (e === 'far' || e === 'near') { out.shields++; if (e === 'far' ? k > hi : k < hi) out.shieldWrong++; } });
        }
        p.draw = pd;
        if (w.map.walkable(hx + 0.8, hy + 0.75)) { p.x = hx + 0.8; p.y = hy + 0.75; } // the old worst case: the back layer drawn over him
        p.facing = 0.8;
        const { camera } = await import('/src/core/view.js'); camera.zoom = 2;
        return out;
      }, [cls, biome]);
      console.log(`${cls} in ${biome}${r.hgt ? ' (height map)' : ''}: ${r.spots} spots, back layer after him ${r.backAfter}, missing ${r.noBack}; shields ${r.shields}, wrong side ${r.shieldWrong}`);
      if (r.spots < 20) fail(`${cs}: only ${r.spots} spots checked`);
      if (r.backAfter) fail(`${cs}: the back layer was drawn over the hero at ${r.backAfter} spots, e.g. ${JSON.stringify(r.bad)}`);
      if (r.noBack > r.spots / 4) fail(`${cs}: the back layer was not drawn at ${r.noBack} spots`);
      if (r.shieldWrong) fail(`${cs}: ${r.shieldWrong} shields drawn on the wrong side of the hero`);
      if (cls === 'lancer' && !r.shields) fail(`${cs}: no shields drawn`);
      await page.waitForTimeout(1200);
      const at = await page.evaluate(async () => { const { G } = window.VELSCOUR, { camera } = await import('/src/core/view.js'); return camera.tileToScreen(G.player.x, G.player.y, G.player.z || 0); });
      const cx = Math.round(Math.min(750, Math.max(150, at[0] || 450))), cy = Math.round(Math.min(560, Math.max(260, at[1] || 400)));
      await page.screenshot({ path: `${OUT_DIR}/backlayer_${cls}_${biome}.png`, clip: { x: cx - 150, y: cy - 260, width: 300, height: 340 } });
    }
  } finally {
    report(errors); if (bad) process.exitCode = 1;
    console.log(bad ? `${bad} FAILED` : 'back layers OK');
    await browser.close();
  }
})();

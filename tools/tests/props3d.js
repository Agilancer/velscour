// The quest, event and boss-fight objects modelled in Blender (docs/PROPS_3D.md: tools/blender/props3d.py ->
// python tools/props3d.py -> assets/sprites/props3d/, drawn by src/gfx/props3d.js):
//  1. the index and every prop's image load; their layers fit the image; tinted ones tint
//  2. a line-up of every prop: unlit, lit (tinted props in two colours), broken, at game size and x2 (props3d_lineup.png)
//  3. in play: each wired object stands where the game puts it, drawn as its prop, not its old stand-in:
//     a dungeon shrine (and spent), Velscour's seals / Heart Shards / Bound Obelisks and the Soul Lanterns, a BOSS ROOM
//     Warding Crystal, the raid adds (Unstable Crystal, Frozen Corpse, Organ Pipe), a Reliquary, Votive Candles,
//     the dunes' relics, a Howling Cairn, a rift pylon (lit, then spent), a scenario rift (open, then sealed),
//     Commission relics, Nan Bramble's cauldron; a broken prop is left where one is killed
//   node tools/tests/props3d.js [noshots] [mobile]
// Shots: props3d_lineup.png, props3d_<scene>.png
const fs = require('fs'), path = require('path');
const { openGame, report, OUT_DIR } = require('./harness');
const SHOTS = !process.argv.includes('noshots'), MOBILE = process.argv.includes('mobile');

(async () => {
  const { browser, page, errors } = await openGame(MOBILE ? { width: 844, height: 390, mobile: true } : { width: 1280, height: 720 });
  const ok = (c, msg) => console.log(`  ${c ? 'ok  ' : 'FAIL'} ${msg}`) || (c || (process.exitCode = 1));
  const save = (name, url) => fs.writeFileSync(path.join(OUT_DIR, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  const vp = page.viewportSize();
  const shotAt = async (name, x, y, w = 560, h = 400, lift = 40) => {
    if (!SHOTS) return;
    const c = await page.evaluate(async ({ x, y }) => {
      const V = await import('/src/core/view.js'), cv = document.querySelector('canvas'), r = cv.getBoundingClientRect(), z = V.camera.zoom || 1, d = window.devicePixelRatio || 1;
      return { x: r.left + r.width / 2 + (V.isoX(x, y) - V.camera.x) * z * r.width / cv.width * d, y: r.top + r.height / 2 + (V.isoY(x, y) - V.camera.y) * z * r.height / cv.height * d };
    }, { x, y });
    const cw = Math.min(vp.width, w), ch = Math.min(vp.height, h);
    const clip = { x: Math.max(0, Math.min(vp.width - cw, c.x - cw / 2)), y: Math.max(0, Math.min(vp.height - ch, c.y - lift - ch / 2)), width: cw, height: ch };
    await page.screenshot({ path: `${OUT_DIR}/props3d_${name}.png`, clip });
  };
  const wait = (ms) => page.waitForTimeout(ms);
  try {
    // 1. the art
    const art = await page.evaluate(async () => {
      const P = await import('/src/gfx/props3d.js');
      const idx = await (await fetch('assets/sprites/props3d.json')).json(), ids = Object.keys(idx);
      P.preloadProps3D(ids);
      const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d');
      for (let i = 0; i < 200; i++) { if (ids.every((id) => P.drawProp3D(g, id, 4, 4))) break; await new Promise((r) => setTimeout(r, 50)); }
      const bad = [];
      for (const id of ids) {
        const m = idx[id], im = new Image(); im.src = `assets/sprites/props3d/${id}.webp`; await im.decode();
        const fits = (r) => r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= im.width && r[1] + r[3] <= im.height;
        if (!Object.values(m.rects).every(fits)) bad.push(id + ' rects');
        if (m.spin && !m.spin.base.concat(m.spin.glow).every(([x, y]) => fits([x, y, ...m.spin.size]))) bad.push(id + ' spin');
        if (!P.drawProp3D(g, id, 4, 4)) bad.push(id + ' draw');
      }
      return { n: ids.length, ids, bad, tinted: ids.filter((id) => idx[id].tint).length, broken: ids.filter((id) => idx[id].rects.broken).length, spin: ids.filter((id) => idx[id].spin).length };
    });
    ok(art.n >= 35, `${art.n} props in the index (${art.tinted} tinted, ${art.broken} with a broken state, ${art.spin} with a turning part)`);
    ok(!art.bad.length, `every prop loads and its layers fit its image${art.bad.length ? ': ' + art.bad.join(', ') : ''}`);

    // 2. the line-up
    if (SHOTS) {
      const url = await page.evaluate(async (ids) => {
        const P = await import('/src/gfx/props3d.js'), { G } = window.VELSCOUR;
        const cols = 6, cw = 190, ch = 190, rows = Math.ceil(ids.length / 2);
        const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * ch; const g = c.getContext('2d');
        g.fillStyle = '#211d1b'; g.fillRect(0, 0, c.width, c.height);
        g.font = '12px monospace';
        ids.forEach((id, i) => {
          const m = P.prop3DMeta(id), r = Math.floor(i / 2), c0 = (i % 2) * 3;
          const st = [{ lit: 0 }, { lit: 1, color: m.tint ? '#b050ff' : undefined }, m.rects.broken ? { broken: 1, lit: 0.4, color: m.tint ? '#b050ff' : undefined } : { lit: 1, color: m.tint ? '#60e0ff' : undefined }];
          st.forEach((o, j) => {
            const x = (c0 + j) * cw + cw / 2, y = r * ch + ch - 22;
            g.fillStyle = (c0 + j + r) % 2 ? '#2a2522' : '#262120'; g.fillRect((c0 + j) * cw, r * ch, cw, ch);
            const sc = Math.min(1.6, 150 / Math.max(m.size[1] / m.S, m.size[0] / m.S));
            P.drawProp3D(g, id, x, y, { ...o, scale: sc, spin: 0.15, bob: 0 });
            if (j === 0) { g.fillStyle = '#e8d8b0'; g.fillText(id, (c0 + j) * cw + 4, r * ch + 14); }
          });
        });
        return c.toDataURL();
      }, art.ids);
      save('props3d_lineup', url);
    }

    // 3. in play
    await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      await game.newChar('paladin', 'Propwright');
      document.querySelectorAll('.screen').forEach((s) => s.remove()); G.ui.modalCount = 0;
      G.godMode = true;
    });
    // a dungeon: open floor, a shrine, prop monsters of every kind round the hero
    const play = await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      const { BIOME_BY_ID } = await import('/src/data/biomes.js'), H = await import('/src/game/happenings.js'), M = await import('/src/game/monster.js');
      game.buildDungeon(8, BIOME_BY_ID.catacombs);
      await new Promise((r) => setTimeout(r, 500));
      const p = G.player, w = G.world;
      for (const c of w.creatures) if (c.team === 'enemy') c.dead = true;
      w.happen.impT = undefined; w.happen.challengeAt = undefined;
      w.chests = w.chests.filter((c) => !c.shrine);
      let spot = null;
      for (let R = 5; R >= 2 && !spot; R--) for (let t = 0; t < 4000 && !spot; t++) { const x = 8 + Math.random() * (w.map.w - 16), y = 8 + Math.random() * (w.map.h - 16); let f = true; for (let dx = -R; dx <= R && f; dx++) for (let dy = -R; dy <= R && f; dy++) f = w.map.walkable(x + dx, y + dy); if (f) spot = [x, y]; }
      if (spot) { p.x = spot[0]; p.y = spot[1]; }
      H.addShrine(w, [p.x + 1.6, p.y - 1.6], 'wisdom');
      H.addShrine(w, [p.x - 1.6, p.y + 1.6], 'wrath');
      window.__shrines = w.chests.filter((c) => c.shrine);
      return { spot: !!spot, shrines: window.__shrines.length, x: p.x, y: p.y };
    });
    ok(play.spot && play.shrines === 2, 'a dungeon with two shrines by the hero');
    await wait(1200);
    await shotAt('shrines', play.x, play.y, 520, 360);
    const spent = await page.evaluate(async () => { const s = window.__shrines[0]; s.use(); await new Promise((r) => setTimeout(r, 1800)); return s.opened && s._lit < 0.2; });
    ok(spent, 'a used shrine gutters out (its glow fades, its crystal sinks)');
    await shotAt('shrine_spent', play.x, play.y, 520, 360);

    // prop monsters: every kind the game makes, as the game makes them where it can
    const mons = await page.evaluate(async () => {
      const { G } = window.VELSCOUR, M = await import('/src/game/monster.js'), w = G.world, p = G.player;
      for (const c of w.chests) if (c.shrine) c.x += 99;   // out of the way
      const kinds = [['velscour_seal', '#b080ff'], ['heart_shard', '#ff3050'], ['bound_obelisk', '#d0d0d0'], ['ward_crystal', '#ff6a30'], ['frozen_corpse', '#a0e0ff', 0.8], ['organ_pipe', null, 0.7],
        ['reliquary', '#fff0b0', 0.9], ['votive_candles', null, 0.75], ['singing_obelisk', '#ffd070', 0.8], ['scarab_egg_sac', null, 0.95], ['canopic_jar', '#60c0ff', 0.85], ['howling_cairn', '#a0e0ff']];
      const out = [];
      kinds.forEach(([id, col, sc], i) => {
        const a = (i / kinds.length) * Math.PI * 2, [x, y] = w.map.nudge(p.x + Math.cos(a) * 3.2, p.y + Math.sin(a) * 3.2, 0.45);
        const m = M.makeMonster(w, 'golem', w.biome, 10, 'champion', x, y, 0, { art: 'va_crystal' });
        m.static = true; m.speed = 0; m.awake = false; m.dmg = 0; m.xp = 0; m.noLoot = true; m.wardTick = () => { m.moving = false; };
        m.prop3d = id; m.prop3dColor = col; m.prop3dScale = sc || 1; m.name = id;
        w.add(m); out.push(m);
      });
      window.__mons = out;
      return out.length;
    });
    await wait(1500);
    const drawn = await page.evaluate(() => window.__mons.map((m) => [m.prop3d, !!m._propDims, Math.round(m.screenTop || 0)]));
    ok(drawn.every((d) => d[1]), `every prop monster is drawn as its prop (${drawn.filter((d) => d[1]).length}/${drawn.length})`);
    await shotAt('monsters', play.x, play.y, 900, 560, 30);
    // struck and broken: a flash, then the broken prop left as its corpse
    const broke = await page.evaluate(async () => {
      const { G } = window.VELSCOUR, C = await import('/src/game/combat.js'), w = G.world, p = G.player;
      const ms = window.__mons.filter((m) => ['velscour_seal', 'bound_obelisk', 'frozen_corpse', 'singing_obelisk', 'canopic_jar', 'howling_cairn'].includes(m.prop3d));
      for (const m of ms) { m.hp = 1; C.hit(p, m, Math.min(m.maxHp * 0.3, 50), 'phys', { force: true, crit: false }); }
      await new Promise((r) => setTimeout(r, 700));
      return { dead: ms.filter((m) => m.dead).length, n: ms.length, corpses: w.corpses.filter((c) => c.prop3d).length };
    });
    ok(broke.dead === broke.n && broke.corpses >= broke.n - 1, `killed objects leave their broken prop (${broke.corpses} of ${broke.n})`);
    await shotAt('broken', play.x, play.y, 900, 560, 30);

    // a rift pylon (a chest with a draw) lit, then spent; a scenario rift open then sealed; commission relics; the cauldron prop
    const misc = await page.evaluate(async () => {
      const { G } = window.VELSCOUR, w = G.world, p = G.player;
      for (const m of window.__mons) m.dead = true;
      w.corpses.length = 0; w.loot.length = 0;
      const P = await import('/src/gfx/props3d.js');
      // the pylon as game.js makes it (its draw, its use)
      const pyl = { x: p.x + 2, y: p.y - 1, opened: false, reach: 1.5, dot: '#40c0ff', pylon: true, label: 'Conduit Pylon',
        draw(ctx, sx, sy) { this._lit = this._lit === undefined ? 1 : this._lit + ((this.opened ? 0 : 1) - this._lit) * Math.min(1, (G.dt || 0) * 1.5);
          if (!P.drawProp3D(ctx, 'pylon', sx, sy, { color: '#40c0ff', lit: this._lit, halo: this._lit, sink: (1 - this._lit) * 5 })) return false; } };
      w.chests.push(pyl);
      const S = await import('/src/game/scenarios.js');
      const rift = { x: p.x - 2.2, y: p.y + 0.4, opened: false, reach: 1.5, label: 'Seal the rift', prop3d: 'rift_tear',
        draw(ctx, sx, sy) { this._b = (this._b || 0) + ((this.opened ? 1 : 0) - (this._b || 0)) * Math.min(1, (G.dt || 0) * 2.5); return P.drawProp3D(ctx, 'rift_tear', sx, sy, { color: '#b070ff', broken: this._b, halo: 1 - this._b }) ? undefined : false; } };
      w.chests.push(rift);
      for (const [id, dx, dy] of [['relic_bell', 1.2, 2.2], ['relic_tome', 2.4, 1.4], ['relic_geode', -0.4, 2.6], ['relic_banner', 3.0, 0.2], ['relic_shield', -1.6, -1.6], ['relic_coffer', 0.2, -2.4], ['relic_wheel', -2.6, -0.8], ['relic_seal', 1.4, -2.6]])
        w.chests.push({ x: p.x + dx, y: p.y + dy, opened: false, reach: 1, label: id, draw(ctx, sx, sy) { return P.drawProp3D(ctx, id, sx, sy, { color: '#8fe0ff', scale: 1.15, halo: 0.6 }) ? undefined : false; } });
      w.props.push({ x: p.x - 1.2, y: p.y + 2.6, kind: 'campfire', light: 3.5, prop3d: 'cauldron', prop3dLit: 0.9 });
      window.__pyl = pyl; window.__rift = rift;
      return true;
    });
    await wait(1500);
    await shotAt('objects', play.x, play.y, 760, 480, 20);
    await page.evaluate(() => { window.__pyl.opened = true; window.__rift.opened = true; });
    await wait(2000);
    await shotAt('objects_done', play.x, play.y, 760, 480, 20);

    // Velscour's arena: the Soul Lanterns stand there (they were never drawn before)
    const vel = await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      game.enterTown(); await new Promise((r) => setTimeout(r, 800));
      await game.finalBoss();
      await new Promise((r) => setTimeout(r, 1500));
      const w = G.world, lan = w.hazards.filter((h) => h.depth !== undefined && h.draw && h.lit !== undefined);
      return { velscour: !!w.velscour, lanterns: lan.length, at: lan[0] ? [lan[0].x, lan[0].y] : null };
    });
    ok(vel.velscour && vel.lanterns === 2, `Velscour's arena has its two Soul Lanterns (${vel.lanterns})`);
    if (vel.at) { await page.evaluate(([x, y]) => { const p = window.VELSCOUR.G.player; p.x = x + 1.8; p.y = y - 1.2; }, vel.at); await wait(1200); await shotAt('soul_lantern', vel.at[0], vel.at[1], 420, 320, 50); }
  } catch (e) {
    console.log('  FAIL', e.message); process.exitCode = 1;
  }
  report(errors);
  await browser.close();
})();

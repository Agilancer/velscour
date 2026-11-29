// Game flow: characters, town, dungeon depths, death, victory.
import { drawProp3D } from '../gfx/props3d.js';
import { G } from '../state.js';
import { riftgateSpot } from '../gfx/riftgate.js';
import { input } from '../core/input.js';
import { camera } from '../core/view.js';
import { sfx, playMusic, stopMusic, setAmbience, stopAmbience, footsteps } from '../core/audio.js';
import { rand, pick, randi, escapeHtml, dist, dist2, RNG, makeCanvas, fmtInt, swapKey, hexToRgb, clamp, shuffle } from '../core/util.js';
import { biomeTileSet, loadBiomeArt, mixedTileSet, keepTileSets } from '../core/assets.js';
import { loadArtFor, enemyImage, markArtCaches, trimArtCaches } from '../core/enemyart.js';
import { loadClassArt } from '../core/classart.js';
import { preloadSkillSheets } from '../ui/icons.js';
import { loadGearArt } from '../core/gearart.js';
import { loadHeld } from '../gfx/heldart.js';
import { preloadBarFx } from '../gfx/artfx.js';
import { SKILLS } from '../data/skills.js';
import { setClassItems, setRingContext, SEAL_GAP } from '../data/items.js';
import { BREACH_BIOME, BREACH_WALLS } from '../data/biomes.js';
import { BIOMES, BETA_BIOMES, BIOME_BY_ID, TOWN_BIOME, ACT2_TOWN_BIOME, drawBiome, biomeChoices, takeBiome, mixPartner, recordBiomeVisit } from '../data/biomes.js';
import { CLASSES } from '../data/classes.js';
import { generateDungeon, isRaidDepth } from '../world/dungeon.js';
import { FINAL_DEPTH, depthLevel, blockStart, isSuperbossDepth, superbossForDepth, getActForDepth, ACTS } from '../data/depth.js';
import { addDefiance, clearDefiance, defianceText, tickBlessing } from './defiance.js';
import { setupHappenings, announceHappenings, happeningsTick, townHappening, townTick, recordDepth, markNemesis, OMENS, rollOmen, anyOmen, omenable } from './happenings.js';
import { greedOf, greedPacks, greedWorld, greedCleared, greedDeath } from './greed.js';
import { spectateTick } from './spectate.js';
import { toggleSmite, getUltimate, executeUltimate } from './smite.js';
import { hearthTick, useHearth, hearthPortalActive, closeHearthPortals, getActiveHearth, returnFromHearth } from './hearth.js';
import { generateTown, makeTownTiles, rollTownWeather } from '../world/town.js';
import { generateAct2Town, makeAct2TownTiles, ACT2_TOWN_NAME } from '../world/act2town.js';
import { generateOverworld } from '../world/overworld.js';
import { createOverworldScenario } from './overworld.js';
import { addWanderers } from './wanderers.js';
import { createSeaOfSandScenario } from './seaofsand.js';
import { loadSeaOfSandPack, releaseSeaOfSandPack } from '../gfx/seaofsand.js';
import { createDarkForestRun } from './darkforest.js';
import { generateDarkForest } from '../world/darkforest.js';
import { loadDarkForestTrees } from '../gfx/darkforest.js';
import { generateBreach } from '../world/breach.js';
import { createBreachRun, chestAt, breachMonster } from './breach.js';
import { breachDepth, breachLevel, BREACH_ART, BREACH_ARCHS, wyrmVariant, breachCycle, MAX_BREACH_FLOOR } from '../data/breach.js';
import { useAlpine } from './alpine.js';
import { castle3dTick } from './castle3d.js';
import { useTerrain, terrainOf } from '../gfx/terrain.js';
import { generateTower } from '../world/tower.js';
import { createTowerRun, useTower } from './tower.js';
import { loadTower3D, tower3dReady } from '../gfx/tower3d.js';
import { generateCaverns, CAVE_VARIANTS } from '../world/caverns.js';
import { createCaveRun, useCaverns } from './caverns.js';
import { loadCave3D, cave3dReady } from '../gfx/cave3d.js';
import { generateDunes } from '../world/dunes.js';
import { createDuneRun, useDunes } from './dunes.js';
import { loadDunes3D, dunes3dReady } from '../gfx/dunes3d.js';
import { DUNE_VARIANTS } from '../data/dunes.js';
import { loadCastlePack, releaseCastlePack } from '../gfx/castle.js';
import { loadCastle3D, releaseCastle3D, loadBaked, castle3dState, warmBaked } from '../gfx/castle3dart.js';
import { CASTLE_VARIANTS } from '../data/castles.js';
import { addCastleStory } from './castlestory.js';
import { generateSkyship } from '../world/skyship.js';
import { warmSky } from '../gfx/skyship.js';
import { createSkyBattle } from './skybattle.js';
import { SKY_ALL } from '../data/skybattle.js';
import { generateSeaship } from '../world/seaship.js';
import { createSeaBattle, useSea, pickSeaVariant } from './seabattle.js';
import { loadFleet, sea3dReady } from '../gfx/seabattle3d.js';
import { SEA_VARIANTS } from '../data/seabattle.js';
import { TOWNSFOLK } from '../data/townsfolk.js';
const TOWNSFOLK_KNIGHTS = TOWNSFOLK.filter((q) => q.knight).map((q) => q.spriteId);
import { Cine, CINE_FAST } from './cinema.js';
import { lights, updateVfx } from '../gfx/vfx.js';
import { World } from './world.js';
import { climbDied } from './climb.js';
import { act3Destinations, setupBellmourn, enterPhobos as phEnterPhobos, enterCastleFloor as phEnterCastle, questTick as phQuestTick, phobosState, clearFlight } from './phobos.js';
import { Player } from './player.js';
import { makeMonster, makeElite, Monster } from './monster.js';
import { clearRims } from './creature.js';
import { applyTrait, rollTrait, ambushTick, madnessTick, unleashMadness, enter } from './mayhem.js';
import { hit, kill } from './combat.js';
import { makeRaidBoss, RAID_BOSSES } from './raid.js';
import { dropChest, GroundItem } from './loot.js';
import { fpWanted, fpRelease } from '../gfx/firstperson.js';
import { renderWorld, renderFirstPerson, drawMinimap, preloadTownSheets, releaseTownSheets, propReach } from './render.js';
import { controls } from './controls.js';
import { Auto } from './autoplay.js';
import { writeSave, newCharData, migrate } from './save.js';
import { grantDeathGift, grantFearPhobos, DEATH_PHRASE, FEAR_PHRASE } from './deathgift.js';
import { clearVfx, floatText, sparkle, addEffect, Ring, addLight } from '../gfx/vfx.js';
import { Meter } from './dpsmeter.js';
import { UI } from '../ui/ui.js';
import { HUD } from '../ui/hud.js';
import { TouchUI } from '../ui/touch.js';
import { Vendor } from '../ui/vendor.js';
import { Stash } from '../ui/stash.js';
import { JewelBox } from '../ui/jewelbox.js';
import { startTownLife } from './townlife.js';
import { toggleInventory, toggleCharacter } from '../ui/inventory.js';
import { toggleTree, toggleBook } from '../ui/skills.js';
import { toggleTalents } from '../ui/talents.js';
import { toggleQuest } from '../ui/quest.js';
import { setupVelscour } from './velscour.js';
import { loadVelscourThrone } from '../gfx/velscourthrone.js';
import { offerCommissions, setupCommissions, commissionClear, wantedBiomes, LINE_BY_ID, commState } from './commissions.js';
import { titleScreen, hide as hideScreen, deathScreen, victoryScreen, pauseMenu, helpDialog } from '../ui/screens.js';
import { LoadingScreen } from '../ui/loading.js';
// the Endgame (docs/ENDGAME.md): Heresies, Abyssal Rifts, Velscour Unbound, Infernal Marks
import { endgameUnlocked, unlockEndgame, endgame, adoptEndgame } from './endgame.js';
import { heresySpawns, heresyWorld, heresyBegin, heresyTick, heresiesOf, heresyRank, worldRank, MARKS_RANK } from './heresies.js';
import { createRiftRun, riftTick, riftOpen, riftDepth, riftLevel, fmtTime, riftLeave, activatePylon, riftDeathPenalty, RIFT_QUOTA, RIFT_DENSITY } from './rifts.js';
import { PYLONS } from '../data/rifts.js';
import { unboundReady, spendKeys, keysOf, canEnterUnbound, spendUnboundKey, unboundWaypoints, MAX_UNBOUND_DEPTH, isUnboundCheckpointFloor, unboundDepth } from './unbound.js';
import { grantMarks, saveMarkXp } from './marks.js';
import { Heresies } from '../ui/heresies.js';
import { Rifts } from '../ui/rifts.js';
import { Marks } from '../ui/marks.js';
import { MacrosUI } from '../ui/macros.js';
import { REGIONS, regionOf, parseRegionWord, regionNeeds, rollRegionVariant } from './regions.js';
import './regions/index.js';
import { Macros } from './macros.js';
import { buildKeep, keepArrive, KEEP_BIOME } from './keepgame.js';
import { warmKeepHeroes } from './keepfolk.js';
import { keepgateSpot } from '../gfx/keepgate.js';
import { keepClear, keepDeath, keepState } from './keep.js';
import { releaseKeepArt, KEEP_DIR } from '../gfx/keepart.js';
import { KEEP_NAME } from '../data/keep.js';

const PICK_WAIT = 8; // seconds auto-play gives the player to choose a portal down (portalChoice)

const STEP_SURFACE = { sunken: 'water', plague: 'water', sewers: 'water', serpent: 'water', library: 'wood', gilded: 'wood', sea_of_sand:'sand', dark_forest:'wood', skyship:'wood', pirate_seas:'wood' };   // footstep sounds; default stone

const VELSCOUR_TAUNT_STARTS = [
  'WHY ARE YOU TRYING TO CONTACT VELSCOUR', 'WHAT MADE YOU THINK VELSCOUR WANTS TO HEAR FROM YOU',
  'DID YOU REALLY EXPECT VELSCOUR TO ANSWER', 'WHO TOLD YOU VELSCOUR TAKES MESSAGES',
  'IS THIS HOW YOU PLAN TO CHALLENGE VELSCOUR', 'DO YOU HAVE A DEATH WISH OR JUST POOR MANNERS',
  'WHY SUMMON A DEMON LORD WHEN YOU CAN BOTHER ANYONE ELSE', 'DID THE GRAVEYARD RECOMMEND THIS CONTACT METHOD',
  'ARE YOU LOST OR JUST COMMITTED TO MAKING THINGS WORSE', 'WHAT PART OF DOOM DID YOU MISTAKE FOR CUSTOMER SERVICE',
  'DID YOU BRING A MESSAGE OR JUST YOUR LAST WORDS', 'WHY IS YOUR FIRST IDEA ALWAYS THE MOST CURSED ONE',
  'DO YOU THINK HELL HAS A RECEPTION DESK', 'HOW MANY BAD DECISIONS FIT IN ONE SHORT MESSAGE',
  'ARE YOU TRYING TO NEGOTIATE WITH THE END OF YOU', 'DID YOUR COMMON SENSE DIE BEFORE YOU GOT HERE',
  'WHAT COULD POSSIBLY GO WRONG THIS TIME', 'WHY ASK THE ABYSS TO NOTICE YOU',
  'IS THIS BRAVERY OR A VERY SPECIFIC KIND OF STUPID', 'DID YOU THINK THE DEMON LORD WAS BETWEEN APPOINTMENTS',
];
const VELSCOUR_TAUNT_ENDS = [
  'He is busy polishing the thing that will end your adventure.', 'The abyss has a strict no refunds policy.',
  'Your courage is adorable. Your odds are not.', 'Hell called; it said to stop making it awkward.',
  'Please leave a message after the screaming.', 'The last visitor left as a cautionary stain.',
  'He read your aura and marked it spam.', 'Your odds are somewhere beneath the floor.',
  'This conversation may be recorded for the inquest.', 'Even the skeletons are embarrassed for you.',
  'The waiting room is just a pit with better lighting.', 'He is currently unavailable for mortal nonsense.',
  'Your bravery has been forwarded to the nearest grave.', 'The reply window is sealed until the heat death of hope.',
  'A single black candle is being lit in your honor.', 'The demons drew lots. Nobody wanted to answer.',
  'You have reached the bottom of the bad idea barrel.', 'Please hold. Eternity is estimated at eternity.',
  'Your message will be delivered by a very nervous imp.', 'There is no safe word in the terms of service.',
  'Somewhere, a lich just sighed at your decision.', 'The abyss knows your name and still declined.',
  'This is why the dead keep their phones on silent.', 'Try again when your survival instinct returns.',
  'Your next of kin may appreciate the initiative.',
];
const VELSCOUR_TAUNTS = VELSCOUR_TAUNT_STARTS.flatMap((start) => VELSCOUR_TAUNT_ENDS.map((end) => `${start}? ${end}`));

let townCache = null, townTiles = null;
let bellCache = null;
let act2TownCache = null, act2TownTiles = null;
let saveT = 0;
let automapCanvas = null;

// Build the level's monster sprites (palette swap, hit flash, corpse shade) behind the loading screen: each swap reads
// pixels back from the GPU, and doing that on a monster's first hit or death stalled the frame (worst on phones).
// Yields every ~40 ms so the loading screen keeps painting (not while hidden: a hidden page's chained timers can wait a minute).
async function warmLevelArt(w) {
  const seen = new Set();
  if (w.map.hgt) terrainOf(w.map); // a height map's draw order and occluders (the Castle's 100k columns): behind the loading screen, not the first frame
  warmSky(w); // the Sky Battle's clouds
  if (w.seaState && w.seaState.warm) w.seaState.warm(); // the Pirate Seas' Lampwardens (recoloured townsfolk sheets)
  if (w.map.c3struct || w.sky) warmBaked(G.ctx); // the baked 3D pages (the Castle's masonry, the airships)
  let t = performance.now();
  markArtCaches();
  for (const c of w.creatures) {
    if (!c.art || G.world !== w) continue;
    const k = c.art + '|' + swapKey(c.swap);
    if (seen.has(k)) continue;
    seen.add(k);
    if (enemyImage(c.art, c.swap)) { enemyImage(c.art, c.swap, 'flash'); enemyImage(c.art, c.swap, 'dark'); }
    if (performance.now() - t > 40 && !document.hidden) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
  }
  // and the looks the level has chosen for what arrives later (waves, ambushes, summons), so their first frame
  // doesn't build them
  for (const l of (w.looks && w.looks.all ? w.looks.all() : [])) {
    if (!l || !l.art || G.world !== w) continue;
    const k = l.art + '|' + swapKey(l.swap);
    if (seen.has(k)) continue;
    seen.add(k);
    if (enemyImage(l.art, l.swap)) { enemyImage(l.art, l.swap, 'flash'); enemyImage(l.art, l.swap, 'dark'); }
    if (performance.now() - t > 40 && !document.hidden) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
  }
  // what earlier levels built and this one never asked for goes (a long run carried every level's sprites)
  if (G.world === w) { trimArtCaches(); clearRims(); }
}

// Let go of the art the level being built doesn't use: the Castle (~120 MB decoded) and Sea of Sand packs,
// townsfolk sheets. Called by the level-entry flows once the new level's art is in (never on the way through town:
// a hero going back to the same biome keeps its pack); buildDungeon alone keeps everything, for tests and tools.
// A run through many biomes kept all of it, plus every level's monster sprites, rims and silhouettes (~590 MB of
// images and canvases after 30 levels, ~290 MB now). Everything reloads from the HTTP cache when needed.
// (The painted biome packs stay: there are only a few, and fetching one again decoded a second copy while the
// browser still held the first, which cost more renderer memory than it saved.)
function releaseLevelArt(biome) {
  if (biome?.id !== 'castle' && !regionOf(biome)?.castleArt) releaseCastlePack(); // (a region drawn with its masonry keeps it)
  if (biome?.id !== 'castle' && biome?.id !== 'skyship') releaseCastle3D();
  releaseKeepArt(); // Tessariel's Keep's decor, and its hold on the baked hall (left by the Waygate)
  if (biome?.id !== 'sea_of_sand') releaseSeaOfSandPack(); // loadArtFor fetches it again for ss_ monsters elsewhere
  if (!biome?.overworld && biome?.id !== 'town') releaseTownSheets();
}

let hudCine = false;
/** A world during a cut scene: the scene's actors (leaps, scripted walks), townsfolk, effects and the director move;
 * nobody fights and nobody takes input. */
function cineTick(w, dt) {
  w.time += dt;
  lights.length = 0;
  for (const c of w.creatures) if (c.entering && !c.dead) c.update(dt);
  for (const n of w.npcs) n.update && n.update(dt);
  if (w.overworldScenario) w.overworldScenario.update(dt);
  updateVfx(dt, w);
}

export const game = {
  // ------------------------------------------------------------ characters
  // async: the class's art pack (if it has one) loads first, because it names the class's catalog items
  async newChar(classId, name) {
    await this.loadClassPack(classId);
    const c = newCharData(classId, name);
    this.startChar(c, true);
  },
  async loadChar(c) {
    await this.loadClassPack(c.classId, c);
    this.startChar(migrate(c), false);
  },
  async loadClassPack(classId, char = null) {
    let shown = false;
    const slow = setTimeout(() => {
      shown = true;
      LoadingScreen.show({
        title: 'VELSCOUR',
        subtitle: 'Awakening Hero',
        text: 'Summoning class regalia…',
        progress: 35,
      });
    }, 250);
    const [meta] = await Promise.all([loadClassArt(classId), loadGearArt(classId), loadHeld(classId, char), preloadSkillSheets(classId)]);
    clearTimeout(slow);
    if (shown) {
      LoadingScreen.setProgress(100, 'Hero ready');
      await LoadingScreen.hide();
    }
    setClassItems(classId, meta);
  },

  startChar(c, fresh) {
    Macros.reset();
    hideScreen();
    if (Auto.on) Auto.toggle(false);
    G.char = c;
    preloadSkillSheets(c.classId);
    setRingContext(c.classId, c.skills);
    const p = new Player(c);
    G.player = p;
    p.applyGrants();
    if (!c.bar[0]) c.bar[0] = `${c.classId}.0.0`;
    p.recompute();
    p.hp = p.maxHp; p.mana = p.maxMana;
    G.mode = 'game';
    HUD.show(true);
    if (G.touch) TouchUI.show(true);
    UI.refresh();
    Vendor.restock();
    if (c?.lastTown === 'act3' && c.phobos?.bell) this.enterBellmourn(); else this.enterTown();
    if (fresh) {
      setTimeout(() => {
        if (G.world && G.world.kind !== 'town') return;   // (a test or the skull has already taken the hero elsewhere)
        UI.centerMsg('HERRINGTON HOLLOW', 'The last town above the abyss', 3.5);
        UI.log(`Welcome, ${escapeHtml(c.name)}. Visit the vendors, then step into the <b style="color:#ff8050">portal</b> at the edge of town.`, '#ffe2a0');
        UI.log('You have <b>1 skill point</b> — open the Skill Tree (K) to learn your first ability.', '#ffd860');
        if (!G.touch) UI.log('Left-click to move/attack, right-click, ` 1–9 0 - = for skills, Z X R V for potions, C for character, I for backpack, Q for the quest log.');
        else UI.log('Left thumb moves, tap to attack, skill buttons on the right.');
      }, 400);
    }
    this.autosave();
  },

  autosave() {
    if (!G.char) return;
    writeSave(G.char);
    saveMarkXp();   // XP towards the next Infernal Mark (game/marks.js)
    saveT = 0;
  },

  quitToTitle() {
    if (Auto.on) Auto.toggle(false);
    this.autosave();
    UI.closeAll();
    G.world = null; G.player = null; G.char = null;
    setClassItems(null);
    HUD.show(false); TouchUI.show(false);
    G.mode = 'title';
    clearVfx();
    stopMusic(); stopAmbience();
    titleScreen();
  },

  // ------------------------------------------------------------ worlds
  carrySummons(oldWorld) {
    if (!oldWorld) return [];
    return oldWorld.creatures.filter((c) => c.summon && !c.dead && !c.life && c.owner === G.player && !c.static);
  },

  setWorld(world, start, oldWorld) {
    const p = G.player;
    if (oldWorld && oldWorld.rift && oldWorld !== world) riftLeave(oldWorld); // walking out of an unfinished rift is a fail
    const keep = this.carrySummons(oldWorld);
    clearVfx();
    UI.closeAll();
    p.x = start[0]; p.y = start[1]; p.z = 0;
    p.channel = null; p.path = null; p.moveTarget = null; p.attackTarget = null; p.interact = null; p.lootTarget = null;
    p.status = {}; p.dead = false; p.kbx = p.kby = 0; p.castLock = 0;
    world.player = p;
    world.add(p);
    for (const s of keep) {
      const [x, y] = world.map.randomNear(p.x, p.y, 1.5);
      s.x = x; s.y = y; s.world = world; s.aggro = null; s.foe = null; s.nav = null; s.fol = null;
      world.add(s);
    }
    G.world = world;
    if (typeof document !== 'undefined') document.body.classList.toggle('in-keep', !!world.keep); // no Velscour's skull in Tessariel's hall (T never near V)
    p.recompute(); // the Heresies in force read the level the hero stands in (game/heresies.js)
    Cine.abort(); // a cut scene belongs to the world it played in
    useTerrain(world.map); // a height map lifts the ground plane (gfx/terrain.js); flat maps clear it
    useTower(world); // the Serpentine Tower lays the grid onto its spiral stair (game/tower.js)
    useCaverns(world); // the Depth's Edge Caverns lift everything onto their smooth height field (game/caverns.js)
    useDunes(world); // so do the Sea of Sand's dunes and pyramids (game/dunes.js)
    useAlpine(world); // and the mountains: the Mountainside and the Snowy Summit (game/alpine.js)
    useSea(world); // the Pirate Seas' three.js scene goes when the hero leaves the Dawnwake (game/seabattle.js)
    camera.computeZoom();
    camera.follow(p.x, p.y, 0, true);
    world.map.reveal(p.x, p.y, 12);
    world.map.stepMask(); // the steps every path search reads (map.js), worked out here rather than mid fight
    propReach(world); // and the props' culling box (render.js), once the ground's heights are set
    preloadBarFx(p, SKILLS);
  },

  enterTown() {
    const old = G.world;
    const c = G.char;
    if (c) {
      const highest = Math.max(1, c.depth || 1, this.maxPortalFloor(c));
      c.depth = Math.max(c.depth || 1, highest);
      if (highest > 1) {
        c.cleared[highest - 1] = true;
        c.deepest = Math.max(c.deepest || 0, highest - 1);
      }
      this.autosave();
    }
    const tileset = biomeTileSet(TOWN_BIOME);
    if (old && old.keep) { releaseCastle3D(); releaseKeepArt(); } // the keep's baked hall (~50 MB decoded): it reloads from the cache
    keepTileSets(null); // the last dungeon's recoloured set: rebuilt behind the loading screen if we go back
    if (!townTiles) townTiles = makeTownTiles();
    // every hero has a town of their own: the layout is rolled from c.townSeed
    if (!townCache || townCache.seed !== c.townSeed) townCache = generateTown(tileset, c.townSeed);
    const t = townCache;
    t.map.seen.fill(0);
    const world = new World('town', { map: t.map, tileset, biome: TOWN_BIOME, depth: 0, townTiles, buildings: t.buildings, props: t.props, wallHangings: t.wallHangings });
    world.raining = rollTownWeather();
    world.npcs = t.npcs.map((n) => ({ vendor: n.vendor, x: n.x, y: n.y, reach: 1.8, flip: n.flip, aura: n.aura, auraCol: n.auraCol, use: () => Vendor.open(n.vendor.id) }));
    // the storage chest, beside the well
    {
      let [x, y] = [t.start[0] + 1.5, t.start[1] - 0.5];
      if (!t.map.walkable(x, y)) [x, y] = t.map.randomNear(t.start[0], t.start[1], 2.5);
      world.npcs.push({ stash: true, name: 'Storage Chest', x, y, reach: 1.6, flip: false, use: () => Stash.open() });
      // the Reliquary, the vault every hero shares (ui/reliquary.js), on the well's other side
      let [rx, ry] = [t.start[0] - 1.5, t.start[1] - 0.5];
      if (!t.map.walkable(rx, ry) || Math.hypot(rx - x, ry - y) < 1.5) [rx, ry] = t.map.randomNear(t.start[0] - 1, t.start[1], 2.5);
      world.npcs.push({ stash: true, reliquary: true, name: 'The Reliquary', x: rx, y: ry, reach: 1.6, flip: false, use: () => G.ui.reliquary.open() });
      // the Jewel Box, dedicated 300-slot gem & rune vault (ui/jewelbox.js), near the well
      let [jx, jy] = [t.start[0], t.start[1] - 1.6];
      if (!t.map.walkable(jx, jy) || Math.hypot(jx - x, jy - y) < 1.4 || Math.hypot(jx - rx, jy - ry) < 1.4) {
        [jx, jy] = t.map.randomNear(t.start[0], t.start[1] - 1.2, 2.6);
      }
      world.npcs.push({ stash: true, jewelBox: true, name: 'Jewel Box', x: jx, y: jy, reach: 1.6, flip: false, use: () => JewelBox.open() });
    }
    // the Altar of Heresy (ui/heresies.js), a dark obelisk at the plaza's edge: the Endgame's door (docs/ENDGAME.md)
    if (t.altar) world.npcs.push({ altar: true, name: 'Altar of Heresy', x: t.altar.x, y: t.altar.y, reach: t.altar.solid > 0 ? 2.4 : 1.7, viewH: 120, flip: false, use: () => Heresies.open() });   // (its dais blocks the 3 x 3 under it: world/town.js)
    c.townVisitCount = (c.townVisitCount || 0) + 1;
    offerCommissions(c); // Town Commissions (game/commissions.js)
    // the townsfolk, visiting adventurers, little set pieces and (about one visit in four) a special event
    const life = startTownLife(world, t, c, c.townVisitCount);
    void preloadTownSheets(life.agents.map((a) => a.townsfolkSpriteId));
    world.portals = [{
      x: t.portal.x, y: t.portal.y, active: true, color: '#ff5020', reach: 1.7,
      get label() {
        const highest = Math.max(1, G.char?.depth || 1, G.game?.maxPortalFloor?.(G.char) || 1);
        return `Portal — Depth ${highest}`;
      },
      use: () => this.confirmDungeon(),
    }];
    // THE ETERNAL BREACH's purple portal (game.confirmBreach, docs/ETERNAL_BREACH.md)
    if (t.breach) world.portals.push({ x: t.breach.x, y: t.breach.y, active: true, breach: true, color: '#a040ff', reach: 1.7, label: 'THE ETERNAL BREACH', use: () => this.confirmBreach() });
    // the Abyssal Rift gate (game.confirmRift): lit once the Endgame is open
    // the Riftgate to VELSCOUR DEFENSE (defense/: its own page and save), across the square from the dungeon portal
    const rg = t.riftgate || (t.riftgate = riftgateSpot(t));
    if (rg) world.portals.push({ x: rg.x, y: rg.y, active: true, color: '#3a6cff', reach: 1.7, riftgate: true, label: 'The Riftgate: VELSCOUR DEFENSE', use: () => this.confirmRiftgate() });
    if (t.rift) world.portals.push({ x: t.rift.x, y: t.rift.y, rift: true, color: '#20e0ff', reach: 1.7, get active() { return endgameUnlocked(); }, set active(v) {}, get label() { return endgameUnlocked() ? `Abyssal Rift — Tier ${riftOpen()}` : 'Abyssal Rift (sealed)'; }, use: () => this.confirmRift() });
    // the portal to TESSARIEL'S KEEP (game/keepgame.js, docs/TESSARIELS_KEEP.md), off the square on one side of the portal road
    const kg = t.keepgate || (t.keepgate = keepgateSpot(t));
    if (kg) world.portals.push({ x: kg.x, y: kg.y, active: true, keepGate: true, color: '#c8f060', reach: 1.8, label: KEEP_NAME, use: () => this.enterKeep() });
    // Waypoint Portal to Sunscorch Oasis (Act II Town) once visited or reached Act 2
    if (c?.visitedAct2Town || c?.depth >= 101) {
      world.portals.push({
        x: t.center.x + 3.8,
        y: t.center.y - 3.8,
        active: true,
        color: '#f3c778',
        reach: 2.0,
        label: 'Waypoint — Sunscorch Oasis (Act II)',
        use: () => {
          sfx('portal');
          this.enterAct2Town();
        },
      });
    }
    if (phobosState(c)?.bell || (c?.deepest || 0) >= 200) world.portals.push({ x: t.center.x - 3.8, y: t.center.y + 3.8, active: true, color: '#c0d0ff', reach: 2.0, label: 'Waypoint — Bellmourn (Act III)', use: () => { sfx('portal'); this.enterBellmourn(); } });
    // the hero steps out of the portal, a little way down its road toward the square
    const P = t.portal, C = t.center, l = Math.hypot(C.x - P.x, C.y - P.y) || 1;
    let arrive = [P.x + ((C.x - P.x) / l) * 3.2, P.y + ((C.y - P.y) / l) * 3.2];
    // roads bend, so the straight line can end on the grass beside it: take the nearest paved tile (floor variant
    // 1..125; 0 is grass) 2 to 4.6 tiles from the portal
    const m = t.map;
    let best = null, bd = 9;
    for (let ty = Math.floor(arrive[1]) - 3; ty <= Math.floor(arrive[1]) + 3; ty++) for (let tx = Math.floor(arrive[0]) - 3; tx <= Math.floor(arrive[0]) + 3; tx++) {
      if (!m.walkableTile(tx, ty)) continue;
      const v = m.v[ty * m.w + tx], d = Math.hypot(tx + 0.5 - arrive[0], ty + 0.5 - arrive[1]);
      const fromPortal = Math.hypot(tx + 0.5 - P.x, ty + 0.5 - P.y);
      if (v > 0 && v < 126 && d < bd && fromPortal >= 2 && fromPortal <= 4.6) { bd = d; best = [tx + 0.5, ty + 0.5]; }
    }
    if (best) arrive = best;
    else if (!m.walkable(...arrive)) arrive = m.randomNear(arrive[0], arrive[1], 1.5) || t.start;
    this.setWorld(world, arrive, old);
    void warmLevelArt(world); // the hero's summons; trims the last level's monster sprites
    HUD.setArea('Herrington Hollow', 'Town — a safe haven');
    playMusic('town'); setAmbience('town');
    Vendor.restock();
    const p = G.player;
    townHappening(world); // a festival, a blessing, a gift (game/happenings.js)
    p.hp = p.maxHp; p.mana = p.maxMana;
    this.autosave();
  },

  async enterAct2Town(fromCheat = false) {
    const old = G.world;
    const c = G.char;
    if (c) {
      c.visitedAct2Town = true;
      c.lastTown = 'act2';
      const highest = Math.min(FINAL_DEPTH, Math.max(c.depth || 1, this.maxPortalFloor(c)));
      c.depth = Math.max(c.depth || 1, highest);
      if (highest > 1) {
        c.cleared[highest - 1] = true;
        c.deepest = Math.max(c.deepest || 0, highest - 1);
      }
      this.autosave();
    }
    await loadSeaOfSandPack();
    if (old && old.keep) { releaseCastle3D(); releaseKeepArt(); } // the keep's baked hall
    const tileset = biomeTileSet(ACT2_TOWN_BIOME);
    keepTileSets(null);
    if (!act2TownTiles) act2TownTiles = makeAct2TownTiles();

    if (fromCheat || !c?.act2TownSeed) {
      if (c) c.act2TownSeed = Math.floor(Math.random() * 1e9) + 1;
    }
    const seed = c?.act2TownSeed || 1337;
    if (!act2TownCache || act2TownCache.seed !== seed) {
      act2TownCache = generateAct2Town(tileset, seed);
    }
    const t = act2TownCache;
    t.map.seen.fill(0);
    const world = new World('town', {
      map: t.map,
      tileset,
      biome: ACT2_TOWN_BIOME,
      depth: 0,
      townTiles: act2TownTiles,
      townId: 'act2_town',
      buildings: t.buildings || [],
      props: t.props,
      wallHangings: t.wallHangings || [],
    });
    world.raining = false;
    world.ambientFx = { type: 'sand', color: '#f3c778' };
    world.npcs = t.npcs.map((n) => ({
      vendor: n.vendor,
      x: n.x,
      y: n.y,
      reach: 1.8,
      flip: n.flip,
      use: () => Vendor.open(n.vendor.id),
    }));

    // Storage Chest, Reliquary, Jewel Box
    let [x, y] = [t.start[0] + 1.5, t.start[1] - 0.5];
    if (!t.map.walkable(x, y)) [x, y] = t.map.randomNear(t.start[0], t.start[1], 2.5);
    world.npcs.push({ stash: true, name: 'Storage Chest', x, y, reach: 1.6, flip: false, use: () => Stash.open() });

    let [rx, ry] = [t.start[0] - 1.5, t.start[1] - 0.5];
    if (!t.map.walkable(rx, ry) || Math.hypot(rx - x, ry - y) < 1.5) [rx, ry] = t.map.randomNear(t.start[0] - 1, t.start[1], 2.5);
    world.npcs.push({ stash: true, reliquary: true, name: 'The Reliquary', x: rx, y: ry, reach: 1.6, flip: false, use: () => G.ui.reliquary.open() });

    let [jx, jy] = [t.start[0], t.start[1] - 1.6];
    if (!t.map.walkable(jx, jy) || Math.hypot(jx - x, jy - y) < 1.2 || Math.hypot(jx - rx, jy - ry) < 1.2) [jx, jy] = t.map.randomNear(t.start[0], t.start[1] - 1, 2.5);
    world.npcs.push({ stash: true, jewelBox: true, name: 'Jewel Box', x: jx, y: jy, reach: 1.6, flip: false, use: () => JewelBox.open() });

    if (t.altar) {
      world.npcs.push({ altar: true, name: 'Altar of Heresy', x: t.altar.x, y: t.altar.y, reach: t.altar.solid > 0 ? 2.4 : 1.7, viewH: 120, flip: false, use: () => Heresies.open() });
    }

    // Portals
    world.portals = [
      {
        x: t.portal.x,
        y: t.portal.y,
        active: true,
        color: '#ff6020',
        reach: 2.2,
        get label() {
          const highest = Math.min(FINAL_DEPTH, Math.max(G.char?.depth || 1, G.game?.maxPortalFloor?.(G.char) || 1));
          return `Portal — Depth ${highest}`;
        },
        use: () => this.confirmDungeon(),
      },
    ];

    // Waypoint Portal to Herrington Hollow (Act 1 Town)
    if (t.act1Portal) {
      world.portals.push({
        x: t.act1Portal.x,
        y: t.act1Portal.y,
        active: true,
        color: '#38bdf8',
        reach: 2.2,
        label: 'Waypoint — Return to Herrington Hollow (Act I)',
        use: () => {
          if (c) c.lastTown = 'act1';
          sfx('portal');
          this.enterTown();
        },
      });
    }

    // The Eternal Breach Portal
    if (t.breach) {
      world.portals.push({
        x: t.breach.x,
        y: t.breach.y,
        active: true,
        breach: true,
        color: '#a040ff',
        reach: 2.2,
        label: 'THE ETERNAL BREACH',
        use: () => this.confirmBreach(),
      });
    }

    // Abyssal Rift Gate
    if (t.rift) {
      world.portals.push({
        x: t.rift.x,
        y: t.rift.y,
        rift: true,
        color: '#20e0ff',
        reach: 1.7,
        get active() { return endgameUnlocked(); },
        get label() { return endgameUnlocked() ? `Abyssal Rift — Tier ${riftOpen()}` : 'Abyssal Rift (sealed)'; },
        use: () => this.confirmRift(),
      });
    }

    // the portal to Tessariel's Keep from the Oasis too
    const kg2 = t.keepgate || (t.keepgate = keepgateSpot({ ...t, npcs: t.npcs || [], start: t.start || [t.center.x, t.center.y], portal: t.portal, center: t.center }));
    if (kg2) world.portals.push({ x: kg2.x, y: kg2.y, active: true, keepGate: true, color: '#c8f060', reach: 2.0, label: KEEP_NAME, use: () => { c.lastTown = 'act2'; return this.enterKeep(); } });

    if (phobosState(c)?.bell || (c?.deepest || 0) >= 200) world.portals.push({ x: t.center.x - 3.8, y: t.center.y + 3.8, active: true, color: '#c0d0ff', reach: 2.0, label: 'Waypoint — Bellmourn (Act III)', use: () => { sfx('portal'); this.enterBellmourn(); } });
    const arrive = t.start || [t.center.x, t.center.y];
    this.setWorld(world, arrive, old);
    void warmLevelArt(world);
    HUD.setArea('Sunscorch Oasis', 'Act II Town — Desert Haven');
    playMusic('town');
    setAmbience('sea_of_sand');
    Vendor.restock();
    const p = G.player;
    if (p) this.spawnPlayer(world, arrive);
    p.hp = p.maxHp;
    p.mana = p.maxMana;
    this.autosave();
    UI.log('You step into <b style="color:#f3c778">Sunscorch Oasis</b>, haven of the Scorched Wastes!', '#ffe080');
  },

  /** ACT III's town (game/phobos.js): Bellmourn, under the bells; Herrington's builder on a fixed seed, in the cold. */
  enterBellmourn() {
    const old = G.world, c = G.char;
    const tileset = biomeTileSet(TOWN_BIOME);
    if (old && old.keep) { releaseCastle3D(); releaseKeepArt(); }
    keepTileSets(null);
    if (!townTiles) townTiles = makeTownTiles();
    if (!bellCache) bellCache = generateTown(tileset, 2301114);
    const t = bellCache;
    t.map.seen.fill(0);
    const world = new World('town', { map: t.map, tileset, biome: TOWN_BIOME, depth: 0, townTiles, buildings: t.buildings, props: t.props, wallHangings: t.wallHangings });
    world.bellmourn = true; world.raining = false; world.ambientFx = { type: 'snow', color: '#e8f0ff' };
    world.npcs = t.npcs.map((n) => ({ vendor: n.vendor, x: n.x, y: n.y, reach: 1.8, flip: n.flip, aura: n.aura, auraCol: n.auraCol, use: () => Vendor.open(n.vendor.id) }));
    let [x, y] = [t.start[0] + 1.5, t.start[1] - 0.5];
    if (!t.map.walkable(x, y)) [x, y] = t.map.randomNear(t.start[0], t.start[1], 2.5);
    world.npcs.push({ stash: true, name: 'Storage Chest', x, y, reach: 1.6, flip: false, use: () => Stash.open() });
    let [jx, jy] = t.map.randomNear(t.start[0] - 1.5, t.start[1] - 0.5, 2.5);
    world.npcs.push({ stash: true, jewelBox: true, name: 'Jewel Box', x: jx, y: jy, reach: 1.6, flip: false, use: () => JewelBox.open() });
    world.portals = [{ x: t.portal.x, y: t.portal.y, active: true, color: '#ff5020', reach: 1.7, get label() { return `Portal — Depth ${Math.max(1, G.char?.depth || 1, G.game?.maxPortalFloor?.(G.char) || 1)}`; }, use: () => this.confirmDungeon() }];
    setupBellmourn(world, t, this);
    this.setWorld(world, t.start, old);
    void warmLevelArt(world);
    void loadArtFor(world.npcs.map((n) => n.enemyArt).filter(Boolean));
    HUD.setArea('Bellmourn', 'Act III Town — under the bells');
    playMusic('town'); setAmbience('town');
    Vendor.restock();
    const p = G.player; p.hp = p.maxHp; p.mana = p.maxMana;
    phQuestTick();
    this.autosave();
    UI.log('The bells of <b style="color:#c0d0ff">Bellmourn</b> toll for the dead of Phobos.', '#d0dcff');
  },
  async enterPhobos() { const on = Auto.on; await phEnterPhobos(this); if (on && !Auto.on) Auto.toggle(true); HUD.setArea('City State Phobos', 'Act III — the city under the castle'); playMusic('dungeon'); this.autosave(); },
  async enterCastleFloor(f) { const on = Auto.on; await phEnterCastle(this, f); HUD.setArea('Castle Velscour', `Floor ${G.phobosFloor} · ${G.world?.overworldScenario?.description || G.world?.biome?.name || ''}`); playMusic('boss'); if (on && !Auto.on) Auto.toggle(true); this.autosave(); },
  /** A death in Act III: no Defiance, no depth lost; the hero wakes in Bellmourn and the floor is re-forged. */
  phobosDeath(src) {
    const c = G.char; c.deaths = (c.deaths || 0) + 1; clearFlight();
    climbDied();
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    stopMusic(); this.autosave();
    setTimeout(() => deathScreen(G.world?.depth || 0, killer, () => {
      const p = G.player; p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
      this.enterBellmourn();
      UI.log('You wake in Bellmourn, under the bells. Phobos waits.', '#ff8060');
    }), 1700);
  },

  /** Step through to TESSARIEL'S KEEP (game/keepgame.js): the hall built from its bake and the hero's own choices. */
  async enterKeep() {
    const old = G.world, c = G.char;
    if (!c) return;
    if (old && old.kind === 'town' && !old.keep && old.biome && old.biome.id === 'act2_town') c.lastTown = 'act2';
    else if (old && old.kind === 'town' && !old.keep) c.lastTown = 'act1';
    sfx('portal');
    LoadingScreen.show({ title: KEEP_NAME, subtitle: 'The hall of the Sacred Flame', text: "Crossing to Tessariel's Keep…", progress: 20 });
    try {
      LoadingScreen.setProgress(45, 'Kindling the Flame…');
      const { world, start } = await buildKeep(this);
      LoadingScreen.setProgress(80, 'Hanging the banners…');
      this.setWorld(world, start, old);
      await warmLevelArt(world);
      // your other heroes' looks (savedGearPreview: each class's atlases loaded and composed, one hero after another)
      // and their first draw and rim, here behind the loading screen: arriving in the hall, they made its first second
      // stutter, a missed frame a hero and a 125 ms hitch for the first. Capped, so a slow fetch never holds the door.
      const arts = world.keepFolk && world.keepFolk.arts, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      if (arts && arts.length) {
        LoadingScreen.setProgress(90, 'Gathering your heroes…');
        await Promise.race([Promise.all(arts), wait(5000)]);
        warmKeepHeroes(world);   // and their rims, at this zoom (else each was baked at its first sight in the hall)
        await Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), wait(250)]);
      }
      HUD.setArea(KEEP_NAME, 'The hall of the Sacred Flame');
      playMusic('town'); setAmbience('tkeep');
      const p = G.player; p.hp = p.maxHp; p.mana = p.maxMana;
      keepArrive(world);
      const k = keepState(c);
      UI.log(`You step into <b style="color:#c8f060">${KEEP_NAME}</b>.${k.owed.length ? ` <b>${k.owed.length}</b> reward${k.owed.length > 1 ? 's' : ''} wait${k.owed.length > 1 ? '' : 's'} with the Castellan.` : ''}`, '#e0f0c0');
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e);
      UI.log("The Keep's portal flickers and holds shut. Try again.", '#ff8060');
    } finally {
      await LoadingScreen.hide();
      this.autosave();
    }
  },

  confirmRiftgate() {
    UI.dialog({
      title: 'The Riftgate',
      html: `<p>A blue-black wound in the air, far older and stranger than the dungeon portal. Beyond it Velscour's horde marches on the Bastion, and sixteen heroes wait for a Commander.</p><p class="dim">VELSCOUR DEFENSE is a separate game with its own cards and save; your hero here is not touched. A way back waits on the other side.</p>`,
      buttons: [{ label: 'Not yet' }, { label: 'Step through', cls: 'red', fn: () => { this.autosave(); location.href = 'defense/index.html'; } }],
    });
  },

  /** The one-line "what to do here" blurb for a biome (the town portal's floor picker). */
  biomeBlurb(biome) {
    if (regionOf(biome)) return regionOf(biome).portal;
    return biome.id === 'sea_of_sand' ? 'Follow the cliff maze and clear every marked scenario area to open the exit.'
      : biome.id === 'skyship' ? "Step out onto the heroes' airship. Hold the deck against the Air Pirates' boarding waves, their captains and their flagship; victory turns the gate into the exit."
      : biome.sea ? "Step out onto the Dawnwake, the Lampwardens' steam frigate. Hold her deck against the Black Tide's boarders, wave on wave, and their captain; victory opens the bell tower's door onward."
      : biome.id === 'dark_forest' ? 'Find your way through the woods and labyrinths to the Heart of the Forest. Its trial opens the way on; the glades along the trails hold trials of their own, and their rewards.'
      : biome.tower ? 'Climb the spiral stair to the roof. Three waves of bosses hold it, and then their master comes on an airship.'
      : biome.cave ? 'Follow the passages and caverns to the underground lake. At the foot of its waterfall a passage climbs a long, spiralling shaft to the top of the falls, where its masters wait.'
      : biome.overworld ? 'Activate the scenario shrine and complete its trial to open the exit.'
      : 'Find the exit. It is sealed until its guardian is slain.';
  },

  /** The deepest floor the town portal can open on: any floor down to one past the deepest cleared. */
  maxPortalFloor(c = G.char) {
    return Math.max(1, c?.depth || 1, (c?.deepest || 0) + 1);
  },

  /**
   * The town portal's floor picker: a slider (1 .. deepest reached) kept in sync with a number box
   * (typing, its arrow spinners, ArrowUp/Down, PageUp/Down, Home/End) and -/+ steppers.
   */
  confirmDungeon(initialTab = 'campaign') {
    const c = G.char;
    const maxFloor = Math.max(1, this.maxPortalFloor(c));
    const current = maxFloor;
    c.depth = maxFloor;
    if (regionNeeds(BIOME_BY_ID[c.nextBiome], c.level)) c.nextBiome = drawBiome(c, c.depth); // a region above his level (game/regions.js)
    const currentBiome = BIOME_BY_ID[current === FINAL_DEPTH ? 'throne' : c.nextBiome] || BIOME_BY_ID.catacombs;

    let mode = initialTab === 'unbound' && endgameUnlocked(c) ? 'unbound' : 'campaign';
    const canUnbound = endgameUnlocked(c);
    const keysCount = keysOf(c);
    const hearthActive = hearthPortalActive();
    const unboundMax = Math.min(MAX_UNBOUND_DEPTH, Math.max(1, c.unboundExploration?.deepest || 1));
    const waypoints = unboundWaypoints(c);
    let unboundValue = Math.min(unboundMax, c.unboundExploration?.currentFloor || unboundMax);

    const describe = (d) => {
      const act = getActForDepth(d);
      const isSuper = isSuperbossDepth(d);
      let tail = '';
      if (d === FINAL_DEPTH) {
        tail = '<br><b style="color:#ff2000">CAMPAIGN CLIMAX: Demon Lord Velscour awaits on his throne.</b>';
      } else if (isSuper) {
        const sId = superbossForDepth(d);
        const sTpl = sId ? RAID_BOSSES.find((b) => b.id === sId) : null;
        const sName = sTpl ? `${sTpl.name}, ${sTpl.title}` : 'A Legendary Superboss';
        tail = `<br><b style="color:#ff4020">${d % 100 === 0 ? 'ACT FINALE SUPERBOSS' : 'SUPERBOSS'}: ${escapeHtml(sName)} awaits.</b>`;
      } else if (isRaidDepth(d)) {
        tail = '<br><b style="color:#ff6030">A BOSS ROOM lies at the end of this depth.</b>';
      }

      const actHeader = `<div style="color:#ffd880;font-size:12px;font-weight:bold;margin-bottom:4px;letter-spacing:0.5px;">ACT ${act.act}: ${act.name.toUpperCase()}</div>`;
      if (d === current) {
        return `${actHeader}<p>The portal hums. Beyond lies <b style="color:#ffb070">${escapeHtml(currentBiome.name)}</b>.</p><p class="dim">${this.biomeBlurb(currentBiome)}${tail}</p>`;
      }
      return `${actHeader}<p>The portal's glow shifts. A fresh path will be drawn into <b style="color:#ffb070">Depth ${d}</b>.</p><p class="dim">Monsters, loot and the biome are rolled for this depth when you step through.${tail}</p>`;
    };

    const describeUnbound = (f) => {
      const d = unboundDepth(f);
      let note = '';
      if (f === MAX_UNBOUND_DEPTH) {
        note = '<br><b style="color:#ff2000">CLIMAX: Demon Lord Velscour Unbound & The Court of the Abyss await.</b>';
      } else if (isUnboundCheckpointFloor(f)) {
        note = `<br><b style="color:#20e0ff">CHECKPOINT MILESTONE: Victory unlocks waypoint F${f} and creates a portal back to town.</b>`;
      } else {
        note = `<br><b style="color:#ffa060">INTERMEDIATE FLOOR: Portals plunge directly down to Floor ${f + 1} with no return to town. Use Hearthstone (H) to escape.</b>`;
      }
      return `<div style="color:#8fe0ff;font-size:12px;font-weight:bold;margin-bottom:4px;">UNBOUND FLOOR ${f} (Hardmode Depth ${d})</div>` +
        `<p class="dim" style="font-size:12px;margin:4px 0;">Hardmode endgame dive. Enemies hit harder, move faster, and drop high-tier spoils.${note}</p>`;
    };

    const roomNote = G.room ? '<p class="dim floor-pick-note">Your whole party follows you to the floor you choose.</p>' : '';
    const actPillsHtml = `
      <div class="floor-pick-acts" style="display:flex;gap:5px;justify-content:center;margin-bottom:10px;flex-wrap:wrap;">
        ${ACTS.map((a) => {
          const unlocked = maxFloor >= a.start;
          return `<button type="button" class="btn act-pill" data-act="${a.act}" data-start="${a.start}" style="font-size:11px;padding:3px 8px;min-width:58px;${unlocked ? '' : 'opacity:0.35;'}" ${unlocked ? '' : 'disabled'} title="${escapeHtml(a.name)}">Act ${a.act}</button>`;
        }).join('')}
      </div>`;

    const wpPillsHtml = `
      <div class="floor-pick-wps" style="display:flex;gap:5px;justify-content:center;margin-bottom:10px;flex-wrap:wrap;">
        ${waypoints.map((f) => `<button type="button" class="btn unbound-wp-pill" data-floor="${f}" style="font-size:11px;padding:3px 8px;min-width:44px;">F${f}</button>`).join('')}
      </div>`;
    const dialog = UI.dialog({
      title: 'Portal to the Depths',
      cls: 'floor-pick-dialog',
      html: `
        <div class="floor-pick">
          <div class="portal-mode-tabs" style="display:flex;gap:8px;justify-content:center;margin-bottom:12px;border-bottom:1px solid rgba(255,255,255,0.15);padding-bottom:10px;">
            <button type="button" class="btn portal-tab-btn tab-campaign" data-mode="campaign" style="flex:1;padding:6px 12px;font-size:12px;font-weight:bold;">Campaign (1–500)</button>
            <button type="button" class="btn portal-tab-btn tab-unbound" data-mode="unbound" style="flex:1;padding:6px 12px;font-size:12px;font-weight:bold;${canUnbound ? '' : 'opacity:0.4;'}" ${canUnbound ? '' : 'disabled title="Complete Depth 500 Campaign to unlock"'}><span style="color:#20e0ff;">✦</span> Unbound Exploration (1–100)</button>
          </div>

          <div class="portal-pane portal-campaign-pane">
            ${actPillsHtml}
            <div class="floor-pick-head">
              <span class="floor-pick-label">Depth</span>
              <div class="floor-pick-num">
                <button type="button" class="btn floor-pick-step" data-step="-1" title="Previous floor">&#8722;</button>
                <input type="number" class="floor-pick-input" min="1" max="${maxFloor}" step="1" value="${current}" inputmode="numeric" aria-label="Depth to enter">
                <button type="button" class="btn floor-pick-step" data-step="1" title="Next floor">+</button>
              </div>
              <span class="floor-pick-max">of ${maxFloor}</span>
            </div>
            <input type="range" class="floor-pick-range" min="1" max="${maxFloor}" step="1" value="${current}" aria-label="Depth slider" ${maxFloor <= 1 ? 'disabled' : ''}>
            <div class="floor-pick-ticks"><span>1</span><span>Deepest reached: ${maxFloor}</span></div>
            <div class="floor-pick-desc"></div>
            ${roomNote}
          </div>

          <div class="portal-pane portal-unbound-pane" style="display:none;">
            <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(32,224,255,0.08);border:1px solid rgba(32,224,255,0.25);border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:12px;">
              <span>Keys: <b style="color:#20e0ff;">${keysCount} Abyssal Key${keysCount === 1 ? '' : 's'}</b></span>
              <span>Cost: <b style="color:#ffd880;">${hearthActive ? 'FREE (Hearthstone)' : '1 Key per Run'}</b></span>
            </div>
            ${hearthActive ? '<div style="color:#7fd8ff;font-size:11px;margin-bottom:8px;padding:4px 8px;background:rgba(127,216,255,0.12);border:1px solid #7fd8ff;border-radius:4px;text-align:center;">✦ Hearthstone Recall Portal is active in town — return to where you left off for free!</div>' : ''}
            <div style="color:#8fe0ff;font-size:11px;font-weight:bold;margin-bottom:4px;letter-spacing:0.5px;">CHECKPOINT WAYPOINTS</div>
            ${wpPillsHtml}
            <div class="floor-pick-head">
              <span class="floor-pick-label" style="color:#20e0ff;">Floor</span>
              <div class="floor-pick-num">
                <button type="button" class="btn unbound-floor-step" data-step="-1" title="Previous floor">&#8722;</button>
                <input type="number" class="unbound-floor-input" min="1" max="${unboundMax}" step="1" value="${unboundValue}" inputmode="numeric" aria-label="Unbound Floor to enter">
                <button type="button" class="btn unbound-floor-step" data-step="1" title="Next floor">+</button>
              </div>
              <span class="floor-pick-max">of ${unboundMax}</span>
            </div>
            <input type="range" class="unbound-floor-range" min="1" max="${unboundMax}" step="1" value="${unboundValue}" aria-label="Unbound Floor slider" ${unboundMax <= 1 ? 'disabled' : ''}>
            <div class="floor-pick-ticks"><span>1</span><span>Deepest reached: Floor ${unboundMax}</span></div>
            <div class="unbound-floor-desc"></div>
          </div>
        </div>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Enter', cls: 'red floor-pick-go', fn: () => {
          if (mode === 'unbound') this.enterUnboundExploration(unboundValue);
          else this.enterDungeonAt(value);
        } },
      ],
    });

    const box = dialog.box;
    const tabCampaign = box.querySelector('.tab-campaign');
    const tabUnbound = box.querySelector('.tab-unbound');
    const paneCampaign = box.querySelector('.portal-campaign-pane');
    const paneUnbound = box.querySelector('.portal-unbound-pane');

    const range = box.querySelector('.floor-pick-range');
    const num = box.querySelector('.floor-pick-input');
    const desc = box.querySelector('.floor-pick-desc');
    const goBtn = box.querySelector('.floor-pick-go');
    const actPills = box.querySelectorAll('.act-pill');

    const unboundRange = box.querySelector('.unbound-floor-range');
    const unboundNum = box.querySelector('.unbound-floor-input');
    const unboundDesc = box.querySelector('.unbound-floor-desc');
    const wpPills = box.querySelectorAll('.unbound-wp-pill');

    let value = current;

    const setMode = (m) => {
      mode = m;
      if (mode === 'campaign') {
        tabCampaign.classList.add('sel');
        tabCampaign.style.borderColor = '#ffb070';
        tabUnbound.classList.remove('sel');
        tabUnbound.style.borderColor = '';
        paneCampaign.style.display = '';
        paneUnbound.style.display = 'none';
        set(value);
      } else {
        tabUnbound.classList.add('sel');
        tabUnbound.style.borderColor = '#20e0ff';
        tabCampaign.classList.remove('sel');
        tabCampaign.style.borderColor = '';
        paneCampaign.style.display = 'none';
        paneUnbound.style.display = '';
        setUnbound(unboundValue);
      }
    };

    tabCampaign.addEventListener('click', () => { sfx('ui'); setMode('campaign'); });
    if (canUnbound) tabUnbound.addEventListener('click', () => { sfx('ui'); setMode('unbound'); });

    const set = (v, fromTyping = false) => {
      const n = parseInt(v, 10);
      if (!Number.isFinite(n)) return;
      value = clamp(n, 1, maxFloor);
      range.value = value;
      if (!fromTyping || String(value) !== num.value) num.value = value;
      range.style.setProperty('--pct', maxFloor > 1 ? `${((value - 1) / (maxFloor - 1)) * 100}%` : '100%');
      desc.innerHTML = describe(value);
      if (mode === 'campaign') {
        if (goBtn) {
          goBtn.disabled = false;
          goBtn.textContent = `Enter Depth ${value}`;
        }
      }
      const curAct = getActForDepth(value);
      actPills.forEach((p) => {
        p.classList.toggle('sel', Number(p.dataset.act) === curAct.act);
        if (Number(p.dataset.act) === curAct.act) p.style.borderColor = '#ffb070';
        else p.style.borderColor = '';
      });
    };

    const setUnbound = (v, fromTyping = false) => {
      const n = parseInt(v, 10);
      if (!Number.isFinite(n)) return;
      unboundValue = clamp(n, 1, unboundMax);
      unboundRange.value = unboundValue;
      if (!fromTyping || String(unboundValue) !== unboundNum.value) unboundNum.value = unboundValue;
      unboundRange.style.setProperty('--pct', unboundMax > 1 ? `${((unboundValue - 1) / (unboundMax - 1)) * 100}%` : '100%');
      unboundDesc.innerHTML = describeUnbound(unboundValue);
      if (mode === 'unbound') {
        const canEnter = canEnterUnbound(c);
        if (goBtn) {
          if (!canEnter) {
            goBtn.disabled = true;
            goBtn.textContent = '1 Abyssal Key Required';
          } else {
            goBtn.disabled = false;
            goBtn.textContent = `Enter Unbound Floor ${unboundValue} ${hearthActive ? '(Free)' : '(1 Key)'}`;
          }
        }
      }
      wpPills.forEach((p) => {
        const pf = Number(p.dataset.floor);
        p.classList.toggle('sel', pf === unboundValue);
        if (pf === unboundValue) p.style.borderColor = '#20e0ff';
        else p.style.borderColor = '';
      });
    };

    actPills.forEach((p) => p.addEventListener('click', () => {
      sfx('ui');
      const start = Number(p.dataset.start);
      if (maxFloor >= start) set(Math.min(maxFloor, start));
    }));
    range.addEventListener('input', () => set(range.value));
    num.addEventListener('input', () => { if (num.value !== '') set(num.value, true); });
    num.addEventListener('change', () => set(num.value === '' ? value : num.value));
    num.addEventListener('blur', () => set(num.value === '' ? value : num.value));
    box.querySelectorAll('.floor-pick-step').forEach((b) => b.addEventListener('click', () => { sfx('ui'); set(value + Number(b.dataset.step)); }));

    wpPills.forEach((p) => p.addEventListener('click', () => {
      sfx('ui');
      const fl = Number(p.dataset.floor);
      setUnbound(fl);
    }));
    unboundRange.addEventListener('input', () => setUnbound(unboundRange.value));
    unboundNum.addEventListener('input', () => { if (unboundNum.value !== '') setUnbound(unboundNum.value, true); });
    unboundNum.addEventListener('change', () => setUnbound(unboundNum.value === '' ? unboundValue : unboundNum.value));
    unboundNum.addEventListener('blur', () => setUnbound(unboundNum.value === '' ? unboundValue : unboundNum.value));
    box.querySelectorAll('.unbound-floor-step').forEach((b) => b.addEventListener('click', () => { sfx('ui'); setUnbound(unboundValue + Number(b.dataset.step)); }));

    // keyboard: keep keys out of the game while the picker is up; arrows/Page/Home/End step the floor; Enter goes, Escape cancels
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (step && (e.target === num || e.target === range || e.target === box || e.target === unboundNum || e.target === unboundRange)) {
        e.preventDefault();
        if (mode === 'unbound') setUnbound(unboundValue + step);
        else set(value + step);
      }
      else if (e.key === 'Home') { e.preventDefault(); if (mode === 'unbound') setUnbound(1); else set(1); }
      else if (e.key === 'End') { e.preventDefault(); if (mode === 'unbound') setUnbound(unboundMax); else set(maxFloor); }
      else if (e.key === 'Enter') { e.preventDefault(); goBtn?.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); dialog.close(); }
    });
    setMode(mode);
    setTimeout(() => { if (mode === 'unbound') { unboundNum.focus(); unboundNum.select(); } else { num.focus(); num.select(); } }, 30);
  },

  /** Step through the town portal onto a chosen floor (1 .. deepest reached). */
  enterDungeonAt(depth) {
    const c = G.char, current = c.depth || 1;
    depth = clamp(depth | 0, 1, this.maxPortalFloor(c));
    const activeH = getActiveHearth();
    if (activeH && activeH.depth === depth && activeH.dungeonWorld) {
      returnFromHearth();
      return;
    }
    if (depth !== current) {
      c.depth = depth;
      delete c.nextOmen;
      c.nextBiome = depth === FINAL_DEPTH ? 'throne' : drawBiome(c, depth);
    }
    this.enterDungeon();
  },

  openVelscourContact() {
    const taunt = VELSCOUR_TAUNTS[(Math.random() * VELSCOUR_TAUNTS.length) | 0];
    const dialog = UI.dialog({
      title: 'WHY ARE YOU TRYING TO CONTACT VELSCOUR',
      cls: 'velscour-contact-dialog',
      html: `<p class="velscour-taunt">${escapeHtml(taunt)}</p><label class="velscour-message-label" for="velscour-message">Send a message into the abyss</label><div class="velscour-message-row"><input id="velscour-message" class="name-input" type="text" maxlength="50" autocomplete="off" placeholder="50 characters, tops"><span id="velscour-message-count">0 / 50</span></div>`,
      buttons: [
        { label: 'Close' },
        { label: 'Send', cls: 'red', keepOpen: true, fn: (close) => {
          const message = document.getElementById('velscour-message')?.value || '';
          if (['HAIL VELSCOUR!', '13', '65', '69', '666', '6669'].includes(message)) {
            close();
            this.openVelscourTeleport();
          } else if (message === DEATH_PHRASE) { // exact, case sensitive
            close();
            if (Auto.on) Auto.toggle(false);
            grantDeathGift();
            if (G.world?.kind !== 'town') this.enterTown(); // the town portal now opens on Depth 500
            else this.autosave();
          } else if (message.trim().toLowerCase() === FEAR_PHRASE) { // a test cheat: straight to Castle Velscour, Floor 1
            close();
            if (Auto.on) Auto.toggle(false);
            grantFearPhobos();
            this.enterCastleFloor(1);
          } else if (parseRegionWord(message)) {
            const { region, want } = parseRegionWord(message);
            close();
            if (want) (G.regionWant ||= {})[region.id] = want; // 'train 3': that variant
            this.teleportToBiome(BIOME_BY_ID[region.id]); // a new region (game/regions.js; the mountains too)
          } else if (/^(seas?|naval|dawnwake)(\s|$)/i.test(message.trim())) {
            // the Pirate Seas; 'sea fog', 'sea redwater'... picks its battle
            const want = message.trim().toLowerCase().split(/\s+/)[1];
            G.char.seaVariant = SEA_VARIANTS.find((v) => v.id === want || v.weather === want || v.name.toLowerCase().includes(want || '#'))?.id;
            close();
            this.teleportToBiome(BIOME_BY_ID.pirate_seas);
          } else if (/^(sky|airship|air|pirates?)(\s|$)/i.test(message.trim())) {
            // the Sky Battle; 'sky storm', 'sky night'... picks its scenario
            const want = message.trim().toLowerCase().split(/\s+/)[1];
            G.char.skyVariant = SKY_ALL.find((v) => v.id === want || v.weather.toLowerCase().includes(want || '#') || v.name.toLowerCase().includes(want || '#'))?.id;
            close();
            this.teleportToBiome(BIOME_BY_ID.skyship);
          } else if (['final boss', 'finalboss', 'velscour'].includes(message.trim().toLowerCase())) {
            close();
            this.finalBoss(); // straight into Velscour's arena, scaled to this depth
          } else if (['unbound', 'velscour unbound'].includes(message.trim().toLowerCase())) {
            close();
            this.enterUnbound(); // the rematch, for three Abyssal Keys (docs/ENDGAME.md)
          } else if (['heresy', 'heresies', 'altar'].includes(message.trim().toLowerCase())) { close(); Heresies.open(); }
          else if (['marks', 'infernal marks'].includes(message.trim().toLowerCase())) { close(); Marks.open(); }
          else if (['macro', 'macros'].includes(message.trim().toLowerCase())) { close(); MacrosUI.open(); }
          else if (['rift', 'rifts', 'abyssal rift'].includes(message.trim().toLowerCase())) { close(); this.confirmRift(); }
          else if (message.trim().toLowerCase() === 'tower') {
            close();
            this.teleportToBiome(BIOME_BY_ID.serpentine_tower);
          } else if (['caverns', 'caves', 'cave', 'depths edge', "depth's edge"].includes(message.trim().toLowerCase())) {
            close();
            this.teleportToBiome(BIOME_BY_ID.depths_edge);
          } else if (['pyramid', 'pyramids', 'dunes', 'tomb'].includes(message.trim().toLowerCase())) {
            close();
            G.sandVariant = 1 + Math.floor(Math.random() * DUNE_VARIANTS.length);   // one of the dune variants, not the flat maze
            this.teleportToBiome(BIOME_BY_ID.sea_of_sand).finally(() => { G.sandVariant = undefined; });
          } else if (['actiitown', 'act2town', 'act2_town', 'act 2 town', 'act ii town', 'deserttown', 'desert_town'].includes(message.trim().toLowerCase())) {
            close();
            this.enterAct2Town(true);
          }
        } },
      ],
    });
    const inputEl = dialog.box.querySelector('#velscour-message');
    const countEl = dialog.box.querySelector('#velscour-message-count');
    inputEl.addEventListener('input', () => { countEl.textContent = `${inputEl.value.length} / 50`; });
  },

  openVelscourTeleport() {
    const act3 = act3Destinations(), hidden = (id) => id.startsWith('cv_') || id === 'phobos_city';   // Act III's places go in their own group, by name
    const options = `<optgroup label="Act III: Bellmourn, City State Phobos, Castle Velscour">${act3.map(([v, l]) => `<option value="${v}">${escapeHtml(l)}</option>`).join('')}</optgroup><optgroup label="Everywhere else">`
      + `<option value="act2_town">Sunscorch Oasis (Act II Town)</option>`
      + [...BETA_BIOMES, ...BIOMES].filter((b) => !hidden(b.id)).map((biome) => { const need = regionNeeds(biome, G.char?.level); return `<option value="${escapeHtml(biome.id)}"${need ? ' disabled' : ''}>${escapeHtml(biome.name)}${biome.overworld ? ' · Overworld' : ''}${biome.beta ? ' (Beta)' : ''}${need ? ` · Reach level ${need}` : ''}</option>`; }).join('')
      + Object.values(REGIONS).flatMap((r) => { const b = BIOME_BY_ID[r.id], need = regionNeeds(b, G.char?.level); return (r.variants || []).map((v) => `<option value="${escapeHtml(r.id)}:${escapeHtml(v.id)}"${need ? ' disabled' : ''}>${escapeHtml(b.name)}: ${escapeHtml(v.name)}${need ? ` · Reach level ${need}` : ''}</option>`); }).join('')
      + SKY_ALL.map((v) => `<option value="skyship:${v.id}">${escapeHtml(BIOME_BY_ID.skyship.name)}: ${escapeHtml(v.name)} (${escapeHtml(v.weather)})</option>`).join('')
      + SEA_VARIANTS.map((v) => `<option value="pirate_seas:${v.id}">${escapeHtml(BIOME_BY_ID.pirate_seas.name)}: ${escapeHtml(v.name)} (${escapeHtml(v.weatherName)})</option>`).join('') + '</optgroup>';
    const dialog = UI.dialog({
      title: 'CHOOSE YOUR DOOM',
      cls: 'velscour-teleport-dialog',
      html: `<p>Select a biome. Your current depth will be reforged with a fresh path.</p><label class="velscour-message-label" for="velscour-biome">Destination biome</label><select id="velscour-biome" class="velscour-biome-select">${options}</select>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Teleport', cls: 'red', fn: () => {
          let id = dialog.box.querySelector('#velscour-biome').value;
          if (id === 'act2_town') { this.enterAct2Town(true); return; }
          const a3 = act3.find(([v]) => v === id); if (a3) { a3[2](this); return; }
          if (id.startsWith('skyship:')) { G.char.skyVariant = id.slice(8); id = 'skyship'; }
          if (id.startsWith('pirate_seas:')) { G.char.seaVariant = id.slice(12); id = 'pirate_seas'; }
          if (REGIONS[id.split(':')[0]] && id.includes(':')) { (G.regionWant ||= {})[id.split(':')[0]] = id.split(':')[1]; id = id.split(':')[0]; } // a region's variant
          const biome = BIOME_BY_ID[id];
          if (biome) this.teleportToBiome(biome);
        } },
      ],
    });
  },

  /** The skull's "final boss": Velscour's throne at the hero's depth, the hero set down inside his arena. */
  async finalBoss() {
    await this.teleportToBiome(BIOME_BY_ID.throne);
    const w = G.world, p = G.player;
    if (!w || !w.velscour || !p) return;
    const [x, y] = w.map.nudge(22.5, 26.5, 0.4);
    p.x = x; p.y = y; p.path = null; p.moveTarget = null; p.attackTarget = null;
    for (const s of w.creatures) if (s.team === 'player' && s !== p) [s.x, s.y] = w.map.randomNear(x, y, 1.5);
    w.map.reveal(x, y, 30);
    camera.follow(x, y, 0, true);
    UI.log(`<b style="color:#ff4020">Velscour answers.</b> ${w.practice ? `This is a practice fight at Depth ${w.depth}: no victory, no relic hoard, but every phase of the real one.` : 'This is the real thing.'}`, '#ffb0a0');
  },

  async teleportToBiome(biome) {
    const c = G.char;
    if (!c || !biome) return;
    const need = regionNeeds(biome, c.level); // a region's level gate (game/regions.js)
    if (need) {
      UI.dialog({ title: 'VELSCOUR SAYS NO', cls: 'velscour-contact-dialog', html: `<p class="velscour-taunt">LEVEL ${c.level}? ADORABLE. Come back at level ${need}. ${escapeHtml(biome.name)} does not hunt snacks.</p>`, buttons: [{ label: 'Close' }] });
      return;
    }
    if (Auto.on) Auto.toggle(false);
    const depth = Math.max(1, G.world?.kind === 'dungeon' ? G.world.depth : c.depth || 1);
    c.depth = depth;
    c.nextBiome = biome.id;
    delete c.nextOmen;
    if (biome.id === 'sea_of_sand') {
      c.seaOfSandRuns ||= {};
      delete c.seaOfSandRuns[depth];
    }
    if (biome.id === 'dark_forest' && c.darkForestRuns) delete c.darkForestRuns[depth];
    if (c.mountainRuns) delete c.mountainRuns[depth];   // the mountains keep their maps per depth: a teleport forges new ones
    if (c.summitRuns) delete c.summitRuns[depth];
    LoadingScreen.show({
      title: biome.name,
      subtitle: `Depth ${depth} · Answering Velscour`,
      text: `Answering Velscour — Depth ${depth} · ${biome.name}…`,
      progress: 15,
    });
    try {
      const mix = mixPartner(biome);
      LoadingScreen.setProgress(30, `Summoning ${biome.name}…`);
      await this.loadLevelArt(biome, mix);
      LoadingScreen.setProgress(55, 'Forging realm…');
      this.buildDungeon(depth, biome, mix);
      const w = G.world;
      LoadingScreen.setProgress(75, 'Awakening inhabitants…');
      await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
      LoadingScreen.setProgress(90, 'Warming the flame…');
      await warmLevelArt(w);
      releaseLevelArt(biome);
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e);
      UI.log('The abyss rejected that destination. Try the skull again.', '#ff8060');
    } finally {
      await LoadingScreen.hide();
      this.autosave();
    }
  },

  /**
   * Straight on into a follow-on region at the same depth (the Mountainside's summit into the Snowy Summit): the loot
   * lying round the hero comes along, auto-play stays on, and a trip to town comes back to it (c.nextBiome).
   */
  async continueTo(id) {
    const c = G.char, old = G.world, biome = BIOME_BY_ID[id];
    if (!c || !old || !biome || this._continuing) return;
    this._continuing = true;
    const p = G.player, depth = old.depth, carry = p && Array.isArray(old.loot) ? old.loot.filter((l) => Math.hypot(l.x - p.x, l.y - p.y) < 14) : [];
    c.nextBiome = id;
    if (id === 'snowy_summit' && c.summitRuns) delete c.summitRuns[depth];   // a fresh range above a fresh summit
    LoadingScreen.show({
      title: biome.name,
      subtitle: `Depth ${depth}`,
      text: `Depth ${depth} — ${biome.name}…`,
      progress: 15,
    });
    sfx('portal');
    try {
      LoadingScreen.setProgress(30, `Summoning ${biome.name}…`);
      await this.loadLevelArt(biome, null);
      LoadingScreen.setProgress(55, 'Forging realm…');
      this.buildDungeon(depth, biome, null);
      const w = G.world;
      for (const l of carry) { const [x, y] = w.map.randomNear(p.x, p.y, 1.8); l.x = x; l.y = y; l.z = 0; l.vx = l.vy = 0; l.vz = 40; w.addLoot(l); }
      if (carry.length) UI.log('The spoils of the summit came with you.', '#ffe2a0');
      LoadingScreen.setProgress(75, 'Awakening inhabitants…');
      await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
      LoadingScreen.setProgress(90, 'Warming the flame…');
      await warmLevelArt(w);
      releaseLevelArt(biome);
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e);
    } finally {
      this._continuing = false;
      await LoadingScreen.hide();
      this.autosave();
    }
  },

  /** Pre-build the current level's monster sprites (what the loading screen does after buildDungeon; for tests). */
  warmArt() { return warmLevelArt(G.world); },

  // the art a level of this biome needs before it can be generated (the portal and Velscour's level select share it)
  loadLevelArt(biome, mix = null) {
    if (regionOf(biome)) { rollRegionVariant(regionOf(biome)); return regionOf(biome).load(biome); } // a new region and its variant (game/regions.js)
    if (biome.id === 'sea_of_sand') { // the flat cliff maze (0) or one of the ten dune variants with their pyramids (src/data/dunes.js), never the one seen last
      const c = G.char, kept = c?.seaOfSandRuns?.[c.depth], n = DUNE_VARIANTS.length + 1, last = c?.lastSand ?? -1;
      const k = Math.floor(Math.random() * (n - (last >= 0 ? 1 : 0)));
      G.sandNext = G.sandVariant ?? (kept ? kept.dunes || 0 : last >= 0 && k >= last ? k + 1 : k);
      if (G.sandNext > 0) return loadDunes3D().catch((e) => { console.warn(e); G.sandNext = 0; return loadSeaOfSandPack(); });
      return loadSeaOfSandPack();
    }
    if (biome.id === 'castle') { // one of the castles (src/data/castles.js), never the one seen last; the first if its bake won't load
      const last = CASTLE_VARIANTS.findIndex((v) => v.id === G.char?.lastCastle), k = Math.floor(Math.random() * (CASTLE_VARIANTS.length - (last >= 0 ? 1 : 0)));
      G.castleNext = G.castleVariant ?? (last >= 0 && k >= last ? k + 1 : k);
      return Promise.all([loadCastlePack(), loadCastle3D(G.castleNext).catch((e) => { console.warn(e); G.castleNext = 0; return loadCastle3D(0); }), loadDarkForestTrees()]);
    }
    if (biome.id === 'dark_forest') return Promise.all([loadBiomeArt(biome), loadDarkForestTrees()]);
    if (biome.challenge) return loadBiomeArt(biome); // the Breach's two packs (pack, wallPack, moreFloors/morePacks)
    if (biome.id === 'skyship') return Promise.all([loadBaked('assets/tiles/skyship/'), preloadTownSheets(TOWNSFOLK_KNIGHTS)]); // the baked ironclad, boats and galleon; the sky-knights
    if (biome.tower) return loadTower3D(); // three.js and the tower's textures
    if (biome.sea) {   // the scenario is picked now, so its fleet's models and its own monsters' art load with the rest
      const c = G.char, sc = pickSeaVariant(c?.seaVariant, c?.lastSeaVariant, c?.seaSeen || {});
      G.seaNext = sc.id;
      return Promise.all([loadFleet([...(sc.fleet || []), 'longboat', 'cutter', 'brig']), preloadTownSheets(['05_road_guard', '25_royal_heir', '41_friar']), sc.art ? loadArtFor(sc.art) : null]);
    }
    if (biome.cave) { G.caveNext = G.caveVariant ?? Math.floor(Math.random() * CAVE_VARIANTS.length); return loadCave3D(G.caveNext); } // three.js and this cave's textures
    if (biome.id === 'throne') return Promise.all([loadBiomeArt(biome), loadVelscourThrone()]); // his recoloured throne
    if (!biome.overworld) return Promise.all([loadBiomeArt(biome), mix && loadBiomeArt(mix)]);
    return Promise.resolve();
  },

  enterDungeon() {
    closeHearthPortals();
    const c = G.char;
    const depth = c.depth;
    if (c) {
      if (depth > 1) {
        c.cleared[depth - 1] = true;
        c.deepest = Math.max(c.deepest || 0, depth - 1);
      }
      this.autosave();
    }
    if (depth !== FINAL_DEPTH && (!c.nextBiome || c.nextBiome === 'throne' || regionNeeds(BIOME_BY_ID[c.nextBiome], c.level))) c.nextBiome = drawBiome(c, depth);
    const biome = BIOME_BY_ID[depth === FINAL_DEPTH ? 'throne' : c.nextBiome] || BIOME_BY_ID.catacombs;
    const mix = mixPartner(biome); // a like-coloured biome whose tiles this level borrows, or null
    LoadingScreen.show({
      title: biome.name,
      subtitle: `Descending to Depth ${depth}`,
      text: `Descending to Depth ${depth} — ${biome.name}…`,
      progress: 15,
    });
    sfx('portal');
    // fetch this biome's art first (about 1 MB); if that fails the default set stands in
    setTimeout(async () => {
      try {
        if (G.room && net.connected) {
          net.requestDungeonState(depth);
        }
        LoadingScreen.setProgress(25, `Mapping ${biome.name}…`);
        await this.loadLevelArt(biome, mix);
      } catch (e) { console.warn(e); }
      try {
        LoadingScreen.setProgress(50, 'Forging labyrinth…');
        this.buildDungeon(depth, biome, mix);
        // the level's monster art (set 2 sheets load per level); a failed sheet falls back to pixel sprites
        const w = G.world;
        LoadingScreen.setProgress(75, 'Summoning inhabitants…');
        await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
        LoadingScreen.setProgress(90, 'Preparing the veil…');
        await warmLevelArt(w);
        releaseLevelArt(biome);
        LoadingScreen.setProgress(100, 'Arriving…');
      } finally { await LoadingScreen.hide(); }
    }, 40);
  },

  buildDungeon(depth, biome, mix = null) {
    const c = G.char;
    if (biome.tower && !tower3dReady()) { UI.log('Clouds hide the Serpentine Tower today (three.js could not be loaded).', '#a0a0a0'); biome = BIOME_BY_ID.overworld; }
    if (regionOf(biome) && regionOf(biome).ready && !regionOf(biome).ready()) { UI.log(`The way to ${biome.name} is closed today (its art could not be loaded).`, '#a0a0a0'); biome = BIOME_BY_ID.overworld; }
    if (biome.cave && !cave3dReady()) { UI.log("A rockfall seals the Depth's Edge Caverns today (three.js could not be loaded).", '#a0a0a0'); biome = BIOME_BY_ID.overworld; }
    if (biome.sea && !sea3dReady()) { UI.log('A storm keeps the Dawnwake in harbour today (three.js could not be loaded).', '#a0a0a0'); biome = BIOME_BY_ID.overworld; }
    const old = G.world;
    const forest = biome.id === 'dark_forest';
    const tileset = forest ? biomeTileSet(biome) : biome.overworld ? biomeTileSet(TOWN_BIOME) : mix ? mixedTileSet(biome, mix, Math.random() < 0.5) : biomeTileSet(biome);
    keepTileSets(tileset);
    c.seaOfSandRuns ||= {}; c.darkForestRuns ||= {};
    // the two overworlds that save their progress per depth rebuild the same map after a town trip
    const reg = regionOf(biome);
    const kept = biome.id === 'sea_of_sand' ? c.seaOfSandRuns[depth] : forest ? c.darkForestRuns[depth] : reg && reg.kept ? reg.kept(c, depth) : null;   // (a region may keep its map per depth: the mountains)
    const seed = kept ? kept.seed : (Math.random() * 1e9) | 0;
    const sky = biome.id === 'skyship', sea = !!biome.sea;
    const gen = reg ? reg.generate(depth, biome, seed) : forest ? generateDarkForest(depth, biome, tileset, seed)
      : sky ? generateSkyship(depth, biome, seed, castle3dState())
      : sea ? generateSeaship(depth, biome, seed, SEA_VARIANTS.find((q) => q.id === (G.seaNext || c.seaVariant))?.size)
      : biome.tower ? generateTower(depth, biome, seed, G.towerVariant)
      : biome.cave ? generateCaverns(depth, biome, seed, G.caveVariant ?? G.caveNext)
      : biome.id === 'sea_of_sand' && (G.sandVariant ?? G.sandNext) > 0 && dunes3dReady() ? generateDunes(depth, biome, seed, (G.sandVariant ?? G.sandNext) - 1)
      : biome.overworld ? generateOverworld(depth, biome, seed, biome.id === 'castle' ? G.castleVariant ?? G.castleNext : null) : generateDungeon(depth, biome, tileset, seed);
    if (biome.id === 'sea_of_sand') { c.lastSand = gen.dunes ? 1 + DUNE_VARIANTS.indexOf(gen.variant) : 0; if (gen.dunes) c.seaOfSandRuns[depth] = { seed, dunes: c.lastSand }; }
    const world = new World('dungeon', { map: gen.map, tileset, biome, depth, props: gen.props, torches: gen.torches, wallHangings: gen.wallHangings, looks: gen.looks, townTiles: gen.townTiles || null, buildings: gen.buildings || [] });
    if (gen.layoutId) { world.layoutId = gen.layoutId; world.layoutName = gen.layoutName; }
    world.rooms = gen.rooms || [];
    world.chests = gen.chests.map((ch) => ({
      ...ch, opened: false, reach: 1.3,
      use() {
        if (this.opened) return;
        this.opened = true;
        sfx('chest'); sfx('gold');
        dropChest(world, this, depth);
        sparkle(this.x, this.y, 20, '#ffd060', 20, 0.5);
      },
    }));
    const [sx, sy] = gen.start;
    let tp = gen.townPortal || [sx + 1.6, sy - 0.6];
    if (!gen.map.walkable(tp[0], tp[1])) tp = gen.map.randomNear(sx, sy, 2);
    const unboundFloor = G.unboundExplorationFloor;
    G.unboundExplorationFloor = null;
    const isUnboundCheckpoint = unboundFloor ? isUnboundCheckpointFloor(unboundFloor) : false;
    const exit = {
      x: gen.exit[0], y: gen.exit[1], type: 'exit',
      active: false,
      color: '#5a5a60',
      reach: 1.6,
      label: 'Sealed Exit',
      skygate: sky,
      seagate: sea,
      use: () => this.useExit(world, exit),
    };
    if (unboundFloor && !isUnboundCheckpoint) {
      world.portals = [exit];
    } else {
      world.portals = [
        { x: tp[0], y: tp[1], type: 'town', active: true, color: '#3a8aff', reach: 1.6, label: 'Town Portal', use: () => this.useTownPortal() },
        exit,
      ];
    }
    if (unboundFloor) {
      world.unboundExploration = { floor: unboundFloor, active: true };
    }
    // monsters
    const lvl = depthLevel(depth);
    world.unbound = biome.id === 'throne' && !!G.unboundNext; G.unboundNext = false; // Velscour Unbound (game/unbound.js)
    world.practice = biome.id === 'throne' && depth !== FINAL_DEPTH && !world.unbound; // "final boss" from the skull: Velscour at this depth
    const heresies = heresyBegin(world, c); // the Heresies (game/heresies.js): twinned packs now, BOSS ROOM phases, the rest as monsters appear
    for (const s of heresySpawns(greedPacks(gen.spawns, greedOf(c)), heresies)) { // the Greed lever: bigger packs, champion leaders (game/greed.js)
      if (s.rank === 'raid') {
        const superbossId = superbossForDepth(depth);
        const tpl = superbossId ? RAID_BOSSES.find((b) => b.id === superbossId) : undefined;
        const m = makeRaidBoss(world, gen.raid, depth, lvl + 3, { tpl });
        world.add(m);
        world.boss = m;
        world.raid = m.raid;
        continue;
      }
      if (s.rank === 'boss') {
        const m = makeMonster(world, s.arch, biome, lvl + 2, 'boss', s.x, s.y, 0, s.look);
        world.add(m);
        world.boss = m;
        if (m.isVelscour) setupVelscour(world, m, gen); // his five-phase last stand (game/velscour.js)
        continue;
      }
      const n = s.n;
      const variant = Math.random() < Math.min(0.5, 0.2 + depth * 0.005) ? 1 : 0;
      const trait = rollTrait(world, depth) || (s.trait ? rollTrait(world, depth, true) : null);
      for (let i = 0; i < n; i++) {
        const [x, y] = i === 0 ? [s.x, s.y] : gen.map.randomNear(s.x, s.y, 1.6);
        const rank = s.rank === 'unique' ? (i === 0 ? 'unique' : 'normal') : s.rank;
        const m = makeMonster(world, s.arch, biome, lvl + (rank === 'normal' ? 0 : 1), rank, x, y, variant, s.look);
        if (s.rank === 'unique' && i > 0) { m.affixes = []; m.name = m.name + ' Minion'; }
        // tanks and bullet-hell casters lead their pack; hunters, phasers and burrowers come as a pack
        if (trait && (i === 0 || ['hunter', 'phaser', 'burrower'].includes(trait))) applyTrait(m, trait);
        if (s.champ && i === 0) makeElite(m, 'champion', depth, world);
        world.add(m);
      }
    }
    world.roster = [...new Set(gen.spawns.filter((s) => s.arch && !['raid', 'boss'].includes(s.rank)).map((s) => s.arch))];
    if (!world.roster.length && gen.roster) world.roster = gen.roster;   // a region with no spawn list of its own (Phobos)
    if (!sky && !sea && biome.id !== 'throne') setupHappenings(world, gen.start, gen); // omens, shrines, treasure imps, cursed chests (game/happenings.js)
    setupCommissions(world, gen.start); // this depth's Town Commission objectives (game/commissions.js)
    greedWorld(world, c); // the Greed lever and its Hoard multiply the omen's loot dials
    heresyWorld(world, c); // the Heresies' rank pays on top (none in Unbound)
    tickBlessing(c);
    world.onBossAwake = (m) => {
      UI.centerMsg(m.name, m.isVelscour ? 'The Demon Lord rises' : m.raid ? `${m.title}${m.raid.mods.length ? ' · ' + m.raid.modText() : ''}` : 'Guardian of the Exit', 3);
      sfx('boss');
    };
    world.onBossKilled = (m) => {
      if (biome.overworld) return;
      if (m.raid && m.raid.court) return; // one of Velscour Unbound's court: not the fight's end
      exit.active = true; exit.color = '#40a0ff'; exit.label = world.unbound ? 'Exit — to town' : 'Exit — continue';
      if (world.unbound) { // the rematch: no depth cleared, no victory screen; its hoard is Velscour's (game/velscour.js)
        c.unbound.wins = (c.unbound.wins || 0) + 1;
        UI.centerMsg('VELSCOUR UNBOUND HAS FALLEN', `${c.unbound.wins} time${c.unbound.wins > 1 ? 's' : ''} · the exit is open`, 4);
        addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5)); sfx('gate'); UI.refresh(); this.autosave();
        return;
      }
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      const isEvery5Boss = (depth % 5 === 0) || m.raid || m.isVelscour || depth === FINAL_DEPTH;
      if (first) {
        this.awardFloorClear(depth);
        recordDepth(world, depth);
      }
      const rewardText = first
        ? (isEvery5Boss ? '+1 bonus skill point · the exit is open' : '+1 Infernal Mark · the exit is open')
        : 'The exit is open';
      UI.centerMsg(m.raid ? `${m.name} DEFEATED` : 'GUARDIAN SLAIN', rewardText, 3.5);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate');
      UI.refresh();
      this.autosave();
      if (m.isVelscour && !world.practice) {
        // the Endgame opens for every hero on this browser (docs/ENDGAME.md)
        if (unlockEndgame()) UI.log('<b style="color:#20e0ff">The Endgame opens.</b> The Altar of Heresy and the Abyssal Rift gate in Herrington Hollow answer to every hero now.', '#a0f0ff');
        setTimeout(() => victoryScreen(() => {}), 3200);
      }
    };
    if (sky) {   // the Sky Battle (game/skybattle.js): one of eight weathers or thirty stories, never the last one twice
      world.overworldScenario = createSkyBattle(world, gen, biome, depth, { variant: c.skyVariant, last: c.lastSkyVariant, seen: c.skySeen || {} }, () => {
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
        const first = !c.cleared[depth];
        c.cleared[depth] = true;
        c.deepest = Math.max(c.deepest || 0, depth);
        this.brokeThrough(depth);
        if (first) this.awardFloorClear(depth, 'winning the Sky Battle');
        sfx('gate'); UI.refresh(); this.autosave();
      });
      c.lastSkyVariant = world.sky.v.id; delete c.skyVariant;
    } else if (sea) {   // the Pirate Seas (game/seabattle.js): a battle the hero hasn't won, never the last one twice
      createSeaBattle(world, gen, biome, depth, { variant: G.seaNext || c.seaVariant, last: c.lastSeaVariant, seen: c.seaSeen || {} }, () => {
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
        const first = !c.cleared[depth];
        c.cleared[depth] = true;
        c.deepest = Math.max(c.deepest || 0, depth);
        this.brokeThrough(depth);
        const bell = world.seaRun.bell ? ` Brother Tolland has rung <b style="color:#ffe0a0">${world.seaRun.bell} bell${world.seaRun.bell > 1 ? 's' : ''}</b> on the Shattered Coast.` : '';
        if (first) this.awardFloorClear(depth, 'holding the Dawnwake');
        else if (bell) UI.log(`The Dawnwake is held.${bell}`, '#ffd860');
        sfx('gate'); UI.refresh(); this.autosave();
      });
      c.lastSeaVariant = world.seaRun.variant.id; delete c.seaVariant; G.seaNext = undefined;
    } else if (reg) {   // a new region (game/regions.js)
      world.overworldScenario = reg.createRun(world, gen, biome, depth, () => {
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
        const first = !c.cleared[depth];
        c.cleared[depth] = true;
        c.deepest = Math.max(c.deepest || 0, depth);
        this.brokeThrough(depth);
        if (first) this.awardFloorClear(depth, reg.winText ? null : `clearing Depth ${depth}`);
        addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
        sfx('gate'); UI.refresh(); this.autosave();
      }) || world.overworldScenario;
    } else if (gen.dunes) createDuneRun(world, gen, biome, () => {
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth, `winning ${gen.variant?.pyramid?.name || 'the Pyramid'}`);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.id === 'sea_of_sand') world.overworldScenario = createSeaOfSandScenario(world, gen, biome, () => {
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth, 'completing the Sea of Sand route');
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (forest) world.overworldScenario = createDarkForestRun(world, gen, biome, () => {
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      greedCleared(world, c);
      if (first) this.awardFloorClear(depth, 'stilling the Heart of the Forest');
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.tower) createTowerRun(world, gen, biome, () => {
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth, 'taking the tower');
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.cave) createCaveRun(world, gen, biome, () => {
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth, 'taking the top of the falls');
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.overworld) world.overworldScenario = createOverworldScenario(world, gen, biome, () => {
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth, 'completing the overworld scenario');
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    this.setWorld(world, gen.start, old);
    announceHappenings(world);
    if (biome.id === 'castle') { addCastleStory(world, gen); world.ambientFx = gen.variant?.look?.ambient || null; c.lastCastle = gen.variant?.id; }
    if (biome.overworld && !sky && !sea && !biome.cave && !gen.dunes && (!reg || reg.wilds)) {
      // townsfolk on the road: reachable landmarks to walk between (game/wanderers.js)
      const spots = [], map = gen.map;
      for (let i = 0; i < 60 && spots.length < 9; i++) {
        const x = 3 + Math.random() * (map.w - 6), y = 3 + Math.random() * (map.h - 6);
        if (map.walkable(x, y) && map.findPath(gen.start[0], gen.start[1], x, y, 9000)) spots.push([x, y]);
      }
      if (spots.length >= 2 && !biome.beta && !biome.tower) addWanderers(world, spots, biome.id === 'castle' ? 6 : forest ? 4 : 5);
      const look = gen.variant?.look || {};   // a castle variant has its own odds of rain and of night
      world.raining = biome.id !== 'sea_of_sand' && !biome.tower && Math.random() < (look.rain ?? 0.3); // a wet day in the Wilds or on the walls
      if (!biome.tower && Math.random() < (look.night ?? 0.25)) { world.darkK = biome.id === 'sea_of_sand' ? 0.45 : 0.6; world.night = true; } // nightfall: torches, spells and portals glow
    }
    if (!biome.beta) recordBiomeVisit(c, biome, depth); // a beta biome leaves the overworld guarantee alone
    c.lastBiome = biome.id;
    const uFloor = world.unboundExploration?.floor;
    HUD.setArea(
      world.unbound ? 'Velscour Unbound' :
      uFloor ? `Unbound Floor ${uFloor}` :
      `Depth ${depth}${depth > FINAL_DEPTH ? ' — Endless Torment' : ''}`,
      (biome.overworld ? `${gen.variant ? gen.variant.name : biome.name} · ${world.overworldScenario.title}` : gen.raid ? `${biome.name} · Boss Room` : biome.name) + (worldRank(world) ? ` · Heresy ${worldRank(world)}` : '')
    );
    playMusic('wilds', { delay: 4 + Math.random() * 20 }); setAmbience(sky ? world.sky.v.amb : sea ? world.seaRun.variant.amb : reg?.amb || biome.id);
    const kin = tileset.mixed && BIOME_BY_ID[tileset.mixed];
    if (uFloor) {
      UI.centerMsg(`UNBOUND FLOOR ${uFloor}`, isUnboundCheckpointFloor(uFloor) ? 'CHECKPOINT MILESTONE' : `Direct Descent · Hardmode Depth ${depth}`, 2.6);
    } else if (!sky && !sea) {
      UI.centerMsg((gen.variant ? gen.variant.name : biome.name).toUpperCase(), `Depth ${depth}${kin ? ` · bleeding into the ${kin.name}` : ''}`, 2.4);
    }
    if (world.night) UI.log(world.raining ? 'Night has fallen, and the rain with it.' : 'Night has fallen over the land.', '#a0b0d0');
    if (reg) { const t = reg.intro && reg.intro(world, gen); if (t) UI.log(t, '#ffe2a0'); }
    else if (gen.dunes) UI.log(`${gen.variant.name}: ${gen.variant.intro} ${gen.dunes.camps.length} waystones stand between you and its door.`, '#ffe2a0');
    else if (biome.id === 'sea_of_sand') UI.log(`Secure ${gen.scenarioCount} marked scenario area${gen.scenarioCount===1?'':'s'} to open the exit. Rewards improve with each clear.`, '#ffe2a0');
    else if (sky) UI.log(`${world.sky.v.name}: ${world.sky.v.story ? world.sky.v.blurb + ' Hold the deck.' : 'hold the deck against the Air Pirates\' boarding waves.'} ${world.sky.v.hazardText || ''}`, '#ffe2a0');
    else if (sea) UI.log(`${world.seaRun.variant.name}: ${world.seaRun.variant.blurb} Hold the Dawnwake's deck against the Black Tide's boarders.`, '#ffe2a0');
    else if (biome.tower) UI.log(`${gen.variant.name}: ${gen.variant.epithet}. Climb the stair; things wait on the floors above, and some will not wait.`, '#ffe2a0');
    else if (biome.cave) UI.log(`${gen.variant.name}: ${gen.variant.epithet}. The passages lead down to a lake under a great waterfall; the way on is a long climb to its top.`, '#ffe2a0');
    else if (forest) UI.log(`The Dark Forest closes in. The Heart lies deep in the north-east labyrinth; ${gen.glades.length} glades hold trials and treasure along the way.`, '#c8f0a0');
    else if (biome.overworld) {
      if (biome.id === 'castle' && gen.variant?.story?.intro) UI.log(gen.variant.story.intro, '#e8d0a8');
      UI.log('Activate the glowing shrine and complete its objective to open the exit.', '#ffe2a0');
    }
    else if (!c.tips.dungeon) { c.tips.dungeon = true; setTimeout(() => UI.log('Find the exit portal. It stays sealed until the depth\'s guardian is slain. The blue portal returns you to town.', '#ffe2a0'), 1500); }
    this.autosave();
  },

  useTownPortal() {
    const w = G.world;
    UI.dialog({
      title: 'Return to Town?',
      html: `<p>You will return to Herrington Hollow. ${w?.breach ? `Floor ${w.breach.floor} of the Eternal Breach` : w?.rift ? `The Rift (Tier ${w.rift.tier}) collapses behind you; it` : w?.unbound ? 'Velscour Unbound' : `Depth ${G.char.depth}`} will be re-forged when you come back.</p>`,
      buttons: [{ label: 'Stay' }, { label: 'Return', fn: () => { sfx('portal'); if (G.char?.lastTown === 'act3') this.enterBellmourn(); else this.enterTown(); } }],
    });
  },

  useExit(world, exit) {
    const c = G.char;
    if (!exit.active) { floatText(exit.x, exit.y, 70, world.breach ? 'Sealed — the Breach Heart still beats!' : world.rift ? 'Sealed — the Guardian still stands!' : world.overworldScenario ? 'Sealed — complete the shrine trial!' : 'Sealed — slay the guardian!', '#ff6040', 13, { life: 1.6 }); sfx('error'); return; }
    if (world.breach) this.breachExit(world);
    else if (world.rift) this.riftExit(world);
    else if (world.unboundExploration && world.unboundExploration.floor < MAX_UNBOUND_DEPTH) this.unboundExit(world);
    else if (world.unbound || world.depth >= FINAL_DEPTH || world.boss?.isVelscour || world.biome?.id === 'throne') {
      UI.dialog({
        title: world.unbound ? 'Velscour Unbound Defeated' : 'Demon Lord Velscour Defeated',
        html: `<p>Demon Lord Velscour has fallen. The descent is complete!</p><p class="dim">The portal behind the throne leads back to town.</p>`,
        closable: true,
        cls: 'portal-choice throne-portal-choice',
        buttons: [
          {
            label: 'Return to Town',
            cls: 'red',
            fn: () => {
              sfx('portal');
              if (c) {
                c.depth = Math.min(FINAL_DEPTH, c.depth || FINAL_DEPTH);
                c.deepest = Math.min(FINAL_DEPTH, Math.max(c.deepest || 0, FINAL_DEPTH));
              }
              this.enterTown();
            }
          },
          { label: 'Stay in Throne Room' }
        ],
      });
    } else {
      if (c.mountainRuns) delete c.mountainRuns[world.depth];   // the mountains of a depth left behind are done with
      if (c.summitRuns) delete c.summitRuns[world.depth];
      this.portalChoice(world);
    }
  },

  /**
   * A cleared exit: up to three portals down, each a biome and (where one can stir) the omen waiting there. Pick one,
   * then descend or go to town first (the town portal leads to it). With auto-play on the player has PICK_WAIT seconds
   * to choose (or to tap a portal for it) before auto-play takes its own pick; opts.auto/opts.town come from
   * auto-play's leaveLevel (town: it means to shop first).
   */
  portalChoice(world, opts = {}) {
    if (this.pick) return;
    const c = G.char, next = world.depth + 1;
    if (c) {
      c.cleared[world.depth] = true;
      c.deepest = Math.max(c.deepest || 0, world.depth);
      c.depth = next;
      this.brokeThrough(world.depth);
      this.autosave();
    }
    const ids = biomeChoices(c, next, 3);
    // a Town Commission waiting for a biome: its portal turns up among the three more often (game/commissions.js)
    const want = wantedBiomes(c).filter((id) => BIOME_BY_ID[id] && !ids.includes(id) && id !== c.lastBiome);
    if (want.length && ids.length && next !== FINAL_DEPTH && Math.random() < 0.4) ids[ids.length - 1] = want[Math.floor(Math.random() * want.length)];
    const cards = ids.map((id) => {
      const biome = BIOME_BY_ID[id] || BIOME_BY_ID.catacombs;
      const comm = commState(c).open.find((e) => { const ch = LINE_BY_ID[e.id] && LINE_BY_ID[e.id].chapters[e.ch]; return ch && ch.biome === biome.id; });
      return { id: biome.id, biome, omen: omenable(next, biome) ? rollOmen(next) || (heresiesOf(c).includes('omens') ? anyOmen() : null) : heresiesOf(c).includes('omens') && next > FINAL_DEPTH && !biome.overworld && !isRaidDepth(next) ? anyOmen() : undefined, comm: comm && LINE_BY_ID[comm.id].name }; // Black Omens: always one
    });
    let sel = 0, chosen = false;
    const tag = (cd) => (cd.biome.id === 'throne' ? '<b style="color:#ff4020">Demon Lord Velscour awaits</b>' : cd.biome.id === 'skyship' ? 'Sky battle' : cd.biome.sea ? 'Sea battle' : cd.biome.overworld ? 'Overworld trial' : isRaidDepth(next) ? '<b style="color:#ff6030">BOSS ROOM</b>' : 'Dungeon');
    const omenLine = (cd) => (cd.omen === undefined ? '' : cd.omen ? `<span class="pc-omen" style="color:${OMENS[cd.omen].color}"><b>${OMENS[cd.omen].name}</b>${OMENS[cd.omen].text}</span>` : '<span class="pc-omen dim"><b>No omen</b>A quiet depth.</span>');
    const html = `<p class="dim">${cards.length > 1 ? `Depth ${next} lies beyond ${['', 'one', 'two', 'three'][cards.length]} portals. Choose your way down.` : `The way down opens onto Depth ${next}.`}</p>
      <div class="pc-row">${cards.map((cd, i) => `<button type="button" class="pc-card${i === sel ? ' sel' : ''}" data-i="${i}" style="--pc:${cd.biome.torch || '#ff8040'}"><i class="pc-swirl"></i><b class="pc-name">${escapeHtml(cd.biome.name)}</b><span class="pc-tag">${tag(cd)}</span>${cd.comm ? `<span class="pc-omen" style="color:#8fe0ff"><b>Commission</b>${escapeHtml(cd.comm)}</span>` : ''}${omenLine(cd)}</button>`).join('')}</div>
      <p class="pc-auto"></p>`;
    const go = (town) => {
      this.pick = null;
      const cd = cards[sel];
      c.cleared[world.depth] = true;
      c.deepest = Math.max(c.deepest || 0, world.depth);
      c.depth = next; c.nextBiome = cd.id; takeBiome(c, cd.id);
      this.autosave();
      if (cd.omen !== undefined) c.nextOmen = cd.omen || 'none'; else delete c.nextOmen;
      if (Auto.on) Auto.transitT = 3;
      if (town) { if (opts.auto) UI.log('Auto-play heads back to town to trade.', '#8fe0ff'); sfx('portal'); this.enterTown(); }
      else this.enterDungeon();
    };
    const d = UI.dialog({
      title: `Depth ${world.depth} Cleared`, html, closable: false, cls: 'portal-choice',
      buttons: [{ label: 'Return to Town', fn: () => go(true) }, { label: `Descend to Depth ${next}`, cls: 'red', fn: () => go(false) }],
    });
    const btns = [...d.box.querySelectorAll('.pc-card')];
    btns.forEach((b) => b.addEventListener('click', () => {
      sel = +b.dataset.i; chosen = true; sfx('ui');
      btns.forEach((x) => x.classList.toggle('sel', x === b));
      if (this.pick) this.pick.t = Math.min(this.pick.t, 3); // auto-play goes where it was told, after a moment
    }));
    // auto-play's own pick: a portal with an omen (more to see, and most of them pay), else any
    const autoPick = () => { const k = cards.findIndex((cd) => cd.comm); if (k >= 0) return k; const o = cards.map((cd, i) => (cd.omen ? i : -1)).filter((i) => i >= 0); return o.length ? o[Math.floor(Math.random() * o.length)] : Math.floor(Math.random() * cards.length); };
    this.pick = {
      t: opts.auto ? 2.0 : PICK_WAIT, el: d.box.querySelector('.pc-auto'), last: '',
      choose: () => { d.close(); if (!chosen) sel = autoPick(); go(opts.auto ? opts.town : Auto.needTown()); },
      name: () => (chosen ? cards[sel].biome.name : null),
    };
  },

  /** The portal choice's auto-play countdown (runs while the dialog pauses the world). */
  tickPick(dt) {
    const pk = this.pick;
    if (!pk) return;
    if (!pk.el || !pk.el.isConnected) {
      if (Auto.on) {
        pk.choose();
      } else {
        this.pick = null;
      }
      return;
    }
    let txt = '';
    if (Auto.on && G.char) {
      pk.t -= dt;
      if (pk.t <= 0) { pk.choose(); return; }
      const nm = pk.name();
      txt = nm ? `Auto-play takes the portal to ${escapeHtml(nm)} in ${Math.ceil(pk.t)}…` : `Auto-play picks a portal in ${Math.ceil(pk.t)}… tap one to choose for it.`;
    }
    if (txt !== pk.last) { pk.last = txt; pk.el.innerHTML = txt; }
  },

  awardFloorClear(depth, customContext = '') {
    const c = G.char;
    if (!c) return;
    const isBoss = (depth % 5 === 0) || depth === FINAL_DEPTH;
    if (isBoss) {
      c.skillPoints++;
      UI.log(customContext ? `Bonus skill point for ${customContext}!` : `Bonus skill point for defeating the Depth ${depth} Boss!`, '#ffd860');
    } else {
      grantMarks(1, `for clearing Depth ${depth}`);
    }
  },

  /** A cleared depth: if it ends the Defiance block, the stacks are spent (and say so). */
  brokeThrough(depth) {
    const c = G.char, had = c.defiance && c.defiance.n;
    commissionClear(G.world);
    keepClear(G.world); // Tessariel's Keep's counters: clears, BOSS ROOMs, trials, times (game/keep.js)
    greedCleared(G.world, c); // the Greed lever pays into the Hoard (game/greed.js)
    if (worldRank(G.world) >= MARKS_RANK && !G.world.markPaid) { G.world.markPaid = true; grantMarks(1, `for a depth cleared at Heresy rank ${worldRank(G.world)}`); } // (docs/ENDGAME.md)
    if (!clearDefiance(c, depth)) return;
    if (G.player) G.player.recompute();
    UI.log(`The wall is broken. <b style="color:#ff6a3a">Defiance ${had}</b> fades — Velscour takes note.`, '#ffb080');
  },

  onPlayerDeath(src) {
    const c = G.char;
    const w = G.world;
    keepDeath();
    if (w && w.phobos) return this.phobosDeath(src);
    if (w && w.breach) return this.breachDeath(src);
    if (w && w.rift) return this.riftDeath(src);
    if (w && (w.unbound || w.unboundExploration)) return this.unboundDeath(src);
    c.deaths = (c.deaths || 0) + 1;
    const depth = w && w.kind === 'dungeon' ? w.depth : c.depth;
    const n = addDefiance(c, depth);
    markNemesis(c, src, depth); // the killer comes back as a unique (game/happenings.js)
    greedDeath(c); // the Hoard is lost and the Greed lever drops (game/greed.js)
    G.smiteArmed = false;
    delete c.nextOmen;
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    stopMusic();
    this.autosave();
    setTimeout(() => {
      deathScreen(depth, killer, () => {
        // back to the start of this five-depth block (BOSS ROOMs are checkpoints), a Defiance stack stronger
        c.depth = blockStart(depth);
        c.nextBiome = drawBiome(c, c.depth);
        delete c.mountainRuns; delete c.summitRuns;   // the mountains' checkpoints don't outlive a death
        const p = G.player;
        p.dead = false;
        p.buffs = [];
        p.recompute();
        p.hp = p.maxHp; p.mana = p.maxMana;
        this.enterTown();
        UI.log(`You awaken in Herrington Hollow. The descent begins anew at Depth ${c.depth}.`, '#ff8060');
        UI.log(`<b style="color:#ff6a3a">Defiance ${n}</b>: ${defianceText(n)} until you break past Depth ${c.defiance.block + 4}.`, '#ffb080');
      });
    }, 1700);
  },

  // ------------------------------------------------------------ THE ETERNAL BREACH (docs/ETERNAL_BREACH.md)
  /** The highest Breach floor the hero may enter: one past the best floor beaten (capped at MAX_BREACH_FLOOR 50). */
  breachOpen() { const b = G.char?.breach; return Math.min(MAX_BREACH_FLOOR, (b?.best || 0) + 1); },

  /** The purple portal: pick a floor (any up to one past the best beaten, max 50) and step in. */
  confirmBreach(floor) {
    const c = G.char, top = this.breachOpen(), pick = Math.min(top, Math.max(1, floor || top));
    const opt = (n) => {
      const L = breachLevel(n), won = c.breach?.cleared?.[n] || 0;
      const v = wyrmVariant(n);
      const isApex = n >= MAX_BREACH_FLOOR;
      const cycle = breachCycle(n);
      const wyrmLabel = isApex ? 'APEX WYRM (The Void Convergence)' : `Cycle ${cycle}: ${v.name} (${v.el.toUpperCase()})`;
      return `<option value="${n}"${n === pick ? ' selected' : ''}>Floor ${n} · ${wyrmLabel} — Depth ${breachDepth(n)} (Lvl ${L})${won ? ` · beaten ${won}x` : n === top ? ' · new' : ''}</option>`;
    };
    const floors = [];
    for (let n = top; n >= 1; n--) floors.push(opt(n));
    const d = UI.dialog({
      title: 'THE ETERNAL BREACH', cls: 'breach-dialog',
      html: `<p>The purple portal opens on <b style="color:#c080ff">a broken world floating in the void</b>: sixteen islands joined by walkways, held by the Breach's own monsters.</p>
        <p class="dim">Slay the 7 Elemental Wyrms across 7 Ascensions (Floors 1–49) to face the Apex Ethereal Wyrm at Floor 50. Floor N is as deadly as Depth 10&times;N. Falling here costs no Defiance and leaves your campaign descent untouched.</p>
        <label class="velscour-message-label" for="breach-floor">Floor</label><select id="breach-floor" class="velscour-biome-select">${floors.join('')}</select>
        <p class="breach-warn" id="breach-warn"></p>`,
      buttons: [{ label: 'Not yet' }, { label: 'Enter the Breach', cls: 'red', fn: () => this.enterBreach(+d.box.querySelector('#breach-floor').value) }],
    });
    const sel = d.box.querySelector('#breach-floor'), warn = d.box.querySelector('#breach-warn');
    const upd = () => { const L = breachLevel(+sel.value); warn.innerHTML = L > c.level + 4 ? `<b style="color:#ff6050">Monsters there are level ${L}; you are level ${c.level}. Expect to die.</b>` : ''; };
    sel.addEventListener('change', upd); upd();
    return d;
  },

  enterBreach(floor) {
    const c = G.char;
    floor = Math.max(1, Math.min(this.breachOpen(), floor | 0 || 1));
    c.breach ||= { best: 0, cleared: {} };
    c.breach.floor = floor;
    LoadingScreen.show({
      title: 'The Eternal Breach',
      subtitle: `Floor ${floor}`,
      text: `Into the Eternal Breach — Floor ${floor}…`,
      progress: 15,
    });
    sfx('portal');
    setTimeout(async () => {
      try {
        LoadingScreen.setProgress(30, 'Unsealing breach wards…');
        await this.loadLevelArt(BREACH_BIOME);
      } catch (e) { console.warn(e); }
      try {
        LoadingScreen.setProgress(55, 'Forging the shattered rift…');
        this.buildBreach(floor);
        const w = G.world;
        LoadingScreen.setProgress(75, 'Summoning breach horrors…');
        await loadArtFor(BREACH_ART.map((a) => a.id), true).catch((e) => console.warn(e)); // the Breach's six atlases (~1.6 MB)
        LoadingScreen.setProgress(90, 'Stabilizing dimensions…');
        await warmLevelArt(w);
        releaseLevelArt(BREACH_BIOME);
        LoadingScreen.setProgress(100, 'Arriving…');
      } finally { await LoadingScreen.hide(); }
    }, 40);
  },

  buildBreach(floor, seed = G.breachSeed ?? (Math.random() * 1e9) | 0) { // G.breachSeed: tests
    const c = G.char, old = G.world, B = BREACH_BIOME, depth = breachDepth(floor), lvl = breachLevel(floor);
    c.breach ||= { best: 0, cleared: {} };
    const a = biomeTileSet(B), b = biomeTileSet(BREACH_WALLS);
    // the Eternal Breach's floors and scatter, and both packs' walls, arches and doors for the ruins
    const tileset = { ...a, walls: { ...a.walls, ...b.walls }, families: [...a.families, ...b.families], arches: { ...a.arches, ...b.arches }, doors: { ...a.doors, ...b.doors }, parts: [a, b] };
    keepTileSets(tileset);
    const gen = generateBreach(floor, B, tileset, null, seed);
    const world = new World('dungeon', { map: gen.map, tileset, biome: B, depth, props: gen.props, torches: [], wallHangings: [], looks: gen.looks, townTiles: null, buildings: [] });
    world.breach = { floor, seed }; world.breachBridges = gen.bridges; world.rooms = [];
    world.chests = gen.chests.map((ch) => chestAt(world, ch.x, ch.y, ch.rare, depth));
    const [sx, sy] = gen.start;
    let tp = [sx + 1.4, sy - 1.2];
    if (!gen.map.walkable(tp[0], tp[1])) tp = gen.map.randomNear(sx, sy, 2);
    const exit = { x: gen.exit[0], y: gen.exit[1], type: 'exit', active: false, color: '#4a3a5a', reach: 2, label: 'Sealed — the Breach Heart', use: () => this.useExit(world, exit) };
    world.portals = [{ x: tp[0], y: tp[1], type: 'town', active: true, color: '#3a8aff', reach: 1.6, label: 'Town Portal', use: () => this.useTownPortal() }]; // the exit appears when the Heart is won
    for (const s of heresySpawns(gen.spawns, heresyBegin(world, c))) { // Twinned Packs reach the Breach too (game/heresies.js)
      for (let i = 0; i < s.n; i++) {
        const [x, y] = i === 0 ? [s.x, s.y] : gen.map.randomNear(s.x, s.y, 1.6);
        const rank = i === 0 ? s.rank : 'normal';
        const m = makeMonster(world, s.arch, B, lvl + (rank === 'normal' ? 0 : 1), rank, x, y, Math.random() < 0.25 ? 1 : 0, gen.looks.pick(s.arch));
        breachMonster(m);
        world.add(m);
      }
    }
    world.roster = BREACH_ARCHS;
    heresyWorld(world, c);
    world.onBossAwake = () => {};
    world.onBossKilled = () => {};
    world.overworldScenario = createBreachRun(world, gen, B, floor, () => {
      exit.active = true; exit.color = '#c050ff'; exit.label = 'Exit — onward or home';
      world.portals.push(exit);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#c050ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    this.setWorld(world, gen.start, old);
    world.night = true;
    HUD.setArea('The Eternal Breach', `Floor ${floor} · as deadly as Depth ${depth}${worldRank(world) ? ` · Heresy ${worldRank(world)}` : ''}`);   // (the floor in the name ran under a phone's boss bar)
    playMusic('wilds', { delay: 3 + Math.random() * 10 }); setAmbience('eternal_breach');
    UI.centerMsg('THE ETERNAL BREACH', `Floor ${floor} · as deadly as Depth ${depth}`, 3);
    UI.log(`Floor ${floor} of the Eternal Breach: win the shrines on the medium and large islands to lift the wards on the walkways, then face the keeper of the <b style="color:#ff70d0">Breach Heart</b>.`, '#d8b0ff');
    this.autosave();
  },

  /** The exit on a beaten floor: on to the next floor, or home. opts.auto: auto-play's call (opts.town: it wants to shop). */
  breachExit(world, opts = {}) {
    const next = world.breach.floor + 1;
    if (Auto.on) Auto.transitT = 3;
    if (opts.auto) {
      if (opts.town || !Auto.breachReady(next)) { UI.log(opts.town ? 'Auto-play heads back to town to trade.' : `Auto-play judges Floor ${next} too deadly for now and heads home.`, '#8fe0ff'); sfx('portal'); this.enterTown(); }
      else this.enterBreach(next);
      return;
    }
    UI.dialog({
      title: `Breach Floor ${world.breach.floor} Sealed`,
      html: `<p>The Heart is still. Deeper in the Breach lies <b style="color:#c080ff">Floor ${next}</b>, as deadly as Depth ${breachDepth(next)} (monster level ${breachLevel(next)}).</p>`,
      buttons: [{ label: 'Return to Town', fn: () => { sfx('portal'); this.enterTown(); } }, { label: `On to Floor ${next}`, cls: 'red', fn: () => this.enterBreach(next) }],
    });
  },

  /** Death in the Breach: back to town with no Defiance, the descent untouched. */
  breachDeath(src) {
    const c = G.char, floor = G.world.breach.floor;
    c.deaths = (c.deaths || 0) + 1;
    c.breach.deaths = (c.breach.deaths || 0) + 1;
    G.smiteArmed = false;
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    stopMusic();
    if (Auto.on) Auto.breachDied();
    this.autosave();
    setTimeout(() => {
      deathScreen(breachDepth(floor), killer, () => {
        const p = G.player;
        p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
        this.enterTown();
        UI.log(`The Breach casts you out. Floor ${floor} waits beyond the purple portal; your descent still stands at Depth ${c.depth}.`, '#c890ff');
      }, { where: `on Floor ${floor} of the Eternal Breach`, note: 'Your gear, levels and skills endure, and the Breach takes no toll on your descent. Grow stronger and try the floor again.' });
    }, 1700);
  },

  // ------------------------------------------------------------ ABYSSAL RIFTS (docs/ENDGAME.md)
  /** The rift gate: pick a tier (ui/rifts.js) and step in. Refused until the Endgame is open. */
  confirmRift(tier) {
    if (!endgameUnlocked()) { UI.log('<b style="color:#20e0ff">The Abyssal Rift</b> is sealed: Velscour still sits his throne. Slay him at Depth 500 and it opens for every hero.', '#a0f0ff'); sfx('error'); return null; }
    return Rifts.open(tier);
  },
  enterRift(tier) {
    const c = G.char;
    if (!endgameUnlocked() || this.riftLoading) return; // one rift at a time (auto-play may step on the gate again while it loads)
    tier = Math.max(1, Math.min(riftOpen(c), tier | 0 || 1));
    const pool = BIOMES.filter((b) => !b.overworld && !b.beta && !b.challenge && !b.tower && !b.cave && b.id !== 'throne' && b.id !== c.lastRift);
    const biome = pick(pool.length ? pool : BIOMES.filter((b) => !b.overworld)) || BIOME_BY_ID.catacombs;
    c.lastRift = biome.id;
    const mix = mixPartner(biome);
    LoadingScreen.show({
      title: 'Abyssal Rift',
      subtitle: `Tier ${tier} · ${biome.name}`,
      text: `Into the Abyssal Rift — Tier ${tier}…`,
      progress: 15,
    });
    sfx('portal');
    this.riftLoading = true;
    setTimeout(async () => {
      try {
        LoadingScreen.setProgress(30, 'Breaching dimensional folds…');
        await this.loadLevelArt(biome, mix);
      } catch (e) { console.warn(e); }
      try {
        this.riftLoading = false;
        LoadingScreen.setProgress(55, 'Weaving rift chaos…');
        this.buildRift(tier, biome, mix);
        const w = G.world;
        LoadingScreen.setProgress(75, 'Empowering champions…');
        await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
        LoadingScreen.setProgress(90, 'Igniting the beacon…');
        await warmLevelArt(w);
        releaseLevelArt(biome);
        LoadingScreen.setProgress(100, 'Arriving…');
      } finally { await LoadingScreen.hide(); }
    }, 40);
  },
  /** A rift level: a small maze and a BOSS ROOM arena of a standard biome, as deadly as depth 500 + 10 T, no boss until the quota. */
  buildRift(tier, biome = BIOME_BY_ID.catacombs, mix = null, seed = G.riftSeed ?? (Math.random() * 1e9) | 0) {
    const c = G.char, old = G.world, depth = riftDepth(tier), lvl = riftLevel(tier);
    const tileset = mix ? mixedTileSet(biome, mix, Math.random() < 0.5) : biomeTileSet(biome);
    keepTileSets(tileset);
    const gen = generateDungeon(depth, biome, tileset, seed, { rift: true, raid: true, small: true, density: RIFT_DENSITY });
    const world = new World('dungeon', { map: gen.map, tileset, biome, depth, props: gen.props, torches: gen.torches, wallHangings: gen.wallHangings, looks: gen.looks, townTiles: null, buildings: [] });
    world.rooms = gen.rooms || [];
    world.riftHold = true; // rift monsters keep the old Endless Torment life (data/depth.js riftHold)
    world.chests = gen.chests.map((ch) => ({ ...ch, opened: false, reach: 1.3, use() { if (this.opened) return; this.opened = true; sfx('chest'); sfx('gold'); dropChest(world, this, depth); sparkle(this.x, this.y, 20, '#ffd060', 20, 0.5); } }));
    // Spawn 1-2 Pylons in rooms away from the start (a room's middle in tiles: its cx/cy are the maze chunk's index,
    // which put every pylon in the map's top corner, often in the wall, and auto-play walked at it for good)
    const pylonRooms = shuffle((gen.rooms || []).filter((r) => r.mx > 0 && Math.hypot(r.mx - gen.start[0], r.my - gen.start[1]) > 8));
    const chosenPylons = shuffle(PYLONS.slice()).slice(0, 2);
    for (let pi = 0; pi < chosenPylons.length && pi < pylonRooms.length; pi++) {
      const pdef = chosenPylons[pi];
      const pr = pylonRooms[pi];
      const [px, py] = gen.map.walkable(pr.mx, pr.my) && gen.map.circleFree(pr.mx, pr.my, 0.3) ? [pr.mx, pr.my] : gen.map.randomNear(pr.mx, pr.my, 2.5);
      if (!gen.map.walkable(px, py)) continue;
      world.chests.push({
        x: px, y: py, opened: false, reach: 1.5, dot: pdef.color, pylon: true,
        label: pdef.name,
        // a crystal spire in a bronze tripod, in the pylon's colour, dark once spent (gfx/props3d.js); a chest until it loads
        draw(ctx, sx, sy) {
          this._lit = this._lit === undefined ? 1 : this._lit + ((this.opened ? 0 : 1) - this._lit) * Math.min(1, (G.dt || 0) * 1.5);
          if (!drawProp3D(ctx, 'pylon', sx, sy, { color: pdef.color, lit: this._lit * (0.85 + Math.sin(G.time * 3 + px) * 0.15), halo: this._lit, sink: (1 - this._lit) * 5 })) return false;
          if (this._lit > 0.05) addLight(this.x, this.y, 2.6, 0.6 * this._lit, 40, pdef.color);
        },
        use() {
          if (this.opened) return;
          this.opened = true;
          this.label = `${pdef.name} (Spent)`;
          activatePylon(world, pdef);
        },
      });
    }
    const [sx, sy] = gen.start;
    let tp = gen.townPortal || [sx + 1.6, sy - 0.6];
    if (!gen.map.walkable(tp[0], tp[1])) tp = gen.map.randomNear(sx, sy, 2);
    const exit = { x: gen.exit[0], y: gen.exit[1], type: 'exit', active: false, color: '#5a5a60', reach: 1.6, label: 'Sealed Exit', use: () => this.useExit(world, exit) };
    world.portals = [{ x: tp[0], y: tp[1], type: 'town', active: true, color: '#3a8aff', reach: 1.6, label: 'Town Portal', use: () => this.useTownPortal() }, exit];
    for (const s of gen.spawns) {
      if (s.rank === 'raid' || s.rank === 'boss') continue; // the Guardian stirs at the quota (game/rifts.js)
      const variant = Math.random() < 0.4 ? 1 : 0, trait = rollTrait(world, Math.min(depth, 500));
      for (let i = 0; i < s.n; i++) {
        const [x, y] = i === 0 ? [s.x, s.y] : gen.map.randomNear(s.x, s.y, 1.6);
        const rank = s.rank === 'unique' ? (i === 0 ? 'unique' : 'normal') : s.rank;
        const m = makeMonster(world, s.arch, biome, lvl + (rank === 'normal' ? 0 : 1), rank, x, y, variant, s.look);
        if (s.rank === 'unique' && i > 0) { m.affixes = []; m.name = m.name + ' Minion'; }
        if (trait && (i === 0 || ['hunter', 'phaser', 'burrower'].includes(trait))) applyTrait(m, trait);
        world.add(m);
      }
    }
    world.roster = [...new Set(gen.spawns.filter((s) => s.arch && !['raid', 'boss'].includes(s.rank)).map((s) => s.arch))];
    world.rift = createRiftRun(world, gen, tier, {
      onWin: () => { exit.active = true; exit.color = '#20e0ff'; exit.label = 'Exit — onward or home'; addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#20e0ff', 5)); sfx('gate'); UI.refresh(); this.autosave(); },
      onFail: () => this.autosave(),
      onBack: () => { if (G.world === world) { stopMusic(); this.enterTown(); UI.log(`The Rift threw you back into Herrington Hollow. Tier ${tier} waits at the gate.`, '#a0f0ff'); } },
    });
    c.rifts.runs = (c.rifts.runs || 0) + 1;
    world.onBossAwake = (m) => { UI.centerMsg(m.name, `${m.title}${m.raid && m.raid.mods.length ? ' · ' + m.raid.modText() : ''}`, 3); sfx('boss'); };
    world.onBossKilled = () => {}; // riftWin handles it
    this.setWorld(world, gen.start, old);
    world.darkK = Math.max(world.darkK || 0, 0.25);
    HUD.setArea('Abyssal Rift', `Tier ${tier} · ${biome.name} · as deadly as Depth ${depth}`);
    playMusic('wilds', { delay: 2 }); setAmbience(biome.id);
    UI.centerMsg('ABYSSAL RIFT', `Tier ${tier} · ${fmtTime(world.rift.limit)} on the clock`, 3);
    UI.log(`<b style="color:#20e0ff">Abyssal Rift Tier ${tier}</b> (${biome.name}, as deadly as Depth ${depth}): slay ${Math.round(100 * RIFT_QUOTA)}% of the rift's monsters to wake the Guardian in the arena, and slay it before the clock runs out. Faster wins open more tiers.`, '#a0f0ff');
    this.autosave();
  },
  /** The exit of a closed rift: on to the next tier, or home. opts.auto: auto-play's call (opts.town: it wants to shop). */
  riftExit(world, opts = {}) {
    const R = world.rift, next = Math.min(riftOpen(), R.result ? R.result.next : R.tier + 1);
    if (Auto.on) Auto.transitT = 3;
    if (opts.auto) { // on to the next tier, or the highest open one it is ready for when that is still a climb; else home
      const go = Auto.riftReady(next) ? next : Auto.riftTier();
      if (opts.town || go <= R.tier) { UI.log(opts.town ? 'Auto-play heads back to town to trade.' : `Auto-play judges Tier ${next} too deadly for now and heads home.`, '#8fe0ff'); sfx('portal'); this.enterTown(); }
      else this.enterRift(go);
      return;
    }
    Rifts.results(R, { onNext: () => this.enterRift(next), onTown: () => { sfx('portal'); this.enterTown(); }, next });
  },
  /** Death in a rift: back to town with no Defiance, the descent untouched. */
  riftDeath(src) {
    const c = G.char, R = G.world?.rift;
    c.deaths = (c.deaths || 0) + 1;
    if (c.rifts) c.rifts.deaths = (c.rifts.deaths || 0) + 1;
    if (R) riftDeathPenalty(G.world);
    if (!R || R.left <= 0) {
      if (R && !R.done) R.failed = true;
      G.smiteArmed = false;
      const killer = src ? (src.owner ? src.owner.name : src.name) : null;
      stopMusic();
      this.autosave();
      setTimeout(() => {
        deathScreen(R ? riftDepth(R.tier) : 500, killer, () => {
          const p = G.player;
          p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
          this.enterTown();
          UI.log(`The Rift collapsed. Tier ${R ? R.tier : 1} waits at the gate.`, '#a0f0ff');
        }, { where: `in Abyssal Rift Tier ${R ? R.tier : 1}`, note: 'The timer ran out from death penalties. Try the tier again, or a lower one.' });
      }, 1500);
      return;
    }
    // Time remaining: respawn at start with brief invulnerability
    const p = G.player;
    setTimeout(() => {
      p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
      if (G.world?.gen?.start) {
        p.x = G.world.gen.start[0];
        p.y = G.world.gen.start[1];
      }
      p.invuln = 4;
      UI.centerMsg('RESPAWNED', 'Return to the fight before the timer expires', 2.0);
    }, 1500);
  },

  // ------------------------------------------------------------ VELSCOUR UNBOUND & UNBOUND EXPLORATION (docs/ENDGAME.md)
  /** 1 Abyssal Key (or free when reached via descent / Hearthstone): the rematch on his throne at Floor 100 with the Court of the Abyss. */
  async enterUnbound(floor = 100, costKey = true) {
    const c = G.char;
    if (costKey && !unboundReady(c)) { UI.log(`<b style="color:#20e0ff">Velscour Unbound</b> needs 1 Abyssal Key (you hold ${keysOf(c)})${endgameUnlocked(c) ? '' : ' and Velscour slain at Depth 500'}. Keys drop from Abyssal Rift Guardians and high Bosses.`, '#a0f0ff'); sfx('error'); return false; }
    if (costKey) spendUnboundKey(c);
    if (costKey && hearthPortalActive()) closeHearthPortals();
    const depth = 500, biome = BIOME_BY_ID.throne;
    LoadingScreen.show({
      title: 'VELSCOUR UNBOUND',
      subtitle: 'Unbound Climax · Floor 100',
      text: 'Velscour Unbound — Floor 100…',
      progress: 10
    });
    try {
      LoadingScreen.setProgress(30, 'Unsealing the throne room…');
      await this.loadLevelArt(biome);
      G.unboundNext = true;
      LoadingScreen.setProgress(55, 'Rebuilding the court…');
      this.buildDungeon(depth, biome);
      const w = G.world;
      w.unboundExploration = { floor: 100, active: true };
      LoadingScreen.setProgress(75, 'Awakening the demon lord…');
      await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : []), ...(w.velscour ? w.velscour.courtArt || [] : [])], true).catch((e) => console.warn(e)); // (his court steps in later)
      LoadingScreen.setProgress(90, 'Preparing the battleground…');
      await warmLevelArt(w);
      releaseLevelArt(biome);
      const p = G.player;
      if (w.velscour && p) {
        const [x, y] = w.map.nudge(22.5, 26.5, 0.4);
        p.x = x; p.y = y; p.path = null; p.moveTarget = null; p.attackTarget = null;
        for (const s of w.creatures) if (s.team === 'player' && s !== p) [s.x, s.y] = w.map.randomNear(x, y, 1.5);
        w.map.reveal(x, y, 30);
        camera.follow(x, y, 0, true);
      }
      UI.log('<b style="color:#ff4020">Velscour Unbound.</b> The key turns; the Demon Lord rises with his court at his side. There is no practice here.', '#ffb0a0');
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e); G.unboundNext = false;
      if (costKey) c.keys = (c.keys || 0) + 1; // the key comes back
      UI.log('The abyss rejected the key. Try again.', '#ff8060');
    } finally {
      await LoadingScreen.hide();
      this.autosave();
    }
    return true;
  },

  /** Step into an Unbound Exploration floor (1..100). costKey is true only when starting or re-entering from town. */
  async enterUnboundExploration(floor = 1, costKey = true) {
    const c = G.char;
    floor = clamp(floor | 0, 1, MAX_UNBOUND_DEPTH);
    if (floor === MAX_UNBOUND_DEPTH) {
      return this.enterUnbound(100, costKey);
    }
    if (costKey && !canEnterUnbound(c)) {
      UI.log(`<b style="color:#20e0ff">Unbound Exploration</b> requires 1 Abyssal Key (you hold ${keysOf(c)}). Keys drop from Abyssal Rift Guardians and high Bosses.`, '#a0f0ff');
      sfx('error');
      return false;
    }

    if (costKey) spendUnboundKey(c);
    if (costKey && hearthPortalActive()) closeHearthPortals();

    const depth = unboundDepth(floor);
    const biome = drawBiome(c, depth);
    const mix = mixPartner(biome);

    if (this._enteringDungeon) return;
    this._enteringDungeon = true;
    if (this.unsealSfxTimer) { clearTimeout(this.unsealSfxTimer); this.unsealSfxTimer = null; }

    LoadingScreen.show({
      title: 'UNBOUND EXPLORATION',
      subtitle: `Floor ${floor} · Hardmode Depth ${depth}`,
      text: `Descending into Unbound Floor ${floor} — ${biome.name}…`,
      progress: 10
    });
    sfx('portal');

    setTimeout(async () => {
      try {
        LoadingScreen.setProgress(25, `Mapping ${biome.name}…`);
        await this.loadLevelArt(biome, mix);
      } catch (e) { console.warn(e); }
      try {
        LoadingScreen.setProgress(50, 'Forging abyssal labyrinth…');
        G.unboundExplorationFloor = floor;
        this.buildDungeon(depth, biome, mix);
        const w = G.world;
        LoadingScreen.setProgress(75, 'Summoning inhabitants…');
        await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
        LoadingScreen.setProgress(90, 'Preparing the veil…');
        await warmLevelArt(w);
        releaseLevelArt(biome);
        LoadingScreen.setProgress(100, 'Arrived.');
      } catch (e) {
        console.warn(e);
        G.unboundExplorationFloor = null;
        if (costKey) c.keys = (c.keys || 0) + 1;
        UI.log('The abyss rejected your passage.' + (costKey ? ' Key refunded.' : ''), '#ff8060');
      } finally {
        await LoadingScreen.hide();
        this.spawnPlayer(G.world);
        this._enteringDungeon = false;
        this.autosave();
      }
    }, 40);
    return true;
  },

  /** Cleared exit in Unbound Exploration: advance to next floor directly, or offer checkpoint town return */
  unboundExit(world) {
    const floor = world.unboundExploration?.floor || 1;
    const c = G.char;
    const next = floor + 1;
    if (c.unboundExploration) {
      c.unboundExploration.currentFloor = next;
      c.unboundExploration.deepest = Math.max(c.unboundExploration.deepest || 1, next);
    }
    this.autosave();

    if (isUnboundCheckpointFloor(floor)) {
      UI.dialog({
        title: `Unbound Checkpoint: Floor ${floor} Cleared`,
        html: `<p>A resonant checkpoint awakens! Your progress to <b style="color:#20e0ff">Floor ${next}</b> is secured.</p><p class="dim">You may return to town freely or press deeper into the Unbound Depths without spending a key.</p>`,
        closable: false,
        cls: 'portal-choice',
        buttons: [
          {
            label: 'Return to Town',
            fn: () => {
              sfx('portal');
              this.enterTown();
            }
          },
          {
            label: next === MAX_UNBOUND_DEPTH ? 'Face Velscour Unbound (Floor 100)' : `Descend to Floor ${next}`,
            cls: 'red',
            fn: () => this.enterUnboundExploration(next, false)
          }
        ]
      });
    } else {
      sfx('gate');
      UI.log(`<b style="color:#20e0ff">Unbound Floor ${floor} Cleared.</b> Descending directly to Floor ${next}…`, '#a0f0ff');
      this.enterUnboundExploration(next, false);
    }
  },

  /** Death in Velscour Unbound / Unbound Exploration: back to town; no Defiance, key is spent. */
  unboundDeath(src) {
    const c = G.char;
    c.deaths = (c.deaths || 0) + 1;
    G.smiteArmed = false;
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    stopMusic();
    this.autosave();
    const w = G.world;
    const isExploration = !!w?.unboundExploration && w?.unboundExploration?.floor < MAX_UNBOUND_DEPTH;
    const floor = w?.unboundExploration?.floor || 100;
    setTimeout(() => {
      deathScreen(w ? w.depth : FINAL_DEPTH, killer, () => {
        const p = G.player;
        p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
        this.enterTown();
        if (isExploration) {
          UI.log(`You fell in Unbound Exploration Floor ${floor}. Return to your last reached checkpoint (or use an active Hearthstone portal) with an Abyssal Key.`, '#ffb0a0');
        } else {
          UI.log('Velscour Unbound keeps his throne. An Abyssal Key buys another try.', '#ffb0a0');
        }
      }, {
        where: isExploration ? `in Unbound Exploration Floor ${floor}` : "on Velscour's throne",
        note: isExploration
          ? 'Your gear, levels and skills endure. Return to your last reached checkpoint milestone (or use an active Hearthstone portal) with an Abyssal Key.'
          : 'Your gear, levels and skills endure, and your descent is untouched. The Abyssal Key is spent.'
      });
    }, 1700);
  },

  hudAction(act) {
    switch (act) {
      case 'inventory': toggleInventory(); break;
      case 'character': case 'stats': toggleCharacter(); break;
      case 'skills': toggleTree(); break;
      case 'talents': toggleTalents(); break;
      case 'book': toggleBook(); break;
      case 'quest': toggleQuest(); break;
      case 'menu': pauseMenu(); break;
      case 'auto': Auto.toggle(); break;
    }
  },

  // ------------------------------------------------------------ frame
  update(dt) {
    const w = G.world, p = G.player;
    if (!w || !p) return;
    const ui = UI;
    if (!ui.modal) {
      if (input.consume('KeyI')) toggleInventory();
      if (input.consume('KeyC')) toggleCharacter();
      if (input.consume('KeyK')) toggleTree();
      if (input.consume('KeyT')) toggleTalents();
      if (input.consume('KeyB')) toggleBook();
      if (input.consume('KeyQ')) toggleQuest();
      if (input.consume('KeyH')) useHearth();
      if (input.consume('F1')) helpDialog();
      if (input.consume('KeyP')) Auto.toggle();
      if (input.consume('KeyG')) unleashMadness();
      if (input.consume('KeyF')) toggleSmite();
      if (input.consume('Tab') || input.consume('KeyM')) G.showAutomap = !G.showAutomap;
      if (input.consume('Escape')) {
        if (G.smiteArmed) G.smiteArmed = false;
        else if (ui.anyOpen()) ui.closeAll();
        else if (G.showAutomap) G.showAutomap = false;
        else pauseMenu();
      }
    } else if (input.consume('Escape')) {
      const top = UI.screensEl.lastElementChild;
      if (top && top.querySelector('.dialog-box')) top.dispatchEvent(new PointerEvent('pointerdown'));
    }
    this.tickPick(dt);
    Auto.tickDest(dt); // auto-play's Standard/Breach menu in town
    const pauseMenus = G.settings.pauseMenus !== false && w.kind === 'dungeon' && ui.anyOpen();
    G.paused = ui.modal || pauseMenus;
    Cine.update(G.paused ? 0 : dt);
    if (G.cine && !G.paused) {   // a cut scene (game/cinema.js): no input, no auto-play, no monster thinks; the scene's actors move
      input.endFrame();
      cineTick(w, dt);
      // a scene this hero has seen plays at 20x (Cine.fast; Settings > "Don't skip cutscenes" keeps it at 1x)
      for (let i = 1; i < CINE_FAST && Cine.fast && G.cine && G.world === w; i++) { G.time += dt; Cine.update(dt); cineTick(w, dt); }
    } else if (G.hitStop > 0) { G.hitStop -= dt; controls.update(0); }
    else if (!G.paused) {
      Auto.noteInput();
      controls.update(dt);
      Auto.update(dt);
      // auto-play (or a click) may have taken the hero through a portal: the world he left stops here, or its rules run on
      // him in the new one (the Breach's wards put him back at his last Breach spot, off the edge of town: a black town)
      if (G.world !== w) return;
      w.update(dt);
      if (G.world !== w) return;
      if (w.overworldScenario) w.overworldScenario.update(dt);
      if (w.map.c3struct && !w.map.sky) castle3dTick(w, dt);
      ambushTick(w, dt);
      phQuestTick(dt);
      if (w.kind === 'town') { if (!w.bellmourn) townTick(w, dt); } else if (!w.sky && !w.seaRun) happeningsTick(w, dt);
      if (w.rift) riftTick(w, dt); // the Abyssal Rift's clock (game/rifts.js)
      if (w.heresy) heresyTick(w, dt); // the Heresies as monsters appear, the Legion's hellgates (game/heresies.js; the Breach has no happenings tick)
      madnessTick(dt);
      hearthTick(dt);
      spectateTick(w, dt); // gilded critters, the SMITE reticle (game/spectate.js)
      footsteps(p, w.kind === 'town' ? 'dirt' : STEP_SURFACE[w.biome && w.biome.id] || STEP_SURFACE[w.biome && w.biome.base] || 'stone');
      Meter.tick(dt);
      if (w.kind === 'dungeon' && G.char) G.char.sealT = (G.char.sealT ?? SEAL_GAP) + dt; // the sealed treasure clock (loot.js)
    } else {
      input.endFrame();
    }
    if (!G.cine) camera.follow(p.x, p.y, dt);
    camera.update(dt);
    if (!!G.cine !== hudCine) { hudCine = !!G.cine; HUD.show(!hudCine); if (G.touch) TouchUI.show(!hudCine); }
    if (G.hurtFlash > 0) G.hurtFlash = Math.max(0, G.hurtFlash - dt * 2.5);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 3.5);
    HUD.update(dt);
    if (G.touch) TouchUI.update();
    // hovering things -> cursor
    G.canvas.style.cursor = G.hover ? 'pointer' : '';
    saveT += dt;
    if (saveT > 30) this.autosave();
  },

  render() {
    const w = G.world;
    if (!w) return;
    // first person (Settings) draws through the hero's eyes; until three.js is in, and everywhere else, the usual view
    if (!(fpWanted(w) && renderFirstPerson(G.ctx, w))) { fpRelease(); renderWorld(G.ctx, w); }
    if (G.showAutomap) {
      const W = G.W * G.dpr, H = G.H * G.dpr;
      if (!automapCanvas || automapCanvas.width !== W || automapCanvas.height !== H) automapCanvas = makeCanvas(W, H);
      drawMinimap(w, 0, automapCanvas, true);
      const ctx = G.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 0.9; ctx.drawImage(automapCanvas, 0, 0); ctx.globalAlpha = 1;
    }
  },
};

export { Monster, CLASSES, fmtInt, randi };

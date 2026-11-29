# Rules for the spell-effect workers (read fully)

You are one of four parallel workers writing the 60 new spell effects for VELSCOUR. The infrastructure is committed
(commit 0c8a9c8): src/gfx/fxkit.js (toolkit), src/gfx/spellfx.js (registry + hook dispatch: READ ITS HEADER COMMENT),
src/gfx/spellfx_all.js (loads the 5 themed files), src/gfx/spellfx_storm.js (the worked example: L1 forkbolt, ForkStrike,
DEFS shape). Hooks are already wired in skillrun.js, hazards.js, shapes.js, combat.js, creature.js, monster.js, render.js.

## Files
- Edit ONLY your own themed file(s) (named in your assignment). You may add helper modules named
  src/gfx/spellfx_<yourtheme>_*.js imported from your themed file. Other workers edit the other themed files at the
  same time in the same working tree: never touch them, never touch shared files (fxkit.js, spellfx.js, vfx.js,
  hazards.js, skillrun.js, combat.js, monster.js, creature.js, render.js, heldart.js, data files, tests).
- If a hook you need is missing, work within the existing hooks; if truly impossible, describe the exact shared change
  you need in your final report (the lead will add it). Do not git commit; the lead commits.
- Your file must `export const DEFS = { fx: {...}, skill: {...}, shapes: {...}, hooks: {...} }` (see spellfx.js header
  and the storm example). Keys of `skill` are skill names ('Meteor') or 'class:Skill Name' when names are shared.

## Code rules
- Plain ES modules, 2-space indent, single quotes, dense code, short comments only where non-obvious. Match the repo.
- NEVER use an imported game binding at module top level (import cycles through creature.js / hazards.js): only inside
  functions. Don't `extends` an imported class. Game modules you may import (inside functions only): ../game/combat.js
  (hit, aoe), ../game/hazards.js (lineTargets, coneTargets, Area, explode...), ../core/audio.js (sfx).
- Use fxkit.js primitives (glow, hot, ring, streak, star, puffSprite, tongueSprite, forkBolt, drawBolt, Ribbon, noise2,
  curl, refractRing, lens, shimmer, runePath, addFx, light, flash, fxN, deep, castFlare...) and vfx.js (spawn, addEffect,
  addDecal, elem, smoke, burst). New particle types (drawn by vfx): 'spark' (velocity streak, ramp), 'puff' (textured,
  p.v 0-3 variant, p.ramp colours over life, p.alpha, p.rot, p.sq), 'ember' (flicker, p.ramp, p.seed, p.fl), 'flake'
  (flutter rhombus, p.long), 'tongue' (flame tongue, p.ramp, p.v 0-2), 'pop' (floor ring, size->size1, p.w). Any
  particle may have `upd(p, dt)` (return false to kill) for steering (curl drift, attraction, orbit).
- Effects: objects { update(dt) -> alive, draw(ctx), add?: bool } added with addFx(e, layer) ('top' default, 'ground'
  for floor marks under bodies). If e has drawCore(ctx), that part is also drawn on the 'emissive' layer AFTER the
  dungeon's darkness pass (use it only for small white-hot cores so they glow through the dark). In draw(), set
  ctx.globalCompositeOperation yourself when mixing normal (dark underlays, smoke) and 'lighter' parts; leave
  globalAlpha at 1 when done. Positions: tiles (x, y) + z px; world px via isoX/isoY (fxkit exports them; world px are
  camera-independent, so paths may be built once in world px).
- Spells that leave the hero start at castOrigin(p, ang) from '../gfx/heldart.js' (the staff/wand tip, gun muzzle,
  blade): returns [x, y, z]. The user asked for this explicitly: effects come out of the weapon, not the chest.
- Performance: a frame of a busy fight must stay cheap. Per effect instance at most ~120 particles on desktop (fxN()
  halves on phones), no canvases created per frame, gradients per frame only for a few big shapes, distortion passes
  (refractRing/lens/shimmer) only on big moments (they are budgeted). Effects must end (no immortal effects).
  Generic hooks (by element) fire very often (every explosion, every hit): keep those light.
- Accessibility: full-screen flashes only via flash() (honours reduceFlashing), small amounts (<= 0.2).
- Gameplay shape = hitbox: an area effect's footprint must match the damage radius it represents.

## Craft (from the research; apply it)
- Every effect: anticipation -> impact -> dissipation, non-linear (fast in, short peak, long soft tail). Randomise
  lifetimes/sizes so nothing dies in sync; fade in and out, never pop.
- Value first: the brightest, sharpest pixels at the focal point (impact / leading edge). Hot cores near-white,
  hue-shift toward the element's deep colour and drop value as it cools. Use deep(col) for additive bodies so light
  colours don't wash out to white on the bright floors; add a dark normal-blend underlay under glows on bright floors.
- Explosions: flash 1-3 frames at 2-3x fireball size; fireball 0.3-0.6 s; shock ring ~0.1 s after the flash; sparks
  short, gravity, velocity-stretched; smoke arrives late, outlives everything, never outruns the ring; leave a mark
  (scorch / crack / crust decal). Debris on parabolas with a ground shadow.
- Lightning on ones with varied holds, branches fade before the trunk, light the world (light()) brightly and briefly.
- Fire licks (pointed tips, round bellies), colour over life white->yellow->orange->red->smoke, embers flicker on curl.
- Void/shadow: dark non-additive shapes with one bright rim accent. Poison/hazards: bright rim + slow pulse so
  pools never read as invisible. Enemy hazards: hostile red/orange rim, timing = damage moment.
- One canonical look per element; scale loudness with power (ultimates loudest).

## Every effect needs
1. An FX registry entry: FX[id] = { name, cat, desc (how it's built, 1-2 sentences), uses (which skills/monsters),
   demo(world, hero, foes) (fires it in the showcase arena: hero on the left, ~6 still foes 2.6-5.6 tiles to the
   right), at: [3 frame numbers at 60 fps for the shots: anticipation/peak/dissipation], cls (class for the arena
   hero, default 'wizard'), biome (default 'catacombs'), focus ([dx, dy] tile offset of the shot centre from the hero,
   default [2, -0.4]) }.
2. Its wiring into the game (SKILL handlers by skill name, or HOOKS) so it really plays in the game.
3. Visual verification. Run (server already on :8123; set NODE_PATH=/opt/node22/lib/node_modules):
     OUT_DIR=<your scratch dir> node tools/tests/spellfx.js fx id1,id2,...
   and montage the PNGs (python3 tools/spellfx_montage.py out.png 3 0.6 files...)
   then LOOK at them with Read. Iterate until each effect is genuinely striking, readable and correct in the arena.
   Also shoot real casts of the skills you wired: OUT_DIR=... AT=4,12,30 node tools/tests/spellfx.js skills "class:Skill Name,..."
4. Run node tools/tests/skills.js <classes you wired> to check every skill still casts with no errors.
Use your own OUT_DIR (e.g. tools/tests/out/w_<theme>, git-ignored) so you don't collide with other workers.

## Final report (keep it short)
The ids done, the skills/monsters each is wired to, test results, the montage paths of your best shots, and any shared
change you need. Two critics (a 30-year 3D/texture veteran and a young hit-game designer) will review your shots next,
so quality matters more than speed: make each effect something you'd be proud to show.

## Round 2 additions (both critics REJECTED round 1: 3D veteran 5/10, designer 6/10)
You are a FRESH agent (no memory of round 1): read src/gfx/spellfx.js (header), src/gfx/fxkit.js and your own file
first. The lead already changed shared code:
- drawBolt (fxkit) now TAPERS strokes (trunk thick at both ends, branches thin to tips) and has a stronger halo.
- fxkit exports HOSTILE ('#ff5418'), HOSTILE_DARK ('#2a0602'), HOSTILE_HOT ('#ffd0a0'): THE colour language for every
  monster attack/hazard (a hostile red-orange + a dark hairline). Never use it for the hero's spells, and never give a
  hero's zone a solid red-orange fill with a bright rim (that reads as an enemy telegraph).
- fxkit exports hitStop(s): a 30-50 ms beat of hit-stop for the biggest landings only.
- vfx kills the spell particle types (spark, puff, ember, flake, tongue, pop) that enter a wall tile below z 60 (set
  p.free = true to opt out). Rings and shapes you draw yourself must stay within the hitbox radius (no ring running far
  past the room).
- The class cast glow now sits on the weapon tip, not the chest.
Cross-cutting critic rules to apply to every effect you touch:
- NO WHITE BLOWOUT: white only in a 2-4 px core or for <= 2 frames over an area; bodies in the deep colour at <= 0.5
  alpha; hit puffs <= 0.6x the target's width and <= 3 frames; stacked 'lighter' glows must not clip to flat white.
- No thin even-width vector strokes clashing with the painted sprites: taper strokes, whole-pixel widths, noise in
  phases (no perfect sines), a 1 px dark line under bright strokes where they cross a bright floor.
- Material must read in a STILL frame (fire licks/rolls, ice is crystalline, lava is crusted, smoke has volume).
- Give each element its own edge instead of the same thin floor ellipse.
- Shoot in varied biomes: set `biome` in your FX entries (e.g. 'void', 'frozen', 'storm', 'cathedral', 'plague',
  'molten', 'shadow', 'crystal', 'catacombs') so the dark/emissive look is tested; check the arena still finds an open
  room (the shot shows a room, not a corridor).
Budget: the account hit its usage limit in round 1. Be economical: montage several effects per image, view each image
once, at most 3 shoot-fix iterations per effect, don't re-read big files you already have. Finish with
node tools/tests/skills.js <your classes> and a short report (ids changed, what you did, test result).

## Round 3 additions (round 2: both REJECTED, but closer: veteran 6/10, designer 7/10)
New shared tools from the lead (fxkit.js):
- floorPath(x, y, r) / onFloor(ctx, x, y, r, fn): a cached Path2D of the floor tiles within r tiles of (x, y), to clip
  rings, novas, fronts and ground glows to the room. EVERY ground ring/nova/front must be clipped (critics: rings over
  the back wall into the void, flames on wall faces, orbs and splats outside the floor, bolts across wall tops). A front
  must END at a wall, never trace along the wall's base. Monster beams stop at walls (map.rayLength).
- An additive budget scales glow/hot/ring/star/streak/floorGlow and glow particles when many effects are live (fxK()),
  0.82x on phones. Don't fight it; keep big white areas out of your effects anyway.
- castFlare is now <= 10 px and 3 frames; don't add your own hot()/white glow at the hero's weapon on cast (the critics:
  "you lose your own character every cast").
- A hazard with drawEdge(ctx) gets it called after ALL effects (render.js): monsters' telegraph edges stay readable.
Shots: re-shoot your effects in the same biomes; check every frame for wall leaks and for the caster staying visible.

## PHASE 2 (every class's abilities, by family)
The 60 effects are done and merged (both critics approved). Now the user asked: "go back through all the different
abilities for every class, and see if you can improve their look significantly". 122 of 684 skills have bespoke
handlers; the rest still use the game's plain default looks (a 3-stroke Slash arc for melee, a dashed ellipse aura, a
plain Ring + burst for buffs, Column + sparkle for heals, a Ring for summons, ring+glow novas, simple projectile shapes).
You upgrade one FAMILY's default look so every class using it improves at once, in your own new file.
- New generic hooks (src/gfx/spellfx.js fxGen; a skill's own handler of the same name is asked first, then HOOKS[name],
  then the old default): melee(p, a, range, arc, fx, E, i, sk, el) for every melee swing strike (fx: slash, smash,
  thrust, spin, claw, bite...); buffCast(p, sk, E, el, fx, buff) the burst when a buff is cast; aura(ctx, au) a buff's
  aura every frame (au.src the caster, au.buff {id, fx, t, max, transform...}, au.E, au.t); heal(p, sk, E, el);
  summonCast(p, sk, x, y, E, n); leapTick(lp, dt) every frame of a leap (lp.src, lp.k 0..1, lp.sx/sy/tx/ty, lp.fx, lp.E;
  its landing blast already goes through the blast hooks); dashTick(d, dt) every frame of a dash/charge (d.src, d.ang,
  d.fx, d.E); dashHit(d, c); nova(nw) for every NovaWave (nw.x/y/r/dur/fx/el/E/src; return true replaces its default
  rings+particles: keep a visible ring at the hitbox radius); erupt(fs, x, y) each step of a fissure; rainDraw(ctx, rn,
  f, x, y) each falling piece of a rain; strike(x, y, E, p, i, fx); curse(x, y, r, E, p, fx, el); blink(p, x0, y0, x1,
  y1, E, fx). Return true to replace the default; your hook must check the fx/kind it handles and return false otherwise.
  Projectiles: SHAPES[fx] = { draw(ctx, x, y, a, s, E, t, extra), trail(x, y, z, E, dt, s) } replaces drawShape/trail for
  that fx name for EVERY user (heroes and monsters). NEVER register SHAPES for fx names that have bespoke art already:
  hammer, tshield, pshield, dkblade, dkskull, dagger3, kunai, shuriken, caltrop, rang, chakram, n_*, prism, serpent,
  plasma, and the Astronomer's (starmissile, stardust, comet, flare, gravorb...: see gfx/cosmos.js drawCosmic).
- Don't change skills that already have a bespoke SKILL handler (spellOf(sk) non-null): their handler runs first anyway.
- Preserve class identity: the class signature systems, 3D models (beasts, hammers, shields, boomerangs, runeblade,
  phoenix, totem, dragons), the Bard's notation and the Astronomer's cosmos stay as they are; you upgrade the plain
  generic defaults around them.
- Keep generic hooks cheap (they run for every monster too where shared: shapes, novas, melee of the hero only).
- Shots: real casts are what count here: `AT=4,10,20 OUT_DIR=<dir> node tools/tests/spellfx.js skills "class:Skill,class:Skill,..."`
  (6-12 skills per run, a spread of classes and elements). Also give 3-4 representative FX demo entries (FX ids prefixed
  with your family, e.g. 'melee_slash') so the showcase covers the family.
- Same critics will review real-cast sheets of your family. Same craft rules as before (no white blowout, taper, value
  first, material reads in a still, floor clips, hostile palette never on hero effects, the caster never hidden).

## PHASE 2, round 2 additions (round 1: both critics REJECTED at 6.5/10; their notes per family are in your prompt)
Cross-cutting rules from the round 1 review:
- PHYSICAL IS NOT BLUE. Physical blows are warm steel (edge ~#f4ecd8, body ~#b8a890, low saturation); blue is for cold
  only. Where one family serves many classes, tint the rim by the class's accent (Barbarian ember, Monk saffron, Paladin
  gold, Dragoon steel, Death Knight by its element, Rogue/Ninja shadow) so classes keep their identity.
- NOTHING MAY BE WEAKER THAN ITS BEFORE. Compare every row with its plain-look frame (p2c_<family>_before) at the same
  frame: if the old look had a fat pillar, a visible column or glowing motes at that moment, the new one must read at
  least as strongly at that moment.
- READ AT ROOM SCALE. The sheets show whole rooms (1280x720, the hero ~60 px tall): the peak frame must read at that size.
- EVERYTHING ON THE GROUND STAYS ON WALKABLE FLOOR (onFloor / floorPath, per-angle wall rays): no spikes on wall tops,
  no pools under wall bases; a moving front stops at the first wall (a small burst there).
- NO UI-LIKE SHAPES (corner brackets, reticles, perfect even ellipses with hard rims): they read as HUD, not magic.
- Hero telegraphs (a rain's target ellipse) take the class/element colour, never the hostile red-orange.

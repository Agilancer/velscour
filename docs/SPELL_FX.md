# The spell effects pass

Sixty new particle effects for heroes and monsters: lightning, explosions, fire, lasers, arcane and void, frost, holy,
blood and poison, and the monsters' telegraphs and auras. Five new skills were made to show them off. Spells now leave
from the weapon in the hero's hand, not from the middle of his body.

The user asked for this on November 28, 2026. The brief:
- research particle effects in Diablo-style action RPGs;
- come back with 60 new ideas for characters and enemies: new, awe-inspiring, cinematic ways to draw lightning,
  explosions, fire, laser beams and arcane spells, on top of what the game already had;
- create new abilities where an effect suits one;
- review the work with two critics, a 30-year veteran of 3D modelling, textures and game design, and a young hit-game
  designer, and keep iterating until they approve;
- make spell effects come out of the tops of wands and staffs, or the weapon's blade, not the chest;
- show lots of screenshots, then PR and merge.

## Contents

1. [What the research said](#1-what-the-research-said)
2. [How it is built](#2-how-it-is-built)
3. [Spells leave from the weapon](#3-spells-leave-from-the-weapon)
4. [The 60 effects](#4-the-60-effects)
5. [The new abilities](#5-the-new-abilities)
6. [Settings, performance, accessibility](#6-settings-performance-accessibility)
7. [Tests and screenshots](#7-tests-and-screenshots)
8. [Adding an effect](#8-adding-an-effect)
9. [The critics](#9-the-critics)

## 1. What the research said

Two research passes covered:
- Diablo II, III and IV, Path of Exile 1 and 2, Last Epoch, Grim Dawn, Torchlight, Lost Ark, Hades and Vampire Survivors;
- the craft literature: Riot's VFX style guide, the GDC VFX bootcamp (Keyser/Chamberlain), Julian Love's "The VFX of
  Diablo", Eiserloh's "Juicing your cameras", Vlambeer's "Art of screenshake", Sakurai's hit-stop column,
  realtimevfx.com breakdowns, and Gilland's "Elemental Magic".

The rules every effect here follows:
- **Gameplay first.** Visual impact matches gameplay impact. An area effect's footprint is its hitbox. Effects near
  the player stay simple.
- **Three beats.** Anticipation, impact, dissipation, timed non-linearly: fast in, a short peak, a long soft tail.
  Lifetimes and sizes are randomised so nothing dies in sync. Effects fade in and out, never pop.
- **Value before colour.** The brightest, sharpest pixels sit at the focal point (the impact, or the leading edge).
  Hot cores are near-white and cool toward the element's deep colour as they fade.
  - An additive body uses a deeper colour than its glow (`deep()`), or a light colour washes out to white on the
    bright floors.
  - A dark underlay in normal blend sits under the glow; a glow reads brighter against a darker neighbour.
- **Explosion order.**
  - A flash for 1-3 frames at 2-3x the fireball's size.
  - The fireball, for 0.3-0.6 s.
  - The shock ring, about 0.1 s after the flash.
  - Sparks: short-lived, pulled down by gravity, stretched along their velocity.
  - Smoke arrives late, outlives everything and never outruns the ring.
  - It leaves a mark: a scorch, a crack or a crust.
- **Lightning on ones.** The bolt is redrawn with varied holds (2, then 1, then 3 frames). Branches fade before the
  trunk, and the trunk erodes into motes. It lights the world, brightly and briefly. One canonical bolt shape is reused
  everywhere.
- **Fire licks and rolls.** Pointed tips, round bellies. Colour over life runs white, yellow, orange, red, then smoke.
  Embers flicker on a curl-noise flow.
- **Void is dark.** Non-additive shapes with one bright rim accent. Poison pools get a bright rim and a slow pulse so
  they never read as invisible. Enemy hazards get a hostile rim, and the telegraph fills exactly at the damage moment.
- **Permanence and restraint.** Marks linger. Full-screen flashes stay small and honour "Reduce flashing effects".

## 2. How it is built

The work is plain Canvas 2D, like the rest of the game: no shaders and no build step.

- **`src/gfx/fxkit.js`, the toolkit.**
  - Colour-keyed raster sprites: hot cores, soft rings, anamorphic streaks, star flares, four lumpy puff textures and
    three flame-tongue shapes.
  - Lightning paths: `jagPts` (midpoint displacement) and `forkBolt` (a trunk with branches and twigs), drawn by
    `drawBolt` in halo, body and core passes.
  - `Ribbon` trails, value noise and curl noise, and stroke runes (`runePath`).
  - The screen-space distortion pass:
    - `refractRing`, a shockwave bending the scene;
    - `lens`, gravitational lensing;
    - `shimmer`, heat haze.

    It copies what is already drawn, GPU to GPU into a scratch canvas with no pixel read-back, then draws it back
    scaled or sliced inside a clip. It is budgeted per frame.
  - `castFlare`, a muzzle flash where a spell leaves the weapon.
  - `addFx`. An effect with a `drawCore` gets that core drawn again on the **emissive** layer, which comes after the
    dungeon's darkness pass, so white-hot cores glow through the dark.
- **New particle types** in `vfx.js`, drawn by `drawFxParticle`:
  - `spark`: a velocity-stretched streak, white while fast;
  - `puff`: textured, with a colour ramp over its life;
  - `ember`: a flickering glow;
  - `flake`: snow, ash or feathers fluttering;
  - `tongue`: a flame tongue;
  - `pop`: a ring opening on the floor.

  Any particle may also carry an `upd(p, dt)` to steer itself, for curl drift, attraction or orbits.
- **`src/gfx/spellfx.js`, the registry and hook dispatch.** Its header lists every hook.
  - `FX`: the showcase entries.
  - `SKILL`: handlers keyed by skill name, or `class:Skill Name` where names are shared.
  - `SHAPES`: projectile looks by fx name.
  - `HOOKS`: generic effects keyed by element or fx, for blasts, hits, chains, deaths, statuses, zones, telegraphs,
    elites and monster moves.
- **Where the game calls in:**
  - `skillrun.castSkill`: a cast, wall, blink, strike or curse;
  - `hazards.js`: projectiles, delayed blasts, zones, walls, novas, beams, rains, fissures and auras;
  - `shapes.explosionFx`, `drawShape` and `trail`;
  - `combat.hit`, `chainHit` and `kill`;
  - `creature.tickStatus`;
  - `monster.js`: elites, wind-ups, blinks, phases, sweeps, boss beams, summons and rune circles.
- **The effects themselves** live in five themed files, loaded by `spellfx_all.js` from `main.js`:
  - `spellfx_storm.js`: lightning and holy;
  - `spellfx_fire.js`: explosions and fire;
  - `spellfx_beam.js`: beams, frost, blood and poison;
  - `spellfx_arcane.js`: arcane, void and shadow;
  - `spellfx_foe.js`: the monsters.

## 3. Spells leave from the weapon

`castOrigin(p, ang)` in `src/gfx/heldart.js` gives the point a hero's spell leaves from. The weapon is drawn each
frame, and its baked design records its effect points. The origin is:
- the **tip** of a staff, wand, crook or scythe, a gun's muzzle, or a crossbow's front;
- the **head** of a sword, axe, mace, spear, bow or lute, where its glow sits;
- the **fist** when nothing is held (the Monk), or for the Death Knight's flying sword.

The point is kept as an offset from the hero's feet in unflipped art, so a cast that turns the hero the same frame
still starts on the correct side.

What starts there:
- projectiles: they ease from the weapon's height down to their flight height in the first instants;
- channelled and instant beams;
- chain lightning;
- the new skills;
- a small muzzle flash (`castFlare`).

Monsters keep their old origins. Turrets and dragons have their own muzzles.

## 4. The 60 effects

The table is generated from the registry (`FX` in the five files): id, name, what it is, and where it plays.

<!-- FX-TABLE -->

## 5. The new abilities

Each new ability replaces a skill that duplicated another class's, in the same tree slot. Invested points carry over,
and the talent morphs that named the old skills name the new ones.

| Class | New skill | Replaces | Kind | What it does |
|---|---|---|---|---|
| Totem Master | **Thunderroot** | Lightning Bolt (the Wizard has one) | beam, lightning | Lightning drops from the staff and crawls along the floor as a branching Lichtenberg figure. Every foe its branches reach is struck. |
| Totem Master | **Storm Lattice** | Chain Lightning (the Wizard has one) | chain, lightning | A crackling web strung between up to six foes, ticking for 1.5 s. |
| Totem Master | **Thunderhead** | Earthquake (the Barbarian has one) | aoe, lightning | A storm cloud gathers over the target, then one great forked strike stuns everything under it. |
| Wizard | **Prismatic Refractor** | Chromatic Orb (twin of Prism Bolt) | projectile, arcane | A crystal that splits white light into seven rays fanning past its first foe. |
| Dragon Knight | **Wyrmflame Serpent** | Inferno Breath (twin of Fire Breath) | projectile, fire | A serpent of fire weaves through the pack and leaves burning ground in its wake. |

They draw their own icons (`OWN_ICON` in `src/ui/icons.js`), because the painted icon sheets are cut by tree position.

## 6. Settings, performance, accessibility

There are two toggles under Settings > Graphics:
- **Spell effects** (`G.settings.spellFx`): off gives every old look back.
- **Distortion** (`G.settings.distort`): turns off the shockwave refraction, lensing and heat shimmer.

Performance limits:
- Distortion passes are budgeted at 6 per frame on desktop and 2 on phones, with a cap on region size.
- `fxN()` halves particle counts on phones. Generic hooks, which fire on every explosion or hit, are kept light and
  rate-limited.
- Every effect ends.

Full-screen flashes go through `flash()`, which honours "Reduce flashing effects" and caps them small.

## 7. Tests and screenshots

`tools/tests/spellfx.js` runs the game frame by frame:
- `fx [ids|all]`: each effect's demo in an open arena, shot at its three moments (anticipation, peak, dissipation);
- `skills [class:Skill,...]`: real casts of named skills (`AT=4,12,30` picks the frames);
- `soak [secs]`: every effect fired over and over in a fight. It checks for errors and reports the most particles,
  effects and hazards alive at once.

Shots go to `tools/tests/out/spellfx/`, with an `index.html` to page through them.

## 8. Adding an effect

1. Write the effect in the themed file it belongs to: a class with `update(dt) -> alive` and `draw(ctx)`, plus
   `drawCore` for a hot core. Build it from the fxkit sprites and particles.
2. Wire it by a skill's name in `DEFS.skill`, or by element or fx in `DEFS.hooks`.
3. Give it an `FX` entry with a `demo(world, hero, foes)` and three shot frames.
4. Run `node tools/tests/spellfx.js fx <id>` and look at the shots. Then run `node tools/tests/skills.js <class>`.

## 9. The critics

Two critics reviewed the work. They saw contact sheets of all 60 effects (three frames each), real casts of the new
skills, and the old looks for comparison.
- **The veteran:** 30 years in the industry, specialising in 3D modelling, textures and game design.
- **The young designer:** a few years in the industry, already making hit games.

**Round 1: both rejected.** The veteran gave 5/10, the designer 6/10.
- **Best, by both:** the step-leader sky strike, Storm Lattice, the god rays, the glyph circles, the summoning gates,
  the orbital strike, Prismatic Refractor, the hostile telegraph and the rift.
- **What they asked for:**
  - **No white blowout.** Stacked additive glows clipped to white: the Thunderhead's peak, the braided beam under
    the Lancer's lance, breath, the static dome, and the hit puffs. White belongs only in thin cores.
  - **Lightning should be the boldest thing on screen,** not out-shone by its hit puffs.
  - **Materials must read in a still frame:**
    - frost ferns read as a spider web;
    - magma cracks read as lightning;
    - the blizzard read as rain;
    - the fire tornado read as yarn;
    - the mushroom cloud read as cotton candy;
    - the blood orbs read as push-pins.
  - **The fire explosion's flash out-ranked its fireball,** and it is the most-seen effect in the game.
  - **The Wyrmflame Serpent read as a flame jet,** not a serpent.
  - **One hostile colour language.** Enemy attacks get one red-orange with a dark hairline. The hero's zones never
    look like an enemy telegraph. The eye laser looked like the hero's Disintegrate.
  - **Shadow, void and arcane were all the same flat violet.** Split them: shadow is ink with a teal rim, void is
    black with a white rim, arcane is magenta and cyan. Give the ink wave, tendrils, lens and hex shield volume.
  - **Effects leaked through walls into the void.** Rings ran past the hitbox.
  - **Thin even-width vector strokes clashed with the painted sprites.**
  - Hit-stop on the biggest landings; shots in dark biomes, in a busy fight and on a phone.

**Changes after round 1:**
- **Shared fixes (the lead):**
  - lightning strokes taper, with a stronger coloured halo;
  - one `HOSTILE` palette and a `hitStop()` helper;
  - spell particles die at walls;
  - embers and sparks became emissive particles, drawn after the darkness;
  - enchanted elites and burning bodies carry their own light;
  - the class cast glow moved from the chest to the weapon's tip;
  - the Lancer's lance dims under the braid.
- **Per effect:** four workers each took their own file and worked through the critics' notes (below).

<!-- CRITICS -->

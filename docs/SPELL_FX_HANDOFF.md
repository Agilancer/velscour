# Spell effects: handoff (written 2026-11-29)

This note lets a fresh session pick up the spell-effects work cold.
- The design and architecture are in [`SPELL_FX.md`](SPELL_FX.md). Read its sections 2 (how it is built), 9 (the critics) and 10 (phase 2).
- This file covers the current state, the process, and the exact next steps.

## 1. Where it stands

| Part | State | PRs |
|---|---|---|
| Phase 1: research, 60 new effects, 5 new abilities, spells leave the weapon tip | **Done.** Both critics approved in round 4 (8/10 each). | [#307](https://github.com/Agilancer/velscour/pull/307), [#308](https://github.com/Agilancer/velscour/pull/308) (merged) |
| Phase 2: better looks for every class's abilities, by visual family | **Done.** Both critics approved in round 4 (8/10 each), after rejecting rounds 1-3 (notes in SPELL_FX.md, "Phase 2 critic rounds"). Brief: `docs/spellfx/CRITIC_BRIEF_P2.md`. | [#310](https://github.com/Agilancer/velscour/pull/310), [#316](https://github.com/Agilancer/velscour/pull/316) and the round 4 PR (merged) |
| Phase 2b: the families that still drew plain looks (orbits, blinks, chains, traps, corpses, beams and breath cones) | **Built; approved with phase 2 in round 4.** A polish round on the rows still below the critics' bar was merged without its own critic round (SPELL_FX.md, round 5). Next step: run the two critics on fresh sheets of the polished rows. | the round 4 PR |

Phase 2 is split into four families, one file each, all registered in `src/gfx/spellfx_all.js`:

| Family | File | Hooks | State |
|---|---|---|---|
| Melee and motion | `src/gfx/spellfx_melee.js` | `melee`, `dashTick`, `dashHit`, `leapTick` | Done. Before/after shots taken. |
| Buffs, auras, heals, summons, curses | `src/gfx/spellfx_aura.js` | `buffCast`, `aura`, `heal`, `curse`, `summonCast` | Done. Before/after shots taken. |
| Missiles (every plain projectile, heroes and monsters) | `src/gfx/spellfx_missile.js` | `SHAPES` by fx name, `hit` | Done. Before/after shots taken. |
| Area spells: novas, zones, fissures, rains, strikes, cyclones, walls | `src/gfx/spellfx_ground.js` | `nova`, `area`, `erupt`, `rainDraw`, `strike`, `blast` | Done; `skills.js` passes for every class. Before/after shots taken. |

All four families' before/after contact sheets are in `docs/spellfx/phase2/` (`<family>_before_NN.webp` and `<family>_after_NN.webp`).
- 12 real casts per family, from a spread of classes.
- Each row is one skill at three frames.

Phase 2b added two more family files, also registered in `spellfx_all.js`:

| Family | File | Hooks |
|---|---|---|
| Orbits, blinks, non-lightning chains | `src/gfx/spellfx_orbit.js` (+ `_orbit_links.js`) | `orbit`, `blink`, `chain` |
| Traps, corpse blasts, channelled beams and breath cones | `src/gfx/spellfx_trap.js` (+ `_trap_gore.js`, `_trap_breath.js`) | `trap`, `trapSpring`, `corpse`, `beamTick`, `beamDraw`, `coneDraw`, `beamHit`, and `SKILL[...].blast` for the corpse skills |

Their before/after sheets are `docs/spellfx/phase2/orbit_*` and `trap_*`; round 4's fixed rows are `<family>_r4_*`.
Left as they are on purpose: `beam/slash` (Iaido) and `chain/chain` (Grappling Hook) are the Ninja's signature moves in
`game/ninja.js`; Wyrm Coil (3D wyrms), the Lancer's shields (his shield buffs draw nothing in the aura family, by the
user's request), boomerangs, the Bard's notes and the Astronomer's cosmos keep their own art.

## 2. Next steps, in order

1. **Server and environment:**
   ```bash
   python3 -m http.server 8123 &
   ```
   ```bash
   export NODE_PATH=/opt/node22/lib/node_modules
   ```
2. **Shoot the area-spells family before and after.**
   - Pick about 12 skills from the survey: novas, zones, fissures, rains, strikes, cyclones, walls and eruptions, from several classes.
   - Pass names as `class:Skill`; the class ids are in `src/data/classes.js`.
   - Example:
   ```bash
   tools/spellfx_beforeafter.sh ground 4,14,36 "barbarian:Earthquake,barbarian:Fissure,paladin:Purifying Nova,bard:Sonic Boom,ranger:Rain of Arrows,dragoon:Spear Rain,slime_lord:Acid Geyser,necromancer:Bone Prison,slime_lord:Slime Pool,boomerang_knight:Razor Tornado,death_knight:Glacial Advance,paladin:Heaven's Fury"
   ```
   - The sheets land in `tools/tests/out/p2c_ground_<before|after>/sheet_*.png`.
   - If a skill name doesn't exist for that class, the run prints `"ok":false` for it. Check the name in `src/data/skilldata.js` and its siblings.
   - Copy the sheets into `docs/spellfx/phase2/` as webp (as in step 2 of section 6).
3. **Run the two critics on all four families**, one round, both in parallel. Section 3 has the prompts.
   - Give each critic every family's before and after sheets.
   - Use the per-frame PNGs under `.../spellfx/` for close-ups. `tools/spellfx_crop.py` crops a box out of several shots into one image.
4. **Fix what they reject, one worker per family file.** Run the workers in parallel; each edits only its own `spellfx_<family>.js`. Give them:
   - [`docs/spellfx/WORKER_RULES.md`](spellfx/WORKER_RULES.md) (all rounds plus the PHASE 2 section);
   - the critics' notes for their family.
5. **Re-shoot, then run another critic round.** Repeat until both critics say APPROVE.
6. **Test, then PR and merge.** Section 5 has the tests. Merge after each milestone, so a usage limit never loses work.
7. **Optional, phase 2b:** the uncovered families in section 1, in the same way.

## 3. The critics (the user's "2 critics system")

Two `general-purpose` agents, spawned in parallel, each given a persona, the brief and the sheet paths. Each returns:
- APPROVE or REJECT, and a score out of 10;
- the 5-10 worst problems, each with a concrete fix;
- the effects below the bar, and the best five.

Iterate until **both** approve.

**Critic 1 persona, word for word:**
> You are a critic reviewing a game's new spell effects. Your persona: a 30-year veteran of the games industry who
> specialises in 3D modelling and textures for games and in game design as a whole. You have shipped action RPGs since
> the late 1990s and later art-directed VFX teams. You judge form and silhouette, value structure, material read (does
> fire read as fire, ice as ice, lightning as lightning), texture and noise detail, colour theory, how effects sit in the
> scene's lighting, layering and timing, consistency with the game's pixel-art style, and technical sense. You are
> demanding but fair.

**Critic 2 persona, word for word:**
> You are a critic reviewing a game's new spell effects. Your persona: a young game designer with only a few years in
> the industry who has already made hit games, with immaculate taste in game design and gameplay. You judge juice and
> feel, readability mid-fight, the player fantasy (does the spell make you want to cast it again), telegraph clarity for
> enemy attacks, wow factor and shareable moments, restraint (no clutter), and whether the new abilities have a clear
> identity and are fun. You are blunt and specific.

**What follows the persona:**
> Read the brief at /home/user/velscour/docs/spellfx/CRITIC_BRIEF.md and follow it. This is phase 2, round N: the
> game's PLAIN default looks for whole families of abilities (melee swings, buffs/auras/heals/summons, projectiles,
> area spells) were replaced so every class improves at once. Each sheet row is one real cast of a skill at three
> frames. Compare BEFORE (plain looks) with AFTER: is it a significant improvement, does each class keep its identity,
> is it readable mid-fight? Files: BEFORE `docs/spellfx/phase2/<family>_before_*.webp`, AFTER `..._after_*.webp`
> (+ the per-frame PNGs in tools/tests/out/p2c_<family>_after/spellfx/ for close-ups). The new code is in
> src/gfx/spellfx_melee.js, _aura.js, _missile.js, _ground.js. Do not edit any files.

**Notes:**
- The brief in `docs/spellfx/CRITIC_BRIEF.md` was written for phase 1. The phase 2 framing above overrides its "what to look at" section.
- Phase 1's round history (scores, what each round fixed) is in SPELL_FX.md section 9. The recurring complaints there are the checklist:
  - white blowout;
  - even-width vector strokes;
  - rings past the walls;
  - the hostile red-orange used on hero effects;
  - the caster hidden by their own spell;
  - materials that don't read in a still.

## 4. How the work is organised

- **One worker per family file, in parallel.**
  - A worker never touches shared files: `fxkit.js`, `spellfx.js`, `vfx.js`, `hazards.js`, `skillrun.js`, `render.js` and others.
  - Nor does it commit.
  - The lead makes the shared hook changes, checks them with `node --input-type=module --check < file`, commits, and merges.
  - Plain `node --check` misses some module errors.
- **Hook contract:** `fxGen(name, sk, ...args)` asks the skill's own handler (`SKILL[...]`) first, then `HOOKS[name]` in order, then the game's default.
  - A hook returns `true` only for the fx or kind it draws.
  - SPELL_FX.md section 10 and the `spellfx.js` header list every hook's arguments.
- **Never register `SHAPES`** for fx names that already have bespoke art. The list is in WORKER_RULES.md, PHASE 2 section.
- **Preserve class identity:** keep the 3D models, the Bard's notation, the Astronomer's cosmos, and the class signatures.
- **The craft rules** are in WORKER_RULES.md: three beats, no white blowout, tapered strokes, value first, `onFloor` clips, hostile palette for monsters only, and the caster always visible.

## 5. Tests before every merge

The server must be on :8123.
```bash
node tools/tests/spellfx.js soak 40
```
```bash
node tools/tests/skills.js paladin,wizard,barbarian,necromancer,ranger,monk
```
The `skills.js` run covers the classes you touched; with no argument it runs all 16, which is slow.
```bash
node tools/tests/flow.js
```
After render or HUD changes:
```bash
node tools/tests/spellfx.js stress all biome=void mobile
```
```bash
node tools/tests/firstperson.js
```

**Known failures that are not ours (same on `main`):**
- `flow.js` stops at "expected town at depth 1".
- 404s for the totem icon sheets show up in every browser test's log.
- `flow.js` can flake under CPU contention when other tests run at the same time. Rerun it alone.

**Performance:**
- Effects on and off measured about the same in one fight.
- On a machine with a GPU, `fps.js` is the real check.
- `SPELLFX=0` shoots any test with the plain looks.

## 6. Tools

| Tool | What it does |
|---|---|
| `tools/tests/spellfx.js` | Modes `fx`, `skills`, `soak`, `clip` and `stress`; its header has the usage. `AT=4,12,30` picks the frames, `OUT_DIR` the folder, `SPELLFX=0` the plain looks. |
| `tools/spellfx_beforeafter.sh <family> <AT> "<class:Skill,...>"` | Shoots the same casts before and after, then makes contact sheets. |
| `tools/spellfx_sheets.py <dir>/spellfx <out prefix> [rows]` | Contact sheets from an `index.json` folder. |
| `tools/spellfx_montage.py out.png <cols> <scale> files...` | A grid of shots. |
| `tools/spellfx_crop.py out.png x0,y0,x1,y1 <scale> files...` | The same box cropped from several shots, for close-ups. |
| `tools/spellfx_gif.py` | Animated clips from `spellfx.js clip` frames. |
| `tools/spellfx_table.py` | Regenerates the 60-effect table in SPELL_FX.md from the FX registry. |

**Two steps that recur:**
- To copy sheets into the docs as webp at about 2/3 size, use PIL: `Image.open(png).resize(...).save(webp, quality=80)`.
- To show the user screenshots, send the sheets with SendUserFile.

## 7. Gotchas from the last sessions

- **Mutual imports:** `fxkit.js` and `vfx.js` import each other. Effect files must not use imported game bindings at module top level, only inside functions. A top-level use creates an import cycle through `creature.js`.
- **Particle wall kill:** the spell particle types die inside wall tiles below z 60. Set `p.free = true` for flying ones.
- **Stepped tests:** they call update with `dt <= 0` at times, so hooks must not divide by `dt`. The Dash had a `dt <= 0` guard added for this.
- **Static Field** is `quiet: true` in its SKILL handler, so the class cast puff skips it. Use the same flag for any skill whose cast must stay silent.
- **Default ring and smoke:** after the family hook draws, skillrun's `drawn` guard keeps the old white shout ring and smoke from drawing over it.
- **Merge conflicts with main:**
  - In `combat.js`, keep main's `prop3d` corpse fields and our `!spelled` guard.
  - In `render.js`, keep `else if (h.behind)` and the `overGround` pass.
- **Usage limits:** the 5-hour limit hit several parallel workers at once. After the reset, resume each with SendMessage to its agent id, or start fresh ones with the rules file. Commit checkpoints often.

## 8. Git

- **Branch:** `claude/admiring-shannon-khu5i1` (the session's branch). If its PR has merged, restart it from `origin/main`.
- **PRs:** open and merge them with the GitHub MCP tools: `create_pull_request`, then `merge_pull_request` with method `merge`.
- **The user's standing order:** PR and merge after every phase and every milestone. If weekly usage gets close to the limit (98%), wire everything in, PR and merge **immediately**.

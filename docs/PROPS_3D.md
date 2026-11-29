# Quest, event and boss-fight objects modelled in Blender

The things a quest, event or boss fight asks the hero to light, break, seal, claim, dig up or cut down used to be shapes
drawn in code (the shrine obelisk, the commission "!" diamond, the mine lever), borrowed monster art (the Warding
Crystal tinted for every seal, shard, obelisk, cairn and dune relic; a zombie for the Frozen Corpse, a random golem for
the Organ Pipe, a slime for the Canopic Jar), a plain treasure chest (the Abyssal Rift pylons), or nothing at all (the
Soul Lanterns in Velscour's abyss, Nan Bramble's cauldron, the dunes' dig caches, the overworld's totems, rifts,
engines, cages and relics, the Dark Forest's roots, ACT III's bells and caches, the wanderers' heirlooms). Each is now a 3D model built in Blender, textured with the repo's
own textures and rendered from the game's camera into sprites.

## The pipeline

```bash
python3 -m venv /opt/bl/venv && /opt/bl/venv/bin/pip install bpy pillow numpy   # Blender 5.x as a module (docs/BEASTS_3D.md)
python tools/props3d.py [--only id,id] [--fast]          # render (tools/blender/props3d.py) + pack
python tools/props3d.py --renders DIR --skip-render      # pack renders already in DIR
/opt/bl/venv/bin/python tools/blender/props3d.py --list  # the props and what each is for
```

- **`tools/blender/props3d.py`** is the framework: the repo textures it may use (`TEX`: the castle bake tiles, Tessariel's
  Keep stone, the Sheer Drops cliff rock from bm, the material pack's metals, golds, woods and cloths), material makers
  (`tmat` box-projects a texture in object space, so no UVs; `mask_mat` lays a PIL-painted glyph mask on a texture and
  makes it glow; `crystal_mat`, `ice_mat`, `fade_mat` for ground patches with no hard edge, `flame_mat`), geometry helpers
  (prisms, lathes, tubes, chains of real links, shards, rubble, skulls), the glyph painters (`sigil_png`, `column_png`,
  `band_png`: made-up runes, never letters), the camera and the render passes. 1 Blender unit = 1 tile, the camera is
  the game's (orthographic, 30 degrees above the ground, down the tile diagonal), lit like the painted art (a cool key
  from the upper left, a warm fill, a rim) over a shadow catcher; 2 render px per world px.
- **`tools/blender/props3d_lib.py`** holds one builder per prop (`@prop('id', tint=..., spin_alone=..., ...)`). A
  builder fills the collections `base`, `spin` (a floating part that turns), `broken` (what is left of it) and
  `glowlights` (point lights that only light the glow pass), and returns its effect points.
- **Passes**, per prop (`OUT/<id>/`): `base.png` (every glow dark, the sun on, the ground shadow), `glow.png` (only its
  own light: emission and what its lights spill on itself, no sun, on black), `broken.png` (+ `brokenglow.png`), and
  for a turning part 16 frames of it alone and its glow (`spin_NN`, `spinglow_NN`), the rest held out so it tucks
  behind what stands in front of it. A floating part casts its shadow into the base render.
- **`tools/props3d.py`** packs each prop into `assets/sprites/props3d/<id>.webp` (base, glow, broken, brokenglow, then
  the spin frames cropped on their own) and the index `assets/sprites/props3d.json` (rects, anchors, effect points,
  `tint`, `glow`, `desc`). A glow layer is its light plus a bloom, stored as colour over brightness with alpha =
  brightness, so `'lighter'` adds exactly that light. It also writes `DIR/preview.png` for review.

A **tinted** prop renders its glow white; the game colours it live (`tintOf` in `src/gfx/props3d.js`, one raster copy per
prop and colour), so one shrine serves all seven shrine kinds, one crystal every element of a BOSS ROOM.

## Drawing (`src/gfx/props3d.js`)

- `drawProp3D(ctx, id, x, y, o)` draws a prop with its tile centre at (x, y). Options: `lit` (0..1, how much of its glow
  shows), `color` (a tinted prop's glow), `broken` (0..1 cross-fade to its broken layer), `scale`, `alpha`, `flip`, `spin`
  (the floating part's turn; by default it turns with time), `bob`, `sink` (a spent shrine's crystal drops), `noSpin`
  (a relic taken), `flash` (a hit), `halo`, `pulse`. It returns false until the index and the prop's image have loaded
  (and every caller keeps its old drawing as the fallback). `preloadProps3D(ids)` starts the loads early,
  `prop3DPoint(id, name)` gives an effect point, `prop3DBox` a click box.
- **Prop monsters**: a monster with `prop3d` (and `prop3dColor`, `prop3dScale`, `prop3dLit`, `prop3dFlip`) is drawn by
  `drawPropCreature` (asked first by `Creature.draw`), with its hit flash, life bar, name and a light; its sprite size for
  the click box comes from the prop (`_propDims`). When it is killed its corpse carries the prop and `drawCorpse` draws
  its broken layer until the corpse fades (`drawPropCorpse`). Its old look (`art: 'va_crystal'` etc.) stays as the stand-in.
- A world chest whose `draw` returns `false` falls back to the plain chest (`render.js drawChest`); a world prop with
  `prop3d` is drawn as that prop before its own kind (`render.js drawProp`).

## The props and where they stand

| Prop | Where | States |
|---|---|---|
| `shrine` | dungeon shrines (`happenings.js addShrine`): seven kinds, tinted | lit, its crystal turning; used, it gutters out and the crystal sinks |
| `velscour_seal` | Velscour's Four Seals (`velscour.js crystal`) | sigil disc turning over a chained dais; broken |
| `heart_shard` | Velscour's Heart Shards | a clot of blood crystal adrift; shattered in a slick |
| `bound_obelisk` | Velscour's Bound Obelisks (and the Unbound Chains) | runes and wound chains white-hot; snapped |
| `soul_lantern` | Velscour's two Soul Lanterns (never drawn before) | cold, then alight while the floor is the abyss |
| `ward_crystal` | BOSS ROOM Warding Crystals (`raid.js makeWard`, the boss's colour), Unstable Crystals, the Oubliette Elector's Bright Hinges | turning cluster; shards |
| `frozen_corpse` | the frost raid's Frozen Corpses | a dead knight in clear ice; shattered |
| `organ_pipe` | the Pipe Organ's Organ Pipes | mouths aglow; bent and fallen |
| `reliquary` | the Reliquary Seraph's Reliquaries (castleraids.js) | a saint's light in its windows; thrown down |
| `votive_candles` | Votive Candles (Castle Creatures kit) | tiered rack of flames; knocked over |
| `anvil` | the Anvil Drop raid signature and the anvil kit (blocking tiles) | |
| `singing_obelisk`, `scarab_egg_sac`, `canopic_jar` | the Sea of Sand dunes' relics (`dunes.js relic`) | lit; broken |
| `dig_cache` | the dunes' "dig" camps (were invisible) | buried; dug out |
| `howling_cairn` | the Snowy Summit's Howling Cairns | ice runes; toppled |
| `pylon` | Abyssal Rift pylons (were treasure chests) | lit in the pylon's colour; spent and dark |
| `rift_tear` | "Seal the rift" scenarios (`scenarios.js`), the overworld's Seal Rift tasks | open; sealed (its sigil burned in the ground) |
| `keystone`, `relic_pedestal` | the Breach's Walkway Stones (keystones drift; the socket wakes a third at a time) | |
| `corrupt_totem`, `relic_pedestal`, `war_engine`, `prisoner_cage` | the overworld's Purify Totem, Claim Relic (and the Crown Relic), Destroy Engine, Free Prisoner tasks (`overworld.js taskProp`) | done: purified, taken, wrecked, opened |
| `corrupt_root` | the Dark Forest Heart's Sever the Root | bleeding light; severed |
| `cauldron` | Nan Bramble's cauldron (encounters.js) | |
| `relic_bell`, `relic_tome`, `relic_geode`, `relic_coffer`, `relic_wheel`, `relic_banner`, `relic_shield`, `relic_seal` | Town Commission relics (`commissions.js RELIC_PROP`) | |
| `rail_lever`, `rail_buffer` | the Deep Rail Mines' junction levers (mirrored by the way they are thrown) and buffer stops | knob lit when it can be pulled |
| `bell_frame` | ACT III's bells to ring or muffle (`phobosquests.js markAt`; gold to ring, blue to muffle) | dark once rung or muffled |
| `relic_coffer` (again) | ACT III's caches and quest drops, the wanderers' Heirloom bounties (`wanderers.js`) | |

An objective marker over one of these (`p.prop3d` on the portal) draws only its ground ring, not the floating diamond.

## Adding one

1. Write a builder in `tools/blender/props3d_lib.py` (copy a similar one; keep the hero at ~1.55 units for scale, glow
   lights weak, and anything that glows white if the game should tint it).
2. `python tools/props3d.py --only <id> --fast`, look at the preview, iterate; then without `--fast`.
3. Draw it where the game needs it with `drawProp3D` (or set `prop3d` on a monster), keeping the old drawing as the
   fallback; run `node tools/tests/props3d.js` and the test of the system it belongs to.
4. Rebuild the asset manager (`node tools/assetmanager/build.mjs`).

## Test

`node tools/tests/props3d.js [noshots] [mobile]`: every prop loads and its layers fit, a line-up of every prop in its
states (`props3d_lineup.png`), then in play: shrines lit and spent, a prop monster of every kind drawn as its prop,
killed ones leaving their broken prop, a rift pylon and a rift lit then spent and sealed, the Commission relics and the
cauldron, and the Soul Lanterns in Velscour's arena.

## Open

- Sizes are set by eye against the hero; some (the Organ Pipe, the Singing Obelisk) are scaled down where they are used.
- Not modelled yet: ACT III's "inspect" spots (dead lamps, ward anchors, mirrors: rings only), the Breach's walkway
  wards, the Castle Creatures' bars and cages, the Pirate Seas' harpoon lines, the town events' props, the Siege's
  portcullis gates.

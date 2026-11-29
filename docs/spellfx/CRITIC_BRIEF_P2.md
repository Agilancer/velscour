# Review brief: VELSCOUR spell effects, phase 2 (round N)

VELSCOUR is a browser isometric pixel-art action RPG in the style of Diablo II (plain JavaScript, Canvas 2D, no WebGL
shaders; additive 'lighter' blending, cached glow/puff/flame sprites, paths and particles). Dungeons are dark (a
darkness overlay with light holes); hot cores and embers are drawn after the darkness so they glow through it.

Phase 1 (approved by both critics at 8/10) added 60 bespoke spell effects. Phase 2 is the user's follow-up: "go back
through all the different abilities for every class, and see if you can improve their look significantly". 19 classes
have ~680 skills; most drew the game's PLAIN default looks (a three-stroke slash arc for every melee swing, a dashed
ellipse for every aura, a ring + burst for every buff, a ring for every summon, ring + glow novas, simple projectile
shapes). Phase 2 replaces those defaults FAMILY BY FAMILY, so every class improves at once:
- melee: swings (slash, smash, thrust, spin, claw, bite), dashes/charges, leaps;
- aura: buff casts, auras, transforms, shields, heals, summons arriving, curses/shouts/smoke;
- missile: every plain projectile (arrows, bullets, spears, fireballs, orbs, blobs, rockets, skulls, crows...), heroes
  and monsters alike (monsters' physical shots take the hostile red-orange palette);
- ground: novas, zones, fissures, rains, strikes, cyclones, walls, eruptions.
Skills that already had bespoke phase 1 effects, the class signature systems and the 3D models (hammers, shields,
boomerangs, the Death Knight's sword, phoenix, totem, dragons), the Bard's notation and the Astronomer's cosmos are
NOT under review (they stay as they are).

## What to look at
- For each family, BEFORE sheets (the plain looks) and AFTER sheets (the new looks): the SAME real casts in the same
  arena, the same frames. Each row = one skill (class, name, kind/element/fx), three frames (anticipation / peak /
  dissipation) of the whole room; still training dummies stand ahead of the hero. Look at every sheet with the Read
  tool, before and after side by side.
- Close-ups: the full-size frames of each row are in the folder named in your prompt (<skill>_0/1/2.png).
- Code if you want to check how something is built: src/gfx/spellfx_melee.js, _aura.js, _missile.js, _ground.js
  (toolkit: src/gfx/fxkit.js). Design notes: docs/SPELL_FX.md sections 9 and 10.
Not under review: the monsters' red outline rims, the class's own cast glow, the dungeon art, the room labels, the
dummies' life bars, the hero's gear.

## Deliverable (keep it under ~900 words)
1. VERDICT: APPROVE or REJECT (approve only if you'd ship this pass as is; minor polish notes are fine with an approve).
2. SCORE: x/10 overall, and x/10 per family (melee, aura, missile, ground).
3. Is AFTER a SIGNIFICANT improvement over BEFORE for each family? (yes / partly / no, one line why)
4. The 5-10 most important problems, most severe first, each naming the family and the skill row(s), what is wrong
   (what you see), and a concrete fix (shapes, values, timing, colours, layering).
5. The rows you'd rate below the bar (skill: one line why), and the 5 best (skill: one line why).
Be specific and honest: if something is mediocre, say so. Do not edit any files.

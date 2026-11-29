# Review brief: VELSCOUR spell effects pass (round N)

VELSCOUR is a browser isometric pixel-art action RPG in the style of Diablo II (plain JavaScript, Canvas 2D, no
WebGL shaders; additive 'lighter' blending, cached glow/puff/flame sprites, paths and particles). Dungeons are dark
(a darkness overlay with light holes); hot cores and embers are drawn after the darkness so they glow through it.

The developer was asked to research particle effects in Diablo-style ARPGs and implement 60 new effects for heroes and
enemies: new, awe-inspiring, artistic, cinematic ways to show lightning, explosions, fire, laser beams and arcane
spells (plus frost, holy, blood/poison and monster telegraphs/auras), new abilities where an effect suits one, and
spells now leave from the tip of the staff/wand or the weapon's blade instead of the chest.

## What to look at
- Contact sheets: SHEETS (each row = one effect: its id, name, what it is wired to, then 3 frames: anticipation /
  peak / dissipation, shot in a test arena with still training dummies; the camera is fixed; frames are stepped at
  60 fps). Look at every sheet with the Read tool.
- The old looks for comparison: BEFORE (old Meteor, Chain Lightning, Frost Nova, Combustion, Blood Nova, Tactical Nuke).
- Real casts of skills, incl. the five new abilities and spells leaving the weapon: SKILLSHOTS.
- The design doc: /home/user/velscour/docs/SPELL_FX.md (principles, architecture, the new abilities). Code is in
  /home/user/velscour/src/gfx/spellfx_*.js and fxkit.js if you want to check how something is built.
Not under review: the monsters' red outline rims and the hero's own class glow on cast (existing game features), the
dungeon art, the arena's room labels.

## Deliverable (keep it under ~900 words)
1. VERDICT: APPROVE or REJECT (approve only if you'd ship this pass as is; minor polish notes are fine with an approve).
2. SCORE: x/10 overall.
3. The 5-10 most important problems, most severe first, each naming the effect id(s), what is wrong (what you see),
   and a concrete fix (shapes, values, timing, colours, layering).
4. The effects you'd rate below the bar (id: one line why), and the 5 best (id: one line why).
5. Anything missing from the brief (e.g. an element or technique that should be there).
Be specific and honest: if something is mediocre, say so. Do not edit any files.

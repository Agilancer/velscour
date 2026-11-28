// Loads the spell effects (docs/SPELL_FX.md): each themed file's DEFS joins the registry in gfx/spellfx.js.
import { register } from './spellfx.js';
import { DEFS as STORM } from './spellfx_storm.js';
import { DEFS as FIRE } from './spellfx_fire.js';
import { DEFS as BEAM } from './spellfx_beam.js';
import { DEFS as ARCANE } from './spellfx_arcane.js';
import { DEFS as FOE } from './spellfx_foe.js';

for (const d of [STORM, FIRE, BEAM, ARCANE, FOE]) register(d);

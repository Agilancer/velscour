"""Quest, event and boss-fight objects (docs/PROPS_3D.md, src/gfx/props3d.js) modelled in Blender in code and baked to
sprites from the game's isometric camera, textured with the repo's own stone, metal, wood, cloth and gold tiles.

    /opt/bl/venv/bin/python tools/blender/props3d.py OUT_DIR [--fast] [--only id,id,...] [--list]
    python tools/props3d.py                 # runs this, then packs assets/sprites/props3d/<id>.webp + props3d.json

Builds every prop from nothing (no .blend). For each prop it renders, into OUT_DIR/<id>/:
  base.png     the object with its runes, crystals and fires dark (with its ground shadow)
  glow.png     only its light (emission and the light it spills on itself, no sun) on black, white where the prop is
               tinted live (a shrine's colour) or in its own colours; the game adds it over the base, scaled by how lit
  broken.png   (breakables) what is left once it is smashed
  spin_NN.png / spinglow_NN.png  (some) a floating part turning, rendered alone with the rest held out
  meta.json    scale, anchor, effect points (world px from the tile centre, screen y down)
Units: 1 Blender unit = 1 tile (the 64 x 32 px diamond); Blender X = game x, Blender Y = -game y, Z up (39.2 px a unit).
The hero is ~1.55 units (60 px) tall.
"""
import bpy, bmesh, math, json, os, sys, random, time
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
def arg(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default
POS = [a for i, a in enumerate(ARGS) if not a.startswith('--') and (i == 0 or ARGS[i - 1] not in ('--only',))]
OUT = os.path.abspath(POS[0] if POS else 'props3d_renders')
FAST = '--fast' in ARGS
ONLY = set(arg('--only', '').split(',')) - {''}
S = 2                        # render px per world px
PX = 32 * math.sqrt(2)       # world px per Blender unit across the screen
VZ = PX * cos(radians(30))   # world px per unit of height
SPIN_N = 16                  # frames of a turning part

# ================================================================ textures and materials
TEX = {
    # castle bake tiles (assets/source/castle3d/tex): ~1 tile of masonry per image
    'basalt': 'assets/source/castle3d/tex/basalt.png', 'ashlar': 'assets/source/castle3d/tex/ashlar.png',
    'chapel': 'assets/source/castle3d/tex/chapel.png', 'iron': 'assets/source/castle3d/tex/iron.png',
    'mossy': 'assets/source/castle3d/tex/mossy.png', 'rubble': 'assets/source/castle3d/tex/rubble.png',
    'slatestone': 'assets/source/castle3d/tex/slatestone.png', 'soot': 'assets/source/castle3d/tex/soot.png',
    'panel': 'assets/source/castle3d/tex/panel.png', 'brick': 'assets/source/castle3d/tex/brick.png',
    'cwood': 'assets/source/castle3d/tex/wood.png', 'slate': 'assets/source/castle3d/tex/slate.png',
    # Tessariel's Keep (assets/source/tkeep/tex)
    'carved': 'assets/source/tkeep/tex/carved.png', 'plinth': 'assets/source/tkeep/tex/plinth.png',
    'kstone': 'assets/source/tkeep/tex/stone.png', 'kstone2': 'assets/source/tkeep/tex/stone2.png',
    'setts': 'assets/source/tkeep/tex/setts.png', 'lime': 'assets/source/tkeep/tex/lime.png',
    # Sheer Drops cliff rock (assets/source/sheer, from bm)
    'cinder': 'assets/source/sheer/cinder.webp', 'starless': 'assets/source/sheer/starless.webp',
    'rime': 'assets/source/sheer/rime.webp', 'ossuary': 'assets/source/sheer/ossuary.webp',
    'shard': 'assets/source/sheer/shard.webp', 'canyon': 'assets/source/sheer/canyon.webp',
    'gildrock': 'assets/source/sheer/gilded.webp', 'cloister': 'assets/source/sheer/cloister.webp',
    'drowned': 'assets/source/sheer/drowned.webp', 'storm': 'assets/source/sheer/storm.webp',
    # the material pack (assets/source/materials/textures)
    'gold': 'assets/source/materials/textures/gold/GOLD-01_Beaten_Antique_Gold.png',
    'goldleaf': 'assets/source/materials/textures/gold/GOLD-02_Scratched_Gold_Leaf.png',
    'reliquary': 'assets/source/materials/textures/gold/GOLD-04_Hammered_Reliquary_Gold.png',
    'gunmetal': 'assets/source/materials/textures/metal/MET-01_Hammered_Gunmetal.png',
    'blackiron': 'assets/source/materials/textures/metal/MET-02_Riveted_Black_Iron.png',
    'flaked': 'assets/source/materials/textures/metal/MET-03_Flaked_Iron.png',
    'bronze': 'assets/source/materials/textures/metal/MET-04_Tarnished_Bronze.png',
    'copper': 'assets/source/materials/textures/metal/MET-05_Oxidized_Copper.png',
    'silver': 'assets/source/materials/textures/metal/MET-06_Tarnished_Silver.png',
    'chain': 'assets/source/materials/textures/metal/MET-07_Black_Chainmail.png',
    'brass': 'assets/source/materials/textures/metal/MET-09_Oxide_Stained_Brass.png',
    'amethyst': 'assets/source/materials/textures/metal/MET-10_Amethyst_Corrosion.png',
    'canvas': 'assets/source/materials/textures/sailcloth/CLOTH-01_Coarse_Sail_Canvas.png',
    'charcloth': 'assets/source/materials/textures/sailcloth/CLOTH-02_Stitched_Charcoal.png',
    'linen': 'assets/source/materials/textures/sailcloth/CLOTH-04_Aged_Cream_Linen.png',
    'plum': 'assets/source/materials/textures/sailcloth/CLOTH-05_Deep_Plum_Woven_Sail.png',
    'tarwood': 'assets/source/materials/textures/ship_planks/SHIP-01_Tarblack_Oak.png',
    'scorched': 'assets/source/materials/textures/ship_planks/SHIP-07_Ember_Scorched.png',
    'boneoak': 'assets/source/materials/textures/ship_planks/SHIP-08_Bone_Nail_Oak.png',
    'greyboards': 'assets/source/materials/textures/ship_planks/SHIP-06_Salt_Bleached_Greyboards.png',
    'endgrain': 'assets/source/materials/textures/wood/WOOD-01_End_Grain_Timber.png',
    'blackwood': 'assets/source/materials/textures/wood/WOOD-02_Scroll_Cut_Blackwood.png',
    'rootwood': 'assets/source/materials/textures/wood/WOOD-03_Rootwood_Grain.png',
    'cedar': 'assets/source/materials/textures/wood/WOOD-04_Weathered_Cedar.png',
}
_imgs = {}
def image(key):
    if key not in _imgs:
        im = bpy.data.images.load(os.path.join(ROOT, TEX[key])); im.colorspace_settings.name = 'sRGB'
        _imgs[key] = im
    return _imgs[key]

EMIT = []   # (socket, strength at full glow) for every emissive material: zeroed for the base pass

def hexc(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def sock(coll, ident): return next(s for s in coll if s.identifier == ident)

def new_mat(name):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    return m, nt.nodes, nt.links, b

def ramp(N, stops, interp='LINEAR'):
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = interp
    els = r.color_ramp.elements
    while len(els) > 1: els.remove(els[-1])
    for i, (p, c) in enumerate(stops):
        e = els[0] if i == 0 else els.new(p)
        e.position = p; e.color = (*c, 1) if len(c) == 3 else c
    return r

def math_node(N, op, a=None, b=None):
    m = N.new('ShaderNodeMath'); m.operation = op
    if a is not None: m.inputs[0].default_value = a
    if b is not None: m.inputs[1].default_value = b
    return m

def mix(N, L, fac, a, b, blend='MIX', facv=None):
    m = N.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend
    if fac is not None: L.new(fac, sock(m.inputs, 'Factor_Float'))
    else: sock(m.inputs, 'Factor_Float').default_value = facv
    for ident, v in (('A_Color', a), ('B_Color', b)):
        if isinstance(v, tuple): sock(m.inputs, ident).default_value = (*v, 1) if len(v) == 3 else v
        else: L.new(v, sock(m.inputs, ident))
    return sock(m.outputs, 'Result_Color')

def emission(N, L, b, mask, color, strength):
    """Emission on Principled b: color * mask * strength; the strength is zeroed for the base pass."""
    b.inputs['Emission Color'].default_value = (*color, 1)
    k = math_node(N, 'MULTIPLY', None, strength)
    if isinstance(mask, (int, float)): k.inputs[0].default_value = mask
    else: L.new(mask, k.inputs[0])
    L.new(k.outputs[0], b.inputs['Emission Strength'])
    EMIT.append((k.inputs[1], strength))

_mats = {}
def tmat(key, tex, scale=1.0, tint=(1, 1, 1), rough=0.75, metal=0.0, bump=0.35, edge=0.0, dark=1.0, coat=0.0):
    """A material from a repo texture, box-projected in object space (no UVs needed). scale: texture repeats a unit.
    edge: worn pale edges (inside ambient occlusion). dark: multiplies the texture."""
    if key in _mats: return _mats[key]
    m, N, L, b = new_mat(key)
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    ti = N.new('ShaderNodeTexImage'); ti.image = image(tex); ti.projection = 'BOX'; ti.projection_blend = 0.25; ti.interpolation = 'Cubic'
    L.new(mp.outputs['Vector'], ti.inputs['Vector'])
    col = mix(N, L, None, ti.outputs['Color'], tuple(t * dark for t in tint), 'MULTIPLY', 1.0)
    if edge:
        ao = N.new('ShaderNodeAmbientOcclusion'); ao.inside = True; ao.samples = 6; ao.inputs['Distance'].default_value = 0.04
        em = ramp(N, [(0.3, (1, 1, 1)), (0.75, (0, 0, 0))]); L.new(ao.outputs['AO'], em.inputs['Fac'])
        lift = mix(N, L, None, col, (1.6, 1.55, 1.5), 'MULTIPLY', 1.0)
        f = math_node(N, 'MULTIPLY', None, edge); L.new(em.outputs['Color'], f.inputs[0])
        col = mix(N, L, f.outputs[0], col, lift)
    L.new(col, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if bump:
        bw = N.new('ShaderNodeRGBToBW'); L.new(ti.outputs['Color'], bw.inputs['Color'])
        bn = N.new('ShaderNodeBump'); bn.inputs['Strength'].default_value = bump; bn.inputs['Distance'].default_value = 0.02
        L.new(bw.outputs['Val'], bn.inputs['Height']); L.new(bn.outputs['Normal'], b.inputs['Normal'])
    _mats[key] = m
    return m

def pmat(key, color, rough=0.6, metal=0.0, coat=0.0, glow=None, strength=0.0, alpha=None):
    """A plain material, optionally glowing (glow colour, strength at full light)."""
    if key in _mats: return _mats[key]
    m, N, L, b = new_mat(key)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat
    if glow: emission(N, L, b, 1.0, glow, strength)
    _mats[key] = m
    return m

def crystal_mat(key, color, glow, strength=6.0, veins=True):
    """Dark glassy crystal, brighter toward its middle and its facet seams; lit by emission."""
    if key in _mats: return _mats[key]
    m, N, L, b = new_mat(key)
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = 0.06
    b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = 0.03
    b.inputs['Specular IOR Level'].default_value = 0.8
    lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.45
    inv = math_node(N, 'SUBTRACT', 1.0); L.new(lw.outputs['Facing'], inv.inputs[1])
    core = ramp(N, [(0.0, (0.1,) * 3), (0.5, (0.28,) * 3), (1.0, (0.75,) * 3)]); L.new(inv.outputs[0], core.inputs['Fac'])
    out = core.outputs['Color']
    if veins:
        tc = N.new('ShaderNodeTexCoord'); vo = N.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = 7
        L.new(tc.outputs['Object'], vo.inputs['Vector'])
        vein = ramp(N, [(0.0, (0.9,) * 3), (0.03, (0, 0, 0))]); L.new(vo.outputs['Distance'], vein.inputs['Fac'])
        add = N.new('ShaderNodeMix'); add.data_type = 'RGBA'; add.blend_type = 'ADD'; sock(add.inputs, 'Factor_Float').default_value = 1
        L.new(core.outputs['Color'], sock(add.inputs, 'A_Color')); L.new(vein.outputs['Color'], sock(add.inputs, 'B_Color'))
        out = sock(add.outputs, 'Result_Color')
    bw = N.new('ShaderNodeRGBToBW'); L.new(out, bw.inputs['Color'])
    emission(N, L, b, bw.outputs['Val'], glow, strength)
    _mats[key] = m
    return m

def rune_mat(key, base_tex, glow, strength=8.0, scale=1.0, tint=(1, 1, 1), dark=1.0, density=3.0, seed=0.0, strip=0.07, rows=(0.6, 0.35), z0=-9, z1=9):
    """Textured stone with glyphs cut in that glow: a column of glyphs down the middle of each face of a square shaft
    (strip: half its width in object units, 0 = everywhere), in rows (glyph height, gap), between heights z0..z1."""
    if key in _mats: return _mats[key]
    m = tmat(key + '_s', base_tex, scale, tint, dark=dark, edge=0.6).copy(); m.name = key
    nt = m.node_tree; N, L = nt.nodes, nt.links; b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    tc = N.new('ShaderNodeTexCoord')
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs['Vector'])
    vo = N.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = density * 4
    vo.voronoi_dimensions = '4D'; vo.inputs['W'].default_value = seed
    L.new(tc.outputs['Object'], vo.inputs['Vector'])
    thin = ramp(N, [(0.0, (1, 1, 1)), (0.03, (0.5,) * 3), (0.05, (0, 0, 0))]); L.new(vo.outputs['Distance'], thin.inputs['Fac'])
    mask = thin.outputs['Color']
    def gate(sockv):
        mul = math_node(N, 'MULTIPLY'); L.new(mask if not isinstance(mask, list) else mask[0], mul.inputs[0]); L.new(sockv, mul.inputs[1]); return mul.outputs[0]
    # glyph rows: a saw along z, kept where it is under the glyph height
    gh, gap = rows
    per = gh + gap
    zz = math_node(N, 'MULTIPLY', None, 1 / per); L.new(sep.outputs['Z'], zz.inputs[0])
    fr = math_node(N, 'FRACT'); L.new(zz.outputs[0], fr.inputs[0])
    row = math_node(N, 'LESS_THAN', None, gh / per); L.new(fr.outputs[0], row.inputs[0])
    mask = gate(row.outputs[0])
    lo = math_node(N, 'GREATER_THAN', None, z0); L.new(sep.outputs['Z'], lo.inputs[0])
    hi = math_node(N, 'LESS_THAN', None, z1); L.new(sep.outputs['Z'], hi.inputs[0])
    mask = gate(lo.outputs[0]); mask = gate(hi.outputs[0])
    if strip:
        ax = math_node(N, 'ABSOLUTE'); L.new(sep.outputs['X'], ax.inputs[0])
        ay = math_node(N, 'ABSOLUTE'); L.new(sep.outputs['Y'], ay.inputs[0])
        mn = math_node(N, 'MINIMUM'); L.new(ax.outputs[0], mn.inputs[0]); L.new(ay.outputs[0], mn.inputs[1])
        st = math_node(N, 'LESS_THAN', None, strip); L.new(mn.outputs[0], st.inputs[0])
        mask = gate(st.outputs[0])
    emission(N, L, b, mask, glow, strength)
    # the grooves are cut in: darker where they are
    dk = mix(N, L, mask, b.inputs['Base Color'].links[0].from_socket, (0.02, 0.015, 0.02))
    L.new(dk, b.inputs['Base Color'])
    _mats[key] = m
    return m

def fade_mat(key, src, R, inner=0.55):
    """src with its alpha fading out from inner*R to R (object-space radius in XY): ground patches with no hard edge."""
    if key in _mats: return _mats[key]
    m = src.copy(); m.name = key
    nt = m.node_tree; N, L = nt.nodes, nt.links
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL'); b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs['Vector'])
    cmb = N.new('ShaderNodeCombineXYZ'); L.new(sep.outputs['X'], cmb.inputs['X']); L.new(sep.outputs['Y'], cmb.inputs['Y'])
    ln = N.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L.new(cmb.outputs['Vector'], ln.inputs[0])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 6; L.new(tc.outputs['Object'], nz.inputs['Vector'])
    jit = math_node(N, 'MULTIPLY_ADD', None, R * 0.25); jit.inputs[2].default_value = -R * 0.12; L.new(nz.outputs['Fac'], jit.inputs[0])
    rr = math_node(N, 'ADD'); L.new(ln.outputs['Value'], rr.inputs[0]); L.new(jit.outputs[0], rr.inputs[1])
    a = ramp(N, [(inner, (1, 1, 1)), (1.0, (0, 0, 0))])
    dv = math_node(N, 'DIVIDE', None, R); L.new(rr.outputs[0], dv.inputs[0]); L.new(dv.outputs[0], a.inputs['Fac'])
    L.new(a.outputs['Color'], b.inputs['Alpha'])
    _mats[key] = m
    return m

def face_mats(o, by_normal):
    """Give an object's faces materials by their normal: by_normal = [(axis vector, material)], the best match wins
    (the first material stays for the rest)."""
    me = o.data
    for mm in [m for _, m in by_normal]:
        if mm.name not in [x.name for x in me.materials]: me.materials.append(mm)
    names = [x.name for x in me.materials]
    for p in me.polygons:
        best, bi = 0.6, 0
        for ax, mm in by_normal:
            d = p.normal.dot(Vector(ax))
            if d > best: best, bi = d, names.index(mm.name)
        p.material_index = bi
    return o

def flame_mat(key='flame', c0='#ff5a10', c1='#ffb040', c2='#fff2c8', strength=14):
    if key in _mats: return _mats[key]
    m = bpy.data.materials.new(key)
    try: m.use_nodes = True
    except Exception: pass
    N, L = m.node_tree.nodes, m.node_tree.links
    for n in list(N):
        if n.type != 'OUTPUT_MATERIAL': N.remove(n)
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    em = N.new('ShaderNodeEmission'); lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.45
    col = ramp(N, [(0.0, hexc(c0)), (0.55, hexc(c1)), (1.0, hexc(c2))])
    inv = math_node(N, 'SUBTRACT', 1.0); L.new(lw.outputs['Facing'], inv.inputs[1]); L.new(inv.outputs[0], col.inputs['Fac'])
    L.new(col.outputs['Color'], em.inputs['Color']); em.inputs['Strength'].default_value = strength
    EMIT.append((em.inputs['Strength'], strength))
    L.new(em.outputs['Emission'], out.inputs['Surface'])
    _mats[key] = m
    return m

# ================================================================ geometry helpers
RNG = random.Random(7)
COLL = {}

def obj(name, bm, material, part='base', smooth=False, bevel=0.0, mats=None, shadow=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    for mm in (mats or [material]): me.materials.append(mm)
    o = bpy.data.objects.new(name, me); COLL[part].objects.link(o)
    if bevel:
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = 2; bv.limit_method = 'ANGLE'; bv.angle_limit = radians(35)
    o.visible_shadow = shadow
    return o

def xf(bm, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts); return bm

def prism(n, r, z0, z1, rtop=None, rot=None, jitter=0.0, c=(0, 0), cap=True):
    """An n-sided prism (a frustum when rtop differs), axis z, centred at c."""
    bm = bmesh.new(); rt = r if rtop is None else rtop; rot = pi / n if rot is None else rot
    def ring(rr, z):
        return [bm.verts.new((c[0] + rr * cos(rot + i * 2 * pi / n) * (1 + RNG.uniform(-jitter, jitter)),
                              c[1] + rr * sin(rot + i * 2 * pi / n) * (1 + RNG.uniform(-jitter, jitter)), z)) for i in range(n)]
    bot, top = ring(r, z0), ring(rt, z1)
    if cap: bm.faces.new(bot[::-1]); bm.faces.new(top)
    for i in range(n): j = (i + 1) % n; bm.faces.new((bot[i], bot[j], top[j], top[i]))
    return bm

def box(sx, sy, sz, c=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * sx + c[0], v.co.y * sy + c[1], v.co.z * sz + c[2]))
    return bm

def cyl(r, z0, z1, n=16, rtop=None, c=(0, 0)):
    return prism(n, r, z0, z1, rtop, rot=0, c=c)

def sphere(r, seg=16, rings=10, c=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    return xf(bm, c)

def ico(r, sub=1, c=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r); return xf(bm, c)

def torus(R, r, seg=24, sides=8, c=(0, 0, 0), rot=(0, 0, 0), arc=1.0):
    bm = bmesh.new(); rings = []
    n = seg if arc >= 1 else seg + 1
    for i in range(n):
        a = 2 * pi * arc * i / seg
        rings.append([bm.verts.new(((R + r * cos(b)) * cos(a), (R + r * cos(b)) * sin(a), r * sin(b))) for b in (2 * pi * k / sides for k in range(sides))])
    for i in range(seg if arc >= 1 else seg):
        i2 = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((rings[i][k], rings[i2][k], rings[i2][k2], rings[i][k2]))
    return xf(bm, c, rot)

def lathe(profile, n=20, c=(0, 0, 0)):
    """profile: [(r, z)] bottom to top; closed with caps at the ends when r > 0."""
    bm = bmesh.new(); rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r * cos(2 * pi * k / n), r * sin(2 * pi * k / n), z)) for k in range(n)])
    for i in range(len(rings) - 1):
        for k in range(n):
            k2 = (k + 1) % n; bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
    if profile[0][0] > 1e-4: bm.faces.new(rings[0][::-1])
    if profile[-1][0] > 1e-4: bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return xf(bm, c)

def shard(h, r, n=6, tip=0.35, jitter=0.25, lean=(0, 0), c=(0, 0, 0), twist=0.0, base=0.0):
    """A crystal: an n-sided prism of height h with a pointed tip (tip: share of h), leaning, set at c."""
    bm = bmesh.new()
    rot = RNG.uniform(0, pi)
    def ring(rr, z, tw=0):
        return [bm.verts.new((rr * cos(rot + tw + i * 2 * pi / n) * (1 + RNG.uniform(-jitter, jitter)) + lean[0] * z,
                              rr * sin(rot + tw + i * 2 * pi / n) * (1 + RNG.uniform(-jitter, jitter)) + lean[1] * z, z)) for i in range(n)]
    b0 = ring(r * (1 - base), -0.05 * h); b1 = ring(r, h * 0.12, twist * 0.3); b2 = ring(r * 0.92, h * (1 - tip), twist)
    apex = bm.verts.new((lean[0] * h + RNG.uniform(-0.04, 0.04) * r, lean[1] * h + RNG.uniform(-0.04, 0.04) * r, h))
    bm.faces.new(b0[::-1])
    for a, b_ in ((b0, b1), (b1, b2)):
        for i in range(n): j = (i + 1) % n; bm.faces.new((a[i], a[j], b_[j], b_[i]))
    for i in range(n): j = (i + 1) % n; bm.faces.new((b2[i], b2[j], apex))
    return xf(bm, c)

def bipyramid(h, r, n=6, c=(0, 0, 0), rot=(0, 0, 0), mid=0.5, jitter=0.12):
    """A floating gem: two pyramids base to base."""
    bm = bmesh.new(); a0 = RNG.uniform(0, pi)
    ring = [bm.verts.new((r * cos(a0 + 2 * pi * i / n) * (1 + RNG.uniform(-jitter, jitter)), r * sin(a0 + 2 * pi * i / n) * (1 + RNG.uniform(-jitter, jitter)), h * mid - h / 2)) for i in range(n)]
    top = bm.verts.new((0, 0, h / 2)); bot = bm.verts.new((0, 0, -h / 2))
    for i in range(n):
        j = (i + 1) % n; bm.faces.new((ring[i], ring[j], top)); bm.faces.new((ring[j], ring[i], bot))
    return xf(bm, c, rot)

def join(*bms):
    out = bmesh.new(); me = bpy.data.meshes.new('tmp')
    for bm in bms:
        bm.to_mesh(me); out.from_mesh(me); bm.free()
    bpy.data.meshes.remove(me)
    return out

def tube(path, radius, seg=10, cap=True):
    """A tube along path (Vectors), radius(t) or a number."""
    rf = radius if callable(radius) else (lambda t: radius)
    bm = bmesh.new(); n = len(path)
    T = [(path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized() for i in range(n)]
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    Nn = (ref - T[0] * ref.dot(T[0])).normalized(); rings = []
    for i in range(n):
        if i: Nn = (Nn - T[i] * Nn.dot(T[i])).normalized()
        Bn = T[i].cross(Nn); t = i / (n - 1)
        rings.append([bm.verts.new(path[i] + (Nn * cos(a) + Bn * sin(a)) * rf(t)) for a in (2 * pi * k / seg for k in range(seg))])
    for i in range(n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg; bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
    if cap: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return bm

def bezier(p0, p1, p2, n=12):
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    return [(1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2 for t in (i / (n - 1) for i in range(n))]

def chain(a, b, link=0.09, thick=0.018, sag=0.0, mat=None, part='base', name='Chain', path=None):
    """Oval links from a to b (or along path), alternating 90 degrees, hanging by sag."""
    if path is None:
        a, b = Vector(a), Vector(b); mid = (a + b) / 2 + Vector((0, 0, -sag))
        pts = bezier(a, mid, b, 40)
    else: pts = [Vector(p) for p in path]
    L_ = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)); n = max(2, int(L_ / (link * 1.35)))
    acc = [0]
    for i in range(len(pts) - 1): acc.append(acc[-1] + (pts[i + 1] - pts[i]).length)
    def at(s):
        for i in range(len(acc) - 1):
            if acc[i + 1] >= s: f = (s - acc[i]) / max(1e-6, acc[i + 1] - acc[i]); return pts[i].lerp(pts[i + 1], f), (pts[i + 1] - pts[i]).normalized()
        return pts[-1], (pts[-1] - pts[-2]).normalized()
    bms = []
    for i in range(n):
        p, d = at((i + 0.5) * L_ / n)
        lk = torus(link * 0.5, thick, 10, 6)
        xf(lk, scale=(1.0, 0.62, 1.0))
        q = d.to_track_quat('X', 'Z')
        m = q.to_matrix().to_4x4() @ Matrix.Rotation(pi / 2 * (i % 2), 4, 'X')
        bmesh.ops.transform(lk, matrix=Matrix.Translation(p) @ m, verts=lk.verts)
        bms.append(lk)
    return obj(name, join(*bms), mat, part, smooth=True)

# ---------------------------------------------------------------- painted glyph masks (PIL), used as emission masks
from PIL import Image as PImage, ImageDraw as PDraw, ImageFilter as PFilter
MASKS = os.path.join(OUT, '_masks'); os.makedirs(MASKS, exist_ok=True)

def glyph(dr, cx, cy, sz, rg, w, rot=0.0):
    """A made-up rune: 2-4 strokes between points of a 3 x 4 grid, sz high, turned by rot."""
    pts = [(gx * 0.5 - 0.5, gy / 3 - 0.5) for gy in range(4) for gx in range(3)]
    def P(i):
        x, y = pts[i]; x, y = x * 0.6, y
        return (cx + (x * cos(rot) - y * sin(rot)) * sz, cy + (x * sin(rot) + y * cos(rot)) * sz)
    spine = rg.random() < 0.7
    if spine: dr.line([P(1), P(10)], fill=255, width=w)
    for _ in range(rg.randint(1, 3)):
        i, j = rg.sample(range(12), 2)
        dr.line([P(i), P(j)], fill=255, width=w)
    if rg.random() < 0.3:
        x, y = P(rg.choice([0, 2, 9, 11])); r = sz * 0.09; dr.ellipse([x - r, y - r, x + r, y + r], outline=255, width=w)

def sigil_png(name, size=512, rings=(0.56, 0.86, 0.9), band=(0.62, 0.82), star=5, n=18, seed=1, inner=None):
    """A round sigil: thin rings, a ring of runes in band (radii as shares of the half size), a star."""
    p = os.path.join(MASKS, name + '.png')
    im = PImage.new('L', (size, size), 0); dr = PDraw.Draw(im); c = size / 2; rg = random.Random(seed); w = max(2, size // 128)
    for r in rings: dr.ellipse([c - r * c, c - r * c, c + r * c, c + r * c], outline=255, width=w)
    rm = (band[0] + band[1]) / 2 * c; gs = (band[1] - band[0]) * c * 0.9
    for i in range(n):
        a = 2 * pi * i / n
        glyph(dr, c + cos(a) * rm, c + sin(a) * rm, gs, rg, w, a + pi / 2)
    if star:
        R = rings[0] * c
        P = [(c + R * cos(-pi / 2 + 2 * pi * i / star), c + R * sin(-pi / 2 + 2 * pi * i / star)) for i in range(star)]
        for i in range(star): dr.line([P[i], P[(i + 2) % star]], fill=255, width=w)
    if inner: glyph(dr, c, c, inner * c, rg, w * 2)
    im.save(p); return p

def column_png(name, w=128, h=512, n=7, seed=1, frame=True, margin=0.12):
    """A column of runes down a face (u across, v up), framed by two thin lines."""
    p = os.path.join(MASKS, name + '.png')
    im = PImage.new('L', (w, h), 0); dr = PDraw.Draw(im); rg = random.Random(seed); lw = max(2, w // 40)
    if frame:
        for x in (w * 0.14, w * 0.86): dr.line([(x, h * margin * 0.5), (x, h * (1 - margin * 0.5))], fill=150, width=max(1, lw // 2))
    step = h * (1 - 2 * margin) / n
    for i in range(n): glyph(dr, w / 2, h * margin + step * (i + 0.5), min(step * 0.8, w * 0.75), rg, lw)
    im.save(p); return p

def band_png(name, w=1024, h=128, n=16, seed=1, lines=True):
    """A band of runes round something (u round, v up)."""
    p = os.path.join(MASKS, name + '.png')
    im = PImage.new('L', (w, h), 0); dr = PDraw.Draw(im); rg = random.Random(seed); lw = max(2, h // 32)
    if lines:
        for y in (h * 0.1, h * 0.9): dr.line([(0, y), (w, y)], fill=255, width=lw)
    for i in range(n): glyph(dr, w * (i + 0.5) / n, h / 2, h * 0.62, rg, lw)
    im.save(p); return p

def mask_mat(key, base_tex, mask, glow, strength=9.0, scale=1.4, tint=(1, 1, 1), dark=1.0, plane='XY', extent=0.5, center=(0, 0),
             rough=0.8, metal=0.0, cut=True, uvmap=False):
    """base_tex stone/metal with a painted mask (a PNG path) glowing: the mask is laid flat on the object's `plane`
    (object coordinates, extent = half its size, centred at center), or on the mesh's own UVs (uvmap)."""
    if key in _mats: return _mats[key]
    m = tmat(key + '_s', base_tex, scale, tint, rough, metal, dark=dark, edge=0.6).copy(); m.name = key
    nt = m.node_tree; N, L = nt.nodes, nt.links; b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    ti = N.new('ShaderNodeTexImage'); im = bpy.data.images.load(mask, check_existing=True); im.colorspace_settings.name = 'Non-Color'
    ti.image = im; ti.extension = 'CLIP'; ti.interpolation = 'Linear'
    if uvmap:
        uv = N.new('ShaderNodeUVMap'); L.new(uv.outputs['UV'], ti.inputs['Vector'])
    else:
        tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs['Vector'])
        cmb = N.new('ShaderNodeCombineXYZ')
        ex = extent if isinstance(extent, (tuple, list)) else (extent, extent)
        for i, ax in enumerate(plane):
            f = math_node(N, 'MULTIPLY_ADD', None, 1 / (2 * ex[i])); f.inputs[2].default_value = 0.5 - center[i] / (2 * ex[i])
            L.new(sep.outputs[ax], f.inputs[0]); L.new(f.outputs[0], cmb.inputs['XY'[i]])
        L.new(cmb.outputs['Vector'], ti.inputs['Vector'])
    msk = ti.outputs['Color']
    bw = N.new('ShaderNodeRGBToBW'); L.new(msk, bw.inputs['Color'])
    emission(N, L, b, bw.outputs['Val'], glow, strength)
    if cut:
        dk = mix(N, L, bw.outputs['Val'], b.inputs['Base Color'].links[0].from_socket, (0.02, 0.015, 0.02))
        L.new(dk, b.inputs['Base Color'])
    _mats[key] = m
    return m

def rubble(n, r0, r1, sz=(0.06, 0.16), mat=None, part='base', c=(0, 0), seed=1, name='Rubble', zmax=0.0):
    """Broken stones strewn in a ring r0..r1 round c."""
    rg = random.Random(seed); bms = []
    for i in range(n):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(r0, r1); s = rg.uniform(*sz)
        st = ico(s, 1);
        for v in st.verts: v.co = Vector((v.co.x * rg.uniform(0.7, 1.3), v.co.y * rg.uniform(0.7, 1.3), v.co.z * rg.uniform(0.45, 0.9)))
        xf(st, (c[0] + cos(a) * r, c[1] + sin(a) * r, s * 0.3 + rg.uniform(0, zmax)), (rg.uniform(0, 1), rg.uniform(0, 1), rg.uniform(0, 6)))
        bms.append(st)
    return obj(name, join(*bms), mat, part, bevel=0.0)

def light(name, kind, energy, color, part='lights', **kw):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    for k, v in kw.items(): setattr(d, k, v)
    o = bpy.data.objects.new(name, d); COLL[part].objects.link(o); return o

def aim(o, frm):
    o.rotation_euler = (-Vector(frm)).to_track_quat('-Z', 'Y').to_euler()

# ================================================================ the scene, camera and passes
sc = bpy.context.scene

def clear_scene():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)
    for me in list(bpy.data.meshes):
        if me.users == 0: bpy.data.meshes.remove(me)
    for l in list(bpy.data.lights):
        if l.users == 0: bpy.data.lights.remove(l)
    COLL.clear()
    for k in ('base', 'spin', 'broken', 'glowlights', 'sun', 'ground', 'lights'):
        COLL[k] = bpy.data.collections.new(k); sc.collection.children.link(COLL[k])

def setup_render():
    try: sc.render.engine = 'CYCLES'
    except TypeError as e: print(e)
    cy = sc.cycles
    cy.device = 'CPU'
    cy.samples = 24 if FAST else 96
    cy.use_denoising = True
    cy.max_bounces = 5; cy.caustics_reflective = False; cy.caustics_refractive = False
    cy.filter_width = 1.0
    sc.render.film_transparent = True
    sc.render.use_persistent_data = False
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '8'
    try: sc.view_settings.view_transform = 'AgX'
    except TypeError as e: print(e)
    try: sc.view_settings.look = 'AgX - Punchy'
    except TypeError:
        try: sc.view_settings.look = 'Punchy'
        except TypeError: pass
    sc.view_settings.exposure = 0.35
    w = bpy.data.worlds.new('Dusk'); sc.world = w
    try: w.use_nodes = True
    except Exception: pass
    next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs['Color'].default_value = (0.03, 0.028, 0.045, 1)

def world_bg(on):
    next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND').inputs['Color'].default_value = (0.03, 0.028, 0.045, 1) if on else (0, 0, 0, 1)

def rig():
    """The lights of the painted art: a cool key from the upper left, a warm fill, a rim; a shadow catcher."""
    aim(light('Key', 'SUN', 2.6, (0.82, 0.86, 1.0), 'sun', angle=radians(12)), (-0.3, -1.0, 2.1))
    aim(light('Fill', 'SUN', 0.5, (1.0, 0.72, 0.5), 'sun', angle=radians(30)), (1.0, -0.2, 0.5))
    aim(light('Rim', 'SUN', 1.8, (0.55, 0.62, 1.0), 'sun', angle=radians(8)), (0.15, 1.0, 0.7))
    gbm = bmesh.new(); bmesh.ops.create_grid(gbm, x_segments=1, y_segments=1, size=4.0)
    g = obj('Ground', gbm, pmat('Catcher', (0.5, 0.5, 0.5), 1.0), 'ground'); g.is_shadow_catcher = True

CAM = {}
def camera(extent):
    """An orthographic camera of the game's view framing the world-px box extent = (L, R, B, T) (screen x, screen up)."""
    cd = bpy.data.cameras.new('Iso'); cd.type = 'ORTHO'; cd.sensor_fit = 'VERTICAL'; cd.clip_end = 200
    cam = bpy.data.objects.new('Iso', cd); sc.collection.objects.link(cam); sc.camera = cam
    cam.rotation_euler = (radians(60), 0, radians(45)); bpy.context.view_layer.update()
    RV, UV, FV = [cam.matrix_world.to_3x3() @ Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, -1))]
    L_, R_, B_, T_ = extent
    W_, H_ = R_ - L_, T_ - B_
    cx, cy = (L_ + R_) / 2 / PX, (B_ + T_) / 2 / PX
    cam.location = RV * cx + UV * cy - FV * 50
    cd.ortho_scale = H_ / PX
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W_ * S, H_ * S, 100
    CAM.update(RV=RV, UV=UV, anchor=(-L_, T_), size=(W_, H_))

def screen_bounds(objs):
    RV = Matrix.Rotation(radians(45), 3, 'Z') @ Vector((1, 0, 0))
    cam_m = Euler((radians(60), 0, radians(45))).to_matrix()
    RV, UV = cam_m @ Vector((1, 0, 0)), cam_m @ Vector((0, 1, 0))
    dg = bpy.context.evaluated_depsgraph_get(); xs, ys = [], []
    for o in objs:
        if o.type != 'MESH': continue
        e = o.evaluated_get(dg); me = e.to_mesh()
        for v in me.vertices:
            p = e.matrix_world @ v.co; xs.append(p.dot(RV)); ys.append(p.dot(UV))
        e.to_mesh_clear()
    return min(xs), max(xs), min(ys), max(ys)

def scr(p):
    """World px from the tile centre (screen y down) of a point in Blender space."""
    p = Vector(p); return [round(p.dot(CAM['RV']) * PX, 1), round(-p.dot(CAM['UV']) * PX, 1)]

def render(path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def set_glow(k):
    for s, v in EMIT: s.default_value = v * k

def show(parts, holdout=(), shadow=()):
    """Render the collections in parts; holdout ones cut their shape out; shadow ones only cast shadows."""
    for name, c in COLL.items():
        if name in ('sun', 'lights', 'glowlights'): continue
        for o in c.objects:
            o.hide_render = name not in parts and name not in holdout and name not in shadow
            o.is_holdout = name in holdout
            o.visible_camera = name not in shadow
            o.visible_glossy = name not in shadow
            o.visible_diffuse = name not in shadow

def lights(sun, glow):
    for o in COLL['sun'].objects: o.hide_render = not sun
    for o in COLL['glowlights'].objects: o.hide_render = not glow or '--nolights' in ARGS

# ================================================================ the props
PROPS = {}
def prop(pid, **kw):
    """Register a builder: @prop('id', tint=True, spin=None, broken=None, pad=8, desc='...')."""
    def deco(fn): PROPS[pid] = dict(fn=fn, **kw); return fn
    return deco

# a builder fills the collections (base, spin, broken, glowlights) and returns {'points': {name: Vector or [Vector]}}
# the "glow colour" of a tinted prop is white: the game tints it

WHITE = (1.0, 1.0, 1.0)

def glow_light(name, pos, energy, color=WHITE, r=0.1, part='glowlights'):
    l = light(name, 'POINT', energy, color, part, shadow_soft_size=r); l.location = pos; return l

# ---------------------------------------------------------------- shared pieces
def stepped_plinth(r0, steps, mat, sides=4, rot=pi / 4, jitter=0.03, name='Plinth', part='base'):
    """Square (or n-sided) steps of stone: r0 the bottom's half width, steps [(dr, h)]."""
    z = 0; r = r0; bms = []
    for dr, h in steps:
        bms.append(prism(sides, r / cos(pi / sides), z, z + h, rot=rot, jitter=jitter)); z += h; r -= dr
    obj(name, join(*bms), mat, part, bevel=0.012)
    return z

def run_prop(pid, spec):
    d = os.path.join(OUT, pid); os.makedirs(d, exist_ok=True)
    EMIT.clear(); clear_scene(); rig()
    RNG.seed(hash(pid) & 0xffff)
    info = spec['fn']() or {}
    bpy.context.view_layer.update()
    # frame every part (base, spin, broken) with one crop, so the layers share an anchor
    objs = [o for k in ('base', 'spin', 'broken') for o in COLL[k].objects]
    x0, x1, y0, y1 = screen_bounds(objs)
    pad = spec.get('pad', 8)
    L_, R_ = math.floor(x0 * PX) - pad, math.ceil(x1 * PX) + pad
    B_, T_ = math.floor(y0 * PX) - pad, math.ceil(y1 * PX) + pad
    camera((L_, R_, B_, T_))
    tint = spec.get('tint', False)
    t0 = time.time()
    has_spin = len(COLL['spin'].objects) > 0
    has_broken = len(COLL['broken'].objects) > 0
    still = ['base', 'ground'] + ([] if spec.get('spin_alone') else (['spin'] if has_spin else []))
    # base: lit by the sun only, every glow dark
    set_glow(0); lights(True, False); world_bg(True)
    show(still, shadow=['spin'] if has_spin and spec.get('spin_alone') else []); render(os.path.join(d, 'base.png'))
    # glow: only its own light, on black, no ground
    set_glow(1); lights(False, True); world_bg(False)
    show([k for k in still if k != 'ground']); render(os.path.join(d, 'glow.png'))
    if has_broken:
        set_glow(0); lights(True, False); world_bg(True)
        show(['broken', 'ground']); render(os.path.join(d, 'broken.png'))
        if spec.get('broken_glow'):
            set_glow(1); lights(False, True); world_bg(False); show(['broken']); render(os.path.join(d, 'brokenglow.png'))
    if has_spin and spec.get('spin_alone'):
        n = 4 if FAST else SPIN_N; root = info['spin_root']
        a0 = root.rotation_euler.z
        for f in range(n):
            root.rotation_euler.z = a0 + 2 * pi * f / n * spec.get('spin_dir', 1)
            if 'spin_pose' in info: info['spin_pose'](f / n)
            bpy.context.view_layer.update()
            set_glow(0); lights(True, False); world_bg(True); show(['spin'], holdout=['base']); render(os.path.join(d, f'spin_{f:02d}.png'))
            set_glow(1); lights(False, True); world_bg(False); show(['spin'], holdout=['base']); render(os.path.join(d, f'spinglow_{f:02d}.png'))
        root.rotation_euler.z = a0
    pts = {}
    for k, v in (info.get('points') or {}).items():
        pts[k] = [scr(p) for p in v] if isinstance(v, list) else scr(v)
    meta = dict(id=pid, scale=S, size=list(CAM['size']), anchor=list(CAM['anchor']), tint=tint, points=pts,
                spin=(4 if FAST else SPIN_N) if has_spin and spec.get('spin_alone') else 0, broken=has_broken,
                broken_glow=bool(spec.get('broken_glow')), desc=spec.get('desc', ''), glow=spec.get('glow', '#ffffff'),
                group=spec.get('group', ''))
    json.dump(meta, open(os.path.join(d, 'meta.json'), 'w'), indent=1)
    print(f'{pid}: {CAM["size"][0]}x{CAM["size"][1]} world px, {time.time() - t0:.1f} s', flush=True)

# the builders live in props3d_lib.py (one function per prop; it takes these helpers from __main__)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import props3d_lib  # noqa: E402  (registers with @prop)

if True:
    if '--list' in ARGS:
        for k, v in PROPS.items(): print(k, '-', v.get('desc', ''))
        sys.exit(0)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    setup_render()
    for pid, spec in PROPS.items():
        if ONLY and pid not in ONLY: continue
        run_prop(pid, spec)
    print('done')

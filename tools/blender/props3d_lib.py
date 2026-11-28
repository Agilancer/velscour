"""The props of tools/blender/props3d.py, one builder each (docs/PROPS_3D.md). Helpers come from props3d.py (__main__).
A builder fills the collections base / spin / broken / glowlights and returns {'points': {...}} (+ 'spin_root').
Things that glow are white in a tinted prop (the game colours them) or in their own colour."""
from __main__ import *  # noqa: F401,F403
import __main__ as K
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix, Euler
import bmesh, random


def skull(p, r, yaw, mat, part='base'):
    """A skull lying at p (on the ground), facing yaw: a cranium, a jaw, dark sockets."""
    cr = sphere(r, 14, 10)
    for v in cr.verts:
        if v.co.y < -r * 0.3 and v.co.z < 0: v.co.z *= 0.6
    jw = box(r * 1.1, r * 0.8, r * 0.5, (0, -r * 0.55, -r * 0.75))
    sk = join(cr, jw); xf(sk, (0, 0, 0), (0, 0, yaw)); xf(sk, (p.x, p.y, p.z + r * 0.85))
    obj('Skull', sk, mat, part, smooth=True)
    sock = pmat('m_socket', hexc('#050404'), 0.9)
    for sx in (-1, 1):
        e = sphere(r * 0.26, 8, 6, (sx * r * 0.38, -r * 0.82, -r * 0.05)); xf(e, (0, 0, 0), (0, 0, yaw)); xf(e, (p.x, p.y, p.z + r * 0.85))
        obj('Socket', e, sock, part, smooth=True)


def ice_mat(key):
    """Clear blue ice: mostly transmissive (what is frozen in it shows), cracks that catch the light."""
    if key in K._mats: return K._mats[key]
    m, N, L, b = new_mat(key)
    b.inputs['Base Color'].default_value = (*hexc('#b8d8f0'), 1); b.inputs['Roughness'].default_value = 0.12
    b.inputs['Transmission Weight'].default_value = 0.8; b.inputs['IOR'].default_value = 1.31
    b.inputs['Coat Weight'].default_value = 0.6
    tc = N.new('ShaderNodeTexCoord'); vo = N.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = 2.6
    L.new(tc.outputs['Object'], vo.inputs['Vector'])
    crack = ramp(N, [(0.0, (1, 1, 1)), (0.018, (0, 0, 0))]); L.new(vo.outputs['Distance'], crack.inputs['Fac'])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3; L.new(tc.outputs['Object'], nz.inputs['Vector'])
    keep = ramp(N, [(0.45, (0, 0, 0)), (0.6, (1, 1, 1))]); L.new(nz.outputs['Fac'], keep.inputs['Fac'])
    mul = math_node(N, 'MULTIPLY'); L.new(crack.outputs['Color'], mul.inputs[0]); L.new(keep.outputs['Color'], mul.inputs[1])
    emission(N, L, b, mul.outputs[0], WHITE, 0.9)
    rr = mix(N, L, crack.outputs['Color'], (0.12,) * 3, (0.6,) * 3); L.new(rr, b.inputs['Roughness'])
    K._mats[key] = m
    return m


def M():
    """The shared materials (made on first use, kept across props)."""
    return dict(
        basalt=tmat('m_basalt', 'basalt', 1.6, (0.85, 0.82, 0.9), 0.82, edge=0.8),
        chapel=tmat('m_chapel', 'chapel', 1.4, (0.62, 0.6, 0.66), 0.8, edge=0.7),
        slate=tmat('m_slatestone', 'slatestone', 1.6, (0.8, 0.78, 0.85), 0.82, edge=0.7),
        soot=tmat('m_soot', 'soot', 1.5, (0.8, 0.75, 0.75), 0.85, edge=0.6),
        starless=tmat('m_starless', 'starless', 1.2, (1, 1, 1), 0.7, edge=0.6),
        cinder=tmat('m_cinder', 'cinder', 1.2, (1, 1, 1), 0.8, edge=0.5),
        iron=tmat('m_iron', 'gunmetal', 3.0, (0.95, 0.9, 0.86), 0.42, metal=0.85, bump=0.2),
        rust=tmat('m_rust', 'flaked', 2.5, (0.8, 0.7, 0.62), 0.6, metal=0.6, bump=0.3),
        bronze=tmat('m_bronze', 'bronze', 2.5, (0.9, 0.8, 0.7), 0.45, metal=0.85, bump=0.2),
        gold=tmat('m_gold', 'gold', 3.0, (1, 0.9, 0.7), 0.35, metal=0.95, bump=0.2),
        bone=pmat('m_bone', hexc('#b8a888'), 0.6),
        wax=pmat('m_wax', hexc('#c8bea4'), 0.45),
    )


# ---------------------------------------------------------------- happenings: the shrines (seven kinds, tinted live)
@prop('shrine', tint=True, spin_alone=True, group='happenings', desc='A dungeon shrine: a rune-cut obelisk whose horns cradle a turning crystal (seven kinds, coloured live)')
def shrine():
    m = M()
    top = stepped_plinth(0.56, [(0.1, 0.11), (0.09, 0.1), (0.06, 0.06)], m['basalt'])
    z0, z1 = top, top + 1.08
    runes = rune_mat('m_shrine_runes', 'chapel', WHITE, 10.0, 1.4, (0.55, 0.53, 0.6), density=3.2, seed=1.3, strip=0.055, rows=(0.11, 0.05), z0=z0 + 0.16, z1=z1 - 0.08)
    # the shaft: four faces tapering, cut with a column of glyphs down each that wake
    obj('Shaft', prism(4, 0.25 / cos(pi / 4), z0, z1, rtop=0.17 / cos(pi / 4), rot=pi / 4, jitter=0.015), runes, bevel=0.015)
    # an iron collar and the two horns that hold the crystal
    obj('Collar', prism(8, 0.2, z1 - 0.02, z1 + 0.09, rtop=0.21, rot=pi / 8), m['iron'], bevel=0.01)
    obj('Collar2', prism(8, 0.215, z0 + 0.04, z0 + 0.12, rot=pi / 8), m['iron'], bevel=0.01)
    hz = z1 + 0.08
    for sgn in (-1, 1):
        # the horns spread along the screen's left-right (Blender (1, 1, 0)), so neither hides the crystal
        d = Vector((1, 1, 0)).normalized() * sgn
        path = [Vector((0, 0, hz)) + d * 0.1 + Vector((0, 0, 0)),
                Vector((0, 0, hz)) + d * 0.3 + Vector((0, 0, 0.14)),
                Vector((0, 0, hz)) + d * 0.34 + Vector((0, 0, 0.44)),
                Vector((0, 0, hz)) + d * 0.2 + Vector((0, 0, 0.74))]
        pts = []
        for i in range(len(path) - 1):
            for t in range(6): pts.append(path[i].lerp(path[i + 1], t / 6))
        pts.append(path[-1])
        obj('Horn', tube(pts, lambda t: 0.07 * (1 - t) + 0.01, 10), m['basalt'], smooth=True)
    # candles of witchfire round the foot (tinted with the shrine)
    flame = pmat('m_shrine_flame', (0.0, 0.0, 0.0), 1.0, glow=WHITE, strength=16)
    fl = []
    for i, (a, h) in enumerate(((0.3, 0.16), (1.2, 0.11), (2.6, 0.14), (4.0, 0.1), (5.1, 0.13))):
        r = 0.47; c = (cos(a) * r, sin(a) * r)
        obj('Candle', cyl(0.034, 0.0, h + 0.03, 8, c=c), m['wax'], smooth=True); h += 0.03
        f = ico(0.028, 1, (c[0], c[1], h + 0.035)); xf(f, scale=(1, 1, 1))
        for v in f.verts: v.co.z = h + 0.025 + (v.co.z - h - 0.035) * 1.9
        obj('Flame', f, flame, smooth=True, shadow=False)
        fl.append(Vector((c[0], c[1], h + 0.04)))
    # a skull at the foot, toward the viewer
    sk = sphere(0.065, 12, 8, (0.28, -0.3, 0.06)); obj('Skull', sk, m['bone'], smooth=True)
    # the crystal: floats between the horns and turns (its own frames)
    cz = hz + 0.44
    root = bpy.data.objects.new('SpinRoot', None); COLL['spin'].objects.link(root); root.location = (0, 0, cz)
    gem = obj('Gem', bipyramid(0.52, 0.15, 6, rot=(0, 0, 0), jitter=0.1), crystal_mat('m_shrine_gem', hexc('#2a2a32'), WHITE, 7.0), 'spin')
    gem.parent = root
    for i in range(3):
        a = i * 2 * pi / 3
        sm = obj('Chip', bipyramid(0.1, 0.03, 5, (cos(a) * 0.24, sin(a) * 0.24, sin(a * 2) * 0.08), (0.3, 0.2, a)), crystal_mat('m_shrine_gem', hexc('#2a2a32'), WHITE, 7.0), 'spin')
        sm.parent = root
    glow_light('GemLight', (0, 0, cz), 14)
    glow_light('FootLight', (0, -0.1, 0.35), 2.5, r=0.3)
    for p in fl: glow_light('CandleL', p + Vector((0, 0, 0.05)), 0.4, r=0.03)
    return {'points': {'gem': Vector((0, 0, cz)), 'top': Vector((0, 0, hz + 0.72)), 'flames': fl}, 'spin_root': root}


# ---------------------------------------------------------------- Velscour's fight (game/velscour.js crystal())
def spin_root(z, name='SpinRoot'):
    root = bpy.data.objects.new(name, None); COLL['spin'].objects.link(root); root.location = (0, 0, z); return root


@prop('velscour_seal', tint=True, spin_alone=True, group='velscour', desc="Velscour's Four Seals: a sigil disc turning over a chained dais")
def velscour_seal():
    m = M()
    dais = mask_mat('m_seal_dais', 'starless', sigil_png('seal_dais', 512, rings=(0.74, 0.97), band=(0.77, 0.94), star=0, n=26, seed=21), WHITE, 6.0, 1.3, (0.7, 0.66, 0.75), plane='XY', extent=0.5)
    obj('Dais', prism(8, 0.56, 0, 0.1, rot=pi / 8), m['basalt'], bevel=0.012)
    obj('DaisTop', prism(8, 0.5, 0.1, 0.17, rot=pi / 8), dais, bevel=0.01)
    # four iron posts with chains up to the disc
    cz = 0.95
    for i in range(4):
        a = pi / 4 + i * pi / 2; p = Vector((cos(a) * 0.43, sin(a) * 0.43, 0.17))
        obj('Post', prism(4, 0.04, 0.17, 0.42, rtop=0.025, rot=pi / 4 + a, c=(p.x, p.y)), m['iron'], bevel=0.005)
        obj('PostCap', ico(0.035, 1, (p.x, p.y, 0.44)), m['iron'], smooth=True)
        q = Vector((cos(a) * 0.12, sin(a) * 0.12, cz - 0.2))
        chain(Vector((p.x, p.y, 0.4)), q, 0.075, 0.012, sag=0.06, mat=m['iron'], name='SealChain')
    root = spin_root(cz)
    disc = mask_mat('m_seal_disc', 'starless', sigil_png('seal_disc', 512, rings=(0.58, 0.62, 0.88), band=(0.64, 0.86), star=5, n=14, seed=42), WHITE, 9.0, 1.6, (0.62, 0.58, 0.7), plane='XY', extent=0.34)
    d = obj('Disc', cyl(0.34, -0.035, 0.035, 40), disc, 'spin', bevel=0.008); d.rotation_euler = (pi / 2, 0, 0); d.parent = root
    rim = obj('Rim', torus(0.355, 0.035, 40, 8), m['iron'], 'spin', smooth=True); rim.rotation_euler = (pi / 2, 0, 0); rim.parent = root
    for i in range(6):   # bosses round the rim
        a = i * pi / 3
        b_ = obj('Boss', ico(0.035, 1, (cos(a) * 0.36, 0, sin(a) * 0.36)), m['iron'], 'spin', smooth=True); b_.parent = root
    for i in range(3):   # three runestones orbit it
        a = i * 2 * pi / 3
        st = obj('Orbit', bipyramid(0.13, 0.045, 4, (cos(a) * 0.5, sin(a) * 0.5, 0.18 * sin(a + 1)), (0.2, 0.3, a)), crystal_mat('m_seal_gem', hexc('#26222e'), WHITE, 6.0), 'spin')
        st.parent = root
    glow_light('DiscL', (0, 0, cz - 0.48), 0.7, r=0.15)
    # broken: the disc split on the dais, the chains slack
    for k, (ox, oy, rz) in enumerate(((0.1, -0.05, 0.4), (-0.15, 0.12, 2.6))):
        half = cyl(0.3, -0.03, 0.03, 20)
        bmesh.ops.bisect_plane(half, geom=half.verts[:] + half.edges[:] + half.faces[:], plane_co=(0.02 * (1 - 2 * k), 0, 0), plane_no=(1 - 2 * k, 0.3, 0), clear_inner=True)
        bmesh.ops.holes_fill(half, edges=[e for e in half.edges if e.is_boundary])
        xf(half, (ox, oy, 0.21 + k * 0.04), (0.12 * (k + 1), 0.1, rz))
        obj('Half', half, disc, 'broken')
    obj('BDais', prism(8, 0.56, 0, 0.1, rot=pi / 8), m['basalt'], 'broken', bevel=0.012)
    obj('BDaisTop', prism(8, 0.5, 0.1, 0.17, rot=pi / 8), dais, 'broken', bevel=0.01)
    for i in range(4):
        a = pi / 4 + i * pi / 2; p = Vector((cos(a) * 0.43, sin(a) * 0.43, 0.17))
        obj('BPost', prism(4, 0.04, 0.17, 0.42, rtop=0.025, rot=pi / 4 + a, c=(p.x, p.y)), m['iron'], 'broken', bevel=0.005)
        chain(Vector((p.x, p.y, 0.4)), Vector((cos(a + 0.5) * 0.2, sin(a + 0.5) * 0.2, 0.19)), 0.075, 0.012, sag=0.15, mat=m['iron'], part='broken', name='BChain')
    rubble(14, 0.1, 0.5, (0.025, 0.06), m['basalt'], 'broken', seed=3, zmax=0.17)
    return {'points': {'gem': Vector((0, 0, cz)), 'beam': Vector((0, 0, cz))}, 'spin_root': root}


@prop('heart_shard', spin_alone=True, group='velscour', glow='#ff3050', broken_glow=True, desc="Velscour's Heart Shards: a clot of blood crystal adrift in the dark")
def heart_shard():
    m = M()
    blood = crystal_mat('m_heart', hexc('#3a0408'), hexc('#ff1a30'), 2.2)
    cz = 0.85
    root = spin_root(cz)
    core = obj('Core', ico(0.2, 2), blood, 'spin', smooth=False); core.parent = root
    for v in core.data.vertices: v.co *= random.Random(int(v.index)).uniform(0.85, 1.15)
    rg = random.Random(5)
    dirs = [Vector((0, 0, 1)), Vector((0.2, 0.1, -1))] + [Vector((cos(a), sin(a), rg.uniform(-0.5, 0.7))) for a in (i * 2 * pi / 7 + rg.uniform(-0.3, 0.3) for i in range(7))]
    dirs += [Vector((cos(a), sin(a), rg.uniform(0.3, 1.2))) for a in (i * 2 * pi / 4 + 0.6 for i in range(4))]
    for i, d in enumerate(dirs):
        d.normalize()
        h = rg.uniform(0.3, 0.48) * (1.25 if d.z > 0.6 else 0.8 if d.z < -0.6 else 1)
        sh = shard(h, rg.uniform(0.07, 0.11), 6, 0.35, 0.18, base=0.3)
        q = d.to_track_quat('Z', 'Y')
        bmesh.ops.transform(sh, matrix=Matrix.Translation(d * 0.08) @ q.to_matrix().to_4x4(), verts=sh.verts)
        o = obj('Spike', sh, blood, 'spin'); o.parent = root
    # a ring of dark iron the shards grew through
    r = obj('Band', torus(0.27, 0.025, 28, 6), m['iron'], 'spin', smooth=True); r.rotation_euler = (0.5, 0.3, 0); r.parent = root
    glow_light('HeartL', (0, 0, cz - 0.5), 1.2, hexc('#ff3a40'), r=0.12)
    # broken: shards in a slick of blood
    bl = pmat('m_blood', hexc('#2a0205'), 0.1, coat=0.9)
    pool = obj('Pool', cyl(0.42, 0.0, 0.006, 24), bl, 'broken', smooth=True)
    for v in pool.data.vertices:
        if v.co.length > 0.1: f = random.Random(v.index).uniform(0.6, 1.15); v.co.x *= f; v.co.y *= f
    for i in range(10):
        a = rg.uniform(0, 2 * pi); rr = rg.uniform(0, 0.38)
        sh = shard(rg.uniform(0.08, 0.22), rg.uniform(0.025, 0.05), 5, 0.4, 0.2, c=(cos(a) * rr, sin(a) * rr, 0))
        xf(sh, rot=(rg.uniform(0.6, 1.4), 0, rg.uniform(0, 6)))
        for v in sh.verts: v.co.z = max(v.co.z, 0)
        obj('BShard', sh, blood, 'broken')
    glow_light('BL', (0, 0, 0.25), 1.5, hexc('#ff3a40'), r=0.3)
    return {'points': {'gem': Vector((0, 0, cz)), 'beam': Vector((0, 0, cz))}, 'spin_root': root}


@prop('bound_obelisk', tint=True, group='velscour', desc='A Bound Obelisk: a black obelisk wound in chains, its runes white-hot while Velscour drinks from it')
def bound_obelisk():
    m = M()
    obs = tmat('m_obsidian', 'starless', 1.1, (0.55, 0.5, 0.6), 0.35, coat=0.6, edge=0.9)
    top = stepped_plinth(0.6, [(0.12, 0.12), (0.1, 0.1)], m['basalt'])
    z0, z1 = top, top + 1.9
    runes = rune_mat('m_bound_runes', 'starless', WHITE, 9.0, 1.1, (0.5, 0.46, 0.56), density=3.4, seed=7.7, strip=0.06, rows=(0.13, 0.07), z0=z0 + 0.15, z1=z1 - 0.1)
    obj('Shaft', prism(4, 0.27 / cos(pi / 4), z0, z1, rtop=0.17 / cos(pi / 4), rot=pi / 4), runes, bevel=0.014)
    tip = prism(4, 0.17 / cos(pi / 4), z1, z1 + 0.25, rtop=0.001, rot=pi / 4)
    obj('Pyramidion', tip, obs, bevel=0.006)
    # glowing chains wound round the shaft, and down to four floor anchors
    hot = pmat('m_hotchain', hexc('#3a3434'), 0.4, metal=0.8, glow=WHITE, strength=3.0)
    path = []
    for i in range(80):
        t = i / 79; z = z0 + 0.35 + t * 1.15; r = (0.27 - (z - z0) / (z1 - z0) * 0.1) + 0.035
        a = t * 2 * pi * 2.2
        path.append(Vector((cos(a) * r * 1.12, sin(a) * r * 1.12, z)))
    chain(None, None, 0.085, 0.015, mat=hot, name='Wind', path=path)
    for i in range(4):
        a = pi / 4 + i * pi / 2 + 0.25; ax_ = Vector((cos(a) * 0.62, sin(a) * 0.62, 0.0))
        obj('Anchor', prism(6, 0.06, 0.0, 0.08, rtop=0.045, c=(ax_.x, ax_.y)), m['iron'], bevel=0.005)
        obj('Ring', torus(0.045, 0.012, 12, 6, (ax_.x, ax_.y, 0.11), (pi / 2, 0, a)), m['iron'], smooth=True)
        hi = Vector((cos(a - 0.4) * 0.22, sin(a - 0.4) * 0.22, z0 + 0.55 + 0.25 * (i % 2)))
        chain(ax_ + Vector((0, 0, 0.11)), hi, 0.085, 0.015, sag=0.08, mat=hot, name='Tether')
    glow_light('RuneL', (0, -0.5, z0 + 1.0), 0.9, r=0.4); glow_light('RuneL2', (0.5, 0, z0 + 1.0), 0.6, r=0.4)
    glow_light('TipL', (0, 0, z1 + 0.35), 1.0, r=0.2)
    # broken: the shaft snapped low, its top fallen, the chains slack
    obj('BPlinth', join(prism(4, 0.6 / cos(pi / 4), 0, 0.12, rot=pi / 4), prism(4, 0.48 / cos(pi / 4), 0.12, 0.22, rot=pi / 4)), m['basalt'], 'broken', bevel=0.012)
    stump = prism(4, 0.27 / cos(pi / 4), z0, z0 + 0.55, rtop=0.25 / cos(pi / 4), rot=pi / 4)
    bmesh.ops.subdivide_edges(stump, edges=[e for e in stump.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4 and e.verts[0].co.z > z0 + 0.3], cuts=5)
    rgb = random.Random(5)
    for v in stump.verts:
        if v.co.z > z0 + 0.3: v.co.z += rgb.uniform(-0.2, 0.1) + 0.08 * sin(v.co.x * 20)
    obj('Stump', stump, runes, 'broken', bevel=0.006)
    fallen = prism(4, 0.25 / cos(pi / 4), 0, 0.85, rtop=0.17 / cos(pi / 4), rot=pi / 4)
    bmesh.ops.subdivide_edges(fallen, edges=[e for e in fallen.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4 and e.verts[0].co.z < 0.01], cuts=5)
    for v in fallen.verts:
        if v.co.z < 0.01: v.co.z += rgb.uniform(-0.05, 0.16)
    fallen = join(fallen, prism(4, 0.17 / cos(pi / 4), 0.85, 1.05, rtop=0.001, rot=pi / 4))
    xf(fallen, (0.25, 0.55, 0.22), (radians(84), 0, radians(30)))
    obj('Fallen', fallen, runes, 'broken', bevel=0.006)
    for k, (dx, dy, rz) in enumerate(((-0.45, 0.1, 0.3), (0.5, -0.2, 1.2))):
        ch_ = box(0.22, 0.18, 0.16); jag(ch_, 0.03, 20 + k, cuts=1); xf(ch_, (dx, dy, 0.08), (0.2, 0.3, rz)); obj('Chunk', ch_, runes, 'broken', bevel=0.005)
    rubble(18, 0.25, 0.75, (0.03, 0.08), obs, 'broken', seed=9, zmax=0.05)
    for i in range(4):
        a = pi / 4 + i * pi / 2 + 0.25; ax_ = Vector((cos(a) * 0.62, sin(a) * 0.62, 0.0))
        obj('BAnchor', prism(6, 0.06, 0.0, 0.08, rtop=0.045, c=(ax_.x, ax_.y)), m['iron'], 'broken', bevel=0.005)
        chain(ax_ + Vector((0, 0, 0.08)), Vector((cos(a - 0.3) * 0.3, sin(a - 0.3) * 0.3, 0.24)), 0.085, 0.015, sag=0.1, mat=m['iron'], part='broken', name='BTether')
    return {'points': {'gem': Vector((0, 0, z1 + 0.1)), 'beam': Vector((0, 0, z0 + 1.2))}}


def jag(bm, amp, seed=1, zmin=-9, cuts=2):
    """Subdivide and jitter a mesh (broken stone, gnarled wood)."""
    if cuts: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    rg = random.Random(seed)
    for v in bm.verts:
        if v.co.z >= zmin: v.co += Vector((rg.uniform(-amp, amp), rg.uniform(-amp, amp), rg.uniform(-amp, amp)))
    return bm


def floor_shards(n, r, mat, part='broken', seed=3, h=(0.06, 0.18), w=(0.02, 0.045), name='BShard'):
    rg = random.Random(seed)
    for i in range(n):
        a = rg.uniform(0, 2 * pi); rr = rg.uniform(0, r)
        sh = shard(rg.uniform(*h), rg.uniform(*w), 5, 0.4, 0.2, c=(cos(a) * rr, sin(a) * rr, 0))
        xf(sh, rot=(rg.uniform(0.8, 1.5), 0, rg.uniform(0, 6)))
        for v in sh.verts: v.co.z = max(v.co.z, 0.0)
        obj(name, sh, mat, part)


# ---------------------------------------------------------------- raid Warding / Unstable crystals (tinted by element)
@prop('ward_crystal', tint=True, spin_alone=True, group='raid', broken_glow=True, desc='A Warding Crystal (BOSS ROOMs) or Unstable Crystal: a floating cluster that turns, coloured by its master')
def ward_crystal():
    m = M()
    cm = crystal_mat('m_ward', hexc('#262a34'), WHITE, 2.2)
    cz = 0.95
    root = spin_root(cz)
    rg = random.Random(11)
    main = obj('Main', bipyramid(0.78, 0.17, 6, mid=0.42, jitter=0.12), cm, 'spin'); main.parent = root
    for i in range(5):
        a = i * 2 * pi / 5 + 0.3
        h = rg.uniform(0.28, 0.42)
        o = obj('Side', bipyramid(h, 0.07, 5, (cos(a) * 0.15, sin(a) * 0.15, -0.06 + rg.uniform(-0.05, 0.08)), (cos(a + pi / 2) * 0.5, sin(a + pi / 2) * 0.5, 0), mid=0.4), cm, 'spin'); o.parent = root
    # an iron crown round its waist, and three chips that orbit
    band = obj('Band', torus(0.2, 0.018, 24, 6, (0, 0, -0.05)), m['iron'], 'spin', smooth=True); band.parent = root
    for i in range(6):
        a = i * pi / 3
        sp = obj('Spike', prism(4, 0.02, 0, 0.09, rtop=0.001, c=(cos(a) * 0.2, sin(a) * 0.2)), m['iron'], 'spin'); sp.location = (0, 0, -0.05); sp.parent = root
    for i in range(3):
        a = i * 2 * pi / 3
        o = obj('Chip', bipyramid(0.12, 0.035, 4, (cos(a) * 0.38, sin(a) * 0.38, 0.15 * sin(2 * a)), (0.4, 0.2, a)), cm, 'spin'); o.parent = root
    glow_light('WardL', (0, 0, cz - 0.55), 0.9, r=0.2)
    floor_shards(12, 0.4, cm, seed=12)
    obj('BBand', torus(0.2, 0.018, 24, 6, (0.1, -0.05, 0.02), (0.15, 0.1, 0)), m['iron'], 'broken', smooth=True)
    glow_light('BL', (0, 0, 0.3), 0.6, r=0.3)
    return {'points': {'gem': Vector((0, 0, cz)), 'beam': Vector((0, 0, cz))}, 'spin_root': root}


# ---------------------------------------------------------------- Velscour's Soul Lanterns (never drawn before)
@prop('soul_lantern', group='velscour', glow='#ffe08a', desc="A Soul Lantern in Velscour's abyss: an iron post hung with a cage of trapped soul-fire")
def soul_lantern():
    m = M()
    soul = pmat('m_soulfire', hexc('#000000'), 1.0, glow=hexc('#ffb850'), strength=3.0)
    m['iron'] = tmat('m_lanterniron', 'gunmetal', 3.0, (1.45, 1.38, 1.3), 0.4, metal=0.8, bump=0.2)
    obj('Foot', prism(8, 0.3, 0, 0.1, rtop=0.26), m['basalt'], bevel=0.01)
    obj('Foot2', prism(8, 0.2, 0.1, 0.22, rtop=0.12), m['iron'], bevel=0.01)
    obj('Post', cyl(0.045, 0.22, 2.05, 10, rtop=0.035), m['iron'], smooth=True)
    for z in (0.5, 1.2, 1.85): obj('Ring', torus(0.055, 0.015, 14, 6, (0, 0, z)), m['bronze'], smooth=True)
    # the arm out over the viewer's side and the cage hanging from it
    arm = [Vector((0, 0, 1.95)), Vector((0.12, -0.12, 2.05)), Vector((0.3, -0.3, 2.02)), Vector((0.36, -0.36, 1.92))]
    obj('Arm', tube(bezier(arm[0], arm[1] + (arm[2] - arm[1]) * 0.5, arm[3], 14), 0.022, 8), m['iron'], smooth=True)
    obj('Finial', join(ico(0.05, 1, (0, 0, 2.08)), prism(4, 0.03, 2.1, 2.26, rtop=0.001)), m['iron'], smooth=False)
    hx, hy = 0.36, -0.36
    chain(Vector((hx, hy, 1.92)), Vector((hx, hy, 1.72)), 0.06, 0.01, mat=m['iron'], name='Hang')
    cz = 1.48
    cage = []
    for i in range(6):
        a = i * pi / 3
        cage.append(tube(bezier((hx + cos(a) * 0.06, hy + sin(a) * 0.06, cz + 0.24), (hx + cos(a) * 0.17, hy + sin(a) * 0.17, cz + 0.05), (hx + cos(a) * 0.08, hy + sin(a) * 0.08, cz - 0.18), 10), 0.011, 5))
    obj('Cage', join(*cage, torus(0.07, 0.016, 14, 6, (hx, hy, cz + 0.24)), torus(0.09, 0.016, 14, 6, (hx, hy, cz - 0.18)),
                     prism(6, 0.09, cz - 0.24, cz - 0.18, rtop=0.09, c=(hx, hy))), m['iron'], smooth=True)
    # the soul in it: a flame that is a face's ghost
    fl = ico(0.06, 2, (hx, hy, cz - 0.03))
    for v in fl.verts: d = v.co.z - (cz - 0.01); v.co.z = cz - 0.01 + d * (1.9 if d > 0 else 1.0); v.co.x = hx + (v.co.x - hx) * (1 - max(0, d) * 2.5); v.co.y = hy + (v.co.y - hy) * (1 - max(0, d) * 2.5)
    obj('Soul', fl, soul, smooth=True, shadow=False)
    glow_light('SoulL', (hx, hy, cz), 3.5, hexc('#ffd890'), r=0.06)
    # bones of the ones it took, round the foot
    for i, a in enumerate((0.8, 2.4, 4.4)):
        skull(Vector((cos(a) * 0.36, sin(a) * 0.36, 0.0)), 0.065, a + pi, m['bone'])
    return {'points': {'gem': Vector((hx, hy, cz)), 'flame': Vector((hx, hy, cz + 0.05))}}


# ---------------------------------------------------------------- Abyssal Rift pylons (were treasure chests)
@prop('pylon', tint=True, spin_alone=True, group='rifts', desc='An Abyssal Rift pylon (Conduit, Frenzy, Aegis, Velocity): a crystal spire held in a bronze tripod over a rune plate')
def pylon():
    m = M()
    plate = mask_mat('m_pylon_plate', 'basalt', sigil_png('pylon_plate', 512, rings=(0.62, 0.95), band=(0.66, 0.9), star=3, n=20, seed=7), WHITE, 7.0, 1.4, (0.7, 0.68, 0.74), plane='XY', extent=0.55)
    obj('Plate', prism(12, 0.55, 0, 0.1, rot=0), m['basalt'], bevel=0.01)
    obj('PlateTop', prism(12, 0.5, 0.1, 0.15, rot=0), plate, bevel=0.008)
    legs = []
    for i in range(3):
        a = i * 2 * pi / 3 + pi / 6
        legs.append(tube(bezier((cos(a) * 0.44, sin(a) * 0.44, 0.15), (cos(a) * 0.4, sin(a) * 0.4, 1.0), (cos(a) * 0.14, sin(a) * 0.14, 1.75), 14), lambda t: 0.04 - 0.015 * t, 8))
        legs.append(ico(0.05, 1, (cos(a) * 0.44, sin(a) * 0.44, 0.17)))
        legs.append(prism(4, 0.03, 1.72, 1.98, rtop=0.002, c=(cos(a) * 0.14, sin(a) * 0.14)))
    obj('Tripod', join(*legs), m['bronze'], smooth=True)
    obj('Collar', torus(0.17, 0.025, 20, 6, (0, 0, 1.72)), m['bronze'], smooth=True)
    obj('Collar2', torus(0.3, 0.02, 20, 6, (0, 0, 0.95)), m['bronze'], smooth=True)
    cz = 1.22
    root = spin_root(cz)
    cm = crystal_mat('m_pylon_gem', hexc('#24262e'), WHITE, 2.2)
    g = obj('Spire', bipyramid(1.0, 0.15, 6, mid=0.55, jitter=0.08), cm, 'spin'); g.parent = root
    for i in range(4):
        a = i * pi / 2 + 0.4
        o = obj('Chip', bipyramid(0.14, 0.04, 4, (cos(a) * 0.28, sin(a) * 0.28, -0.2 + 0.12 * i), (0.3, 0.2, a)), cm, 'spin'); o.parent = root
    glow_light('PlateL', (0, 0, 0.45), 0.8, r=0.2); glow_light('TopL', (0, 0, 1.85), 0.7, r=0.15)
    return {'points': {'gem': Vector((0, 0, cz)), 'top': Vector((0, 0, 1.9))}, 'spin_root': root}


# ---------------------------------------------------------------- Seal the rift (scenarios, overworld tasks)
@prop('rift_tear', tint=True, group='scenarios', glow='#b050ff', desc='A rift to seal: a tear in the air ringed by three leaning menhirs; sealed, it leaves its sigil burned in the ground')
def rift_tear():
    m = M()
    stone = tmat('m_menhir', 'starless', 1.3, (0.72, 0.7, 0.76), 0.85, edge=0.7)
    tear_m = pmat('m_tear', hexc('#000000'), 1.0, glow=WHITE, strength=10)
    void = pmat('m_void', hexc('#020104'), 0.2, coat=0.6)
    stones = []
    for i in range(3):
        a = i * 2 * pi / 3 + 0.5; r = 0.62
        h = 1.15 + 0.2 * (i == 1)
        st = prism(5, 0.16, 0, h, rtop=0.07, jitter=0.18)
        jag(st, 0.02, i + 3, cuts=1)
        xf(st, (cos(a) * r, sin(a) * r, -0.05), (cos(a + pi / 2) * -0.25, sin(a + pi / 2) * -0.25, a))
        stones.append(st)
    runes = mask_mat('m_menhir_runes', 'starless', column_png('menhir', 128, 512, 5, 3), WHITE, 6.0, 1.3, (0.72, 0.7, 0.76), plane='XZ', extent=0.7, center=(0, 0.6))
    obj('Menhirs', join(*stones), runes, bevel=0.01)
    # the tear: a jagged lens standing in the air, rim of light, void inside
    cz = 0.95
    def lens(w, h, n=28, jit=0.0, seed=1):
        rg = random.Random(seed); pts = []
        for i in range(n):
            t = 2 * pi * i / n
            x = sin(t) * abs(sin(t)) ** 0.9 * w * (1 + rg.uniform(-jit, jit)); z = cos(t) * h * (1 + rg.uniform(-jit, jit) * 0.3)
            pts.append((x, z))
        return pts
    def disc(pts, y, z0):
        bm = bmesh.new(); vs = [bm.verts.new((x, y, z0 + z)) for x, z in pts]; c = bm.verts.new((0, y, z0))
        for i in range(len(vs)): bm.faces.new((vs[i], vs[(i + 1) % len(vs)], c))
        return bm
    rim = disc(lens(0.26, 0.62, 30, 0.25, 4), 0.0, cz); xf(rim, rot=(0, 0, pi / 4))
    obj('TearRim', rim, tear_m, shadow=False)
    core = disc(lens(0.17, 0.5, 30, 0.2, 5), -0.003, cz); xf(core, rot=(0, 0, pi / 4))
    obj('TearCore', core, void, shadow=False)
    core2 = disc(lens(0.17, 0.5, 30, 0.2, 5), 0.003, cz); xf(core2, rot=(0, 0, pi / 4))
    obj('TearCore2', core2, void, shadow=False)
    # torn ground under it, and debris hanging in the air
    rubble(10, 0.15, 0.45, (0.03, 0.07), stone, 'base', seed=6)
    rg = random.Random(8)
    for i in range(7):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(0.3, 0.45)
        obj('Debris', ico(rg.uniform(0.025, 0.05), 1, (cos(a) * r, sin(a) * r, cz + rg.uniform(-0.5, 0.6))), stone)
    glow_light('TearL', (0.0, -0.15, cz), 1.6, r=0.12); glow_light('TearL2', (0.0, 0.15, cz), 1.0, r=0.12)
    glow_light('GroundL', (0, 0, 0.3), 0.6, r=0.3)
    # sealed: the stones and a sigil burned where it was (drawn as the 'broken' state)
    for o in list(COLL['base'].objects):
        if o.name.startswith(('Menhirs', 'Rubble')):
            c = o.copy(); c.data = o.data.copy(); COLL['broken'].objects.link(c)
    sig = mask_mat('m_rift_scar', 'starless', sigil_png('rift_scar', 512, rings=(0.5, 0.9), band=(0.55, 0.85), star=7, n=16, seed=77), WHITE, 3.0, 1.3, (0.4, 0.38, 0.42), plane='XY', extent=0.5)
    obj('Scar', cyl(0.5, 0.0, 0.008, 32), sig, 'broken')
    glow_light('ScarL', (0, 0, 0.2), 0.2, r=0.3)
    return {'points': {'gem': Vector((0, 0, cz)), 'beam': Vector((0, 0, cz))}}


# ---------------------------------------------------------------- Breach keystones (and anything to carry and set)
@prop('keystone', tint=True, spin_alone=True, group='breach', glow='#c080ff', desc='A Breach keystone: a carved wedge of rift-stone turning in the air, its runes awake')
def keystone():
    m = M()
    cz = 0.78
    root = spin_root(cz)
    ks = mask_mat('m_keystone', 'starless', band_png('keystone', 1024, 128, 10, 9), WHITE, 7.0, 1.6, (0.7, 0.68, 0.76), uvmap=True)
    # a tapered wedge (an arch's keystone), wrapped with a band of runes (uv u round, v up)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    prof = [(-0.2, -0.3), (0.2, -0.3), (0.3, 0.3), (-0.3, 0.3)]   # x, z
    d = 0.14
    F = [bm.verts.new((x, -d, z)) for x, z in prof]; B = [bm.verts.new((x, d, z)) for x, z in prof]
    bm.faces.new(F[::-1]); bm.faces.new(B)
    for i in range(4):
        j = (i + 1) % 4; f = bm.faces.new((F[i], F[j], B[j], B[i]))
        for lp, (u, v) in zip(f.loops, ((i / 4, 0.0), ((i + 1) / 4, 0.0), ((i + 1) / 4, 1.0), (i / 4, 1.0))): lp[uv].uv = (u, v)
    o = obj('Wedge', bm, ks, 'spin', bevel=0.012); o.parent = root
    for sx in (-1, 1):
        b = obj('Clamp', box(0.035, 0.3, 0.09, (sx * 0.24, 0, 0.0)), m['bronze'], 'spin', bevel=0.005); b.parent = root
    for i in range(4):
        a = i * pi / 2
        c = obj('Mote', bipyramid(0.07, 0.02, 4, (cos(a) * 0.34, sin(a) * 0.34, 0.1 * sin(a * 3)), (0.3, 0.1, a)), crystal_mat('m_ks_mote', hexc('#24222e'), WHITE, 4.0), 'spin'); c.parent = root
    glow_light('KsL', (0, 0, cz - 0.45), 0.6, r=0.2)
    return {'points': {'gem': Vector((0, 0, cz))}, 'spin_root': root}


# ---------------------------------------------------------------- the Sea of Sand dunes' relics (game/dunes.js relic())
def sand_mound(r, h, mat, part='base', seed=1, c=(0, 0)):
    mat = fade_mat(mat.name + f'_fade{r:.2f}', mat, r)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=16, y_segments=16, size=r)
    rg = random.Random(seed)
    for v in bm.verts:
        d = (v.co.x ** 2 + v.co.y ** 2) ** 0.5 / r
        v.co.z = max(0, h * (1 - d * d)) * (1 + rg.uniform(-0.15, 0.15)) - 0.004
        v.co.x += c[0]; v.co.y += c[1]
    o = obj('Sand', bm, mat, part, smooth=True); return o


def sandmat():
    return tmat('m_sand', 'gildrock', 1.8, (0.95, 0.82, 0.62), 0.95, edge=0.0, bump=0.25)


@prop('singing_obelisk', tint=True, spin_alone=True, group='dunes', glow='#ffd070', desc='A Singing Obelisk of the dunes: hieroglyphs that hum, three gold rings wobbling round it')
def singing_obelisk():
    m = M()
    ss = tmat('m_sandstone', 'ashlar', 1.4, (1.08, 0.88, 0.64), 0.85, edge=0.8)
    sand_mound(0.85, 0.14, sandmat(), seed=4)
    obj('Plinth', prism(4, 0.42 / cos(pi / 4), 0.0, 0.2, rtop=0.38 / cos(pi / 4), rot=pi / 4), ss, bevel=0.012)
    z0, z1 = 0.2, 2.2
    col = column_png('sing', 128, 768, 9, 31, margin=0.06)
    glyphs = mask_mat('m_sing_glyphs', 'ashlar', col, WHITE, 8.0, 1.4, (1.08, 0.88, 0.64), plane='XZ', extent=(0.2, 1.0), center=(0, 1.2))
    glyphs2 = mask_mat('m_sing_glyphs2', 'ashlar', column_png('sing2', 128, 768, 9, 37, margin=0.06), WHITE, 8.0, 1.4, (1.08, 0.88, 0.64), plane='YZ', extent=(0.2, 1.0), center=(0, 1.2))
    # glyph columns down the faces the camera sees (-y and +x), plain stone round the back
    shaft = prism(4, 0.25 / cos(pi / 4), z0, z1, rtop=0.15 / cos(pi / 4), rot=pi / 4)
    face_mats(obj('Shaft', shaft, ss, bevel=0.01), [((0, -1, 0), glyphs), ((1, 0, 0), glyphs2), ((0, 1, 0), glyphs), ((-1, 0, 0), glyphs2)])
    obj('Pyramidion', prism(4, 0.15 / cos(pi / 4), z1, z1 + 0.26, rtop=0.001, rot=pi / 4), m['gold'], bevel=0.004)
    obj('GoldBand', prism(4, 0.165 / cos(pi / 4), z1 - 0.06, z1, rot=pi / 4), m['gold'], bevel=0.004)
    # the rings that sing: tilted, so turning they wobble
    root = spin_root(0)
    gold = m['gold']
    for i, (z, r, tilt) in enumerate(((0.75, 0.42, 0.22), (1.3, 0.36, -0.28), (1.8, 0.3, 0.3))):
        rg_ = obj('SingRing', torus(r, 0.018, 36, 6), gold, 'spin', smooth=True)
        rg_.location = (0, 0, z); rg_.rotation_euler = (tilt, tilt * 0.6, i); rg_.parent = root
        for k in range(4):
            a = k * pi / 2 + i
            n_ = obj('Note', ico(0.025, 1, (cos(a) * r, sin(a) * r, 0)), crystal_mat('m_note', hexc('#3a2a10'), WHITE, 3.0), 'spin'); n_.parent = rg_
    glow_light('SingL', (0.3, -0.3, 1.2), 0.5, r=0.3); glow_light('SingL2', (-0.3, -0.3, 1.2), 0.3, r=0.3)
    # broken: toppled in three pieces on its mound
    sand_mound(0.85, 0.14, sandmat(), 'broken', seed=4)
    obj('BPlinth', prism(4, 0.42 / cos(pi / 4), 0.0, 0.2, rtop=0.38 / cos(pi / 4), rot=pi / 4), ss, 'broken', bevel=0.012)
    st = prism(4, 0.25 / cos(pi / 4), z0, z0 + 0.4, rtop=0.23 / cos(pi / 4), rot=pi / 4); jag(st, 0.03, 5, zmin=z0 + 0.25)
    face_mats(obj('BStump', st, ss, 'broken', bevel=0.008), [((0, -1, 0), glyphs), ((1, 0, 0), glyphs2)])
    for k, (dx, dy, ln, rz) in enumerate(((0.45, 0.25, 0.7, 0.3), (-0.2, 0.62, 0.6, 1.4))):
        p = prism(4, 0.21 / cos(pi / 4), 0, ln, rtop=0.17 / cos(pi / 4), rot=pi / 4); jag(p, 0.02, 7 + k, cuts=1)
        xf(p, (dx, dy, 0.17), (radians(88), 0, rz)); obj('BPiece', p, ss, 'broken', bevel=0.008)
    tip = prism(4, 0.15 / cos(pi / 4), 0, 0.26, rtop=0.001, rot=pi / 4); xf(tip, (0.05, -0.5, 0.1), (radians(100), 0, 2.2))
    obj('BTip', tip, m['gold'], 'broken')
    rubble(12, 0.2, 0.7, (0.03, 0.07), ss, 'broken', seed=8)
    return {'points': {'gem': Vector((0, 0, 1.3)), 'beam': Vector((0, 0, z1 + 0.15)), 'top': Vector((0, 0, z1 + 0.26))}, 'spin_root': root}


@prop('scarab_egg_sac', group='dunes', glow='#c8f060', broken_glow=True, desc='A Scarab Egg Sac: a swollen membrane clutch of glowing eggs, beetles crawling on it')
def scarab_egg_sac():
    m = M()
    mem = tmat('m_membrane', 'rootwood', 3.0, (2.2, 1.35, 0.85), 0.35, coat=0.6, bump=0.5, edge=0.0)
    egg = crystal_mat('m_egg', hexc('#8a7a30'), hexc('#c8f060'), 2.0, veins=False)
    shell = tmat('m_scarab', 'amethyst', 6.0, (0.35, 0.55, 0.5), 0.2, metal=0.7, coat=1.0, bump=0.1)
    sand_mound(0.7, 0.08, sandmat(), seed=9)
    rg = random.Random(21)
    blobs = []
    for i in range(7):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(0.0, 0.28) if i else 0.0
        R = rg.uniform(0.16, 0.24) if i else 0.3
        b = ico(R, 2, (cos(a) * r, sin(a) * r, R * 0.75 + (0.12 if not i else rg.uniform(0, 0.15))))
        for v in b.verts: v.co.z = max(v.co.z, 0.0); v.co += Vector((0, 0, 0)) 
        blobs.append(b)
    sac = join(*blobs); jag(sac, 0.008, 3, cuts=0)
    obj('Sac', sac, mem, smooth=True)
    # eggs swelling through the membrane, glowing from within
    eggs = []
    for i in range(16):
        d = Vector((rg.uniform(-1, 1), rg.uniform(-1, 1), rg.uniform(-0.1, 1.2))).normalized()
        c = Vector((0, 0, 0.32)) + Vector((d.x * 0.32, d.y * 0.32, d.z * 0.3))
        e = sphere(rg.uniform(0.06, 0.09), 10, 8); xf(e, c * 1.05, (rg.uniform(0, 1), rg.uniform(0, 1), 0), (1, 1, 1.35))
        eggs.append(e)
    obj('Eggs', join(*eggs), egg, smooth=True)
    # veins over it
    for i in range(6):
        a = i * pi / 3 + rg.uniform(-0.3, 0.3)
        path = [Vector((cos(a) * 0.36 * s, sin(a) * 0.36 * s, 0.06 + 0.55 * (1 - s * s) ** 0.6)) for s in (1.0, 0.85, 0.65, 0.45, 0.25, 0.1)]
        obj('Vein', tube(path, 0.012, 6), pmat('m_vein', hexc('#3a0c08'), 0.3, coat=0.8), smooth=True)
    # two scarabs crawling on it
    for k, (p, yaw) in enumerate(((Vector((0.2, -0.28, 0.42)), 0.6), (Vector((-0.3, -0.05, 0.3)), 2.4))):
        body = sphere(0.075, 14, 10); xf(body, scale=(0.75, 1.0, 0.45))
        head = sphere(0.035, 10, 8, (0, -0.085, 0.0))
        legs = []
        for sx in (-1, 1):
            for j in range(3):
                y = -0.03 + j * 0.035
                legs.append(tube([Vector((sx * 0.05, y, 0)), Vector((sx * 0.1, y - 0.01, 0.02)), Vector((sx * 0.13, y + 0.01 * (j - 1), -0.03))], 0.006, 4))
        sc_ = join(body, head, *legs); xf(sc_, (0, 0, 0), (0.25, 0, yaw)); xf(sc_, p)
        obj('Scarab', sc_, shell, smooth=True)
    glow_light('EggL', (0, -0.3, 0.45), 0.8, hexc('#c8f060'), r=0.3)
    # broken: burst, slumped, ooze
    sand_mound(0.7, 0.08, sandmat(), 'broken', seed=9)
    ooze = pmat('m_ooze', hexc('#3a4a08'), 0.1, coat=1.0, glow=hexc('#a8e040'), strength=0.12)
    pool = obj('Ooze', cyl(0.5, 0.0, 0.01, 28), ooze, 'broken', smooth=True)
    flaps = []
    for i in range(6):
        a = i * pi / 3 + 0.2
        f = ico(0.16, 2, (cos(a) * 0.25, sin(a) * 0.25, 0.08)); xf(f, scale=(1, 1, 1))
        for v in f.verts: v.co.z = max(0.0, (v.co.z - 0.08) * 0.5 + 0.06)
        flaps.append(f)
    obj('Torn', join(*flaps), mem, 'broken', smooth=True)
    for i in range(6):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(0.1, 0.45)
        e = sphere(0.05, 10, 8); xf(e, (cos(a) * r, sin(a) * r, 0.035), (0, 0, 0), (1, 1, 0.6)); obj('BEgg', e, egg, 'broken', smooth=True)
    glow_light('BL', (0, 0, 0.25), 0.4, hexc('#c8f060'), r=0.3)
    return {'points': {'gem': Vector((0, 0, 0.45))}}


@prop('canopic_jar', tint=True, group='dunes', glow='#ffc060', desc='A Canopic Jar of the pyramids: alabaster and gold, a jackal-headed lid, a band of hieroglyphs that wakes')
def canopic_jar():
    m = M()
    ala = tmat('m_alabaster', 'lime', 2.0, (1.05, 0.95, 0.8), 0.35, coat=0.4, edge=0.6, bump=0.15)
    sand_mound(0.55, 0.06, sandmat(), seed=13)
    obj('Foot', prism(8, 0.3, 0, 0.08, rtop=0.27), m['gold'], bevel=0.008)
    prof = [(0.2, 0.08), (0.27, 0.18), (0.33, 0.4), (0.33, 0.62), (0.29, 0.82), (0.2, 0.95), (0.17, 1.0), (0.2, 1.03)]
    body = lathe(prof, 28)
    obj('Body', body, ala, smooth=True)
    band = mask_mat('m_canopic_band', 'lime', band_png('canopic', 1024, 128, 12, 51), WHITE, 7.0, 2.0, (1.05, 0.95, 0.8), plane='XZ', extent=0.5, center=(0, 0.5), uvmap=False)
    # the glyph band: a ring of the jar's own surface, wrapped (cylindrical UVs)
    bb = lathe([(0.336, 0.42), (0.336, 0.6)], 40)
    uv = bb.loops.layers.uv.new('UVMap')
    for f in bb.faces:
        for lp in f.loops:
            co = lp.vert.co; a = (math.atan2(co.y, co.x) / (2 * pi)) % 1; lp[uv].uv = (a, (co.z - 0.42) / 0.18)
    band2 = mask_mat('m_canopic_band2', 'lime', band_png('canopic', 1024, 128, 12, 51), WHITE, 7.0, 2.0, (1.05, 0.95, 0.8), uvmap=True)
    obj('Band', bb, band2, smooth=True)
    for z in (0.4, 0.62, 0.92): obj('Gold', torus(0.33 - (0.04 if z > 0.9 else 0), 0.014, 32, 6, (0, 0, z)), m['gold'], smooth=True)
    # the lid: a jackal's head
    lid = lathe([(0.21, 1.02), (0.22, 1.06), (0.17, 1.1), (0.0, 1.11)], 24); obj('Lid', lid, m['gold'], smooth=True)
    head = sphere(0.13, 16, 12, (0, 0, 1.22)); xf(head, scale=(1, 1.05, 0.95))
    snout = sphere(0.07, 12, 8); xf(snout, (0, -0.15, 1.18), (0.2, 0, 0), (0.7, 1.6, 0.65))
    ears = [prism(4, 0.045, 0, 0.2, rtop=0.004, c=(0, 0)) for _ in range(2)]
    for sx, e in zip((-1, 1), ears): xf(e, (sx * 0.075, 0.02, 1.3), (0.15, sx * 0.25, 0))
    obj('Jackal', join(head, snout, *ears), tmat('m_jackal', 'blackwood', 3, (0.4, 0.38, 0.42), 0.4, coat=0.5), smooth=True)
    obj('Collar', torus(0.12, 0.022, 20, 6, (0, 0, 1.13)), m['gold'], smooth=True)
    eye = pmat('m_jackal_eye', hexc('#000000'), 0.5, glow=WHITE, strength=8)
    for sx in (-1, 1): obj('Eye', sphere(0.018, 8, 6, (sx * 0.06, -0.11, 1.25)), eye, smooth=True)
    glow_light('JarL', (0, -0.55, 0.5), 0.35, r=0.3); glow_light('EyeL', (0, -0.3, 1.25), 0.15, r=0.1)
    # broken: shards of alabaster, the lid on its side, dark spill
    sand_mound(0.55, 0.06, sandmat(), 'broken', seed=13)
    obj('BFoot', prism(8, 0.3, 0, 0.08, rtop=0.27), m['gold'], 'broken', bevel=0.008)
    stump = lathe(prof[:3], 28); jag(stump, 0.02, 4, zmin=0.3); obj('BStump', stump, ala, 'broken', smooth=True)
    rg = random.Random(31)
    for i in range(9):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(0.3, 0.55)
        sh = box(rg.uniform(0.08, 0.16), rg.uniform(0.06, 0.12), 0.02, (cos(a) * r, sin(a) * r, 0.02)); xf(sh, rot=(rg.uniform(-0.3, 0.3), rg.uniform(-0.3, 0.3), rg.uniform(0, 6)))
        obj('BShard', sh, ala, 'broken', bevel=0.004)
    jl = join(sphere(0.13, 16, 12), *[prism(4, 0.045, 0, 0.2, rtop=0.004, c=(sx * 0.075, 0.02)) for sx in (-1, 1)])
    xf(jl, (0, 0, 0), (radians(80), 0, 0.8)); xf(jl, (0.35, 0.3, 0.12)); obj('BJackal', jl, tmat('m_jackal', 'blackwood', 3, (0.4, 0.38, 0.42), 0.4, coat=0.5), 'broken', smooth=True)
    spill = pmat('m_spill', hexc('#140a06'), 0.2, coat=0.7)
    obj('Spill', cyl(0.4, 0.0, 0.006, 24, c=(-0.15, -0.2)), spill, 'broken', smooth=True)
    return {'points': {'gem': Vector((0, 0, 0.5)), 'eyes': [Vector((sx * 0.06, -0.11, 1.25)) for sx in (-1, 1)], 'top': Vector((0, 0, 1.4))}}


@prop('dig_cache', group='dunes', glow='#ffd060', desc='A buried cache in the dunes: a marker stake with a rag, a chest corner in the sand; dug out, an open hole')
def dig_cache():
    m = M()
    wood = tmat('m_chestwood', 'cedar', 2.5, (1.2, 1.0, 0.85), 0.8)
    sand_mound(0.65, 0.2, sandmat(), seed=17)
    ch = box(0.5, 0.36, 0.3, (0.05, 0.02, 0.1)); xf(ch, rot=(0.25, -0.15, 0.4))
    obj('Chest', ch, wood, bevel=0.01)
    for dx in (-0.14, 0.18):
        st_ = box(0.04, 0.38, 0.32, (0.05 + dx, 0.02, 0.1)); xf(st_, rot=(0.25, -0.15, 0.4)); obj('Strap', st_, m['bronze'], bevel=0.004)
    obj('Stake', cyl(0.025, 0.0, 0.9, 8, rtop=0.018, c=(-0.32, -0.12)), wood, smooth=True)
    rag = bmesh.new(); vs = [rag.verts.new(p) for p in ((-0.32, -0.12, 0.86), (-0.32, -0.12, 0.66), (-0.08, -0.2, 0.62), (-0.1, -0.18, 0.8))]; rag.faces.new(vs)
    bmesh.ops.subdivide_edges(rag, edges=rag.edges[:], cuts=4, use_grid_fill=True)
    for v in rag.verts: v.co.z += 0.03 * sin(v.co.x * 30); v.co.y += 0.02 * cos(v.co.z * 25)
    obj('Rag', rag, tmat('m_rag', 'plum', 3, (1.2, 0.5, 0.45), 0.9), smooth=True)
    shovel = join(cyl(0.018, 0, 0.7, 6), box(0.16, 0.025, 0.2, (0, 0, -0.08)))
    xf(shovel, (0, 0, 0), (0.6, 0.1, 2.0)); xf(shovel, (0.35, -0.3, 0.15)); obj('Shovel', shovel, m['rust'], smooth=False)
    glint = pmat('m_glint', hexc('#000000'), 0.5, glow=hexc('#ffd060'), strength=6)
    obj('Glint', ico(0.02, 1, (0.18, -0.1, 0.24)), glint)
    glow_light('GlintL', (0.18, -0.2, 0.3), 0.15, hexc('#ffd060'), r=0.1)
    # dug out: a pit, the chest open beside it
    hole = pmat('m_hole', hexc('#1a120a'), 1.0)
    rim = lathe([(0.0, 0.0), (0.3, 0.0), (0.36, 0.06), (0.55, 0.02), (0.6, 0.0)], 24); obj('BRim', rim, sandmat(), 'broken', smooth=True)
    obj('BHole', cyl(0.3, 0.001, 0.004, 24), hole, 'broken')
    ch2 = box(0.42, 0.3, 0.24, (0.0, 0.0, 0.12)); xf(ch2, (0, 0, 0), (0, 0, 0.5)); xf(ch2, (0.45, 0.35, 0)); obj('BChest', ch2, wood, 'broken', bevel=0.01)
    lid = box(0.42, 0.3, 0.05, (0, 0.15, 0.0)); xf(lid, (0, 0, 0), (-1.2, 0, 0.5)); xf(lid, (0.45 - 0.07, 0.35 + 0.13, 0.25)); obj('BLid', lid, wood, 'broken', bevel=0.008)
    obj('BStake', cyl(0.025, 0.0, 0.9, 8, rtop=0.018, c=(-0.32, -0.12)), wood, 'broken', smooth=True)
    return {'points': {'gem': Vector((0.1, 0, 0.3)), 'top': Vector((-0.32, -0.12, 0.9))}}


# ---------------------------------------------------------------- the Snowy Summit's Howling Cairns
@prop('howling_cairn', tint=True, group='summit', glow='#a0e0ff', desc='A Howling Cairn: frost-rimed stones stacked round a great old horn, ice runes cut in them')
def howling_cairn():
    m = M()
    rime = tmat('m_rime', 'rime', 1.6, (0.85, 0.92, 1.05), 0.8, edge=0.9)
    runes = mask_mat('m_cairn_runes', 'rime', band_png('cairn', 1024, 128, 9, 61, lines=False), WHITE, 7.0, 1.6, (0.85, 0.92, 1.05), uvmap=True)
    snow = pmat('m_snow', hexc('#e8eef8'), 0.9)
    obj('Snow', cyl(0.75, 0.0, 0.03, 24), fade_mat('m_snow_fade', snow, 0.75), smooth=True)
    rg = random.Random(41); z = 0.02; stones = []
    for i, (r, h) in enumerate(((0.55, 0.22), (0.46, 0.2), (0.4, 0.22), (0.32, 0.18), (0.25, 0.16))):
        st = prism(7, r, 0, h, rtop=r * 0.9, rot=rg.uniform(0, 1), jitter=0.12)
        uv = st.loops.layers.uv.new('UVMap')
        for f in st.faces:
            for lp in f.loops:
                co = lp.vert.co; lp[uv].uv = ((math.atan2(co.y, co.x) / (2 * pi)) % 1, co.z / h)
        jag(st, 0.012, i + 41, cuts=1)
        xf(st, (rg.uniform(-0.07, 0.07), rg.uniform(-0.07, 0.07), z), (rg.uniform(-0.12, 0.12), rg.uniform(-0.12, 0.12), 0))
        z += h * 0.92
        obj('Stone', st, runes if i in (1, 3) else rime, bevel=0.01)
        # snow on its shoulder
        sn = cyl(r * 0.85, z - 0.01, z + 0.015, 16, rtop=r * 0.6); obj('SnowCap', sn, snow, smooth=True)
    # the horn: a great curled horn propped on top, its mouth to the viewer
    path = []
    for i in range(30):
        t = i / 29; a = t * 2.6
        path.append(Vector((0.0 + sin(a) * 0.45 * (1 - t * 0.5), -0.05 - (1 - cos(a)) * 0.2, z + 0.1 + t * 0.75 - (t ** 2) * 0.35)))
    obj('Horn', tube(path, lambda t: 0.17 * (1 - t) + 0.02, 14), tmat('m_horn', 'endgrain', 3, (0.95, 0.82, 0.62), 0.5, coat=0.4), smooth=True)
    obj('HornBand', torus(0.12, 0.016, 18, 6, (path[3].x, path[3].y, path[3].z), (pi / 2, 0, 0.9)), m['bronze'], smooth=True)
    # icicles off the stones
    ice = crystal_mat('m_ice', hexc('#a8c8e8'), WHITE, 1.2, veins=False)
    zz = 0.24
    for i in range(10):
        a = rg.uniform(0, 2 * pi); r = 0.5 - (i % 3) * 0.07
        ic = prism(5, 0.018, 0, -rg.uniform(0.08, 0.18), rtop=0.001); xf(ic, (cos(a) * r, sin(a) * r, zz + (i % 3) * 0.2))
        obj('Icicle', ic, ice)
    glow_light('CairnL', (0.2, -0.55, 0.5), 0.5, r=0.3); glow_light('CairnL2', (-0.4, -0.3, 0.8), 0.3, r=0.3)
    # broken: toppled into the snow
    obj('BSnow', cyl(0.8, 0.0, 0.03, 24), fade_mat('m_snow_fade', snow, 0.75), 'broken', smooth=True)
    for i, (r, h) in enumerate(((0.55, 0.22), (0.46, 0.2), (0.4, 0.22), (0.32, 0.18))):
        st = prism(7, r, 0, h, rtop=r * 0.9, rot=rg.uniform(0, 1), jitter=0.12); jag(st, 0.012, i + 51, cuts=1)
        if i == 0: xf(st, (0, 0, 0.02))
        else: a = i * 2.1; xf(st, (0, 0, 0), (rg.uniform(0.2, 0.9), 0, a)); xf(st, (cos(a) * 0.5, sin(a) * 0.5, 0.06))
        obj('BStone', st, rime, 'broken', bevel=0.01)
    hp = [p + Vector((0.4, 0.5, -z + 0.1)) for p in path]
    obj('BHorn', tube(hp, lambda t: 0.17 * (1 - t) + 0.02, 14), tmat('m_horn', 'endgrain', 3, (0.95, 0.82, 0.62), 0.5, coat=0.4), 'broken', smooth=True)
    return {'points': {'gem': Vector((0, 0, 0.6)), 'horn': path[-1], 'top': Vector((0, 0, z + 0.4))}}


# ---------------------------------------------------------------- BOSS ROOM objects (raidsigs.js, castleraids.js, castlekin.js)
@prop('frozen_corpse', tint=True, group='raid', glow='#a0e0ff', broken_glow=False, desc='A Frozen Corpse (the frost raid boss): a dead knight standing locked in a block of rime-ice')
def frozen_corpse():
    m = M()
    ice = ice_mat('m_block_ice')
    snow = pmat('m_snow', hexc('#e8eef8'), 0.9)
    obj('Snow', cyl(0.6, 0.0, 0.025, 24), fade_mat('m_snow_fade6', snow, 0.6), smooth=True)
    # the corpse first (inside), then the ice round it
    body = []
    body.append(xf(box(0.34, 0.18, 0.5), (0, 0, 1.02)))                       # chest
    body.append(xf(box(0.28, 0.16, 0.36), (0, 0, 0.62)))                      # hips
    for sx in (-1, 1):
        body.append(xf(box(0.1, 0.1, 0.48), (sx * 0.08, 0, 0.24)))             # legs
        body.append(xf(box(0.08, 0.08, 0.44), (sx * 0.22, -0.02, 0.95), (0, sx * -0.25, 0)))
    obj('Corpse', join(*body), tmat('m_corpse', 'chain', 4.0, (0.45, 0.5, 0.6), 0.5, metal=0.6), smooth=False)
    skull(Vector((0, -0.02, 1.27)), 0.1, 0.0, m['bone'])
    # one arm reaching out through the ice, and the head lolling out of its top
    arm = tube([Vector((0.2, -0.1, 1.15)), Vector((0.32, -0.3, 1.3)), Vector((0.36, -0.46, 1.42))], 0.045, 8)
    obj('Arm', arm, tmat('m_corpse', 'chain', 4.0, (0.55, 0.6, 0.7), 0.5, metal=0.6), smooth=True)
    obj('Hand', join(*[xf(prism(4, 0.012, 0, 0.09, rtop=0.004), (0.36 + 0.02 * k, -0.48, 1.42), (0.6, 0, k * 0.4)) for k in range(-2, 2)]), m['bone'])
    blk = box(0.62, 0.5, 1.5, (0, 0, 0.75)); jag(blk, 0.04, 5, cuts=2)
    obj('Ice', blk, ice, bevel=0.03)
    for i in range(6):
        a = i * pi / 3 + 0.3
        ic = shard(random.Random(i).uniform(0.25, 0.5), 0.06, 5, 0.5, 0.2, lean=(cos(a) * 0.4, sin(a) * 0.4), c=(cos(a) * 0.32, sin(a) * 0.28, 0))
        obj('Spike', ic, ice)
    glow_light('IceL', (0, -0.5, 0.8), 0.25, r=0.4)
    # broken: the ice in pieces, the corpse fallen
    obj('BSnow', cyl(0.7, 0.0, 0.025, 24), fade_mat('m_snow_fade6', snow, 0.6), 'broken', smooth=True)
    floor_shards(16, 0.55, ice, seed=17, h=(0.1, 0.3), w=(0.05, 0.1))
    cb = join(xf(box(0.34, 0.5, 0.18), (0, 0.1, 0.1)), xf(sphere(0.11, 12, 10), (0, -0.25, 0.1)))
    xf(cb, (0, 0, 0), (0, 0, 0.7)); obj('BCorpse', cb, tmat('m_corpse', 'chain', 4.0, (0.55, 0.6, 0.7), 0.5, metal=0.6), 'broken')
    return {'points': {'gem': Vector((0, 0, 0.9)), 'top': Vector((0, 0, 1.5))}}


@prop('organ_pipe', group='raid', glow='#ffb060', desc='An Organ Pipe of the Pipe Organ boss: a rank of brass pipes on a carved bellows chest, their mouths glowing')
def organ_pipe():
    m = M()
    brass = tmat('m_brass', 'brass', 3.0, (1.5, 1.25, 0.85), 0.32, metal=0.9, bump=0.15)
    wood = tmat('m_organwood', 'blackwood', 2.0, (0.9, 0.7, 0.6), 0.6, edge=0.6)
    mouth = pmat('m_pipemouth', hexc('#000000'), 1.0, glow=hexc('#ffb060'), strength=6)
    obj('Chest', box(0.9, 0.5, 0.42, (0, 0, 0.21)), wood, bevel=0.02)
    obj('Lid', box(0.96, 0.56, 0.06, (0, 0, 0.45)), wood, bevel=0.012)
    # bellows on the side
    bl = []
    for k in range(4): bl.append(xf(box(0.06, 0.4 - k * 0.04, 0.3 - k * 0.03), (-0.48 - k * 0.05, 0, 0.22)))
    obj('Bellows', join(*bl), tmat('m_leather', 'charcloth', 3, (0.7, 0.4, 0.35), 0.7), bevel=0.01)
    hs = (1.15, 1.55, 1.9, 1.6, 1.25, 0.95)
    for i, h in enumerate(hs):
        x = -0.36 + i * 0.145; r = 0.06 if i % 2 == 0 else 0.052
        obj('Pipe', cyl(r, 0.48, 0.48 + h, 14, c=(x, -0.05)), brass, smooth=True)
        obj('Tip', cyl(r * 1.15, 0.48 + h - 0.03, 0.48 + h + 0.02, 14, c=(x, -0.05)), brass, smooth=True)
        # the mouth: a cut slot a third of the way up, glowing
        mz = 0.48 + 0.18 + h * 0.08
        mo = box(r * 1.2, 0.02, 0.06, (x, -0.05 - r + 0.005, mz))
        obj('Mouth', mo, mouth)
        obj('Lip', box(r * 1.4, 0.015, 0.012, (x, -0.05 - r - 0.005, mz - 0.035)), brass)
    obj('Rail', box(0.92, 0.06, 0.04, (0, -0.12, 0.9)), wood, bevel=0.008)
    obj('Rail2', box(0.92, 0.06, 0.04, (0, -0.12, 1.4)), wood, bevel=0.008)
    glow_light('PipeL', (0, -0.4, 0.75), 0.7, hexc('#ffb060'), r=0.3)
    # broken: pipes bent and fallen
    obj('BChest', box(0.9, 0.5, 0.42, (0, 0, 0.21)), wood, 'broken', bevel=0.02)
    for i, h in enumerate(hs):
        x = -0.36 + i * 0.145
        p = cyl(0.058, 0, h * 0.9, 12); xf(p, (0, 0, 0), (radians(80 + 6 * i), 0, 0.4 + i * 0.5)); xf(p, (x, -0.05, 0.45 if i % 2 else 0.05))
        obj('BPipe', p, brass, 'broken', smooth=True)
    return {'points': {'gem': Vector((0, -0.1, 0.8)), 'mouths': [Vector((-0.36 + i * 0.145, -0.12, 0.66 + h * 0.08)) for i, h in enumerate(hs)], 'top': Vector((0, 0, 2.3))}}


@prop('reliquary', tint=True, group='raid', glow='#ffd070', desc="A Reliquary (the Reliquary Seraph's): a gilded house-shaped casket on a stone stand, a saint's light in its window")
def reliquary():
    m = M()
    stone = tmat('m_ashlar', 'carved', 1.5, (0.48, 0.45, 0.46), 0.8, edge=0.8)
    win = pmat('m_relic_win', hexc('#2a2418'), 0.3, glow=WHITE, strength=7)
    obj('Stand', prism(4, 0.4 / cos(pi / 4), 0, 0.12, rot=pi / 4), stone, bevel=0.012)
    obj('Stand2', prism(4, 0.26 / cos(pi / 4), 0.12, 0.55, rtop=0.22 / cos(pi / 4), rot=pi / 4), stone, bevel=0.012)
    obj('Stand3', prism(4, 0.34 / cos(pi / 4), 0.55, 0.62, rot=pi / 4), stone, bevel=0.01)
    # the casket: a little house of gold, its roof steep
    obj('Box', box(0.5, 0.32, 0.3, (0, 0, 0.77)), m['gold'], bevel=0.01)
    roof = bmesh.new()
    pts = [(-0.28, -0.19, 0.92), (0.28, -0.19, 0.92), (0.28, 0.19, 0.92), (-0.28, 0.19, 0.92), (-0.28, 0, 1.15), (0.28, 0, 1.15)]
    V = [roof.verts.new(p) for p in pts]
    for f in ((0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (3, 2, 1, 0)): roof.faces.new([V[i] for i in f])
    obj('Roof', roof, m['gold'], bevel=0.008)
    obj('Ridge', join(*[xf(ico(0.025, 1), (x, 0, 1.17)) for x in (-0.28, 0, 0.28)], xf(prism(4, 0.012, 0, 0.14, rtop=0.012), (0, 0, 1.16))), m['gold'])
    obj('CrossBar', box(0.1, 0.02, 0.02, (0, 0, 1.27)), m['gold'])
    # windows of light on the faces the camera sees, and gems
    obj('Win', box(0.16, 0.02, 0.18, (0, -0.165, 0.77)), win)
    obj('Win2', box(0.02, 0.12, 0.16, (0.255, 0, 0.77)), win)
    gem = crystal_mat('m_relic_gem', hexc('#5a1018'), hexc('#ff3a40'), 1.5)
    for x in (-0.18, 0.18): obj('Gem', ico(0.03, 1, (x, -0.17, 0.85)), gem)
    for x in (-0.25, 0.25):
        for y in (-0.16, 0.16): obj('Foot', ico(0.035, 1, (x, y, 0.62)), m['gold'])
    glow_light('RelL', (0, -0.45, 0.8), 0.5, r=0.2); glow_light('RelL2', (0.45, 0, 0.8), 0.3, r=0.2)
    # broken: thrown down and burst open
    obj('BStand', prism(4, 0.4 / cos(pi / 4), 0, 0.12, rot=pi / 4), stone, 'broken', bevel=0.012)
    obj('BStand2', prism(4, 0.26 / cos(pi / 4), 0.12, 0.4, rtop=0.24 / cos(pi / 4), rot=pi / 4), stone, 'broken', bevel=0.012)
    bx = box(0.5, 0.32, 0.3, (0, 0, 0)); xf(bx, (0, 0, 0), (0.3, 0.2, 0.9)); xf(bx, (0.4, 0.3, 0.16)); obj('BBox', bx, m['gold'], 'broken', bevel=0.01)
    rf = bmesh.new(); V = [rf.verts.new(p) for p in pts]
    for f in ((0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5)): rf.faces.new([V[i] for i in f])
    xf(rf, (0, 0, -0.92), (2.6, 0.2, 2.0)); xf(rf, (-0.3, 0.35, 0.15)); obj('BRoof', rf, m['gold'], 'broken')
    rubble(8, 0.2, 0.55, (0.03, 0.06), stone, 'broken', seed=33)
    return {'points': {'gem': Vector((0, -0.17, 0.77)), 'beam': Vector((0, 0, 1.1)), 'top': Vector((0, 0, 1.3))}}


@prop('votive_candles', group='raid', glow='#ffb050', desc='A votive candle stand: a tiered iron rack crowded with guttering candles and old wax')
def votive_candles():
    m = M()
    wax = pmat('m_wax2', hexc('#d8ccb0'), 0.45)
    flame = flame_mat('m_vflame', strength=7)
    obj('Foot', prism(6, 0.36, 0, 0.06, rtop=0.33), m['iron'], bevel=0.006)
    obj('Stem', cyl(0.04, 0.06, 0.6, 8), m['iron'], smooth=True)
    tiers = ((0.6, 0.42, 9), (0.86, 0.3, 7), (1.08, 0.17, 5))
    flames = []
    rg = random.Random(55)
    for z, r, n in tiers:
        obj('Tier', prism(16, r, z - 0.03, z, rot=0), m['iron'], bevel=0.005)
        obj('Drip', prism(16, r * 1.02, z - 0.06, z - 0.03, rtop=r * 1.02, rot=0, jitter=0.05), wax)
        for i in range(n):
            a = i * 2 * pi / n + z; rr = r * 0.82; h = rg.uniform(0.07, 0.2)
            c = (cos(a) * rr, sin(a) * rr)
            obj('Candle', cyl(0.026, z, z + h, 8, c=c), wax, smooth=True)
            f = ico(0.02, 1, (c[0], c[1], z + h + 0.03))
            for v in f.verts: v.co.z = z + h + 0.025 + (v.co.z - z - h - 0.03) * 2.2
            obj('Flame', f, flame, smooth=True, shadow=False); flames.append(Vector((c[0], c[1], z + h + 0.04)))
        if z < 1: obj('Stem2', cyl(0.03, z, z + 0.28, 8), m['iron'], smooth=True)
    glow_light('VotL', (0, -0.3, 1.0), 1.0, hexc('#ffb050'), r=0.4)
    # broken: the rack on its side, candles strewn
    rk = join(prism(6, 0.36, 0, 0.06, rtop=0.33), cyl(0.04, 0.06, 0.9, 8), prism(16, 0.3, 0.57, 0.6, rot=0), prism(16, 0.2, 0.86, 0.89, rot=0))
    xf(rk, (0, 0, 0), (radians(84), 0, 0.7)); xf(rk, (-0.1, 0.1, 0.34)); obj('BRack', rk, m['iron'], 'broken')
    for i in range(10):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(0.15, 0.6)
        cnd = cyl(0.026, 0, rg.uniform(0.07, 0.16), 8); xf(cnd, (0, 0, 0), (pi / 2, 0, rg.uniform(0, 6))); xf(cnd, (cos(a) * r, sin(a) * r, 0.026))
        obj('BCandle', cnd, wax, 'broken', smooth=True)
    obj('BWax', cyl(0.3, 0, 0.008, 20, c=(0.1, -0.1)), wax, 'broken', smooth=True)
    return {'points': {'gem': Vector((0, 0, 0.9)), 'flames': flames}}


@prop('anvil', group='raid', desc="A smith's anvil (raid Anvil Drop, the anvil kit): black iron on a wooden block")
def anvil():
    m = M()
    wood = tmat('m_endgrain', 'endgrain', 2.5, (0.9, 0.8, 0.7), 0.8)
    obj('Block', cyl(0.28, 0, 0.36, 12, rtop=0.26), wood, bevel=0.01)
    body = join(box(0.22, 0.18, 0.12, (0, 0, 0.42)), box(0.14, 0.12, 0.12, (0, 0, 0.54)), box(0.56, 0.22, 0.1, (0.04, 0, 0.65)))
    horn = prism(8, 0.1, 0, 0.3, rtop=0.008, rot=0); xf(horn, (0, 0, 0), (0, radians(90), 0), (1, 1, 1)); xf(horn, (0.32, 0, 0.66))
    for v in horn.verts: v.co.z -= max(0, v.co.x - 0.32) * 0.15
    obj('Anvil', join(body, horn), m['iron'], bevel=0.008)
    return {'points': {'top': Vector((0, 0, 0.72))}}


# ---------------------------------------------------------------- overworld tasks (game/overworld.js mark()/tasks())
@prop('corrupt_totem', tint=True, group='overworld', glow='#5de5a3', desc='A totem to purify: a carved blackwood pole, antlered skull atop, its eyes and runes running with sickly light')
def corrupt_totem():
    m = M()
    wood = tmat('m_totemwood', 'blackwood', 2.0, (0.95, 0.8, 0.7), 0.75, edge=0.8)
    runes = mask_mat('m_totem_runes', 'blackwood', column_png('totem', 128, 768, 7, 71, margin=0.08), WHITE, 7.0, 2.0, (0.95, 0.8, 0.7), plane='XZ', extent=(0.16, 0.8), center=(0, 0.95))
    runes2 = mask_mat('m_totem_runes2', 'blackwood', column_png('totem2', 128, 768, 7, 73, margin=0.08), WHITE, 7.0, 2.0, (0.95, 0.8, 0.7), plane='YZ', extent=(0.16, 0.8), center=(0, 0.95))
    obj('Mound', cyl(0.5, 0, 0.06, 16, rtop=0.4), fade_mat('m_dirt_fade', tmat('m_dirt', 'rubble', 2, (0.6, 0.5, 0.42), 0.95), 0.5), smooth=True)
    pole = prism(8, 0.17, 0, 1.75, rtop=0.13, rot=pi / 8)
    face_mats(obj('Pole', pole, wood, bevel=0.01), [((0, -1, 0), runes), ((1, 0, 0), runes2)])
    # carved faces: blocky brows and jaws stacked on it
    for z in (0.55, 1.15):
        obj('Brow', box(0.42, 0.42, 0.07, (0, 0, z)), wood, bevel=0.015)
        obj('Jaw', box(0.3, 0.38, 0.12, (0, -0.02, z - 0.3)), wood, bevel=0.015)
    eye = pmat('m_totem_eye', hexc('#000000'), 0.6, glow=WHITE, strength=10)
    for z in (0.55, 1.15):
        for sx in (-1, 1):
            obj('Eye', box(0.07, 0.02, 0.04, (sx * 0.07 + 0.0, -0.2, z - 0.08)), eye)
            obj('Eye2', box(0.02, 0.07, 0.04, (0.2, sx * 0.07, z - 0.08)), eye)
    # the skull and antlers at the top, feathers and bones hanging
    skull(Vector((0, 0, 1.75)), 0.13, 0.0, m['bone'])
    for sx in (-1, 1):
        ant = [Vector((sx * 0.08, 0.0, 1.95)), Vector((sx * 0.25, 0.02, 2.12)), Vector((sx * 0.32, 0.0, 2.35)), Vector((sx * 0.28, 0.02, 2.5))]
        pts = [ant[i].lerp(ant[i + 1], t / 5) for i in range(3) for t in range(5)] + [ant[-1]]
        obj('Antler', tube(pts, lambda t: 0.03 * (1 - t) + 0.008, 7), m['bone'], smooth=True)
        obj('Tine', tube([Vector((sx * 0.25, 0.02, 2.12)), Vector((sx * 0.4, -0.05, 2.22))], 0.012, 6), m['bone'], smooth=True)
    for i, a in enumerate((0.4, 2.0, 3.6, 5.0)):
        c = Vector((cos(a) * 0.22, sin(a) * 0.22, 1.35))
        chain(c, c + Vector((0, 0, -0.3)), 0.05, 0.008, mat=m['iron'], name='Hang')
        obj('Charm', xf(sphere(0.035, 8, 6), c + Vector((0, 0, -0.34))), m['bone'], smooth=True)
    glow_light('TotemL', (0, -0.45, 1.0), 0.6, r=0.3); glow_light('TotemL2', (0.45, 0, 1.0), 0.4, r=0.3)
    return {'points': {'gem': Vector((0, -0.2, 1.07)), 'eyes': [Vector((sx * 0.07, -0.2, z - 0.08)) for z in (0.55, 1.15) for sx in (-1, 1)], 'top': Vector((0, 0, 2.5))}}


@prop('relic_pedestal', tint=True, spin_alone=True, group='overworld', glow='#e6b969', desc='A relic to claim: a carved pedestal, a gold reliquary orb turning over it in a ring of light')
def relic_pedestal():
    m = M()
    stone = tmat('m_pedestal', 'carved', 1.6, (0.5, 0.47, 0.47), 0.8, edge=0.9)
    rim = mask_mat('m_ped_rim', 'carved', band_png('pedestal', 1024, 128, 14, 81), WHITE, 6.0, 1.6, (0.5, 0.47, 0.47), uvmap=True)
    obj('Base', prism(8, 0.42, 0, 0.12, rot=pi / 8), stone, bevel=0.012)
    col = lathe([(0.22, 0.12), (0.17, 0.22), (0.14, 0.5), (0.17, 0.7), (0.27, 0.78)], 16); obj('Column', col, stone, smooth=True)
    top = lathe([(0.28, 0.78), (0.3, 0.86)], 32)
    uv = top.loops.layers.uv.new('UVMap')
    for f in top.faces:
        for lp in f.loops: co = lp.vert.co; lp[uv].uv = ((math.atan2(co.y, co.x) / (2 * pi)) % 1, (co.z - 0.78) / 0.08)
    obj('Top', top, rim, smooth=True)
    obj('TopCap', cyl(0.3, 0.86, 0.88, 32), stone, smooth=True)
    cz = 1.25
    root = spin_root(cz)
    orb = obj('Orb', sphere(0.13, 20, 14), m['gold'], 'spin', smooth=True); orb.parent = root
    for k, rot in enumerate(((pi / 2, 0, 0), (pi / 2, 0, pi / 2))):
        b = obj('OrbBand', torus(0.135, 0.012, 28, 6, (0, 0, 0), rot), m['gold'], 'spin', smooth=True); b.parent = root
    gem = crystal_mat('m_ped_gem', hexc('#3a2a10'), WHITE, 3.0)
    g = obj('OrbGem', bipyramid(0.14, 0.04, 6, (0, 0, 0.18)), gem, 'spin'); g.parent = root
    hl = obj('Halo', torus(0.24, 0.008, 40, 5, (0, 0, -0.02), (0.2, 0, 0)), pmat('m_halo', hexc('#000000'), 1.0, glow=WHITE, strength=6), 'spin', smooth=True, shadow=False); hl.parent = root
    glow_light('PedL', (0, 0, 0.95), 0.5, r=0.2); glow_light('PedL2', (0, -0.4, 0.82), 0.25, r=0.2)
    return {'points': {'gem': Vector((0, 0, cz)), 'top': Vector((0, 0, 0.9))}, 'spin_root': root}


@prop('war_engine', group='overworld', glow='#ff7020', desc='An engine to destroy: an iron furnace on wheels, chimneys belching, skulls bolted to its boiler')
def war_engine():
    m = M()
    fire = pmat('m_furnace', hexc('#000000'), 1.0, glow=hexc('#ff6a18'), strength=8)
    wood = tmat('m_scorched', 'scorched', 2.0, (0.9, 0.8, 0.7), 0.8)
    obj('Bed', box(1.1, 0.7, 0.12, (0, 0, 0.3)), wood, bevel=0.012)
    for sx in (-1, 1):
        for sy in (-1, 1):
            w = cyl(0.22, -0.05, 0.05, 14); xf(w, (0, 0, 0), (pi / 2, 0, 0)); xf(w, (sx * 0.38, sy * 0.4, 0.22))
            obj('Wheel', w, wood, bevel=0.008)
            h = cyl(0.06, -0.07, 0.07, 8); xf(h, (0, 0, 0), (pi / 2, 0, 0)); xf(h, (sx * 0.38, sy * 0.4, 0.22)); obj('Hub', h, m['iron'])
    boil = cyl(0.3, 0, 0.75, 16); xf(boil, (0, 0, 0), (0, pi / 2, 0)); xf(boil, (-0.36, 0, 0.66))
    obj('Boiler', boil, m['rust'], smooth=True)
    for x in (-0.25, 0.0, 0.25): obj('Hoop', torus(0.305, 0.02, 20, 6, (x, 0, 0.66), (0, pi / 2, 0)), m['iron'], smooth=True)
    obj('Firebox', box(0.34, 0.5, 0.5, (0.36, 0, 0.6)), m['iron'], bevel=0.015)
    obj('FireDoor', box(0.02, 0.24, 0.18, (0.535, 0, 0.55)), fire)
    obj('Grate', join(*[box(0.01, 0.01, 0.2, (0.545, y, 0.55)) for y in (-0.08, -0.03, 0.02, 0.07)]), m['iron'])
    for x, h in ((0.3, 0.75), (0.05, 0.55)):
        obj('Stack', cyl(0.07, 0.8, 0.8 + h, 10, rtop=0.085, c=(x, 0.12)), m['iron'], smooth=True)
        obj('Lip', cyl(0.1, 0.8 + h, 0.85 + h, 10, c=(x, 0.12)), m['iron'], smooth=True)
        obj('Ember', cyl(0.06, 0.83 + h, 0.851 + h, 10, c=(x, 0.12)), fire)
    for x in (-0.55, -0.3): skull(Vector((x, -0.29, 0.62)), 0.07, 0.0, m['bone'])
    gear = torus(0.16, 0.035, 24, 6, (0, 0, 0), (pi / 2, 0, 0)); obj('Gear', join(gear, *[xf(box(0.05, 0.05, 0.05), (cos(a) * 0.2, 0, sin(a) * 0.2)) for a in (i * pi / 4 for i in range(8))]), m['bronze'], smooth=False).location = (-0.1, -0.36, 1.0)
    glow_light('FireL', (0.7, 0, 0.55), 1.2, hexc('#ff6a18'), r=0.15); glow_light('StackL', (0.3, 0.12, 1.75), 0.4, hexc('#ff6a18'), r=0.1)
    # broken: burst boiler, a wheel off, the stacks down
    obj('BBed', box(1.1, 0.7, 0.12, (0, 0, 0.18)), wood, 'broken', bevel=0.012)
    bb = cyl(0.3, 0, 0.75, 16); jag(bb, 0.06, 3, cuts=2); xf(bb, (0, 0, 0), (0, pi / 2, 0.3)); xf(bb, (-0.36, 0, 0.5)); obj('BBoiler', bb, m['rust'], 'broken')
    obj('BFire', box(0.34, 0.5, 0.3, (0.36, 0, 0.4)), m['iron'], 'broken')
    st = cyl(0.07, 0, 0.75, 10); xf(st, (0, 0, 0), (pi / 2 - 0.1, 0, 1.0)); xf(st, (0.4, -0.5, 0.07)); obj('BStack', st, m['iron'], 'broken')
    w = cyl(0.22, -0.05, 0.05, 14); xf(w, (0.6, -0.45, 0.05)); obj('BWheel', w, wood, 'broken')
    obj('BEmber', cyl(0.2, 0.31, 0.33, 10, c=(0.36, 0)), fire, 'broken')
    rubble(10, 0.4, 0.8, (0.03, 0.06), m['iron'], 'broken', seed=91)
    return {'points': {'gem': Vector((0.55, 0, 0.55)), 'stacks': [Vector((0.3, 0.12, 1.6)), Vector((0.05, 0.12, 1.4))], 'top': Vector((0, 0, 1.6))}}


@prop('prisoner_cage', group='overworld', desc="A prisoner's cage: an iron gibbet hung from a gallows post; freed, its door hangs open")
def prisoner_cage():
    m = M()
    wood = tmat('m_gallows', 'cedar', 2.0, (0.8, 0.7, 0.62), 0.85, edge=0.6)
    obj('Post', box(0.14, 0.14, 2.2, (-0.45, 0.25, 1.1)), wood, bevel=0.01)
    obj('Beam', box(0.8, 0.12, 0.12, (-0.1, 0.25, 2.1)), wood, bevel=0.01)
    obj('Brace', join(xf(box(0.08, 0.08, 0.5), (-0.28, 0.25, 1.85), (0, radians(45), 0))), wood, bevel=0.008)
    obj('Feet', join(box(0.5, 0.12, 0.1, (-0.45, 0.25, 0.05)), box(0.12, 0.5, 0.1, (-0.45, 0.25, 0.05))), wood, bevel=0.008)
    hx, hy = 0.15, 0.25
    chain(Vector((hx, hy, 2.04)), Vector((hx, hy, 1.72)), 0.06, 0.01, mat=m['iron'], name='Hang')
    def cage(part, door_open):
        bars = []
        cz0, cz1 = 0.45, 1.7
        for i in range(10):
            a = i * 2 * pi / 10
            if door_open and i in (7, 8): continue
            bars.append(tube(bezier((hx + cos(a) * 0.08, hy + sin(a) * 0.08, cz1), (hx + cos(a) * 0.38, hy + sin(a) * 0.38, (cz0 + cz1) / 2 + 0.2), (hx + cos(a) * 0.2, hy + sin(a) * 0.2, cz0), 12), 0.013, 5))
        for z, r in ((cz1 - 0.02, 0.09), (1.32, 0.33), (0.9, 0.32), (cz0 + 0.01, 0.2)):
            bars.append(torus(r, 0.016, 24, 6, (hx, hy, z)))
        bars.append(cyl(0.2, cz0 - 0.03, cz0 + 0.01, 16, c=(hx, hy)))
        if door_open:
            dr = [tube(bezier((0, 0, 0), (0, -0.1, -0.4), (0, 0, -0.8), 8), 0.013, 5)]
            d = join(*dr, box(0.02, 0.2, 0.02, (0, -0.1, -0.3)), box(0.02, 0.2, 0.02, (0, -0.1, -0.6)))
            xf(d, (0, 0, 0), (0, 0, -1.2)); xf(d, (hx + 0.1, hy - 0.3, 1.32))
            bars.append(d)
        obj('Cage', join(*bars), m['iron'], part, smooth=True)
    cage('base', False)
    skull(Vector((hx + 0.02, hy - 0.05, 0.47)), 0.06, 0.3, m['bone'])
    # broken = freed: the door swung open, nothing inside
    for o in list(COLL['base'].objects):
        if o.name.split('.')[0] in ('Post', 'Beam', 'Brace', 'Feet', 'Hang'):
            c = o.copy(); c.data = o.data.copy(); COLL['broken'].objects.link(c)
    cage('broken', True)
    return {'points': {'gem': Vector((hx, hy, 1.0)), 'top': Vector((0, 0, 2.2))}}


@prop('cauldron', group='encounters', glow='#7aff60', desc="Nan Bramble's cauldron: black iron on a fire of roots, a brew that glows and bubbles")
def cauldron():
    m = M()
    brew = pmat('m_brew', hexc('#1a4a10'), 0.15, coat=0.8, glow=hexc('#7aff60'), strength=1.1)
    fire = flame_mat('m_cflame', strength=2.2)
    for i in range(7):
        a = i * 2 * pi / 7
        obj('Stone', ico(0.1, 1, (cos(a) * 0.42, sin(a) * 0.42, 0.05)), tmat('m_rubble', 'rubble', 2, (0.8, 0.75, 0.7), 0.9))
    for i in range(5):
        a = i * 2 * pi / 5
        lg = cyl(0.04, 0, 0.5, 8); xf(lg, (0, 0, 0), (pi / 2 - 0.25, 0, a)); xf(lg, (cos(a) * 0.25, sin(a) * 0.25, 0.04)); obj('Log', lg, tmat('m_scorched', 'scorched', 2.0, (0.9, 0.8, 0.7), 0.8))
    fl = []
    for i in range(5):
        a = i * 2 * pi / 5 + 0.4; r = 0.12
        f = ico(0.06, 1, (cos(a) * r, sin(a) * r, 0.12))
        for v in f.verts: v.co.z = 0.08 + max(0, v.co.z - 0.08) * 2.4
        obj('Flame', f, fire, shadow=False); fl.append(Vector((cos(a) * r, sin(a) * r, 0.18)))
    body = lathe([(0.0, 0.2), (0.2, 0.22), (0.34, 0.35), (0.38, 0.5), (0.36, 0.66), (0.3, 0.74), (0.33, 0.78), (0.29, 0.8), (0.27, 0.75)], 28)
    obj('Pot', body, m['iron'], smooth=True)
    for i in range(3):
        a = i * 2 * pi / 3 + 0.3
        obj('Leg', prism(5, 0.035, 0.05, 0.3, rtop=0.025, c=(cos(a) * 0.26, sin(a) * 0.26)), m['iron'])
    obj('Brew', cyl(0.3, 0.74, 0.765, 28), brew, smooth=True)
    for i in range(6):
        a = i * 1.1; r = 0.05 + (i % 3) * 0.07
        obj('Bubble', sphere(0.025 + (i % 2) * 0.012, 10, 6, (cos(a) * r, sin(a) * r, 0.765)), brew, smooth=True)
    obj('Ladle', join(cyl(0.012, 0, 0.6, 6), xf(sphere(0.05, 10, 6), (0, 0, -0.02), (0, 0, 0), (1, 1, 0.5))), tmat('m_tarwood', 'tarwood', 2.5, (1.1, 1.0, 0.9), 0.8), smooth=True).rotation_euler = (0.5, 0.2, 0.3)
    COLL['base'].objects[-1].location = (0.1, 0.05, 0.7)
    glow_light('BrewL', (0, 0, 1.0), 0.6, hexc('#7aff60'), r=0.2); glow_light('FireL', (0, -0.4, 0.15), 0.4, hexc('#ff8a30'), r=0.15)
    return {'points': {'gem': Vector((0, 0, 0.75)), 'flames': fl, 'brew': Vector((0, 0, 0.74))}}


# ---------------------------------------------------------------- the Dark Forest's Heart: roots to sever
@prop('corrupt_root', tint=True, group='forest', glow='#ff4a60', desc='A root of the Heart to sever: a knot of thorned black roots bursting from the earth, sap glowing in its cracks')
def corrupt_root():
    m = M()
    bark = tmat('m_rootbark', 'rootwood', 2.5, (0.7, 0.6, 0.6), 0.7, edge=0.6, bump=0.6)
    sap = pmat('m_sap', hexc('#1a0408'), 0.3, coat=0.8, glow=WHITE, strength=5)
    obj('Mound', cyl(0.75, 0, 0.08, 18, rtop=0.5), fade_mat('m_dirt_fade2', tmat('m_dirt', 'rubble', 2, (0.6, 0.5, 0.42), 0.95), 0.75), smooth=True)
    rg = random.Random(101)
    tips = []
    for i in range(7):
        a = i * 2 * pi / 7 + rg.uniform(-0.3, 0.3)
        h = rg.uniform(0.5, 1.15)
        p0 = Vector((cos(a) * 0.55, sin(a) * 0.55, -0.02)); p1 = Vector((cos(a) * 0.3, sin(a) * 0.3, h * 0.6)); p2 = Vector((cos(a + 0.8) * 0.12, sin(a + 0.8) * 0.12, h))
        pts = bezier(p0, p1, p2, 14)
        obj('Root', tube(pts, lambda t: 0.09 * (1 - t) ** 0.8 + 0.008, 9), bark, smooth=True); tips.append(p2)
        for k in range(4):
            q = pts[3 + k * 2]; d = Vector((rg.uniform(-1, 1), rg.uniform(-1, 1), rg.uniform(0, 1))).normalized()
            obj('Thorn', tube([q, q + d * 0.09], lambda t: 0.014 * (1 - t) + 0.001, 4), bark)
    # the heart of the knot: a split bulb with sap in its cracks
    bulb = ico(0.24, 2, (0, 0, 0.22)); jag(bulb, 0.02, 7, cuts=0)
    obj('Bulb', bulb, bark, smooth=True)
    for i in range(5):
        a = i * 2 * pi / 5 + 0.2
        cr = tube(bezier((cos(a) * 0.1, sin(a) * 0.1, 0.42), (cos(a) * 0.26, sin(a) * 0.26, 0.28), (cos(a) * 0.22, sin(a) * 0.22, 0.06), 10), 0.022, 6)
        obj('Crack', cr, sap, smooth=True)
    glow_light('SapL', (0, -0.45, 0.3), 0.5, r=0.2)
    # severed: the roots cut low, sap pooled dark
    obj('BMound', cyl(0.75, 0, 0.08, 18, rtop=0.5), fade_mat('m_dirt_fade2', tmat('m_dirt', 'rubble', 2, (0.6, 0.5, 0.42), 0.95), 0.75), 'broken', smooth=True)
    for i in range(7):
        a = i * 2 * pi / 7
        p0 = Vector((cos(a) * 0.55, sin(a) * 0.55, -0.02)); p1 = Vector((cos(a) * 0.38, sin(a) * 0.38, 0.22))
        obj('BRoot', tube(bezier(p0, (p0 + p1) / 2 + Vector((0, 0, 0.08)), p1, 6), lambda t: 0.09 - 0.02 * t, 9), bark, 'broken', smooth=True)
    obj('BBulb', xf(ico(0.22, 2), (0, 0, 0.08), (0, 0, 0), (1, 1, 0.5)), bark, 'broken', smooth=True)
    obj('BSap', cyl(0.45, 0.0, 0.006, 20, c=(0.1, -0.1)), pmat('m_sapdark', hexc('#1a0306'), 0.15, coat=0.9), 'broken', smooth=True)
    return {'points': {'gem': Vector((0, 0, 0.3)), 'tips': tips}}


# ---------------------------------------------------------------- Town Commissions' relics (game/commissions.js), small things to find
def ground_glow(r=0.3):
    glow_light('FindL', (0, -0.35, 0.35), 0.25, r=0.2)


@prop('relic_bell', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a cracked bronze bell lying on its side, its rope still knotted to it')
def relic_bell():
    m = M()
    bell = lathe([(0.0, 0.42), (0.08, 0.42), (0.11, 0.38), (0.12, 0.25), (0.16, 0.1), (0.22, 0.02), (0.235, 0.0), (0.2, 0.0), (0.14, 0.08), (0.1, 0.24), (0.08, 0.36), (0.0, 0.38)], 24)
    bell.faces.ensure_lookup_table()
    xf(bell, (0, 0, 0), (radians(-78), 0, 0.9)); xf(bell, (0, 0, 0.21))
    obj('Bell', bell, tmat('m_bellbronze', 'bronze', 3.0, (1.2, 1.0, 0.75), 0.4, metal=0.9, coat=0.3), smooth=True)
    rope = [Vector((-0.28, 0.25, 0.4)), Vector((-0.2, 0.1, 0.12)), Vector((0.1, -0.1, 0.03)), Vector((0.35, -0.15, 0.03))]
    obj('Rope', tube(bezier(rope[0], rope[1], rope[3], 14), 0.02, 6), tmat('m_rope', 'canvas', 6, (0.9, 0.8, 0.6), 0.9), smooth=True)
    crack = pmat('m_bellcrack', hexc('#101010'), 0.5, glow=WHITE, strength=6)
    obj('Crack', tube(bezier((-0.05, -0.12, 0.33), (0.03, -0.2, 0.25), (0.0, -0.24, 0.12), 8), 0.008, 4), crack)
    ground_glow()
    return {'points': {'gem': Vector((0, 0, 0.25))}}


@prop('relic_tome', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a heavy tome lying open on a toppled stand, its writing faintly alight')
def relic_tome():
    m = M()
    leather = tmat('m_tome', 'charcloth', 4.0, (1.1, 0.55, 0.45), 0.6)
    page = mask_mat('m_pages', 'linen', column_png('pages', 256, 256, 4, 91, frame=False, margin=0.1), WHITE, 3.5, 4.0, (1.0, 0.95, 0.85), plane='XY', extent=0.2, rough=0.9)
    obj('Stand', join(box(0.36, 0.3, 0.05, (0, 0, 0.025)), box(0.07, 0.07, 0.22, (0, 0.04, 0.13))), tmat('m_tarwood', 'tarwood', 2.5, (1.1, 1.0, 0.9), 0.8), bevel=0.006)
    for sx in (-1, 1):
        cv = box(0.22, 0.32, 0.03, (sx * 0.11, 0, 0.26)); xf(cv, (0, 0, 0), (0, sx * -0.12, 0)); xf(cv, (0, 0, 0)); obj('Cover', cv, leather, bevel=0.006)
        pg = box(0.2, 0.29, 0.03, (sx * 0.1, 0, 0.29)); xf(pg, (0, 0, 0), (0, sx * -0.1, 0)); obj('Pages', pg, page)
    obj('Clasp', box(0.03, 0.06, 0.02, (0.24, 0, 0.27)), m['gold'])
    obj('Ribbon', tube(bezier((0.0, 0.1, 0.3), (0.05, 0.25, 0.2), (0.02, 0.3, 0.05), 8), 0.008, 4), pmat('m_ribbon', hexc('#6a0a10'), 0.5))
    ground_glow()
    return {'points': {'gem': Vector((0, 0, 0.32))}}


@prop('relic_geode', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a raw geode split open, a nest of crystals inside')
def relic_geode():
    m = M()
    rock = tmat('m_geode', 'starless', 2.0, (0.75, 0.7, 0.72), 0.85, edge=0.8)
    cm = crystal_mat('m_geode_gem', hexc('#3a3050'), WHITE, 2.0)
    inner = tmat('m_geode_in', 'amethyst', 6.0, (0.6, 0.5, 0.8), 0.3, metal=0.2, coat=0.6)
    # one half lies cut face up, a bowl of crystals; the other half rolled beside it
    h = ico(0.22, 2); jag(h, 0.02, 3, cuts=0)
    bmesh.ops.bisect_plane(h, geom=h.verts[:] + h.edges[:] + h.faces[:], plane_co=(0, 0, 0.02), plane_no=(0, 0, 1), clear_outer=True)
    bmesh.ops.holes_fill(h, edges=[e for e in h.edges if e.is_boundary])
    xf(h, (0, 0, 0.18)); obj('Half', h, rock)
    obj('Hollow', cyl(0.15, 0.195, 0.205, 18), inner, smooth=True)
    h2 = ico(0.2, 2); jag(h2, 0.02, 4, cuts=0)
    bmesh.ops.bisect_plane(h2, geom=h2.verts[:] + h2.edges[:] + h2.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_outer=True)
    bmesh.ops.holes_fill(h2, edges=[e for e in h2.edges if e.is_boundary])
    xf(h2, (0, 0, 0), (radians(110), 0, 2.4)); xf(h2, (0.12, 0.3, 0.12)); obj('Half2', h2, rock)
    rg = random.Random(7)
    for i in range(11):
        a = rg.uniform(0, 2 * pi); r = rg.uniform(0, 0.11)
        sh = shard(rg.uniform(0.08, 0.15), rg.uniform(0.02, 0.035), 5, 0.4, 0.2, lean=(cos(a) * r * 2.5, sin(a) * r * 2.5), c=(cos(a) * r, sin(a) * r, 0.19))
        obj('Gem', sh, cm)
    glow_light('GeodeL', (0.0, -0.2, 0.4), 0.25, r=0.1)
    return {'points': {'gem': Vector((0, 0, 0.28))}}


@prop('relic_coffer', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a small iron-bound gem coffer, its lid ajar and light spilling out')
def relic_coffer():
    m = M()
    wood = tmat('m_cofferwood', 'blackwood', 3.0, (1.0, 0.75, 0.6), 0.6, edge=0.6)
    inside = pmat('m_coffer_in', hexc('#101010'), 0.5, glow=WHITE, strength=5)
    obj('Box', box(0.36, 0.24, 0.18, (0, 0, 0.09)), wood, bevel=0.008)
    obj('In', box(0.32, 0.2, 0.01, (0, 0, 0.175)), inside)
    lid = box(0.36, 0.24, 0.06, (0, 0.12, 0.03)); xf(lid, (0, 0, 0), (-0.7, 0, 0)); xf(lid, (0, -0.12, 0.18)); obj('Lid', lid, wood, bevel=0.008)
    for x in (-0.12, 0.12): obj('Band', box(0.035, 0.25, 0.19, (x, 0, 0.09)), m['gold'], bevel=0.003)
    obj('Lock', box(0.05, 0.02, 0.06, (0, -0.125, 0.12)), m['gold'])
    cm = crystal_mat('m_coffer_gem', hexc('#3a2a40'), WHITE, 2.5)
    for i, c in enumerate(((0.06, 0.02, 0.2), (-0.05, -0.02, 0.2), (0.0, 0.05, 0.21))): obj('Gem', bipyramid(0.06, 0.025, 5, c, (0.3, 0.2, i)), cm)
    glow_light('CofL', (0, 0, 0.35), 0.3, r=0.1)
    return {'points': {'gem': Vector((0, 0, 0.22))}}


@prop('relic_wheel', tint=True, group='commissions', glow='#60e0ff', desc="A Commission relic: a gem-cutter's wheel of grey stone in a wooden frame, a crank on its axle")
def relic_wheel():
    m = M()
    wood = tmat('m_tarwood', 'tarwood', 2.5, (1.1, 1.0, 0.9), 0.8)
    wh = mask_mat('m_wheel', 'slatestone', sigil_png('wheel', 256, rings=(0.3, 0.92), band=(0.4, 0.85), star=0, n=10, seed=5), WHITE, 3.0, 2.0, (0.8, 0.78, 0.8), plane='XY', extent=0.26)
    w = cyl(0.26, -0.045, 0.045, 28); o = obj('Wheel', w, wh, smooth=False); o.rotation_euler = (pi / 2, 0, pi / 4); o.location = (0, 0, 0.33)
    obj('Frame', join(box(0.06, 0.5, 0.06, (-0.2, 0, 0.03)), box(0.06, 0.5, 0.06, (0.2, 0, 0.03)), box(0.04, 0.04, 0.36, (-0.08, 0.08, 0.18)), box(0.04, 0.04, 0.36, (0.08, -0.08, 0.18))), wood, bevel=0.005)
    ax = cyl(0.015, -0.18, 0.18, 8); a = obj('Axle', ax, m['iron']); a.rotation_euler = (pi / 2, 0, pi / 4); a.location = (0, 0, 0.33)
    obj('Crank', join(box(0.02, 0.02, 0.14, (0.13, -0.13, 0.27)), box(0.02, 0.07, 0.02, (0.13, -0.16, 0.2))), m['iron'])
    ground_glow()
    return {'points': {'gem': Vector((0, 0, 0.33))}}


@prop('relic_banner', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a regimental banner, torn and scorched, on a broken pole driven into the ground')
def relic_banner():
    m = M()
    wood = tmat('m_tarwood', 'tarwood', 2.5, (1.1, 1.0, 0.9), 0.8)
    cloth = mask_mat('m_banner', 'plum', sigil_png('banner', 256, rings=(0.5, 0.56), band=(0.6, 0.62), star=0, n=0, seed=3, inner=0.4), WHITE, 3.0, 3.0, (1.6, 0.6, 0.5), plane='XZ', extent=0.22, center=(0, 0.85), rough=0.9)
    p = cyl(0.025, 0, 1.25, 8); xf(p, (0, 0, 0), (0.12, -0.08, 0)); obj('Pole', p, wood, smooth=True)
    obj('Bar', join(xf(cyl(0.015, -0.24, 0.24, 6), (0, 0, 0), (0, pi / 2, 0))), wood).location = (0.08, -0.1, 1.15)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=8, y_segments=10, size=0.5)
    rg = random.Random(4)
    for v in bm.verts:
        u, vv = v.co.x / 1.0 + 0.5, v.co.y / 1.0 + 0.5
        v.co = Vector((-0.22 + u * 0.44, 0.02 * sin(u * 9) + 0.03 * sin(vv * 7), 1.15 - (1 - vv) * 0.6))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < 0.62 + 0.12 * abs(sin(f.calc_center_median().x * 18)) and rg.random() < 0.7], context='FACES')
    o = obj('Cloth', bm, cloth, smooth=True); o.location = (0.08, -0.1, 0); o.rotation_euler = (0, 0, 0)
    obj('Rocks', join(*[ico(0.07, 1, (cos(a) * 0.12, sin(a) * 0.12, 0.03)) for a in (0, 2, 4)]), tmat('m_rubble', 'rubble', 2, (0.8, 0.75, 0.7), 0.9))
    glow_light('BanL', (0.08, -0.45, 0.85), 0.2, r=0.2)
    return {'points': {'gem': Vector((0.08, -0.1, 0.85))}}


@prop('relic_shield', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a fallen knight\'s kite shield leaning on a stone, its boss catching the light')
def relic_shield():
    m = M()
    face = mask_mat('m_shieldface', 'flaked', sigil_png('shield', 256, rings=(0.2,), band=(0.3, 0.32), star=0, n=0, seed=8, inner=0.35), WHITE, 3.0, 3.0, (1.0, 0.95, 0.95), plane='XY', extent=0.3, metal=0.7, rough=0.5)
    bm = bmesh.new(); pts = [(0, 0.34), (0.22, 0.28), (0.24, 0.05), (0.12, -0.2), (0, -0.34), (-0.12, -0.2), (-0.24, 0.05), (-0.22, 0.28)]
    F = [bm.verts.new((x, y, 0.02)) for x, y in pts]; B = [bm.verts.new((x, y, -0.02)) for x, y in pts]
    bm.faces.new(F); bm.faces.new(B[::-1])
    for i in range(len(pts)): j = (i + 1) % len(pts); bm.faces.new((F[i], B[i], B[j], F[j]))
    s = obj('Shield', bm, face, bevel=0.008); s.rotation_euler = (radians(70), 0, radians(-30)); s.location = (0, -0.05, 0.3)
    obj('Boss', ico(0.045, 1), m['gold']).location = (0.005, -0.13, 0.31)
    obj('Stone', xf(ico(0.18, 1), (0.1, 0.18, 0.12), (0, 0, 0), (1.2, 1, 0.8)), tmat('m_rubble', 'rubble', 2, (0.8, 0.75, 0.7), 0.9))
    ground_glow()
    return {'points': {'gem': Vector((0, -0.1, 0.3))}}


@prop('relic_seal', tint=True, group='commissions', glow='#60e0ff', desc='A Commission relic: a fragment of a stone seal, half its sigil still burning')
def relic_seal():
    m = M()
    sm = mask_mat('m_sealfrag', 'starless', sigil_png('seal_disc', 512, rings=(0.58, 0.62, 0.88), band=(0.64, 0.86), star=5, n=14, seed=42), WHITE, 6.0, 1.6, (0.62, 0.58, 0.7), plane='XY', extent=0.3)
    half = cyl(0.3, -0.04, 0.04, 28)
    bmesh.ops.bisect_plane(half, geom=half.verts[:] + half.edges[:] + half.faces[:], plane_co=(0.04, 0, 0), plane_no=(1, 0.25, 0), clear_inner=True)
    bmesh.ops.holes_fill(half, edges=[e for e in half.edges if e.is_boundary])
    o = obj('Frag', half, sm, bevel=0.008); o.rotation_euler = (radians(62), 0, radians(-20)); o.location = (0.05, 0, 0.17)
    rubble(5, 0.15, 0.35, (0.02, 0.05), tmat('m_rubble', 'rubble', 2, (0.8, 0.75, 0.7), 0.9), seed=4)
    glow_light('SealL', (0, -0.35, 0.3), 0.2, r=0.15)
    return {'points': {'gem': Vector((0, 0, 0.2))}}


# ---------------------------------------------------------------- the Deep Rail Mines
@prop('rail_lever', group='mines', glow='#ffd060', desc='A rail junction lever: an iron throw-lever on a timber block, its knob brass')
def rail_lever():
    m = M()
    wood = tmat('m_tarwood', 'tarwood', 2.5, (1.1, 1.0, 0.9), 0.8)
    obj('Block', box(0.4, 0.3, 0.16, (0, 0, 0.08)), wood, bevel=0.01)
    obj('Quad', prism(16, 0.14, 0.16, 0.2, rot=0), m['iron'], bevel=0.004)
    lv = cyl(0.02, 0, 0.62, 8); o = obj('Lever', lv, m['iron'], smooth=True); o.location = (0, 0, 0.18); o.rotation_euler = (0, radians(-28), 0)
    knob = pmat('m_knob', hexc('#a07020'), 0.35, metal=0.9, glow=hexc('#ffd060'), strength=1.2)
    k_ = obj('Knob', sphere(0.05, 12, 8), knob, smooth=True); k_.location = (-sin(radians(28)) * 0.64, 0, 0.18 + cos(radians(28)) * 0.64)
    obj('Stop', join(box(0.04, 0.06, 0.08, (-0.17, 0, 0.2)), box(0.04, 0.06, 0.08, (0.17, 0, 0.2))), m['iron'])
    return {'points': {'gem': Vector((-sin(radians(28)) * 0.64, 0, 0.18 + cos(radians(28)) * 0.64))}}


@prop('rail_buffer', group='mines', desc='A rail buffer stop: a timber trestle braced with iron, two sprung bumpers')
def rail_buffer():
    m = M()
    wood = tmat('m_tarwood', 'tarwood', 2.5, (1.1, 1.0, 0.9), 0.8)
    obj('Beam', box(0.12, 0.7, 0.18, (0, 0, 0.32)), wood, bevel=0.01)
    for y in (-0.28, 0.28):
        obj('Leg', box(0.1, 0.1, 0.32, (0.05, y, 0.16)), wood, bevel=0.008)
        br = box(0.06, 0.06, 0.45); xf(br, (0, 0, 0), (0, radians(-45), 0)); xf(br, (0.18, y, 0.16)); obj('Brace', br, wood, bevel=0.006)
        b = cyl(0.06, 0, 0.1, 12); xf(b, (0, 0, 0), (0, radians(-90), 0)); xf(b, (-0.06, y * 0.8, 0.32)); obj('Bumper', b, m['iron'], smooth=True)
        p = cyl(0.085, 0, 0.02, 12); xf(p, (0, 0, 0), (0, radians(-90), 0)); xf(p, (-0.16, y * 0.8, 0.32)); obj('Plate', p, m['iron'], smooth=True)
    obj('Band', box(0.13, 0.72, 0.03, (0, 0, 0.38)), m['iron'])
    return {'points': {'top': Vector((0, 0, 0.42))}}


# ---------------------------------------------------------------- ACT III: bells to ring or muffle (game/phobosquests.js)
@prop('bell_frame', tint=True, group='phobos', glow='#ffd860', desc='A bell to ring or muffle (Phobos quests): a bronze bell hung in a timber frame, a band of runes round its lip')
def bell_frame():
    m = M()
    wood = tmat('m_gallows', 'cedar', 2.0, (0.8, 0.7, 0.62), 0.85, edge=0.6)
    bronze = tmat('m_bellbronze', 'bronze', 3.0, (1.2, 1.0, 0.75), 0.4, metal=0.9, coat=0.3)
    stone = tmat('m_bellstone', 'setts', 1.6, (0.6, 0.58, 0.56), 0.85, edge=0.6)
    bs = box(1.15, 0.42, 0.12, (0, 0, 0.06)); xf(bs, (0, 0, 0), (0, 0, pi / 4)); obj('Base', bs, stone, bevel=0.012)
    # the frame across the screen's left-right, so the bell hangs in full view
    d = Vector((1, 1, 0)).normalized()
    for sgn in (-1, 1):
        p = d * 0.42 * sgn
        post = box(0.12, 0.12, 1.75, (0, 0, 0.12 + 0.875)); xf(post, (0, 0, 0), (0, 0, pi / 4)); xf(post, (p.x, p.y, 0)); obj('Post', post, wood, bevel=0.01)
        br = box(0.08, 0.08, 0.5); xf(br, (0, 0, 0), (0, sgn * radians(-40), pi / 4)); xf(br, (p.x - d.x * sgn * 0.15, p.y - d.y * sgn * 0.15, 1.6)); obj('Brace', br, wood, bevel=0.008)
    beam = box(1.1, 0.14, 0.14, (0, 0, 1.9)); xf(beam, (0, 0, 0), (0, 0, pi / 4)); obj('Beam', beam, wood, bevel=0.01)
    roof = box(1.25, 0.32, 0.05, (0, 0, 2.02)); xf(roof, (0, 0, 0), (0, 0, pi / 4)); obj('Cap', roof, tmat('m_slate', 'slate', 3, (0.8, 0.8, 0.85), 0.7), bevel=0.008)
    chain(Vector((0, 0, 1.83)), Vector((0, 0, 1.62)), 0.06, 0.012, mat=m['iron'], name='Hang')
    prof = [(0.0, 1.6), (0.09, 1.6), (0.13, 1.55), (0.15, 1.38), (0.2, 1.2), (0.28, 1.08), (0.3, 1.04), (0.26, 1.04), (0.18, 1.16), (0.12, 1.34), (0.1, 1.52), (0.0, 1.54)]
    obj('Bell', lathe(prof, 28), bronze, smooth=True)
    band = lathe([(0.232, 1.17), (0.29, 1.09)], 40)
    uv = band.loops.layers.uv.new('UVMap')
    for f in band.faces:
        for lp in f.loops: co = lp.vert.co; lp[uv].uv = ((math.atan2(co.y, co.x) / (2 * pi)) % 1, (co.z - 1.09) / 0.08)
    obj('Band', band, mask_mat('m_bell_band', 'bronze', band_png('bell', 1024, 128, 14, 33), WHITE, 6.0, 3.0, (1.2, 1.0, 0.75), uvmap=True, metal=0.9, rough=0.4), smooth=True)
    obj('Clapper', join(cyl(0.012, 1.08, 1.45, 6), sphere(0.04, 10, 8, (0, 0, 1.06))), m['iron'], smooth=True)
    rope = [Vector((0, 0, 1.06)), Vector((0.05, -0.08, 0.7)), Vector((0.02, -0.12, 0.35))]
    obj('Rope', tube(bezier(rope[0], rope[1], rope[2], 12), 0.014, 6), tmat('m_rope', 'canvas', 6, (0.9, 0.8, 0.6), 0.9), smooth=True)
    glow_light('BellL', (0, -0.45, 1.15), 0.4, r=0.2)
    return {'points': {'gem': Vector((0, 0, 1.25)), 'top': Vector((0, 0, 2.05))}}

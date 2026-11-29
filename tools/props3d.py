"""The quest, event and boss-fight props baked in Blender (docs/PROPS_3D.md, src/gfx/props3d.js).

    python tools/props3d.py [--renders DIR] [--skip-render] [--fast] [--only id,id] [--py PYTHON]

Runs tools/blender/props3d.py with a Python that has Blender as a module (/opt/bl/venv/bin/python by default; see
docs/BEASTS_3D.md for the venv) into DIR (a temp folder by default), then packs each prop into
assets/sprites/props3d/<id>.webp and the index assets/sprites/props3d.json:
  base     the prop unlit, with its ground shadow
  glow     its light alone, with a bloom, stored as colour over brightness (alpha = brightness) so 'lighter' adds it
           exactly; white in a tinted prop (the game colours it)
  broken / brokenglow   what is left of a breakable
  spin     a floating part's turning frames (and their glow), cropped on their own
Every rect is [x, y, w, h] in the prop's webp; anchors are where the tile centre falls, in render px (scale S).
Also writes DIR/preview.png (every prop lit and unlit, tinted ones in a few colours) for review.
--skip-render packs DIR as it is (only the props in it, or --only)."""
import argparse, json, math, os, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageFilter, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'sprites', 'props3d')
INDEX = os.path.join(ROOT, 'assets', 'sprites', 'props3d.json')
TINTS = ['#ff7030', '#ffd040', '#a0c0ff', '#60e0ff', '#ff3050', '#b0a0ff', '#60ff80']


def bbox(ims, pad=0):
    x0 = y0 = 1 << 30; x1 = y1 = 0
    for im in ims:
        b = im.getchannel('A').point(lambda a: 255 if a > 2 else 0).getbbox()
        if b: x0, y0, x1, y1 = min(x0, b[0]), min(y0, b[1]), max(x1, b[2]), max(y1, b[3])
    if x1 <= x0: return (0, 0, 1, 1)
    w, h = ims[0].size
    return max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)


def glow_layer(im, bloom=6, k=1.5):
    """A glow render on black -> its light plus a bloom, as colour over brightness with alpha = brightness."""
    rgb = Image.alpha_composite(Image.new('RGBA', im.size, (0, 0, 0, 255)), im).convert('RGB')
    b = rgb.filter(ImageFilter.GaussianBlur(bloom)).point(lambda v: min(255, int(v * k)))
    f = ImageChops.add(rgb, b)
    px = []
    for r, g, b_ in f.getdata():
        m = max(r, g, b_)
        px.append((r * 255 // m, g * 255 // m, b_ * 255 // m, m) if m >= 4 else (0, 0, 0, 0))
    out = Image.new('RGBA', f.size); out.putdata(px)
    return out


def shadow_lift(im):
    """The shadow catcher leaves a breath of shadow over all the ground it sees: lift it off, or the crop shows."""
    r, g, b, a = im.split()
    return Image.merge('RGBA', (r, g, b, a.point(lambda v: max(0, v - 10) * 255 // 245)))


def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def tinted(glow, col):
    """What the game draws for a tinted glow: the colour times the brightness, plus a little white in the core."""
    r, g, b = hexrgb(col)
    a = glow.getchannel('A')
    c = Image.merge('RGB', [a.point(lambda v, k=k: v * k // 255) for k in (r, g, b)])
    core = a.point(lambda v: max(0, v - 150) * 255 // 105 // 3)
    return ImageChops.add(c, Image.merge('RGB', [core] * 3))


def add_light(base, light):
    rgb = base.convert('RGB'); a = base.getchannel('A')
    lit = ImageChops.add(rgb, light)
    la = light.convert('L').point(lambda v: min(255, v * 2))
    return Image.merge('RGBA', (*lit.split(), ImageChops.lighter(a, la)))


def pack(d, pid):
    meta = json.load(open(os.path.join(d, 'meta.json')))
    L = lambda n: Image.open(os.path.join(d, n)).convert('RGBA')
    layers = {'base': shadow_lift(L('base.png')), 'glow': glow_layer(L('glow.png'))}
    if meta.get('broken'):
        layers['broken'] = shadow_lift(L('broken.png'))
        if meta.get('broken_glow'): layers['brokenglow'] = glow_layer(L('brokenglow.png'))
    n = meta.get('spin', 0)
    spin = [L(f'spin_{i:02d}.png') for i in range(n)]
    sping = [glow_layer(L(f'spinglow_{i:02d}.png')) for i in range(n)]
    S = meta['scale']; ax, ay = meta['anchor']
    main = list(layers.values())
    x0, y0, x1, y1 = bbox(main + spin + sping, 2)
    w, h = x1 - x0, y1 - y0
    rects = {}
    if n:
        sx0, sy0, sx1, sy1 = bbox(spin + sping, 2); sw, sh = sx1 - sx0, sy1 - sy0
    else: sw = sh = 0
    cols = len(layers)
    W = max(cols * w, 0); H = h
    if n:
        per = max(1, (cols * w) // sw); rows = math.ceil(2 * n / per)
        H = h + rows * sh; W = max(W, per * sw)
    atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for i, (k, im) in enumerate(layers.items()):
        atlas.paste(im.crop((x0, y0, x1, y1)), (i * w, 0)); rects[k] = [i * w, 0, w, h]
    out = {'id': pid, 'S': S, 'anchor': [ax * S - x0, ay * S - y0], 'size': [w, h], 'tint': meta['tint'], 'rects': rects,
           'points': meta['points'], 'glow': meta.get('glow', '#ffffff'), 'group': meta.get('group', ''), 'desc': meta.get('desc', '')}
    if n:
        per = max(1, W // sw); out['spin'] = {'anchor': [ax * S - sx0, ay * S - sy0], 'size': [sw, sh], 'base': [], 'glow': []}
        for j, im in enumerate(spin + sping):
            x, y = (j % per) * sw, h + (j // per) * sh
            atlas.paste(im.crop((sx0, sy0, sx1, sy1)), (x, y)); out['spin']['base' if j < n else 'glow'].append([x, y])
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, pid + '.webp')
    atlas.save(p, 'WEBP', quality=88, alpha_quality=100, method=6)
    out['bytes'] = os.path.getsize(p)
    print(f'{pid}: {W}x{H}, {out["bytes"] // 1024} KB')
    return out, layers, (x0, y0, x1, y1), spin, sping


def preview(d, packed):
    """Every prop unlit, lit (and broken), tinted ones in a few colours, on a dark flagstone tone, at 1:1 render px."""
    tiles = []
    for pid, (meta, layers, box, spin, sping) in packed.items():
        crop = lambda im: im.crop(box)
        base, glow = crop(layers['base']), crop(layers['glow'])
        sp, spg = (crop(spin[0]), crop(sping[0])) if spin else (None, None)
        cells = []
        def comp(lit, col=None, broken=False):
            if broken:
                im = crop(layers['broken'])
                if 'brokenglow' in layers: im = add_light(im, tinted(crop(layers['brokenglow']), col) if col else glow_rgb(crop(layers['brokenglow'])))
                return im
            im = base.copy()
            if sp is not None: im.alpha_composite(sp)
            if lit:
                g = tinted(glow, col) if col else glow_rgb(glow)
                im = add_light(im, g)
                if spg is not None: im = add_light(im, tinted(spg, col) if col else glow_rgb(spg))
            return im
        cells.append(comp(False))
        if meta['tint']:
            for c in TINTS[:4]: cells.append(comp(True, c))
        else: cells.append(comp(True))
        if 'broken' in layers: cells.append(comp(False, TINTS[0] if meta['tint'] else None, True))
        tiles.append((pid, cells))
    W = max(sum(c.width for c in cells) + 8 * len(cells) for _, cells in tiles)
    H = sum(max(c.height for c in cells) + 22 for _, cells in tiles)
    pv = Image.new('RGB', (W, H), (34, 30, 28)); dr = ImageDraw.Draw(pv); y = 0
    for pid, cells in tiles:
        x = 4; dr.text((4, y + 4), pid, fill=(220, 200, 160))
        for c in cells:
            pv.paste(c, (x, y + 18), c); x += c.width + 8
        y += max(c.height for c in cells) + 22
    pv.save(os.path.join(d, 'preview.png')); print('preview', os.path.join(d, 'preview.png'))


def glow_rgb(g):
    a = g.getchannel('A'); r, gg, b, _ = g.split()
    mul = lambda ch: ImageChops.multiply(ch, a)
    return Image.merge('RGB', (mul(r), mul(gg), mul(b)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--renders'); ap.add_argument('--skip-render', action='store_true'); ap.add_argument('--fast', action='store_true')
    ap.add_argument('--only', default=''); ap.add_argument('--py', default='/opt/bl/venv/bin/python')
    a = ap.parse_args()
    d = a.renders or tempfile.mkdtemp(prefix='props3d_')
    if not a.skip_render:
        cmd = [a.py, os.path.join(ROOT, 'tools', 'blender', 'props3d.py'), d] + (['--fast'] if a.fast else []) + (['--only', a.only] if a.only else [])
        print(' '.join(cmd)); subprocess.run(cmd, check=True)
    only = set(a.only.split(',')) - {''}
    ids = sorted(p for p in os.listdir(d) if os.path.isfile(os.path.join(d, p, 'meta.json')) and (not only or p in only))
    index = json.load(open(INDEX)) if os.path.isfile(INDEX) else {}
    packed = {}
    for pid in ids:
        out, layers, box, spin, sping = pack(os.path.join(d, pid), pid)
        index[pid] = out; packed[pid] = (out, layers, box, spin, sping)
    json.dump(dict(sorted(index.items())), open(INDEX, 'w'), separators=(',', ':'))
    print(INDEX, len(index), 'props')
    preview(d, packed)


if __name__ == '__main__':
    main()

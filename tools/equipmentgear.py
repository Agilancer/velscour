"""Collection 06 (VELSCOUR_Grim_Nocturne_Equipment_Production.zip): 18 armors and 18 closed helmets for every class but
the Wizard, three of each rarity (02, 03, 04), low and high resolution.

  python tools/equipmentgear.py armor <zip> [classes]    # natives + 4x frames + the fit of each (armor_fits_c06.json)
  python tools/nocturnegear.py build                     # the 16 older classes' atlases
  python tools/martialgear.py                            # the Monk's, the Rogue's and the Ninja's
  python tools/equipmentgear.py helmets <zip> [classes]  # helmet cells on armor 1's head (hd/helmet_set06_*.png, helm_fits_c06.json)
  python tools/hiresgear.py helmets <dir> [<dir> ...]    # both atlas_hd.webp (needs the older helmet zips and this one)

Armors come down to the 128x192 frame like every other set (nocturnegear.native, head matched to the class's first
Common), after `despill` takes the magenta key out of the cutouts' rims. Ids: 35..52 (49..66 for the Monk, the Rogue and
the Ninja), rarities in order. The helmets were drawn on their own, about twice the size of the heads: `fit_helmet` scales
each to the class's head and seats it there. Design names (tools/equipment_names.txt) are read off the kit's prompts.
"""
import io
import json
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nocturnegear as ng  # noqa: E402

ZIP = 'VELSCOUR_Grim_Nocturne_Equipment_Production.zip'
MARTIAL = ['monk', 'ninja', 'rogue']
CLASSES = sorted([c for c in ng.CLASSES if c != 'wizard'] + MARTIAL)
NUMS = ('02', '03', '04')
PLAN = [(r, n) for r in ng.RARITIES for n in NUMS]  # helmet design order, and the armors' after the first id


def first_id(cls):
    return 49 if cls in MARTIAL else 35


def armors(cls):
    return [(first_id(cls) + k, r, n, f'armor_{first_id(cls) + k:02d}_{r}_c06_{n}') for k, (r, n) in enumerate(PLAN)]


def titles(cls):
    """{'common_02': 'Ferry Altar Guard', ...}"""
    lines = [x.strip() for x in (Path(__file__).parent / 'equipment_names.txt').read_text(encoding='utf8').splitlines()]
    at = lines.index(cls)
    return {f'{r}_{n}': t.strip() for k, r in enumerate(ng.RARITIES) for n, t in zip(NUMS, lines[at + 1 + k].split('|'))}


def png(a):
    b = io.BytesIO()
    Image.fromarray(a).save(b, 'PNG')
    b.seek(0)
    return b


def despill(a, strict=False):
    """Take the magenta key out of a cutout: pockets of it left between strips are cut, what is left of them is darkened,
    and the outer 4 px may not be more magenta than the art just inside (so purple cloth and crystal keep their colour).
    `strict`: the class wears no purple or pink, so nothing on it may be."""
    rgb = a[..., :3].astype(np.float32)
    hsv = ng.rgb_hsv(rgb)
    hue, sat = hsv[..., 0], hsv[..., 1]
    m = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]
    key = (sat > .75) & (hue > 284) & (hue < 336) & (m > 40)
    solid = a[..., 3] > 127
    on = solid & ~(key & (sat > .8) & (m > 115) & (hue > 299))  # bluer than that it is a violet gem
    lab, n = ndimage.label(on, np.ones((3, 3)))
    on &= np.isin(lab, 1 + np.nonzero(ndimage.sum(on, lab, range(1, n + 1)) >= 12)[0])  # specks the cut set loose
    depth = ndimage.distance_transform_edt(np.pad(on, 1))[1:-1, 1:-1]
    inner = on & (depth > 4) & ~key
    w = ndimage.gaussian_filter(inner.astype(np.float32), 5)
    ref = np.where(w > 0.01, ndimage.gaussian_filter(np.where(inner, m, 0), 5) / np.maximum(w, 1e-3), 0)
    ref = np.maximum(ref, 0) + 4
    magenta = on & key & (hue > 297) & (m > 60)  # key showing dimly through: darkened wherever it lies
    rim = on & ((depth <= 4) | ndimage.binary_dilation(magenta, iterations=1) & (hue > 290) & (hue < 340))
    over = np.where(rim, np.clip(m - np.where(key, np.minimum(ref, 12), ref), 0, None), 0)
    if strict:
        over = np.where(on & (hue > 290) & (hue < 345), np.maximum(over, m - 14), over)
    rgb[..., 0] -= over
    rgb[..., 2] -= over
    out = np.zeros_like(a)
    out[..., :3] = np.clip(rgb + .5, 0, 255)
    out[..., 3] = np.where(on, 255, 0)
    out[~on] = 0
    return out


def unpink(a):
    """The key that bled into the cloth as pink and mauve (hue 285-355, any saturation; the older sets have none). On art
    that wears purple the hue goes back to violet; on the rest, and where it is pinker than cloth, it is what lay beneath."""
    rgb = a[..., :3].astype(np.float32)
    hsv = ng.rgb_hsv(rgb)
    hue, r, g, b = hsv[..., 0], rgb[..., 0], rgb[..., 1], rgb[..., 2]
    m, solid = np.minimum(r, b) - g, a[..., 3] > 127
    purple = solid & (m > 25) & (hue > 255) & (hue < 325)
    wears = purple.sum() > .03 * solid.sum()
    luma = rgb @ np.array([.3, .59, .11], np.float32)
    # violet: the hue squeezed into 280..290 at the same chroma, greyer the pinker it was
    c = (rgb.max(2) - rgb.min(2)) * np.clip((335 - hue) / 25, .35, 1)
    frac = (280 + (hue - 280) * .22 - 240) / 60
    violet = np.stack([g * 0 + frac * c, g * 0, c], 2)
    # beneath: no bluer than it is green, and the red that came with the blue taken off
    warm = np.stack([np.maximum(g, r - np.maximum(b - g, 0) * 1.6), g, np.where(m > 0, g * .96, b)], 2)
    use = wears & (hue < 325) | (hue < 306) & (hsv[..., 1] > .45)  # (a violet gem on a dress without)
    to = np.where(use[..., None], violet, warm)
    to += (luma - to @ np.array([.3, .59, .11], np.float32))[..., None] * np.where(use, 1, .4)[..., None]
    w = np.clip((hue - 280) / 8, 0, 1) * np.clip((356 - hue) / 8, 0, 1) * np.clip((m - 4) / 10, 0, 1) * solid
    # a painted crimson is hardly blue at all: only what is bluer than that is spill
    w *= np.where(hue > 340, np.clip(((b - g) / np.maximum(r - g, 1) - .12) / .12, 0, 1), 1)
    out = a.copy()
    out[..., :3] = np.clip(rgb + (to - rgb) * w[..., None] + .5, 0, 255)
    return out


def read(zf, path):
    strict = path.split('/')[0] in ('lancer', 'boomerang_knight') and 'mythic_04' not in path  # (its gem is pink)
    return unpink(despill(np.array(Image.open(io.BytesIO(zf.read(path))).convert('RGBA')), strict))


def reference(cls):
    d = ng.SRC / cls
    return ng.rgba(next(iter(sorted(d.glob('armor_01_*.png')))))


def one_armor_class(args):
    import hiresgear as hg
    cls, zp = args
    zf, ref, fits, d = zipfile.ZipFile(zp), reference(cls), {}, ng.SRC / cls
    od = ng.OUT / cls / 'hd'
    for i, r, n, name in armors(cls):
        a = read(zf, f'{cls}/armor/{cls}_armor_{r}_{n}.png')
        if cls == 'ninja' and not fits:  # the older armors are masked, these are bare-headed: the first is the head the rest match
            ref, (k, ox, oy) = f, _ = ng.native(png(a), ng.head_cx(ref), fit=True)
        else:
            f, (k, ox, oy) = ng.native(png(a), ref=ref, fit=True)
        Image.fromarray(f).save(d / f'{name}.png')
        fits[i] = (float(k), int(ox), int(oy))
        h, w = a.shape[:2]
        s = hg.smooth(a.astype(np.float32) / 255, max(1, round(w * k)) * ng.HD, max(1, round(h * k)) * ng.HD)
        hg.paste((ng.FW * ng.HD, ng.FH * ng.HD), s, ox * ng.HD, oy * ng.HD).save(od / f'{i:02d}.webp', quality=90, alpha_quality=95, method=6)
    (d / 'armor_fits_c06.json').write_text(json.dumps(fits))
    return cls, [round(v[0] * 240 / 109, 3) for v in fits.values()]


# ------------------------------------------------------------------ helmets
CELL, PIN = ng.CELL, {c: (46, 68) if c in MARTIAL else ng.PIN for c in CLASSES}
# where a class's helmets sit on armor 1's frame, as its older ones do: shell width, centre x, bottom y, least top y
SEAT = {c: (20, 68.4, 97, 73.5) for c in CLASSES}
SEAT |= {'boomerang_knight': (18.5, 68.4, 97, 73.5), 'dragon_knight': (19, 68.6, 97, 73.5), 'slime_lord': (21.5, 67.3, 97, 73), 'monk': (17.5, 70.6, 92, 73), 'ninja': (18.5, 70.4, 92.5, 73), 'rogue': (20, 70.4, 95, 73.5)}
NUDGE = {'bard_common_02': (1.12, 1.15, 0, 0), 'bard_uncommon_02': (1, 1.05, 0, 3.5)}
OWN_SHEET = {'monk_common_04', 'barbarian_rare_03'}  # drawn on sheets of their own: no scale to compare
# 'class_rarity_NN': (width factor, height factor, dx, dy)


def shell(on):
    """(left, right) of a helmet's shell in its art: the lower half's rows, without brims, plumes and side wings."""
    ys = np.nonzero(on.any(1))[0]
    h = ys[-1] - ys[0] + 1
    rows = [np.nonzero(r)[0] for r in on[ys[0] + int(h * .5):ys[0] + int(h * .9)]]
    ws = np.array([r[-1] - r[0] + 1 for r in rows])
    keep = [r for r, w in zip(rows, ws) if w <= np.percentile(ws, 60)]
    return np.median([r[0] for r in keep]), np.median([r[-1] + 1 for r in keep])


def fit_helmet(cls, key, a, unit, typical):
    """(x0, y0, w, h) of the cropped art in hero px on armor 1's frame. `unit`: the art's scale on its sheet (the matching
    armor's), `typical`: the class's median shell scale in those units; a helmet stays within 7% of it."""
    on = a[..., 3] > 127
    h, w = on.shape
    l, r = shell(on)
    sw, cx, by, top = SEAT[cls]
    nw, nh, dx, dy = NUDGE.get(f'{cls}_{key}', (1, 1, 0, 0))
    chin = np.nonzero(on[:, int(l + (r - l) * .35):int(r)].any(1))[0][-1] + 1  # not the tails and scarves behind
    k = sw / (r - l)
    if f'{cls}_{key}' not in OWN_SHEET:
        k = np.clip(k, unit * typical * .93, unit * typical * 1.07)
    ky = min(max(k, (by - top) / chin), k * 1.12) * nh  # the dome must reach the crown
    k = max(k, ky / nh * .94) * nw
    px, py = PIN[cls]
    k, ky = min(k, (CELL - .5) / w), min(ky, (by + dy - py) / chin, (py + CELL - by - dy) / max(1, h - chin))
    x0 = cx - (l + r) / 2 * k + dx
    x0 = min(max(x0, px), px + CELL - w * k)
    return [round(float(v), 3) for v in (x0, by - chin * ky + dy, w * k, h * ky)]


def helmet_art(zf, cls, r, n):
    a = read(zf, f'{cls}/helmets/{cls}_helmet_{r}_{n}.png')
    ys, xs = np.nonzero(a[..., 3] > 127)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def resample(a, fit, cls, u):
    """The art at `u` px per hero px in the class's cell: (premultiplied-Lanczos RGBA 0..1, x, y)."""
    x0, y0, w, h = fit
    px, py = PIN[cls]
    X0, Y0, X1, Y1 = round((x0 - px) * u), round((y0 - py) * u), round((x0 + w - px) * u), round((y0 + h - py) * u)
    f = a.astype(np.float32) / 255
    f[..., :3] *= f[..., 3:4]
    s = np.clip(np.stack([np.array(Image.fromarray(f[..., i]).resize((X1 - X0, Y1 - Y0), Image.LANCZOS)) for i in range(4)], -1), 0, 1)
    s[..., :3] = np.clip(s[..., :3] / np.maximum(s[..., 3:4], 1e-4), 0, 1)
    return s, X0, Y0


def cell_px(a, fit, cls):
    """The pixel-art cell: PIX art px per hero px, hard edges, COLORS colours, enlarged to HD."""
    s, x, y = resample(a, fit, cls, ng.PIX)
    on = s[..., 3] > 0.5
    q = np.array(Image.fromarray((s[..., :3] * 255 + .5).astype(np.uint8)).quantize(ng.COLORS, Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB'))
    out = np.zeros((CELL * ng.PIX, CELL * ng.PIX, 4), np.uint8)
    h, w = on.shape
    out[y:y + h, x:x + w, :3] = np.where(on[..., None], q, 0)
    out[y:y + h, x:x + w, 3] = on * 255
    return Image.fromarray(out).resize((CELL * ng.HD, CELL * ng.HD), Image.NEAREST)


def cell_hd(a, fit, cls):
    """The same cell from the artwork at HD px per hero px, smooth."""
    s, x, y = resample(a, fit, cls, ng.HD)
    s[s[..., 3] < 0.04] = 0
    out = Image.new('RGBA', (CELL * ng.HD, CELL * ng.HD))
    out.paste(Image.fromarray((s * 255 + .5).astype(np.uint8)), (x, y))
    return out


def helmets(zp, which):
    zf = zipfile.ZipFile(zp)
    for cls in which:
        d, fits = ng.SRC / cls, {}
        (d / 'hd').mkdir(exist_ok=True)
        arts = [helmet_art(zf, cls, r, n) for r, n in PLAN]
        units = [v[0] for v in json.loads((d / 'armor_fits_c06.json').read_text()).values()]
        typical = float(np.median([SEAT[cls][0] / np.subtract(*shell(a[..., 3] > 127)[::-1]) / u for a, u in zip(arts, units)]))
        for (r, n), a, u in zip(PLAN, arts, units):
            fits[f'{r}_{n}'] = fit = fit_helmet(cls, f'{r}_{n}', a, u, typical)
            cell_px(a, fit, cls).save(d / 'hd' / f'helmet_set06_{r}_{n}.png', optimize=True)
        (d / 'helm_fits_c06.json').write_text(json.dumps(fits))
        print('helmets', cls)


def hd_cells(zp, cls):
    """[(row in PLAN, the smooth cell)] for hiresgear's atlases, at the fits saved by `helmets`."""
    zf, fits = zipfile.ZipFile(zp), json.loads((ng.SRC / cls / 'helm_fits_c06.json').read_text())
    return [(k, cell_hd(helmet_art(zf, cls, r, n), fits[f'{r}_{n}'], cls)) for k, (r, n) in enumerate(PLAN)]


if __name__ == '__main__':
    if len(sys.argv) < 3 or sys.argv[1] not in ('armor', 'helmets'):
        sys.exit(__doc__)
    which = sys.argv[3].split(',') if len(sys.argv) > 3 else CLASSES
    if sys.argv[1] == 'armor':
        with ProcessPoolExecutor(8) as ex:
            for r in ex.map(one_armor_class, [(c, sys.argv[2]) for c in which]):
                print(*r, flush=True)
    else:
        helmets(sys.argv[2], which)

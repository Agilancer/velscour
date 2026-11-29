# sheets.py <index.json dir> <out prefix> [per sheet]: contact sheets, one row per effect (3 frames + its name)
import sys, json, os
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1], sys.argv[2]
per = int(sys.argv[3]) if len(sys.argv) > 3 else 5
idx = json.load(open(os.path.join(d, 'index.json')))
idx = [e for e in idx if e.get('files')]
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18); small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
except Exception: font = small = ImageFont.load_default()
W, H, HEAD = 456, 264, 46
for si in range(0, len(idx), per):
    rows = idx[si:si + per]
    sheet = Image.new('RGB', (W * 3, (H + HEAD) * len(rows)), (14, 12, 16))
    dr = ImageDraw.Draw(sheet)
    for r, e in enumerate(rows):
        y0 = r * (H + HEAD)
        dr.text((8, y0 + 4), f"{e['id']} - {e['name']}  [{e.get('cat','')}]", fill=(255, 214, 120), font=font)
        dr.text((8, y0 + 26), (e.get('uses') or e.get('desc') or '')[:190], fill=(190, 190, 200), font=small)
        for i, f in enumerate(e['files'][:3]):
            im = Image.open(os.path.join(d, f)).convert('RGB').resize((W, H), Image.LANCZOS)
            sheet.paste(im, (i * W, y0 + HEAD))
    sheet.save(f'{out}_{si // per + 1:02d}.png')
    print(f'{out}_{si // per + 1:02d}.png', [e['id'] for e in rows])

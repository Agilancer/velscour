import sys
from PIL import Image, ImageDraw
# crop.py out.png box(x0,y0,x1,y1) scale files...  -> rows of 3
out, box, sc = sys.argv[1], tuple(map(int, sys.argv[2].split(','))), float(sys.argv[3])
files = sys.argv[4:]
ims = [Image.open(f).convert('RGB').crop(box) for f in files]
w, h = int(ims[0].width * sc), int(ims[0].height * sc)
rows = (len(ims) + 2) // 3
sheet = Image.new('RGB', (3 * w, rows * h), (20, 20, 20)); d = ImageDraw.Draw(sheet)
for i, im in enumerate(ims):
    x, y = (i % 3) * w, (i // 3) * h
    sheet.paste(im.resize((w, h), Image.LANCZOS), (x, y)); d.text((x + 4, y + 4), files[i].split('/')[-1], fill=(255, 255, 0))
sheet.save(out)

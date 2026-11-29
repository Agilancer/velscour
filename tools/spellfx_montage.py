import sys, glob
from PIL import Image, ImageDraw
# montage.py out.png cols scale files...
out, cols, scale = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
files = sys.argv[4:]
ims = [Image.open(f).convert('RGB') for f in files]
w, h = int(ims[0].width*scale), int(ims[0].height*scale)
rows = (len(ims)+cols-1)//cols
sheet = Image.new('RGB', (cols*w, rows*h+0), (20,20,20))
d = ImageDraw.Draw(sheet)
for i, im in enumerate(ims):
    im = im.resize((w, h), Image.LANCZOS)
    x, y = (i%cols)*w, (i//cols)*h
    sheet.paste(im, (x, y))
    d.text((x+4, y+4), files[i].split('/')[-1][:60], fill=(255,255,0))
sheet.save(out)

# gif.py <dir> <id> <out.gif|.webp> [scale]: assemble <id>_cNN.png into an animation at 30 fps
import sys, glob
from PIL import Image
d, i, out = sys.argv[1], sys.argv[2], sys.argv[3]
sc = float(sys.argv[4]) if len(sys.argv) > 4 else 0.6
fs = sorted(glob.glob(f'{d}/{i}_c*.png'))
ims = [Image.open(f).convert('RGB') for f in fs]
ims = [im.resize((int(im.width * sc), int(im.height * sc)), Image.LANCZOS) for im in ims]
if out.endswith('.gif'):
    ims = [im.quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for im in ims]
    ims[0].save(out, save_all=True, append_images=ims[1:], duration=33, loop=0, optimize=True)
else:
    ims[0].save(out, save_all=True, append_images=ims[1:], duration=33, loop=0, quality=78, method=4)
print(out, len(ims))

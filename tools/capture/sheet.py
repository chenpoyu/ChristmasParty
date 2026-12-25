# python -I sheet.py <dir> <out.png> [cols]
import sys, glob, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]; cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4
fs = sorted(glob.glob(os.path.join(d, '*.png')))
W, H = 480, 270
rows = (len(fs) + cols - 1) // cols
im = Image.new('RGB', (W * cols, (H + 18) * rows), 'black'); dr = ImageDraw.Draw(im)
for i, f in enumerate(fs):
    t = Image.open(f).convert('RGB').resize((W, H)); x = (i % cols) * W; y = (i // cols) * (H + 18)
    im.paste(t, (x, y + 18)); dr.text((x + 4, y + 3), os.path.basename(f), fill='yellow')
im.save(out)

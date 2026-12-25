# Gate 1 vs Gate 2 左右對照（兩邊都是實際程式截圖）
import os
from PIL import Image, ImageDraw, ImageFont
G1, G2, OUT = 'docs/gate1/screenshots', 'docs/gate2/screenshots', 'docs/gate2/compare'
os.makedirs(OUT, exist_ok=True)
names = ['P-S01-standby', 'P-S02-opening-17s-title', 'P-S03-dining', 'P-S04-bingo-drawn', 'P-S05-zhuyin-revealed',
         'P-S06-quiz-locked', 'P-S07-3-santa', 'P-S08-3-red-open', 'P-S08-4-grand', 'P-S09-closing', 'H-S04-1920']
try:
    font = ImageFont.truetype('C:/Windows/Fonts/msjhbd.ttc', 30)
except Exception:
    font = ImageFont.load_default()
for n in names:
    a, b = os.path.join(G1, n + '.png'), os.path.join(G2, n + '.png')
    if not (os.path.exists(a) and os.path.exists(b)):
        print('skip', n); continue
    W, H = 960, 540
    im = Image.new('RGB', (W * 2 + 20, H + 56), (12, 14, 20)); d = ImageDraw.Draw(im)
    im.paste(Image.open(a).convert('RGB').resize((W, H)), (0, 56))
    im.paste(Image.open(b).convert('RGB').resize((W, H)), (W + 20, 56))
    d.text((12, 12), f'Gate 1  ·  {n}', fill=(200, 200, 200), font=font)
    d.text((W + 32, 12), f'Gate 2  ·  {n}', fill=(246, 226, 122), font=font)
    im.save(os.path.join(OUT, f'compare-{n}.png'))
    print('ok', n)

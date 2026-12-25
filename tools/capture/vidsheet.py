# python -I vidsheet.py <video.webm> <out.png> [n=12]：從實際錄影均勻取格，製作檢視用縮圖表，並輸出時長
import sys, cv2
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 12
cap = cv2.VideoCapture(src)
frames = []
while True:
    ok, f = cap.read()
    if not ok: break
    frames.append(f)
fps = cap.get(cv2.CAP_PROP_FPS) or 25
total = len(frames)
print(f'{src}: frames={total} fps~{fps:.1f} duration~{total / fps:.1f}s size={frames[0].shape[1]}x{frames[0].shape[0]}')
W, H, cols = 480, 270, 4
rows = (n + cols - 1) // cols
im = Image.new('RGB', (W * cols, (H + 18) * rows)); d = ImageDraw.Draw(im)
for i in range(n):
    k = min(total - 1, int(i * (total - 1) / max(1, n - 1)))
    t = Image.fromarray(cv2.cvtColor(frames[k], cv2.COLOR_BGR2RGB)).resize((W, H))
    x, y = (i % cols) * W, (i // cols) * (H + 18)
    im.paste(t, (x, y + 18)); d.text((x + 4, y + 3), f'{k / fps:.1f}s', fill='yellow')
im.save(out)

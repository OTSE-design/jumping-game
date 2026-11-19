"""Вирізає персонажа з білого фону: заливка фону від країв (білі очі всередині лишаються непрозорими).
python3 tools/cutout.py <вхід> <вихід.png> <висота_px>"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

src, dst, height = sys.argv[1], sys.argv[2], int(sys.argv[3])
img = Image.open(src).convert('RGB')
a = np.asarray(img).astype(np.int16)
h, w, _ = a.shape
# "фон" = майже білий (світлий і мало насичений)
mx, mn = a.max(axis=2), a.min(axis=2)
bgish = (mn > 200) & (mx - mn < 40)
mask = np.zeros((h, w), bool)
q = deque()
for x in range(w):
    for y in (0, h - 1):
        if bgish[y, x] and not mask[y, x]: mask[y, x] = True; q.append((y, x))
for y in range(h):
    for x in (0, w - 1):
        if bgish[y, x] and not mask[y, x]: mask[y, x] = True; q.append((y, x))
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = y + dy, x + dx
        if 0 <= ny < h and 0 <= nx < w and bgish[ny, nx] and not mask[ny, nx]:
            mask[ny, nx] = True; q.append((ny, nx))
alpha = Image.fromarray(np.where(mask, 0, 255).astype(np.uint8))
# м'який край без білого ореолу: трохи "з'їдаємо" світлу кайму і згладжуємо
alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
# фарбуємо напівпрозорі пікселі кольором сусідньої заливки (bleed), щоб не було світлої кайми
rgb = np.asarray(img).copy()
edge = (np.asarray(alpha) < 250) & (np.asarray(alpha) > 0)
rgb[edge & bgish] = (0, 190, 0)
out = Image.fromarray(rgb).convert('RGBA')
out.putalpha(alpha)
out = out.crop(out.getbbox())
out = out.resize((round(out.width * height / out.height), height), Image.LANCZOS)
out.save(dst, optimize=True)
print(dst, out.size)

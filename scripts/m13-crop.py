"""M13 before/after crops: python3 scripts/m13-crop.py out.jpg x,y,w,h "Label A" a.png "Label B" b.png ...
Crops the same rectangle (in 1280x720 screenshot pixels, scaled if the image is larger) from each
image, upscales small crops ×2 (nearest, so aliasing stays visible) and lays them out side by side
with labels."""
import sys
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]
x, y, w, h = (int(v) for v in sys.argv[2].split(','))
pairs = list(zip(sys.argv[3::2], sys.argv[4::2]))
tiles = []
for label, path in pairs:
    im = Image.open(path).convert('RGB')
    k = im.width / 1280
    c = im.crop((int(x * k), int(y * k), int((x + w) * k), int((y + h) * k)))
    if c.width < 640:
        f = max(1, 640 // c.width)
        c = c.resize((c.width * f, c.height * f), Image.NEAREST)
    tiles.append((label, c))
pad, cap = 12, 34
W = sum(t.width for _, t in tiles) + pad * (len(tiles) + 1)
H = max(t.height for _, t in tiles) + cap + pad * 2
sheet = Image.new('RGB', (W, H), (27, 15, 22))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
except OSError:
    font = ImageFont.load_default()
xo = pad
for label, t in tiles:
    d.text((xo, pad), label, fill=(255, 230, 238), font=font)
    sheet.paste(t, (xo, pad + cap))
    xo += t.width + pad
sheet.save(out, quality=88)
print('saved', out)

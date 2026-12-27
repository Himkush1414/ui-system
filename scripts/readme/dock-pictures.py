"""Cuts the docks out of dock-pictures.sh's shots, all to one size.

    python3 scripts/readme/dock-pictures.py <shots folder>
"""
import os
import sys
from PIL import Image

src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), "..", "..", "app", "src", "assets", "docks")
os.makedirs(out, exist_ok=True)
# Of a 1120 x 630 screen at 2x: the middle of its lower edge.
WIDE, HIGH, SHOWN = 1000, 128, (760, 97)
total = 0
for name in sorted(os.listdir(src)):
    if not name.endswith(".png"):
        continue
    im = Image.open(os.path.join(src, name)).convert("RGB")
    k = im.size[0] / 1120
    left = (1120 - WIDE) / 2
    im = im.crop([round(v * k) for v in (left, 630 - HIGH, left + WIDE, 630)]).resize(SHOWN, Image.LANCZOS)
    to = os.path.join(out, name[:-4] + ".webp")
    im.save(to, "WEBP", quality=84, method=6)
    total += os.path.getsize(to)
print(f"dock pictures: {total // 1024} KB in all")
assert total < 400 * 1024, "too much for the installer"

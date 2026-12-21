"""README images from the showcase and Settings shots (scripts/readme/shots.ps1
and scripts/test/settings-shots.ps1 at 980x700) into assets/readme/*.webp.

    python3 scripts/readme/make-images.py <shots folder> [--notch]

The notch picture is the scene 'notch~desktop~&notch=open&tab=now' with
-Extra '&preset=mac-top-bar'; --notch makes only that one.

Budget (a public repo keeps every file forever): each image under 500 KB,
all of them under 8 MB. Settings shots are cut to the window's own rounded
shape, so nothing behind it is kept.
"""
import os
import sys
from PIL import Image, ImageDraw

src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "readme")
os.makedirs(out, exist_ok=True)


def rounded(im, r):
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), r, fill=255)
    o = im.convert("RGBA")
    o.putalpha(m)
    return o


def save(im, name, q=85):
    p = os.path.join(out, name)
    im.save(p, "WEBP", quality=q, method=6)
    return os.path.getsize(p)


def shot(name):
    return Image.open(os.path.join(src, name)).convert("RGB")


sizes = {}
for mode in ("dark", "light"):
    n = shot(f"notch-{mode}.png").crop((400, 0, 1200, 300))
    sizes[f"notch-{mode}"] = save(n, f"notch-{mode}.webp")
    if "--notch" in sys.argv:
        continue
    d = shot(f"desktop-{mode}.png")
    sizes[f"hero-{mode}"] = save(d.resize((1280, 800), Image.LANCZOS), f"hero-{mode}.webp", 80)
    sizes[f"topbar-{mode}"] = save(d.crop((0, 0, 1600, 36)), f"topbar-{mode}.webp", 88)
    sizes[f"dock-{mode}"] = save(shot(f"magnify-{mode}.png").crop((240, 830, 1360, 1000)), f"dock-{mode}.webp")
    sizes[f"control-{mode}"] = save(shot(f"control-{mode}.png").crop((1000, 0, 1600, 380)), f"control-{mode}.webp")
    sizes[f"strip-{mode}"] = save(shot(f"strip-{mode}.png").crop((470, 30, 1130, 158)), f"strip-{mode}.webp")
    for page, name in (("home", "settings"), ("corners", "corners"), ("setup-choose", "presets")):
        w = shot(f"{page}-{mode}-980x700.png").crop((19, 17, 962, 682))
        sizes[f"{name}-{mode}"] = save(rounded(w, 14), f"{name}-{mode}.webp")

total = sum(sizes.values())
for k, v in sizes.items():
    print(f"{k:16s} {v / 1024:7.1f} KB")
print(f"total {total / 1024 / 1024:.2f} MB")
assert all(v < 500 * 1024 for v in sizes.values()), "an image is over 500 KB"
assert total < 8 * 1024 * 1024, "images are over 8 MB in all"

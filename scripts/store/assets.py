#!/usr/bin/env python3
"""Store and package pictures from the logo: uv run --with pillow --with resvg-py python scripts/store/assets.py

Every size is made straight from the 1024 px master, never from another size;
the small ones are the small drawing (scripts/brand/make_brand.py).
"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "packaging/store/Assets"
LISTING = ROOT / "packaging/store/listing"
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "scripts/brand"))
from make_brand import icon  # noqa: E402


def fit(w, h, part):
    """The logo centred on w x h, taking `part` of the shorter side."""
    # The same parity as the picture, so it sits on whole pixels.
    side = round(min(w, h) * part)
    side -= (min(w, h) - side) % 2
    logo = icon(side)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.alpha_composite(logo, ((w - side) // 2, (h - side) // 2))
    return out


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)


n = 0
for name, (w, h), part in [("StoreLogo", (50, 50), 0.96), ("Square44x44Logo", (44, 44), 0.96), ("Square150x150Logo", (150, 150), 0.62), ("Wide310x150Logo", (310, 150), 0.62)]:
    for scale in (100, 125, 150, 200, 400):
        img = fit(round(w * scale / 100 + 0.001), round(h * scale / 100 + 0.001), part)
        save(img, OUT / f"{name}.scale-{scale}.png")
        n += 1
    # Used when there is no resource index (see build.mjs).
    save(fit(w * 2, h * 2, part), OUT / f"{name}.png")
    n += 1
for px in (16, 20, 24, 30, 32, 36, 40, 44, 48, 60, 64, 72, 80, 96, 256):
    img = fit(px, px, 1)
    for theme in ("", "_altform-unplated", "_altform-lightunplated"):
        save(img, OUT / f"Square44x44Logo.targetsize-{px}{theme}.png")
        n += 1
save(fit(300, 300, 0.86), LISTING / "app-tile-300.png")
print(f"assets: {n} package pictures, 1 for the listing")

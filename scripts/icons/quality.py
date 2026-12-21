#!/usr/bin/env python3
"""Looks at every icon small and very large, and flags what is not clean.

    uv run --with resvg-py --with pillow --with numpy --with scipy --with svgpathtools scripts/icons/quality.py [--out <folder>]

Each app/src/icons/*.svg is drawn at 16 px and at 2048 px (85 times its grid):
  seam    a gap or slit thinner than 0.09 units that runs further than 0.5
          units: a hairline between shapes that should touch
  speck   a separate piece smaller than 0.12 square units
  kink    two pieces of a curve that meet at 3 to 25 degrees (meant to be
          smooth) and stray over 0.012 units from a smooth line: half a pixel
          when the icon is 1000 px large
  faint   at 16 px no pixel reaches 45 % ink: it would look washed out
  edge    ink within 0.4 units of the grid's border: it could be cut off
Accepted findings, with the reason, are in quality-accepted.json. Writes a page
of the flagged ones, 8 times enlarged, when --out is given. Exit 1 if anything
new is found.
"""
import io
import json
import re
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import resvg_py
from PIL import Image
from scipy import ndimage
from svgpathtools import parse_path

ROOT = Path(__file__).resolve().parents[2]
BIG = 2048
UNIT = BIG / 24


def ink(svg: str, px: int) -> np.ndarray:
    png = bytes(resvg_py.svg_to_bytes(svg_string=svg.replace("currentColor", "#000"), width=px, height=px))
    return np.asarray(Image.open(io.BytesIO(png)).convert("RGBA"))[:, :, 3]


def disc(r: int) -> np.ndarray:
    y, x = np.ogrid[-r : r + 1, -r : r + 1]
    return x * x + y * y <= r * r


def seams(a: np.ndarray) -> list[str]:
    """What closing by a hair fills, if it is long: concave corners stay small."""
    solid = a > 127
    r = int(round(0.045 * UNIT))
    pad = np.pad(solid, r + 2)
    out = ndimage.distance_transform_edt(~pad) <= r
    closed = ndimage.distance_transform_edt(out) > r
    filled = closed & ~pad
    lab, n = ndimage.label(filled, structure=np.ones((3, 3)))
    found = []
    for box in ndimage.find_objects(lab):
        h, w = (s.stop - s.start for s in box)
        if max(h, w) > 0.5 * UNIT:
            y, x = ((s.start + s.stop) / 2 / UNIT for s in box)
            found.append(f"seam at {x:.1f},{y:.1f}, {max(h, w) / UNIT:.2f} long")
    return found


def specks(a: np.ndarray) -> list[str]:
    lab, n = ndimage.label(a > 127)
    sizes = ndimage.sum_labels(np.ones_like(lab), lab, range(1, n + 1)) / UNIT**2
    return [f"speck of {s:.3f}" for s in sizes if s < 0.12]


def kinks(svg: str) -> list[str]:
    found = []
    for d in re.findall(r'\sd="([^"]+)"', svg):
        for sub in parse_path(d).continuous_subpaths():
            segs = [s for s in sub if s.length() > 0.02]
            pairs = list(zip(segs, segs[1:]))
            if sub.isclosed() and len(segs) > 1:
                pairs.append((segs[-1], segs[0]))
            for p, q in pairs:
                # Only where a curve is involved: two lines may meet as they like.
                if type(p).__name__ == type(q).__name__ == "Line":
                    continue
                try:
                    t = np.degrees(abs(np.angle(q.unit_tangent(0) / p.unit_tangent(1))))
                except Exception:
                    continue
                stray = min(p.length(), q.length()) * np.sin(np.radians(t)) / 4
                if 3 < t < 25 and stray > 0.012:
                    found.append(f"kink of {t:.0f} degrees ({stray:.3f} off) at {q.start.real:.2f},{q.start.imag:.2f}")
    return found


def look(svg: str) -> list[str]:
    big, small = ink(svg, BIG), ink(svg, 16)
    out = seams(big) + specks(big) + kinks(svg)
    if small.max() < 0.45 * 255:
        out.append(f"faint at 16 px ({small.max() / 2.55:.0f} %)")
    m = int(0.4 * UNIT)
    if (big[:m] > 127).any() or (big[-m:] > 127).any() or (big[:, :m] > 127).any() or (big[:, -m:] > 127).any():
        out.append("edge: ink at the border")
    return out


def selftest() -> None:
    """The check must see what it is for: a hairline, a speck, a bent joint."""
    head = '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24">'
    cases = {
        "seam": '<path d="M4 4h16v8H4z"/><path d="M4 12.05h16V20H4z"/>',
        "speck": '<path d="M4 4h16v8H4z"/><path d="M12 16h.2v.2H12z"/>',
        "kink": '<path d="M4 4h10C17 4.3 20 7 20 10v10H4z"/>',
        "edge": '<path d="M0 4h16v8H0z"/>',
    }
    for what, shape in cases.items():
        assert any(b.startswith(what) for b in look(f"{head}{shape}</svg>")), f"the check does not see a {what}"
    assert not look(f'{head}<path d="M4 4h16v8H4z"/><path d="M4 11.9h16V20H4z"/></svg>'), "overlapping shapes are fine"


def main() -> int:
    selftest()
    accepted = json.loads((Path(__file__).parent / "quality-accepted.json").read_text("utf8"))["accepted"]
    files = sorted((ROOT / "app/src/icons").glob("*.svg")) + sorted((ROOT / "app/src/icons/own").glob("*.svg"))
    new, cards = 0, []
    with Pool() as pool:
        seen = pool.map(look, [f.read_text("utf8") for f in files])
    for f, bad in zip(files, seen):
        svg = f.read_text("utf8")
        if not bad:
            continue
        ok = accepted.get(f.stem)
        # An accepted icon may not get worse: the count is written down too.
        if ok and len(bad) <= ok["most"]:
            continue
        new += 1
        print(f"  {f.stem}: {'; '.join(bad)}")
        cards.append(f"<figure>{svg.replace('<svg ', '<svg width=192 height=192 ', 1)}<figcaption>{f.stem}: {'<br>'.join(bad)}</figcaption></figure>")
    if "--out" in sys.argv and cards:
        out = Path(sys.argv[sys.argv.index("--out") + 1])
        out.mkdir(parents=True, exist_ok=True)
        (out / "quality.html").write_text("<!doctype html><meta charset=utf-8><style>body{font:13px sans-serif;display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;width:210px}</style>" + "".join(cards), "utf8")
    print(f"icon quality: {len(files)} icons at 16 and {BIG} px, {len(accepted)} looked at by eye and accepted: {'FAIL, ' + str(new) + ' flagged' if new else 'PASS'}")
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())

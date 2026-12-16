"""Generate UI System's original vector wallpapers (deterministic).

    python3 scripts/brand/make_wallpapers.py  ->  themes/<pack>/wallpaper.svg

Pure SVG: gradients, curves and blur filters, drawn from code. They are
inspired only by a general mood (warm folds, dark ribbons, light streaks); no
existing wallpaper is traced or copied.
"""
import math, pathlib, random

ROOT = pathlib.Path(__file__).resolve().parents[2] / "themes"
W, H = 3840, 2160


def header(defs, body, bg):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" preserveAspectRatio="xMidYMid slice">
<defs>{defs}</defs>
<rect width="{W}" height="{H}" fill="{bg}"/>
{body}
</svg>
'''


def dune():
    # Layered folds sweeping from the top-left down to the bottom-right.
    palette = [
        ("#3b2c22", "#6b5240"), ("#8a6b4f", "#c9a77f"), ("#e8d6b8", "#f6eee0"),
        ("#b9a99a", "#ddd2c6"), ("#7d7890", "#a7a2b8"), ("#5b5f73", "#8b8fa3"),
        ("#cfd3dc", "#eef0f4"), ("#9aa0b0", "#c4c8d2"),
    ]
    defs = ['<filter id="shadow" filterUnits="userSpaceOnUse" x="-600" y="-600" width="5040" height="3360"><feGaussianBlur stdDeviation="38"/></filter>',
            '<filter id="glow" filterUnits="userSpaceOnUse" x="-600" y="-600" width="5040" height="3360"><feGaussianBlur stdDeviation="2.2"/></filter>',
            '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a1f18"/><stop offset="1" stop-color="#6d6a78"/></linearGradient>']
    body = []
    n = len(palette)
    for i, (c0, c1) in enumerate(palette):
        t = i / (n - 1)
        # Each fold edge: an S-curve from the top edge to the bottom edge.
        x0 = -400 + t * 3600
        x1 = x0 + 900 + 500 * math.sin(i * 1.3)
        x2 = x0 + 200 - 600 * math.cos(i * 0.9)
        x3 = x0 + 1500 + 300 * math.sin(i * 0.7)
        edge = f"M{x0:.0f},-60 C{x1:.0f},{H*0.28:.0f} {x2:.0f},{H*0.62:.0f} {x3:.0f},{H+60}"
        region = edge + f" L{W+200},{H+60} L{W+200},-60 Z"
        gid = f"g{i}"
        defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="{c1}"/><stop offset="0.55" stop-color="{c0}"/><stop offset="1" stop-color="{c1}" stop-opacity="0.92"/></linearGradient>')
        body.append(f'<path d="{region}" fill="#000" opacity="0.35" filter="url(#shadow)" transform="translate(-30,10)"/>')
        body.append(f'<path d="{region}" fill="url(#{gid})"/>')
        body.append(f'<path d="{edge}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="5" filter="url(#glow)"/>')
    return header("".join(defs), "\n".join(body), "url(#bg)")


def graphite():
    # Wide metallic ribbons looping across a near-black field.
    defs = ['<linearGradient id="metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2f2f2"/><stop offset="0.18" stop-color="#9a9a9a"/><stop offset="0.5" stop-color="#2a2a2a"/><stop offset="0.82" stop-color="#8c8c8c"/><stop offset="1" stop-color="#e6e6e6"/></linearGradient>',
            '<filter id="soft" filterUnits="userSpaceOnUse" x="-600" y="-600" width="5040" height="3360"><feGaussianBlur stdDeviation="16"/></filter>',
            '<filter id="halo" filterUnits="userSpaceOnUse" x="-600" y="-600" width="5040" height="3360"><feGaussianBlur stdDeviation="70"/></filter>',
            '<radialGradient id="vig" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.75"/></radialGradient>']
    paths = [
        "M-300,1500 H900 C1200,1500 1300,1300 1300,1050 V700 C1300,450 1450,320 1700,320 H2350 C2600,320 2750,450 2750,700 V1350 C2750,1600 2900,1750 3150,1750 H4200",
        "M-300,620 H420 C680,620 800,760 800,1000 V1900 C800,2150 950,2300 1200,2300",
        "M3000,-200 V380 C3000,620 3150,760 3400,760 H4200",
    ]
    body = []
    for p in paths:
        body.append(f'<path d="{p}" fill="none" stroke="#9a9a9a" stroke-opacity="0.35" stroke-width="300" filter="url(#halo)"/>')
        body.append(f'<path d="{p}" fill="none" stroke="#0b0b0b" stroke-width="300" stroke-linecap="round" stroke-linejoin="round"/>')
        body.append(f'<path d="{p}" fill="none" stroke="#bdbdbd" stroke-width="240" stroke-linecap="round" stroke-linejoin="round" filter="url(#soft)" opacity="0.85"/>')
        body.append(f'<path d="{p}" fill="none" stroke="#1d1d1f" stroke-width="150" stroke-linecap="round" stroke-linejoin="round" filter="url(#soft)"/>')
        body.append(f'<path d="{p}" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="10" stroke-linecap="round" filter="url(#soft)"/>')
    body.append(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
    return header("".join(defs), "\n".join(body), "#050506")


def frost():
    # Vertical light streaks over a deep blue-black field.
    rnd = random.Random(1603)
    defs = ['<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1422"/><stop offset="0.6" stop-color="#05070c"/><stop offset="1" stop-color="#0a0f18"/></linearGradient>',
            '<linearGradient id="streak" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dbe8ff" stop-opacity="0"/><stop offset="0.35" stop-color="#e8f0ff" stop-opacity="0.95"/><stop offset="0.8" stop-color="#9bb8e8" stop-opacity="0.5"/><stop offset="1" stop-color="#9bb8e8" stop-opacity="0"/></linearGradient>',
            '<filter id="b1" filterUnits="userSpaceOnUse" x="-600" y="-600" width="5040" height="3360"><feGaussianBlur stdDeviation="3"/></filter>',
            '<filter id="b2" filterUnits="userSpaceOnUse" x="-600" y="-600" width="5040" height="3360"><feGaussianBlur stdDeviation="14"/></filter>',
            '<radialGradient id="band" cx="0.55" cy="0.5" r="0.6"><stop offset="0" stop-color="#6f8fd8" stop-opacity="0.22"/><stop offset="1" stop-color="#6f8fd8" stop-opacity="0"/></radialGradient>']
    body = [f'<rect width="{W}" height="{H}" fill="url(#band)"/>']
    for cluster in range(4):
        cx = 500 + cluster * 950 + rnd.uniform(-150, 150)
        top = rnd.uniform(-200, 500)
        for _ in range(70):
            x = cx + rnd.gauss(0, 240)
            w = rnd.choice([3, 4, 6, 8, 12, 18, 26])
            y = top + rnd.uniform(-150, 250)
            h = rnd.uniform(900, 2000)
            o = rnd.uniform(0.12, 0.75)
            f = "b1" if w < 10 else "b2"
            body.append(f'<rect x="{x:.0f}" y="{y:.0f}" width="{w}" height="{h:.0f}" rx="{w/2}" fill="url(#streak)" opacity="{o:.2f}" filter="url(#{f})"/>')
    return header("".join(defs), "\n".join(body), "url(#bg)")


for pack, fn in (("mac-classic", dune), ("island", graphite), ("minimal", frost)):
    d = ROOT / pack
    d.mkdir(parents=True, exist_ok=True)
    (d / "wallpaper.svg").write_text(fn())
    print("wrote", d / "wallpaper.svg")

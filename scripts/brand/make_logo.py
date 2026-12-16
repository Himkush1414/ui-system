"""Generate UI System's brand SVGs (pure vector, no fonts, no third-party art).

    python3 scripts/brand/make_logo.py  ->  assets/brand/*.svg
"""
import math, pathlib

OUT = pathlib.Path(__file__).resolve().parents[2] / "assets" / "brand"

def squircle(cx, cy, r, n=5.0, steps=256):
    """Superellipse |x|^n + |y|^n = r^n as an SVG path (smooth, no corner seams)."""
    pts = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        c, s = math.cos(t), math.sin(t)
        x = cx + r * math.copysign(abs(c) ** (2 / n), c)
        y = cy + r * math.copysign(abs(s) ** (2 / n), s)
        pts.append(f"{x:.2f},{y:.2f}")
    return "M" + " L".join(pts) + " Z"

def logo():
    tile = squircle(512, 512, 448)
    # "U" and "I" as round-capped strokes, optically centred on 512.
    sw = 116
    u = "M300 318 V540 A146 146 0 0 0 592 540 V318"
    i = "M728 318 V706"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <title>UI System</title>
  <defs>
    <linearGradient id="bg" x1="0.12" y1="0.05" x2="0.88" y2="0.98">
      <stop offset="0" stop-color="#8A6CFF"/>
      <stop offset="0.48" stop-color="#2F7BFF"/>
      <stop offset="1" stop-color="#2FD2FF"/>
    </linearGradient>
    <radialGradient id="gloss" cx="0.5" cy="0.0" r="0.75">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.42"/>
      <stop offset="0.6" stop-color="#FFFFFF" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.55"/>
      <stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.08"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.18"/>
    </linearGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="14"/>
      <feOffset dy="16" result="b"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.28"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <path d="{tile}" fill="url(#bg)"/>
  <path d="{tile}" fill="url(#gloss)"/>
  <path d="{tile}" fill="none" stroke="url(#rim)" stroke-width="6"/>
  <g filter="url(#soft)" fill="none" stroke="#FFFFFF" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">
    <path d="{u}"/>
    <path d="{i}"/>
  </g>
</svg>
'''

def glyph():
    # Four rounded squares, 2x2: the top-bar "Start" glyph. Inherits text colour.
    sq = lambda x, y: f'<rect x="{x}" y="{y}" width="7" height="7" rx="2.2"/>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" width="18" height="18" fill="currentColor">
  <title>UI System</title>
  {sq(1.5,1.5)}{sq(9.5,1.5)}{sq(1.5,9.5)}{sq(9.5,9.5)}
</svg>
'''

def mono():
    # Single-colour logo for small sizes and the About screen watermark.
    tile = squircle(512, 512, 448)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <title>UI System</title>
  <path d="{tile}" fill="currentColor"/>
  <g fill="none" stroke="#FFFFFF" stroke-width="116" stroke-linecap="round">
    <path d="M300 318 V540 A146 146 0 0 0 592 540 V318"/><path d="M728 318 V706"/>
  </g>
</svg>
'''

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "ui-logo.svg").write_text(logo())
(OUT / "ui-glyph.svg").write_text(glyph())
(OUT / "ui-logo-mono.svg").write_text(mono())
print("wrote", *sorted(p.name for p in OUT.glob("*.svg")))

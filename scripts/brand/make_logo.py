"""Generate UI's brand SVGs (pure vector, no fonts, no third-party art).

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

# The "aurora pane" mark (Dec 2026): a frosted glass pane on an aurora tile,
# a white glass U, a warm amber I and a small spark. Plain geometry only.
U_PATH = "M318 338 V540 A132 132 0 0 0 582 540 V338"
I_PATH = "M708 338 V672"
STROKE = 112

def spark(cx, cy, r):
    """Four-point star: concave sides, round enough to stay soft when small."""
    k = r * 0.22
    return (f"M{cx} {cy - r} Q{cx + k} {cy - k} {cx + r} {cy} Q{cx + k} {cy + k} {cx} {cy + r} "
            f"Q{cx - k} {cy + k} {cx - r} {cy} Q{cx - k} {cy - k} {cx} {cy - r} Z")

def defs(prefix=""):
    p = prefix
    return f'''    <linearGradient id="{p}bg" x1="0.08" y1="0.02" x2="0.92" y2="0.98">
      <stop offset="0" stop-color="#5A2DFF"/>
      <stop offset="0.52" stop-color="#2167FF"/>
      <stop offset="1" stop-color="#14D3E6"/>
    </linearGradient>
    <radialGradient id="{p}glow" cx="0.08" cy="0.98" r="0.72">
      <stop offset="0" stop-color="#FF4FC6" stop-opacity="0.62"/>
      <stop offset="1" stop-color="#FF4FC6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="{p}gloss" cx="0.5" cy="-0.05" r="0.8">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.38"/>
      <stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="{p}rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.6"/>
      <stop offset="0.45" stop-color="#FFFFFF" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.22"/>
    </linearGradient>
    <linearGradient id="{p}pane" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="{p}u" gradientUnits="userSpaceOnUse" x1="0" y1="282" x2="0" y2="728">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="#DCE6FF"/>
    </linearGradient>
    <!-- The I is a vertical line: its box has no width, so its gradient
         must be in user space or nothing is painted. -->
    <linearGradient id="{p}i" gradientUnits="userSpaceOnUse" x1="0" y1="282" x2="0" y2="728">
      <stop offset="0" stop-color="#FFE47A"/>
      <stop offset="1" stop-color="#FF8048"/>
    </linearGradient>
    <filter id="{p}soft" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="16"/>
      <feOffset dy="18" result="b"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.30"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="{p}shine" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="10" result="g"/>
      <feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>'''

def mark(prefix=""):
    """The tile and everything on it (no <svg> wrapper), in a 1024 box."""
    p = prefix
    tile = squircle(512, 512, 448)
    return f'''  <path d="{tile}" fill="url(#{p}bg)"/>
  <path d="{tile}" fill="url(#{p}glow)"/>
  <path d="{tile}" fill="url(#{p}gloss)"/>
  <rect x="206" y="232" width="612" height="560" rx="148" fill="url(#{p}pane)" stroke="#FFFFFF" stroke-opacity="0.38" stroke-width="5"/>
  <path d="M290 238 H734" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>
  <g filter="url(#{p}soft)" fill="none" stroke-width="{STROKE}" stroke-linecap="round" stroke-linejoin="round">
    <path d="{U_PATH}" stroke="url(#{p}u)"/>
    <path d="{I_PATH}" stroke="url(#{p}i)"/>
  </g>
  <path d="{spark(792, 244, 66)}" fill="#FFFFFF" filter="url(#{p}shine)"/>
  <path d="{tile}" fill="none" stroke="url(#{p}rim)" stroke-width="6"/>'''

def logo():
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <title>UI</title>
  <defs>
{defs()}
  </defs>
{mark()}
</svg>
'''

def banner(light=False):
    """README banner, 1280 x 400: the mark, the name and one line. `light`:
    for GitHub's light theme (pale card, dark letters)."""
    bg0, bg1, ink, k = ("#F6F8FF", "#E6ECFF", "#141A3C", 0.45) if light else ("#0C0F2E", "#17205A", "#FFFFFF", 1.0)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 400" width="1280" height="400">
  <title>UI - System</title>
  <defs>
{defs("m")}
    <linearGradient id="night" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg0}"/>
      <stop offset="1" stop-color="{bg1}"/>
    </linearGradient>
    <radialGradient id="a1" cx="0.18" cy="0.2" r="0.5"><stop offset="0" stop-color="#5A2DFF" stop-opacity="{0.55 * k:.3g}"/><stop offset="1" stop-color="#5A2DFF" stop-opacity="0"/></radialGradient>
    <radialGradient id="a2" cx="0.85" cy="0.9" r="0.55"><stop offset="0" stop-color="#14D3E6" stop-opacity="{0.35 * k:.3g}"/><stop offset="1" stop-color="#14D3E6" stop-opacity="0"/></radialGradient>
    <radialGradient id="a3" cx="0.55" cy="1.0" r="0.45"><stop offset="0" stop-color="#FF4FC6" stop-opacity="{0.28 * k:.3g}"/><stop offset="1" stop-color="#FF4FC6" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1280" height="400" rx="28" fill="url(#night)"/>
  <rect width="1280" height="400" rx="28" fill="url(#a1)"/>
  <rect width="1280" height="400" rx="28" fill="url(#a2)"/>
  <rect width="1280" height="400" rx="28" fill="url(#a3)"/>
  <g transform="translate(96 72) scale(0.25)">
{mark("m")}
  </g>
  <g fill="none" stroke-linecap="round" stroke-width="44" transform="translate(410 96)">
    <path d="M0 0 V92 A56 56 0 0 0 112 92 V0" stroke="{ink}"/>
    <path d="M172 0 V148" stroke="#FFB45E"/>
  </g>
  <text x="650" y="244" font-family="Inter, 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif" font-size="58" font-weight="600" fill="{ink}" fill-opacity="0.92">System</text>
  <text x="412" y="330" font-family="Inter, 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif" font-size="27" fill="{ink}" fill-opacity="0.72">A Mac-inspired desktop for Windows, one module at a time.</text>
</svg>
'''

def glyph():
    # Four rounded squares, 2x2: the top-bar "Start" glyph. Inherits text colour.
    sq = lambda x, y: f'<rect x="{x}" y="{y}" width="7" height="7" rx="2.2"/>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" width="18" height="18" fill="currentColor">
  <title>UI</title>
  {sq(1.5,1.5)}{sq(9.5,1.5)}{sq(1.5,9.5)}{sq(9.5,9.5)}
</svg>
'''

def mono():
    # Single-colour logo for small sizes and the About screen watermark.
    tile = squircle(512, 512, 448)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <title>UI</title>
  <path d="{tile}" fill="currentColor"/>
  <g fill="none" stroke="#FFFFFF" stroke-width="{STROKE}" stroke-linecap="round">
    <path d="{U_PATH}"/><path d="{I_PATH}"/>
  </g>
</svg>
'''

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "ui-logo.svg").write_text(logo())
(OUT / "ui-glyph.svg").write_text(glyph())
(OUT / "ui-logo-mono.svg").write_text(mono())
(OUT / "readme-banner.svg").write_text(banner())
(OUT / "readme-banner-light.svg").write_text(banner(light=True))
print("wrote", *sorted(p.name for p in OUT.glob("*.svg")))

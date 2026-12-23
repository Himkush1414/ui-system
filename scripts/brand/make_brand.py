"""Every picture of the logo in the app. Run:

    uv run --with pillow --with resvg-py python scripts/brand/make_brand.py

The owner's picture stays out of the repository (reference/logo/). When it is
there, its tile is cut out along its own rim, never stretched or redrawn, into
assets/brand/logo-master.png. Everything else is made from that file, so the
script also runs without the original.

Below 64 px the picture's words and fine waves run together. Those sizes use a
small drawing of the same tile, notch, waves and light (`drawing`).

The README header and the social preview are not made here: they still show the
earlier logo (assets/brand/previous/ribbon/, with the script that made them).
"""
import io, pathlib

import resvg_py
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "brand"
ICONS = ROOT / "app" / "src-tauri" / "icons"
ORIGINAL = ROOT / "reference" / "logo" / "dream-ui-original.png"
MASTER = OUT / "logo-master.png"
"""The largest size, in px, that uses the small drawing."""
SMALL = 63


def cut():
    """The tile out of its black surround: 1112 x 1104 px, centred on a square."""
    side, (x, y), (w, h), r, k = 1112, (71, 72), (1112, 1104), 225, 4
    t = Image.open(ORIGINAL).convert("RGB").crop((x, y, x + w, y + h))
    m = Image.new("L", (w * k, h * k))
    # One pixel inside the rim, so nothing of the surround is left on a light page.
    ImageDraw.Draw(m).rounded_rectangle([k, k, (w - 1) * k - 1, (h - 1) * k - 1], r * k, fill=255)
    o = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    o.paste(t, (0, (side - h) // 2), m.resize((w, h), Image.LANCZOS))
    return shrink(o, 1024)


def shrink(im, n):
    """Resized premultiplied: no dark or light fringe at the corners."""
    return im.convert("RGBa").resize((n, n), Image.LANCZOS).convert("RGBA")


def drawing(n):
    """The small drawing for an icon of `n` px: the notch and the rim sit on whole pixels."""
    k=n/64
    px=lambda v:max(1,round(v*k))/k        
    nx=(round(19*k)/k); nh=px(9 if n<=20 else 8)
    r=14.2; s=3 if n>=24 else 2.2
    line=max(1.0/k,1.6)
    crest=lambda d,o:f'<path d="{d}" fill="none" stroke="url(#c)" stroke-width="{line:.2f}" stroke-opacity="{o}"/>'
    a="M-2 33C10 23 22 24 34 33S52 41 66 28"
    b="M-2 42C12 32 24 36 36 45S56 50 66 40"
    c="M-2 56C14 45 26 48 40 55S58 60 66 55"
    if n<=20: a,b="M-2 37C12 25 24 30 36 41S54 47 66 33","M-2 52C14 42 28 47 42 56S58 60 66 54"
    f=lambda d,g:f'<path d="{d}V66H-2Z" fill="url(#{g})"/>'
    waves=[(a,"w1",.95),(b,"w2",.9 if n>20 else .55)]+([(c,"w3",.75)] if n>=24 else [])
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="{n}" height="{n}">
<defs>
<linearGradient id="s" x1=".35" y1="0" x2=".75" y2="1"><stop offset="0" stop-color="#0a1c38"/><stop offset=".3" stop-color="#2c4a78"/><stop offset=".6" stop-color="#b4c8e8"/></linearGradient>
<linearGradient id="c"><stop offset="0" stop-color="#5f8fd6"/><stop offset=".6" stop-color="#e2edff"/><stop offset="1" stop-color="#a9c6f2"/></linearGradient>
<linearGradient id="w1" x2=".6" y2="1"><stop offset="0" stop-color="#0f2850"/><stop offset=".75" stop-color="#4a6fa8"/></linearGradient>
<linearGradient id="w2" x2=".5" y2="1"><stop offset="0" stop-color="#06152f"/><stop offset="1" stop-color="#274a7f"/></linearGradient>
<linearGradient id="w3" x2=".5" y2="1"><stop offset="0" stop-color="#020917"/><stop offset="1" stop-color="#0d2549"/></linearGradient>
<linearGradient id="r" x2="1" y2="1"><stop offset="0" stop-color="#7ea4dd"/><stop offset=".5" stop-color="#dfeaff"/><stop offset="1" stop-color="#5b86c6"/></linearGradient>
<clipPath id="t"><rect width="64" height="64" rx="{r}"/></clipPath></defs>
<g clip-path="url(#t)"><rect width="64" height="64" fill="url(#s)"/>{"".join(f(d,g)+crest(d,o) for d,g,o in waves)}</g>
<rect x="{.5/k}" y="{.5/k}" width="{64-1/k}" height="{64-1/k}" rx="{r-.5/k}" fill="none" stroke="url(#r)" stroke-width="{1/k:.2f}" stroke-opacity=".62"/>
<g clip-path="url(#t)"><path d="M{nx-s} 0Q{nx} 0 {nx} {s}V{nh-3.2}Q{nx} {nh} {nx+3.2} {nh}H{64-nx-3.2}Q{64-nx} {nh} {64-nx} {nh-3.2}V{s}Q{64-nx} 0 {64-nx+s} 0Z" fill="#01040c"/></g>
</svg>'''


def drawn(n, at=None):
    """The small drawing for `n` px, painted at `at` px."""
    return Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=drawing(n), width=at or n, height=at or n)))).convert("RGBA")


def icon(n):
    return drawn(n) if n <= SMALL else shrink(Image.open(MASTER).convert("RGBA"), n)


def main():
    if ORIGINAL.exists():
        cut().save(MASTER, optimize=True)
    icon(512).save(OUT / "logo.png", optimize=True)
    (OUT / "logo-small.svg").write_text(drawing(48) + "\n")

    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    pics = [icon(n) for n in sizes]
    for path in (ICONS / "icon.ico", OUT / "installer.ico"):
        pics[-1].save(path, format="ICO", sizes=[(n, n) for n in sizes], append_images=pics[:-1])
    icon(32).save(ICONS / "32x32.png")
    icon(128).save(ICONS / "128x128.png")
    icon(256).save(ICONS / "128x128@2x.png")
    icon(512).save(ICONS / "icon.png", optimize=True)
    # Windows shows it at 16 to 32 px: twice 16, so it halves cleanly.
    drawn(16, 32).save(ICONS / "tray.png")
    print("brand:", len(sizes), "sizes in the icon,", "cut from the original" if ORIGINAL.exists() else "from the master")


if __name__ == "__main__":
    main()

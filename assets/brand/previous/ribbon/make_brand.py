"""Every brand picture, made from assets/brand/logo-original.png (the owner's
logo, never redrawn). Run:

    uv run --with pillow --with numpy --with scikit-image --with fonttools --with brotli python scripts/brand/make_brand.py

Writes assets/brand/* and app/src-tauri/icons/*. The original already has an
alpha channel; the cut only removes its faint noise and the hidden glow colour
under transparent pixels, trims the empty border and centres the mark.
"""
import base64, io, json, pathlib

import numpy as np
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from skimage import measure

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "brand"
ICONS = ROOT / "app" / "src-tauri" / "icons"
NAME = json.loads((ROOT / "app/src-tauri/tauri.conf.json").read_text())["productName"]
TAGLINE = "Your desktop, one module at a time."


def cut():
    """The mark alone, trimmed, straight alpha, clean edges."""
    a = np.array(Image.open(OUT / "logo-original.png").convert("RGBA")).astype(np.float32)
    alpha = np.clip((a[..., 3] - 10) / (246 - 10), 0, 1)
    # Specks outside the two letters: keep the two largest shapes only.
    lab = measure.label(alpha > 0.5)
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    keep = np.isin(lab, np.argsort(sizes)[-2:])
    near = np.array(Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    alpha = np.where(near, alpha, 0)
    a[..., 3] = alpha * 255
    a[alpha == 0] = 0
    im = Image.fromarray(a.round().astype(np.uint8), "RGBA")
    return im.crop(im.getbbox())


def fit(mark, w, h, pad):
    """The mark centred in w x h with `pad` (a share of the smaller side)."""
    m = min(w, h) * pad
    k = min((w - 2 * m) / mark.width, (h - 2 * m) / mark.height)
    # Resize premultiplied, so no dark or light fringe appears.
    s = mark.convert("RGBa").resize((max(1, round(mark.width * k)), max(1, round(mark.height * k))), Image.LANCZOS).convert("RGBA")
    o = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    o.paste(s, ((w - s.width) // 2, (h - s.height) // 2))
    return o


def lifted(mark, floor):
    """The same mark with its darkest navy lifted to `floor` (0-255 blue
    level), so it reads at 16 px on a dark taskbar as well as on a light one."""
    a = np.array(mark).astype(np.float32)
    rgb = a[..., :3]
    lum = rgb.max(axis=2, keepdims=True)
    t = np.clip((floor - lum) / floor, 0, 1)
    tint = np.array([24, 116, 255], np.float32)
    a[..., :3] = rgb * (1 - t) + tint * (floor / 255) * t + (1 - t) * 0
    a[..., :3] = np.clip(a[..., :3] * 1.06, 0, 255)
    return Image.fromarray(a.round().astype(np.uint8), "RGBA")


def tile(mark, n):
    """The mark on a dark rounded tile (installer, social cards)."""
    big = 4 * n if n <= 256 else 2 * n
    y, x = np.mgrid[0:big, 0:big] / (big - 1) * 2 - 1
    r = (np.abs(x) ** 5 + np.abs(y) ** 5) ** 0.2
    mask = Image.fromarray(((np.clip((0.985 - r) * big / 4 + 0.5, 0, 1)) * 255).astype(np.uint8))
    top, bottom = np.array([17, 28, 58], np.float32), np.array([5, 9, 22], np.float32)
    v = ((y + 1) / 2)[..., None]
    glow = np.exp(-(((x + 0.05) / 0.62) ** 2 + ((y + 0.05) / 0.5) ** 2))[..., None]
    rgb = np.clip(top * (1 - v) + bottom * v + glow * np.array([0, 38, 96]), 0, 255)
    t = Image.fromarray(rgb.astype(np.uint8), "RGB").convert("RGBA")
    t.alpha_composite(fit(lifted(mark, 120), big, big, 0.17))
    t.putalpha(ImageChops.multiply(t.split()[3], mask))
    return t.convert("RGBa").resize((n, n), Image.LANCZOS).convert("RGBA")


def silhouette_svg(mark):
    """One-colour version, traced from the cut mark. Returns (svg, IoU)."""
    pad = 2
    a = np.pad(np.array(mark)[..., 3] / 255, pad)
    paths = []
    for c in measure.find_contours(a, 0.5):
        c = measure.approximate_polygon(c, 0.18)
        if len(c) > 3:
            paths.append("M" + "L".join(f"{x - pad + .5:.1f} {y - pad + .5:.1f}" for y, x in c[:-1]) + "Z")
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {mark.width} {mark.height}" fill="currentColor">'
           f'<title>{NAME}</title><path fill-rule="evenodd" d="{"".join(paths)}"/></svg>\n')
    k = 4
    t = Image.new("L", (mark.width * k, mark.height * k))
    for p in paths:
        pts = [tuple(float(v) * k for v in q.split()) for q in p[1:-1].split("L")]
        ImageDraw.Draw(t).polygon(pts, fill=255)
    t = np.array(t.resize(mark.size, Image.BOX)) / 255
    b = np.array(mark)[..., 3] / 255
    return svg, float(np.minimum(t, b).sum() / np.maximum(t, b).sum())


def words(text, size, weight, tracking=0.0):
    """Text as an SVG path in Inter (SIL OFL 1.1), one path per letter, so the
    header needs no font on the reader's side. Returns [(x, path)], width."""
    f = TTFont(next((ROOT / "app/node_modules/@fontsource-variable/inter/files").glob("inter-latin-wght-normal.woff2")))
    f = instantiateVariableFont(f, {"wght": weight})
    gs, cmap, k = f.getGlyphSet(), f.getBestCmap(), size / f["head"].unitsPerEm
    out, x = [], 0.0
    for ch in text:
        g = cmap[ord(ch)]
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        gs[g].draw(TransformPen(pen, (k, 0, 0, -k, x, 0)))
        if pen.getCommands():
            out.append(pen.getCommands())
        x += gs[g].width * k + tracking
    return out, x - tracking


def b64(im, fmt="WEBP", **kw):
    b = io.BytesIO()
    im.save(b, fmt, **kw)
    return base64.b64encode(b.getvalue()).decode()


def header(mark, light, still):
    """README header, 1200 x 400, no background: the mark, the name, one line.
    Motion: a soft glow breathes behind the mark, a line of light sweeps under
    it, the letters rise in. Every element's resting state is the finished
    picture, so a viewer without animation shows it complete."""
    ink, sub, glow = ("#0B1B3F", "#4A5878", 0.34) if light else ("#F4F8FF", "#A9B7D6", 0.55)
    W, H, mw = 1200, 400, 250
    m = mark if light else lifted(mark, 88)
    m2 = m.convert("RGBa").resize((mw * 2, round(m.height * mw * 2 / m.width)), Image.LANCZOS).convert("RGBA")
    mh = mw * m.height / m.width
    title, tw = words(NAME, 92, 700, -2.4)
    line, lw = words(TAGLINE, 25, 450, 0.1)
    letters = "".join(f'<path class="l" style="animation-delay:{0.25 + i * 0.06:.2f}s" d="{d}"/>' for i, d in enumerate(title))
    css = "" if still else """
    @keyframes breathe { 0%,100% { opacity:.55; transform:scale(.94) } 50% { opacity:1; transform:scale(1.05) } }
    @keyframes rise { from { opacity:0; transform:translateY(16px) } to { opacity:1; transform:none } }
    @keyframes fade { from { opacity:0 } to { opacity:1 } }
    @keyframes sweep { 0% { transform:translateX(-420px); opacity:0 } 12% { opacity:1 } 60% { opacity:1 } 72%,100% { transform:translateX(420px); opacity:0 } }
    .g { animation:breathe 5s ease-in-out infinite; transform-origin:600px 112px }
    .m { animation:fade .9s ease-out both }
    .l { animation:rise .7s cubic-bezier(.2,.8,.2,1) both }
    .t { animation:fade .9s .9s ease-out both }
    .s { animation:sweep 5s 1.2s cubic-bezier(.5,0,.3,1) infinite both }
    @media (prefers-reduced-motion:reduce) { .g,.m,.l,.t,.s { animation:none } }"""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{NAME}">
  <title>{NAME}</title>
  <style>{css}
  </style>
  <defs>
    <radialGradient id="g"><stop offset="0" stop-color="#1597FF" stop-opacity="{glow}"/><stop offset=".55" stop-color="#1160E8" stop-opacity="{glow * 0.32:.2f}"/><stop offset="1" stop-color="#1160E8" stop-opacity="0"/></radialGradient>
    <linearGradient id="s"><stop offset="0" stop-color="#29B6FF" stop-opacity="0"/><stop offset=".5" stop-color="#5CCBFF"/><stop offset="1" stop-color="#29B6FF" stop-opacity="0"/></linearGradient>
    <linearGradient id="b"><stop offset="0" stop-color="#1C7DFF" stop-opacity="0"/><stop offset=".5" stop-color="#1C7DFF" stop-opacity=".45"/><stop offset="1" stop-color="#1C7DFF" stop-opacity="0"/></linearGradient>
    <clipPath id="c"><rect x="390" y="333" width="420" height="4"/></clipPath>
  </defs>
  <ellipse class="g" cx="600" cy="112" rx="300" ry="108" fill="url(#g)"/>
  <image class="m" x="{600 - mw / 2}" y="{112 - mh / 2:.1f}" width="{mw}" height="{mh:.1f}" href="data:image/webp;base64,{b64(m2, quality=88, method=6)}"/>
  <g transform="translate({600 - tw / 2:.1f} 306)" fill="{ink}">{letters}</g>
  <rect x="390" y="334" width="420" height="1.5" fill="url(#b)"/>
  <g clip-path="url(#c)"><rect class="s" x="500" y="333.5" width="200" height="2.5" fill="url(#s)"/></g>
  <g class="t" transform="translate({600 - lw / 2:.1f} 372)" fill="{sub}">{"".join(f'<path d="{d}"/>' for d in line)}</g>
</svg>
'''


def main():
    mark = cut()
    fit(mark, 1024, 1024, 0.06).save(OUT / "logo-master.png", optimize=True)
    fit(mark, 512, 512, 0.02).save(OUT / "logo.png", optimize=True)
    fit(lifted(mark, 96), 512, 512, 0.02).save(OUT / "logo-dark.png", optimize=True)
    tile(mark, 512).save(OUT / "logo-tile.png", optimize=True)
    svg, iou = silhouette_svg(mark)
    (OUT / "logo-mono.svg").write_text(svg)
    print(f"mark {mark.width}x{mark.height}; one-colour trace overlaps the original {iou * 100:.2f} %")

    # App icon: the plain mark, larger and brighter the smaller it gets.
    def app_icon(n):
        return fit(lifted(mark, 150 if n <= 32 else 120 if n <= 64 else 96), n, n, 0.0 if n <= 32 else 0.03)
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    pics = [app_icon(n) for n in sizes]
    pics[-1].save(ICONS / "icon.ico", format="ICO", sizes=[(n, n) for n in sizes], append_images=pics[:-1])
    app_icon(32).save(ICONS / "32x32.png")
    app_icon(128).save(ICONS / "128x128.png")
    app_icon(256).save(ICONS / "128x128@2x.png")
    app_icon(512).save(ICONS / "icon.png", optimize=True)
    fit(lifted(mark, 165), 64, 64, 0.0).save(ICONS / "tray.png")
    inst = [tile(mark, n) for n in sizes]
    inst[-1].save(OUT / "installer.ico", format="ICO", sizes=[(n, n) for n in sizes], append_images=inst[:-1])

    for light in (False, True):
        s = "light" if light else "dark"
        (OUT / f"readme-header-{s}.svg").write_text(header(mark, light, False))
        (OUT / f"readme-header-{s}-still.svg").write_text(header(mark, light, True))

    # Social preview, 1280 x 640.
    y, x = np.mgrid[0:640, 0:1280].astype(np.float32)
    v = (y / 640)[..., None]
    g = np.exp(-(((x - 640) / 430) ** 2 + ((y - 230) / 210) ** 2))[..., None]
    bg = np.array([10, 16, 36]) * (1 - v) + np.array([3, 6, 16]) * v + g * np.array([0, 46, 120])
    rng = np.random.default_rng(1)  # a little noise, so the gradient does not band
    card = Image.fromarray(np.clip(bg + rng.uniform(-0.7, 0.7, bg.shape), 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    m = fit(lifted(mark, 88), 430, 310, 0)
    card.alpha_composite(m, (425, 90))
    for text, size, weight, track, base, fill in ((NAME, 96, 700, -2.6, 510, (244, 248, 255)), (TAGLINE, 30, 450, 0.1, 568, (169, 183, 214))):
        card.alpha_composite(draw_text(text, size, weight, track, 1280, 640, base, fill))
    card.convert("RGB").save(OUT / "social-preview.png", optimize=True)


def draw_text(text, size, weight, track, w, h, base, fill):
    """The same Inter outlines, painted by Pillow at 3x."""
    from PIL import ImageFont
    f = TTFont(next((ROOT / "app/node_modules/@fontsource-variable/inter/files").glob("inter-latin-wght-normal.woff2")))
    f = instantiateVariableFont(f, {"wght": weight})
    f.flavor = None
    b = io.BytesIO()
    f.save(b)
    k = 3
    font = ImageFont.truetype(io.BytesIO(b.getvalue()), size * k)
    total = sum(font.getlength(c) + track * k for c in text) - track * k
    im = Image.new("RGBA", (w * k, h * k), fill + (0,))
    d, x = ImageDraw.Draw(im), (w * k - total) / 2
    for c in text:
        d.text((x, base * k), c, font=font, fill=fill + (255,), anchor="ls")
        x += font.getlength(c) + track * k
    return im.resize((w, h), Image.LANCZOS)


main()

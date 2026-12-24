"""The logo, alive: a small animated picture for the README, the About page and
the start (assets/brand/logo-alive.webp). GitHub runs no shaders, so every
picture of it is made here, ahead of time. The logo itself is only read.

    python3 scripts/readme/living-logo.py [out.webp] [--size 320] [--frames 100]

Three things move, all of them once round in a loop without a seam: the dunes
flow a little, as if behind liquid glass (the notch, the word and the outline
stand still), a soft band of light passes over the glass, and a glint runs
along its edge.
"""
import argparse
import math
import os

import numpy as np
from PIL import Image

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
a = argparse.ArgumentParser()
a.add_argument("out", nargs="?", default=os.path.join(root, "assets", "brand", "logo-alive.webp"))
a.add_argument("--size", type=int, default=320)
a.add_argument("--frames", type=int, default=100)
a.add_argument("--ms", type=int, default=50)
a.add_argument("--quality", type=int, default=84)
o = a.parse_args()

BIG = o.size * 2  # drawn twice as large, then made smaller: no stairs
logo = np.asarray(Image.open(os.path.join(root, "assets", "brand", "logo-master.png")).convert("RGBA").resize((BIG, BIG), Image.LANCZOS), np.float32) / 255
rgb, alpha = logo[..., :3] ** 2.2, logo[..., 3]
v, u = np.mgrid[0:BIG, 0:BIG].astype(np.float32) / (BIG - 1)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# How far inside the rounded square a place is (0 at its edge), in parts of it.
half, r = 0.5, 0.225
qx, qy = np.abs(u - 0.5) - half + r, np.abs(v - 0.5) - half + r
inside = r - np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) - np.minimum(np.maximum(qx, qy), 0)
# Where the glass is liquid: below the word, and not at the edge or the bar.
bar = smooth(0.03, 0.075, np.hypot(np.maximum(np.abs(u - 0.5) - 0.15, 0), v - 0.947))
flow = smooth(0.53, 0.68, v) * smooth(0.0, 0.11, inside) * bar
edge = np.exp(-((inside - 0.008) / 0.011) ** 2)
bright = rgb @ np.array([0.25, 0.6, 0.15], np.float32)
# The cut-out at the top keeps its black.
notch = smooth(0.055, 0.1, v + np.maximum(0, np.abs(u - 0.5) - 0.17))


def sample(x, y):
    x, y = np.clip(x, 0, 1) * (BIG - 1), np.clip(y, 0, 1) * (BIG - 1)
    x0, y0 = np.minimum(x.astype(int), BIG - 2), np.minimum(y.astype(int), BIG - 2)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    return (rgb[y0, x0] * (1 - fx) + rgb[y0, x0 + 1] * fx) * (1 - fy) + (rgb[y0 + 1, x0] * (1 - fx) + rgb[y0 + 1, x0 + 1] * fx) * fy


pictures = []
for i in range(o.frames):
    t = 2 * math.pi * i / o.frames
    dx = 0.011 * (np.sin(7 * v + t) + 0.6 * np.sin(5 * u - 4 * v - t))
    dy = 0.008 * (np.sin(6.2 * u - t) + 0.55 * np.sin(9 * u + 5 * v + t))
    c = sample(u + dx * flow, v + dy * flow)
    # The band of light: over in two thirds of the loop, then a rest.
    way = i / o.frames / 0.66
    if way < 1:
        at = -0.35 + 1.9 * (way * way * (3 - 2 * way))
        band = np.exp(-(((u + 0.42 * v) - at) / 0.13) ** 2) * math.sin(math.pi * way) ** 0.8
        c = c * (1 + (0.55 * band * notch)[..., None]) + (band * notch * (0.004 + 0.09 * bright))[..., None] * np.array([0.42, 0.72, 1.25], np.float32)
    # A glint on the edge, and a fainter one opposite.
    turn = np.arctan2(v - 0.5, u - 0.5)
    near = lambda p: np.exp((np.cos(turn - p) - 1) * 9)
    glint = edge * (near(t - 2.2) + 0.45 * near(t - 2.2 + math.pi))
    c = c + (glint * 0.42)[..., None] * np.array([0.78, 0.9, 1.0], np.float32)
    out = np.dstack([np.clip(c, 0, 1) ** (1 / 2.2), alpha])
    pictures.append(Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA").resize((o.size, o.size), Image.LANCZOS))
os.makedirs(os.path.dirname(os.path.abspath(o.out)), exist_ok=True)
pictures[0].save(o.out, "WEBP", save_all=True, append_images=pictures[1:], duration=o.ms, loop=0, quality=o.quality, method=4, minimize_size=False)
print(f"{os.path.getsize(o.out) / 1024:.0f} KB, {o.frames} pictures, {o.frames * o.ms / 1000:.1f} s")

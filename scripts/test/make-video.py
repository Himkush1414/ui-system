#!/usr/bin/env python3
"""A test video of our own: slow colours and a quiet tone, 1920 x 1080 at 60.

    uv run --with imageio-ffmpeg scripts/test/make-video.py <out.mp4> [seconds]
"""
import subprocess
import sys

import imageio_ffmpeg

out, seconds = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "6"
subprocess.run([
    imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y",
    "-f", "lavfi", "-i", f"gradients=s=1920x1080:r=60:d={seconds}:speed=0.02:c0=0x3a1c71:c1=0xd76d77:c2=0xffaf7b:n=3",
    "-f", "lavfi", "-i", f"sine=220:d={seconds}",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-b:v", "8M", "-c:a", "aac", "-shortest", out,
], check=True)
print("made", out)

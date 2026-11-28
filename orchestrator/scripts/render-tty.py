#!/usr/bin/env python3
"""Render measured asciicast timing and actual terminal output at 2fps. No replacement text."""
import json
import math
import re
import subprocess
import sys
import textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

source, out = Path(sys.argv[1]), Path(sys.argv[2])
events = [json.loads(line) for line in source.read_text().splitlines()][1:]
if not events:
    raise SystemExit("Empty terminal capture")
frames = out.parent / (out.stem + "-frames")
frames.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", 19)
ansi = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
text, position = "", 0
for frame in range(math.ceil(events[-1][0] * 2) + 1):
    timestamp = frame / 2
    while position < len(events) and events[position][0] <= timestamp:
        text += events[position][2]
        position += 1
    clean = ansi.sub("", text).replace("\r", "")
    lines = [part for line in clean.split("\n") for part in (textwrap.wrap(line, 120, replace_whitespace=False) or [""])]
    image = Image.new("RGB", (1600, 1000), "#10141c")
    draw = ImageDraw.Draw(image)
    draw.multiline_text((24, 24), "\n".join(lines[-36:]), font=font, fill="#e8edf3", spacing=6)
    image.save(frames / f"{frame:05d}.png")
image.save(out.with_suffix(".png"))
subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "2", "-i", str(frames / "%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)], check=True)

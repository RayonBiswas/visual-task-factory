"""Small PIL drawing toolkit shared by the families.

Every text label drawn through ``Canvas.text`` records its bounding box, so the
validator can reject an image where labels overlap each other (an ambiguous image
must never reach the dataset).
"""
from __future__ import annotations

import os
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont

# The DejaVu fonts ship inside the package (vtf/fonts, free licence in LICENSE-DejaVu.txt), so every image is
# byte-identical on Linux, Windows and macOS. System folders are only a fallback.
FONT_DIRS = [os.path.join(os.path.dirname(__file__), "fonts"), "/usr/share/fonts/truetype/dejavu", "C:/Windows/Fonts", "/Library/Fonts"]


@lru_cache(maxsize=32)
def font(size: int, bold: bool = False, mono: bool = False):
    names = []
    if mono:
        names += ["DejaVuSansMono-Bold.ttf" if bold else "DejaVuSansMono.ttf", "consola.ttf"]
    names += ["DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", "arialbd.ttf" if bold else "arial.ttf"]
    for d in FONT_DIRS:
        for n in names:
            p = os.path.join(d, n)
            if os.path.exists(p):
                # BASIC layout: identical glyph placement whether or not the optional raqm library is installed
                return ImageFont.truetype(p, size, layout_engine=ImageFont.Layout.BASIC)
    return ImageFont.load_default(size)


class Canvas:
    def __init__(self, w: int, h: int, bg="white", scale: float = 1.0):
        self.w, self.h = int(w), int(h)
        self.img = Image.new("RGB", (self.w, self.h), bg)
        self.d = ImageDraw.Draw(self.img)
        self.labels: list[dict] = []   # {"text", "box": [x0,y0,x1,y1]}
        self.lw = 3

    # -- primitives
    def line(self, pts, fill="black", width=None):
        self.d.line([tuple(map(float, p)) for p in pts], fill=fill, width=width or self.lw, joint="curve")

    def dot(self, x, y, r=5, fill="black"):
        self.d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    def circle(self, x, y, r, outline="black", fill="white", width=None):
        self.d.ellipse([x - r, y - r, x + r, y + r], outline=outline, fill=fill, width=width or self.lw)

    def text(self, x, y, s, size=18, anchor="mm", fill="black", bold=False, record=True, pad=2):
        f = font(size, bold)
        self.d.text((x, y), s, font=f, fill=fill, anchor=anchor)
        box = self.d.textbbox((x, y), s, font=f, anchor=anchor)
        box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]
        if record:
            self.labels.append({"text": s, "box": box})
        return box

    def save(self, path: str):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self.img.save(path, optimize=True)

    def layout(self) -> dict:
        return {"size": [self.w, self.h], "labels": self.labels}


def boxes_overlap(a, b) -> bool:
    return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])


def label_collisions(layout: dict) -> list[tuple[str, str]]:
    labs = layout.get("labels", [])
    out = []
    for i in range(len(labs)):
        for j in range(i + 1, len(labs)):
            if boxes_overlap(labs[i]["box"], labs[j]["box"]):
                out.append((labs[i]["text"], labs[j]["text"]))
    return out


def labels_inside(layout: dict) -> bool:
    w, h = layout["size"]
    return all(l["box"][0] >= 0 and l["box"][1] >= 0 and l["box"][2] <= w and l["box"][3] <= h
               for l in layout.get("labels", []))

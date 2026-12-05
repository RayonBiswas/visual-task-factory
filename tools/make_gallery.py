"""Build docs/gallery.png: one sample task per family with its verified answer."""
import json
import sys
import textwrap
from fractions import Fraction

from PIL import Image, ImageDraw

sys.path.insert(0, ".")
from vtf.render import font  # noqa: E402

PKG = "samples/package-v1"
rows = [json.loads(l) for l in open(f"{PKG}/tasks.jsonl")]
targets = [("resistor", 0.55, 520), ("logic", 0.35, 640), ("netlist", 0.5, 480)]
H = 420
tiles = []
for fam, d, maxw in targets:
    c = [r for r in rows if r["family"] == fam and not r["pair_of"]]
    r = min(c, key=lambda r: abs(r["difficulty"] - d))
    im = Image.open(f"{PKG}/{r['image']}").convert("RGB")
    s = min(H / im.height, maxw / im.width)
    tiles.append((fam, r, im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)))
W = sum(max(t[2].width, 420) for t in tiles) + 40 * 4
out = Image.new("RGB", (W, H + 190), "white")
dr = ImageDraw.Draw(out)
x = 40
for fam, r, im in tiles:
    out.paste(im, (x, 20 + (H - im.height) // 2))
    q = r["question"].replace("Two wires that cross are connected only where a junction dot is drawn. ", "")
    dr.text((x, H + 40), fam.upper(), font=font(20, True), fill="#1a1a1a")
    dr.multiline_text((x, H + 70), textwrap.fill(q, 50), font=font(15), fill="#333")
    a = r["answer"]
    val = f"{float(Fraction(a['value'])):.4g} {a['unit']}" if a["type"] == "number" else str(a["value"])
    dr.text((x, H + 150), f"Verified answer: {val}", font=font(15, True), fill="#0a7a3a")
    x += max(im.width, 420) + 40
out.save("docs/gallery.png", optimize=True)
print(out.size)

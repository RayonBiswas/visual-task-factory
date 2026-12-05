"""Resistor networks (series-parallel) drawn as schematics.

Solver: exact rational arithmetic (fractions.Fraction) over the series/parallel tree,
so equivalent resistance, branch currents and powers are exact, not floating point.
"""
from __future__ import annotations

import copy
import random
from fractions import Fraction

from ..core import Answer, Family, number_answer, register
from ..render import Canvas

E_VALUES = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82, 100, 120, 150, 220, 330, 470]
RW, RH = 130, 96          # resistor cell
PAD = 34                   # parallel rail inset
GAP = 8                    # vertical gap between parallel branches
MARGIN = 80


# ---------------------------------------------------------------- spec helpers

def _resistors(node):
    if node["t"] == "R":
        yield node
    else:
        for c in node["c"]:
            yield from _resistors(c)


def _depth(node):
    return 0 if node["t"] == "R" else 1 + max(_depth(c) for c in node["c"])


def req(node) -> Fraction:
    if node["t"] == "R":
        return Fraction(node["ohm"])
    vals = [req(c) for c in node["c"]]
    if node["t"] == "S":
        return sum(vals, Fraction(0))
    return 1 / sum((1 / v for v in vals), Fraction(0))


def currents(node, i_in: Fraction, out: dict):
    """Fill out[id] = current through each resistor, given current into node."""
    if node["t"] == "R":
        out[node["id"]] = i_in
    elif node["t"] == "S":
        for c in node["c"]:
            currents(c, i_in, out)
    else:
        v = i_in * req(node)
        for c in node["c"]:
            currents(c, v / req(c), out)
    return out


def fmt_ohm(ohm: int, kilo: bool) -> str:
    if kilo and ohm >= 100:
        k = Fraction(ohm, 1000)
        return f"{float(k):g} kΩ"
    return f"{ohm} Ω"


def _text(node, kilo) -> str:
    if node["t"] == "R":
        return f"{node['id']}={fmt_ohm(node['ohm'], kilo)}"
    sep = " in series with " if node["t"] == "S" else " in parallel with "
    return "(" + sep.join(_text(c, kilo) for c in node["c"]) + ")"


# ---------------------------------------------------------------- layout

def measure(node):
    """-> (w, h, mid) where mid is the y of the terminals from the top."""
    if node["t"] == "R":
        return RW, RH, RH / 2
    ms = [measure(c) for c in node["c"]]
    if node["t"] == "S":
        mid = max(m[2] for m in ms)
        below = max(m[1] - m[2] for m in ms)
        return sum(m[0] for m in ms), mid + below, mid
    w = max(m[0] for m in ms) + 2 * PAD
    h = sum(m[1] for m in ms) + GAP * (len(ms) - 1)
    first_mid = ms[0][2]
    last_mid = h - ms[-1][1] + ms[-1][2]
    return w, h, (first_mid + last_mid) / 2


def draw(cv: Canvas, node, x, ytop, W, kilo):
    w, h, mid = measure(node)
    y = ytop + mid
    if node["t"] == "R":
        zz = 64
        x0 = x + (W - zz) / 2
        cv.line([(x, y), (x0, y)])
        pts = [(x0, y)]
        n = 6
        for k in range(n):
            pts.append((x0 + zz * (k + 0.5) / n, y + (-12 if k % 2 == 0 else 12)))
        pts.append((x0 + zz, y))
        cv.line(pts)
        cv.line([(x0 + zz, y), (x + W, y)])
        cv.text(x + W / 2, y - 30, node["id"], size=17, bold=True)
        cv.text(x + W / 2, y + 30, fmt_ohm(node["ohm"], kilo), size=16)
        return
    if node["t"] == "S":
        cx = x
        extra = W - w
        for c in node["c"]:
            cw, ch, cmid = measure(c)
            draw(cv, c, cx, ytop + (mid - cmid), cw, kilo)
            cx += cw
        if extra > 0:
            cv.line([(cx, y), (x + W, y)])
        return
    # parallel
    xl, xr = x + PAD, x + W - PAD
    cv.line([(x, y), (xl, y)])
    cv.line([(xr, y), (x + W, y)])
    cy = ytop
    mids = []
    for c in node["c"]:
        cw, ch, cmid = measure(c)
        draw(cv, c, xl, cy, xr - xl, kilo)
        mids.append(cy + cmid)
        cy += ch + GAP
    cv.line([(xl, mids[0]), (xl, mids[-1])])
    cv.line([(xr, mids[0]), (xr, mids[-1])])
    for my in mids + [y]:
        cv.dot(xl, my)
        cv.dot(xr, my)


# ---------------------------------------------------------------- family

@register
class ResistorNetwork(Family):
    name = "resistor"
    title = "Resistor networks (series/parallel schematics)"

    def sample(self, rng: random.Random, difficulty: float) -> dict:
        n = 2 + round(difficulty * 7) + rng.choice([0, 0, 1])
        counter = iter(range(1, 100))

        def build(k, parent):
            if k == 1:
                return {"t": "R", "id": f"R{next(counter)}", "ohm": rng.choice(E_VALUES)}
            kind = "P" if parent == "S" else "S" if parent == "P" else rng.choice("SP")
            parts = rng.randint(2, min(3, k))
            cuts = sorted(rng.sample(range(1, k), parts - 1))
            sizes = [b - a for a, b in zip([0] + cuts, cuts + [k])]
            return {"t": kind, "c": [build(s, kind) for s in sizes]}

        tree = build(n, None)
        # renumber left-to-right / top-to-bottom so labels read naturally
        for i, r in enumerate(_resistors(tree), 1):
            r["id"] = f"R{i}"
        return {
            "tree": tree,
            "volts": rng.choice([5, 9, 12, 24]),
            "kilo": difficulty > 0.6 and rng.random() < 0.5,
        }

    def difficulty_of(self, spec):
        n = sum(1 for _ in _resistors(spec["tree"]))
        d = _depth(spec["tree"])
        f = {"resistors": n, "nesting_depth": d, "mixed_units": bool(spec["kilo"])}
        score = 0.5 * (n - 2) / 8 + 0.35 * (d - 1) / 3 + (0.15 if spec["kilo"] else 0)
        score = max(0.0, min(1.0, score))
        return round(score, 3), f

    def render(self, spec: dict, path: str) -> dict:
        tree, kilo = spec["tree"], spec["kilo"]
        w, h, mid = measure(tree)
        W, H = w + 2 * MARGIN, h + 2 * MARGIN + 30
        cv = Canvas(W, H)
        y = MARGIN + mid
        draw(cv, tree, MARGIN, MARGIN, w, kilo)
        cv.line([(MARGIN - 30, y), (MARGIN, y)])
        cv.line([(MARGIN + w, y), (MARGIN + w + 30, y)])
        for tx, lab in ((MARGIN - 30, "A"), (MARGIN + w + 30, "B")):
            cv.circle(tx, y, 8)
            cv.text(tx, y - 26, lab, size=20, bold=True)
        cv.text(W / 2, H - 28, f"Supply: {spec['volts']} V applied between A and B", size=17)
        cv.save(path)
        return cv.layout()

    def expected_labels(self, spec):
        labs = {"A", "B", f"Supply: {spec['volts']} V applied between A and B"}
        for r in _resistors(spec["tree"]):
            labs |= {r["id"], fmt_ohm(r["ohm"], spec["kilo"])}
        return labs

    def describe(self, spec):
        return (f"Network between terminals A and B: {_text(spec['tree'], spec['kilo'])}. "
                f"Supply {spec['volts']} V between A and B.")

    def solve(self, spec):
        tree = spec["tree"]
        R = req(tree)
        I = Fraction(spec["volts"]) / R
        cur = currents(tree, I, {})
        ohm = {r["id"]: r["ohm"] for r in _resistors(tree)}
        power = {k: cur[k] ** 2 * ohm[k] for k in cur}
        return R, I, cur, power

    def make_tasks(self, spec, rng):
        R, I, cur, power = self.solve(spec)
        ids = list(cur)
        out = [
            ("What is the equivalent resistance between terminals A and B, in ohms?",
             number_answer(R, "ohm", 0.01), "circuit-reasoning"),
            ("How many resistors are in this circuit?",
             Answer("int", len(ids)), "counting"),
        ]
        k = rng.choice(ids)
        out.append((f"What is the current through {k}, in milliamperes (mA)?",
                    number_answer(cur[k] * 1000, "mA", 0.02), "circuit-reasoning"))
        best = sorted(power.items(), key=lambda kv: kv[1], reverse=True)
        if len(best) > 1 and best[0][1] > best[1][1] * Fraction(21, 20):  # unique by >5%
            out.append(("Which resistor dissipates the most power? Answer with its label (e.g. R3).",
                        Answer("choice", best[0][0], choices=ids), "circuit-reasoning"))
        return out

    def error_signatures(self, spec, question):
        """Answers a model would give after a specific, named mistake."""
        sig = {}
        if "equivalent resistance" in question:
            f = lambda t: float(req(t))
        elif question.startswith("What is the current through"):
            rid = question.split("through ")[1].split(",")[0]
            def f(t):
                c = currents(t, Fraction(spec["volts"]) / req(t), {})
                return float(c[rid] * 1000) if rid in c else None
        else:
            return sig
        base = spec["tree"]
        for r in list(_resistors(base)):
            for mult, why in ((10, "value-misread (x10)"), (Fraction(1, 10), "value-misread (/10)")):
                t = copy.deepcopy(base)
                next(x for x in _resistors(t) if x["id"] == r["id"])["ohm"] *= mult
                sig.setdefault(why, []).append(f(t))
        def nodes(n, path=()):
            if n["t"] != "R":
                yield path
                for i, c in enumerate(n["c"]):
                    yield from nodes(c, path + (i,))
        for path in nodes(base):
            t = copy.deepcopy(base)
            n = t
            for i in path:
                n = n["c"][i]
            n["t"] = "P" if n["t"] == "S" else "S"
            sig.setdefault("topology-confusion (series<->parallel)", []).append(f(t))
        sig.setdefault("sum-of-all-resistors", []).append(
            float(sum(r["ohm"] for r in _resistors(base))) if "equivalent" in question else None)
        return {k: [v for v in vs if v is not None] for k, vs in sig.items()}

    def perturb(self, spec, rng):
        new = copy.deepcopy(spec)
        rs = list(_resistors(new["tree"]))
        r = rng.choice(rs)
        old = r["ohm"]
        r["ohm"] = rng.choice([v for v in E_VALUES if abs(v - old) / old > 0.4])
        return new, f"{r['id']} changed from {old} Ω to {r['ohm']} Ω"

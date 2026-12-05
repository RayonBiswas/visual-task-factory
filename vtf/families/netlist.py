"""Wire crossing vs junction: netlist connectivity.

Horizontal wires start at labelled terminals on the left, vertical wires at labelled
terminals on the top. Where two wires cross they are connected ONLY if a junction dot
is drawn (standard schematic convention). Solver: union-find over the spec.
"""
from __future__ import annotations

import copy
import random

from ..core import Answer, Family, register
from ..render import Canvas

LEFT_NAMES = "ABCDEFGH"
TOP_NAMES = "PQRSTUVW"
ROW, COL, M = 62, 72, 70


class DSU:
    def __init__(self, items):
        self.p = {i: i for i in items}

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        self.p[self.find(a)] = self.find(b)


def crossings(spec):
    """All (h, v) pairs whose wires geometrically cross."""
    out = []
    for h in spec["h"]:
        for v in spec["v"]:
            if h["end"] > v["col"] + 0.5 and v["end"] > h["row"] + 0.5:
                out.append((h["name"], v["name"]))
    return out


def nets(spec):
    names = [w["name"] for w in spec["h"] + spec["v"]]
    d = DSU(names)
    for a, b in spec["junctions"]:
        d.union(a, b)
    groups = {}
    for n in names:
        groups.setdefault(d.find(n), set()).add(n)
    return d, list(groups.values())


@register
class Netlist(Family):
    name = "netlist"
    title = "Wire crossings vs junctions (connectivity)"

    def sample(self, rng: random.Random, difficulty: float) -> dict:
        nh = 3 + round(difficulty * 3)
        nv = 3 + round(difficulty * 3) + rng.choice([0, 1]) if difficulty > 0.3 else 3
        nv = min(nv, len(TOP_NAMES))
        h = [{"name": LEFT_NAMES[i], "row": i, "end": rng.choice([nv - 0.25, nv - 0.25, rng.randint(2, nv) - 0.25])}
             for i in range(nh)]
        v = [{"name": TOP_NAMES[j], "col": j, "end": rng.choice([nh - 0.25, nh - 0.25, rng.randint(2, nh) - 0.25])}
             for j in range(nv)]
        spec = {"h": h, "v": v, "junctions": []}
        cr = crossings(spec)
        p = 0.45 - 0.2 * difficulty  # harder: fewer dots among many crossings
        spec["junctions"] = sorted([list(c) for c in cr if rng.random() < p])
        return spec

    def difficulty_of(self, spec):
        cr = len(crossings(spec))
        j = len(spec["junctions"])
        wires = len(spec["h"]) + len(spec["v"])
        f = {"wires": wires, "crossings": cr, "junction_dots": j, "plain_crossings": cr - j}
        score = max(0.0, min(1.0, 0.5 * (wires - 6) / 7 + 0.5 * (cr - j) / 30))
        return round(score, 3), f

    def expected_labels(self, spec):
        return {w["name"] for w in spec["h"] + spec["v"]}

    def render(self, spec, path):
        nh, nv = len(spec["h"]), len(spec["v"])
        W, H = M * 2 + COL * nv, M * 2 + ROW * nh
        cv = Canvas(W, H)
        x = lambda c: M + COL * (c + 0.5)
        y = lambda r: M + ROW * (r + 0.5)
        for hw in spec["h"]:
            yy = y(hw["row"])
            cv.line([(M - 20, yy), (x(hw["end"] - 0.25) + COL * 0.25, yy)])
            cv.circle(M - 20, yy, 6)
            cv.text(M - 42, yy, hw["name"], size=20, bold=True)
        for vw in spec["v"]:
            xx = x(vw["col"])
            cv.line([(xx, M - 20), (xx, y(vw["end"] - 0.25) + ROW * 0.25)])
            cv.circle(xx, M - 20, 6)
            cv.text(xx, M - 44, vw["name"], size=20, bold=True)
        hrow = {w["name"]: w["row"] for w in spec["h"]}
        vcol = {w["name"]: w["col"] for w in spec["v"]}
        for a, b in spec["junctions"]:
            cv.dot(x(vcol[b]), y(hrow[a]), r=7)
        cv.save(path)
        return cv.layout()

    def describe(self, spec):
        hs = ", ".join(w["name"] for w in spec["h"])
        vs = ", ".join(w["name"] for w in spec["v"])
        cr = crossings(spec)
        js = {tuple(j) for j in spec["junctions"]}
        con = ", ".join(f"{a}-{b}" for a, b in cr if (a, b) in js) or "none"
        plain = ", ".join(f"{a}-{b}" for a, b in cr if (a, b) not in js) or "none"
        return (f"Horizontal wires {hs}; vertical wires {vs}. Crossings with a junction dot (connected): {con}. "
                f"Crossings without a dot (not connected): {plain}.")

    def make_tasks(self, spec, rng):
        d, groups = nets(spec)
        lefts = [w["name"] for w in spec["h"]]
        tasks = [(
            "Two wires that cross are connected only where a junction dot is drawn. "
            "How many separate electrical nets are there? Count every wire, including wires connected to nothing.",
            Answer("int", len(groups)), "connectivity")]
        # balanced yes/no: pick a pair that is connected with probability 1/2 when possible
        want = rng.random() < 0.5
        pairs = [(a, b) for i, a in enumerate(lefts) for b in lefts[i + 1:]]
        match = [pq for pq in pairs if (d.find(pq[0]) == d.find(pq[1])) == want]
        a, b = rng.choice(match or pairs)
        tasks.append((f"Is terminal {a} electrically connected to terminal {b}? "
                      "(Crossing wires connect only at a junction dot.) Answer yes or no.",
                      Answer("bool", d.find(a) == d.find(b)), "connectivity"))
        t = rng.choice(lefts)
        others = sum(1 for w in spec["h"] + spec["v"] if w["name"] != t and d.find(w["name"]) == d.find(t))
        tasks.append((f"How many other terminals are electrically connected to terminal {t}?",
                      Answer("int", others), "connectivity"))
        tasks.append(("How many junction dots are drawn in the diagram?",
                      Answer("int", len(spec["junctions"])), "counting"))
        return tasks

    def error_signatures(self, spec, question):
        if "separate electrical nets" not in question and "Is terminal" not in question:
            return {}
        def answer(sp):
            d, groups = nets(sp)
            if "separate" in question:
                return len(groups)
            a = question.split("terminal ")[1].split(" ")[0]
            b = question.split("to terminal ")[1].split("?")[0]
            return d.find(a) == d.find(b)
        sig = {}
        js = {tuple(j) for j in spec["junctions"]}
        allj = copy.deepcopy(spec)
        allj["junctions"] = [list(c) for c in crossings(spec)]
        sig["every-crossing-read-as-junction"] = [answer(allj)]
        for c in crossings(spec):
            new = copy.deepcopy(spec)
            if c in js:
                new["junctions"] = [j for j in new["junctions"] if tuple(j) != c]
                sig.setdefault("junction-dot-missed", []).append(answer(new))
            else:
                new["junctions"] = new["junctions"] + [list(c)]
                sig.setdefault("crossing-read-as-junction", []).append(answer(new))
        return sig

    def perturb(self, spec, rng):
        _, g0 = nets(spec)
        cr = crossings(spec)
        rng.shuffle(cr)
        js = {tuple(j) for j in spec["junctions"]}
        for c in cr:
            new = copy.deepcopy(spec)
            if c in js:
                new["junctions"] = [j for j in new["junctions"] if tuple(j) != c]
                desc = f"junction dot at {c[0]}-{c[1]} removed"
            else:
                new["junctions"] = sorted(new["junctions"] + [list(c)])
                desc = f"junction dot added at {c[0]}-{c[1]}"
            if len(nets(new)[1]) != len(g0):
                return new, desc
        return None

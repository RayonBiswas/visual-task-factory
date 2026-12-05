"""Digital logic gate circuits drawn with standard (ANSI) gate symbols.

Solver: exact boolean simulation of the gate DAG; truth tables by enumeration.
Layout: each input and gate gets its own row, so a horizontal wire can never run
through a gate body; every vertical wire segment gets its own x slot in the channel
before its target column. Junction dots mark real connections; crossings have none.
"""
from __future__ import annotations

import copy
import itertools
import math
import random

from ..core import Answer, Family, register
from ..render import Canvas

OPS = {
    "AND": lambda v: all(v), "OR": lambda v: any(v), "XOR": lambda v: sum(v) % 2 == 1,
    "NAND": lambda v: not all(v), "NOR": lambda v: not any(v), "XNOR": lambda v: sum(v) % 2 == 0,
    "NOT": lambda v: not v[0],
}
ROW = 74
COL = 190
GW, GH = 64, 46
LEFT = 110


def simulate(spec, inputs: dict | None = None) -> dict:
    val = dict(inputs if inputs is not None else spec["inputs"])
    for g in spec["gates"]:
        val[g["id"]] = int(OPS[g["type"]]([bool(val[s]) for s in g["in"]]))
    return val


def truth_count(spec) -> int:
    names = list(spec["inputs"])
    out = spec["gates"][-1]["id"]
    n = 0
    for bits in itertools.product([0, 1], repeat=len(names)):
        n += simulate(spec, dict(zip(names, bits)))[out]
    return n


# ---------------------------------------------------------------- gate symbols

def _curve(p0, p1, p2, n=16):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1])
            for t in (i / n for i in range(n + 1))]


def draw_gate(cv: Canvas, kind: str, cx, cy, show_type: bool):
    x0, x1 = cx - GW / 2, cx + GW / 2
    y0, y1 = cy - GH / 2, cy + GH / 2
    base = {"NAND": "AND", "NOR": "OR", "XNOR": "XOR"}.get(kind, kind)
    bubble = kind in ("NAND", "NOR", "XNOR", "NOT")
    body_x1 = x1 - (10 if bubble else 0)
    if base == "AND":
        xm = body_x1 - GH / 2
        cv.d.pieslice([xm - GH / 2, y0, body_x1, y1], -90, 90, fill="white")
        cv.d.arc([xm - GH / 2, y0, body_x1, y1], -90, 90, fill="black", width=cv.lw)
        cv.d.rectangle([x0, y0, xm, y1], fill="white")
        cv.line([(xm, y0), (x0, y0), (x0, y1), (xm, y1)])
    elif base in ("OR", "XOR"):
        back = _curve((x0, y0), (x0 + 14, cy), (x0, y1))
        top = _curve((x0, y0), (x0 + GW * 0.55, y0), (body_x1, cy))
        bot = _curve((x0, y1), (x0 + GW * 0.55, y1), (body_x1, cy))
        poly = top + list(reversed(bot)) + list(reversed(back))
        cv.d.polygon(poly, fill="white")
        cv.line(top)
        cv.line(bot)
        cv.line(back)
        if base == "XOR":
            cv.line(_curve((x0 - 9, y0), (x0 + 5, cy), (x0 - 9, y1)))
    elif base == "NOT":
        cv.d.polygon([(x0, y0 + 4), (x0, y1 - 4), (body_x1, cy)], fill="white", outline="black", width=cv.lw)
    if bubble:
        cv.circle(x1 - 5, cy, 5, width=2)
    if show_type:
        cv.text(cx - (6 if bubble else 2), cy, kind, size=11, bold=True, record=False)


def pins(kind, cx, cy, n):
    if n == 1:
        return [(cx - GW / 2, cy)]
    return [(cx - GW / 2 + (4 if kind in ("OR", "NOR", "XOR", "XNOR") else 0), cy + dy) for dy in (-12, 12)]


# ---------------------------------------------------------------- family

@register
class LogicCircuit(Family):
    name = "logic"
    title = "Digital logic gate circuits"

    def sample(self, rng: random.Random, difficulty: float) -> dict:
        # resample until every input is used and the circuit isn't a chain of NOTs
        for _ in range(200):
            spec = self._sample_once(rng, difficulty)
            n_not = sum(g["type"] == "NOT" for g in spec["gates"])
            if len(spec["inputs"]) == spec["_n_in"] and n_not <= len(spec["gates"]) / 3:
                del spec["_n_in"]
                return spec
        raise RuntimeError("could not sample a valid logic circuit")

    def _sample_once(self, rng: random.Random, difficulty: float) -> dict:
        n_in = 2 + min(2, int(difficulty * 3))
        n_gates = 2 + round(difficulty * 6) + rng.choice([0, 1])
        pool_types = ["AND", "OR", "NOT"] if difficulty < 0.3 else list(OPS)
        names = "ABCD"[:n_in]
        gates, unused = [], []
        for i in range(n_gates):
            kind = rng.choice(pool_types)
            arity = 1 if kind == "NOT" else 2
            last = i == n_gates - 1
            take = []
            if unused and (last or len(unused) >= 2 or rng.random() < 0.6):
                k = min(arity, len(unused))
                take = rng.sample(unused, k)
            while len(take) < arity:
                cand = [c for c in list(names) + [g["id"] for g in gates] if c not in take]
                take.append(rng.choice(cand[: n_in] if rng.random() < 0.7 else cand))
            for t in take:
                if t in unused:
                    unused.remove(t)
            gid = f"G{i + 1}"
            gates.append({"id": gid, "type": kind, "in": take})
            unused.append(gid)
        # merge any dangling gates into the output with extra OR/AND gates
        while len([u for u in unused]) > 1:
            a, b = unused[0], unused[1]
            gid = f"G{len(gates) + 1}"
            gates.append({"id": gid, "type": rng.choice(["AND", "OR", "XOR"]), "in": [a, b]})
            unused = unused[2:] + [gid]
        used = {s for g in gates for s in g["in"]}
        names = [n for n in names if n in used]
        inputs = {n: rng.randint(0, 1) for n in names}
        spec = {"inputs": inputs, "gates": gates, "show_types": difficulty < 0.5, "_n_in": n_in}
        self._relabel(spec)
        return spec

    @staticmethod
    def _relabel(spec):
        mapping = {old: new for old, new in zip(spec["inputs"], "ABCD")}
        spec["inputs"] = {mapping[k]: v for k, v in spec["inputs"].items()}
        for g in spec["gates"]:
            g["in"] = [mapping.get(s, s) for s in g["in"]]

    def _levels(self, spec):
        lev = {n: 0 for n in spec["inputs"]}
        for g in spec["gates"]:
            lev[g["id"]] = 1 + max(lev[s] for s in g["in"])
        return lev

    def difficulty_of(self, spec):
        lev = self._levels(spec)
        depth = max(lev.values())
        n = len(spec["gates"])
        fan = sum(1 for s in list(spec["inputs"]) + [g["id"] for g in spec["gates"]]
                  if sum(s in g["in"] for g in spec["gates"]) > 1)
        f = {"gates": n, "depth": depth, "inputs": len(spec["inputs"]), "fanout_nodes": fan,
             "type_labels_shown": spec["show_types"]}
        score = (0.3 * (n - 2) / 8 + 0.3 * (depth - 1) / 7 + 0.15 * min(fan, 3) / 3
                 + (0 if spec["show_types"] else 0.25))
        score = max(0.0, min(1.0, score))
        return round(score, 3), f

    # ------------------------------------------------------------ render
    def render(self, spec, path):
        lev = self._levels(spec)
        inputs = list(spec["inputs"])
        gates = spec["gates"]
        out_id = gates[-1]["id"]
        rows = inputs + sorted((g["id"] for g in gates), key=lambda k: (lev[k], int(k[1:])))
        row_of = {k: i for i, k in enumerate(rows)}
        depth = max(lev.values())
        W = LEFT + depth * COL + 150
        H = 60 + len(rows) * ROW + 30
        cv = Canvas(W, H)
        ypos = lambda k: 60 + row_of[k] * ROW + ROW / 2
        xcol = lambda L: LEFT + L * COL - COL / 2 + 40 if L else LEFT - 20

        out_pt = {}
        for n in inputs:
            y = ypos(n)
            cv.text(LEFT - 70, y, f"{n} = {spec['inputs'][n]}", size=17, bold=True)
            out_pt[n] = (LEFT - 30, y)
        gate_pos = {}
        for g in gates:
            cx, cy = xcol(lev[g["id"]]), ypos(g["id"])
            gate_pos[g["id"]] = (cx, cy)
            out_pt[g["id"]] = (cx + GW / 2, cy)

        # wires: assign a unique bend x per target column channel
        conns = []  # (src, gate, pin_xy)
        for g in gates:
            cx, cy = gate_pos[g["id"]]
            for s, p in zip(g["in"], pins(g["type"], cx, cy, len(g["in"]))):
                conns.append((s, g, p))
        by_col: dict[int, list] = {}
        for c in conns:
            by_col.setdefault(lev[c[1]["id"]], []).append(c)
        bend = {}
        for L, cs in by_col.items():
            cs.sort(key=lambda c: (out_pt[c[0]][1], c[2][1]))
            left = (xcol(L - 1) + GW / 2 + 14) if L > 1 else LEFT - 10
            right = xcol(L) - GW / 2 - 12
            n = len(cs)
            for i, c in enumerate(cs):
                bend[id(c)] = left + (right - left) * (i + 1) / (n + 1)
        reach = {}  # farthest bend per source, for junction dots
        for c in conns:
            reach.setdefault(c[0], []).append(bend[id(c)])
        for c in conns:
            s, g, (px, py) = c
            sx, sy = out_pt[s]
            bx = bend[id(c)]
            cv.line([(sx, sy), (bx, sy), (bx, py), (px, py)], width=2)
            if len(reach[s]) > 1 and bx < max(reach[s]) - 1:
                cv.dot(bx, sy, r=4)
        for g in gates:
            cx, cy = gate_pos[g["id"]]
            draw_gate(cv, g["type"], cx, cy, spec["show_types"])
            cv.text(cx, cy - GH / 2 - 11, g["id"], size=13, fill="#333")
        ox, oy = out_pt[out_id]
        cv.line([(ox, oy), (W - 70, oy)], width=2)
        cv.circle(W - 64, oy, 6, width=2)
        cv.text(W - 36, oy, "Y", size=20, bold=True)
        cv.save(path)
        return cv.layout()

    # ------------------------------------------------------------ tasks
    def expected_labels(self, spec):
        return ({f"{k} = {v}" for k, v in spec["inputs"].items()} | {g["id"] for g in spec["gates"]} | {"Y"})

    def describe(self, spec):
        ins = ", ".join(f"{k}={v}" for k, v in spec["inputs"].items())
        gs = "; ".join(f"{g['id']} = {g['type']}({', '.join(g['in'])})" for g in spec["gates"])
        return f"Inputs: {ins}. Gates: {gs}. Output Y = {spec['gates'][-1]['id']}."

    def make_tasks(self, spec, rng):
        val = simulate(spec)
        out = spec["gates"][-1]["id"]
        tasks = [
            ("What is the logic value (0 or 1) at output Y for the input values shown?",
             Answer("int", val[out]), "circuit-tracing"),
            ("How many logic gates are in this circuit?", Answer("int", len(spec["gates"])), "counting"),
        ]
        mids = [g["id"] for g in spec["gates"][:-1]]
        if mids:
            # balance 0/1 answers: pick the target value by coin flip, then a gate with it
            want = rng.randint(0, 1)
            match = [m for m in mids if val[m] == want]
            k = rng.choice(match or mids)
            tasks.append((f"What is the output value (0 or 1) of gate {k}?",
                          Answer("int", val[k]), "circuit-tracing"))
        if not spec["show_types"]:
            g = rng.choice(spec["gates"])
            tasks.append((f"What type of logic gate is {g['id']}? Answer one of AND, OR, XOR, NAND, NOR, XNOR, NOT.",
                          Answer("choice", g["type"], choices=list(OPS)), "symbol-recognition"))
        n = len(spec["inputs"])
        tasks.append((f"Ignoring the input values shown, for how many of the {2 ** n} possible input "
                      f"combinations is Y equal to 1?", Answer("int", truth_count(spec)), "boolean-reasoning"))
        return tasks

    def error_signatures(self, spec, question):
        if "output Y" not in question and "of gate G" not in question:
            return {}
        target = spec["gates"][-1]["id"] if "output Y" in question else question.split("of gate ")[1].split("?")[0]
        sig = {}
        flip = {"NAND": "AND", "AND": "NAND", "NOR": "OR", "OR": "NOR", "XNOR": "XOR", "XOR": "XNOR"}
        swap = {"AND": "OR", "OR": "AND", "NAND": "NOR", "NOR": "NAND", "XOR": "OR", "XNOR": "NOR"}
        for g in spec["gates"]:
            for table, why in ((flip, "negation-bubble-misread"), (swap, "gate-shape-confusion")):
                if g["type"] in table:
                    new = copy.deepcopy(spec)
                    next(x for x in new["gates"] if x["id"] == g["id"])["type"] = table[g["type"]]
                    sig.setdefault(why, []).append(simulate(new)[target])
        for n in spec["inputs"]:
            new = copy.deepcopy(spec)
            new["inputs"][n] ^= 1
            sig.setdefault("input-value-misread", []).append(simulate(new)[target])
        return sig

    def perturb(self, spec, rng):
        out = spec["gates"][-1]["id"]
        y0 = simulate(spec)[out]
        names = list(spec["inputs"])
        rng.shuffle(names)
        for n in names:
            new = copy.deepcopy(spec)
            new["inputs"][n] ^= 1
            if simulate(new)[out] != y0:
                return new, f"input {n} flipped from {spec['inputs'][n]} to {new['inputs'][n]}"
        for g in rng.sample(spec["gates"], len(spec["gates"])):
            if g["type"] == "NOT":
                continue
            for t in ("AND", "OR", "XOR", "NAND", "NOR"):
                new = copy.deepcopy(spec)
                ng = next(x for x in new["gates"] if x["id"] == g["id"])
                if t == ng["type"]:
                    continue
                ng["type"] = t
                if simulate(new)[out] != y0:
                    return new, f"gate {g['id']} changed from {g['type']} to {t}"
        return None

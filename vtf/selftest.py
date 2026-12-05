"""Gate self-test (mutation testing of the validator).

A validator that never rejects anything proves nothing. This injects one known fault
per gate into a real family and checks that the matching gate rejects the scene.
Writes a log usable as the "validation test log" deliverable.
"""
from __future__ import annotations

import copy
import json
import os
import random
import tempfile
import time

from .core import Answer, get_family
from .factory import _make_scene

FAULTS = []


def fault(gate, desc):
    def deco(fn):
        FAULTS.append((gate, desc, fn))
        return fn
    return deco


class Mutant:
    """Wraps a real family and overrides one behaviour."""

    def __init__(self, base, **over):
        self._b = base
        self.name = base.name
        self.__dict__.update(over)

    def __getattr__(self, k):
        return getattr(self._b, k)


@fault("G1", "solver emits an answer that is not a valid number")
def _bad_answer(fam):
    def make_tasks(spec, rng):
        out = fam.make_tasks(spec, rng)
        q, a, s = out[0]
        return [(q, Answer("number", "1/0" if a.type == "number" else "x/y"), s)] + out[1:]
    return Mutant(fam, make_tasks=make_tasks)


@fault("G2", "sampler ignores its seed (non-deterministic scenes)")
def _nondet_sample(fam):
    sysrng = random.SystemRandom()
    return Mutant(fam, sample=lambda rng, d: fam.sample(random.Random(sysrng.random()), d))


@fault("G3", "renderer adds random pixel noise (image not reproducible)")
def _noisy_render(fam):
    def render(spec, path):
        lay = fam.render(spec, path)
        from PIL import Image
        im = Image.open(path).convert("RGB")
        im.putpixel((random.SystemRandom().randrange(im.width), 1), (random.SystemRandom().randrange(256), 0, 0))
        im.save(path)
        return lay
    return Mutant(fam, render=render)


@fault("G4", "two labels drawn on top of each other")
def _overlap(fam):
    def render(spec, path):
        lay = fam.render(spec, path)
        a = lay["labels"][0]
        lay["labels"].append({"text": a["text"] + "'", "box": list(a["box"])})
        return lay
    return Mutant(fam, render=render)


@fault("G5", "image shows a label the spec does not contain (drawn != spec)")
def _wrong_label(fam):
    def render(spec, path):
        lay = fam.render(spec, path)
        w, h = lay["size"]
        lay["labels"].append({"text": "R99", "box": [w - 30, h - 20, w - 2, h - 2]})
        return lay
    return Mutant(fam, render=render)


@fault("G6", "minimal-pair perturbation that changes no answer")
def _null_pair(fam):
    return Mutant(fam, perturb=lambda spec, rng: (copy.deepcopy(spec), "no-op change"))


@fault("dup", "sampler returns the same scene every time")
def _dupes(fam):
    fixed = fam.sample(random.Random(0), 0.5)
    return Mutant(fam, sample=lambda rng, d: copy.deepcopy(fixed))


def run_selftest(out: str | None = None, family: str = "resistor") -> dict:
    fam = get_family(family)
    rows = []
    with tempfile.TemporaryDirectory() as d:
        os.makedirs(os.path.join(d, "images"))
        # control: the unmodified family must pass
        r = _make_scene(fam, 1234, 0.5, d, 1.0, set())
        rows.append({"gate": "control", "fault": "none (real family)", "status": r["status"],
                     "pair": r.get("pair", {}).get("status"), "caught": r["status"] == "accepted"})
        for gate, desc, mk in FAULTS:
            m = mk(fam)
            seen = set()
            if gate == "dup":
                _make_scene(m, 1, 0.5, d, 0, seen)
                r = _make_scene(m, 2, 0.5, d, 0, seen)
            else:
                r = _make_scene(m, 1234, 0.5, d, 1.0, seen)
            reasons = r.get("reasons", []) + r.get("pair", {}).get("reasons", [])
            caught = any(x.startswith(gate) for x in reasons) or (gate == "dup" and "duplicate scene" in reasons)
            rows.append({"gate": gate, "fault": desc, "status": r["status"],
                         "reasons": reasons, "caught": caught})
    result = {"family": family, "all_caught": all(r["caught"] for r in rows), "rows": rows,
              "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    if out:
        os.makedirs(out, exist_ok=True)
        with open(os.path.join(out, f"selftest_{family}.json"), "w") as f:
            json.dump(result, f, indent=2)
    return result


def selftest_markdown(results: list[dict]) -> str:
    L = ["# Validator self-test (fault injection)", "",
         "Each row injects one known fault into a real task family; the named gate must reject it. "
         "The control row is the unmodified family and must be accepted.", ""]
    for res in results:
        L += [f"## Family: {res['family']} · all faults caught: **{res['all_caught']}**", "",
              "| gate | injected fault | outcome | caught |", "|---|---|---|---|"]
        for r in res["rows"]:
            why = "; ".join(r.get("reasons", []))[:90] or r["status"]
            L.append(f"| {r['gate']} | {r['fault']} | {why} | {'yes' if r['caught'] else '**NO**'} |")
        L.append("")
    return "\n".join(L)

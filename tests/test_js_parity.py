"""The in-browser evaluator (docs/evaluator.js) must grade exactly like the Python harness.

Runs every task of the sample package through many reply strings (correct forms, fractions, kΩ, markdown,
no ANSWER line, named-mistake values, junk) and compares extract/grade/diagnose, the prompts, the
stratified task selection and the run summary. Skipped when Node.js is not installed.
"""
import json
import math
import os
import random
import shutil
import subprocess
from fractions import Fraction

import pytest

from vtf.core import extract_answer, grade
from vtf.eval.backends import build_prompt
from vtf.eval.harness import _stratified, diagnose, load_tasks, summarize

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG = os.path.join(ROOT, "samples", "package-v1")
NODE = shutil.which("node")

JS = r"""
const fs = require("fs");
const E = require(process.argv[1]);
const src = fs.readFileSync(process.argv[2], "utf8");
const D = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
const byId = Object.fromEntries(D.tasks.map((t) => [t.id, t]));
const inp = JSON.parse(fs.readFileSync(0, "utf8"));
const out = { cases: inp.cases.map(([id, reply]) => {
  const t = byId[id], v = E.extractAnswer(reply), ok = E.grade(t.a, v);
  return [v, ok, ok ? null : E.diagnose(t, v)];
}) };
out.prompts = inp.prompts.map(([id, c]) => E.buildPrompt(byId[id], c));
out.strat = inp.limits.map((n) => E.stratified(D.tasks, n).map((t) => t.id));
out.summary = E.summarize(inp.rows);
process.stdout.write(JSON.stringify(out, (k, v) => (typeof v === "number" && isNaN(v) ? null : v)));
"""


def _replies(t, rng):
    a = t.answer
    out = [None, "", "no idea", "ANSWER:", "The answer is unclear.\n\nANSWER: none", "ANSWER: 10", "ANSWER: 0", "ANSWER: 1"]
    if a.type == "number":
        x = float(Fraction(a.value))
        out += [f"ANSWER: {x:.6g}", f"ANSWER: {a.value}", f"ANSWER: {a.value} Ω", f"**ANSWER:** {x:.4g} ohms.",
                f"ANSWER: {x / 1000:.6g} kΩ", f"ANSWER: {x / 1000:.6g} k", f"Working...\n{x * 1.03:.4g}", f"ANSWER: {x * 10:.6g}",
                f"ANSWER: {x:,.3f}", f"answer = {x * 0.97:.5g} kilo-ohm", f"ANSWER: `{x:.3e}`"]
    elif a.type == "bool":
        out += ["ANSWER: yes", "ANSWER: No.", "ANSWER: true", "ANSWER: False", "yes\n", "ANSWER: y", "ANSWER: Yes, connected"]
    elif a.type == "choice":
        out += [f"ANSWER: {a.value}", f"ANSWER: **{str(a.value).upper()}**", f"answer: {a.value}."]
        out += [f"ANSWER: {c}" for c in (a.choices or [])]
    else:
        out += [f"ANSWER: {a.value}", f"ANSWER: {a.value}.0", f"ANSWER = {int(a.value) + 1}", f"{a.value}"]
    fam_sig = getattr(__import__("vtf.core", fromlist=["get_family"]).get_family(t.family), "error_signatures", None)
    if fam_sig:
        for vals in fam_sig(t.spec, t.question).values():
            for v in vals:
                if a.type == "number":
                    out.append(f"ANSWER: {float(Fraction(v)):.6g}")
                else:
                    out.append(f"ANSWER: {v}")
    rng.shuffle(out)
    return out


@pytest.mark.skipif(NODE is None, reason="Node.js not installed")
def test_browser_evaluator_matches_python():
    tasks = load_tasks(PKG)
    rng = random.Random(7)
    cases, expect = [], []
    for t in tasks:
        for reply in _replies(t, rng):
            v = extract_answer(reply)
            ok = grade(t.answer, v)
            cases.append([t.task_id, reply])
            expect.append([v, ok, None if ok else diagnose(t, v)])
    prompts = [[t.task_id, c] for t in tasks[::7] for c in ("image", "image+text", "text")]
    limits = [30, 120]
    rows = []
    for t in tasks:
        for c in ("image", "text"):
            rows.append({"task_id": t.task_id, "condition": c, "family": t.family, "skill": t.skill,
                         "difficulty": t.difficulty, "pair_of": t.pair_of, "base_task": t.meta.get("base_task"),
                         "answer_changed": t.meta.get("answer_changed"), "correct": rng.random() < 0.6,
                         "diagnosis": rng.choice([None, "unexplained", "value-misread (x10)"]), "error": None})
    payload = json.dumps({"cases": cases, "prompts": prompts, "limits": limits, "rows": rows})
    res = subprocess.run([NODE, "-e", JS, os.path.join(ROOT, "docs", "evaluator.js"), os.path.join(ROOT, "docs", "data.js")],
                         input=payload, capture_output=True, text=True, timeout=120)
    assert res.returncode == 0, res.stderr
    got = json.loads(res.stdout)

    bad = [(c, e, g) for c, e, g in zip(cases, expect, got["cases"]) if e != g]
    assert not bad, f"{len(bad)}/{len(cases)} grading mismatches, first: {bad[:5]}"
    assert got["prompts"] == [build_prompt(next(t for t in tasks if t.task_id == i), c) for i, c in prompts]
    assert got["strat"] == [[t.task_id for t in _stratified(tasks, n)] for n in limits]

    def norm(o):
        if isinstance(o, float) and math.isnan(o):
            return None
        if isinstance(o, (list, tuple)):
            return [norm(x) for x in o]
        if isinstance(o, dict):
            return {k: norm(v) for k, v in o.items()}
        return o
    py = norm(summarize([dict(r) for r in rows]))
    assert norm(got["summary"]) == json.loads(json.dumps(py)), "summary mismatch"
    assert len(cases) > 5000

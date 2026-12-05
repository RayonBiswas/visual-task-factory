"""Run a backend over a task package and write a failure-analysis report.

    runs/<run>/results.jsonl   one row per (task, condition): reply, extracted answer, correct
    runs/<run>/REPORT.md       accuracy by family / skill / difficulty / condition,
                               see-or-think split, minimal-pair consistency, worst items
    runs/<run>/report.html     the same, viewable in a browser
"""
from __future__ import annotations

import html
import json
import os
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

from ..core import Task, extract_answer, grade
from .backends import CONDITIONS, make_backend


def load_tasks(package: str) -> list[Task]:
    with open(os.path.join(package, "tasks.jsonl"), encoding="utf-8") as f:
        return [Task.from_json(json.loads(l)) for l in f if l.strip()]


def run(package: str, backend: str, out: str, conditions=("image",), limit: int | None = None,
        workers: int = 4, families: list[str] | None = None, log=print) -> list[dict]:
    tasks = load_tasks(package)
    if families:
        tasks = [t for t in tasks if t.family in families]
    if limit:
        tasks = _stratified(tasks, limit)
    be = make_backend(backend, load_tasks(package))
    os.makedirs(out, exist_ok=True)
    res_path = os.path.join(out, "results.jsonl")
    done = {}
    if os.path.exists(res_path):  # resume
        with open(res_path, encoding="utf-8") as f:
            for l in f:
                r = json.loads(l)
                if r.get("error") is None:
                    done[(r["task_id"], r["condition"])] = r
    jobs = [(t, c) for t in tasks for c in conditions if (t.task_id, c) not in done]
    log(f"{len(tasks)} tasks x {len(conditions)} conditions; {len(jobs)} to run with {be.name}")

    def one(t: Task, c: str) -> dict:
        try:
            r = be.answer(t, c, os.path.join(package, t.image))
        except Exception as e:  # keep going; failed rows are retried on resume
            r = {"reply": None, "error": f"{type(e).__name__}: {e}"[:300]}
        val = extract_answer(r.get("reply"))
        ok = grade(t.answer, val)
        return {"diagnosis": None if ok else diagnose(t, val),
            "task_id": t.task_id, "condition": c, "backend": be.name, "family": t.family,
            "skill": t.skill, "difficulty": t.difficulty, "template": t.meta["template"],
            "pair_of": t.pair_of, "base_task": t.meta.get("base_task"),
            "answer_changed": t.meta.get("answer_changed"),
            "truth": t.answer.display(), "extracted": val, "correct": ok,
            "reply": r.get("reply"), "error": r.get("error"), "latency": r.get("latency"),
            "usage": r.get("usage"),
        }

    rows = list(done.values())
    with open(res_path, "a", encoding="utf-8") as f, ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(one, t, c) for t, c in jobs]
        for i, fu in enumerate(as_completed(futs), 1):
            r = fu.result()
            rows.append(r)
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
            f.flush()
            if i % 25 == 0:
                log(f"  {i}/{len(jobs)}")
    report(rows, tasks, out, package, be.name)
    return rows


def diagnose(t: Task, val) -> str:
    """Name the error if the wrong answer equals what a specific mistake would give."""
    if val is None:
        return "no-answer"
    from ..core import Answer, get_family
    fam = get_family(t.family)
    fn = getattr(fam, "error_signatures", None)
    if fn is None:
        return "unexplained"
    for label, values in fn(t.spec, t.question).items():
        for v in values:
            if t.answer.type == "number":
                from fractions import Fraction
                alt = Answer("number", str(Fraction(v).limit_denominator(10 ** 6)), rel_tol=t.answer.rel_tol)
            else:
                alt = Answer(t.answer.type, v)
            if alt.value != t.answer.value and grade(alt, val):
                return label
    return "unexplained"


def _stratified(tasks: list[Task], limit: int) -> list[Task]:
    """Keep whole scenes (and their pair variants) spread over families and difficulty."""
    scenes = defaultdict(list)
    for t in tasks:
        scenes[t.pair_of or t.meta["scene"]].append(t)
    keys = sorted(scenes, key=lambda k: (scenes[k][0].family, scenes[k][0].difficulty))
    by_fam = defaultdict(list)
    for k in keys:
        by_fam[scenes[k][0].family].append(k)
    out: list[Task] = []
    i = 0
    while len(out) < limit and any(by_fam.values()):
        for fam in sorted(by_fam):
            if by_fam[fam]:
                ks = by_fam[fam]
                k = ks.pop((i * 7) % len(ks))  # spread over difficulty
                out.extend(scenes[k])
        i += 1
    return out


# ---------------------------------------------------------------- report

def _acc(rows):
    n = len(rows)
    return (sum(r["correct"] for r in rows) / n if n else float("nan")), n


def summarize(rows: list[dict]) -> dict:
    s = {}
    by = lambda key: _group(rows, key)
    s["overall"] = {c: _acc([r for r in rows if r["condition"] == c]) for c in CONDITIONS
                    if any(r["condition"] == c for r in rows)}
    s["family"] = {k: {c: _acc([r for r in v if r["condition"] == c]) for c in s["overall"]} for k, v in by("family").items()}
    s["skill"] = {k: {c: _acc([r for r in v if r["condition"] == c]) for c in s["overall"]} for k, v in by("skill").items()}
    dbin = lambda d: f"{min(4, int(d * 5)) * 0.2:.1f}-{min(4, int(d * 5)) * 0.2 + 0.2:.1f}"
    for r in rows:
        r["_dbin"] = dbin(r["difficulty"])
    s["difficulty"] = {k: {c: _acc([r for r in v if r["condition"] == c]) for c in s["overall"]}
                       for k, v in sorted(by("_dbin").items())}
    # see-or-think split on items that have both image and text results
    idx = {(r["task_id"], r["condition"]): r for r in rows}
    split = defaultdict(int)
    for (tid, c), r in idx.items():
        if c != "image" or (tid, "text") not in idx:
            continue
        img, txt = r["correct"], idx[(tid, "text")]["correct"]
        split[{(True, True): "both right", (False, True): "perception failure (text right, image wrong)",
               (False, False): "reasoning failure (wrong even from text)",
               (True, False): "image right, text wrong"}[(img, txt)]] += 1
    s["see_or_think"] = dict(split)
    # minimal pairs: credit only if base AND variant are right
    pairs = defaultdict(lambda: [0, 0])
    for r in rows:
        if r["pair_of"] and r["base_task"] and r.get("answer_changed"):
            b = idx.get((r["base_task"], r["condition"]))
            if b:
                pairs[r["condition"]][0] += 1
                pairs[r["condition"]][1] += int(b["correct"] and r["correct"])
    s["pairs"] = {c: {"pairs": n, "both_correct": k, "pair_accuracy": (k / n if n else float("nan")),
                      "item_accuracy": _acc([r for r in rows if r["condition"] == c])[0]}
                  for c, (n, k) in pairs.items()}
    diag = defaultdict(lambda: defaultdict(int))
    for r in rows:
        if r.get("diagnosis"):
            diag[r["family"]][r["diagnosis"]] += 1
    s["diagnosis"] = {k: dict(v) for k, v in diag.items()}
    s["errors"] = sum(1 for r in rows if r.get("error"))
    return s


def _group(rows, key):
    g = defaultdict(list)
    for r in rows:
        g[r[key]].append(r)
    return g


def _fmt(a):
    acc, n = a
    return "–" if n == 0 else f"{acc:.0%} ({n})"


def report(rows, tasks, out, package, backend_name):
    s = summarize(rows)
    conds = list(s["overall"])
    L = [f"# Evaluation report: {backend_name}", "",
         f"Package `{package}` · {len({r['task_id'] for r in rows})} tasks · conditions: {', '.join(conds)} · "
         f"{time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())}", ""]
    if s["errors"]:
        L.append(f"> {s['errors']} calls failed (errors are counted as wrong; rerun to retry them).\n")

    def table(title, data):
        L.extend([f"## {title}", "", "| | " + " | ".join(conds) + " |", "|---|" + "---|" * len(conds)])
        for k, v in data.items():
            L.append(f"| {k} | " + " | ".join(_fmt(v[c]) for c in conds) + " |")
        L.append("")

    table("Overall", {"all": s["overall"]})
    table("By family", s["family"])
    table("By skill", s["skill"])
    table("By difficulty", s["difficulty"])
    if s["see_or_think"]:
        L += ["## See or think? (same item: image vs text-only)", "", "| outcome | items |", "|---|---|"]
        L += [f"| {k} | {v} |" for k, v in sorted(s["see_or_think"].items())] + [""]
    if s["pairs"]:
        L += ["## Minimal pairs (credit only when base and variant are both right)", "",
              "| condition | pairs | item accuracy | pair accuracy |", "|---|---|---|---|"]
        for c, p in s["pairs"].items():
            L.append(f"| {c} | {p['pairs']} | {p['item_accuracy']:.0%} | {p['pair_accuracy']:.0%} |")
        L.append("")
    if s["diagnosis"]:
        L += ["## Error taxonomy (wrong answers matched to a computed mistake)", "",
              "| family | diagnosed error | count |", "|---|---|---|"]
        for fam, d in sorted(s["diagnosis"].items()):
            for k, v in sorted(d.items(), key=lambda kv: -kv[1]):
                L.append(f"| {fam} | {k} | {v} |")
        L.append("")
    wrong = [r for r in rows if not r["correct"] and r["condition"] == "image"][:15]
    if wrong:
        L += ["## Sample failures (image condition)", "", "| task | truth | model said |", "|---|---|---|"]
        L += [f"| {r['task_id']} | {r['truth']} | {html.escape(str(r['extracted']))[:40]} |" for r in wrong] + [""]
    md = "\n".join(L)
    with open(os.path.join(out, "REPORT.md"), "w", encoding="utf-8") as f:
        f.write(md)
    with open(os.path.join(out, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(s, f, indent=2, default=str)
    with open(os.path.join(out, "report.html"), "w", encoding="utf-8") as f:
        f.write(_html(md, backend_name))
    return s


def _html(md: str, title: str) -> str:
    """Tiny markdown-table to HTML converter (no dependencies)."""
    out, in_table = [], False
    for line in md.splitlines():
        if line.startswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if all(set(c) <= set("-") for c in cells):
                continue
            tag = "th" if not in_table else "td"
            if not in_table:
                out.append("<table>")
                in_table = True
            out.append("<tr>" + "".join(f"<{tag}>{html.escape(c)}</{tag}>" for c in cells) + "</tr>")
            continue
        if in_table:
            out.append("</table>")
            in_table = False
        if line.startswith("## "):
            out.append(f"<h2>{html.escape(line[3:])}</h2>")
        elif line.startswith("# "):
            out.append(f"<h1>{html.escape(line[2:])}</h1>")
        elif line.strip():
            out.append(f"<p>{html.escape(line.lstrip('> '))}</p>")
    if in_table:
        out.append("</table>")
    css = ("body{font-family:system-ui,sans-serif;max-width:900px;margin:2rem auto;color:#1a1a1a}"
           "table{border-collapse:collapse;margin:.5rem 0 1.5rem}td,th{border:1px solid #ccc;padding:.3rem .7rem;text-align:left}"
           "th{background:#f3f3f3}")
    return f"<!DOCTYPE html><html><head><meta charset='utf-8'><title>{html.escape(title)}</title><style>{css}</style></head><body>{''.join(out)}</body></html>"

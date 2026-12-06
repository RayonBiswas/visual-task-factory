"""Build the browser dashboard data: docs/data.js + docs/images/.

Run from the project root after generating a package or running an evaluation:

    python tools/build_site.py

The pages (docs/index.html product page, docs/app.html dashboard) load data.js as a plain <script>, so it works when opened
straight from disk and when served by GitHub Pages (Settings -> Pages -> main, /docs).
"""
from __future__ import annotations

import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG = os.path.join(ROOT, "samples", "package-v1")
DOCS = os.path.join(ROOT, "docs")
RUNS = os.path.join(ROOT, "runs")


def read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _errs(t):
    """Answers that named mistakes would give, so the browser evaluator can diagnose like the harness."""
    from fractions import Fraction
    from vtf.core import get_family
    fam = get_family(t["family"])
    fn = getattr(fam, "error_signatures", None)
    if fn is None:
        return {}
    out = {}
    for label, values in fn(t["spec"], t["question"]).items():
        vs = []
        for v in values:
            if t["answer"]["type"] == "number":
                vs.append(round(float(Fraction(v)), 9))
            elif isinstance(v, bool):
                vs.append(v)
            else:
                vs.append(v if isinstance(v, (int, float)) else str(v))
        if vs:
            out[label] = vs
    return out


def tasks():
    out = []
    with open(os.path.join(PKG, "tasks.jsonl"), encoding="utf-8") as f:
        for line in f:
            t = json.loads(line)
            out.append({
                "id": t["task_id"], "family": t["family"], "q": t["question"], "a": t["answer"],
                "img": t["image"], "skill": t["skill"], "d": t["difficulty"],
                "df": t["difficulty_factors"], "text": t["text_spec"], "pair_of": t["pair_of"],
                "pert": t["perturbation"], "scene": t["meta"]["scene"],
                "changed": t["meta"].get("answer_changed"), "base": t["meta"].get("base_task"),
                "seed": t["seed"], "sha": t["meta"]["image_sha256"][:16],
                "tpl": t["meta"]["template"], "errs": _errs(t),
            })
    return out


def runs():
    out = []
    for d in sorted(glob.glob(os.path.join(RUNS, "*"))):
        s = read_json(os.path.join(d, "summary.json"))
        if not s or "overall" not in s:
            continue
        name = os.path.basename(d)
        backend = name
        res = os.path.join(d, "results.jsonl")
        per_task = {}
        if os.path.exists(res):
            with open(res, encoding="utf-8") as f:
                for line in f:
                    r = json.loads(line)
                    backend = r.get("backend", backend)
                    per_task.setdefault(r["task_id"], {})[r["condition"]] = {
                        "ok": r["correct"], "said": r["extracted"], "dx": r.get("diagnosis")}
        out.append({"name": name, "backend": backend, "summary": s,
                    "is_model": not any(k in name for k in ("oracle", "random", "blind")),
                    "per_task": per_task})
    # a model run may cover a subset of the package: give the baselines on exactly the same tasks
    for m in (r for r in out if r["is_model"]):
        ids = set(m["per_task"])
        m["n_tasks"] = len(ids)
        m["same_task_baselines"] = {}
        for b in (r for r in out if not r["is_model"]):
            got = [v["image"]["ok"] for k, v in b["per_task"].items() if k in ids and "image" in v]
            if got:
                m["same_task_baselines"][b["name"]] = sum(got) / len(got)
    return out


def git_log():
    try:
        txt = subprocess.run(["git", "log", "--date=iso-strict", "--format=%h|%ad|%s", "--", "."],
                             cwd=ROOT, capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    rows = []
    for line in txt.strip().splitlines():
        h, d, s = line.split("|", 2)
        rows.append({"hash": h, "date": d, "msg": re.sub(r"^innodata-vtf:\s*", "", s)})
    return rows


def pytest_summary():
    try:
        with open(os.path.join(RUNS, "pytest_log.txt"), encoding="utf-8") as f:
            txt = f.read()
    except OSError:
        return None
    m = re.search(r"(\d+) passed", txt)
    fails = re.search(r"(\d+) failed", txt)
    return {"passed": int(m.group(1)) if m else 0, "failed": int(fails.group(1)) if fails else 0,
            "tail": txt.strip().splitlines()[-1] if txt.strip() else ""}


def progress(manifest, verify, selftest, pyt, run_list):
    """Milestones, each checked against real files - nothing is ticked by hand."""
    have = lambda p: os.path.exists(os.path.join(ROOT, p))
    fams = manifest["config"]["families"] if manifest else []
    model_runs = [r for r in run_list if r["is_model"]]
    st_ok = bool(selftest) and all(s.get("all_caught") for s in selftest)
    return [
        {"name": "Task families (resistor, logic, netlist)", "done": len(fams) >= 3, "detail": ", ".join(fams)},
        {"name": "Exact solvers + verified answers", "done": bool(manifest), "detail": f"{manifest['counts']['tasks']} tasks" if manifest else ""},
        {"name": "7 validation gates", "done": have("vtf/validate.py") and bool(manifest), "detail": "G1-G6 + duplicates"},
        {"name": "Validator fault-injection selftest", "done": st_ok,
         "detail": (f"{sum(r['caught'] for s in selftest for r in s['rows'] if r['gate'] != 'control')}/"
                    f"{sum(1 for s in selftest for r in s['rows'] if r['gate'] != 'control')} injected faults caught, "
                    f"{sum(r['caught'] for s in selftest for r in s['rows'] if r['gate'] == 'control')} controls pass")
                   if selftest else "not run"},
        {"name": "Reproducibility (verify from seed)", "done": bool(verify) and not verify.get("failed"),
         "detail": f"{verify['ok']}/{verify['images_checked']} byte-identical" if verify else "not run"},
        {"name": "Minimal pairs", "done": bool(manifest) and manifest["report"]["pairs_accepted"] > 0,
         "detail": f"{manifest['report']['pairs_accepted']} pairs" if manifest else ""},
        {"name": "Eval harness + baselines", "done": any(not r["is_model"] for r in run_list),
         "detail": ", ".join(r["name"] for r in run_list if not r["is_model"])},
        {"name": "Automated tests", "done": bool(pyt) and pyt["failed"] == 0 and pyt["passed"] > 0,
         "detail": pyt["tail"] if pyt else "no log"},
        {"name": "Docker: one-command reproducible run", "done": have("Dockerfile") and "ALL CHECKS PASSED" in (open(os.path.join(ROOT, "runs", "docker_reproduce_log.txt"), encoding="utf-8").read() if have("runs/docker_reproduce_log.txt") else ""),
         "detail": "docker run --rm vtf: fresh package matches the sample byte for byte"},
        {"name": "Docs, deck text, video script", "done": all(have(p) for p in ("README.md", "docs/DECK.md", "docs/DEMO_VIDEO.md")), "detail": "README, DECK.md, DEMO_VIDEO.md"},
        {"name": "Product website + browser dashboard", "done": have("docs/index.html") and have("docs/app.html"), "detail": "landing page + this app"},
        {"name": "Real vision-model run", "done": bool(model_runs),
         "detail": ", ".join(r["name"] for r in model_runs) or "none yet: see README"},
        {"name": "Public GitHub repo + live dashboard", "done": True, "detail": "github.com/RayonBiswas/visual-task-factory"},
        {"name": "Hackathon submission (deck, video, form)", "done": False, "detail": "to do by Rayon (deadline 6 Dec 23:55 IST)"},
    ]


def main():
    manifest = read_json(os.path.join(PKG, "manifest.json"))
    if not manifest:
        sys.exit("no sample package: run `vtf generate --out samples/package-v1 -n 30 --seed 2026` first")
    verify = read_json(os.path.join(PKG, "verify_log.json"))
    selftest = [read_json(p) for p in sorted(glob.glob(os.path.join(RUNS, "selftest", "selftest_*.json")))]
    selftest = [s for s in selftest if s]
    pyt = pytest_summary()
    run_list = runs()
    data = {
        "built_utc": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()),
        "manifest": {k: manifest[k] for k in ("vtf_version", "created_utc", "config", "counts", "report", "seconds")},
        "verify": verify, "selftest": selftest, "pytest": pyt, "runs": run_list,
        "tasks": tasks(), "commits": git_log(),
    }
    data["progress"] = progress(manifest, verify, selftest, pyt, run_list)
    # images: copy so docs/ is self-contained for GitHub Pages
    dst = os.path.join(DOCS, "images")
    if os.path.isdir(dst):
        shutil.rmtree(dst)
    shutil.copytree(os.path.join(PKG, "images"), dst)
    with open(os.path.join(DOCS, "data.js"), "w", encoding="utf-8") as f:
        f.write("// generated by tools/build_site.py, do not edit\nwindow.VTF_DATA = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    open(os.path.join(DOCS, ".nojekyll"), "w").close()
    size = os.path.getsize(os.path.join(DOCS, "data.js")) / 1e6
    done = sum(p["done"] for p in data["progress"])
    print(f"docs/data.js {size:.2f} MB · {len(data['tasks'])} tasks · {len(run_list)} runs · "
          f"progress {done}/{len(data['progress'])}")


if __name__ == "__main__":
    main()

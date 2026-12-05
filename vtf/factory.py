"""The factory: sample -> render -> solve -> validate -> package.

Output package layout::

    <out>/images/<scene>.png
    <out>/tasks.jsonl            one Task per line (question, verified answer, spec, ...)
    <out>/manifest.json          config, counts, sha256 of every file, dataset report
    <out>/validation_log.jsonl   one line per scene attempt: passed / rejected + reasons
    <out>/VALIDATION.md          human-readable validation summary
"""
from __future__ import annotations

import hashlib
import json
import os
import random
import time
from collections import Counter, defaultdict

from . import __version__
from .core import Family, Task, all_families, get_family, stable_id
from .validate import check_answer, check_layout, sha256_file

MAX_ATTEMPTS = 25


def derive_seed(*parts) -> int:
    return int(hashlib.sha256(":".join(map(str, parts)).encode()).hexdigest()[:12], 16)


def difficulty_for(i: int, n: int, base_seed: int) -> float:
    """Stratified difficulty: spread scenes evenly over [0, 1] with a little jitter."""
    r = random.Random(derive_seed(base_seed, "diff", i))
    return round(min(1.0, max(0.0, (i + r.random()) / max(n, 1))), 3)


def build_scene(fam: Family, seed: int, difficulty: float):
    """Pure function of (family, seed, difficulty): used by generation AND by verify."""
    spec = fam.sample(random.Random(seed), difficulty)
    return spec


def scene_tasks(fam: Family, spec: dict, seed: int):
    return fam.make_tasks(spec, random.Random(derive_seed(seed, "q")))


def _task_objs(fam, spec, seed, difficulty, scene_id, image_rel, img_sha, pair_of=None, perturbation=None):
    dscore, factors = fam.difficulty_of(spec)
    out = []
    for qi, (q, ans, skill) in enumerate(scene_tasks(fam, spec, seed)):
        tid = f"{scene_id}-q{qi}"
        out.append(Task(
            task_id=tid, family=fam.name, question=q, answer=ans, spec=spec,
            difficulty=dscore, difficulty_factors=factors, seed=seed, image=image_rel,
            skill=skill, pair_of=pair_of, perturbation=perturbation, text_spec=fam.describe(spec),
            meta={"image_sha256": img_sha, "requested_difficulty": difficulty,
                  "template": template_of(q), "scene": scene_id},
        ))
    return out


def template_of(q: str) -> str:
    """Question template = question with labels/numbers masked (for balance stats)."""
    import re
    q = re.sub(r"\bterminal [A-Z]\b", "terminal <id>", q)
    return re.sub(r"\b(R|G)#", "<id>", re.sub(r"\d+", "#", q))


def generate(out: str, families: list[str] | None = None, n: int = 20, seed: int = 0,
             pairs: float = 0.5, log=print) -> dict:
    t0 = time.time()
    fams = [get_family(f) for f in (families or sorted(all_families()))]
    os.makedirs(os.path.join(out, "images"), exist_ok=True)
    tasks: list[Task] = []
    vlog = []
    seen_specs = set()
    for fam in fams:
        for i in range(n):
            difficulty = difficulty_for(i, n, derive_seed(seed, fam.name))
            for attempt in range(MAX_ATTEMPTS):
                s = derive_seed(seed, fam.name, i, attempt)
                res = _make_scene(fam, s, difficulty, out, pairs, seen_specs)
                vlog.append({"family": fam.name, "index": i, "attempt": attempt, "seed": s,
                             "difficulty": difficulty, **{k: v for k, v in res.items() if k != "tasks"}})
                if res["status"] == "accepted":
                    tasks.extend(res["tasks"])
                    break
            else:
                log(f"[warn] {fam.name}#{i}: no valid scene after {MAX_ATTEMPTS} attempts")
        log(f"{fam.name}: {sum(t.family == fam.name for t in tasks)} tasks")

    with open(os.path.join(out, "tasks.jsonl"), "w", encoding="utf-8") as f:
        for t in tasks:
            f.write(json.dumps(t.to_json(), ensure_ascii=False) + "\n")
    with open(os.path.join(out, "validation_log.jsonl"), "w", encoding="utf-8") as f:
        for row in vlog:
            f.write(json.dumps(row) + "\n")
    report = dataset_report(tasks, vlog)
    manifest = {
        "name": "Visual Task Factory package", "vtf_version": __version__,
        "created_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "config": {"families": [f.name for f in fams], "scenes_per_family": n, "seed": seed, "pairs": pairs},
        "counts": {"tasks": len(tasks), "images": len({t.image for t in tasks}),
                   "by_family": dict(Counter(t.family for t in tasks))},
        "report": report,
        "files": {t.image: t.meta["image_sha256"] for t in tasks},
        "seconds": round(time.time() - t0, 2),
    }
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    with open(os.path.join(out, "VALIDATION.md"), "w", encoding="utf-8") as f:
        f.write(validation_markdown(manifest, vlog))
    return manifest


def _make_scene(fam, seed, difficulty, out, pairs, seen_specs) -> dict:
    spec = build_scene(fam, seed, difficulty)
    key = hashlib.sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()
    if key in seen_specs:
        return {"status": "rejected", "reasons": ["duplicate scene"]}
    # G2: determinism of spec and answers
    if build_scene(fam, seed, difficulty) != spec:
        return {"status": "rejected", "reasons": ["G2 spec not deterministic"]}
    t1 = scene_tasks(fam, spec, seed)
    t2 = scene_tasks(fam, spec, seed)
    if [(q, a.value) for q, a, _ in t1] != [(q, a.value) for q, a, _ in t2]:
        return {"status": "rejected", "reasons": ["G2 answers not deterministic"]}
    reasons = [f"G1 {e}" for _, a, _ in t1 if (e := check_answer(a))]
    scene_id = f"{fam.name}-{stable_id(fam.name, seed)}"
    rel = f"images/{scene_id}.png"
    path = os.path.join(out, rel)
    layout = fam.render(spec, path)
    reasons += check_layout(fam, spec, layout)
    sha = sha256_file(path)
    # G3: render determinism
    tmp = path + ".check.png"
    fam.render(spec, tmp)
    if sha256_file(tmp) != sha:
        reasons.append("G3 render not deterministic")
    os.remove(tmp)
    if reasons:
        os.remove(path)
        return {"status": "rejected", "reasons": reasons}
    seen_specs.add(key)
    tasks = _task_objs(fam, spec, seed, difficulty, scene_id, rel, sha)
    out_info = {"status": "accepted", "scene": scene_id, "tasks_made": len(tasks)}

    # minimal pair
    prng = random.Random(derive_seed(seed, "pair"))
    if pairs > 0 and prng.random() < pairs:
        pert = fam.perturb(spec, prng)
        if pert:
            vspec, desc = pert
            vid = f"{scene_id}-v"
            vrel = f"images/{vid}.png"
            vlayout = fam.render(vspec, os.path.join(out, vrel))
            verrs = check_layout(fam, vspec, vlayout)
            if verrs:
                os.remove(os.path.join(out, vrel))
                out_info["pair"] = {"status": "rejected", "reasons": verrs}
            else:
                vsha = sha256_file(os.path.join(out, vrel))
                vtasks = _task_objs(fam, vspec, seed, difficulty, vid, vrel, vsha,
                                    pair_of=scene_id, perturbation=desc)
                base_by_q = {t.question: t for t in tasks}
                kept = []
                for vt in vtasks:
                    bt = base_by_q.get(vt.question)
                    if bt is None:
                        continue
                    changed = vt.answer.value != bt.answer.value
                    vt.meta["answer_changed"] = changed
                    vt.meta["base_task"] = bt.task_id
                    kept.append(vt)
                # G6: the perturbation must change at least one answer
                if any(v.meta["answer_changed"] for v in kept):
                    tasks.extend(kept)
                    out_info["pair"] = {"status": "accepted", "perturbation": desc,
                                        "changed": sum(v.meta["answer_changed"] for v in kept)}
                else:
                    os.remove(os.path.join(out, vrel))
                    out_info["pair"] = {"status": "rejected", "reasons": ["G6 perturbation changed no answer"]}
    out_info["tasks"] = tasks
    return out_info


def dataset_report(tasks: list[Task], vlog: list[dict]) -> dict:
    by_tpl = defaultdict(list)
    for t in tasks:
        by_tpl[t.meta["template"]].append(str(t.answer.value))
    balance = {}
    for tpl, vals in by_tpl.items():
        c = Counter(vals)
        top, cnt = c.most_common(1)[0]
        balance[tpl] = {"n": len(vals), "distinct_answers": len(c), "majority_answer": top,
                        "majority_share": round(cnt / len(vals), 3)}
    blind = sum(b["majority_share"] * b["n"] for b in balance.values()) / max(1, len(tasks))
    rejected = Counter()
    for row in vlog:
        for r in row.get("reasons", []):
            rejected[r.split(":")[0]] += 1
    return {
        "scenes_tried": len(vlog),
        "scenes_accepted": sum(r["status"] == "accepted" for r in vlog),
        "rejections_by_reason": dict(rejected),
        "pairs_accepted": sum(1 for r in vlog if r.get("pair", {}).get("status") == "accepted"),
        "blind_majority_baseline_accuracy": round(blind, 3),
        "answer_balance_by_template": balance,
        "skills": dict(Counter(t.skill for t in tasks)),
        "difficulty_histogram": dict(sorted(Counter(round(t.difficulty, 1) for t in tasks).items())),
    }


def validation_markdown(manifest: dict, vlog: list[dict]) -> str:
    r = manifest["report"]
    lines = [
        "# Validation report", "",
        f"Generated {manifest['created_utc']} by vtf {manifest['vtf_version']} "
        f"(config: `{json.dumps(manifest['config'])}`) in {manifest['seconds']} s.", "",
        f"- Scenes tried: **{r['scenes_tried']}**, accepted: **{r['scenes_accepted']}**, "
        f"minimal pairs accepted: **{r['pairs_accepted']}**",
        f"- Tasks: **{manifest['counts']['tasks']}** over **{manifest['counts']['images']}** images",
        f"- Blind baseline (always answer the most common answer of each question template): "
        f"**{r['blind_majority_baseline_accuracy']:.1%}**", "",
        "## Rejections by gate", "",
        "| gate / reason | count |", "|---|---|",
    ]
    for k, v in sorted(r["rejections_by_reason"].items()) or [("(none)", 0)]:
        lines.append(f"| {k} | {v} |")
    lines += ["", "## Answer balance per question template", "",
              "| template | n | distinct answers | majority share |", "|---|---|---|---|"]
    for tpl, b in sorted(r["answer_balance_by_template"].items()):
        lines.append(f"| {tpl} | {b['n']} | {b['distinct_answers']} | {b['majority_share']:.0%} |")
    lines += ["", "## Gates", "",
              "G1 schema · G2 determinism (spec + answers re-derived from seed) · G3 byte-identical "
              "re-render · G4 no overlapping/out-of-canvas labels · G5 every label implied by the spec "
              "is drawn and nothing else · G6 minimal-pair variant changes at least one answer · "
              "duplicate scenes rejected.", ""]
    return "\n".join(lines)


def verify(package: str, limit: int | None = None) -> dict:
    """Rebuild tasks from their seeds and check spec, answers and image bytes match."""
    import tempfile
    ok, bad = 0, []
    with open(os.path.join(package, "tasks.jsonl"), encoding="utf-8") as f:
        rows = [Task.from_json(json.loads(l)) for l in f]
    seen = set()
    for t in rows:
        if t.image in seen:
            continue
        if limit and len(seen) >= limit:
            break
        seen.add(t.image)
        fam = get_family(t.family)
        spec = build_scene(fam, t.seed, t.meta["requested_difficulty"])
        if t.pair_of:
            prng = random.Random(derive_seed(t.seed, "pair"))
            prng.random()
            spec, _ = fam.perturb(spec, prng)
        problems = []
        if spec != t.spec:
            problems.append("spec differs")
        answers = {q: a.value for q, a, _ in scene_tasks(fam, spec, t.seed)}
        for u in rows:
            if u.image == t.image and answers.get(u.question) != u.answer.value:
                problems.append(f"answer differs: {u.task_id}")
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "x.png")
            fam.render(spec, p)
            if sha256_file(p) != t.meta["image_sha256"] or sha256_file(os.path.join(package, t.image)) != t.meta["image_sha256"]:
                problems.append("image hash differs")
        if problems:
            bad.append({"image": t.image, "problems": problems})
        else:
            ok += 1
    return {"images_checked": len(seen), "ok": ok, "failed": bad}

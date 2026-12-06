"""Command line: vtf generate | verify | eval | families"""
from __future__ import annotations

import argparse
import json
import sys


def main(argv=None):
    p = argparse.ArgumentParser(prog="vtf", description="Visual Task Factory")
    sub = p.add_subparsers(dest="cmd", required=True)

    g = sub.add_parser("generate", help="generate a validated task package")
    g.add_argument("--out", required=True)
    g.add_argument("--families", nargs="*", help="default: all")
    g.add_argument("-n", type=int, default=20, help="scenes per family")
    g.add_argument("--seed", type=int, default=0)
    g.add_argument("--pairs", type=float, default=0.5, help="share of scenes that get a minimal-pair variant")

    v = sub.add_parser("verify", help="rebuild every image and answer from its seed and compare hashes")
    v.add_argument("package")
    v.add_argument("--limit", type=int)

    e = sub.add_parser("eval", help="run a model (or baseline) over a package")
    e.add_argument("package")
    e.add_argument("--backend", default="oracle", help="oracle | random | blind-majority | claude[:model[:effort]] | hf:<org/model> (local, use --workers 1)")
    e.add_argument("--out", required=True)
    e.add_argument("--conditions", nargs="*", default=["image"], choices=["image", "image+text", "text"])
    e.add_argument("--limit", type=int, help="max tasks (stratified by family and difficulty)")
    e.add_argument("--families", nargs="*")
    e.add_argument("--workers", type=int, default=4)

    st = sub.add_parser("selftest", help="inject one fault per validation gate and check it is caught")
    st.add_argument("--out", default="runs/selftest")

    sub.add_parser("families", help="list task families")
    a = p.parse_args(argv)

    if a.cmd == "generate":
        from .factory import generate
        m = generate(a.out, a.families, a.n, a.seed, a.pairs)
        print(json.dumps({"counts": m["counts"], "seconds": m["seconds"],
                          "rejections": m["report"]["rejections_by_reason"],
                          "blind_baseline": m["report"]["blind_majority_baseline_accuracy"]}, indent=2))
    elif a.cmd == "verify":
        from .factory import verify
        r = verify(a.package, a.limit)
        print(json.dumps(r, indent=2))
        return 0 if not r["failed"] else 1
    elif a.cmd == "eval":
        from .eval.harness import run, summarize
        rows = run(a.package, a.backend, a.out, a.conditions, a.limit, a.workers, a.families)
        s = summarize(rows)
        print(json.dumps({"overall": s["overall"], "see_or_think": s["see_or_think"], "pairs": s["pairs"]},
                         indent=2, default=str))
        print(f"report: {a.out}/REPORT.md")
    elif a.cmd == "selftest":
        import os
        from .core import all_families
        from .selftest import run_selftest, selftest_markdown
        res = [run_selftest(a.out, f) for f in sorted(all_families())]
        md = selftest_markdown(res)
        os.makedirs(a.out, exist_ok=True)
        with open(os.path.join(a.out, "SELFTEST.md"), "w") as f:
            f.write(md)
        print(md)
        return 0 if all(r["all_caught"] for r in res) else 1
    elif a.cmd == "families":
        from .core import all_families
        for name, f in sorted(all_families().items()):
            print(f"{name:10s} {f.title}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

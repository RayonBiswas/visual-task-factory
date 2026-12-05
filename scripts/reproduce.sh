#!/usr/bin/env bash
# One command that rebuilds and checks everything. Exits non-zero if any step fails.
# Usage: bash scripts/reproduce.sh   (or: docker run --rm vtf)
set -euo pipefail
OUT=${OUT:-out/repro}
vtf() { python -m vtf.cli "$@"; }
step() { printf '\n=== %s ===\n' "$1"; }
t0=$(date +%s)

step "1/6 unit tests"
python -m pytest -q

step "2/6 generate a fresh package from seed 2026 (90 scenes + minimal pairs)"
vtf generate --out "$OUT" -n 30 --seed 2026

step "3/6 the fresh package matches the shipped sample, file for file"
python - "$OUT" samples/package-v1 <<'PY'
import json, sys
a, b = sys.argv[1], sys.argv[2]
ma, mb = (json.load(open(f"{p}/manifest.json")) for p in (a, b))
ia, ib = ma["files"], mb["files"]
same = ia == ib
ta = [json.loads(l)["answer"] for l in open(f"{a}/tasks.jsonl")]
tb = [json.loads(l)["answer"] for l in open(f"{b}/tasks.jsonl")]
print(f"images: {len(ia)} vs {len(ib)}, sha256 identical: {same}; answers identical: {ta == tb} ({len(ta)} tasks)")
sys.exit(0 if same and ta == tb else 1)
PY

step "4/6 verify: rebuild every image and answer from its seed"
vtf verify samples/package-v1 | python -c "import json,sys; r=json.load(sys.stdin); print(f\"{r['ok']}/{r['images_checked']} byte-identical, failed: {r['failed']}\"); sys.exit(1 if r['failed'] else 0)"

step "5/6 validator selftest: inject one fault per gate, each must be caught"
vtf selftest --out "$OUT-selftest" > /dev/null
python - "$OUT-selftest" <<'PY'
import glob, json, sys
rows = [r for f in glob.glob(f"{sys.argv[1]}/selftest_*.json") for r in json.load(open(f))["rows"] if r["gate"] != "control"]
caught = sum(r["caught"] for r in rows)
print(f"{caught}/{len(rows)} injected faults caught")
sys.exit(0 if rows and caught == len(rows) else 1)
PY

step "6/6 offline baselines (no API key needed)"
for b in oracle blind-majority random; do
  vtf eval samples/package-v1 --backend "$b" --conditions image text --out "$OUT-$b" > /dev/null
  python - "$OUT-$b/summary.json" "$b" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))["overall"]
print(f"{sys.argv[2]:>15}: " + ", ".join(f"{c} {v[0]*100:.1f}% (n={v[1]})" for c, v in s.items()))
PY
done

printf '\nALL CHECKS PASSED in %ss\n' "$(( $(date +%s) - t0 ))"

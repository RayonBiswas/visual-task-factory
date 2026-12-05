# Solution deck content (paste into the official Hack2skill PPT template)

Track: **Visual Task Factory** · Project: **VTF: Circuit Vision Task Factory**

---

## 1. Brief about the idea

VTF is a factory that generates unlimited synthetic **electronics diagrams** (resistor networks,
logic-gate circuits, wire crossing/junction netlists) together with questions whose answers are
**computed by an exact solver** from the scene spec, never from the image or a model.

Every image passes 7 validation gates before it ships. An evaluation harness then shows where a
vision-language model fails, whether the failure is in **seeing** (perception) or **thinking**
(reasoning), and **which specific mistake** caused it.

> One line: an unlimited, contamination-proof factory of electronics visual tasks whose every
> answer, and every error label, is computed by an exact solver, and that tells you not just that a
> vision model failed but whether it failed to see or failed to think.

## 2. Opportunity and USP

**Problem.** Visual benchmarks are scraped once, leak into training data, are labelled by hand
(noisy, expensive), and report one accuracy number that doesn't say *why* a model failed.

**How VTF differs**

1. **Answers are proved, not annotated.** Rational arithmetic, boolean simulation and union-find;
   tolerance-aware grading. Zero labelling cost, zero label noise.
2. **See or think?** The same item is asked as image, image + exact text, and text only, so every
   error is split into perception vs reasoning.
3. **Error labels are computed too.** The solver pre-computes the answers produced by named
   mistakes (value misread ×10, series/parallel swapped, NOT bubble missed, crossing read as a
   junction). A wrong answer is automatically tagged with its cause.
4. **Minimal pairs.** One visual change that must flip the answer; credit only if both are right.
5. **The validator is tested.** Fault injection proves each gate catches its fault (21/21).
6. **Contamination-proof.** New seed, new dataset; any item rebuilds byte for byte from its seed.

**Why circuits:** dense, rule-governed images where a single dot or digit changes the answer,
useful for EDA copilots, engineering education and hardware debugging, and new ground compared
with chart and scene benchmarks.

## 3. Solution features

- 3 task families (plugin architecture, 180–310 lines each), 13 question types, 6 skills
  (counting, symbol recognition, circuit tracing, circuit reasoning, boolean reasoning, connectivity)
- Difficulty knobs per family → a 0–1 score, stratified sampling across the range
- 7 validation gates + dataset balance report + blind baseline
- Minimal-pair generator with must-change check
- `vtf verify`: rebuild every image and answer from its seed, sha256 compared
- `vtf selftest`: fault injection for every gate
- Evaluation harness: Claude (Anthropic SDK) + oracle, random and blind baselines; 3 conditions;
  resumable; Markdown, HTML and JSON reports
- Error taxonomy computed from the solver
- Visual: `docs/gallery.png` (one task per family with its verified answer)

## 4. Process flow

```
seed + difficulty
   → sample scene spec (JSON)
   → render PNG (label boxes recorded)
   → exact solver → questions + verified answers + error signatures
   → gates G1–G6 + duplicate check ──fail──► log reason, resample
   → minimal-pair variant (one visual change) → render → solve → G6
   → package: images/, tasks.jsonl, manifest.json (sha256), VALIDATION.md
   → eval harness: model answers under image | image+text | text
   → grade (tolerant parser) → diagnose (match error signatures)
   → report: accuracy by family / skill / difficulty, see-or-think split,
             pair accuracy, error taxonomy
```

Use case: an AI-evaluation team generates a fresh 1,000-task package per model release, runs the
harness, and gets a failure report that says "perception: misses junction dots in 41% of
connectivity items" instead of just "62% accuracy".

## 5. Architecture

```
            ┌──────────────── vtf.core ────────────────┐
            │ Task / Answer schema · grader · registry │
            └────────┬─────────────────────────┬───────┘
   vtf.families      │                         │      vtf.eval
 ┌───────────────┐   │   vtf.factory           │   ┌──────────────────────┐
 │ resistor      │──►│ generate · package      │──►│ backends: Claude SDK │
 │ logic         │   │ verify · dataset report │   │ oracle/random/blind  │
 │ netlist       │   └──────────┬──────────────┘   │ harness: conditions, │
 │ (+ plugins)   │              │                  │ pairs, diagnosis,    │
 └──────┬────────┘   vtf.validate (G1–G6)          │ reports (MD/HTML)    │
        │            vtf.selftest (fault inject)   └──────────────────────┘
  vtf.render (PIL + label boxes)
```

CPU only, pure Python + Pillow; the Anthropic SDK is optional (evaluation only).

## 6. Technologies used

Python 3.10+ (tested on 3.13), Pillow (rendering), `fractions` (exact arithmetic), pytest, Anthropic Python SDK
(Claude Opus 5.5 / Sonnet 5.5 for evaluation), JSONL/Markdown/HTML outputs, Git/GitHub.

## 7. Hackathon deliverables

| Deliverable | Where |
|---|---|
| Runnable source code | `vtf/` · `pip install -e .` · CLI `vtf` |
| Sample task packages | `samples/package-v1/`: 573 tasks, 140 images, seed 2026 |
| Validation test logs | `samples/package-v1/VALIDATION.md`, `validation_log.jsonl`, `verify_log.json`, `runs/selftest/SELFTEST.md`, `runs/pytest_log.txt` |
| Technical documentation | `README.md`, this file, `docs/brainstorm.md` |
| Working prototype demo | `vtf generate → verify → selftest → eval` (video) |
| Evaluation reports | `runs/*/REPORT.md` (baselines; model runs once an API key is set) |

## (Optional) Estimated cost

Generation is effectively free: about 100 tasks per second on a laptop CPU. Evaluation cost is
model tokens only: one image task is ~1.5k input tokens; 1,000 tasks × 3 conditions on Claude
Sonnet 5.5 is roughly a few US dollars (measure on a 20-task pilot first).

## Results slide (fill in after the model run)

- Overall accuracy per condition (image / image+text / text) vs blind 27% and random 18%
- See-or-think split (perception vs reasoning failures)
- Top 3 diagnosed errors per family
- Accuracy vs difficulty curve
- Pair accuracy vs item accuracy (consistency gap)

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
- Evaluation harness: Claude (Anthropic SDK), any Hugging Face vision model run locally on CPU
  (`--backend hf:<model>`), plus oracle, random and blind baselines; 3 conditions; resumable;
  Markdown, HTML and JSON reports
- Live website with a drag-and-drop evaluator: drop in Claude or any OpenAI-compatible model
  (OpenAI, OpenRouter, Ollama, LM Studio) and it is graded in the browser by an exact port of the
  Python grader (12,281 parity cases)
- **Already tested on real models:** Qwen2-VL-2B and SmolVLM-500M (results slide)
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
harness, and gets a failure report instead of one number. Real example from our run: Qwen2-VL-2B
scores 36.5%, but the report also says it read a NAND gate as AND 20 times, missed junction dots
14 times, and got both images of a minimal pair right 0 times out of 20.

## 5. Architecture

```
            ┌──────────────── vtf.core ────────────────┐
            │ Task / Answer schema · grader · registry │
            └────────┬─────────────────────────┬───────┘
   vtf.families      │                         │      vtf.eval
 ┌───────────────┐   │   vtf.factory           │   ┌──────────────────────┐
 │ resistor      │──►│ generate · package      │──►│ backends: Claude SDK │
 │ logic         │   │ verify · dataset report │   │ HF local · baselines │
 │ netlist       │   └──────────┬──────────────┘   │ harness: conditions, │
 │ (+ plugins)   │              │                  │ pairs, diagnosis,    │
 └──────┬────────┘   vtf.validate (G1–G6)          │ reports (MD/HTML)    │
        │            vtf.selftest (fault inject)   └──────────────────────┘
  vtf.render (PIL + label boxes)
```

CPU only, pure Python + Pillow; the Anthropic SDK and transformers are optional (evaluation only).
Website (`docs/`, GitHub Pages): landing page + dashboard + in-browser evaluator (`evaluator.js`).

## 6. Technologies used

Python 3.12 (also tested on 3.13), Pillow (rendering, bundled DejaVu fonts), `fractions` (exact
arithmetic), pytest, Docker (one-command reproduction), Anthropic Python SDK (Claude for
evaluation), Hugging Face transformers + PyTorch on CPU (Qwen2-VL-2B-Instruct and
SmolVLM-500M-Instruct, both Apache-2.0), HTML/CSS/JavaScript website on GitHub Pages,
JSONL/Markdown/HTML outputs, Git/GitHub. Claude Code was used as a coding assistant.

## 7. Hackathon deliverables

| Deliverable | Where |
|---|---|
| Runnable source code | `vtf/` · `pip install -e .` · CLI `vtf` |
| Sample task packages | `samples/package-v1/`: 573 tasks, 140 images, seed 2026 |
| Validation test logs | `samples/package-v1/VALIDATION.md`, `validation_log.jsonl`, `verify_log.json`, `runs/selftest/SELFTEST.md`, `runs/pytest_log.txt` |
| Technical documentation | `docs/TECHNICAL.md` (answers every Track 2 question), `README.md`, this file |
| Live website | https://rayonbiswas.github.io/visual-task-factory/ ("The brief, answered" + drop-box evaluator) |
| Working prototype demo | `vtf generate → verify → selftest → eval` (video) |
| Evaluation reports | `runs/hf-Qwen2-VL-2B-Instruct/`, `runs/hf-SmolVLM-500M-Instruct/`, `runs/baseline-*/` (REPORT.md, report.html, results.jsonl) |

## (Optional) Estimated cost

Generation is effectively free: about 100 tasks per second on a laptop CPU. Evaluation cost is
model tokens only: one image task is ~1.5k input tokens; 1,000 tasks × 3 conditions on Claude
Sonnet 5.5 is roughly a few US dollars (measure on a 20-task pilot first). Open models cost
nothing but CPU time: our 2B-parameter run took about 15 s per image answer on a 4-core CPU,
about one hour for 252 answers.

## Results slide: real vision-model run

Two open vision-language models, run locally on a 4-core CPU (greedy decoding), 126 tasks spread
across all 3 families and the difficulty range. Every task asked twice: with the image, and with
an exact text description instead.

| | Image | Text only | Minimal pairs, both right |
|---|---|---|---|
| Exact solver | 100% | 100% | 20 / 20 |
| **Qwen2-VL-2B** | **36.5%** | 37.3% | **0 / 20** |
| Blind guess (same tasks) | 28.6% | | |
| **SmolVLM-500M** | **21.4%** | 30.2% | **1 / 20** |
| Random guess (same tasks) | 16.7% | | |

**Four findings**

1. **Barely above guessing.** The 2B model is 8 points above blind guessing; the 0.5B model is below it.
2. **Minimal pairs expose the guessing.** Item accuracy of 21-37%, but only 1 of 40 pair tests had
   both images right: the right answers do not change when the image changes.
3. **See or think.** SmolVLM: 22 image answers wrong where the text answer was right (perception)
   and 77 wrong both ways (reasoning). Qwen2-VL on logic gates: 50% from text, 29% from the image.
4. **The costly mistakes, named automatically:** NAND read as AND (20 and 15 times), a junction dot
   missed (14 and 10), and every crossing read as a junction (12, SmolVLM).

Per-family, image vs text: Qwen2-VL logic 29% / 50%, netlist 48% / 27%, resistor 32% / 35%;
SmolVLM logic 33% / 43%, netlist 16% / 34%, resistor 15% / 12%.

Takeaway: VTF separates a model that reads circuits from one that guesses, and says which detail
it misses. Frontier models are tested the same way, by CLI or in the website's drop box.

Honest limits: 126 tasks is a pilot; per-difficulty bins (5 to 36 tasks each) are too small for a
trend. Small models often skip the `ANSWER:` line; in 2 of 504 replies, an echoed description was
graded right by chance (under 0.5%).

# Visual Task Factory (VTF)

**Innodata AI Hackathon 2026 · Track 2: Visual Problem & Model Evaluation** · Team **Leosara** (Rayon Biswas, lead; Piyush Patil; Shivlal Murmu)

**Live dashboard:** https://rayonbiswas.github.io/visual-task-factory/ · **Code:** https://github.com/RayonBiswas/visual-task-factory · **Demo video:** https://youtu.be/n1K9A7r4Unk

An unlimited, contamination-proof factory of electronics visual reasoning tasks. Every answer,
and every error label, is computed by an exact solver from the scene specification, never from
the image and never by a model. The harness tells you not only **that** a vision model failed but
**whether it failed to see or failed to think**, and **which mistake** it made.

![Sample tasks](docs/gallery.png)

**Evaluate any AI live on the website:** drag Claude or any OpenAI-compatible model into the box on the [Evaluation tab](https://rayonbiswas.github.io/visual-task-factory/app.html#/eval), or drop a file of answers; grading runs in the browser with an exact port of the Python grader (`docs/evaluator.js`, checked by `tests/test_js_parity.py`).

**Technical explanation** (application, why errors matter, design, validation, tools declared): [`docs/TECHNICAL.md`](docs/TECHNICAL.md)

**Headline result:** on 126 tasks, the open model Qwen2-VL-2B scores **36.5%** from the image, barely above a blind guess (28.6%), and gets **0 of 20** minimal pairs right. SmolVLM-500M scores 21.4%, below the blind guess. Details in [Results](#results-so-far).

## Why circuits

Circuit diagrams are dense, rule-governed images where one pixel-level detail (a junction dot, a
negation bubble, "470" vs "47") changes the answer. That makes them:

- **exactly verifiable**: Ohm's law, boolean simulation and union-find give one correct answer;
- **hard for vision-language models**: published work finds models perceive circuit parts well but
  reason over them poorly, and confuse line crossings with connections;
- **useful**: reading schematics is a real engineering skill, and a model that can't do it
  can't be trusted in EDA, education or hardware-debugging assistants.

## What it does

```
 seed ──► sample(spec) ──► render(PNG) ──► solve(spec) ──► validate (7 gates) ──► package
              │                                                  │
              └──► perturb (minimal pair) ──► render ──► solve ──┘
                                                                  ▼
 package ──► eval harness (image │ image+text │ text) ──► grade ──► diagnose ──► report
```

| Stage | What happens |
|---|---|
| **Sample** | A family draws a random scene spec (JSON) from a seed and a difficulty in [0, 1]. Difficulty is stratified across the package. |
| **Render** | Deterministic PIL drawing; every text label's bounding box is recorded. |
| **Solve** | Exact solver on the spec: rational arithmetic (`fractions.Fraction`) for circuits, boolean simulation for logic, union-find for connectivity. |
| **Validate** | 7 gates (below). A scene that fails any gate is rejected and logged, then resampled. |
| **Minimal pairs** | Half the scenes get a variant with one small visual change (one resistor value, one input bit, one junction dot) that must change the answer. |
| **Package** | `images/`, `tasks.jsonl`, `manifest.json` (sha256 of every image), `validation_log.jsonl`, `VALIDATION.md`. |
| **Evaluate** | Any backend (Claude via the Anthropic SDK, plus offline baselines) answers each task under 3 conditions. |
| **Diagnose** | Each wrong answer is matched against answers the solver pre-computes for named mistakes. |

### Task families

| Family | Example questions | Solver | Difficulty knobs |
|---|---|---|---|
| `resistor`: series/parallel schematics | equivalent resistance A–B; current through R4 in mA; which resistor dissipates most power; how many resistors | exact fractions | resistor count, nesting depth, mixed Ω/kΩ units |
| `logic`: ANSI gate circuits | value at output Y; output of gate G3; gate type of G5; for how many of the 2ⁿ inputs is Y = 1 | boolean simulation, truth table | gates, depth, fan-out, gate-type labels hidden |
| `netlist`: wire crossings vs junctions | how many separate nets; is A connected to C; how many terminals connect to D | union-find (crossings without a dot never join) | wires, crossings, share of plain crossings |

Families are plugins (`vtf/families/*.py`). A family implements `sample`, `render`, `make_tasks`,
`perturb`, `describe` (text version of the scene), `difficulty_of`, `expected_labels` and
`error_signatures`, and gets validation, packaging, evaluation and reporting for free.

### Validation gates

| Gate | Check |
|---|---|
| G1 schema | legal answer type, finite exact numbers, choice answers among the choices |
| G2 determinism | re-sampling from the stored seed gives the identical spec and identical answers |
| G3 render hash | re-rendering gives a byte-identical PNG (sha256) |
| G4 layout | no overlapping labels, nothing outside the canvas (ambiguous images never ship) |
| G5 drawn = spec | the set of labels drawn equals the set the spec implies, no more and no less |
| G6 pair change | a minimal-pair variant changes at least one answer |
| dup | duplicate scenes rejected |

Plus dataset checks in `VALIDATION.md`: answer balance per question template and a **blind
baseline** (always give the most common answer for each template) so trivially guessable
templates are visible.

**The validator is itself tested.** `vtf selftest` injects one known fault per gate (wrong label
drawn, overlapping labels, pixel noise, seed ignored, no-op perturbation, invalid answer,
duplicate scenes) into each real family and checks the matching gate rejects it:
[`runs/selftest/SELFTEST.md`](runs/selftest/SELFTEST.md), 21/21 caught.

### Evaluation: see or think?

Each task can be asked three ways:

| Condition | Model gets |
|---|---|
| `image` | the image and the question (the benchmark) |
| `image+text` | the image, the exact text description, the question |
| `text` | only the text description and the question (pure reasoning control) |

Right from text but wrong from the image = **perception failure**; wrong from both = **reasoning
failure**. Minimal pairs are scored strictly: credit only if the base **and** the variant are right.

**Computed error taxonomy.** For each question the family pre-computes the answers produced by
specific mistakes, for example:

- resistor: a value misread ×10 or ÷10, series and parallel swapped at one node, all resistors summed;
- logic: a negation bubble missed (NAND read as AND), gate shapes confused (AND/OR), an input bit misread;
- netlist: a plain crossing read as a junction, a junction dot missed, every crossing read as connected.

A wrong answer that equals one of these gets that label, with no human annotation needed.

## Browser dashboard

The website has two parts, both plain HTML with no build step: a product page (`docs/index.html`: what it is, how it works, an interactive demo, task families, validation, results, quick start, FAQ) and the app (`docs/app.html`), a self-contained dashboard:

| Tab | What you can do |
|---|---|
| **Overview** | Key numbers, a **build progress** checklist computed from the real files (tests, selftest, verify, model runs), recent commits, one sample per family |
| **Explore tasks** | Browse all 573 tasks with filters (family, skill, difficulty, pair variants, text search); click a task for the large image, a "reveal verified answer" button, the other questions on that image, the exact text spec, provenance (seed, sha256) and every backend's answer with its diagnosed error |
| **Try it yourself** | A quiz: answer random tasks and get graded by a JavaScript port of the Python grader (same tolerances); compare your score with the baselines |
| **Minimal pairs** | Original vs variant side by side, the one change, and which answers flipped |
| **Validation** | Gates and rejections, difficulty histogram, skills, validator selftest (21/21 faults caught), answer balance per template |
| **Evaluation** | Accuracy per backend and condition, by family and by skill, see-or-think split and error taxonomy (filled in automatically after a model run) |

Also in the app: a **Play with it** card (tap a wire crossing to add a junction dot, drag a resistor value,
switch series/parallel, and watch the exact answer change), a quiz with streaks and an optional 20-second timer,
three ways to compare minimal pairs (side by side, swipe slider, blink), dark mode, and keyboard shortcuts (press `?`).

Open it: double-click `docs/index.html` (or `docs/app.html` for the dashboard), or serve it with `python -m http.server -d docs` and visit
`http://localhost:8000`. After generating a package or running an evaluation, refresh the data with
`python tools/build_site.py`.

**On GitHub:** served by GitHub Pages from `main` / `/docs` at
https://rayonbiswas.github.io/visual-task-factory/ (it updates a minute or two after each push).

## For judges: one command

```bash
docker build -t vtf .
docker run --rm vtf
```

This runs the unit tests, generates a fresh package from seed 2026, checks it matches the shipped sample file for
file (same sha256 for all 140 images, same 573 answers), rebuilds every image from its seed, breaks each validation
gate on purpose to show it is caught, and runs the offline baselines. It ends with `ALL CHECKS PASSED` (about 20 s).
Our own run: [`runs/docker_reproduce_log.txt`](runs/docker_reproduce_log.txt). Without Docker: `bash scripts/reproduce.sh`.

Images are identical on every machine because the DejaVu fonts ship inside the package (`vtf/fonts`, free licence)
and text uses Pillow's basic layout engine, whatever optional libraries are installed. The image was built and run
with Python 3.12 in Docker and matched a package made with Python 3.13 outside it.

To test a real vision model in the container: `docker run --rm -e ANTHROPIC_API_KEY vtf vtf eval samples/package-v1 --backend claude --conditions image image+text text --limit 120 --out runs/claude`

## Quick start

```bash
git clone https://github.com/RayonBiswas/visual-task-factory
cd visual-task-factory
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -e ".[dev,eval]"

vtf families
vtf generate --out out/pkg -n 30 --seed 2026       # ~5 s on a laptop CPU
vtf verify out/pkg                                  # rebuild every image + answer from its seed
vtf selftest                                        # fault-inject every gate
python -m pytest -q                                 # 21 tests

# offline baselines (no API key needed)
vtf eval out/pkg --backend blind-majority --out runs/blind --conditions image text

# a real vision model (Claude Opus 5.5 by default)
ant auth login                                      # or: export ANTHROPIC_API_KEY=...
vtf eval out/pkg --backend claude --out runs/claude --conditions image image+text text --limit 120
vtf eval out/pkg --backend claude:claude-sonnet-5-5:low --out runs/sonnet --limit 120

# a small open model from Hugging Face, locally on CPU (no API key)
pip install torch torchvision transformers
vtf eval samples/package-v1 --backend hf:Qwen/Qwen2-VL-2B-Instruct --workers 1 \
    --conditions image text --limit 120 --out runs/hf-Qwen2-VL-2B-Instruct
```

Each run writes `results.jsonl` (every reply, extracted answer, grade, diagnosis), `REPORT.md`,
`report.html` and `summary.json`. Runs resume where they stopped.

## Repository layout

```
vtf/core.py            Task/Answer model, answer extraction, tolerant grader, family registry
vtf/render.py          PIL toolkit that records every label's bounding box
vtf/families/          resistor.py, logic.py, netlist.py
vtf/validate.py        gates G1, G4, G5 (G2, G3, G6 run in factory.py)
vtf/factory.py         generate / package / dataset report / verify
vtf/selftest.py        fault injection for every gate
vtf/eval/backends.py   Claude (Anthropic SDK), Hugging Face local models (hf:), oracle, random, blind-majority
vtf/eval/harness.py    runner, see-or-think split, pair scoring, error taxonomy, reports
samples/package-v1/    573 tasks over 140 images (seed 2026) with validation + verify logs
runs/                  baseline runs, hf-* model runs, selftest log, pytest log
docs/                  website: product page (index.html, site.css, site.js) + app (app.html, app.js,
                       style.css), shared data.js and images/,
                       brainstorm.md (design research), DECK.md, DEMO_VIDEO.md, gallery.png
tools/build_site.py    rebuilds docs/data.js from the package, runs and git history
```

## Results so far

Sample package v1 (`samples/package-v1`, seed 2026): 90 scenes + 50 minimal-pair variants →
**573 tasks / 140 images in about 5 s on CPU**, 0 rejections, `vtf verify` 140/140 byte-identical.

| Backend | image | text | notes |
|---|---|---|---|
| oracle (truth) | 100% | 100% | grader accepts every verified answer |
| blind-majority | 27.2% | 27.2% | most common answer per template, no image |
| random | 17.8% | 17.5% | type-correct guess (deterministic seed) |

**Real vision models** (`runs/hf-*`): 126 tasks spread over all families and difficulty, run locally
on a 4-core CPU with greedy decoding. Baselines below are on the same 126 tasks.

| Model | image | text | minimal pairs, both right | top named mistakes |
|---|---|---|---|---|
| exact solver | 100% | 100% | 20 / 20 | |
| **Qwen2-VL-2B-Instruct** | **36.5%** | 37.3% | **0 / 20** | NAND read as AND (20), junction dot missed (14) |
| blind guess | 28.6% | | | |
| **SmolVLM-500M-Instruct** | **21.4%** | 30.2% | **1 / 20** | NAND read as AND (15), every crossing read as a junction (12) |
| random guess | 16.7% | | | |

Small open models barely beat guessing, and minimal pairs show their right answers are mostly
luck. Frontier models (Claude, GPT, Gemini) run the same way with `--backend claude` or in the
website's drop box. Full analysis: [`docs/TECHNICAL.md`](docs/TECHNICAL.md) section 7.

## Task format

One JSON object per line in `tasks.jsonl`:

```json
{"task_id": "resistor-1a2b3c4d5e6f-q0", "family": "resistor",
 "question": "What is the equivalent resistance between terminals A and B, in ohms?",
 "answer": {"type": "number", "value": "137/2", "unit": "ohm", "rel_tol": 0.01},
 "image": "images/resistor-1a2b3c4d5e6f.png", "skill": "circuit-reasoning",
 "difficulty": 0.47, "difficulty_factors": {"resistors": 7, "nesting_depth": 2, "mixed_units": false},
 "seed": 123456789, "pair_of": null, "perturbation": null,
 "text_spec": "Network between terminals A and B: ...",
 "spec": {"tree": {"...": "..."}, "volts": 5, "kilo": false},
 "meta": {"image_sha256": "...", "template": "...", "scene": "..."}}
```

## Licence

All rights reserved until the team chooses a licence.

# Technical explanation

Visual Task Factory (VTF), Innodata AI Hackathon 2026, Track 2: Visual Problem & Model Evaluation.
Each section below answers one part of the Track 2 problem statement. The same answers, with live
numbers, are on the website under **"The brief, answered"**.

## 1. Application and why errors matter

**Image family:** electronic circuit schematics, in three families: resistor networks, logic-gate
circuits, and wiring diagrams where wires cross with or without a junction dot.

**Application.** Vision-language models are being asked to read schematics in real work:

- **Engineering education:** AI tutors check a student's circuit from a photo of their homework.
- **Design review:** assistants answer questions about a schematic or a datasheet figure.
- **Digitising legacy drawings:** scanned paper schematics are turned into netlists for repair,
  maintenance or re-manufacture.
- **Field technicians:** a technician asks an assistant about the diagram inside a panel or appliance.

**Why errors matter.** In a schematic, one misread detail turns a fluent answer into a wrong
one, and nothing signals the mistake. VTF names the mistakes that cost money:

| Mistake (named automatically) | Consequence in practice |
|---|---|
| `crossing-read-as-junction` | two nets merged in the netlist: a short circuit on the built board |
| `junction-dot-missed` | a connection dropped: the circuit is open |
| `value-misread (x10)` / `(/10)` | 47 Ω read as 470 Ω: wrong current, an overheated or wrongly biased part |
| `negation-bubble-misread` | NAND read as AND: inverted control logic (e.g. an interlock enables when it should block) |
| `gate-shape-confusion`, `input-value-misread` | wrong truth table, so the decision downstream is wrong |
| `sum-of-all-resistors` | topology ignored: the model added the numbers it saw instead of reading the circuit |

## 2. How the synthetic examples represent the visual challenges

Each real-world difficulty is a parameter we control and record:

| Visual challenge in real schematics | How VTF reproduces it |
|---|---|
| A crossing and a junction differ by a dot a few pixels wide | `netlist`: grids of 3 to 7 wires each way; the chance of a dot falls from 0.45 to 0.25 as difficulty rises, so harder scenes have more plain crossings |
| Small numeric labels where one digit or suffix changes the value 10× | `resistor`: E-series values (47, 470, 4.7k, mixed Ω and kΩ) |
| Tiny symbol details | `logic`: NOT bubbles (AND vs NAND) and similar gate outlines (OR vs XOR) |
| Structure, not just symbols | nested series/parallel networks, multi-level gate circuits with fan-out, and long wire paths to trace |
| Varying complexity | difficulty in [0, 1] scales the number of parts, the depth and the number of crossings, and is stratified across each package and stored on every task |

**Minimal pairs** change exactly one of these details (one value, one input bit, one junction
dot) and must flip an answer (gate G6). This isolates each challenge: a model gets credit only if
it answers both images correctly.

**Assumption and limit:** images are clean, rendered schematics, not photos or scans. This tests
the reading skill without camera noise. Photo-style augmentation (blur, skew, low contrast) is a
natural next family option, and gate G5 would still guarantee that the evidence survives.

## 3. The automated pipeline

```
seed → sample(spec) → render(PNG + label boxes) → solve(spec) → 7 gates → package
          └→ perturb (minimal pair) → render → solve ┘
package → eval (image | image+text | text) → grade → diagnose → report
```

- `vtf generate --out <dir> --seed 2026 -n 30` produces the images, `tasks.jsonl` (question,
  answer, type, unit, choices, difficulty, skill, pair link), `manifest.json` (sha256 of every
  file), `validation_log.jsonl` and `VALIDATION.md`. No human step.
- The sample package `samples/package-v1` has 573 tasks over 140 images, with 0 rejections in the
  final package. It builds in about 5 s on a laptop CPU.
- **Variation strategy:** a new seed gives a new scene set that is guaranteed unseen, so the
  benchmark can't leak into training data. Per-scene seeds come from `derive_seed`, so any single
  item can be rebuilt on its own.

## 4. Each task requires visual understanding

- The question never states the values it asks about; they exist only in the image.
- **Blind baseline:** always giving the most common answer per question template scores 27.2%,
  and random guessing scores 17.8% (`runs/baseline-*`). A score well above that has to come from
  reading the image. `VALIDATION.md` lists per-template answer balance so guessable templates are
  visible.
- **Minimal pairs:** the same question with opposite answers on two near-identical images, so
  language priors can't pass both.
- **See vs think:** the `text` condition gives an exact description instead of the image. A model
  that is right from text but wrong from the image failed at perception, not reasoning.

## 5. Sufficient image evidence

- **G4 layout:** no overlapping labels and nothing clipped at the canvas edge.
- **G5 drawn = spec:** the set of labels actually drawn (from the renderer's recorded boxes)
  equals the set the scene implies, no more and no fewer.
- **G3 render hash:** a re-render gives a byte-identical PNG. Fonts are bundled
  (`vtf/fonts`, DejaVu) and text uses Pillow's basic layout, so images are identical across
  machines and Python versions. `vtf verify` rebuilt 140/140.

## 6. A reliable method for checking answers

- **Exact solvers on the scene data, never on pixels or model output:** `fractions.Fraction` for
  resistance, current and power (no rounding), boolean simulation and truth tables for logic,
  union-find for connectivity, where a crossing without a dot never joins.
- **Tolerant, strict grader:** accepts any correct form ("68.5", "137/2 Ω", "0.0685 kΩ",
  "yes"/"true", a choice in any letter case or spacing) and rejects everything else. It reads the model's
  final `ANSWER:` line.
- **The checker is tested:** `vtf selftest` injects one known fault per gate into each real
  family (wrong label drawn, overlapping labels, pixel noise, seed ignored, no-op perturbation,
  invalid answer, duplicate scene). The validator caught 21/21 (`runs/selftest/SELFTEST.md`).
  This is mutation testing of the validator, as the hackathon guide recommends.
- 21 automated tests (`runs/pytest_log.txt`).

## 7. Testing frontier models

`vtf eval <package> --backend claude[:model[:effort]] --conditions image image+text text`
asks every task, grades it, labels each wrong answer with its computed mistake, and writes
`summary.json`, `REPORT.md` and `report.html`, broken down by family, skill, difficulty and
mistake. Minimal pairs are scored strictly (both must be right). Offline backends (`oracle`,
`random`, `blind-majority`) give the reference lines. Adding another model is one backend class
in `vtf/eval/backends.py`.

**Live, in the browser.** The website's Evaluation tab has a drag-and-drop box: drag in Claude (the
judge's own API key, sent only to api.anthropic.com through the official Anthropic SDK) or any
OpenAI-compatible model (OpenAI, OpenRouter, a local Ollama or LM Studio), pick how many tasks and
which conditions, and every reply is graded in the browser. Any other AI can be tested by file:
download the task pack, have the AI answer, drop the answers back. Results can be downloaded as
`results.jsonl` in the same format the CLI writes.

The browser grader (`docs/evaluator.js`) is an exact port of `extract_answer`, `grade`, `diagnose`,
`build_prompt`, the stratified task selection and `summarize`. `tests/test_js_parity.py` runs every
task through many reply strings (fractions, kΩ, markdown, no ANSWER line, named-mistake values, junk)
in both languages and requires identical results. In the browser, the exact solver scores 100%, and
blind guess (27.2%) and the random-baseline file (17.8%) reproduce the Python numbers.

CLI results added to `runs/` also appear on the website after `python tools/build_site.py`.

**Real run: two small open vision-language models** (`--backend hf:<model>`, transformers on a
4-core CPU, greedy decoding, 126 tasks spread across families and difficulty, conditions `image` and
`text`; `runs/hf-*`):

| Model | image | text | minimal pairs (image, both right) | s / image answer |
|---|---|---|---|---|
| Qwen2-VL-2B-Instruct | 36.5% | 37.3% | 0 / 20 | 14.6 |
| SmolVLM-500M-Instruct | 21.4% | 30.2% | 1 / 20 | 11.7 |
| blind guess (same 126 tasks) | 28.6% | | | |
| random guess (same 126 tasks) | 16.7% | | | |

What the benchmark shows:

- **Barely above blind guessing.** The 2B model beats the blind baseline by 8 points; the 0.5B model
  is below it. Small VLMs are not reading these schematics.
- **Minimal pairs expose it.** Across 20 pairs, the models almost never get both images right (0/20
  and 1/20), even where item accuracy is 21-37%: their right answers are mostly lucky guesses that
  do not change when the image changes.
- **See vs think.** For SmolVLM, 22 image answers were wrong where the text answer was right
  (perception) and 77 were wrong both ways (reasoning). For Qwen2-VL, the logic family drops from 50% (text)
  to 29% (image), a perception gap on gate symbols.
- **Named mistakes found automatically.** The most frequent named errors were
  `negation-bubble-misread` (NAND read as AND: 20 for Qwen2-VL, 15 for SmolVLM), `junction-dot-missed`
  and `every-crossing-read-as-junction`, exactly the costly mistakes listed in section 1.
- **Grader note.** Many small-model replies have no `ANSWER:` line, so the grader falls back to the
  last line. In 2 of 504 replies, a model echoed the circuit description and the first number in it
  happened to match. That is under 0.5% and does not change any conclusion.

Frontier models (Claude, GPT, Gemini) are run with the same command or in the website's drop box.

## 8. Design decisions

- **The scene spec is the source of truth.** The image, the answers, the text description and the
  error signatures are all derived from one JSON spec, so they can't disagree.
- **Reject, don't repair.** A scene that fails any gate is logged and resampled. A questionable
  image never ships.
- **Families are plug-ins.** A family implements `sample`, `render`, `make_tasks`, `perturb`,
  `describe`, `difficulty_of`, `expected_labels` and `error_signatures`. Validation, packaging,
  evaluation and reporting come free.
- **Reproducible by construction:** seeded randomness, bundled fonts, pinned Pillow and a Docker
  image (`docker build -t vtf . && docker run --rm vtf` runs every check; log in
  `runs/docker_reproduce_log.txt`).

## 9. Tools, models and reused components (declared)

| Item | Use |
|---|---|
| Python 3.12, Pillow 13 | generation and rendering |
| DejaVu fonts (bundled, licence in `vtf/fonts`) | deterministic text |
| pytest | tests |
| Anthropic Python SDK, Claude models | the model under evaluation (`--backend claude`) |
| Hugging Face transformers + PyTorch (CPU) | running the open models under evaluation (`--backend hf:...`) |
| Qwen2-VL-2B-Instruct (Qwen, Apache-2.0), SmolVLM-500M-Instruct (Hugging Face, Apache-2.0) | open vision-language models evaluated, downloaded unchanged from Hugging Face |
| Docker (`python:3.12-slim`) | one-command reproducibility |
| Claude Code | AI coding assistant used to help write the code, docs and website |
| GitHub Pages | hosting the static website (`docs/`) |

No external dataset, no human labels and no scraped images are used.

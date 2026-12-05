# Visual Task Factory: brainstorm and ideas report

_Innodata AI Hackathon 2026, Track 2. Written 2026-12-05, about 1.5 days before the deadline (6 Dec, 23:55 IST). This is an ideas report only; nothing here has been built yet._

**Who judges this:** Innodata sells data annotation and AI evaluation. A judge there thinks: *Can I trust every label? Can I make a million of these? Can I control difficulty? Does it tell me something new about the models?* Every idea below is ranked against those four questions.

---

## 0. What the research says (and how to use it)

| Finding | Source | How VTF uses it |
|---|---|---|
| VLMs score about 58% on trivial geometry such as line crossings, overlapping circles and counting nested squares, while scoring 90%+ on ChartQA and AI2D. Linear probes show the vision encoder *has* the information, so the loss happens when features are turned into language. | "VLMs are blind" (Rahmanzadehgervi et al., ACCV 2024, arXiv 2407.06581) | Test **wire crossings vs. junction dots** in circuits. This is exactly their "do the lines intersect" failure, but it carries real meaning in a circuit. |
| On circuits, closed models reach **over 85% on perception** but **under 19% on symbolic derivation**. | CircuitSense (ICLR 2026, arXiv 2509.22339) | The perception-vs-reasoning split (Section 3) is a known open question. VTF can measure it *exactly*, per item. |
| Models usually *read* small diagrams correctly and then fail at *counting*. | "Seeing vs. Counting: complexity twins" (Google Research) | Use "complexity twin" minimal pairs: the same element count with a different layout, and the same layout with a different count. |
| More than 50% of ScienceQA and about 20% of MMMU questions can be answered **without the image** (leakage or priors). | MMStar (arXiv 2403.20330) | Add a **blind baseline gate**: any item a text-only model answers without the image is flagged. Report a "vision-indispensability" rate. |
| Frontier VLMs read analog gauges and meters at about **30%** accuracy. | MeasureBench (arXiv 2510.26865) | An analog multimeter or oscilloscope family is very likely to show failures, and the reading is exactly known from the spec. |
| Existing circuit benchmarks (MMCircuitEval with 3.6k questions, AMSbench with about 8k, EEE-Bench) are **hand-curated, static and pulled from textbooks**. | arXiv 2507.19525, 2505.24138, 2411.01492 | This is the USP gap: VTF is **procedural, unlimited, contamination-proof and verified by construction**. Those benchmarks cannot regenerate a fresh item after a model has memorised the old one. |

Cite these on the slides. Judges at an evaluation company will recognise them, and it shows the failure modes were chosen on purpose.

---

## 1. Pipeline improvement ideas, ranked

Ranked by (judge impact × feasibility in about 1.5 days on CPU). Effort assumes the core `vtf` package already exists.

### #1 Perception-vs-reasoning split ("same question, three modalities"), about 3 h
**What:** for every item, ask the model the same question in three ways:
- (A) image only;
- (B) image plus a text **netlist or spec** (the scene described in words, generated from the spec);
- (C) text spec only, with no image.

If (C) is right and (A) is wrong, it is a **perception failure**. If both are wrong, it is a **reasoning failure**. If (A) is right and (C) is wrong, the result is odd and worth showing.

**Why judges care:** it turns "the model got 42%" into "the model *sees* fine but cannot solve parallel resistors", or the other way round. This is the most actionable kind of evaluation insight, and it is what Innodata's customers pay for. CircuitSense showed this gap exists, and VTF measures it per item and per difficulty.

**How:**
```python
def spec_to_text(spec) -> str:          # one per family
    # resistors: "R1=220Ω between A and B; R2=470Ω between B and C; ..."
    return "\n".join(f"{e.name}={e.value} between {e.a} and {e.b}" for e in spec.edges)

MODES = {"image": lambda t: (t.image, t.question),
         "image+text": lambda t: (t.image, spec_to_text(t.spec) + "\n" + t.question),
         "text": lambda t: (None, spec_to_text(t.spec) + "\n" + t.question)}

def diagnose(r):  # r = {mode: correct_bool}
    if r["text"] and not r["image"]: return "perception"
    if not r["text"]: return "reasoning"
    return "ok" if r["image"] else "?"
```
Report a stacked bar per family and difficulty showing perception errors, reasoning errors and correct answers.

### #2 Counterfactual minimal-pair consistency score, about 2 h (on top of the planned variants)
**What:** variants are already planned. Make them a **metric**: a model only gets credit for a pair if it answers *both* the original and the flipped item correctly. Report "pair accuracy" next to plain accuracy. Also add **invariance pairs** (a nuisance change that must *not* change the answer: move the label, mirror the layout, recolour wires, change the font, rotate 90°).

**Why:** this separates real understanding from guessing and priors. Guessing a fixed answer to a sensitivity pair always fails one side. A large gap between plain and pair accuracy is a strong slide. Invariance failures show **brittleness**, which matters for data quality.

**How:**
```python
PERTURB = {
  "sensitive": [flip_switch, swap_gate_type, change_one_value],     # answer MUST change
  "invariant": [mirror_layout, recolor_wires, jitter_labels, rotate90, swap_font],  # MUST NOT change
}
def make_pair(spec, rng, kind, fn):
    s2 = fn(spec, rng); a1, a2 = solve(spec), solve(s2)
    ok = (a1 != a2) if kind == "sensitive" else (a1 == a2)
    return (spec, s2) if ok else None   # gate: re-solve proves the pair is valid
```
Metrics: `pair_acc`, `consistency = P(model's answers move with ground truth)`, and `invariance_violation_rate`.

### #3 Blind-baseline and shortcut gates (MMStar-style), about 1.5 h
**What:** run three cheap offline baselines on every item and **reject or flag** items they solve too often:
- (a) majority or prior answer per question template;
- (b) a text-only LLM, or simply a regex or heuristic on the question text;
- (c) "most frequent label value in the image".

Report the **Vision-Indispensability Rate** (the share of items that cannot be answered without the image) and the **shortcut rate** per family.

**Why:** this is the most common flaw in VLM benchmarks (more than 50% of ScienceQA is answerable blind). Showing that you tested for it signals data-quality maturity straight away.

**How:** keep the answer distribution per template **balanced**. Re-sample until the histogram of answers is flat (for example, logic outputs 50/50 for 0/1, and option letters uniform). Run a chi-square test, log the result in the validation log, and fail the build if p < 0.01.
```python
from collections import Counter, defaultdict
def balance(tasks, key=lambda t: (t.template, str(t.answer)), max_ratio=1.2):
    by_tpl = defaultdict(Counter)
    for t in tasks: by_tpl[key(t)[0]][key(t)[1]] += 1
    cap = {tpl: int(min(c.values()) * max_ratio) for tpl, c in by_tpl.items()}
    kept, used = [], Counter()
    for t in tasks:
        tpl, ans = key(t)
        if used[(tpl, ans)] < cap[tpl]:
            used[(tpl, ans)] += 1; kept.append(t)
    return kept   # log by_tpl before/after + scipy.stats.chisquare per template
```
The point is that answer balance per template is enforced *and logged*.

### #4 Difficulty as measured item response, not a guessed score, about 2 h
**What:** keep the hand-designed difficulty knobs (number of components, nesting depth, crossings, distractors, label size). Then **fit** a logistic model of P(correct) against the knobs from the evaluation results, and report which knob actually drives failure (its coefficient). Optionally fit a 1-parameter IRT (Rasch) model to get one difficulty per item and one ability per model.

**Why:** "difficulty control" is in the brief. *Showing* that the target difficulty predicts real model error (a monotone curve, with a correlation such as Spearman ρ) proves the knob works. Judges at an annotation company know IRT, and "calibrated difficulty" is a selling point.

**How:**
```python
from sklearn.linear_model import LogisticRegression
X = df[["n_components","depth","n_crossings","n_distractors","label_px"]]
m = LogisticRegression().fit(X, df.correct)
dict(zip(X.columns, m.coef_[0]))     # -> "each extra crossing cuts odds by 31%"
```
Rasch in about 15 lines of numpy (alternating gradient steps) if there is time. Otherwise just the logistic model plus a "difficulty bin vs accuracy" curve.

### #5 Provenance and reproducibility: the "audit trail" of every item, about 1 h
**What:** each task JSON stores the generator version (git SHA), family version, seed, the full spec, a solver trace (for example the series and parallel reduction steps as fractions), the validation gates passed, and **SHA-256 hashes** of the PNG and the spec. Add a `vtf verify <package>` command that regenerates the item from its seed and checks the hashes match byte for byte.

**Why:** "verifiable" is the core word in the brief. A judge can pick any item and watch it rebuild and re-solve live in the demo. That is a strong moment for the demo video.

**How:** pin the matplotlib backend to `Agg`, embed a fixed font file (DejaVuSans shipped in the repo), set `PYTHONHASHSEED`, and use only `numpy.random.Generator(PCG64(seed))`. Strip PNG metadata timestamps (save PNGs through PIL with `pnginfo=None`).

### #6 Solver-trace rationales (step-by-step gold answers), about 1.5 h
**What:** the exact solver emits a human-readable chain: "R2 ∥ R3 = 220·470/(220+470) = 10340/69 Ω; + R1 = ...". Store it as `rationale`. Use it to grade *partial credit*: did the model's working contain the correct intermediate value? Parse fractions and decimals from the model's text and match them against the intermediate values.

**Why:** this gives process supervision data (step-level labels), which annotation companies sell for RLHF and PRMs. It also locates the step where the model went wrong ("it merged R2 and R4, which are not in parallel").

**How:** the solver appends to `trace: list[(op, inputs, result)]`. A grader regex collects numbers from the model output, and `first_divergence = first trace step whose result never appears`.

### #7 Ambiguity rejection with a second independent "reader", about 2 h
**What:** beyond bounding-box collision checks, add a **render-then-reparse** check. Run OCR (`pytesseract` if it is installed; otherwise skip) or a simple pixel test to confirm each label is legible. Its rendered bbox must not overlap wires, the font must be at least N px, and the contrast must be at least 4.5:1. For circuits, also check that the **netlist is recoverable from the rendering**: no wire passes *through* a junction it is not connected to, and every connection point has a visible dot. Ambiguous crossings are rejected *unless* the item is deliberately a "crossing vs junction" item.

**Why:** "every gold label is unambiguous to a human" is the promise an annotation company makes. Showing a **rejection log** (for example "1,000 sampled → 912 accepted; 41 label collisions, 27 near-junction crossings, 20 duplicate answers") is evidence of quality control.

**How:** keep a geometry registry while rendering (`segments`, `label_bboxes`, `junctions`). Use `shapely` for intersection tests. Assert `crossing_point not within 6 px of any junction` and `label_bbox ∩ any segment == ∅`.

### #8 Contamination-proof refresh and memorisation check, about 1 h
**What:** split the data into "public" items (released) and "private" items (held out, regenerated from secret seeds). Report the accuracy gap between them. Because items are procedural, a fresh test set can be generated for every evaluation, so a model cannot memorise the benchmark.

**Why:** benchmark contamination is a major industry worry. "Never the same test twice, yet every answer is still exactly verified" is a strong pitch line for an evaluation company.

**How:** `seed = hmac(secret, f"{family}:{i}")` for the private split. Store only the HMAC'd seed IDs in the public manifest.

### #9 Human spot-check sheet and agreement metric, about 1.5 h
**What:** export a stratified 30–50 item sample to a simple HTML page (image, question, three choices, an answer box). One or two teammates or friends answer them. Report **human accuracy**, ideally around 98–100%, against model accuracy, plus human–gold agreement (Cohen's κ between the two humans if two are available).

**Why:** "humans get 99%, the best VLM gets 47%" is the classic headline for a benchmark (BlindTest and MeasureBench both use it). It also checks that the gold labels are right, which is Innodata's core business.

**How:** a static HTML page that saves to localStorage and exports JSON. About 60 lines.

### #10 Calibration and abstention, about 1 h
**What:** prompt models to answer as `{"answer":..., "confidence":0-100}`. Report **ECE** and a reliability diagram, plus "confident and wrong" rates by family. Optionally let the model answer "cannot determine" on deliberately underspecified items (a missing label value), where the gold answer is "unanswerable".

**Why:** overconfident errors are the most dangerous failures. Unanswerable items test whether a model **hallucinates a reading** that is not in the image, a known VLM failure.

**How:** 10 bins, `ece = Σ |acc_b − conf_b| · n_b/N`. Generate unanswerable items by deleting one label in the spec (gold = `"UNANSWERABLE"`) and gate that the solver really cannot determine the answer.

### #11 Answer-format robustness (a fair grader), about 1 h
**What:** a grader that accepts `"2.2 kΩ"`, `"2200 ohm"`, `"2k2"`, `"11/5 kΩ"`, `"≈2.2k"` within tolerance, plus SI prefixes and Indian notation (`2k2`, which also appears on European schematics). Report a **format failure rate** separately from wrong answers.

**Why:** graders that punish formatting quietly corrupt scores. Separating "wrong" from "unparseable" is a data-quality signal judges notice.

**How:** a single `parse_quantity(str) -> Fraction|None` with a regex for SI prefixes and the `RKM` code (`4R7`, `2k2`, `1M5`). Tolerance policy per answer type: exact for fractions given as fractions, relative 1% for decimals.

### #12 Cost and throughput card, about 0.5 h
**What:** measure items per second per family on the laptop CPU (for example "1,000 verified tasks in 38 s on a 15 W laptop CPU, $0") and the API cost per 1,000 evaluations per model.

**Why:** the deck has an optional cost section, and scalability is a judging axis. Real numbers beat claims.

**Priority if time runs short:** #1, #2, #3, #5, #4 (#9 if a friend is free for 15 minutes). These five tell the whole story: *verified, balanced, reproducible, difficulty-controlled, and diagnostic*.

---

## 2. Extra task families (ECE and India angle)

Score = VLM failure likelihood (F) × ease of exact verification (V) × novelty (N), each 1–5. "Build" is hours to a first working version.

| Rank | Family | Question examples | Exact solver | F | V | N | Score | Build |
|---|---|---|---|---|---|---|---|---|
| 1 | **Wire crossing vs junction (netlist connectivity)** | "Is node A electrically connected to node D?" "How many distinct nets?" | Union-find on the spec's connections. Crossings without a dot are *not* joined. | 5 | 5 | 5 | **125** | 3 h |
| 2 | **Analog multimeter / panel meter reading** | "What voltage does the needle show on the 0–10 V range?" "Which range gives the reading 3.4?" | The needle angle is generated from a value. Answer = value ± half the minor-tick interval. | 5 | 5 | 4 | **100** | 3 h |
| 3 | **Oscilloscope screen** | "Frequency of the signal?" (from V/div, time/div and the graticule) "Peak-to-peak voltage?" "Phase difference between CH1 and CH2?" | The waveform comes from (f, Vpp, phase, offset) and the settings. The answer is exact, with tolerance set by grid resolution. | 5 | 5 | 4 | **100** | 3 h |
| 4 | **Resistor colour bands (4/5/6-band)** | "Value and tolerance?" "Which resistor in this row of 6 is 4.7 kΩ?" | IEC 60062 lookup table. | 4 | 5 | 3 | **60** | 1.5 h |
| 5 | **Breadboard connectivity** | "Is the LED's cathode connected to GND?" "Which rows are shorted?" | Breadboard strip model (rows of 5, power rails, the central gap) plus union-find. | 5 | 4 | 5 | **100** | 4 h |
| 6 | **Seven-segment display / LED matrix decoding** | "Which digit is shown?" "Given segments a–g lit, what hex value?" "Which segment is faulty if it should show 8?" | Segment truth table. | 4 | 5 | 3 | **60** | 1 h |
| 7 | **Timing diagrams (digital waveforms)** | "Value of Q after the 3rd rising clock edge?" (D flip-flop) "How many clock cycles is EN high?" | Simulate the flip-flop or counter from the spec. | 5 | 5 | 4 | **100** | 3 h |
| 8 | **Flooded Mumbai-style grid map** (planned) | "Shortest dry route length A→B?" "How many routes avoid all flooded roads?" | Dijkstra or BFS on the spec graph; also count shortest paths with DP. | 4 | 5 | 4 | **80** | 2.5 h |
| 9 | **Indian road signs plus junction scene** | "Can a car turn right here?" (sign combination on a road diagram) | A rule table over sign types (mandatory, prohibitory) at a junction. | 3 | 4 | 4 | 48 | 3 h |
| 10 | **PCB trace following** | "Which pin of U1 does the trace from J1 pin 3 reach?" with vias across top and bottom layers | Graph of traces and vias, then BFS. | 5 | 4 | 5 | **100** | 4 h |
| 11 | **Smith chart / Bode plot reading** (RF angle) | "Gain at 1 kHz?" "-3 dB frequency?" | Analytic transfer function. | 5 | 4 | 4 | 80 | 3 h |
| 12 | **Indian electricity bill slab tariff** | "Bill for 340 units given this slab table image?" | Piecewise sum. | 3 | 5 | 3 | 45 | 1.5 h (close to the "chart" angle other teams used, so skip) |

**Recommendation:** after resistors and logic, add **(1) wire crossing vs junction**. It reuses the resistor renderer, is the most novel, and links directly to the "VLMs are blind" result. Then add **(2) analog meter** or **(3) oscilloscope** (MeasureBench reports about 30%, so expect dramatic failures). With time for one more, the **timing diagram** fits the logic family (same domain, new modality).

Shape the story around these families as **one domain at three layers**: *component reading* (colour bands, meter) → *topology* (connectivity, breadboard) → *computation* (R_eq, logic output). That layering is what lets the perception-vs-reasoning analysis say where the chain breaks.

### Family-specific failure probes worth building in
- **Resistors:** a bridge (Wheatstone) circuit that *looks* series-parallel but is not reducible (it needs delta-Y). Also "balanced bridge" items where the middle resistor carries 0 A, a trap for pattern matchers.
- **Logic:** a bubble (inversion circle) on an input or output, which is a tiny visual detail; NAND vs AND differs by one small circle. Also crossing wires without a junction dot.
- **Meter:** a mirrored scale (non-linear ohms scale, right to left). Multiple scales on one face, so the model must choose the scale matching the range switch.
- **Scope:** a nonzero offset, CH2 set to a different V/div than CH1, and a time/div label in µs vs ms.
- **Map:** a flooded road that *visually* lies on the shortest path, and a bridge (overpass) crossing that is not an intersection, the same crossing-vs-junction trap in another domain.

---

## 3. Failure-analysis report: what makes a judge say "wow"

1. **One-page diagnosis per model** (a "model report card"): accuracy, pair accuracy, perception vs reasoning share, calibration (ECE), the worst-hit knob, and 3 example failures with the image, the model's answer, the gold answer and the solver trace. These are designed to drop straight into the slide deck.
2. **Error taxonomy with automatic tagging.** Tag each wrong answer automatically using the spec and trace:
   - `misread_value` (the model's answer equals the solution with one value replaced by a visually similar one, for example 220 vs 2200, or a colour band confused with a neighbour);
   - `topology_error` (the answer matches the solution of a *different* topology: the wrong pair treated as parallel, or a crossing treated as a junction);
   - `arithmetic_error` (the right setup with the wrong number, detected from the trace's intermediate values in the model's text);
   - `format_error`;
   - `hallucinated_component`;
   - `refusal`.

   **How:** precompute "distractor answers" by solving perturbed specs (each single-value misread, each wrong-junction topology). If a model's answer equals distractor *k*, the label is exact and needs no human. This is the most persuasive idea in the report: **the error taxonomy is itself verified by construction**.
3. **Difficulty curves with a "cliff":** accuracy against the number of components or crossings, per model, with a human line near 100%. Look for the knob value where models fall off a cliff ("past 3 crossings, every model drops below chance").
4. **Perception vs reasoning Sankey or stacked bars:** "62% of GPT's resistor errors disappear when it is given the netlist as text, so the failure is *seeing*, not *solving*." CircuitSense found the opposite pattern at a coarse level, so either result is interesting.
5. **Consistency matrix:** rows are perturbation types (mirror, recolour, rotate, flip switch). Cells show the share of pairs where the model's answer behaved correctly. Invariance failures, where the model's answer changes after a mirror, are visually striking.
6. **Confident-and-wrong gallery:** the 6 items with the highest confidence and a wrong answer.
7. **"Blind model" floor:** the text-only baseline score next to each model. If the baseline is near chance, the benchmark is proven vision-indispensable.
8. **Cross-model agreement:** where all models fail together (shared blind spots, which are the most valuable data to sell for training) versus failures unique to one model.
9. **Training-data angle (the business close):** "Each failure cluster becomes a targeted fine-tuning set: VTF can generate 10,000 more items *exactly at the cliff*." Show a `vtf generate --target-failure topology_error --difficulty 0.7` command, even if it only filters and resamples. This is adaptive hard-example mining, which an annotation company can turn into revenue.

Report format: a single self-contained HTML file (matplotlib PNGs base64-embedded) plus the same content in Markdown for the repo. Both should come from one Jinja2 template.

---

## 4. USP and deck talking points

**USP sentence:**
> *VTF is an unlimited, contamination-proof factory of electronics visual tasks whose every answer, and every error label, is computed by an exact solver, and it tells you not just that a vision model failed but whether it failed to see or failed to think.*

**Three deck-ready talking points:**
1. **Verified by construction, end to end.** Gold answers come from exact rational arithmetic on the scene spec, never from a model or the image. Every item rebuilds byte for byte from its seed (`vtf verify`), and even the error categories are computed, not annotated.
2. **Diagnostic, not just a leaderboard.** Three-modality probing (image / image + netlist / netlist only), minimal pairs and calibrated difficulty knobs show *where* in the chain models break: reading components, tracing topology or computing. That is directly actionable as targeted training data.
3. **Industrial-grade data quality at zero marginal cost.** Answer-balance gates, blind-baseline gates, ambiguity rejection with a logged rejection rate, human spot checks (about 99% human vs about X% for the best model), and N verified tasks per second on a laptop CPU. Existing circuit benchmarks are a few thousand hand-curated static items; VTF can generate as many as you need and a fresh set for every evaluation.

Optional fourth line for India: *"Built on the instruments every Indian ECE lab has (multimeter, scope, breadboard), the visual literacy of a second-year engineering student that frontier models still lack."*

---

## 5. Pitfalls to avoid

1. **Answers that leak from the question or the prior.** Logic outputs that are always 1, the "None of the above" option always correct, R_eq always an integer. Balance and log the answer histograms (idea #3).
2. **Gold labels that differ from what is drawn.** The worst possible bug for an annotation-company judge. The renderer must draw *from the spec* through one code path, and the solver must use *the same spec*. Add a test that parses the drawn label strings back out of the geometry registry and compares them with the spec values.
3. **Ambiguous drawings:** crossings vs junctions without a consistent convention, labels closer to the wrong component, overlapping text. Use one stated convention (a dot means a junction; no dot means no connection) and print it in the prompt and the documentation.
4. **Floating-point gold answers.** Use `Fraction` end to end. Convert to decimals only in the grader, with a documented tolerance. Never store `0.30000000000000004`.
5. **Too-easy data.** If GPT-class models score 95%, there is nothing to analyse. Run a 20-item pilot early, then push the difficulty knobs until the best model is around 30–70% at mid difficulty.
6. **Too-hard or unfair data.** 4-px labels or JPEG noise make the task impossible for humans too. That is not a "VLM failure", and judges will spot it. The human spot check (#9) is the guard.
7. **Low diversity disguised as scale.** 10,000 items from one template and one layout. Vary topology, layout engine, orientation, styles (IEEE vs IEC resistor symbol: zigzag vs box, which is a nice India/Europe touch), fonts, line widths and backgrounds. Report diversity statistics: unique topologies (canonical graph hash, for example Weisfeiler–Lehman via networkx) and unique answer values.
8. **Non-determinism.** Font fallback differences between machines, matplotlib versions or `set` iteration order. Pin versions, bundle a font, and add a CI test that generates 20 items twice and compares hashes.
9. **Claims without logs.** The brief asks for validation test logs. Commit the actual `validation_log.jsonl`, the pytest output and an evaluation run (even a small one: about 50 items × 2 models, which costs a few dollars). Show real numbers, not projections.
10. **Over-engineered scope.** Two polished families with the full diagnostic report are better than five half-done ones. Freeze families by mid-day 6 Dec. Spend the remaining time on evaluation runs, the report, the video and the deck.
11. **API cost and time surprises.** Cache every model response keyed by (model, item hash, mode) so reruns are free. Set `temperature=0`. Record model IDs and dates in the report.
12. **Overlapping with other teams' angles** (charts, warehouse scenes, ownership graphs). Keep the visual language clearly *engineering schematics and instruments*.

---

## Suggested 1.5-day timeline

| When | Do |
|---|---|
| Today evening | Finish the resistor and logic families plus gates; add the **crossing-vs-junction** family; provenance and `vtf verify`; balance gate |
| Tonight | Three-modality evaluation mode, minimal pairs, the distractor-based error taxonomy; a 20-item pilot to tune difficulty |
| 6 Dec morning | Analog meter or scope family if the pilot shows time is left; full evaluation run (cached); logistic difficulty fit; human spot check (15 min) |
| 6 Dec afternoon | HTML report, sample package zip, documentation |
| 6 Dec evening | Deck (use Section 4), 3-minute video showing generate → verify → evaluate → report; submit by about 22:00, not 23:55 |

---

## Sources
- [Vision language models are blind (BlindTest), arXiv 2407.06581](https://arxiv.org/abs/2407.06581v4)
- [CircuitSense, arXiv 2509.22339](https://arxiv.org/pdf/2509.22339)
- [MMCircuitEval, arXiv 2507.19525](https://arxiv.org/html/2507.19525v1)
- [AMSbench, arXiv 2505.24138](https://arxiv.org/html/2505.24138v2)
- [EEE-Bench, arXiv 2411.01492](https://arxiv.org/html/2411.01492v1)
- [MMStar: Are We on the Right Way for Evaluating LVLMs?, arXiv 2403.20330](https://arxiv.org/abs/2403.20330?context=cs)
- [MeasureBench, arXiv 2510.26865](https://arxiv.org/html/2510.26865v1)
- [Seeing vs. Counting: Complexity Twins (Google Research)](https://research.google/pubs/seeing-vs-counting-complexity-twins-show-where-multimodal-llms-fail-on-diagrams/)
- [CircuitPerception-Bench, AACL 2026](https://aclanthology.org/2026.aacl-long.226.pdf)
- [VLMCountBench, arXiv 2510.04401](https://arxiv.org/abs/2510.04401v1)

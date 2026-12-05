# Demo video script (about 3 minutes)

Record the terminal plus an image viewer. Run from the repo root (`visual-task-factory/`) with the venv active.

| Time | Show | Say |
|---|---|---|
| 0:00 | `docs/gallery.png` | "Vision models are graded on answers someone typed by hand. VTF generates circuit diagrams where the answer is proved by a solver." |
| 0:20 | `vtf generate --out out/demo -n 20 --seed 42` | "One command: about 400 tasks in 4 seconds on a laptop CPU. Every scene is sampled from a seed at a target difficulty." |
| 0:40 | open 3 images from `out/demo/images` (one per family), then one line of `tasks.jsonl` | "Each task: image, question, exact answer as a fraction, difficulty factors, and the full scene spec." |
| 1:00 | `out/demo/VALIDATION.md` | "Seven gates: determinism, byte-identical re-render, no overlapping labels, every label drawn matches the spec, minimal pairs really change the answer. Plus a blind baseline so guessable questions are visible." |
| 1:20 | `vtf selftest` | "We test the validator itself: inject a fault for each gate, and each is caught. 21 out of 21." |
| 1:40 | `vtf verify out/demo` | "Any item rebuilds byte for byte from its seed, so the dataset is auditable and can be refreshed so it can't be memorised." |
| 1:55 | `vtf eval out/demo --backend claude --conditions image text --limit 60` then `REPORT.md` | "The harness asks every question from the image and from text only. Right from text but wrong from the image is a perception failure." |
| 2:30 | error taxonomy table in the report | "Wrong answers are matched to answers the solver computed for named mistakes: crossing read as a junction, NOT bubble missed, a value misread ten times." |
| 2:50 | README | "Families are plugins: add a new diagram type in about 200 lines and get validation, packaging and failure analysis for free." |

If no API key is available, show `runs/baseline-blind-majority/REPORT.md` instead of the Claude run and say the model run uses the same command.

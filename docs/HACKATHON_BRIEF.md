# Hackathon brief (notes)

Sources (read 2026-12-05): "Innodata AI Hackathon - Participant Submission Process and Guidelines"
(Google Doc `1dk_C057AJFQsL5UzmNZ1YoQB7AWSml7go0NUrX-UrCM`) and the deck template
"Innodata | IDEA SUBMISSION" (Google Slides `1fXZJ86GvJ-UnR4C7CkeWoTnzNqC7-gznV7efty8Su50`).

## Which rules apply to us
- **We are Track 2: Visual Problem & Model Evaluation.** Pick our own image family and a visual problem
  with practical impact; submit the pipeline, task outputs, and findings on model strengths and weaknesses.
- The **click / zod / jsoncpp repos and Harbor 0.25.x are Track 1 only** (Coding Task Factory). In Track 1,
  teams generate 5 distinct feature-development task packages (`instruction.md`, `solution/`, `tests/`
  with `fail_to_pass.json`/`pass_to_pass.json`, `environment/Dockerfile`, `task.toml` with a 40-char
  `base_commit`). They are checked with `harbor run -a nop` (reward 0.0) and `-a oracle` (reward 1.0). Not needed for this repo.
- **Teams of 1 to 4; solo participants are accepted.** Being removed from team Zugzwang doesn't block a solo submission.
- Finalists present live on **20 December**. Deadline: 6 Dec 2026, 23:55 IST.

## Required deliverables (both tracks) and where we stand
| Deliverable | Status |
|---|---|
| Runnable source code with setup + run instructions | done: `docker build -t vtf . && docker run --rm vtf` runs every check (log in `runs/docker_reproduce_log.txt`) |
| Sample outputs: generated tasks + model evaluation findings | tasks done (`samples/package-v1`); **model findings missing until a real Claude run** |
| Validation evidence: test logs, metrics, failure cases, manual fixes; mutation testing recommended | done: `runs/pytest_log.txt`, `VALIDATION.md`, verify log, `vtf selftest` = mutation testing of the validator (21/21) |
| Technical explanation: design decisions, assumptions, reused components, model choices, variation strategy | done: `docs/TECHNICAL.md`, one section per problem-statement requirement; the website's "The brief, answered" section shows the same answers with live numbers |
| Walkthrough demo video, end to end | script ready (`docs/DEMO_VIDEO.md`); **not recorded** |
| Declare all tools and models used | done: `docs/TECHNICAL.md` §9 |

## Judging
1. Implementation and repeatability: judges execute it in Docker; automated reliability beats manual fixes.
2. Validity and validation evidence.
3. Task quality and novelty: realism, clear requirements, meaningful variation.

## Deck template (11 slides, 16:9)
1. Team name, problem statement, team leader name
2. Brief about the idea
3. Opportunity: how it differs from existing ideas, how it solves the problem, USP
4. List of features
5. Process flow / use-case diagram
6. Wireframes / mock-ups (optional): use dashboard screenshots
7. Architecture diagram
8. Technologies used
9. Estimated implementation cost (optional)
10. Anything else the hackathon requires: deliverables list
11. Closing slide (image only)

The template's placeholder text is generic and mixes both tracks (it mentions Harbor); replace it with Track 2 content from `docs/DECK.md`.

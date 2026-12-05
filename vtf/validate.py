"""Validation gates. A task reaches the dataset only if it passes every gate.

Per scene / task gates
  G1 schema        required fields, legal answer type, finite numbers, choice in choices
  G2 determinism   re-sampling from the stored seed gives the identical spec and answers
  G3 render-hash   re-rendering the spec gives a byte-identical image (sha256)
  G4 layout        no overlapping labels, all labels inside the canvas
  G5 drawn==spec   every label the spec implies is actually drawn (and nothing extra)
  G6 pair-change   a minimal-pair variant really changes the answer it claims to change

Dataset gates (reported, see factory.dataset_report)
  duplicates, answer balance per template, blind "guess the majority" baseline
"""
from __future__ import annotations

import hashlib
import math
from fractions import Fraction

from .core import ANSWER_TYPES, Answer, Family
from .render import label_collisions, labels_inside


def sha256_file(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def check_answer(a: Answer) -> str | None:
    if a.type not in ANSWER_TYPES:
        return f"bad answer type {a.type}"
    if a.type == "number":
        try:
            x = float(Fraction(a.value))
        except (ValueError, ZeroDivisionError):
            return "number not a fraction"
        if not math.isfinite(x) or x <= 0:
            return f"number not finite/positive: {x}"
    if a.type == "choice" and a.choices and a.value not in a.choices:
        return "choice answer not among choices"
    if a.type == "int" and not isinstance(a.value, int):
        return "int answer not int"
    return None


def expected_labels(family: Family, spec: dict) -> set[str] | None:
    fn = getattr(family, "expected_labels", None)
    return fn(spec) if fn else None


def check_layout(family: Family, spec: dict, layout: dict) -> list[str]:
    errs = []
    col = label_collisions(layout)
    if col:
        errs.append(f"G4 overlapping labels: {col[:3]}")
    if not labels_inside(layout):
        errs.append("G4 label outside canvas")
    exp = expected_labels(family, spec)
    if exp is not None:
        drawn = {l["text"] for l in layout["labels"]}
        missing = exp - drawn
        extra = drawn - exp
        if missing:
            errs.append(f"G5 labels missing from image: {sorted(missing)[:5]}")
        if extra:
            errs.append(f"G5 unexpected labels in image: {sorted(extra)[:5]}")
    return errs

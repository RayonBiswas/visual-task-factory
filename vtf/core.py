"""Core data model: tasks, answers, grading and the task-family registry.

The key rule of the factory: every answer is computed by an exact solver from the
scene *spec*, never from the rendered image and never by a model.
"""
from __future__ import annotations

import hashlib
import json
import random
import re
from dataclasses import dataclass, field, asdict
from fractions import Fraction
from typing import Any, Callable

SCHEMA_VERSION = "vtf-task/1.0"

# ---------------------------------------------------------------- answers

ANSWER_TYPES = ("int", "number", "choice", "bool")


@dataclass
class Answer:
    """A verified answer plus how to grade a model's reply against it."""

    type: str                      # int | number | choice | bool
    value: Any                     # canonical value (int, str "num/den", str, bool)
    unit: str = ""                 # e.g. "ohm", "mA", "blocks"
    rel_tol: float = 0.0           # for "number": accepted relative error
    choices: list[str] | None = None

    def as_float(self) -> float:
        if self.type == "number":
            return float(Fraction(self.value))
        return float(self.value)

    def display(self) -> str:
        if self.type == "number":
            f = Fraction(self.value)
            txt = f"{float(f):.4g}"
            return f"{txt} {self.unit}".strip()
        return f"{self.value} {self.unit}".strip()


def number_answer(x: Fraction, unit: str = "", rel_tol: float = 0.02) -> Answer:
    x = Fraction(x)
    return Answer("number", f"{x.numerator}/{x.denominator}", unit, rel_tol)


# ---------------------------------------------------------------- tasks

@dataclass
class Task:
    task_id: str
    family: str
    question: str
    answer: Answer
    spec: dict                      # full scene description (ground truth source)
    difficulty: float               # 0..1
    difficulty_factors: dict
    seed: int
    image: str = ""                 # relative path of the PNG inside the package
    skill: str = ""                 # what is being tested, e.g. "counting", "tracing"
    pair_of: str | None = None      # minimal-pair: id of the base task
    perturbation: str | None = None # minimal-pair: what changed
    text_spec: str = ""             # the same scene as text (for perception vs reasoning split)
    meta: dict = field(default_factory=dict)
    schema: str = SCHEMA_VERSION

    def to_json(self) -> dict:
        d = asdict(self)
        return d

    @staticmethod
    def from_json(d: dict) -> "Task":
        d = dict(d)
        d["answer"] = Answer(**d["answer"])
        return Task(**d)


def stable_id(*parts: Any) -> str:
    h = hashlib.sha1(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()
    return h[:12]


# ---------------------------------------------------------------- grading

ANSWER_PROMPT = (
    "Look at the image and answer the question. Think if you need to, but end your reply "
    "with one final line of the form `ANSWER: <value>` (a single number, word or option, "
    "no units)."
)

_NUM = r"[-+]?\d+(?:[.,]\d+)?(?:\s*/\s*\d+)?(?:[eE][-+]?\d+)?"


def extract_answer(reply: str) -> str | None:
    """Pull the final answer out of a model reply."""
    if reply is None:
        return None
    m = re.findall(r"ANSWER\s*[:=]\s*\**\s*(.+)", reply, flags=re.IGNORECASE)
    if m:
        return m[-1].strip().strip("*`. ").strip()
    lines = [ln.strip() for ln in reply.strip().splitlines() if ln.strip()]
    return lines[-1] if lines else None


def _parse_number(s: str) -> float | None:
    s = s.replace(",", "").replace("Ω", "").replace("ohm", "")
    m = re.search(_NUM, s)
    if not m:
        return None
    tok = m.group(0).replace(" ", "")
    try:
        if "/" in tok:
            a, b = tok.split("/")
            return float(Fraction(a) / Fraction(b))
        val = float(tok)
    except (ValueError, ZeroDivisionError):
        return None
    low = s.lower()
    if re.search(r"\d\s*k(?:Ω|ohm)?\b", low) or "kilo" in low:
        val *= 1000
    return val


def grade(answer: Answer, reply_value: str | None) -> bool:
    if reply_value is None:
        return False
    v = reply_value.strip()
    if answer.type == "int":
        x = _parse_number(v)
        return x is not None and abs(x - int(answer.value)) < 1e-9
    if answer.type == "number":
        x = _parse_number(v)
        if x is None:
            return False
        truth = answer.as_float()
        if truth == 0:
            return abs(x) <= 1e-9
        return abs(x - truth) / abs(truth) <= answer.rel_tol + 1e-12
    if answer.type == "bool":
        low = v.lower()
        yes = low.startswith(("yes", "true", "1"))
        no = low.startswith(("no", "false", "0"))
        if yes == no:
            return False
        return yes == bool(answer.value)
    if answer.type == "choice":
        norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
        return norm(v) == norm(str(answer.value))
    raise ValueError(f"unknown answer type {answer.type}")


# ---------------------------------------------------------------- families

class Family:
    """A task family. Subclasses implement sample -> render -> make_tasks.

    * ``sample(rng, difficulty)`` returns a JSON-able scene spec.
    * ``render(spec, path)`` draws the PNG and returns layout info (label boxes) that
      the validator uses to reject ambiguous images.
    * ``make_tasks(spec, rng)`` returns (question, Answer, skill) tuples whose answers
      come from the family's exact solver.
    * ``perturb(spec, rng)`` returns (new_spec, description) for a minimal pair: one
      small visual change that must change the answer.
    * ``describe(spec)`` gives the scene as text (perception-free control condition).
    """

    name: str = "base"
    title: str = ""

    def sample(self, rng: random.Random, difficulty: float) -> dict:
        raise NotImplementedError

    def render(self, spec: dict, path: str) -> dict:
        raise NotImplementedError

    def make_tasks(self, spec: dict, rng: random.Random) -> list[tuple[str, Answer, str]]:
        raise NotImplementedError

    def perturb(self, spec: dict, rng: random.Random) -> tuple[dict, str] | None:
        return None

    def describe(self, spec: dict) -> str:
        return json.dumps(spec)

    def difficulty_of(self, spec: dict) -> tuple[float, dict]:
        return 0.5, {}


REGISTRY: dict[str, Family] = {}


def register(cls: type[Family]) -> type[Family]:
    REGISTRY[cls.name] = cls()
    return cls


def get_family(name: str) -> Family:
    from . import families  # noqa: F401  (populates the registry)
    if name not in REGISTRY:
        raise KeyError(f"unknown family {name!r}; have {sorted(REGISTRY)}")
    return REGISTRY[name]


def all_families() -> dict[str, Family]:
    from . import families  # noqa: F401
    return dict(REGISTRY)

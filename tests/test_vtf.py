import json
import random
from fractions import Fraction

import pytest

from vtf.core import Answer, all_families, extract_answer, grade, number_answer
from vtf.factory import generate, verify
from vtf.families.logic import simulate, truth_count
from vtf.families.resistor import currents, req


# ---- solvers are exact
def test_resistor_series_parallel_exact():
    tree = {"t": "S", "c": [{"t": "R", "id": "R1", "ohm": 100},
                            {"t": "P", "c": [{"t": "R", "id": "R2", "ohm": 100}, {"t": "R", "id": "R3", "ohm": 300}]}]}
    assert req(tree) == Fraction(175)
    cur = currents(tree, Fraction(1), {})
    assert cur["R1"] == 1 and cur["R2"] == Fraction(3, 4) and cur["R3"] == Fraction(1, 4)


def test_logic_simulation_and_truth_table():
    spec = {"inputs": {"A": 1, "B": 0},
            "gates": [{"id": "G1", "type": "XOR", "in": ["A", "B"]}, {"id": "G2", "type": "NOT", "in": ["G1"]}]}
    assert simulate(spec)["G2"] == 0
    assert truth_count(spec) == 2  # XNOR is 1 for 00 and 11


# ---- grading
@pytest.mark.parametrize("reply,ok", [
    ("blah\nANSWER: 175", True), ("ANSWER: 175.0 Ω", True), ("ANSWER: 0.175 kΩ", True),
    ("ANSWER: 176", True), ("ANSWER: 180", False), ("ANSWER: 350/2", True), ("no answer", False),
])
def test_grade_number(reply, ok):
    assert grade(number_answer(Fraction(175), "ohm", 0.01), extract_answer(reply)) is ok


def test_grade_choice_and_int():
    assert grade(Answer("choice", "R3", choices=["R1", "R3"]), extract_answer("ANSWER: **R3**"))
    assert not grade(Answer("choice", "R3"), "R1")
    assert grade(Answer("int", 1), "1") and not grade(Answer("int", 1), "0")


# ---- every family: deterministic, valid, perturbation changes the answer
@pytest.mark.parametrize("name", sorted(all_families()))
def test_family_contract(name, tmp_path):
    fam = all_families()[name]
    for i in range(15):
        d = i / 14
        a, b = fam.sample(random.Random(i), d), fam.sample(random.Random(i), d)
        assert a == b, "sampling must be deterministic"
        json.dumps(a)  # spec must be JSON-able
        lay = fam.render(a, str(tmp_path / f"{i}.png"))
        assert fam.expected_labels(a) == {l["text"] for l in lay["labels"]}
        tasks = fam.make_tasks(a, random.Random(1))
        assert tasks
        score, factors = fam.difficulty_of(a)
        assert 0 <= score <= 1
        pert = fam.perturb(a, random.Random(2))
        if pert:
            v, desc = pert
            before = {q: x.value for q, x, _ in fam.make_tasks(a, random.Random(1))}
            after = {q: x.value for q, x, _ in fam.make_tasks(v, random.Random(1))}
            assert any(before[q] != after[q] for q in before if q in after), desc


# ---- end to end: package is valid and rebuilds byte for byte
def test_generate_and_verify(tmp_path):
    m = generate(str(tmp_path / "pkg"), n=6, seed=3, log=lambda *_: None)
    assert m["counts"]["tasks"] > 20
    r = verify(str(tmp_path / "pkg"))
    assert r["failed"] == [] and r["ok"] == r["images_checked"]


def test_oracle_scores_100(tmp_path):
    from vtf.eval.harness import run, summarize
    generate(str(tmp_path / "pkg"), n=4, seed=5, log=lambda *_: None)
    rows = run(str(tmp_path / "pkg"), "oracle", str(tmp_path / "run"), ("image", "text"), log=lambda *_: None)
    s = summarize(rows)
    assert s["overall"]["image"][0] == 1.0 and s["overall"]["text"][0] == 1.0


def test_diagnosis_recovers_injected_mistakes(tmp_path):
    """Feed the answer a specific mistake would give; diagnosis must name a mistake producing it."""
    from fractions import Fraction
    from vtf.core import get_family
    from vtf.eval.harness import diagnose, load_tasks
    generate(str(tmp_path / "pkg"), n=8, seed=11, log=lambda *_: None)
    checked = 0
    for t in load_tasks(str(tmp_path / "pkg")):
        sig = get_family(t.family).error_signatures(t.spec, t.question)
        for label, vals in sig.items():
            for v in vals:
                reply = f"{float(v):.6g}" if t.answer.type == "number" else ("yes" if v is True else "no" if v is False else str(v))
                if grade(t.answer, reply):
                    continue  # this mistake happens to give the right answer
                got = diagnose(t, reply)
                assert got != "unexplained", (t.task_id, label, v)
                checked += 1
                break
    assert checked > 50


@pytest.mark.parametrize("name", sorted(all_families()))
def test_validator_catches_every_injected_fault(name):
    from vtf.selftest import run_selftest
    res = run_selftest(None, name)
    assert res["all_caught"], [r for r in res["rows"] if not r["caught"]]


def test_dashboard_data_builds():
    """docs/data.js must build from the committed sample package and be valid JSON."""
    import os
    import subprocess
    import sys
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    subprocess.run([sys.executable, "tools/build_site.py"], cwd=root, check=True, capture_output=True)
    txt = open(os.path.join(root, "docs", "data.js"), encoding="utf-8").read()
    data = json.loads(txt.split("window.VTF_DATA = ", 1)[1].rstrip().rstrip(";"))
    assert len(data["tasks"]) > 100 and data["progress"] and data["manifest"]["counts"]["images"] > 0
    for t in data["tasks"][:50]:
        assert os.path.exists(os.path.join(root, "docs", t["img"]))

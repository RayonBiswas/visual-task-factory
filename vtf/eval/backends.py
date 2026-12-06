"""Model backends. Every backend answers one (task, condition) at a time.

Conditions (the "see or think?" split):
  image       image + question                (what the benchmark measures)
  image+text  image + exact text spec + question  (perception help)
  text        text spec + question, no image  (pure reasoning control)

If a model is right on ``text`` but wrong on ``image``, the failure is perception;
wrong on both is reasoning.
"""
from __future__ import annotations

import base64
import os
import random
import time
from collections import Counter, defaultdict

from ..core import ANSWER_PROMPT, Task

CONDITIONS = ("image", "image+text", "text")


def build_prompt(task: Task, condition: str) -> str:
    parts = []
    if condition in ("image+text", "text"):
        parts.append(f"Exact description of the {'image' if condition == 'image+text' else 'circuit'}:\n{task.text_spec}")
    parts.append(f"Question: {task.question}")
    parts.append(ANSWER_PROMPT if condition != "text" else ANSWER_PROMPT.replace("Look at the image and answer", "Answer"))
    return "\n\n".join(parts)


class Backend:
    name = "base"
    uses_image = True

    def answer(self, task: Task, condition: str, image_path: str) -> dict:
        raise NotImplementedError


class OracleBackend(Backend):
    """Returns the verified answer. Sanity check that the grader accepts truth."""
    name = "oracle"

    def answer(self, task, condition, image_path):
        a = task.answer
        if a.type == "number":
            from fractions import Fraction
            val = f"{float(Fraction(a.value)):.6g}"
        else:
            val = str(a.value)
        return {"reply": f"ANSWER: {val}"}


class RandomBackend(Backend):
    """Guesses a plausible answer of the right type without looking."""
    name = "random"

    def answer(self, task, condition, image_path):
        import hashlib
        r = random.Random(int(hashlib.sha256(f"{task.task_id}|{condition}".encode()).hexdigest()[:12], 16))
        a = task.answer
        if a.type == "choice":
            v = r.choice(a.choices or [a.value])
        elif a.type == "int":
            v = r.randint(0, 1) if "0 or 1" in task.question else r.randint(1, 10)
        elif a.type == "bool":
            v = r.choice(["yes", "no"])
        else:
            v = round(r.uniform(1, 500), 2)
        return {"reply": f"ANSWER: {v}"}


class BlindMajorityBackend(Backend):
    """Answers the most common answer of the question template (needs the package)."""
    name = "blind-majority"
    uses_image = False

    def __init__(self, tasks: list[Task]):
        by = defaultdict(Counter)
        for t in tasks:
            by[t.meta["template"]][str(t.answer.value)] += 1
        self.best = {k: c.most_common(1)[0][0] for k, c in by.items()}

    def answer(self, task, condition, image_path):
        v = self.best.get(task.meta["template"], "0")
        if "/" in v:
            from fractions import Fraction
            v = f"{float(Fraction(v)):.6g}"
        return {"reply": f"ANSWER: {v}"}


class ClaudeBackend(Backend):
    """Claude via the official Anthropic SDK (reads ANTHROPIC_API_KEY or `ant auth login`)."""

    def __init__(self, model: str = "claude-opus-5-5", effort: str = "medium"):
        import anthropic  # optional dependency
        # explicit base URL: some sandboxes set ANTHROPIC_BASE_URL to an internal proxy
        self.client = anthropic.Anthropic(base_url=os.environ.get("VTF_ANTHROPIC_BASE_URL", "https://api.anthropic.com"))
        self.model = model
        self.effort = effort
        self.name = f"{model}@{effort}"

    def answer(self, task, condition, image_path):
        content = []
        if condition != "text":
            with open(image_path, "rb") as f:
                data = base64.standard_b64encode(f.read()).decode("utf-8")
            content.append({"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": data}})
        content.append({"type": "text", "text": build_prompt(task, condition)})
        t0 = time.time()
        resp = self.client.beta.messages.create(
            model=self.model,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": self.effort},
            messages=[{"role": "user", "content": content}],
        )
        if resp.stop_reason == "refusal":
            return {"reply": None, "error": "refusal", "latency": time.time() - t0}
        text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
        u = resp.usage
        return {"reply": text, "latency": round(time.time() - t0, 2),
                "usage": {"input": u.input_tokens, "output": u.output_tokens}}


class HFBackend(Backend):
    """A small open vision-language model from Hugging Face, run locally on CPU with transformers.

    Example: ``--backend hf:Qwen/Qwen2-VL-2B-Instruct --workers 1``. Needs ``pip install torch torchvision
    transformers``. Greedy decoding, so a rerun gives the same replies.
    """

    def __init__(self, model_id: str, max_new_tokens: int = 256):
        import threading

        import torch  # optional dependencies
        from transformers import AutoModelForImageTextToText, AutoProcessor
        self.torch = torch
        self.proc = AutoProcessor.from_pretrained(model_id)
        self.model = AutoModelForImageTextToText.from_pretrained(model_id, dtype=torch.float32).eval()
        self.max_new_tokens = max_new_tokens
        self.lock = threading.Lock()  # one generation at a time; the model already uses every CPU core
        self.name = "hf-" + model_id.split("/")[-1]

    def answer(self, task, condition, image_path):
        from PIL import Image
        content = [{"type": "image"}] if condition != "text" else []
        content.append({"type": "text", "text": build_prompt(task, condition)})
        text = self.proc.apply_chat_template([{"role": "user", "content": content}], add_generation_prompt=True)
        kw = {"text": [text], "return_tensors": "pt"}
        if condition != "text":
            kw["images"] = [Image.open(image_path).convert("RGB")]
        inp = self.proc(**kw)
        with self.lock:
            t0 = time.time()
            with self.torch.no_grad():
                out = self.model.generate(**inp, max_new_tokens=self.max_new_tokens, do_sample=False)
            dt = time.time() - t0
        new = out[:, inp["input_ids"].shape[1]:]
        reply = self.proc.batch_decode(new, skip_special_tokens=True)[0].strip()
        return {"reply": reply, "latency": round(dt, 2),
                "usage": {"input": int(inp["input_ids"].shape[1]), "output": int(new.shape[1])}}


def make_backend(spec: str, tasks: list[Task]) -> Backend:
    """'oracle' | 'random' | 'blind-majority' | 'claude[:model[:effort]]' | 'hf:<org/model>'"""
    if spec == "oracle":
        return OracleBackend()
    if spec == "random":
        return RandomBackend()
    if spec == "blind-majority":
        return BlindMajorityBackend(tasks)
    if spec.startswith("claude"):
        parts = spec.split(":")
        model = parts[1] if len(parts) > 1 and parts[1] else "claude-opus-5-5"
        effort = parts[2] if len(parts) > 2 else "medium"
        return ClaudeBackend(model, effort)
    if spec.startswith("hf:"):
        return HFBackend(spec[3:])
    raise ValueError(f"unknown backend {spec!r}")

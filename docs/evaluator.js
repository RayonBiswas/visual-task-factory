/* Exact JavaScript port of the Python grading pipeline (vtf/core.py + vtf/eval/harness.py + backends.build_prompt).
   Used by the in-browser evaluator; tests/test_js_parity.py checks it against Python on the same inputs. */
(function (root) {
  "use strict";
  const ANSWER_PROMPT = "Look at the image and answer the question. Think if you need to, but end your reply "
    + "with one final line of the form `ANSWER: <value>` (a single number, word or option, no units).";
  const CONDITIONS = ["image", "image+text", "text"];

  // ---- python str.strip(chars)
  function strip(s, chars) {
    let a = 0, b = s.length;
    while (a < b && chars.includes(s[a])) a++;
    while (b > a && chars.includes(s[b - 1])) b--;
    return s.slice(a, b);
  }

  // ---- extract_answer
  function extractAnswer(reply) {
    if (reply === null || reply === undefined) return null;
    reply = String(reply);
    const re = /ANSWER\s*[:=]\s*\**\s*(.+)/gi;
    let m, last = null;
    while ((m = re.exec(reply)) !== null) last = m[1];
    if (last !== null) return strip(strip(last.trim(), "*`. ").trim(), " \t\n\r\f\v");
    const lines = reply.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.length ? lines[lines.length - 1] : null;
  }

  // ---- _parse_number
  const NUM = /[-+]?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?(?:[eE][-+]?\d+)?/;
  function frac(s) {  // Fraction(str) for "3", "2.5", "1e3", "-4"
    if (!/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s)) return NaN;
    return Number(s);
  }
  function parseNumber(s) {
    s = s.split(",").join("").split("Ω").join("").split("ohm").join("");
    const m = s.match(NUM);
    if (!m) return null;
    const tok = m[0].replace(/ /g, "");
    let val;
    if (tok.includes("/")) {
      const [a, b] = tok.split("/"), fa = frac(a), fb = frac(b);
      if (isNaN(fa) || isNaN(fb) || fb === 0) return null;
      val = fa / fb;
    } else {
      val = Number(tok);
      if (!isFinite(val)) return null;
    }
    const low = s.toLowerCase();
    if (/\d\s*k(?:Ω|ohm)?\b/.test(low) || low.includes("kilo")) val *= 1000;
    return val;
  }
  function asFloat(v) { const [a, b] = String(v).split("/"); return Number(a) / Number(b === undefined ? 1 : b); }

  // ---- grade
  function grade(a, replyValue) {
    if (replyValue === null || replyValue === undefined) return false;
    const v = String(replyValue).trim();
    if (a.type === "int") { const x = parseNumber(v); return x !== null && Math.abs(x - parseInt(a.value, 10)) < 1e-9; }
    if (a.type === "number") {
      const x = parseNumber(v); if (x === null) return false;
      const truth = asFloat(a.value);
      if (truth === 0) return Math.abs(x) <= 1e-9;
      return Math.abs(x - truth) / Math.abs(truth) <= (a.rel_tol || 0) + 1e-12;
    }
    if (a.type === "bool") {
      const low = v.toLowerCase();
      const yes = ["yes", "true", "1"].some((p) => low.startsWith(p)), no = ["no", "false", "0"].some((p) => low.startsWith(p));
      if (yes === no) return false;
      return yes === Boolean(a.value);
    }
    if (a.type === "choice") { const n = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); return n(v) === n(a.value); }
    throw new Error("unknown answer type " + a.type);
  }

  // ---- diagnose (signatures precomputed by tools/build_site.py into task.errs)
  function diagnose(t, val) {
    if (val === null || val === undefined) return "no-answer";
    const errs = t.errs || {};
    if (!Object.keys(errs).length) return "unexplained";
    for (const [label, values] of Object.entries(errs)) {
      for (const v of values) {
        let alt;
        if (t.a.type === "number") {
          if (Math.abs(v - asFloat(t.a.value)) <= 1e-9 * Math.max(1, Math.abs(v))) continue;
          alt = { type: "number", value: String(v), rel_tol: t.a.rel_tol };
        } else {
          if (String(v) === String(t.a.value)) continue;
          alt = { type: t.a.type, value: v };
        }
        if (grade(alt, val)) return label;
      }
    }
    return "unexplained";
  }

  // ---- build_prompt
  function buildPrompt(t, condition) {
    const parts = [];
    if (condition === "image+text" || condition === "text") parts.push(`Exact description of the ${condition === "image+text" ? "image" : "circuit"}:\n${t.text}`);
    parts.push(`Question: ${t.q}`);
    parts.push(condition !== "text" ? ANSWER_PROMPT : ANSWER_PROMPT.replace("Look at the image and answer", "Answer"));
    return parts.join("\n\n");
  }

  // ---- _stratified: whole scenes (with their pair variants), spread over families and difficulty
  function stratified(tasks, limit) {
    if (!limit || limit >= tasks.length) return tasks.slice();
    const scenes = new Map();
    for (const t of tasks) { const k = t.pair_of || t.scene; if (!scenes.has(k)) scenes.set(k, []); scenes.get(k).push(t); }
    const keys = [...scenes.keys()].sort((x, y) => {
      const a = scenes.get(x)[0], b = scenes.get(y)[0];
      return a.family < b.family ? -1 : a.family > b.family ? 1 : a.d - b.d;
    });
    const byFam = {};
    for (const k of keys) (byFam[scenes.get(k)[0].family] ||= []).push(k);
    const out = []; let i = 0;
    while (out.length < limit && Object.values(byFam).some((l) => l.length)) {
      for (const fam of Object.keys(byFam).sort()) {
        const ks = byFam[fam];
        if (ks.length) out.push(...scenes.get(ks.splice((i * 7) % ks.length, 1)[0]));
      }
      i++;
    }
    return out;
  }

  // ---- one graded row, same fields as the Python harness writes to results.jsonl
  function displayAnswer(a) {
    if (a.type === "number") return `${a.value}${a.unit ? " " + a.unit : ""}`;
    if (a.type === "bool") return a.value ? "yes" : "no";
    return String(a.value);
  }
  function makeRow(t, condition, backend, r) {
    const val = extractAnswer(r.reply), ok = grade(t.a, val);
    return {
      diagnosis: ok ? null : diagnose(t, val), task_id: t.id, condition, backend, family: t.family, skill: t.skill,
      difficulty: t.d, template: t.tpl, pair_of: t.pair_of, base_task: t.base, answer_changed: t.changed,
      truth: displayAnswer(t.a), extracted: val, correct: ok, reply: r.reply ?? null, error: r.error ?? null,
      latency: r.latency ?? null, usage: r.usage ?? null,
    };
  }

  // ---- summarize
  function acc(rows) { const n = rows.length; return [n ? rows.filter((r) => r.correct).length / n : NaN, n]; }
  function group(rows, key) { const g = {}; for (const r of rows) (g[r[key]] ||= []).push(r); return g; }
  function summarize(rows) {
    const s = {};
    s.overall = {};
    for (const c of CONDITIONS) if (rows.some((r) => r.condition === c)) s.overall[c] = acc(rows.filter((r) => r.condition === c));
    const per = (g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, Object.fromEntries(Object.keys(s.overall).map((c) => [c, acc(v.filter((r) => r.condition === c))]))]));
    s.family = per(group(rows, "family"));
    s.skill = per(group(rows, "skill"));
    const dbin = (d) => { const b = Math.min(4, Math.floor(d * 5)); return `${(b * 0.2).toFixed(1)}-${(b * 0.2 + 0.2).toFixed(1)}`; };
    const withBin = rows.map((r) => ({ ...r, _dbin: dbin(r.difficulty) }));
    s.difficulty = per(Object.fromEntries(Object.entries(group(withBin, "_dbin")).sort()));
    const idx = new Map(rows.map((r) => [r.task_id + "|" + r.condition, r]));
    const split = {};
    for (const r of rows) {
      if (r.condition !== "image") continue;
      const tx = idx.get(r.task_id + "|text"); if (!tx) continue;
      const k = r.correct && tx.correct ? "both right" : !r.correct && tx.correct ? "perception failure (text right, image wrong)"
        : !r.correct && !tx.correct ? "reasoning failure (wrong even from text)" : "image right, text wrong";
      split[k] = (split[k] || 0) + 1;
    }
    s.see_or_think = split;
    const pairs = {};
    for (const r of rows) {
      if (r.pair_of && r.base_task && r.answer_changed) {
        const b = idx.get(r.base_task + "|" + r.condition);
        if (b) { const p = (pairs[r.condition] ||= [0, 0]); p[0]++; p[1] += (b.correct && r.correct) ? 1 : 0; }
      }
    }
    s.pairs = Object.fromEntries(Object.entries(pairs).map(([c, [n, k]]) => [c, { pairs: n, both_correct: k, pair_accuracy: n ? k / n : NaN, item_accuracy: acc(rows.filter((r) => r.condition === c))[0] }]));
    const diag = {};
    for (const r of rows) if (r.diagnosis) { const f = (diag[r.family] ||= {}); f[r.diagnosis] = (f[r.diagnosis] || 0) + 1; }
    s.diagnosis = diag;
    s.errors = rows.filter((r) => r.error).length;
    return s;
  }

  const api = { ANSWER_PROMPT, CONDITIONS, extractAnswer, parseNumber, grade, diagnose, buildPrompt, stratified, makeRow, summarize, displayAnswer };
  if (typeof module === "object" && module.exports) module.exports = api; else root.VTFEval = api;
})(typeof self !== "undefined" ? self : this);

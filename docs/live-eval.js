/* "Evaluate an AI" box on the Evaluation tab.
   Drag an AI onto the drop zone (or click it), run it on real tasks from the sample package, and every reply is
   graded in the browser by docs/evaluator.js, an exact port of the Python grader (checked by tests/test_js_parity.py).
   API keys stay in this tab: they go only to the provider chosen, and are never stored. */
(() => {
  "use strict";
  const D = window.VTF_DATA, E = window.VTFEval;
  if (!D || !E || !document.getElementById("live")) return;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x) => (x == null || isNaN(x) ? "–" : Math.round(x * 100) + "%");
  const nice = (id) => { const a = byId[id].a; if (a.type !== "number") return a.type === "bool" ? (a.value ? "yes" : "no") : String(a.value); const [p, q] = String(a.value).split("/"); return `${+(Number(p) / Number(q || 1)).toPrecision(4)}${a.unit ? " " + a.unit.replace(/^ohm$/, "Ω") : ""}`; };
  const T = D.tasks, byId = Object.fromEntries(T.map((t) => [t.id, t]));

  const AIS = {
    claude: { name: "Claude", sub: "Anthropic API · your key", model: true },
    openai: { name: "Any OpenAI-compatible AI", sub: "OpenAI, OpenRouter (Gemini, Llama…), Ollama, LM Studio", model: true },
    file: { name: "Any AI, by file", sub: "download the task pack, drop its answers back", model: true },
    oracle: { name: "Exact solver", sub: "sanity check: should score 100%", model: false },
    blind: { name: "Blind guess", sub: "most common answer, never looks", model: false },
    random: { name: "Random guess", sub: "a guess of the right type", model: false },
  };
  let kind = null, running = false, stopFlag = false;

  // ------------------------------------------------------------ shelf + drop zone
  $("#shelf").innerHTML = Object.entries(AIS).map(([k, a]) => `<button class="ai" draggable="true" data-ai="${k}" type="button"><span class="ai-ic">${{ claude: "✳", openai: "◎", file: "⇪", oracle: "=", blind: "?", random: "⚄" }[k]}</span><span><b>${esc(a.name)}</b><small>${esc(a.sub)}</small></span></button>`).join("");
  const drop = $("#drop");
  document.querySelectorAll(".ai").forEach((b) => {
    b.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", "vtf-ai:" + b.dataset.ai); e.dataTransfer.effectAllowed = "copy"; drop.classList.add("ready"); });
    b.addEventListener("dragend", () => drop.classList.remove("ready", "over"));
    b.addEventListener("click", () => choose(b.dataset.ai));
  });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove("over"); });
  drop.addEventListener("drop", (e) => {
    e.preventDefault(); drop.classList.remove("over", "ready");
    if (e.dataTransfer.files && e.dataTransfer.files.length) { readFile(e.dataTransfer.files[0]); return; }
    const t = e.dataTransfer.getData("text/plain");
    if (t.startsWith("vtf-ai:")) choose(t.slice(7));
  });
  $("#live-file").addEventListener("change", (e) => { if (e.target.files[0]) readFile(e.target.files[0]); e.target.value = ""; });

  function choose(k) {
    if (running || !AIS[k]) return;
    kind = k;
    document.querySelectorAll(".ai").forEach((b) => b.classList.toggle("on", b.dataset.ai === k));
    $(".drop-empty", drop).hidden = true;
    const set = $(".drop-set", drop); set.hidden = false;
    const a = AIS[k];
    const nOpts = (def) => [12, 30, 60, 120, T.length].map((n) => `<option value="${n}" ${n === def ? "selected" : ""}>${n === T.length ? `all ${n} tasks` : `about ${n} tasks`}</option>`).join("");
    const common = (def) => `<div class="row2"><label>Tasks<select id="l-n">${nOpts(def)}</select></label>
      <fieldset class="conds"><legend>Ask from</legend>${E.CONDITIONS.map((c, i) => `<label class="ck"><input type="checkbox" value="${c}" ${i === 0 || (i === 2 && k !== "claude" && k !== "openai") ? "checked" : ""}> ${c === "image" ? "image" : c === "text" ? "text only" : "image + text"}</label>`).join("")}</fieldset></div>
      <p class="muted small" id="l-est"></p>`;
    let body = "";
    if (k === "claude") body = `<div class="row2"><label>API key<input id="l-key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…"></label>
        <label>Model<input id="l-model" list="l-models" value="claude-opus-5-5" spellcheck="false"><datalist id="l-models"><option value="claude-opus-5-5"><option value="claude-sonnet-5-5"><option value="claude-haiku-5-5"><option value="claude-fable-5-2"></datalist></label>
        <label>Effort<select id="l-effort"><option>low</option><option selected>medium</option><option>high</option></select></label></div>
        <p class="fine">Your key stays in this tab and goes only to api.anthropic.com. It is never saved or sent anywhere else. Get one at console.anthropic.com.</p>${common(30)}`;
    else if (k === "openai") body = `<div class="presets">${[["OpenAI", "https://api.openai.com/v1"], ["OpenRouter", "https://openrouter.ai/api/v1"], ["Ollama (local)", "http://localhost:11434/v1"], ["LM Studio (local)", "http://localhost:1234/v1"]].map(([n, u]) => `<button type="button" class="btn ghost small" data-url="${u}">${n}</button>`).join("")}</div>
        <div class="row2"><label>Base URL<input id="l-url" value="https://api.openai.com/v1" spellcheck="false"></label>
        <label>Model id<input id="l-model" placeholder="the model id from your provider" spellcheck="false"></label>
        <label>API key<input id="l-key" type="password" autocomplete="off" spellcheck="false" placeholder="not needed for local models"></label></div>
        <p class="fine">The model must accept images. Your key goes only to the URL above and is never saved.</p>${common(30)}`;
    else if (k === "file") body = `<ol class="steps-sm"><li><button type="button" class="btn ghost small" id="l-pack">Download the task pack</button> <span class="muted small">(prompts + image links, JSONL; size below)</span></li>
        <li>Have any AI answer each prompt (chat app, script, other API).</li>
        <li>Drop the answers file on this box, or <button type="button" class="linkish" id="l-pick">choose it</button>. Accepted: <code>vtf eval</code> results.jsonl, or JSONL/JSON/CSV with <code>id</code> and <code>answer</code> (optional <code>condition</code>).</li></ol>
        <div class="row2"><label>Pack size<select id="l-n">${nOpts(60)}</select></label></div>`;
    else body = `<p class="muted small">${esc(a.sub)}. Runs instantly, no key needed: a quick way to see the full report.</p>${common(T.length)}`;
    set.innerHTML = `<div class="set-head"><b>${esc(a.name)}</b><button type="button" class="linkish" id="l-change">change</button></div>${body}
      ${k === "file" ? "" : `<div class="run-row"><button class="btn" id="l-run" type="button">Evaluate</button><button class="btn ghost" id="l-stop" type="button" hidden>Stop</button></div>`}<p class="err small" id="l-err" role="alert"></p>`;
    $("#l-change").addEventListener("click", reset);
    set.querySelectorAll("[data-url]").forEach((b) => b.addEventListener("click", () => ($("#l-url").value = b.dataset.url)));
    if (k === "file") { $("#l-pack").addEventListener("click", downloadPack); $("#l-pick").addEventListener("click", () => $("#live-file").click()); return; }
    const est = () => { const n = picked().length, c = conds().length; $("#l-est").textContent = `${n * c} ${a.model ? "requests" : "answers"} (${n} tasks × ${c} condition${c > 1 ? "s" : ""}), whole scenes with their minimal pairs.`; };
    set.querySelectorAll("#l-n, .conds input").forEach((el) => el.addEventListener("change", est)); est();
    $("#l-run").addEventListener("click", run);
    $("#l-stop").addEventListener("click", () => { stopFlag = true; $("#l-stop").disabled = true; });
  }
  function reset() {
    if (running) return;
    kind = null; document.querySelectorAll(".ai").forEach((b) => b.classList.remove("on"));
    $(".drop-set", drop).hidden = true; $(".drop-empty", drop).hidden = false;
  }
  const picked = () => E.stratified(T, Number($("#l-n").value));
  const conds = () => [...document.querySelectorAll(".conds input:checked")].map((i) => i.value);
  const err = (m) => { const e = $("#l-err"); if (e) e.textContent = m || ""; };

  // ------------------------------------------------------------ backends
  const imgCache = new Map();
  async function imageB64(t) {
    if (!imgCache.has(t.img)) imgCache.set(t.img, fetch(t.img).then((r) => { if (!r.ok) throw new Error("image " + r.status); return r.blob(); })
      .then((b) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = no; fr.readAsDataURL(b); })));
    return imgCache.get(t.img);
  }
  let majority = null;
  function blindAnswer(t) {
    if (!majority) {
      const by = {};
      for (const x of T) { const c = (by[x.tpl] ||= {}), v = String(x.a.value); c[v] = (c[v] || 0) + 1; }
      majority = Object.fromEntries(Object.entries(by).map(([k, c]) => [k, Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]]));
    }
    let v = majority[t.tpl] ?? "0";
    if (v.includes("/")) { const [a, b] = v.split("/"); v = String(+(Number(a) / Number(b)).toPrecision(6)); }
    return v;
  }
  function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function randomAnswer(t, c) {
    let x = hash(t.id + "|" + c); const r = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296);
    const a = t.a;
    if (a.type === "choice") { const ch = a.choices || [a.value]; return ch[Math.floor(r() * ch.length)]; }
    if (a.type === "int") return /0 or 1/.test(t.q) ? String(Math.floor(r() * 2)) : String(1 + Math.floor(r() * 10));
    if (a.type === "bool") return r() < .5 ? "yes" : "no";
    return (1 + r() * 499).toFixed(2);
  }
  function oracleAnswer(t) { const a = t.a; if (a.type === "number") { const [p, q] = String(a.value).split("/"); return String(+(Number(p) / Number(q || 1)).toPrecision(6)); } return String(a.value); }

  let anthropic = null;
  async function claudeClient(key) {
    if (!anthropic || anthropic.key !== key) {
      let mod;
      try { mod = await import("https://esm.sh/@anthropic-ai/sdk"); } catch (e) { throw new Error("Couldn't load the Anthropic SDK from esm.sh (check your network or ad-blocker)."); }
      const Anthropic = mod.default || mod.Anthropic;
      anthropic = { key, Anthropic, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true }) };
    }
    return anthropic;
  }
  async function askClaude(cfg, t, c) {
    const { client, Anthropic } = await claudeClient(cfg.key);
    const content = [];
    if (c !== "text") content.push({ type: "image", source: { type: "base64", media_type: "image/png", data: await imageB64(t) } });
    content.push({ type: "text", text: E.buildPrompt(t, c) });
    const t0 = performance.now();
    try {
      const resp = await client.beta.messages.create({
        model: cfg.model, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: cfg.effort }, messages: [{ role: "user", content }],
      });
      const latency = +((performance.now() - t0) / 1000).toFixed(2);
      if (resp.stop_reason === "refusal") return { reply: null, error: "refusal", latency };
      const text = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      return { reply: text, latency, usage: { input: resp.usage.input_tokens, output: resp.usage.output_tokens } };
    } catch (e) {
      if (Anthropic.AuthenticationError && e instanceof Anthropic.AuthenticationError) throw Object.assign(new Error("The API key was rejected (401). Check it and try again."), { fatal: true });
      if (Anthropic.PermissionDeniedError && e instanceof Anthropic.PermissionDeniedError) throw Object.assign(new Error("This key can't use that model (403)."), { fatal: true });
      if (Anthropic.NotFoundError && e instanceof Anthropic.NotFoundError) throw Object.assign(new Error(`Model "${cfg.model}" was not found (404).`), { fatal: true });
      if (Anthropic.RateLimitError && e instanceof Anthropic.RateLimitError) return { reply: null, error: "rate limited (429) after retries" };
      if (Anthropic.APIConnectionError && e instanceof Anthropic.APIConnectionError) return { reply: null, error: "network error" };
      return { reply: null, error: String(e.message || e).slice(0, 300) };
    }
  }
  async function askOpenAI(cfg, t, c) {
    const content = [{ type: "text", text: E.buildPrompt(t, c) }];
    if (c !== "text") content.push({ type: "image_url", image_url: { url: "data:image/png;base64," + await imageB64(t) } });
    const t0 = performance.now();
    let res;
    try {
      res = await fetch(cfg.url.replace(/\/+$/, "") + "/chat/completions", {
        method: "POST", headers: { "content-type": "application/json", ...(cfg.key ? { authorization: "Bearer " + cfg.key } : {}) },
        body: JSON.stringify({ model: cfg.model, messages: [{ role: "user", content }] }),
      });
    } catch (e) { throw Object.assign(new Error(`Couldn't reach ${cfg.url} (network or CORS). Local servers must allow this site's origin.`), { fatal: true }); }
    const latency = +((performance.now() - t0) / 1000).toFixed(2);
    if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`The provider rejected the key (${res.status}).`), { fatal: true });
    if (res.status === 404) throw Object.assign(new Error(`Not found (404): check the base URL and model id.`), { fatal: true });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { reply: null, error: `${res.status}: ${(j.error && (j.error.message || j.error)) || res.statusText}`.slice(0, 300), latency };
    const m = j.choices && j.choices[0] && j.choices[0].message;
    const text = m ? (Array.isArray(m.content) ? m.content.map((p) => p.text || "").join("") : m.content) : null;
    return { reply: text ?? null, latency, usage: j.usage ? { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } : null };
  }

  // ------------------------------------------------------------ run
  async function run() {
    err("");
    const cs = conds(); if (!cs.length) return err("Pick at least one condition.");
    const tasks = picked(), cfg = {};
    if (kind === "claude") {
      cfg.key = $("#l-key").value.trim(); cfg.model = $("#l-model").value.trim(); cfg.effort = $("#l-effort").value;
      if (!cfg.key) return err("Paste your Anthropic API key first.");
      if (!cfg.model) return err("Enter a model id.");
    } else if (kind === "openai") {
      cfg.url = $("#l-url").value.trim(); cfg.model = $("#l-model").value.trim(); cfg.key = $("#l-key").value.trim();
      if (!/^https?:\/\//.test(cfg.url)) return err("Enter the provider's base URL.");
      if (!cfg.model) return err("Enter the model id.");
    }
    const backend = kind === "claude" ? `${cfg.model}@${cfg.effort}` : kind === "openai" ? cfg.model : { oracle: "oracle", blind: "blind-majority", random: "random" }[kind];
    const ask = kind === "claude" ? (t, c) => askClaude(cfg, t, c) : kind === "openai" ? (t, c) => askOpenAI(cfg, t, c)
      : async (t, c) => ({ reply: "ANSWER: " + (kind === "oracle" ? oracleAnswer(t) : kind === "blind" ? blindAnswer(t) : randomAnswer(t, c)) });
    const jobs = tasks.flatMap((t) => cs.map((c) => [t, c]));
    const rows = [];
    running = true; stopFlag = false;
    $("#l-run").disabled = true; $("#l-stop").hidden = false; $("#l-stop").disabled = false;
    progress(0, jobs.length, rows);
    let next = 0, fatal = null;
    const worker = async () => {
      while (!stopFlag && !fatal && next < jobs.length) {
        const [t, c] = jobs[next++];
        let r;
        try { r = await ask(t, c); } catch (e) { if (e.fatal) { fatal = e; break; } r = { reply: null, error: String(e.message || e).slice(0, 300) }; }
        rows.push(E.makeRow(t, c, backend, r));
        progress(rows.length, jobs.length, rows);
      }
    };
    await Promise.all(Array.from({ length: AIS[kind].model ? 4 : 1 }, worker));
    running = false;
    $("#l-run").disabled = false; $("#l-stop").hidden = true;
    if (fatal) err(fatal.message);
    if (!rows.length) { $("#live-progress").hidden = true; return; }
    finish(backend, rows, AIS[kind].model, stopFlag ? "stopped early" : "");
  }
  function progress(i, n, rows) {
    const p = $("#live-progress"); p.hidden = false;
    const ok = rows.filter((r) => r.correct).length, errs = rows.filter((r) => r.error).length;
    const last = rows.slice(-4).reverse();
    p.innerHTML = `<div class="pbar"><div style="width:${n ? 100 * i / n : 0}%"></div></div>
      <p class="small"><b>${i}/${n}</b> answered · ${ok} correct${errs ? ` · <span class="no">${errs} errors</span>` : ""}</p>
      <div class="ticker">${last.map((r) => `<div class="tk"><img src="${esc(byId[r.task_id].img)}" alt=""><span class="${r.correct ? "yes" : "no"}">${r.correct ? "✓" : "✗"}</span><span class="small">${esc(r.condition)} · truth <b>${esc(nice(r.task_id))}</b> · said <b>${esc(r.extracted ?? (r.error ? "error" : "nothing"))}</b>${r.diagnosis && r.diagnosis !== "unexplained" ? ` · <i>${esc(r.diagnosis)}</i>` : ""}</span></div>`).join("")}</div>`;
  }

  // ------------------------------------------------------------ answers files
  function readFile(f) {
    const fr = new FileReader();
    fr.onload = () => { try { importAnswers(String(fr.result), f.name); } catch (e) { choose("file"); err("Couldn't read that file: " + e.message); } };
    fr.readAsText(f);
  }
  function parseRecords(text) {
    const s = text.trim();
    if (!s) return [];
    if (s[0] === "[" || (s[0] === "{" && !s.includes("\n{"))) {
      const j = JSON.parse(s);
      if (Array.isArray(j)) return j;
      if (Array.isArray(j.results)) return j.results;
      return Object.entries(j).map(([id, answer]) => ({ id, answer }));
    }
    if (s[0] === "{") return s.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
    const lines = s.split(/\r?\n/).filter((l) => l.trim());
    const cells = (l) => { const out = []; let cur = "", q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((c) => c.trim()); };
    const head = cells(lines[0]).map((h) => h.toLowerCase());
    const hasHead = head.some((h) => ["id", "task_id", "answer", "reply"].includes(h));
    const cols = hasHead ? head : ["id", "answer", "condition"];
    return (hasHead ? lines.slice(1) : lines).map((l) => Object.fromEntries(cells(l).map((v, i) => [cols[i] || "c" + i, v])));
  }
  function importAnswers(text, fname) {
    const recs = parseRecords(text);
    const rows = []; let unknown = 0;
    for (const r of recs) {
      const id = r.task_id ?? r.id, t = byId[id];
      if (!t) { unknown++; continue; }
      const reply = r.reply != null ? r.reply : r.answer != null && r.answer !== "" ? "ANSWER: " + r.answer : r.extracted != null ? "ANSWER: " + r.extracted : null;
      const c = E.CONDITIONS.includes(r.condition) ? r.condition : "image";
      rows.push(E.makeRow(t, c, r.backend || fname.replace(/\.[^.]+$/, ""), { reply, error: r.error ?? null, latency: r.latency ?? null, usage: r.usage ?? null }));
    }
    if (!rows.length) { choose("file"); err(`No answers matched task ids in this package${unknown ? ` (${unknown} unknown ids)` : ""}. Use the ids from the task pack.`); return; }
    const isBase = /^(oracle|random|blind-majority)$/.test(rows[0].backend);
    finish(rows[0].backend, rows, !isBase, unknown ? `${unknown} rows with unknown ids skipped` : "", fname);
  }
  function downloadPack() {
    const tasks = picked();
    const lines = tasks.map((t) => JSON.stringify({ id: t.id, image_url: new URL(t.img, location.href).href, prompt: E.buildPrompt(t, "image"), text_only_prompt: E.buildPrompt(t, "text") }));
    save(`vtf-task-pack-${tasks.length}.jsonl`, lines.join("\n") + "\n", "application/x-ndjson");
    save(`vtf-answers-template-${tasks.length}.csv`, "id,answer,condition\n" + tasks.map((t) => `${t.id},,image`).join("\n") + "\n", "text/csv");
  }
  function save(name, text, type) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ------------------------------------------------------------ results
  let lastRun = null;
  const perTask = (rows) => { const o = {}; for (const r of rows) (o[r.task_id] ||= {})[r.condition] = { ok: r.correct, said: r.extracted, dx: r.diagnosis }; return o; };
  function finish(backend, rows, isModel, note, fname) {
    const summary = E.summarize(rows);
    const name = "live-" + backend.replace(/[^\w.@-]+/g, "_");
    lastRun = { name, backend, is_model: isModel, summary, rows, at: new Date().toISOString(), note: note || "", source: fname || "browser" };
    D.runs = D.runs.filter((r) => r.name !== name).concat({ name, backend, is_model: isModel, summary, per_task: perTask(rows) });
    if (window.VTFApp) window.VTFApp.evaluation();
    try { localStorage.setItem("vtf-live-run", JSON.stringify({ ...lastRun, rows: rows.map((r) => ({ ...r, reply: r.reply && r.reply.slice(-1500) })) })); } catch (e) { /* quota or private mode */ }
    render(lastRun);
  }
  function render(L) {
    const s = L.summary, el = $("#live-results"); el.hidden = false;
    const conds = Object.keys(s.overall);
    const kpis = conds.map((c) => `<div class="kpi"><b>${pct(s.overall[c][0])}</b><span>${c === "image" ? "from the image" : c === "text" ? "from text only" : "image + text"} · ${s.overall[c][1]} answers</span></div>`).join("")
      + Object.entries(s.pairs).filter(([c]) => c === "image" || conds.length === 1).map(([c, p]) => `<div class="kpi"><b>${pct(p.pair_accuracy)}</b><span>minimal pairs, both right (${p.both_correct}/${p.pairs})</span></div>`).join("");
    const fam = Object.entries(s.family).map(([f, v]) => `<div class="row"><span>${esc(f)}</span><div class="track"><div class="fill" style="width:${100 * (v[conds[0]]?.[0] || 0)}%"></div></div><span class="num">${pct(v[conds[0]]?.[0])}</span></div>`).join("");
    const sot = Object.entries(s.see_or_think);
    const dx = Object.entries(s.diagnosis).flatMap(([f, e]) => Object.entries(e).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(f)}</td><td>${esc(k)}</td><td>${v}</td></tr>`));
    const errorsNote = s.errors ? `<p class="no small">${s.errors} request(s) failed and count as wrong. First error: ${esc((L.rows.find((r) => r.error) || {}).error)}</p>` : "";
    el.innerHTML = `<div class="res-head"><h3>${esc(L.backend)}</h3><span class="muted small">${L.rows.length} graded answers · ${new Date(L.at).toLocaleString()}${L.note ? " · " + esc(L.note) : ""}</span>
        <span class="grow"></span><button class="btn ghost small" id="l-dl-rows" type="button">results.jsonl</button><button class="btn ghost small" id="l-dl-sum" type="button">summary.json</button></div>
      ${errorsNote}<div class="kpis">${kpis}</div>
      <div class="grid2"><div><h4>By family (${esc(conds[0])})</h4><div class="bars">${fam}</div></div>
        <div><h4>See or think?</h4>${sot.length ? `<table class="tbl">${sot.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")}</table>` : `<p class="muted small">Run with both <b>image</b> and <b>text only</b> to split mistakes into perception vs reasoning.</p>`}
        <h4>Named mistakes</h4>${dx.length ? `<table class="tbl"><tr><th>family</th><th>mistake</th><th>n</th></tr>${dx.join("")}</table>` : `<p class="muted small">No wrong answers to diagnose.</p>`}</div></div>
      <div class="res-list-head"><h4>Every answer</h4><label class="ck small"><input type="checkbox" id="l-wrong"> wrong only</label></div>
      <div class="res-list" id="l-list"></div>`;
    const list = () => {
      const wrong = $("#l-wrong").checked;
      const rs = L.rows.filter((r) => !wrong || !r.correct).slice(0, 300);
      $("#l-list").innerHTML = rs.map((r) => `<button class="res-row" type="button" data-id="${esc(r.task_id)}"><img src="${esc(byId[r.task_id].img)}" alt="" loading="lazy"><span class="${r.correct ? "yes" : "no"}">${r.correct ? "✓" : "✗"}</span>
        <span class="q">${esc(byId[r.task_id].q.replace(/^Two wires that cross.*?drawn\. /, ""))}</span><span class="small">${esc(r.condition)}</span><span class="small">truth <b>${esc(nice(r.task_id))}</b></span><span class="small">said <b>${esc(r.extracted ?? (r.error ? "error" : "–"))}</b></span><span class="small dx">${esc(r.diagnosis && r.diagnosis !== "unexplained" ? r.diagnosis : "")}</span></button>`).join("") || `<p class="muted small">Nothing wrong. Every answer was correct.</p>`;
      $("#l-list").querySelectorAll(".res-row").forEach((b) => b.addEventListener("click", () => window.VTFApp && window.VTFApp.openTask(b.dataset.id, rs.map((r) => byId[r.task_id]))));
    };
    $("#l-wrong").addEventListener("change", list); list();
    $("#l-dl-rows").addEventListener("click", () => save(`${L.name}-results.jsonl`, L.rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "application/x-ndjson"));
    $("#l-dl-sum").addEventListener("click", () => save(`${L.name}-summary.json`, JSON.stringify(L.summary, (k, v) => (typeof v === "number" && isNaN(v) ? null : v), 2), "application/json"));
  }

  // restore the last run from this browser
  try {
    const saved = JSON.parse(localStorage.getItem("vtf-live-run") || "null");
    if (saved && saved.rows && saved.rows.every((r) => byId[r.task_id])) {
      lastRun = saved;
      D.runs = D.runs.filter((r) => r.name !== saved.name).concat({ name: saved.name, backend: saved.backend, is_model: saved.is_model, summary: E.summarize(saved.rows), per_task: perTask(saved.rows) });
      if (window.VTFApp) window.VTFApp.evaluation();
      render({ ...saved, summary: E.summarize(saved.rows), note: (saved.note ? saved.note + " · " : "") + "restored from this browser" });
    }
  } catch (e) { /* ignore a broken saved run */ }
})();

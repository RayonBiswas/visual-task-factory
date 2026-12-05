/* Visual Task Factory dashboard. Data comes from data.js (built by tools/build_site.py). */
(() => {
  "use strict";
  const D = window.VTF_DATA;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x) => (x == null || isNaN(x) ? "–" : Math.round(x * 100) + "%");
  if (!D) { document.body.innerHTML = "<p style='padding:2rem'>data.js is missing. Run <code>python tools/build_site.py</code>.</p>"; return; }

  const T = D.tasks;
  const byId = Object.fromEntries(T.map((t) => [t.id, t]));
  const fams = [...new Set(T.map((t) => t.family))].sort();
  const skills = [...new Set(T.map((t) => t.skill))].sort();

  // ---------------------------------------------------------- grader (port of vtf/core.py)
  function fracToFloat(v) { const [a, b] = String(v).split("/"); return Number(a) / Number(b || 1); }
  function answerText(a) {
    if (a.type === "number") { const x = fracToFloat(a.value); return `${+x.toPrecision(4)} ${a.unit || ""}`.trim(); }
    if (a.type === "bool") return a.value ? "yes" : "no";
    return `${a.value} ${a.unit || ""}`.trim();
  }
  function parseNumber(s) {
    s = s.replace(/,/g, "").replace(/Ω|ohms?/gi, (m) => (m === "Ω" ? "" : " "));
    const m = s.match(/[-+]?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?(?:[eE][-+]?\d+)?/);
    if (!m) return null;
    let tok = m[0].replace(/\s/g, ""), val;
    if (tok.includes("/")) { const [a, b] = tok.split("/"); val = Number(a) / Number(b); } else val = Number(tok);
    if (!isFinite(val)) return null;
    if (/\d\s*k\b/i.test(s) || /kilo/i.test(s)) val *= 1000;
    return val;
  }
  function grade(a, v) {
    if (v == null) return false;
    v = String(v).trim();
    if (!v) return false;
    if (a.type === "int") { const x = parseNumber(v); return x !== null && Math.abs(x - a.value) < 1e-9; }
    if (a.type === "number") {
      const x = parseNumber(v); if (x === null) return false;
      const t = fracToFloat(a.value); return Math.abs(x - t) / Math.abs(t) <= a.rel_tol + 1e-12;
    }
    if (a.type === "bool") {
      const l = v.toLowerCase(), yes = /^(yes|true|1|y)\b/.test(l), no = /^(no|false|0|n)\b/.test(l);
      return yes !== no && yes === Boolean(a.value);
    }
    const n = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
    return n(v) === n(a.value);
  }

  // ---------------------------------------------------------- tabs
  const tabs = document.querySelectorAll("#tabs button");
  function show(name) {
    tabs.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("active", s.id === name));
    if (location.hash !== "#/" + name) history.replaceState(null, "", "#/" + name);
    if (name === "quiz" && !quiz.cur) nextQuiz();
  }
  tabs.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));

  const tag = (t) => `<span class="tag fam-${t.family}">${t.family}</span><span class="tag">${esc(t.skill)}</span><span class="tag">difficulty ${t.d.toFixed(2)}</span>${t.pair_of ? '<span class="tag pair">pair variant</span>' : ""}`;

  // ---------------------------------------------------------- overview
  function overview() {
    const m = D.manifest, r = m.report;
    const stRows = D.selftest.flatMap((s) => s.rows);
    const k = [
      [m.counts.tasks, "verified tasks"], [m.counts.images, "images"], [fams.length, "task families"],
      [r.pairs_accepted, "minimal pairs"],
      [D.verify ? `${D.verify.ok}/${D.verify.images_checked}` : "–", "rebuilt byte-identical", true],
      [stRows.length ? `${stRows.filter((x) => x.caught && x.gate !== "control").length}/${stRows.filter((x) => x.gate !== "control").length}` : "–", "injected faults caught", true],
      [D.pytest ? D.pytest.passed : "–", "tests passing", true],
      [pct(r.blind_majority_baseline_accuracy), "blind-guess baseline"],
    ];
    $("#kpis").innerHTML = k.map(([v, l, good]) => `<div class="kpi ${good ? "good" : ""}"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");
    const P = D.progress, done = P.filter((p) => p.done).length;
    $("#progressbar div").style.width = (100 * done / P.length) + "%";
    $("#progress").innerHTML = P.map((p) => `<li class="${p.done ? "done" : "todo"}"><span class="ic">${p.done ? "✓" : "!"}</span><div>${esc(p.name)}<div class="d">${esc(p.detail)}</div></div></li>`).join("")
      + `<li class="done"><span class="ic">∑</span><div><b>${done} of ${P.length} milestones done</b></div></li>`;
    $("#commits").innerHTML = D.commits.slice(0, 8).map((c) => `<li><code>${esc(c.hash)}</code>${esc(c.date.slice(0, 16).replace("T", " "))} · ${esc(c.msg)}</li>`).join("") || "<li class='muted'>no git history found</li>";
    $("#samples").innerHTML = fams.map((f) => {
      const c = T.filter((t) => t.family === f && !t.pair_of);
      const t = c.reduce((b, x) => (Math.abs(x.d - 0.5) < Math.abs(b.d - 0.5) ? x : b), c[0]);
      return `<div class="sample" data-id="${t.id}" tabindex="0" role="button"><img src="${t.img}" alt="${f} sample" loading="lazy"><p><b>${f}</b>: ${esc(t.q.replace(/^Two wires that cross.*?drawn\. /, ""))}</p></div>`;
    }).join("");
    $("#built").textContent = `Data built ${D.built_utc} · package generated ${m.created_utc} · seed ${m.config.seed}`;
  }

  // ---------------------------------------------------------- explore
  let shown = 36, filtered = T;
  const fill = (sel, items) => items.forEach((x) => sel.insertAdjacentHTML("beforeend", `<option>${esc(x)}</option>`));
  fill($("#f-family"), fams); fill($("#f-skill"), skills); fill($("#q-family"), fams);
  function inRange(d, r) { if (!r) return true; const [a, b] = r.split("-").map(Number); return d >= a && d < b; }
  function applyFilters() {
    const f = $("#f-family").value, s = $("#f-skill").value, r = $("#f-diff").value, k = $("#f-kind").value, q = $("#f-q").value.toLowerCase();
    filtered = T.filter((t) => (!f || t.family === f) && (!s || t.skill === s) && inRange(t.d, r)
      && (!k || (k === "pair") === Boolean(t.pair_of)) && (!q || t.q.toLowerCase().includes(q) || t.id.includes(q)));
    shown = 36; renderGrid();
  }
  function renderGrid() {
    $("#f-count").textContent = `${filtered.length} tasks`;
    $("#grid").innerHTML = filtered.slice(0, shown).map((t) => `<button class="tcard" data-id="${t.id}"><div class="thumb"><img src="${t.img}" alt="" loading="lazy"></div><div class="body"><div class="tags">${tag(t)}</div>${esc(t.q.replace(/^Two wires that cross.*?drawn\. /, ""))}</div></button>`).join("");
    $("#more").style.display = filtered.length > shown ? "" : "none";
  }
  ["#f-family", "#f-skill", "#f-diff", "#f-kind"].forEach((s) => $(s).addEventListener("change", applyFilters));
  $("#f-q").addEventListener("input", applyFilters);
  $("#more").addEventListener("click", () => { shown += 36; renderGrid(); });

  // ---------------------------------------------------------- modal
  function modelResults(t) {
    return D.runs.map((r) => ({ r, res: r.per_task[t.id] })).filter((x) => x.res);
  }
  function openTask(id) {
    const t = byId[id]; if (!t) return;
    $("#m-img").src = t.img; $("#m-tags").innerHTML = tag(t); $("#m-title").textContent = t.q;
    $("#m-answer").hidden = true; $("#m-answer").textContent = "Verified answer: " + answerText(t.a) + (t.a.type === "number" ? `  (exact ${t.a.value}, accepted within ±${t.a.rel_tol * 100}%)` : "");
    $("#m-reveal").hidden = false;
    $("#m-text").textContent = t.text;
    const same = T.filter((x) => x.img === t.img && x.id !== t.id);
    const mr = modelResults(t);
    $("#m-others").innerHTML = (same.length ? `<div class="others"><b>Other questions on this image</b><ul>${same.map((x) => `<li><a href="#" data-id="${x.id}">${esc(x.q.replace(/^Two wires that cross.*?drawn\. /, ""))}</a></li>`).join("")}</ul></div>` : "")
      + (t.pair_of ? `<p class="small"><b>Perturbation:</b> ${esc(t.pert)} · answer ${t.changed ? "changed" : "unchanged"} · <a href="#" data-id="${t.base}">open the original</a></p>` : "")
      + (mr.length ? `<div class="others"><b>Backend answers</b><ul>${mr.map(({ r, res }) => `<li>${esc(r.name)}: ${Object.entries(res).map(([c, v]) => `${c} <span class="${v.ok ? "yes" : "no"}">${esc(v.said ?? "–")}</span>${v.dx ? ` (${esc(v.dx)})` : ""}`).join(", ")}</li>`).join("")}</ul></div>` : "");
    $("#m-prov").innerHTML = `task ${esc(t.id)}<br>seed ${t.seed}<br>image sha256 ${esc(t.sha)}…<br>difficulty factors ${esc(JSON.stringify(t.df))}`;
    $("#modal").hidden = false; $("#m-close").focus();
  }
  $("#m-reveal").addEventListener("click", () => { $("#m-answer").hidden = false; $("#m-reveal").hidden = true; });
  $("#m-close").addEventListener("click", () => ($("#modal").hidden = true));
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#modal").hidden = true; });
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-id]");
    if (el && !el.closest("#p-table")) { e.preventDefault(); openTask(el.dataset.id); }
  });
  document.addEventListener("keydown", (e) => { const el = e.target.closest?.(".sample"); if (el && e.key === "Enter") openTask(el.dataset.id); });

  // ---------------------------------------------------------- quiz
  const quiz = { cur: null, n: 0, ok: 0 };
  function nextQuiz() {
    const f = $("#q-family").value, r = $("#q-diff").value;
    const pool = T.filter((t) => (!f || t.family === f) && inRange(t.d, r));
    const t = pool[Math.floor(Math.random() * pool.length)];
    quiz.cur = t;
    $("#q-img").src = t.img; $("#q-tags").innerHTML = tag(t); $("#q-text").textContent = t.q;
    $("#q-input").value = ""; $("#q-result").className = "result"; $("#q-result").textContent = "";
    const hint = t.a.type === "bool" ? "yes / no" : t.a.type === "choice" ? "a label, e.g. R3 or AND" : t.a.unit ? `a number (${t.a.unit})` : "a number";
    $("#q-input").placeholder = "Your answer: " + hint;
    const bl = D.runs.filter((x) => !x.is_model && x.name !== "baseline-oracle").map((x) => `${x.name.replace("baseline-", "")} ${pct(x.summary.overall.image?.[0])}`);
    const model = D.runs.filter((x) => x.is_model).map((x) => `${x.name} ${pct(x.summary.overall.image?.[0])}`);
    $("#q-baselines").textContent = "For comparison (image condition): " + [...bl, ...model].join(" · ");
  }
  $("#q-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = quiz.cur; if (!t) return;
    if ($("#q-result").dataset.done === t.id) { nextQuiz(); return; }
    const ok = grade(t.a, $("#q-input").value);
    quiz.n++; if (ok) quiz.ok++;
    $("#q-score").textContent = `${quiz.ok} / ${quiz.n}`;
    $("#q-result").className = "result " + (ok ? "ok" : "bad");
    $("#q-result").textContent = (ok ? "Correct. " : "Not quite. ") + "Verified answer: " + answerText(t.a) + ". Press Enter for the next one.";
    $("#q-result").dataset.done = t.id;
  });
  $("#q-skip").addEventListener("click", nextQuiz);
  $("#q-family").addEventListener("change", nextQuiz); $("#q-diff").addEventListener("change", nextQuiz);

  // ---------------------------------------------------------- pairs
  const variants = [...new Set(T.filter((t) => t.pair_of).map((t) => t.scene))];
  let pi = 0;
  function renderPair() {
    if (!variants.length) { $("#p-change").textContent = "No minimal pairs in this package."; return; }
    const vs = variants[pi], vTasks = T.filter((t) => t.scene === vs), v0 = vTasks[0];
    const base = T.filter((t) => t.scene === v0.pair_of);
    $("#p-pos").textContent = `${pi + 1} of ${variants.length} · ${v0.family}`;
    $("#p-change").textContent = "Change: " + v0.pert;
    $("#p-a").src = base[0].img; $("#p-b").src = v0.img;
    const rows = vTasks.map((v) => { const b = byId[v.base]; return `<tr class="${v.changed ? "chg" : ""}"><td>${esc(v.q.replace(/^Two wires that cross.*?drawn\. /, ""))}</td><td>${esc(answerText(b.a))}</td><td>${esc(answerText(v.a))}</td><td>${v.changed ? "<span class='no'>changed</span>" : "same"}</td></tr>`; });
    $("#p-table").innerHTML = `<tr><th>Question</th><th>Original answer</th><th>Variant answer</th><th></th></tr>${rows.join("")}`;
  }
  $("#p-prev").addEventListener("click", () => { pi = (pi - 1 + variants.length) % variants.length; renderPair(); });
  $("#p-next").addEventListener("click", () => { pi = (pi + 1) % variants.length; renderPair(); });

  // ---------------------------------------------------------- validation
  function validation() {
    const r = D.manifest.report;
    const gates = [["G1", "Schema: legal answer type, exact finite numbers, choices valid"], ["G2", "Determinism: same seed gives the same spec and answers"],
      ["G3", "Render hash: re-render is byte-identical"], ["G4", "Layout: no overlapping or clipped labels"], ["G5", "Drawn = spec: labels drawn equal labels implied"],
      ["G6", "Pair change: a variant must flip at least one answer"], ["dup", "Duplicate scenes rejected"]];
    const rej = r.rejections_by_reason || {};
    $("#v-gates").innerHTML = "<tr><th>Gate</th><th>Check</th><th>Rejected</th></tr>" + gates.map(([g, d]) => `<tr><td><b>${g}</b></td><td>${d}</td><td>${Object.entries(rej).filter(([k]) => k.startsWith(g) || (g === "dup" && k.startsWith("duplicate"))).reduce((s, [, v]) => s + v, 0)}</td></tr>`).join("");
    $("#v-summary").innerHTML = `<p>Scenes tried ${r.scenes_tried}, accepted ${r.scenes_accepted}, pairs accepted ${r.pairs_accepted}. ${D.verify ? `Rebuilt from seed: ${D.verify.ok}/${D.verify.images_checked} byte-identical.` : ""}</p>`;
    const h = r.difficulty_histogram, max = Math.max(...Object.values(h));
    $("#v-hist").innerHTML = Object.entries(h).map(([k, v]) => `<div class="b" style="height:${100 * v / max}%"><em>${v}</em><span>${k}</span></div>`).join("");
    const sk = r.skills, smax = Math.max(...Object.values(sk));
    $("#v-skills").innerHTML = `<div class="bars">${Object.entries(sk).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="row"><span>${esc(k)}</span><div class="track"><div class="fill" style="width:${100 * v / smax}%"></div></div><span class="num">${v}</span></div>`).join("")}</div>`;
    $("#v-selftest").innerHTML = D.selftest.map((s) => `<div class="st"><h3>${esc(s.family)} · ${s.all_caught ? "<span class='yes'>all caught</span>" : "<span class='no'>MISSED</span>"}</h3><table class="tbl">${s.rows.map((x) => `<tr><td><b>${esc(x.gate)}</b></td><td>${esc(x.fault)}</td><td class="${x.caught ? "yes" : "no"}">${x.caught ? "✓" : "✗"}</td></tr>`).join("")}</table></div>`).join("") || "<p class='muted'>Run <code>vtf selftest</code> to fill this in.</p>";
    const bal = Object.entries(r.answer_balance_by_template).sort((a, b) => b[1].majority_share - a[1].majority_share);
    $("#v-balance").innerHTML = "<tr><th>Template</th><th>n</th><th>Distinct answers</th><th>Majority share</th></tr>" + bal.map(([k, b]) => `<tr><td>${esc(k.replace(/^Two wires that cross.*?drawn\. /, ""))}</td><td>${b.n}</td><td>${b.distinct_answers}</td><td class="${b.majority_share > 0.6 ? "no" : ""}">${pct(b.majority_share)}</td></tr>`).join("");
  }

  // ---------------------------------------------------------- evaluation
  function bars(rows, cls = "") {
    return `<div class="bars">${rows.map(([l, v, n, c]) => `<div class="row"><span>${esc(l)}</span><div class="track"><div class="fill ${c || cls}" style="width:${isNaN(v) ? 0 : 100 * v}%"></div></div><span class="num">${pct(v)}</span></div>`).join("")}</div>`;
  }
  function evaluation() {
    const runs = D.runs, models = runs.filter((r) => r.is_model);
    $("#e-banner").innerHTML = models.length
      ? `<div class="banner ok"><b>${models.length} vision-model run(s) loaded:</b> ${models.map((m) => esc(m.backend)).join(", ")}.</div>`
      : `<div class="banner"><b>No vision-model run yet.</b> Only offline baselines are shown. Run <code>vtf eval samples/package-v1 --backend claude --conditions image text --limit 120 --out runs/claude</code> with an API key, then <code>python tools/build_site.py</code>; results appear here automatically.</div>`;
    const conds = ["image", "image+text", "text"];
    $("#e-overall").innerHTML = `<div class="legend"><span><i style="background:var(--accent)"></i>image</span><span><i style="background:#8fb0ff"></i>image + text</span><span><i style="background:var(--ok)"></i>text only</span></div>`
      + runs.map((r) => `<h3 class="small" style="margin:12px 0 2px">${esc(r.name)} <span class="muted">(${esc(r.backend)})</span></h3>` + bars(conds.filter((c) => r.summary.overall[c]).map((c, i) => [c, r.summary.overall[c][0], r.summary.overall[c][1], ["", "alt", "ok"][conds.indexOf(c)]]))).join("");
    const famRows = [], skRows = [];
    for (const r of runs) {
      if (r.name === "baseline-oracle") continue;
      for (const [f, v] of Object.entries(r.summary.family)) famRows.push([`${f} · ${r.name.replace("baseline-", "")}`, v.image?.[0], 0, r.is_model ? "" : "base"]);
      for (const [s, v] of Object.entries(r.summary.skill)) skRows.push([`${s} · ${r.name.replace("baseline-", "")}`, v.image?.[0], 0, r.is_model ? "" : "base"]);
    }
    famRows.sort((a, b) => a[0].localeCompare(b[0])); skRows.sort((a, b) => a[0].localeCompare(b[0]));
    $("#e-family").innerHTML = bars(famRows); $("#e-skill").innerHTML = bars(skRows);
    const sot = models.map((m) => [m.name, m.summary.see_or_think]).filter(([, s]) => s && Object.keys(s).length);
    $("#e-sot").innerHTML = sot.length ? sot.map(([n, s]) => `<h3 class="small">${esc(n)}</h3><table class="tbl">${Object.entries(s).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")}</table>`).join("")
      : `<p class="muted small">Filled in from a model run with both <code>image</code> and <code>text</code> conditions: right from text but wrong from the image counts as a <b>perception</b> failure; wrong from both, a <b>reasoning</b> failure.</p>`;
    const dx = models.map((m) => [m.name, m.summary.diagnosis]).filter(([, d]) => d && Object.keys(d).length);
    $("#e-dx").innerHTML = dx.length ? dx.map(([n, d]) => `<h3 class="small">${esc(n)}</h3><table class="tbl"><tr><th>family</th><th>diagnosed error</th><th>count</th></tr>${Object.entries(d).flatMap(([f, e]) => Object.entries(e).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(f)}</td><td>${esc(k)}</td><td>${v}</td></tr>`)).join("")}</table>`).join("")
      : `<p class="muted small">Each wrong model answer is matched to answers the solver pre-computes for named mistakes: a value misread ×10, series and parallel swapped, a NOT bubble missed, a crossing read as a junction. Appears after a model run.</p>`;
  }

  overview(); applyFilters(); renderPair(); validation(); evaluation();
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1).replace(/[^a-z]/g, "");
    if (document.getElementById(h)?.classList.contains("tab")) show(h);
  });
  const start = (location.hash || "").slice(1).replace(/[^a-z]/g, "");
  show(document.getElementById(start)?.classList.contains("tab") ? start : "overview");
})();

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
  const tabs = [...document.querySelectorAll("#tabs button")];
  const order = tabs.map((b) => b.dataset.tab);
  let curTab = null;
  function moveInk() {
    const b = tabs.find((x) => x.getAttribute("aria-selected") === "true"); if (!b) return;
    $("#ink").style.width = b.offsetWidth + "px"; $("#ink").style.transform = `translateX(${b.offsetLeft}px)`;
  }
  function show(name) {
    if (name === curTab) return;
    const dir = curTab && order.indexOf(name) < order.indexOf(curTab) ? -1 : 1;
    curTab = name;
    tabs.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".tab").forEach((s) => { s.classList.toggle("active", s.id === name); s.style.setProperty("--dir", dir); });
    if (location.hash !== "#/" + name) history.replaceState(null, "", "#/" + name);
    moveInk();
    if (name === "pairs") setMode(pairMode); else stopBlink();
    if (name === "quiz" && !quiz.cur) nextQuiz();
    animateIn(document.getElementById(name));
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
    $("#kpis").innerHTML = k.map(([v, l, good]) => `<div class="kpi ${good ? "good" : ""}" style="--i:${k.findIndex((x) => x[1] === l)}"><div class="v" data-count="${esc(v)}">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");
    const P = D.progress, done = P.filter((p) => p.done).length;
    $("#progressbar div").style.width = (100 * done / P.length) + "%";
    $("#progress").innerHTML = P.map((p, i) => `<li class="${p.done ? "done" : "todo"}" style="--i:${i}"><span class="ic">${p.done ? "✓" : "!"}</span><div>${esc(p.name)}<div class="d">${esc(p.detail)}</div></div></li>`).join("")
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
  let drawn = 0;
  function renderGrid() {
    $("#f-count").textContent = `${filtered.length} tasks`;
    const from = shown > 36 ? drawn : 0; drawn = Math.min(shown, filtered.length);
    $("#grid").innerHTML = filtered.slice(0, shown).map((t, i) => `<button class="tcard${i >= from ? " new" : ""}" style="--i:${i - from}" data-id="${t.id}"><div class="thumb"><img src="${t.img}" alt="" loading="lazy"></div><div class="body"><div class="tags">${tag(t)}</div>${esc(t.q.replace(/^Two wires that cross.*?drawn\. /, ""))}</div></button>`).join("");
    $("#more").style.display = filtered.length > shown ? "" : "none";
  }
  ["#f-family", "#f-skill", "#f-diff", "#f-kind"].forEach((s) => $(s).addEventListener("change", applyFilters));
  $("#f-q").addEventListener("input", applyFilters);
  $("#more").addEventListener("click", () => { shown += 36; renderGrid(); });

  // ---------------------------------------------------------- modal
  function modelResults(t) {
    return D.runs.map((r) => ({ r, res: r.per_task[t.id] })).filter((x) => x.res);
  }
  let mList = T, mIdx = 0;
  function openTask(id, list) {
    const t = byId[id]; if (!t) return;
    if (list) mList = list; else if (!mList.includes(t)) mList = filtered.includes(t) ? filtered : T;
    mIdx = mList.indexOf(t);
    $("#m-pos").textContent = `${mIdx + 1} of ${mList.length}`;
    if ($("#modal").hidden === false) swap($(".modal-grid"));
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
  const stepTask = (d) => openTask(mList[(mIdx + d + mList.length) % mList.length].id);
  $("#m-prev").addEventListener("click", () => stepTask(-1)); $("#m-next").addEventListener("click", () => stepTask(1));
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { $("#modal").hidden = true; $("#help").hidden = true; } });
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-id]");
    if (el && !el.closest("#p-table")) { e.preventDefault(); openTask(el.dataset.id, el.closest("#grid") ? filtered : null); }
  });
  document.addEventListener("keydown", (e) => { const el = e.target.closest?.(".sample"); if (el && e.key === "Enter") openTask(el.dataset.id); });

  // ---------------------------------------------------------- quiz
  const quiz = { cur: null, n: 0, ok: 0, streak: 0, best: 0, timer: null };
  const QUIZ_SECONDS = 20;
  function stopClock() { cancelAnimationFrame(quiz.timer); quiz.timer = null; }
  function startClock() {
    stopClock(); const on = $("#q-timer").checked; $("#q-clock").classList.toggle("on", on); if (!on) return;
    const t0 = performance.now(), bar = $("#q-clock div");
    const tick = (now) => {
      const left = Math.max(0, 1 - (now - t0) / (QUIZ_SECONDS * 1000));
      bar.style.width = left * 100 + "%"; bar.style.backgroundPosition = `${left * 100}% 0`;
      if (left <= 0) { quiz.timer = null; submitQuiz(true); return; }
      quiz.timer = requestAnimationFrame(tick);
    };
    quiz.timer = requestAnimationFrame(tick);
  }
  function nextQuiz() {
    const f = $("#q-family").value, r = $("#q-diff").value;
    const pool = T.filter((t) => (!f || t.family === f) && inRange(t.d, r));
    const t = pool[Math.floor(Math.random() * pool.length)];
    quiz.cur = t;
    swap($(".quiz-body"));
    $("#q-img").src = t.img; $("#q-tags").innerHTML = tag(t); $("#q-text").textContent = t.q;
    $("#q-input").value = ""; $("#q-result").className = "result"; $("#q-result").textContent = "";
    const hint = t.a.type === "bool" ? "yes / no" : t.a.type === "choice" ? "a label, e.g. R3 or AND" : t.a.unit ? `a number (${t.a.unit})` : "a number";
    $("#q-input").placeholder = "Your answer: " + hint;
    const bl = D.runs.filter((x) => !x.is_model && x.name !== "baseline-oracle").map((x) => `${x.name.replace("baseline-", "")} ${pct(x.summary.overall.image?.[0])}`);
    const model = D.runs.filter((x) => x.is_model).map((x) => `${x.name} ${pct(x.summary.overall.image?.[0])}`);
    $("#q-baselines").textContent = "For comparison (image condition): " + [...bl, ...model].join(" · ");
    startClock();
    if (curTab === "quiz" && matchMedia("(hover: hover)").matches) $("#q-input").focus({ preventScroll: true });
  }
  function submitQuiz(timedOut) {
    const t = quiz.cur; if (!t) return;
    if ($("#q-result").dataset.done === t.id) { nextQuiz(); return; }
    stopClock();
    const ok = !timedOut && grade(t.a, $("#q-input").value);
    quiz.n++; if (ok) quiz.ok++;
    quiz.streak = ok ? quiz.streak + 1 : 0; quiz.best = Math.max(quiz.best, quiz.streak);
    $("#q-score").textContent = `${quiz.ok} / ${quiz.n}`; pulse($("#q-score"));
    const st = $("#q-streak"); st.textContent = `streak ${quiz.streak}` + (quiz.best > 1 ? ` · best ${quiz.best}` : "");
    st.classList.toggle("hot", quiz.streak >= 3); pulse(st);
    $("#q-result").className = "result " + (ok ? "ok" : "bad");
    $("#q-result").textContent = (ok ? "Correct. " : timedOut ? "Time's up. " : "Not quite. ") + "Verified answer: " + answerText(t.a) + ". Press Enter for the next one.";
    $("#q-result").dataset.done = t.id;
    if (ok) { confetti($("#q-score")); if ([3, 5, 10, 20].includes(quiz.streak)) toast(`${quiz.streak} in a row!`); }
    else { const f = $("#q-form"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); }
  }
  $("#q-form").addEventListener("submit", (e) => { e.preventDefault(); submitQuiz(false); });
  $("#q-timer").addEventListener("change", () => { toast($("#q-timer").checked ? `Timer on: ${QUIZ_SECONDS} s per question` : "Timer off"); if ($("#q-result").dataset.done !== quiz.cur?.id) startClock(); else $("#q-clock").classList.toggle("on", $("#q-timer").checked); });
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
    swap($("#p-side")); swap($("#p-stack"));
    $("#p-a").src = base[0].img; $("#p-b").src = v0.img; $("#p-sa").src = base[0].img; $("#p-sb").src = v0.img;
    const rows = vTasks.map((v) => { const b = byId[v.base]; return `<tr class="${v.changed ? "chg" : ""}"><td>${esc(v.q.replace(/^Two wires that cross.*?drawn\. /, ""))}</td><td>${esc(answerText(b.a))}</td><td>${esc(answerText(v.a))}</td><td>${v.changed ? "<span class='no'>changed</span>" : "same"}</td></tr>`; });
    $("#p-table").innerHTML = `<tr><th>Question</th><th>Original answer</th><th>Variant answer</th><th></th></tr>${rows.join("")}`;
  }
  const stepPair = (d) => { pi = (pi + d + variants.length) % variants.length; renderPair(); };
  $("#p-prev").addEventListener("click", () => stepPair(-1));
  $("#p-next").addEventListener("click", () => stepPair(1));
  // compare modes: side by side, swipe slider, blink (flips between the two images)
  let pairMode = "side", blinkT = null;
  function stopBlink() { clearInterval(blinkT); blinkT = null; $("#p-stack").classList.remove("boff"); }
  function setMode(m) {
    pairMode = m; stopBlink();
    document.querySelectorAll(".pairbar .seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
    $("#p-side").hidden = m !== "side"; $("#p-stack").hidden = m === "side";
    $("#p-stack").classList.toggle("blink", m === "blink");
    if (m === "blink") blinkT = setInterval(() => $("#p-stack").classList.toggle("boff"), 700);
  }
  document.querySelectorAll(".pairbar .seg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("#p-range").addEventListener("input", (e) => $("#p-stack").style.setProperty("--cut", e.target.value + "%"));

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


  // ---------------------------------------------------------- effects: small, optional, all switchable
  const root = document.documentElement;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
  const moving = () => !root.classList.contains("still") && (root.classList.contains("motion") || !matchMedia("(prefers-reduced-motion: reduce)").matches);
  function swap(el) { if (!el || !moving()) return; el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); }
  function pulse(el) { if (!moving()) return; el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800); }

  // numbers count up, bars grow, every time a tab opens
  function countUp(el) {
    const target = el.dataset.count; if (!target || !moving()) return;
    const nums = target.match(/\d+(\.\d+)?/g); if (!nums) return;
    const t0 = performance.now(), dur = 900;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
      let i = 0; el.textContent = target.replace(/\d+(\.\d+)?/g, () => String(Math.round(Number(nums[i++]) * e)));
      if (k < 1) requestAnimationFrame(step); else el.textContent = target;
    };
    requestAnimationFrame(step);
  }
  function animateIn(sec) {
    if (!sec) return;
    sec.querySelectorAll("[data-count]").forEach(countUp);
    if (!moving()) return;
    const grow = sec.querySelectorAll(".fill, .pbar div, .hist .b");
    grow.forEach((el) => { const p = el.classList.contains("b") ? "height" : "width"; el.dataset.to ??= el.style[p]; el.style.transition = "none"; el.style[p] = "0"; });
    void sec.offsetWidth;
    grow.forEach((el, i) => { const p = el.classList.contains("b") ? "height" : "width"; el.style.transition = ""; el.style.transitionDelay = Math.min(i * 30, 600) + "ms"; el.style[p] = el.dataset.to; });
  }

  // confetti burst from an element
  const cv = $("#confetti"), cx = cv.getContext("2d"); let parts = [], raf = null;
  function confetti(from) {
    if (!moving()) return;
    const r = from.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cols = ["#1f5eff", "#3fb37f", "#f0b04a", "#ff5d73", "#8f6bff"];
    for (let i = 0; i < 70; i++) parts.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, vx: (Math.random() - .5) * 9, vy: -Math.random() * 9 - 3, s: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length], life: 1 });
    if (!raf) raf = requestAnimationFrame(drawConfetti);
  }
  function drawConfetti() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.life > 0 && p.y < innerHeight + 20);
    for (const p of parts) {
      p.vy += .32; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= .012;
      cx.save(); cx.globalAlpha = Math.max(0, p.life); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillStyle = p.c; cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); cx.restore();
    }
    raf = parts.length ? requestAnimationFrame(drawConfetti) : null;
  }

  // theme + motion toggles (remembered in this browser)
  function setTheme(t) { root.dataset.theme = t; store.set("vtf-theme", t); }
  $("#t-theme").addEventListener("click", () => { setTheme(root.dataset.theme === "dark" ? "light" : "dark"); toast(root.dataset.theme === "dark" ? "Dark mode" : "Light mode"); });
  if (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches) root.dataset.theme = "dark";
  function setMotion(on) {
    root.classList.toggle("still", !on); root.classList.toggle("motion", on); store.set("vtf-motion", on ? "on" : "off");
    $("#t-motion").setAttribute("aria-pressed", String(on));
  }
  if (root.classList.contains("still")) $("#t-motion").setAttribute("aria-pressed", "false");
  $("#t-motion").addEventListener("click", () => { const on = root.classList.contains("still"); setMotion(on); toast(on ? "Animations on" : "Animations off"); });

  // typewriter subtitle
  const lines = ["circuit diagrams with solver-verified answers", `${T.length} tasks, zero hand labels`, "did the model fail to see, or fail to think?", "one junction dot can flip the answer", "every image rebuilt byte-for-byte from its seed"];
  let li = 0;
  function typeNext() {
    if (!moving()) { setTimeout(typeNext, 4000); return; }
    const el = $("#typer"), from = el.textContent, to = lines[li = (li + 1) % lines.length];
    let n = from.length;
    const del = setInterval(() => {
      el.textContent = from.slice(0, --n);
      if (n <= 0) { clearInterval(del); let m = 0; const add = setInterval(() => { el.textContent = to.slice(0, ++m); if (m >= to.length) { clearInterval(add); setTimeout(typeNext, 3200); } }, 38); }
    }, 18);
  }
  setTimeout(typeNext, 3500);

  // scroll progress + back to top
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    $("#scrollbar").style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`;
    $("#totop").classList.toggle("show", scrollY > 500);
  };
  addEventListener("scroll", onScroll, { passive: true });
  $("#totop").addEventListener("click", () => scrollTo({ top: 0, behavior: moving() ? "smooth" : "auto" }));
  addEventListener("resize", moveInk);

  // gentle 3D tilt on the three samples
  document.addEventListener("pointermove", (e) => {
    const c = e.target.closest?.(".sample"); if (!c || !moving() || e.pointerType !== "mouse") return;
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    c.style.transform = `perspective(700px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-3px)`;
  });
  document.addEventListener("pointerout", (e) => { const c = e.target.closest?.(".sample"); if (c && !c.contains(e.relatedTarget)) c.style.transform = ""; });

  // surprise me, help, keyboard shortcuts
  const surprise = () => openTask(T[Math.floor(Math.random() * T.length)].id, T);
  $("#surprise").addEventListener("click", surprise);
  $("#t-help").addEventListener("click", () => { $("#help").hidden = false; $("#help .close").focus(); });
  $("#help").addEventListener("click", (e) => { if (e.target.id === "help" || e.target.closest("[data-close]")) $("#help").hidden = true; });
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const modalOpen = !$("#modal").hidden, k = e.key;
    if (modalOpen && (k === "ArrowLeft" || k === "ArrowRight")) { stepTask(k === "ArrowLeft" ? -1 : 1); e.preventDefault(); return; }
    if (curTab === "pairs" && (k === "ArrowLeft" || k === "ArrowRight")) { stepPair(k === "ArrowLeft" ? -1 : 1); e.preventDefault(); return; }
    if (/^[1-6]$/.test(k)) { $("#modal").hidden = true; show(order[Number(k) - 1]); }
    else if (k === "?") $("#t-help").click();
    else if (k === "/") { e.preventDefault(); $("#modal").hidden = true; show("explore"); $("#f-q").focus(); }
    else if (k === "s" || k === "S") surprise();
    else if (k === "t" || k === "T") $("#t-theme").click();
    else if (k === "m" || k === "M") $("#t-motion").click();
    else if ((k === "b" || k === "B") && curTab === "pairs") setMode(pairMode === "blink" ? "side" : "blink");
  });

  // "play with it" explainer: the junction dot and series/parallel demos
  let dot = false;
  function drawNet() {
    $("#d-dot").classList.toggle("on", dot);
    $("#d-net-a").innerHTML = dot ? '<span class="yes">Yes.</span> The dot joins the two wires, so A, C and B form one net.'
      : '<span class="no">No.</span> The wires only cross. Without a dot they are not connected.';
    pulse($("#d-net-a"));
  }
  $("#d-hit").addEventListener("click", () => { dot = !dot; drawNet(); });
  let conn = "s";
  const R1 = 100;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  function drawRes() {
    const r2 = Number($("#d-r2").value); $("#d-r2v").textContent = r2 + " Ω";
    const zig = (x, y) => `M${x} ${y}h8l5-9l10 18l10-18l10 18l10-18l10 18l5-9h8`;
    const lab = (x, y, t) => `<text x="${x}" y="${y}" text-anchor="middle">${t}</text>`;
    let svg;
    if (conn === "s") svg = `<path class="dw" d="M30 100H62"/><path class="dw" d="${zig(62, 100)}"/><path class="dw" d="M138 100H162"/><path class="dw" d="${zig(162, 100)}"/><path class="dw" d="M238 100H270"/>`
      + lab(100, 78, "R1 100 Ω") + lab(200, 78, `R2 ${r2} Ω`);
    else svg = `<path class="dw" d="M30 100H90M90 60V140M210 60V140M210 100H270M90 60h22M188 60h22M90 140h22M188 140h22"/><path class="dw" d="${zig(112, 60)}"/><path class="dw" d="${zig(112, 140)}"/>`
      + lab(150, 40, "R1 100 Ω") + lab(150, 120, `R2 ${r2} Ω`) + `<circle cx="90" cy="100" r="4" class="jd"/><circle cx="210" cy="100" r="4" class="jd"/>`;
    $("#d-res").innerHTML = svg + `<circle class="term" cx="30" cy="100" r="6"/><circle class="term" cx="270" cy="100" r="6"/>` + lab(30, 125, "A") + lab(270, 125, "B");
    let txt;
    if (conn === "s") txt = `R1 + R2 = <b>${R1 + r2} Ω</b>`;
    else { const n = R1 * r2, d = R1 + r2, g = gcd(n, d); txt = `R1·R2 / (R1+R2) = <b>${g === d ? n / d : `${n / g}/${d / g}`} Ω</b>` + (g === d ? "" : ` ≈ ${(n / d).toFixed(2)} Ω`); }
    $("#d-res-a").innerHTML = txt + ' <span class="muted small">(exact, no rounding)</span>';
  }
  document.querySelectorAll(".seg.small button").forEach((b) => b.addEventListener("click", () => {
    conn = b.dataset.c; document.querySelectorAll(".seg.small button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); drawRes(); pulse($("#d-res-a"));
  }));
  $("#d-r2").addEventListener("input", drawRes);
  drawNet(); drawRes();

  // hero: a different diagram every few seconds; buttons jump to tabs
  const heroPool = T.filter((t) => !t.pair_of && t.d > 0.25 && t.d < 0.8);
  let heroT = null, heroCur = null;
  function heroNext() {
    const t = heroPool[Math.floor(Math.random() * heroPool.length)]; heroCur = t;
    const img = $("#hero-img"), cap = $("#hero-cap");
    img.classList.add("out");
    setTimeout(() => { img.src = t.img; cap.textContent = t.q.replace(/^Two wires that cross.*?drawn\. /, ""); img.onload = () => img.classList.remove("out"); }, moving() ? 350 : 0);
  }
  heroNext(); heroT = setInterval(() => { if (curTab === "overview" && !document.hidden && $("#modal").hidden) heroNext(); }, 5000);
  $("#hero-pic").addEventListener("click", () => heroCur && openTask(heroCur.id, heroPool));
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => { show(b.dataset.go); scrollTo({ top: 0, behavior: moving() ? "smooth" : "auto" }); }));

  overview(); applyFilters(); renderPair(); validation(); evaluation();
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1).replace(/[^a-z]/g, "");
    if (document.getElementById(h)?.classList.contains("tab")) show(h);
  });
  const start = (location.hash || "").slice(1).replace(/[^a-z]/g, "");
  show(document.getElementById(start)?.classList.contains("tab") ? start : "overview");
})();

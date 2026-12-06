/* Landing page. All numbers and pictures come from data.js (built by tools/build_site.py). */
{
  const D = window.VTF_DATA;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const root = document.documentElement;
  root.classList.add("js");
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clean = (q) => q.replace(/^Two wires that cross.*?drawn\. /, "");
  const frac = (v) => { const [a, b] = String(v).split("/"); return Number(a) / Number(b || 1); };
  const ansText = (a) => a.type === "number" ? `${+frac(a.value).toPrecision(4)} ${(a.unit || "").replace(/^ohm$/, "Ω")}`.trim() : a.type === "bool" ? (a.value ? "yes" : "no") : `${a.value} ${a.unit || ""}`.trim();

  // ---------- real numbers
  if (D) {
    const m = D.manifest, st = D.selftest.flatMap((s) => s.rows).filter((r) => r.gate !== "control");
    const caught = st.filter((r) => r.caught).length;
    $("#s-tasks").textContent = m.counts.tasks; $("#s-img").textContent = m.counts.images;
    $("#s-faults").textContent = `${caught}/${st.length}`; $("#s-sec").textContent = `${Math.max(1, Math.round(m.seconds))} s`;
    $("#p-self").textContent = `${caught}/${st.length}`; $("#p-self-bar").style.setProperty("--w", `${100 * caught / (st.length || 1)}%`);
    if (D.verify) { $("#p-ver").textContent = `${D.verify.ok}/${D.verify.images_checked}`; $("#p-ver-bar").style.setProperty("--w", `${100 * D.verify.ok / D.verify.images_checked}%`); }
    if (D.pytest) $("#p-tests").textContent = D.pytest.passed;
  }

  // ---------- hero product shot: real tasks, rotating
  const T = D ? D.tasks : [];
  const byId = Object.fromEntries(T.map((t) => [t.id, t]));
  const pool = T.filter((t) => !t.pair_of && t.d > .3 && t.d < .8 && t.q.length < 90);
  pool.sort((a, b) => (b.family === "resistor") - (a.family === "resistor"));  // lead with a resistor network
  const pairs = T.filter((t) => t.pair_of && t.changed);
  let hi = 0;
  function heroShow() {
    if (!pool.length) return;
    const t = pool[(hi++ * 37) % pool.length], img = $("#shot-img");
    img.classList.add("out");
    setTimeout(() => {
      img.src = t.img; img.onload = () => img.classList.remove("out");
      $("#shot-q").textContent = clean(t.q); $("#shot-id").textContent = t.id;
      $("#chip-a").textContent = ansText(t.a) + (t.a.type === "number" ? `  (exact ${t.a.value})` : "");
      $("#chip-d").textContent = { resistor: "value misread ×10", logic: "NOT bubble missed (NAND read as AND)", netlist: "crossing read as a junction" }[t.family] || "named automatically";
      const p = pairs.find((x) => x.family === t.family) || pairs[0];
      if (p) $("#chip-p").textContent = p.pert.length > 46 ? p.pert.slice(0, 44) + "…" : p.pert;
    }, still() ? 0 : 380);
  }
  heroShow();

  // ---------- families
  const famInfo = {
    resistor: ["Resistor networks", "Series and parallel circuits with Ω and kΩ values.", "exact fractions"],
    logic: ["Logic gates", "AND, OR, NAND, NOR, XOR, XNOR and NOT circuits with inputs.", "boolean simulation"],
    netlist: ["Wire crossings vs junctions", "Which terminals connect when wires cross without a dot?", "union-find"],
  };
  const fams = [...new Set(T.map((t) => t.family))].sort();
  $("#fam").innerHTML = fams.map((f, i) => {
    const c = T.filter((t) => t.family === f && !t.pair_of);
    const t = c.reduce((b, x) => (Math.abs(x.d - .55) < Math.abs(b.d - .55) ? x : b), c[0]);
    const [name, blurb, solver] = famInfo[f] || [f, "", ""];
    return `<a class="card fam reveal" style="--d:${i * .08}s" href="app.html#/explore"><div class="img"><img src="${esc(t.img)}" alt="${esc(name)} example" loading="lazy"></div>
      <div class="body"><h3>${esc(name)}</h3><p>${esc(blurb)}</p><p class="eg">“${esc(clean(t.q))}”</p><p class="meta">${c.length} questions · solved by ${esc(solver)}</p></div></a>`;
  }).join("");

  // ---------- gates
  const gates = [["Schema", "every answer has a legal type and an exact value"], ["Determinism", "the same seed always gives the same scene and answers"],
    ["Render hash", "re-drawing gives a byte-identical image"], ["Layout", "no overlapping or clipped labels"], ["Drawn = spec", "the image shows exactly the labels the scene implies"],
    ["Pair change", "a minimal-pair variant must flip an answer"], ["No duplicates", "repeated scenes are rejected"]];
  $("#gates").innerHTML = gates.map(([g, d]) => `<li><span><b>${g}</b>: ${d}</span></li>`).join("");

  // ---------- results
  if (D) {
    const runs = D.runs, model = runs.filter((r) => r.is_model);
    const label = { "baseline-oracle": "Exact solver", "baseline-blind-majority": "Blind guess", "baseline-random": "Random guess" };
    const rows0 = [...model.map((r) => [r.backend, r.summary.overall.image?.[0], ""]),
      ...runs.filter((r) => !r.is_model).map((r) => [label[r.name] || r.name, r.summary.overall.image?.[0], r.name.includes("oracle") ? "ok" : "g"])];
    const rows = rows0.sort((x, y) => (y[1] || 0) - (x[1] || 0));
    $("#bars").innerHTML = rows.map(([n, v, c]) => `<div class="row"><span>${esc(n)}</span><div class="t"><i class="${c}" style="--w:${(v || 0) * 100}%"></i></div><span class="v">${Math.round((v || 0) * 100)}%</span></div>`).join("");
    const mb = model.find((r) => r.same_task_baselines);
    const pairTxt = (r) => { const p = r.summary.pairs?.image; return p ? `${p.both_correct}/${p.pairs} minimal pairs` : ""; };
    $("#model-note").innerHTML = model.length ? `<b>${model.length} vision-model run(s) included</b> (${model.map((r) => `${esc(r.backend)}: ${pairTxt(r)}`).join(" · ")}), on ${mb?.n_tasks ?? "a subset of"} tasks, where blind guess scores ${mb ? Math.round(100 * (mb.same_task_baselines["baseline-blind-majority"] || 0)) + "%" : "about the same"}. Breakdowns are in the app; test any other model in its drop box.`
      : "<b>Test a vision model yourself.</b> Open the evaluation, drag Claude or any OpenAI-compatible AI into the box, and it is graded live in your browser by the same exact grader.";
  }


  // ---------- the brief, answered: real numbers + question search
  if (D) {
    const m = D.manifest, pct = (x) => `${Math.round(100 * x)}%`;
    const st = D.selftest.flatMap((s) => s.rows).filter((r) => r.gate !== "control");
    const run = (n) => D.runs.find((r) => r.name === n);
    const set = (c, v) => document.querySelectorAll(c).forEach((el) => (el.textContent = v));
    set(".js-tasks", m.counts.tasks); set(".js-img", m.counts.images); set(".js-sec", `${Math.max(1, Math.round(m.seconds))} s`);
    set(".js-self", `${st.filter((r) => r.caught).length}/${st.length}`);
    if (D.verify) set(".js-ver", `${D.verify.ok}/${D.verify.images_checked}`);
    if (D.pytest) set(".js-tests", D.pytest.passed);
    const b = run("baseline-blind-majority"), r = run("baseline-random");
    if (b) set(".js-blind", pct(b.summary.overall.image[0])); if (r) set(".js-rand", pct(r.summary.overall.image[0]));
    const mods = D.runs.filter((x) => x.is_model);
    $("#brief-model").innerHTML = mods.length
      ? mods.map((x) => { const o = x.summary.overall, p = x.summary.pairs?.image, bb = x.same_task_baselines?.["baseline-blind-majority"];
          return `<b>${esc(x.backend)}:</b> ${Object.entries(o).map(([c, v]) => `${esc(c)} ${pct(v[0])}`).join(" · ")}${p ? ` · minimal pairs ${p.both_correct}/${p.pairs}` : ""}${bb !== undefined ? ` (blind guess on the same ${x.n_tasks} tasks: ${pct(bb)})` : ""}`; }).join("<br>")
        + "<br>Frontier models: drag Claude or any OpenAI-compatible model into the <a href=\"app.html#/eval\">Evaluation tab</a>'s drop box."
      : "<b>Try it live:</b> the <a href=\"app.html#/eval\">Evaluation tab</a> has a drop box: drag in Claude (your API key) or any OpenAI-compatible model, and it answers real tasks and is graded in the browser by an exact port of the Python grader.";
  }
  {
    const rows = [...document.querySelectorAll("#req .rq")], box = $("#ask"), n = $("#ask-n"), none = $("#ask-none");
    const words = (s) => s.toLowerCase().match(/[a-z0-9]+/g) || [];
    const stop = new Set("a an the is are do does how what why which who can you your we our it of to in on for and or be with this that".split(" "));
    const key = rows.map((el) => new Set(words(el.dataset.k))), body = rows.map((el) => new Set(words(el.textContent)));
    const hit = (set, w) => [...set].some((x) => x.startsWith(w) || (w.length > 4 && w.startsWith(x) && x.length > 3));
    box.addEventListener("input", () => {
      const q = words(box.value).filter((w) => !stop.has(w) && w.length > 1);
      if (!q.length) { rows.forEach((el, i) => { el.hidden = false; el.open = i === 0; }); n.textContent = ""; none.classList.remove("show"); return; }
      const sc = rows.map((_, i) => q.reduce((s, w) => s + (hit(key[i], w) ? 3 : hit(body[i], w) ? 1 : 0), 0));
      const best = Math.max(...sc);
      rows.forEach((el, i) => { el.hidden = !(sc[i] > 0 && sc[i] >= best * 0.6); el.open = sc[i] === best && best > 0; });
      const k = rows.filter((el) => !el.hidden).length;
      n.textContent = k ? `${k} answer${k > 1 ? "s" : ""}` : ""; none.classList.toggle("show", !k);
    });
  }

  // ---------- demo: junction dot
  let dot = false;
  function net() {
    $("#d-dot").classList.toggle("on", dot);
    $("#d-net-a").innerHTML = dot ? '<span class="yes">Yes.</span> The dot joins the wires, so A, C and B are one net.' : '<span class="no">No.</span> The wires only cross. Without a dot, they are not connected.';
  }
  $("#d-hit").addEventListener("click", () => { dot = !dot; net(); });
  // ---------- demo: resistors
  let conn = "s"; const R1 = 100, gcd = (a, b) => (b ? gcd(b, a % b) : a);
  function res() {
    const r2 = Number($("#d-r2").value); $("#d-r2v").textContent = r2 + " Ω";
    const zig = (x, y) => `M${x} ${y}h8l5-9l10 18l10-18l10 18l10-18l10 18l5-9h8`, lab = (x, y, t) => `<text x="${x}" y="${y}" text-anchor="middle">${t}</text>`;
    const body = conn === "s"
      ? `<path class="dw" d="M30 100H62M138 100H162M238 100H270"/><path class="dw" d="${zig(62, 100)}"/><path class="dw" d="${zig(162, 100)}"/>${lab(100, 78, "R1 100 Ω")}${lab(200, 78, `R2 ${r2} Ω`)}`
      : `<path class="dw" d="M30 100H90M90 60V140M210 60V140M210 100H270M90 60h22M188 60h22M90 140h22M188 140h22"/><path class="dw" d="${zig(112, 60)}"/><path class="dw" d="${zig(112, 140)}"/>${lab(150, 40, "R1 100 Ω")}${lab(150, 120, `R2 ${r2} Ω`)}<circle cx="90" cy="100" r="4" class="jd"/><circle cx="210" cy="100" r="4" class="jd"/>`;
    $("#d-res").innerHTML = body + `<circle class="term" cx="30" cy="100" r="6"/><circle class="term" cx="270" cy="100" r="6"/>${lab(30, 125, "A")}${lab(270, 125, "B")}`;
    let t;
    if (conn === "s") t = `R1 + R2 = <b>${R1 + r2} Ω</b>`;
    else { const n = R1 * r2, d = R1 + r2, g = gcd(n, d); t = `R1·R2 / (R1+R2) = <b>${g === d ? n / d : `${n / g}/${d / g}`} Ω</b>${g === d ? "" : ` ≈ ${(n / d).toFixed(2)} Ω`}`; }
    $("#d-res-a").innerHTML = t + ' <span class="fine">exact, no rounding</span>';
  }
  document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
    conn = b.dataset.c; document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); res();
  }));
  $("#d-r2").addEventListener("input", res);
  net(); res();

  // ---------- reveal on scroll + number count-up
  const countUp = (el) => {
    const target = el.textContent, nums = target.match(/\d+/g); if (!nums || still()) return;
    const t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 1000), e = 1 - (1 - k) ** 3; let i = 0; el.textContent = target.replace(/\d+/g, () => Math.round(Number(nums[i++]) * e)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in"); io.unobserve(e.target);
  }), { threshold: .15, rootMargin: "0px 0px -40px 0px" });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  // ---------- nav: solid on scroll, active section, mobile menu
  const nav = $("#nav"), links = [...document.querySelectorAll("#links a")];
  const secs = links.map((a) => document.querySelector(a.getAttribute("href")));
  const onScroll = () => {
    nav.classList.toggle("solid", scrollY > 10);
    const h = document.documentElement.scrollHeight - innerHeight;
    $("#scrollbar").style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`;
    $("#totop").classList.toggle("show", scrollY > 700);
    let cur = -1; secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < 140) cur = i; });
    links.forEach((a, i) => a.classList.toggle("on", i === cur));
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  $("#menu").addEventListener("click", () => { const o = $("#links").classList.toggle("open"); $("#menu").setAttribute("aria-expanded", String(o)); });
  links.forEach((a) => a.addEventListener("click", () => { $("#links").classList.remove("open"); $("#menu").setAttribute("aria-expanded", "false"); }));
  $("#totop").addEventListener("click", () => scrollTo({ top: 0 }));

  // ---------- theme (shared with the app)
  if (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches) root.dataset.theme = "dark";
  $("#theme").addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem("vtf-theme", root.dataset.theme); } catch (e) { /* private mode */ } });

  // ---------- copy
  $("#copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("#code").innerText); $("#copy").textContent = "Copied"; }
    catch (e) { $("#copy").textContent = "Select and copy"; }
    setTimeout(() => ($("#copy").textContent = "Copy"), 1600);
  });
}

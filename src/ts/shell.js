// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS shell: the rail of pages and the pages themselves. A plain script, outside the receiver's own module; it
// reaches the receiver only through window.TS (set up by adsb-ui.js inside it) and the receiver's own buttons.
(() => {
  const $ = id => document.getElementById(id);
  const pages = ["aircraft", "roadmap", "about"];
  let current = "radio", raf = 0;

  function go(name, opt = {}) {
    if (name === "help") { $("helpBtn")?.click(); return; }
    if (name === "settings") { $("setBtn")?.click(); return; }
    if (name === "log") {                                       // OFFgrid-SDR's logbook, in the radio's side panel
      go("radio"); const f = $("logFold"); if (f) { f.open = true; setTimeout(() => f.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }
      return;
    }
    if (!pages.includes(name)) name = "radio";
    current = name;
    for (const p of pages) { const el = $("tsPage-" + p); if (el) el.hidden = p !== name; }
    document.querySelectorAll(".ts-navbtn").forEach(b => {
      const on = b.dataset.go === name && (name !== "roadmap" || !b.classList.contains("soon"));
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    document.querySelectorAll(".ts-road .ts-card").forEach(c => c.classList.toggle("focus", !!opt.focus && c.dataset.road === opt.focus));
    if (opt.focus) document.querySelector(`.ts-road [data-road="${opt.focus}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    try { history.replaceState(null, "", name === "radio" ? location.pathname + location.search : `${location.pathname}${location.search}#${name}`); } catch { }
    if (name === "aircraft") loop(); else cancelAnimationFrame(raf);
  }
  document.getElementById("tsNav")?.addEventListener("click", e => {
    const b = e.target.closest("[data-go]"); if (!b) return;
    go(b.dataset.go, { focus: b.dataset.focus });
  });
  document.addEventListener("keydown", e => {                   // Escape: back to the radio
    if (e.key === "Escape" && current !== "radio" && !document.querySelector("dialog[open]")) go("radio");
  });

  // ---------------------------------------------------------------- Aircraft page
  const A = () => window.TS?.adsb;
  let lastRows = 0;
  function loop() {
    cancelAnimationFrame(raf);
    const tick = () => {
      if (current !== "aircraft") return;
      const a = A(); if (a) { a.scope($("tsAcScope")); const now = performance.now(); if (now - lastRows > 700) { lastRows = now; rows(); } }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function rows() {
    const a = A(); if (!a) return;
    const st = a.status(), list = a.list(), tb = $("tsAcRows"), now = Date.now();
    $("tsAcInfo").textContent = !st.running ? "The radio is off" : !st.on ? "The radio is on another mode" : st.offTune ? "Centre the view on 1090 MHz" :
      `${list.length} aircraft · ${list.filter(x => x.lat !== undefined).length} with positions · ${st.msgs.toLocaleString()} messages · ${(st.rate / 1e6 || 2.4).toFixed(1)} MS/s${st.demo ? " · demo" : ""}`;
    $("tsAcStart").hidden = st.running && st.on;
    $("tsAcEmpty").hidden = list.length > 0;
    tb.textContent = "";
    for (const x of list) {
      const tr = document.createElement("tr"), d = a.dist(x);
      tr.className = (now - x.last > 60000 ? "stale " : "") + (a.sel === x.icao ? "sel " : "") + (["7500", "7600", "7700"].includes(x.squawk) ? "emerg" : "");
      const td = (t, c) => { const e = document.createElement("td"); if (c) e.className = c; e.textContent = t; return e; };
      tr.append(td(x.call || "—", "call"), td(x.hex), td(a.ft(x), "n"), td(x.gs ? Math.round(x.gs) : "", "n"), td(x.trk !== undefined ? Math.round(x.trk) + "°" : "", "n"),
        td(d ? d.km : "", "n"), td(d ? d.deg + "°" : "", "n"), td(a.ago(now - x.last), "n"));
      tr.title = a.tip(x);
      tr.onclick = () => { a.sel = a.sel === x.icao ? null : x.icao; card(); rows(); };
      tb.append(tr);
    }
    card();
    const badge = $("tsAcBadge"); if (badge) { badge.hidden = !list.length; badge.textContent = list.length; }
  }
  function card() {
    const a = A(), c = $("tsAcCard"); if (!a || !c) return;
    const x = a.list().find(v => v.icao === a.sel);
    if (!x) { c.hidden = true; return; }
    c.hidden = false; c.textContent = "";
    const b = document.createElement("b"); b.textContent = x.call || x.hex; c.append(b);
    c.append(document.createTextNode(a.tip(x) + (a.what(x) ? "\n" + a.what(x) : "")));
    const p = document.createElement("div"); p.style.marginTop = "6px";
    const l = document.createElement("a"); l.href = `https://globe.adsbexchange.com/?icao=${x.hex.toLowerCase()}`; l.target = "_blank"; l.rel = "noopener noreferrer"; l.textContent = "Look it up on ADS-B Exchange ↗ (online)";
    p.append(l); c.append(p);
  }
  $("tsAcScope")?.addEventListener("click", e => {
    const a = A(); if (!a) return; const r = e.currentTarget.getBoundingClientRect(), hit = a.pick(e.clientX - r.left, e.clientY - r.top);
    a.sel = hit ? hit.icao : null; card(); rows();
  });
  $("tsAcScope")?.addEventListener("wheel", e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : 0.8); }, { passive: false });
  const RANGES = [10, 25, 50, 75, 100, 150, 200, 300, 400, 600];
  function zoom(f) {
    const a = A(); if (!a) return; const v = a.view, cur = v.range || 100;
    const next = f > 1 ? RANGES.find(r => r > cur) || 600 : [...RANGES].reverse().find(r => r < cur) || 10;
    v.range = next; $("tsAcZoomAuto").setAttribute("aria-pressed", "false");
  }
  $("tsAcZoomIn")?.addEventListener("click", () => zoom(0.8));
  $("tsAcZoomOut")?.addEventListener("click", () => zoom(1.25));
  $("tsAcZoomAuto")?.addEventListener("click", e => { const a = A(); if (!a) return; a.view.range = 0; e.currentTarget.setAttribute("aria-pressed", "true"); });
  $("tsAcLabels")?.addEventListener("click", e => { const a = A(); if (!a) return; a.view.labels = !a.view.labels; e.currentTarget.setAttribute("aria-pressed", a.view.labels ? "true" : "false"); });
  $("tsAcCopy")?.addEventListener("click", () => A()?.copy());
  $("tsAcClear")?.addEventListener("click", () => { A()?.clear(); rows(); });
  $("tsAcStart")?.addEventListener("click", async () => { const a = A(); if (!a) return; try { await a.start(); } catch (e) { console.warn(e); } rows(); });
  setInterval(() => { if (current !== "aircraft") { const a = A(); if (!a) return; const n = a.list().length, b = $("tsAcBadge"); if (b) { b.hidden = !n; b.textContent = n; } } }, 2000);

  window.TS = Object.assign(window.TS || {}, { go });
  const h = location.hash.slice(1); if (pages.includes(h)) setTimeout(() => go(h), 0);
})();

// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS shell: the rail of pages and the pages themselves. A plain script, outside the receiver's own module; it
// reaches the receiver only through window.TS (set up inside it by adsb-ui.js, iq-ui.js and map.js) and the receiver's
// own buttons.
(() => {
  const $ = id => document.getElementById(id);
  const pages = ["map", "record", "roadmap", "about"];
  const ALIAS = { aircraft: "map" };                            // (1.0's Aircraft page is the Map page now)
  let current = "radio", raf = 0;

  function go(name, opt = {}) {
    name = ALIAS[name] || name;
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
      const on = (ALIAS[b.dataset.go] || b.dataset.go) === name && (name !== "roadmap" || !b.classList.contains("soon"));
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    document.querySelectorAll(".ts-road .ts-card").forEach(c => c.classList.toggle("focus", !!opt.focus && c.dataset.road === opt.focus));
    if (opt.focus) document.querySelector(`.ts-road [data-road="${opt.focus}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    try { history.replaceState(null, "", name === "radio" ? location.pathname + location.search : `${location.pathname}${location.search}#${name}`); } catch { }
    cancelAnimationFrame(raf);
    if (name === "map") mapLoop();
    if (name === "record") recRender();
  }
  $("tsNav")?.addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go, { focus: b.dataset.focus }); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && current !== "radio" && !document.querySelector("dialog[open]")) go("radio"); });

  // ---------------------------------------------------------------- Map page
  const M = () => window.TS?.map;
  const KIND = { air: ["✈", "Aircraft"], sea: ["⛴", "Ship"], aprs: ["◎", "APRS station"] };
  let lastRows = 0;
  function mapLoop() {
    const tick = () => {
      if (current !== "map") return;
      const m = M(); if (m) { m.scope($("tsMapScope")); const now = performance.now(); if (now - lastRows > 700) { lastRows = now; mapRows(); } }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function mapRows() {
    const m = M(); if (!m) return;
    const st = m.status(), items = m.items(), tb = $("tsMapRows"), now = Date.now();
    const on = { ADSB: "ADS-B", AIS: "AIS", APRS: "APRS" }[st.mode];
    $("tsMapInfo").textContent = (!st.running ? "The radio is off · " : on ? `Listening: ${on}${st.mode === "ADSB" && st.offTune ? " (centre the view on 1090 MHz)" : ""}${st.playing ? " (from a recording)" : ""} · ` : "Listening to something else · ") +
      `${st.adsb} aircraft · ${st.ships} ships · ${st.aprs} APRS stations${st.demo ? " · demo" : ""}`;
    document.querySelectorAll("[data-listen]").forEach(b => b.setAttribute("aria-pressed", st.running && st.mode === b.dataset.listen ? "true" : "false"));
    $("tsMapEmpty").hidden = items.length > 0;
    items.sort((a, b) => b.last - a.last);
    tb.textContent = "";
    for (const it of items) {
      const tr = document.createElement("tr"), d = m.dist(it), stale = now - it.last > (it.kind === "air" ? 60000 : 600000);
      tr.className = (stale ? "stale " : "") + (m.sel === it.id ? "sel " : "") + (it.emerg ? "emerg" : "") + ` k-${it.kind}`;
      const td = (t, c) => { const e = document.createElement("td"); if (c) e.className = c; e.textContent = t; return e; };
      const k = td(KIND[it.kind][0], "kind"); k.title = KIND[it.kind][1];
      tr.append(k, td(it.name, "call"), td(it.code), td(it.what), td(d ? d.km : "", "n"), td(d ? d.deg + "°" : "", "n"), td(m.ago(now - it.last), "n"));
      tr.title = m.tip(it);
      tr.onclick = () => { m.sel = m.sel === it.id ? null : it.id; mapCard(); mapRows(); };
      tb.append(tr);
    }
    mapCard();
  }
  function mapCard() {
    const m = M(), c = $("tsMapCard"); if (!m || !c) return;
    const it = m.items(true).find(v => v.id === m.sel);
    if (!it) { c.hidden = true; return; }
    c.hidden = false; c.textContent = "";
    const b = document.createElement("b"); b.textContent = `${KIND[it.kind][0]} ${it.name}`; c.append(b);
    c.append(document.createTextNode(m.tip(it)));
    const [url, site] = m.link(it), p = document.createElement("div"), l = document.createElement("a"); p.style.marginTop = "6px";
    l.href = url; l.target = "_blank"; l.rel = "noopener noreferrer"; l.textContent = `Look it up on ${site} ↗ (online)`; p.append(l); c.append(p);
  }
  $("tsMapScope")?.addEventListener("click", e => { const m = M(); if (!m) return; const r = e.currentTarget.getBoundingClientRect(), hit = m.pick(e.clientX - r.left, e.clientY - r.top); m.sel = hit ? hit.id : null; mapCard(); mapRows(); });
  $("tsMapScope")?.addEventListener("wheel", e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : 0.8); }, { passive: false });
  const RANGES = [10, 25, 50, 75, 100, 150, 200, 300, 400, 600];
  function zoom(f) {
    const m = M(); if (!m) return; const v = m.view, cur = v.range || 100;
    v.range = f > 1 ? RANGES.find(r => r > cur) || 600 : [...RANGES].reverse().find(r => r < cur) || 10; $("tsMapZoomAuto").setAttribute("aria-pressed", "false");
  }
  $("tsMapZoomIn")?.addEventListener("click", () => zoom(0.8));
  $("tsMapZoomOut")?.addEventListener("click", () => zoom(1.25));
  $("tsMapZoomAuto")?.addEventListener("click", e => { const m = M(); if (!m) return; m.view.range = 0; e.currentTarget.setAttribute("aria-pressed", "true"); });
  $("tsMapLabels")?.addEventListener("click", e => { const m = M(); if (!m) return; m.view.labels = !m.view.labels; e.currentTarget.setAttribute("aria-pressed", m.view.labels ? "true" : "false"); });
  $("tsMapCopy")?.addEventListener("click", () => M()?.copy());
  $("tsMapClear")?.addEventListener("click", () => { M()?.clear(); mapRows(); });
  document.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => { const m = M(); if (!m) return; const k = b.dataset.layer; m.layers[k] = !m.layers[k]; b.setAttribute("aria-pressed", m.layers[k] ? "true" : "false"); mapRows(); }));
  document.querySelectorAll("[data-listen]").forEach(b => b.addEventListener("click", async () => { const m = M(); if (!m) return; try { await m.listen(b.dataset.listen); } catch (e) { console.warn(e); } mapRows(); }));

  // ---------------------------------------------------------------- Recorder page
  const Q = () => window.TS?.iq;
  const mb = n => n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " kB";   // (decimal, as disks are sold)
  const tm = s => { s = Math.max(0, s); const m = Math.floor(s / 60); return m ? `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}` : s.toFixed(1) + " s"; };
  let recShown = "";
  function recRender() {
    const q = Q(); if (!q) return;
    const st = q.status(), fileOk = q.canSaveToFile();
    const rec = st.rec, play = st.play;
    $("tsRecNow").textContent = play ? `A recording is playing (${play.name}): stop it to record from the stick.` : !st.running ? "The radio is off: power on and tune to what you want to record." :
      `Ready to record: ${(st.f / 1e6).toFixed(3)} MHz centre, ${(st.rate / 1e6).toFixed(3)} MS/s (${mb(st.rate * 2)} a second in .cu8)${st.demo ? ". In demo mode this records the simulated signals" : ""}.`;
    const file = $("tsRecFile"); file.disabled = !fileOk; if (!fileOk) { file.checked = false; file.parentElement.title = "This browser can't save straight to a file (Chrome and Edge on a computer can)"; }
    const len = $("tsRecLen"), needFile = len.selectedOptions[0]?.hasAttribute("data-file");
    if (needFile && !file.checked && fileOk) file.checked = true;
    $("tsRecGo").hidden = !!rec; $("tsRecStop").hidden = !rec; $("tsRecGo").disabled = !st.running || !!play;
    $("tsRecProg").textContent = rec ? (rec.waiting ? "Starting…" : `● ${tm(rec.secs)}${rec.limit ? " of " + tm(rec.limit) : ""} · ${mb(rec.bytes)}${rec.file ? " · saving to " + rec.name : ""}`) : "";
    $("tsPlayGo").hidden = !!play; $("tsPlayStop").hidden = !play;
    $("tsPlayProg").textContent = play ? `▶ ${play.name} · ${tm(play.pos)} of ${tm(play.secs)}${play.loop ? " · looping" : play.ended ? " · ended" : ""}` : "";
    const key = JSON.stringify(st.recs.map(r => r.name + r.bytes));
    if (key !== recShown) {
      recShown = key; const tb = $("tsRecRows"); tb.textContent = "";
      st.recs.forEach((r, k) => {
        const tr = document.createElement("tr"), td = (t, c) => { const e = document.createElement("td"); if (c) e.className = c; e.textContent = t; return e; };
        tr.append(td(r.name, "call"), td((r.f / 1e6).toFixed(3) + " MHz", "n"), td((r.rate / 1e3).toFixed(0) + " kS/s", "n"), td(tm(r.secs), "n"), td(mb(r.bytes), "n"));
        const act = document.createElement("td"); act.className = "acts";
        if (r.url) { const a = document.createElement("a"); a.className = "ts-btn"; a.href = r.url; a.download = r.name; a.textContent = "Download"; act.append(a);
          const p = document.createElement("button"); p.className = "ts-btn"; p.type = "button"; p.textContent = "Play";
          p.onclick = async () => { const e = q.recording(k); if (!e) return; const res = await q.play(e.blob, { name: e.name, f: e.f, rate: e.rate, fmt: e.fmt, loop: $("tsPlayLoop").checked }); if (!res.ok) say(res.why); recRender(); }; act.append(p); }
        else act.append(document.createTextNode("saved to your computer"));
        tr.append(act); tb.append(tr);
      });
      $("tsRecEmpty").hidden = st.recs.length > 0;
    }
    const badge = $("tsRecBadge"); if (badge) { badge.hidden = !rec && !play; badge.textContent = rec ? "REC" : "PLAY"; badge.classList.toggle("play", !rec && !!play); }
  }
  const say = t => { const s = $("statusText"); if (s) s.textContent = t; $("tsPlayProg").textContent = t; };
  $("tsRecLen")?.addEventListener("change", recRender);
  $("tsRecGo")?.addEventListener("click", async () => {
    const q = Q(); if (!q) return;
    const res = await q.start({ secs: Number($("tsRecLen").value), fmt: $("tsRecFmt").value, toFile: $("tsRecFile").checked });
    if (!res.ok) $("tsRecProg").textContent = res.why; else recRender();
  });
  $("tsRecStop")?.addEventListener("click", async () => { await Q()?.stop(); recRender(); });
  $("tsPlayFile")?.addEventListener("change", e => {
    const f = e.target.files[0], q = Q(); if (!f || !q) return;
    const g = q.parseName(f.name);
    if (g.f) $("tsPlayF").value = (g.f / 1e6).toFixed(6).replace(/\.?0+$/, ""); if (g.rate) $("tsPlayRate").value = Math.round(g.rate / 1000);
    if (g.fmt) $("tsPlayFmt").value = g.fmt;
    $("tsPlayProg").textContent = `${f.name}: ${mb(f.size)}${g.f ? "" : " · enter its centre frequency"}${g.rate || g.fmt === "wav" ? "" : " · enter its rate"}`;
  });
  $("tsPlayGo")?.addEventListener("click", async () => {
    const q = Q(), f = $("tsPlayFile").files[0]; if (!q) return;
    if (!f) { $("tsPlayProg").textContent = "Choose a recording first"; return; }
    $("tsPlayProg").textContent = "Loading…";
    const res = await q.play(f, { name: f.name, f: Number($("tsPlayF").value) * 1e6, rate: Number($("tsPlayRate").value) * 1e3, fmt: $("tsPlayFmt").value, loop: $("tsPlayLoop").checked });
    if (!res.ok) $("tsPlayProg").textContent = res.why; recRender();
  });
  $("tsPlayStop")?.addEventListener("click", async () => { await Q()?.playStop(); recRender(); });
  $("tsPlayLoop")?.addEventListener("change", e => Q()?.setLoop(e.target.checked));

  // ---------------------------------------------------------------- badges, kept up to date whatever page is showing
  setInterval(() => {
    const m = M(); if (m) { const n = m.items(true).length, b = $("tsMapBadge"); if (b) { b.hidden = !n; b.textContent = n; } }
    const q = Q(); if (q) { const st = q.status(), b = $("tsRecBadge"); if (b) { b.hidden = !st.rec && !st.play; b.textContent = st.rec ? "REC" : "PLAY"; b.classList.toggle("play", !st.rec && !!st.play); } }
    if (current === "record") recRender();
  }, 500);

  window.TS = Object.assign(window.TS || {}, { go });
  const h = ALIAS[location.hash.slice(1)] || location.hash.slice(1); if (pages.includes(h)) setTimeout(() => go(h), 0);
})();

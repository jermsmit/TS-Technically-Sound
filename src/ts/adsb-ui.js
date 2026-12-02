// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS: ADS-B in the radio. Pasted by the build into the main script, just after OFFgrid-SDR's AIS code, so it
// uses the receiver's own helpers (state, running, radio, hwToDial, gridLL, distBrg, icaoCountry, diagEv, wfb).
// The decoding itself is in adsb-core.js (TS_ADSB), pasted just before this.
//
// Like AIS: the stick's raw samples come to tsAdsbFeed() before the demodulator touches them, while the ADS-B mode
// is chosen. The view must be centred on 1090 MHz (choosing the mode goes there) and the stick runs at 2.4 MS/s.
const ADSB_F = 1090e6;
const tsAdsb = { trk: new TS_ADSB.Tracker(), failed: false, offTune: false, rate: 0, shownKey: "", sel: null, msgsAt: [], view: { range: 0, center: null, labels: true } };
tsAdsb.demod = new TS_ADSB.Demod((bytes, meta) => {
  const r = tsAdsb.trk.feed(bytes, meta);
  if (r && r.a && r.a.country === undefined) r.a.country = icaoCountry(r.a.icao) || "";
}, a => tsAdsb.trk.ac.has(a));
const tsAdsbOn = () => running && state.modes[state.band] === "ADSB" && !wfb.paused;

function tsAdsbFeed(b) {
  if (tsAdsb.failed || !running || state.modes[state.band] !== "ADSB") return;
  try {
    const c = hwToDial(b.frequency), rate = radio ? radio.getSampleRate() : 2400000;
    tsAdsb.center = c; tsAdsb.offTune = Math.abs(ADSB_F - c) > 0.3e6; if (tsAdsb.offTune) return;
    tsAdsb.rate = rate; tsAdsb.demod.process(b.I, b.Q, rate);
  } catch (e) { tsAdsb.failed = true; console.warn("ADS-B decoder stopped:", e); diagEv("decoder stopped", { decoder: "ADS-B", error: String(e && e.message || e).slice(0, 160) }); }
}

// ---- words and numbers
const tsFt = a => a === undefined || a === null ? "" : a >= 18000 ? `FL${Math.round(a / 100)}` : `${a.toLocaleString()} ft`;
const tsAgo = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`; };
const tsAlt = a => a.ground ? 0 : a.alt ?? a.altGnss;
function tsAdsbWhat(a) {
  const bits = [];
  if (a.squawk) bits.push(`squawk ${a.squawk}${a.squawk === "7700" ? " EMERGENCY" : a.squawk === "7600" ? " radio failure" : a.squawk === "7500" ? " HIJACK" : ""}`);
  if (a.vr) bits.push(`${a.vr > 0 ? "climbing" : "descending"} ${Math.abs(a.vr).toLocaleString()} ft/min`);
  if (a.country) bits.push(a.country);
  if (a.tisb) bits.push("TIS-B");
  return bits.join(" · ");
}
function tsAdsbList() { return tsAdsb.trk.list().sort((x, y) => (y.lat !== undefined) - (x.lat !== undefined) || y.last - x.last); }

// ---- the box bottom left on the radio's screen (like AIS's)
function renderAdsb(force) {
  const box = document.getElementById("tsAdsbBox"); if (!box) return;
  const on = tsAdsbOn();
  if (box.hidden === on) box.hidden = !on;
  const now = Date.now();
  if (now - (tsAdsb.prunedAt || 0) > 10000) { tsAdsb.trk.prune(now); tsAdsb.prunedAt = now; }
  if (!on) return;
  const list = tsAdsbList(), withPos = list.filter(a => a.lat !== undefined).length;
  const info = tsAdsb.offTune ? "centre the view on 1090 MHz to decode" : list.length ? `${list.length} aircraft · ${withPos} with positions · ${tsAdsb.trk.msgs.toLocaleString()} messages` : `listening on 1090 MHz at ${(tsAdsb.rate / 1e6 || 2.4).toFixed(1)} MS/s…`;
  const ie = document.getElementById("tsAdsbInfo"); if (ie.textContent !== info) ie.textContent = info;
  const key = tsAdsb.trk.msgs + "|" + list.length + "|" + Math.floor(now / 2000);
  if (!force && key === tsAdsb.shownKey) return; tsAdsb.shownKey = key;
  const me = gridLL(state.myGrid), el2 = document.getElementById("tsAdsbList"); el2.textContent = "";
  if (!list.length) { const e = document.createElement("div"); e.className = "aprsrow cwidle"; e.textContent = "Listening for aircraft: ADS-B on 1090 MHz. Positions, heights, speeds and flight numbers, several times a second. A small outdoor antenna (about 6.9 cm whips) does far better than the stick's own."; el2.append(e); return; }
  for (const a of list.slice(0, 60)) {
    const row = document.createElement("div"), db = me && a.lat !== undefined ? distBrg(me, [a.lat, a.lon]) : null;
    row.className = "aprsrow" + (now - a.last > 60000 ? " moored" : "") + (a.squawk === "7700" || a.squawk === "7500" || a.squawk === "7600" ? " ts-emerg" : "");
    const cell = (c, t) => { const e = document.createElement("span"); if (c) e.className = c; e.textContent = t; return e; };
    row.append(cell("", tsAgo(now - a.last)), cell("", a.call || a.hex), cell("n", tsFt(tsAlt(a))), cell("n", a.gs ? Math.round(a.gs) : ""), cell("n", db ? Math.round(db.km) : ""), cell("n", db ? `${db.deg}°` : ""), cell("", tsAdsbWhat(a)));
    row.title = tsAdsbTip(a, me);
    row.style.cursor = "pointer"; row.onclick = () => { tsAdsb.sel = a.icao; window.TS?.go?.("aircraft"); };
    el2.append(row);
  }
}
function tsAdsbTip(a, me) {
  const db = me && a.lat !== undefined ? distBrg(me, [a.lat, a.lon]) : null;
  return [`${a.call ? a.call + " · " : ""}ICAO ${a.hex}${a.country ? " · " + a.country : ""}`,
    tsAlt(a) !== undefined ? `altitude ${tsFt(tsAlt(a))}${a.altGnss && a.alt ? ` (GNSS ${a.altGnss.toLocaleString()} ft)` : ""}` : "",
    a.gs ? `${Math.round(a.gs)} kt over the ground, track ${Math.round(a.trk)}°` : a.as ? `${a.as} kt ${a.asType}${a.hdg !== null && a.hdg !== undefined ? `, heading ${Math.round(a.hdg)}°` : ""}` : "",
    a.lat !== undefined ? `${Math.abs(a.lat).toFixed(4)}°${a.lat >= 0 ? "N" : "S"} ${Math.abs(a.lon).toFixed(4)}°${a.lon >= 0 ? "E" : "W"}${db ? ` · ${db.km} km (${Math.round(db.km / 1.852)} nm), bearing ${db.deg}°` : ""}` : "no position yet",
    `${a.n} message${a.n === 1 ? "" : "s"}${a.snr !== undefined ? `, about ${Math.round(a.snr)} dB` : ""}`].filter(Boolean).join("\n");
}
function tsAdsbCopyText() {
  const me = gridLL(state.myGrid);
  return tsAdsbList().map(a => { const db = me && a.lat !== undefined ? distBrg(me, [a.lat, a.lon]) : null;
    return `${a.hex}  ${(a.call || "").padEnd(8)} ${tsFt(tsAlt(a)).padStart(9)} ${(a.gs ? Math.round(a.gs) + " kt" : "").padStart(7)} ${(a.trk !== undefined ? Math.round(a.trk) + "°" : "").padStart(5)}  ${a.lat !== undefined ? `${a.lat.toFixed(4)} ${a.lon.toFixed(4)}` : "".padEnd(17)}  ${db ? `${db.km} km ${db.deg}°` : ""}  ${tsAdsbWhat(a)}`; }).join("\n");
}
function tsAdsbCopy() { navigator.clipboard?.writeText(tsAdsbCopyText()).then(() => setStatus("Aircraft list copied"), () => setStatus("Couldn't copy: the browser said no", true)); }
function tsAdsbClear() { tsAdsb.trk.clear(); tsAdsb.sel = null; tsAdsb.shownKey = ""; renderAdsb(true); }
document.getElementById("tsAdsbCopy")?.addEventListener("click", tsAdsbCopy);
document.getElementById("tsAdsbClear")?.addEventListener("click", tsAdsbClear);
document.getElementById("tsAdsbMap")?.addEventListener("click", () => window.TS?.go?.("aircraft"));
document.getElementById("tsAdsbBig")?.addEventListener("click", e => { const b = document.getElementById("tsAdsbBox"), on = b.classList.toggle("big"); e.currentTarget.setAttribute("aria-pressed", on ? "true" : "false"); });

// ---- the scope: aircraft around you on a plain plot (no map tiles, so it works offline), range rings in km and
// nautical miles, trails, heights by colour. Drawn by the Aircraft page (shell.js) whenever it's on screen.
const TS_ALT_COL = [[0, "#ffb347"], [8000, "#ffd166"], [18000, "#3ee6e0"], [30000, "#5aa9ff"], [42000, "#c4a8ff"]];
function tsAltColour(alt) {
  if (alt === undefined || alt === null) return "#9fb3c8";
  let c = TS_ALT_COL[0][1]; for (const [a, col] of TS_ALT_COL) if (alt >= a) c = col; return c;
}
function tsAdsbScope(cv) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement), ink = css.getPropertyValue("--ts-ink-dim").trim() || "#8aa0b8", grid = css.getPropertyValue("--ts-grid").trim() || "rgba(120,170,220,.16)", acc = css.getPropertyValue("--ts-cyan").trim() || "#3ee6e0", hot = css.getPropertyValue("--ts-orange").trim() || "#ff8a3d";
  const now = Date.now(), me = gridLL(state.myGrid), list = tsAdsb.trk.list().filter(a => a.lat !== undefined);
  let c = tsAdsb.view.center || me;
  if (!c && list.length) c = [list.reduce((t, a) => t + a.lat, 0) / list.length, list.reduce((t, a) => t + a.lon, 0) / list.length];
  const R = Math.min(W, H) / 2 - 18, cx = W / 2, cy = H / 2;
  if (!c) {
    g.fillStyle = ink; g.font = "14px var(--ui, system-ui)"; g.textAlign = "center";
    g.fillText("No aircraft positions yet.", cx, cy - 10); g.fillText("Set your location in Settings → Location to centre the scope on you.", cx, cy + 14);
    tsAdsb.proj = null; return;
  }
  const kx = 111.32 * Math.cos(c[0] * Math.PI / 180), ky = 110.57;
  let range = tsAdsb.view.range;
  if (!range) {                                                 // automatic: the nearest nice range that takes in 90% of them
    const d = list.map(a => Math.hypot((a.lon - c[1]) * kx, (a.lat - c[0]) * ky)).sort((x, y) => x - y);
    const want = d.length ? d[Math.min(d.length - 1, Math.floor(d.length * 0.9))] * 1.1 : 100;
    range = [25, 50, 75, 100, 150, 200, 300, 400, 600].find(r => r >= want) || 600;
  }
  const px = R / range, P = (lat, lon) => [cx + (lon - c[1]) * kx * px, cy - (lat - c[0]) * ky * px];
  tsAdsb.proj = { P, list, range };
  // rings and bearings
  g.strokeStyle = grid; g.lineWidth = 1; g.fillStyle = ink; g.font = "11px var(--digits, ui-monospace)"; g.textAlign = "left";
  for (let k = 1; k <= 4; k++) { const r = R * k / 4; g.beginPath(); g.arc(cx, cy, r, 0, 2 * Math.PI); g.stroke(); const km = range * k / 4; g.fillText(`${Math.round(km)} km · ${Math.round(km / 1.852)} nm`, cx + 4, cy - r + 12); }
  for (let deg = 0; deg < 360; deg += 30) { const a = deg * Math.PI / 180; g.beginPath(); g.moveTo(cx + Math.sin(a) * R * 0.06, cy - Math.cos(a) * R * 0.06); g.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); g.stroke(); }
  g.textAlign = "center"; g.fillStyle = ink; for (const [t, a] of [["N", 0], ["E", 90], ["S", 180], ["W", 270]]) { const r = a * Math.PI / 180; g.fillText(t, cx + Math.sin(r) * (R + 10), cy - Math.cos(r) * (R + 10) + 4); }
  // you
  if (me) { const [x, y] = P(me[0], me[1]); g.fillStyle = hot; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y + 4); g.lineTo(x - 5, y + 4); g.closePath(); g.fill(); }
  // trails, then aircraft
  for (const a of list) {
    if (a.trail.length < 2) continue;
    g.strokeStyle = tsAltColour(tsAlt(a)); g.globalAlpha = 0.35; g.lineWidth = 1.5; g.beginPath();
    a.trail.forEach(([la, lo], k) => { const [x, y] = P(la, lo); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.lineTo(...P(a.lat, a.lon)); g.stroke(); g.globalAlpha = 1;
  }
  for (const a of list) {
    const [x, y] = P(a.lat, a.lon); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    const stale = now - a.last > 60000, sel = tsAdsb.sel === a.icao, dir = (a.trk ?? a.hdg ?? 0) * Math.PI / 180;
    g.save(); g.translate(x, y); g.rotate(dir); g.globalAlpha = stale ? 0.35 : 1;
    g.fillStyle = sel ? hot : tsAltColour(tsAlt(a));
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.5); g.lineTo(-6, 7); g.closePath(); g.fill();
    if (sel) { g.rotate(-dir); g.strokeStyle = hot; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 14, 0, 2 * Math.PI); g.stroke(); }
    g.restore();
    if (tsAdsb.view.labels || sel) {
      g.globalAlpha = stale ? 0.4 : 1; g.textAlign = "left"; g.font = "600 12px var(--ui, system-ui)"; g.fillStyle = sel ? hot : "#e6f1ff";
      g.fillText(a.call || a.hex, x + 11, y - 2); g.font = "11px var(--digits, ui-monospace)"; g.fillStyle = ink;
      g.fillText(`${tsFt(tsAlt(a))}${a.gs ? " " + Math.round(a.gs) + "kt" : ""}`, x + 11, y + 11); g.globalAlpha = 1;
    }
  }
  // the key to the colours
  g.textAlign = "left"; g.font = "11px var(--digits, ui-monospace)"; let lx = 12;
  for (const [a, col] of TS_ALT_COL) { g.fillStyle = col; g.fillRect(lx, H - 16, 10, 6); g.fillStyle = ink; const t = a ? (a >= 18000 ? `FL${a / 100}` : `${a / 1000}k ft`) : "low"; g.fillText(t, lx + 13, H - 10); lx += g.measureText(t).width + 26; }
}
function tsAdsbPick(x, y) {                                    // the aircraft under a click on the scope, if any
  const p = tsAdsb.proj; if (!p) return null; let best = null, bd = 18;
  for (const a of p.list) { const [ax, ay] = p.P(a.lat, a.lon), d = Math.hypot(ax - x, ay - y); if (d < bd) { bd = d; best = a; } }
  return best;
}

// ---- the demo's aircraft: six circling the New York area, each sending its position (even and odd in turn) and
// velocity twice a second and its flight number every five seconds, as real ones do
const TS_ADSB_DEMO = [
  { icao: 0xa4f2c1, call: "TSR101", c: [40.69, -74.17], r: 0.22, per: 760, ph: 0.3, alt: 4200, amp: 0.05 },
  { icao: 0xa61b07, call: "TSR202", c: [40.64, -73.78], r: 0.35, per: 1100, ph: 2.1, alt: 11000, amp: 0.035 },
  { icao: 0xa83c55, call: "OFG300", c: [40.80, -74.40], r: 0.55, per: 1500, ph: 4.0, alt: 24000, amp: 0.025 },
  { icao: 0xab9e12, call: "N481TS", c: [40.45, -74.30], r: 0.15, per: 520, ph: 1.0, alt: 2500, amp: 0.06 },
  { icao: 0xacd0f0, call: "SKY77", c: [40.90, -73.90], r: 0.75, per: 2200, ph: 5.2, alt: 36000, amp: 0.018 },
  { icao: 0xadfe01, call: "JRM10", c: [40.30, -74.70], r: 0.40, per: 1300, ph: 3.3, alt: 17000, amp: 0.03, rev: true },
];
function tsDemoPlaneAt(p, t) {
  const th = p.ph + (p.rev ? -1 : 1) * 2 * Math.PI * t / p.per, k = Math.cos(p.c[0] * Math.PI / 180);
  return [p.c[0] + p.r * Math.sin(th), p.c[1] + p.r * Math.cos(th) / k, th];
}
function tsDemoPlaneVel(p, t) {
  const [a, b] = tsDemoPlaneAt(p, t), [c2, d2] = tsDemoPlaneAt(p, t + 1), k = Math.cos(a * Math.PI / 180);
  const n = (c2 - a) * 110.57, e = (d2 - b) * 111.32 * k;          // km per second
  return { gs: Math.hypot(n, e) * 3600 / 1.852, trk: (Math.atan2(e, n) * 180 / Math.PI + 360) % 360 };
}
function tsAdsbDemoStation() {
  const sched = [];
  TS_ADSB_DEMO.forEach((p, k) => {
    sched.push({ p, kind: "pos", per: 0.5, off: 0.07 * k });
    sched.push({ p, kind: "vel", per: 0.5, off: 0.25 + 0.07 * k });
    sched.push({ p, kind: "ident", per: 5, off: 0.6 * k + 0.11 });
  });
  return { f: ADSB_F, kind: "adsb", sched };
}
// fills its frames into the demo stick's block: d = the station's offset / rate, ph0 = its carrier's phase at the
// block's first sample (in turns), t0 = the block's time in seconds
function tsAdsbDemoChunk(s, I, Q, t0, n, rate, d, ph0) {
  const T1 = t0 + n / rate, us = rate / 1e6, TAU2 = 2 * Math.PI;
  if (s.epoch === undefined) s.epoch = Date.now() / 1000;
  for (const e of s.sched) {
    for (let m = Math.floor((t0 - e.off - 0.0002) / e.per); m * e.per + e.off < T1; m++) {
      const ts = m * e.per + e.off; if (ts + 0.00013 < t0) continue;
      const tw = s.epoch + ts, p = e.p;
      let bytes;
      if (e.kind === "pos") { const [la, lo] = tsDemoPlaneAt(p, tw); bytes = TS_ADSB.encodePos(p.icao, la, lo, p.alt, m & 1); }
      else if (e.kind === "vel") { const v = tsDemoPlaneVel(p, tw); bytes = TS_ADSB.encodeVel(p.icao, v.gs, v.trk, 0); }
      else bytes = TS_ADSB.encodeIdent(p.icao, p.call);
      const base = (ts - t0) * rate;
      for (const [a, b] of TS_ADSB.pulses(bytes)) {
        const ia = base + a * us, ib = base + b * us;
        for (let k = Math.max(0, Math.floor(ia)); k < Math.min(n, Math.ceil(ib)); k++) {
          const cov = Math.min(k + 1, ib) - Math.max(k, ia); if (cov <= 0) continue;
          const ph = TAU2 * (ph0 + d * k), A = p.amp * cov;
          I[k] += A * Math.cos(ph); Q[k] += A * Math.sin(ph);
        }
      }
    }
  }
}

// ---- what the TS shell (outside this script) may use
window.TS = Object.assign(window.TS || {}, {
  adsb: {
    scope: tsAdsbScope, pick: tsAdsbPick, list: tsAdsbList, tip: a => tsAdsbTip(a, gridLL(state.myGrid)), what: tsAdsbWhat, ft: a => tsFt(tsAlt(a)), ago: tsAgo,
    copy: tsAdsbCopy, clear: tsAdsbClear, view: tsAdsb.view, me: () => gridLL(state.myGrid), dist: a => { const me = gridLL(state.myGrid); return me && a.lat !== undefined ? distBrg(me, [a.lat, a.lon]) : null; },
    get sel() { return tsAdsb.sel; }, set sel(v) { tsAdsb.sel = v; },
    status: () => ({ running, on: tsAdsbOn(), offTune: tsAdsb.offTune, center: tsAdsb.center, dial: curFreq(), hwRate: radio ? radio.getSampleRate() : 0, rate: tsAdsb.rate, msgs: tsAdsb.trk.msgs, count: tsAdsb.trk.ac.size, failed: tsAdsb.failed, demo: !!window.__sdrDemo }),
    async start() { if (!running) { await powerOn(); for (let k = 0; k < 50 && !running; k++) await new Promise(r => setTimeout(r, 100)); } if (running) chooseMode("ADSB:"); },
  },
});

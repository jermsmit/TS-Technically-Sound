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
    row.style.cursor = "pointer"; row.onclick = () => { tsMap.sel = "A" + a.hex; window.TS?.go?.("map"); };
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
document.getElementById("tsAdsbMap")?.addEventListener("click", () => window.TS?.go?.("map"));
document.getElementById("tsAdsbBig")?.addEventListener("click", e => { const b = document.getElementById("tsAdsbBox"), on = b.classList.toggle("big"); e.currentTarget.setAttribute("aria-pressed", on ? "true" : "false"); });

// (the scope that drew these is now the Map page's, in map.js, with ships and APRS stations beside them)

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
    list: tsAdsbList, tip: a => tsAdsbTip(a, gridLL(state.myGrid)), what: tsAdsbWhat, ft: a => tsFt(tsAlt(a)), ago: tsAgo,
    copy: tsAdsbCopy, clear: tsAdsbClear, view: tsAdsb.view, me: () => gridLL(state.myGrid), dist: a => { const me = gridLL(state.myGrid); return me && a.lat !== undefined ? distBrg(me, [a.lat, a.lon]) : null; },
    get sel() { return tsAdsb.sel; }, set sel(v) { tsAdsb.sel = v; },
    status: () => ({ running, on: tsAdsbOn(), offTune: tsAdsb.offTune, center: tsAdsb.center, dial: curFreq(), hwRate: radio ? radio.getSampleRate() : 0, rate: tsAdsb.rate, msgs: tsAdsb.trk.msgs, count: tsAdsb.trk.ac.size, failed: tsAdsb.failed, demo: !!window.__sdrDemo }),
    async start() { if (!running) { await powerOn(); for (let k = 0; k < 50 && !running; k++) await new Promise(r => setTimeout(r, 100)); } if (running) chooseMode("ADSB:"); },
  },
});

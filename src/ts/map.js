// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS: the Map page's data and scope. Pasted by the build into the main script after adsb-ui.js and iq-ui.js, so it
// reads the decoders' own lists: aircraft (tsAdsb, ADS-B), ships and coast stations (ais, OFFgrid-SDR's AIS decoder)
// and radio amateurs' stations (aprs, OFFgrid-SDR's APRS decoder). Layers can be shown or hidden; later decoders
// (Meshtastic nodes, weather balloons) join as more layers.
//
// The scope is a plain plot around you (Settings -> Location), with range rings in km and nautical miles and bearing
// lines: no map tiles, so it works offline.
const tsMap = { layers: { air: true, sea: true, aprs: true }, view: tsAdsb.view, sel: null, proj: null };
const TS_ALT_COL = [[0, "#ffb347"], [8000, "#ffd166"], [18000, "#3ee6e0"], [30000, "#5aa9ff"], [42000, "#c4a8ff"]];
const TS_SEA_COL = "#7fe0a8", TS_APRS_COL = "#ff8fb8";
function tsAltColour(alt) { if (alt === undefined || alt === null) return "#9fb3c8"; let c = TS_ALT_COL[0][1]; for (const [a, col] of TS_ALT_COL) if (alt >= a) c = col; return c; }

// everything with a position, as map items: { kind, id, name, lat, lon, dir, last, ... , src (the decoder's own record) }
function tsMapItems(all = false) {
  const out = [], L = tsMap.layers;
  if (all || L.air) for (const a of tsAdsb.trk.list()) {
    if (a.lat === undefined) continue;
    out.push({ kind: "air", id: "A" + a.hex, name: a.call || a.hex, code: a.hex, lat: a.lat, lon: a.lon, dir: a.trk ?? a.hdg, last: a.last, alt: tsAlt(a), speed: a.gs, src: a,
      what: tsFt(tsAlt(a)) + (a.gs ? ` · ${Math.round(a.gs)} kt` : ""), emerg: ["7500", "7600", "7700"].includes(a.squawk) });
  }
  if (all || L.sea) for (const v of ais.ships.values()) {
    if (v.lat === undefined || Math.abs(v.lat) > 90 || Math.abs(v.lon) > 180) continue;
    const sog = v.sog !== undefined && v.sog < 1023 ? v.sog / 10 : undefined, cog = v.cog !== undefined && v.cog < 3600 ? v.cog / 10 : undefined;
    out.push({ kind: "sea", id: "S" + v.mmsi, name: v.name || String(v.mmsi), code: String(v.mmsi), lat: v.lat, lon: v.lon, dir: v.hdg !== undefined && v.hdg < 360 ? v.hdg : cog,
      last: v.last, speed: sog, fixed: !!(v.aton || v.base), src: v, what: aisWhat(v) + (sog !== undefined && sog >= 0.5 ? ` · ${sog.toFixed(1)} kn` : "") });
  }
  if (all || L.aprs) {
    const by = new Map();
    for (const r of aprs.list) if (r.lat !== undefined && (!by.has(r.src) || r.t >= by.get(r.src).t)) by.set(r.src, r);
    for (const r of by.values()) out.push({ kind: "aprs", id: "P" + r.src, name: r.src, code: r.src, lat: r.lat, lon: r.lon, last: r.t, src: r, what: aprsWhat(r) });
  }
  return out;
}
function tsMapTip(it) {
  const me = gridLL(state.myGrid), db = me ? distBrg(me, [it.lat, it.lon]) : null;
  const where = `${Math.abs(it.lat).toFixed(4)}°${it.lat >= 0 ? "N" : "S"} ${Math.abs(it.lon).toFixed(4)}°${it.lon >= 0 ? "E" : "W"}${db ? ` · ${db.km} km (${Math.round(db.km / 1.852)} nm), bearing ${db.deg}°` : ""}`;
  if (it.kind === "air") return tsAdsbTip(it.src, me) + (tsAdsbWhat(it.src) ? "\n" + tsAdsbWhat(it.src) : "");
  if (it.kind === "sea") { const v = it.src, flag = aisFlag(v.mmsi);
    return [`${v.name || "(no name yet)"} · MMSI ${v.mmsi}${flag ? " · " + flag : ""}`, aisWhat(v), aisDetail(v), v.call ? `call sign ${v.call}` : "", v.length ? `${v.length} m long, ${v.beam} m beam` : "", where].filter(Boolean).join("\n"); }
  const r = it.src, cty = callCountry(r.src);
  return [`${r.src}${cty ? " · " + cty.name : ""}`, aprsWhat(r), aprsDetail(r), where, `via ${r.path && r.path.length ? r.path.join(", ") : "direct"}`].filter(Boolean).join("\n");
}
function tsMapLink(it) {                                     // an online lookup, for the details card (only if clicked)
  if (it.kind === "air") return [`https://globe.adsbexchange.com/?icao=${it.src.hex.toLowerCase()}`, "ADS-B Exchange"];
  if (it.kind === "sea") return [`https://www.marinetraffic.com/en/ais/details/ships/mmsi:${it.src.mmsi}`, "MarineTraffic"];
  return [`https://aprs.fi/#!call=a%2F${encodeURIComponent(it.src.src)}`, "aprs.fi"];
}
function tsMapScope(cv) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement), ink = css.getPropertyValue("--ts-ink-dim").trim() || "#8aa0b8", grid = css.getPropertyValue("--ts-grid").trim() || "rgba(120,170,220,.16)", hot = css.getPropertyValue("--ts-orange").trim() || "#ff8a3d";
  const now = Date.now(), me = gridLL(state.myGrid), items = tsMapItems();
  let c = tsMap.view.center || me;
  // (no location set: the middle of the biggest group, so that aircraft over New York and ships off Liverpool, say, don't
  //  put the middle of the map in the Atlantic with neither in view)
  if (!c && items.length) {
    const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) < 4;     // (about 450 km)
    let best = items, bn = 0;
    for (const a of items) { const g = items.filter(b => near(a, b)); if (g.length > bn) { bn = g.length; best = g; } }
    c = [best.reduce((t, a) => t + a.lat, 0) / best.length, best.reduce((t, a) => t + a.lon, 0) / best.length];
  }
  const R = Math.min(W, H) / 2 - 18, cx = W / 2, cy = H / 2;
  if (!c) {
    g.fillStyle = ink; g.font = "14px var(--ui, system-ui)"; g.textAlign = "center";
    g.fillText("Nothing with a position yet.", cx, cy - 10); g.fillText("Listen on ADS-B, AIS or APRS above. Set your location (Settings → Location) to centre the map on you.", cx, cy + 14);
    tsMap.proj = null; return;
  }
  const kx = 111.32 * Math.cos(c[0] * Math.PI / 180), ky = 110.57;
  let range = tsMap.view.range;
  if (!range) {
    const d = items.map(a => Math.hypot((a.lon - c[1]) * kx, (a.lat - c[0]) * ky)).filter(v => v < 900).sort((x, y) => x - y);
    const want = d.length ? d[Math.min(d.length - 1, Math.floor(d.length * 0.9))] * 1.1 : 100;
    range = [10, 25, 50, 75, 100, 150, 200, 300, 400, 600].find(r => r >= want) || 600;
  }
  const px = R / range, P = (lat, lon) => [cx + (lon - c[1]) * kx * px, cy - (lat - c[0]) * ky * px];
  tsMap.proj = { P, items, range };
  g.strokeStyle = grid; g.lineWidth = 1; g.fillStyle = ink; g.font = "11px var(--digits, ui-monospace)"; g.textAlign = "left";
  for (let k = 1; k <= 4; k++) { const r = R * k / 4; g.beginPath(); g.arc(cx, cy, r, 0, 2 * Math.PI); g.stroke(); const km = range * k / 4; g.fillText(`${km < 10 ? km.toFixed(1) : Math.round(km)} km · ${Math.round(km / 1.852)} nm`, cx + 4, cy - r + 12); }
  for (let deg = 0; deg < 360; deg += 30) { const a = deg * Math.PI / 180; g.beginPath(); g.moveTo(cx + Math.sin(a) * R * 0.06, cy - Math.cos(a) * R * 0.06); g.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); g.stroke(); }
  g.textAlign = "center"; for (const [t, a] of [["N", 0], ["E", 90], ["S", 180], ["W", 270]]) { const r = a * Math.PI / 180; g.fillText(t, cx + Math.sin(r) * (R + 10), cy - Math.cos(r) * (R + 10) + 4); }
  if (me) { const [x, y] = P(me[0], me[1]); g.fillStyle = hot; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y + 4); g.lineTo(x - 5, y + 4); g.closePath(); g.fill(); }
  // aircraft trails
  for (const it of items) {
    if (it.kind !== "air" || it.src.trail.length < 2) continue;
    g.strokeStyle = tsAltColour(it.alt); g.globalAlpha = 0.35; g.lineWidth = 1.5; g.beginPath();
    it.src.trail.forEach(([la, lo], k) => { const [x, y] = P(la, lo); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.lineTo(...P(it.lat, it.lon)); g.stroke(); g.globalAlpha = 1;
  }
  for (const it of items) {
    const [x, y] = P(it.lat, it.lon); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    const stale = now - it.last > (it.kind === "air" ? 60000 : 600000), sel = tsMap.sel === it.id, col = sel ? hot : it.kind === "air" ? tsAltColour(it.alt) : it.kind === "sea" ? TS_SEA_COL : TS_APRS_COL;
    g.save(); g.translate(x, y); g.globalAlpha = stale ? 0.35 : 1; g.fillStyle = col; g.strokeStyle = col;
    if (it.kind === "air") { g.rotate((it.dir ?? 0) * Math.PI / 180); g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.5); g.lineTo(-6, 7); g.closePath(); g.fill(); g.rotate(-(it.dir ?? 0) * Math.PI / 180); }
    else if (it.kind === "sea") {
      if (it.fixed) { g.beginPath(); g.rect(-4, -4, 8, 8); g.lineWidth = 2; g.stroke(); }
      else { if (it.dir !== undefined) g.rotate(it.dir * Math.PI / 180); g.beginPath(); g.moveTo(0, -9); g.lineTo(4.5, -2); g.lineTo(4.5, 7); g.lineTo(-4.5, 7); g.lineTo(-4.5, -2); g.closePath(); g.fill(); if (it.dir !== undefined) g.rotate(-it.dir * Math.PI / 180); }
    } else { g.beginPath(); g.arc(0, 0, 6, 0, 2 * Math.PI); g.lineWidth = 2; g.stroke(); g.beginPath(); g.arc(0, 0, 2, 0, 2 * Math.PI); g.fill(); }
    if (sel) { g.strokeStyle = hot; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 14, 0, 2 * Math.PI); g.stroke(); }
    g.restore();
    if (tsMap.view.labels || sel) {
      g.globalAlpha = stale ? 0.4 : 1; g.textAlign = "left"; g.font = "600 12px var(--ui, system-ui)"; g.fillStyle = sel ? hot : it.emerg ? "#ff8f80" : "#e6f1ff";
      g.fillText(it.name, x + 11, y - 2); g.font = "11px var(--digits, ui-monospace)"; g.fillStyle = ink; g.fillText(it.what.slice(0, 34), x + 11, y + 11); g.globalAlpha = 1;
    }
  }
  // the key
  g.textAlign = "left"; g.font = "11px var(--digits, ui-monospace)"; let lx = 12; const ky2 = H - 16;
  const key = (col, t, shape) => { g.fillStyle = col; g.strokeStyle = col; if (shape === "o") { g.beginPath(); g.arc(lx + 5, ky2 + 3, 4, 0, 2 * Math.PI); g.lineWidth = 1.6; g.stroke(); } else g.fillRect(lx, ky2, 10, 6); g.fillStyle = ink; g.fillText(t, lx + 13, ky2 + 6); lx += g.measureText(t).width + 26; };
  if (tsMap.layers.air) for (const [a, col] of TS_ALT_COL) key(col, a ? (a >= 18000 ? `FL${a / 100}` : `${a / 1000}k ft`) : "low");
  if (tsMap.layers.sea) key(TS_SEA_COL, "ships");
  if (tsMap.layers.aprs) key(TS_APRS_COL, "APRS", "o");
}
function tsMapPick(x, y) {
  const p = tsMap.proj; if (!p) return null; let best = null, bd = 18;
  for (const it of p.items) { const [ax, ay] = p.P(it.lat, it.lon), d = Math.hypot(ax - x, ay - y); if (d < bd) { bd = d; best = it; } }
  return best;
}
const TS_LISTEN = { ADSB: "ADSB:", AIS: "AIS:", APRS: "APRS:" };
async function tsMapListen(which) {
  const key = TS_LISTEN[which]; if (!key) return;
  if (!running) { await powerOn(); for (let k = 0; k < 50 && !running; k++) await new Promise(r => setTimeout(r, 100)); }
  if (running) chooseMode(key);
}
function tsMapClear() { tsAdsb.trk.clear(); ais.ships.clear(); ais.shownKey = ""; aprs.list.length = 0; aprs.shownKey = ""; tsMap.sel = null; renderAdsb(true); }
function tsMapCopy() {
  const me = gridLL(state.myGrid);
  const t = tsMapItems().map(it => { const db = me ? distBrg(me, [it.lat, it.lon]) : null;
    return `${({ air: "aircraft", sea: "ship", aprs: "APRS" })[it.kind].padEnd(9)} ${it.name.padEnd(20)} ${it.code.padEnd(10)} ${it.lat.toFixed(4)} ${it.lon.toFixed(4)}  ${db ? `${db.km} km ${db.deg}°` : ""}  ${it.what}`; }).join("\n");
  navigator.clipboard?.writeText(t).then(() => setStatus("Map list copied"), () => setStatus("Couldn't copy: the browser said no", true));
}

window.TS = Object.assign(window.TS || {}, {
  map: {
    scope: tsMapScope, pick: tsMapPick, items: tsMapItems, tip: tsMapTip, link: tsMapLink, listen: tsMapListen, clear: tsMapClear, copy: tsMapCopy,
    layers: tsMap.layers, view: tsMap.view, ago: tsAgo,
    get sel() { return tsMap.sel; }, set sel(v) { tsMap.sel = v; },
    dist: it => { const me = gridLL(state.myGrid); return me ? distBrg(me, [it.lat, it.lon]) : null; },
    status: () => ({ running, mode: state.modes[state.band], adsb: tsAdsb.trk.ac.size, ships: ais.ships.size, aprs: new Set(aprs.list.map(r => r.src)).size, offTune: tsAdsb.offTune, msgs: tsAdsb.trk.msgs, demo: !!window.__sdrDemo, playing: !!tsIq.play }),
  },
});

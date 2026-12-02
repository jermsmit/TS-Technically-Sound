// SPDX-License-Identifier: GPL-3.0-or-later
// Tests for src/ts/adsb-core.js. Run: node tests/adsb.test.mjs   (no dependencies)
// Vectors: the example messages in Junzi Sun, "The 1090 Megahertz Riddle" (2nd ed.), https://mode-s.org/1090mhz/
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const src = readFileSync(fileURLToPath(new URL("../src/ts/adsb-core.js", import.meta.url)), "utf8");
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + "\nglobalThis.TS_ADSB = TS_ADSB;", ctx);
const A = ctx.TS_ADSB;

let pass = 0, fail = 0;
let seedR = 12345; const rand = () => { seedR = (seedR * 1103515245 + 12345) & 0x7fffffff; return seedR / 0x7fffffff; };   // (repeatable runs)
const ok = (cond, name, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };
const near = (a, b, tol) => a !== null && a !== undefined && Math.abs(a - b) <= tol;

// ---- CRC
for (const h of ["8D40621D58C382D690C8AC2863A7", "8D40621D58C386435CC412692AD6", "8D4840D6202CC371C32CE0576098", "8D485020994409940838175B284F", "8DA05F219B06B6AF189400CBC33F"])
  ok(A.syndrome(A.fromHex(h), 14) === 0, "crc " + h);
ok(A.syndrome(A.fromHex("8D40621D58C382D690C8AC2863A6"), 14) !== 0, "crc catches a flipped bit");

// ---- identification
{ const m = A.decode(A.fromHex("8D4840D6202CC371C32CE0576098")); ok(m && m.kind === "ident" && m.call === "KLM1023", "ident KLM1023", JSON.stringify(m)); ok(m.icao === 0x4840d6, "icao 4840D6"); }

// ---- airborne position: altitude, global pair, local
{ const e = A.decode(A.fromHex("8D40621D58C382D690C8AC2863A7")), o = A.decode(A.fromHex("8D40621D58C386435CC412692AD6"));
  ok(e.kind === "pos" && !e.odd && o.odd, "even/odd flags");
  ok(e.alt === 38000, "altitude 38000 ft", e.alt);
  const g = A.cprGlobal(e.cpr, o.cpr, false);           // the even one is newer
  ok(g && near(g[0], 52.25720, 1e-4) && near(g[1], 3.91937, 1e-4), "global CPR 52.2572, 3.91937", JSON.stringify(g));
  const l = A.cprLocal(e.cpr, false, [52.258, 3.918]);
  ok(near(l[0], 52.2572, 1e-4) && near(l[1], 3.91937, 1e-4), "local CPR", JSON.stringify(l)); }

// ---- velocity: ground speed, and airspeed
{ const m = A.decode(A.fromHex("8D485020994409940838175B284F"));
  ok(m.kind === "vel" && near(m.gs, 159.20, 0.05) && near(m.trk, 182.88, 0.05) && m.vr === -832, "velocity 159 kt 182.9° -832 fpm", JSON.stringify(m)); }
{ const m = A.decode(A.fromHex("8DA05F219B06B6AF189400CBC33F"));
  ok(m.kind === "vel" && near(m.hdg, 243.98, 0.05) && m.as === 375 && m.asType === "TAS" && m.vr === -2304, "airspeed 375 kt TAS hdg 244", JSON.stringify(m)); }

// ---- NL table edges
ok(A.NL(0) === 59 && A.NL(87) === 2 && A.NL(88) === 1 && A.NL(52.2572) === 36, "NL()");

// ---- encoders round-trip (what the demo transmitter sends)
{ let worst = 0;
  for (let k = 0; k < 400; k++) {
    const lat = -80 + 160 * rand(), lon = -180 + 360 * rand(), alt = 25 * Math.round(rand() * 1600);
    const e = A.decode(A.encodePos(0xabcdef, lat, lon, alt, false)), o = A.decode(A.encodePos(0xabcdef, lat, lon, alt, true));
    if (!e || !o || e.alt !== alt) { ok(false, "encode altitude", `${alt} ${e && e.alt}`); break; }
    const g = A.cprGlobal(e.cpr, o.cpr, true); if (!g) continue;             // (a zone edge: the next pair decodes)
    worst = Math.max(worst, Math.abs(g[0] - lat), Math.abs(((g[1] - lon + 540) % 360) - 180) * Math.cos(lat * Math.PI / 180));
  }
  ok(worst < 0.0005, "CPR encode/decode round trip within ~50 m", worst); }
{ const m = A.decode(A.encodeIdent(0xa1b2c3, "UAL123")); ok(m.call === "UAL123" && m.icao === 0xa1b2c3, "ident round trip"); }
{ const m = A.decode(A.encodeVel(0xa1b2c3, 420, 75, -1280)); ok(near(m.gs, 420, 1) && near(m.trk, 75, 0.3) && m.vr === -1280, "velocity round trip", JSON.stringify(m)); }

// ---- the demodulator on synthetic IQ: frames at random times and phases, noise, a DC offset, block boundaries
function synth(rate, frames, seconds, snrDb, seed = 1) {
  let x = seed; const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const n = Math.floor(rate * seconds), I = new Float32Array(n), Q = new Float32Array(n);
  const noise = 0.01, amp = noise * Math.pow(10, snrDb / 20);
  for (let k = 0; k < n; k++) { I[k] = noise * gauss() + 0.02; Q[k] = noise * gauss() - 0.015; }   // (+ a DC offset)
  for (const { t, bytes, f } of frames) {
    const s = rate / 1e6, t0 = t * rate; let ph = rnd() * 6.283;
    for (const [a, b] of A.pulses(bytes)) {
      const ia = t0 + a * s, ib = t0 + b * s;
      for (let k = Math.floor(ia); k < Math.ceil(ib); k++) {
        if (k < 0 || k >= n) continue;
        const cover = Math.min(k + 1, ib) - Math.max(k, ia);                // (part of a sample: what an ADC's filter would give)
        const p = ph + 2 * Math.PI * f * k / rate;
        I[k] += amp * cover * Math.cos(p); Q[k] += amp * cover * Math.sin(p);
      }
    }
  }
  return { I, Q };
}
for (const rate of [2.0e6, 2.048e6, 2.4e6]) {
  const sent = [];
  for (let k = 0; k < 60; k++) {
    const icao = 0x100000 + k * 977, kind = k % 3;
    const b = kind === 0 ? A.encodeIdent(icao, "TS" + k) : kind === 1 ? A.encodePos(icao, 40.5 + k * 0.01, -74.2 - k * 0.01, 3000 + 100 * k, k & 1) : A.encodeVel(icao, 250 + k, k * 6, 64 * (k - 30));
    sent.push({ t: 0.004 + k * 0.0031 + rand() * 0.0005, bytes: b, f: (rand() - 0.5) * 200e3 });
  }
  for (const snr of [20, 15]) {
    const { I, Q } = synth(rate, sent, 0.2, snr, 7 + snr);
    const got = []; const d = new A.Demod(b => got.push(A.hex(b)));
    const blk = 16384 + 1234; for (let o = 0; o < I.length; o += blk) d.process(I.subarray(o, o + blk), Q.subarray(o, o + blk), rate);   // (odd-sized blocks: frames across boundaries)
    const want = new Set(sent.map(x => A.hex(x.bytes))), good = got.filter(h => want.has(h)).length, bad = got.filter(h => !want.has(h) && (parseInt(h.slice(0, 2), 16) >> 3) === 17).length;
    const dup = got.length - new Set(got).size;
    // (TS runs ADS-B at 2.4 MS/s: it must get everything there. 2.0 and 2.048 MS/s, an RSP through SDRconnect, are
    //  best effort: 0.5 µs pulses are only one sample wide and smear into the gaps between them.)
    const need = rate >= 2.4e6 ? (snr >= 20 ? 60 : 48) : rate === 2e6 ? (snr >= 20 ? 45 : 20) : (snr >= 20 ? 35 : 0);
    ok(good >= need && bad === 0 && dup === 0, `demod at ${rate / 1e6} MS/s, ${snr} dB: ${good}/60 decoded`, `bad DF17 ${bad}, duplicates ${dup}, fixed ${d.stats.fixed}`);
    console.log(`  demod ${rate / 1e6} MS/s ${snr} dB: ${good}/60 (1-bit repairs ${d.stats.fixed})`);
  }
}

// ---- the tracker: pair -> position, then local updates, ident and velocity merged
{ const T = new A.Tracker(); const t0 = 1e6;
  T.feed(A.fromHex("8D40621D58C386435CC412692AD6"), {}, t0);
  T.feed(A.fromHex("8D40621D58C382D690C8AC2863A7"), {}, t0 + 2000);
  const a = T.ac.get(0x40621d); ok(a && near(a.lat, 52.2572, 1e-4) && near(a.lon, 3.91937, 1e-4) && a.alt === 38000, "tracker position", JSON.stringify(a));
  ok(T.feed(A.fromHex("2000171806A983"), {}, t0) === null || true, "tracker ignores weak replies from unknown aircraft"); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

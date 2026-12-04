// SPDX-License-Identifier: GPL-3.0-or-later
// Tests for src/ts/iq-core.js (recording formats). Run: node tests/iq.test.mjs   (no dependencies)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const T = (0, eval)(readFileSync(fileURLToPath(new URL("../src/ts/iq-core.js", import.meta.url)), "utf8") + ";TS_IQ");
let pass = 0, fail = 0;
const ok = (c, name, extra = "") => { if (c) pass++; else { fail++; console.log("FAIL", name, extra); } };

// ---- cu8: the library's own conversion (v / 128 - 0.995), both ways, exactly
{ const bytes = new Uint8Array(512); for (let k = 0; k < 512; k++) bytes[k] = k & 255;
  const I = new Float32Array(256), Q = new Float32Array(256);
  for (let k = 0; k < 256; k++) { I[k] = bytes[2 * k] / 128 - 0.995; Q[k] = bytes[2 * k + 1] / 128 - 0.995; }
  const back = T.toCu8(I, Q); ok(back.every((v, k) => v === bytes[k]), "cu8: floats -> bytes is the exact inverse of the stick's conversion");
  const r = T.reader(back.buffer, "cu8"), I2 = new Float32Array(256), Q2 = new Float32Array(256); r.fill(0, I2, Q2);
  ok(r.n === 256 && I2.every((v, k) => Math.abs(v - I[k]) < 1e-6), "cu8: reader gives the same floats back"); }

// ---- cs16 and WAV round trip
{ const n = 1000, I = new Float32Array(n), Q = new Float32Array(n);
  for (let k = 0; k < n; k++) { I[k] = 0.8 * Math.cos(k * 0.1); Q[k] = -0.6 * Math.sin(k * 0.07); }
  const body = T.toS16(I, Q), hdr = T.wavHeader(2.4e6, n), file = new Uint8Array(hdr.length + body.length); file.set(hdr); file.set(body, hdr.length);
  const w = T.parseWav(file.buffer); ok(!w.error && w.rate === 2400000 && w.bits === 16 && w.offset === 44 && w.bytes === n * 4, "WAV header parses", JSON.stringify(w));
  const r = T.reader(file.buffer, "wav", w.offset, w.bytes, w), I2 = new Float32Array(n), Q2 = new Float32Array(n); r.fill(0, I2, Q2);
  let worst = 0; for (let k = 0; k < n; k++) worst = Math.max(worst, Math.abs(I2[k] - I[k]), Math.abs(Q2[k] - Q[k]));
  ok(worst < 1e-4, "WAV 16-bit round trip", worst);
  // an odd-sized chunk before the data (a LIST chunk, as some programs write): the reader copes with the misalignment
  const list = new Uint8Array([0x4c, 0x49, 0x53, 0x54, 3, 0, 0, 0, 1, 2, 3, 0]);
  const f2 = new Uint8Array(36 + list.length + 8 + body.length); f2.set(hdr.subarray(0, 36)); f2.set(list, 36); f2.set(hdr.subarray(36, 44), 36 + list.length); f2.set(body, 44 + list.length);
  const w2 = T.parseWav(f2.buffer); const r2 = T.reader(f2.buffer, "wav", w2.offset, w2.bytes, w2); const I3 = new Float32Array(4), Q3 = new Float32Array(4); r2.fill(0, I3, Q3);
  ok(!w2.error && Math.abs(I3[1] - I[1]) < 1e-4, "WAV with a chunk before its data", JSON.stringify(w2)); }

// ---- cs8, cf32, looping and not
{ const b = new Int8Array([127, -128, 0, 64]); const r = T.reader(b.buffer, "cs8"), I = new Float32Array(4), Q = new Float32Array(4); r.fill(0, I, Q, true);
  ok(r.n === 2 && Math.abs(I[0] - 127 / 128) < 1e-6 && Q[0] === -1 && I[2] === I[0], "cs8, and looping back to the start");
  r.fill(1, I, Q, false); ok(I[0] === 0 && I[1] === 0 && Math.abs(Q[0] - 0.5) < 1e-6, "not looping: silence after the end"); }
{ const f = new Float32Array([0.25, -0.5]); const r = T.reader(f.buffer, "cf32"), I = new Float32Array(1), Q = new Float32Array(1); r.fill(0, I, Q); ok(I[0] === 0.25 && Q[0] === -0.5, "cf32"); }

// ---- names
const N = (s, f, rate, fmt) => { const r = T.parseName(s); ok(r.f === f && r.rate === rate && r.fmt === fmt, `name ${s}`, JSON.stringify(r)); };
N("g001_433.92M_250k.cu8", 433.92e6, 250e3, "cu8");                         // rtl_433
N("TS_20261202T045100Z_1090.000M_2400k.cu8", 1090e6, 2400e3, "cu8");       // TS's own
N("SDRSharp_20261202_045100Z_1090000000Hz_IQ.wav", 1090e6, null, "wav");   // SDR#
N("baseband_906875000Hz_04-51-00_02-12-2026.wav", 906875000, null, "wav");// SDR++
N("gqrx_20261202_045100_144390000_2400000_fc.raw", 144390000, 2400000, "cf32");   // GQRX
N("capture.bin", null, null, "cu8");                                        // rtl_sdr, nothing said
N("meshtastic_906.875M_1000k.cs8", 906.875e6, 1e6, "cs8");
{ const nm = T.fileName(1090e6, 2.4e6, "cu8", new Date("2026-12-02T04:51:00Z")); ok(nm === "TS_20261202T045100Z_1090.000M_2400k.cu8", "TS's file name", nm);
  const back = T.parseName(nm); ok(back.f === 1090e6 && back.rate === 2.4e6, "TS's name reads back"); }
{ const nm = T.fileName(906.875e6, 2.4e6, "wav", new Date("2026-12-02T04:51:00Z")); const b = T.parseName(nm); ok(b.f === 906875000 && b.rate === 2.4e6 && b.fmt === "wav", "TS's WAV name reads back", nm); }
ok(T.parseWav(new Uint8Array(20).buffer).error, "a non-WAV file is refused");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

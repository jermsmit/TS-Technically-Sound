// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS: ADS-B (Mode S extended squitter, 1090 MHz) decoder core.
// Part of TS (Technically Sound), a fork of OFFgrid-SDR. Written for TS from the published formats:
// ICAO Annex 10 Vol. IV and DO-260B, as explained in Junzi Sun's "The 1090 Megahertz Riddle" (whose example
// messages are the test vectors in tests/adsb.test.mjs). dump1090's demodulator was the model for the method;
// no dump1090 code is used.
//
// Self-contained: no DOM and nothing from the rest of the app, so the same file runs inside the page (where the build
// pastes it into the main script) and under Node for the tests. Everything hangs off one name, TS_ADSB.
//
//   TS_ADSB.Demod     raw IQ (any rate from 2 MS/s up) in, checked Mode S messages out
//   TS_ADSB.decode    a message's bytes -> what it says
//   TS_ADSB.Tracker   messages in, aircraft out (positions from CPR pairs, or from a reference point)
//   TS_ADSB.encode*   builders for the demo transmitter (and the tests)
const TS_ADSB = (() => {
  // ---------------------------------------------------------------- CRC (generator 0x1FFF409), 1-bit repair
  const POLY = 0xfff409, CRC_T = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i << 16; for (let k = 0; k < 8; k++) c = c & 0x800000 ? ((c << 1) ^ POLY) & 0xffffff : (c << 1) & 0xffffff; CRC_T[i] = c; }
  // the syndrome: the CRC of everything but the last 24 bits, XOR the last 24 bits. Zero for a good DF17/18.
  function syndrome(b, nBytes) {
    let c = 0;
    for (let i = 0; i < nBytes - 3; i++) c = ((c << 8) & 0xffffff) ^ CRC_T[((c >>> 16) ^ b[i]) & 255];
    return (c ^ ((b[nBytes - 3] << 16) | (b[nBytes - 2] << 8) | b[nBytes - 1])) >>> 0;
  }
  // a one-bit error's syndrome depends only on where it is: a table of them (112-bit messages, the first 5 bits, the
  // DF, left alone so a repair can't turn one kind of message into another)
  const FIX112 = new Map();
  { const z = new Uint8Array(14); for (let k = 5; k < 112; k++) { z.fill(0); z[k >> 3] = 0x80 >> (k & 7); FIX112.set(syndrome(z, 14), k); } }

  // ---------------------------------------------------------------- bit fields
  const bits = (b, start, len) => { let v = 0; for (let k = start; k < start + len; k++) v = v * 2 + ((b[k >> 3] >> (7 - (k & 7))) & 1); return v; };
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  const fromHex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
  const CHARS = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ##### ###############0123456789######";
  const icaoHex = a => a.toString(16).toUpperCase().padStart(6, "0");

  // 13-bit altitude code (DF0/4/16/20), 12-bit (in DF17 positions): only the 25 ft (Q=1) form; the old 100 ft Gillham
  // form, rare now, gives null
  function alt13(c) { const m = (c >> 6) & 1, q = (c >> 4) & 1; if (m || !q) return null; const n = ((c & 0x1f80) >> 2) | ((c & 0x20) >> 1) | (c & 0xf); return n * 25 - 1000; }
  function alt12(c) { const q = (c >> 4) & 1; if (!q) return null; const n = ((c & 0xfe0) >> 1) | (c & 0xf); return n * 25 - 1000; }
  // 13-bit identity (squawk) code, as four octal digits
  function squawk(c) {
    const g = k => (c >> (13 - k)) & 1;                 // bit k of the 13, 1-based: C1 A1 C2 A2 C4 A4 X B1 D1 B2 D2 B4 D4
    const A = g(2) | g(4) << 1 | g(6) << 2, B = g(8) | g(10) << 1 | g(12) << 2, C = g(1) | g(3) << 1 | g(5) << 2, D = g(9) | g(11) << 1 | g(13) << 2;
    return `${A}${B}${C}${D}`;
  }

  // ---------------------------------------------------------------- CPR positions
  const NZ = 15, mod = (a, b) => a - b * Math.floor(a / b);
  function NL(lat) {
    lat = Math.abs(lat); if (lat === 0) return 59; if (lat === 87) return 2; if (lat > 87) return 1;
    const a = 1 - Math.cos(Math.PI / (2 * NZ)), b = Math.cos(Math.PI / 180 * lat) ** 2;
    return Math.floor(2 * Math.PI / Math.acos(1 - a / b));
  }
  // both halves of a pair (cpr values 0..131071), the newer one's position; null when they straddle a zone edge
  function cprGlobal(even, odd, oddNewer) {
    const latE = even.lat / 131072, lonE = even.lon / 131072, latO = odd.lat / 131072, lonO = odd.lon / 131072;
    const j = Math.floor(59 * latE - 60 * latO + 0.5);
    let la0 = 360 / 60 * (mod(j, 60) + latE), la1 = 360 / 59 * (mod(j, 59) + latO);
    if (la0 >= 270) la0 -= 360; if (la1 >= 270) la1 -= 360;
    if (NL(la0) !== NL(la1)) return null;
    const lat = oddNewer ? la1 : la0, nl = NL(lat), ni = Math.max(nl - (oddNewer ? 1 : 0), 1);
    const m = Math.floor(lonE * (nl - 1) - lonO * nl + 0.5);
    let lon = 360 / ni * (mod(m, ni) + (oddNewer ? lonO : lonE)); if (lon >= 180) lon -= 360;
    return [lat, lon];
  }
  // one half, near a known point (within about 180 nautical miles)
  function cprLocal(c, odd, ref) {
    const dLat = 360 / (60 - (odd ? 1 : 0)), la = c.lat / 131072, lo = c.lon / 131072;
    const j = Math.floor(ref[0] / dLat) + Math.floor(mod(ref[0], dLat) / dLat - la + 0.5), lat = dLat * (j + la);
    const ni = Math.max(NL(lat) - (odd ? 1 : 0), 1), dLon = 360 / ni;
    const m = Math.floor(ref[1] / dLon) + Math.floor(mod(ref[1], dLon) / dLon - lo + 0.5);
    let lon = dLon * (m + lo); if (lon >= 180) lon -= 360; if (lon < -180) lon += 360;
    return [lat, lon];
  }
  function cprEncode(lat, lon, odd) {
    const i = odd ? 1 : 0, dLat = 360 / (60 - i);
    const yz = Math.floor(131072 * mod(lat, dLat) / dLat + 0.5), rlat = dLat * (yz / 131072 + Math.floor(lat / dLat));
    const ni = Math.max(NL(rlat) - i, 1), dLon = 360 / ni, xz = Math.floor(131072 * mod(lon, dLon) / dLon + 0.5);
    return { lat: yz & 0x1ffff, lon: xz & 0x1ffff };
  }

  // ---------------------------------------------------------------- what a message says
  // -> { df, icao, kind, ... } or null. A DF17/18 must have a zero syndrome (after any repair); the replies whose
  // parity is overlaid with the address (DF0/4/5/16/20/21) give that address as "icao", and only count when the
  // tracker already knows the aircraft from a squitter (otherwise noise would invent aircraft).
  function decode(b) {
    const df = b[0] >> 3, long = df >= 16, n = long ? 14 : 7;
    const s = syndrome(b, n);
    if (df === 17 || df === 18) {
      if (s !== 0) return null;
      if (df === 18 && (b[0] & 7) !== 0 && (b[0] & 7) !== 1 && (b[0] & 7) !== 6) return null;   // (only the ADS-B forms of DF18)
      const icao = (b[1] << 16) | (b[2] << 8) | b[3], tc = b[4] >> 3, m = { df, icao, tc, kind: "other" };
      if (tc >= 1 && tc <= 4) {
        let cs = ""; for (let k = 0; k < 8; k++) cs += CHARS[bits(b, 40 + 6 * k, 6)];
        Object.assign(m, { kind: "ident", call: cs.replace(/#/g, "").trim(), cat: ((tc - 1) << 3 | (b[4] & 7)) });
      } else if ((tc >= 9 && tc <= 18) || (tc >= 20 && tc <= 22)) {
        const ac = bits(b, 40, 12);
        Object.assign(m, { kind: "pos", alt: tc <= 18 ? alt12(ac) : null, altGnss: tc >= 20 ? Math.round(ac * 3.28084) : null,
          odd: bits(b, 53, 1) === 1, cpr: { lat: bits(b, 54, 17), lon: bits(b, 71, 17) } });
      } else if (tc >= 5 && tc <= 8) {
        Object.assign(m, { kind: "surface", odd: bits(b, 53, 1) === 1 });
      } else if (tc === 19) {
        const st = bits(b, 37, 3), vr = bits(b, 69, 9), vrs = bits(b, 68, 1);
        const vrate = vr ? (vrs ? -1 : 1) * (vr - 1) * 64 : null;
        if (st === 1 || st === 2) {
          const k = st === 2 ? 4 : 1, ew = bits(b, 46, 10), ns = bits(b, 57, 10);
          if (ew && ns) {
            const vx = (bits(b, 45, 1) ? -1 : 1) * (ew - 1) * k, vy = (bits(b, 56, 1) ? -1 : 1) * (ns - 1) * k;
            Object.assign(m, { kind: "vel", gs: Math.hypot(vx, vy), trk: mod(Math.atan2(vx, vy) * 180 / Math.PI, 360), vr: vrate });
          } else Object.assign(m, { kind: "vel", vr: vrate });
        } else if (st === 3 || st === 4) {
          const k = st === 4 ? 4 : 1, as = bits(b, 57, 10);
          Object.assign(m, { kind: "vel", hdg: bits(b, 45, 1) ? bits(b, 46, 10) * 360 / 1024 : null, as: as ? (as - 1) * k : null,
            asType: bits(b, 56, 1) ? "TAS" : "IAS", vr: vrate });
        }
      }
      return m;
    }
    if (df === 11) { if ((s & ~0x7f) !== 0) return null; return { df, icao: (b[1] << 16) | (b[2] << 8) | b[3], kind: "allcall" }; }
    if (df === 0 || df === 4 || df === 16 || df === 20) return { df, icao: s, kind: "alt", alt: alt13(bits(b, 19, 13)), weak: true };
    if (df === 5 || df === 21) return { df, icao: s, kind: "squawk", squawk: squawk(bits(b, 19, 13)), weak: true };
    return null;
  }

  // ---------------------------------------------------------------- demodulator
  // Pulse-position modulation at 1 Mbit/s: an 8 µs preamble (pulses at 0, 1, 3.5 and 4.5 µs), then each bit is a
  // 0.5 µs pulse in the first half of its microsecond (1) or the second (0). Works at any rate from 2 MS/s up by
  // integrating the magnitude over each half-bit, fractional samples included, and trying a few sub-sample phases.
  class Demod {
    constructor(onMsg, isKnown) { this.onMsg = onMsg; this.isKnown = isKnown || (() => false); this.carry = null; this.rate = 0; this.stats = { frames: 0, fixed: 0, rejected: 0, blocks: 0 }; this.noise = 0; }
    process(I, Q, rate) {
      const s = rate / 1e6; if (s < 1.9) return;                         // (below 2 MS/s a 0.5 µs pulse can't be seen)
      if (rate !== this.rate) { this.rate = rate; this.carry = null; }
      const need = Math.ceil(s * 121) + 2;                               // a whole long frame, plus a little
      const c = this.carry, nc = c ? c.length : 0, n = I.length + nc;
      // magnitude, the block's DC (a stick's LO leakage) taken out first
      let mi = 0, mq = 0; for (let k = 0; k < I.length; k++) { mi += I[k]; mq += Q[k]; } mi /= I.length || 1; mq /= I.length || 1;
      const mag = new Float32Array(n); if (c) mag.set(c);
      let sum = 0;
      for (let k = 0; k < I.length; k++) { const a = I[k] - mi, b = Q[k] - mq, v = Math.sqrt(a * a + b * b); mag[nc + k] = v; sum += v; }
      const mean = sum / (I.length || 1); this.noise = this.noise ? this.noise * 0.9 + mean * 0.1 : mean;
      const P = new Float64Array(n + 1); for (let k = 0; k < n; k++) P[k + 1] = P[k] + mag[k];
      const E = (a, b) => {                                               // the magnitude summed over [a, b), in samples
        const ia = Math.floor(a), ib = Math.floor(b);
        if (ia < 0 || ib >= n) return 0;
        return (P[ib] + (b - ib) * mag[ib]) - (P[ia] + (a - ia) * mag[ia]);
      };
      const last = n - need, h = s / 2, floor = this.noise * h * 2;
      const VALID = [0, 4, 5, 11, 16, 17, 18, 20, 21];
      // (below about 2.3 MS/s a half-microsecond gap is a single sample, which the pulses either side smear into: a looser
      //  preamble test there, leaving the CRC to throw out what it lets through. 2.4 MS/s, TS's rate for ADS-B, is the
      //  comfortable one.)
      const k0 = s < 2.3 ? 1.1 : 1.3, k1 = s < 2.3 ? 1.0 : 1.2, k2 = s < 2.3 ? 1.4 : 1.7;
      // the preamble's fit at x: [pulse level, quiet level], each per half-microsecond
      const pre = x => {
        const P0 = E(x, x + h), P1 = E(x + s, x + s + h), P2 = E(x + 3.5 * s, x + 3.5 * s + h), P3 = E(x + 4.5 * s, x + 4.5 * s + h);
        const q = (E(x + h, x + s) + E(x + 1.5 * s, x + 3.5 * s) / 4 + E(x + 5 * s, x + 7.5 * s) / 5) / 3;
        return [(P0 + P1 + P2 + P3) / 4, q, Math.min(P0, P1, P2, P3)];
      };
      const msg = new Uint8Array(14);
      // the bits: for each, a matched filter against the two places its pulse can be (how much of each sample a pulse
      // covers, worked out exactly), less what the previous bit's pulse is known to have put into the same samples.
      // Near 2 MS/s a half-bit is about one sample, and without that a pulse straddling a sample spills into its
      // neighbour and ties the decision.
      const cov = (j, u, v) => { const c = Math.min(j + 1, v) - Math.max(j, u); return c > 0 ? c : 0; };
      const bitsAt = (x, A) => {                                        // -> { bytes, len, score, fixed } or null
        msg.fill(0); let score = 0, len = 112, pu = 0, pv = 0;
        for (let k = 0; k < len; k++) {
          const t = x + s * (8 + k), j0 = Math.floor(t), j1 = Math.floor(t + s - 1e-9);
          let d = 0;
          for (let j = j0; j <= j1; j++) { const tm = cov(j, t, t + h) - cov(j, t + h, t + s); if (tm) d += (mag[j] - A * cov(j, pu, pv)) * tm; }
          if (d > 0) { msg[k >> 3] |= 0x80 >> (k & 7); pu = t; pv = t + h; } else { pu = t + h; pv = t + s; }
          score += Math.abs(d);
          if (k === 4) { const df = msg[0] >> 3; if (!VALID.includes(df)) return null; len = df >= 16 ? 112 : 56; }
        }
        const df = msg[0] >> 3, bytes = msg.slice(0, len / 8); let fixed = false;
        if (df === 17 || df === 18) {
          const sy = syndrome(bytes, 14);
          if (sy !== 0) { const k = FIX112.get(sy); if (k === undefined) return null; bytes[k >> 3] ^= 0x80 >> (k & 7); fixed = true; }
        } else if (df === 11) { if ((syndrome(bytes, 7) & ~0x7f) !== 0) return null; }
        else if (!this.isKnown(syndrome(bytes, len / 8))) return null;     // (no checksum of their own: only for an aircraft already seen)
        return { bytes, len, score, fixed, x };
      };
      // a cheap first look in whole samples (offsets worked out once per rate): the four pulse windows, widened to whole
      // samples, against the quiet stretches, narrowed to whole samples. Most samples stop here.
      if (!this.win || this.win.s !== s) {
        const out = (a, l) => [Math.floor(a * s), Math.ceil((a + l) * s)], inn = (a, l) => [Math.ceil(a * s), Math.max(Math.ceil(a * s) + 1, Math.floor((a + l) * s))];
        const W = [out(0, 0.5), out(1, 0.5), out(3.5, 0.5), out(4.5, 0.5), inn(1.5, 2), inn(5, 2.5)];
        this.win = { s, W, np: W.slice(0, 4).reduce((t, [a2, b2]) => t + b2 - a2, 0), nq: W.slice(4).reduce((t, [a2, b2]) => t + b2 - a2, 0) };
      }
      const [w0, w1, w2, w3, w4, w5] = this.win.W, np = this.win.np, nq = this.win.nq, nfloor = this.noise * 1.6;
      for (let i = 0; i < last; i++) {
        const sp = P[i + w0[1]] - P[i + w0[0]] + P[i + w1[1]] - P[i + w1[0]] + P[i + w2[1]] - P[i + w2[0]] + P[i + w3[1]] - P[i + w3[0]];
        const sq = P[i + w4[1]] - P[i + w4[0]] + P[i + w5[1]] - P[i + w5[0]];
        if (sp < nfloor * np || sp * nq < sq * np * k0) continue;
        // a closer look: the four pulses, summed over their half-microseconds, against the quiet stretches between them
        // (at whole samples and halfway between them: a frame half a sample off the grid looks worst at both neighbours)
        const fit = ([pa, q, pmin]) => pa >= floor && pmin >= q * k1 && pa >= q * k2;
        if (!fit(pre(i)) && !fit(pre(i + 0.5))) continue;
        // the best sub-sample phase for the preamble, then the bits there (and either side of it)
        let bx = i, bq = 0;
        for (let ph = -1; ph <= 1.001; ph += 0.25) { const [a2, q2] = pre(i + ph), r2 = a2 / (q2 + 1e-12); if (r2 > bq) { bq = r2; bx = i + ph; } }
        let best = null; const A = Math.max(0, (pre(bx)[0] - this.noise * h) / h);       // (the pulses' height, the noise's share taken out)
        for (const d of [0, -0.25, 0.25, -0.5, 0.5]) {
          const got = bitsAt(bx + d, A); if (!got) continue;
          if (!best || (best.fixed && !got.fixed) || (best.fixed === got.fixed && got.score > best.score)) best = got;
          if (!got.fixed) break;
        }
        if (best) {
          this.stats.frames++; if (best.fixed) this.stats.fixed++;
          const snr = 20 * Math.log10(Math.max(1e-9, best.score / best.len / h) / Math.max(1e-9, this.noise));
          this.onMsg(best.bytes, { snr, fixed: best.fixed });
          i = Math.floor(best.x + s * (8 + best.len)) - 1;
        }
      }
      this.carry = mag.slice(Math.max(0, last));
      this.stats.blocks++;
    }
  }

  // ---------------------------------------------------------------- tracker
  class Tracker {
    constructor(opt = {}) { this.ac = new Map(); this.msgs = 0; this.ref = opt.ref || null; this.trailMax = opt.trailMax || 120; }
    setRef(ll) { this.ref = ll; }
    feed(bytes, meta = {}, now = Date.now()) {
      const m = decode(bytes); if (!m) return null;
      let a = this.ac.get(m.icao);
      if (!a) { if (m.weak) return null; a = { icao: m.icao, hex: icaoHex(m.icao), first: now, n: 0, trail: [] }; this.ac.set(m.icao, a); }
      this.msgs++; a.n++; a.last = now; if (meta.snr !== undefined) a.snr = a.snr === undefined ? meta.snr : a.snr * 0.8 + meta.snr * 0.2;
      if (m.df === 18) a.tisb = true;
      if (m.kind === "ident") { if (m.call) a.call = m.call; a.cat = m.cat; }
      else if (m.kind === "alt") { if (m.alt !== null) a.alt = m.alt; }
      else if (m.kind === "squawk") a.squawk = m.squawk;
      else if (m.kind === "vel") { for (const k of ["gs", "trk", "vr", "hdg", "as", "asType"]) if (m[k] !== undefined && m[k] !== null) a[k] = m[k]; }
      else if (m.kind === "surface") a.ground = true;
      else if (m.kind === "pos") {
        a.ground = false;
        if (m.alt !== null) a.alt = m.alt; if (m.altGnss !== null) a.altGnss = m.altGnss;
        a[m.odd ? "cprO" : "cprE"] = { ...m.cpr, t: now };
        let ll = null;
        const E2 = a.cprE, O2 = a.cprO;
        if (E2 && O2 && Math.abs(E2.t - O2.t) < 10000) ll = cprGlobal(E2, O2, m.odd);
        if (!ll && a.posGlobal && now - a.posT < 60000) ll = cprLocal(m.cpr, m.odd, [a.lat, a.lon]);
        // (no first fix from the receiver's own position: if that's set wrongly, or far away as in the demo, it gives a
        //  plausible wrong place and the right one is then refused as a jump. A pair arrives within a second anyway.)
        if (ll && a.lat !== undefined) {                                     // a jump of more than 50 km between fixes: a bad decode
          const d = Math.hypot(ll[0] - a.lat, (ll[1] - a.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
          if (d > 50 && now - a.posT < 30000) ll = null;
        }
        if (ll) {
          if (E2 && O2) a.posGlobal = true;
          a.lat = ll[0]; a.lon = ll[1]; a.posT = now;
          const tr = a.trail; if (!tr.length || now - tr[tr.length - 1][2] > 4000) { tr.push([a.lat, a.lon, now, a.alt]); if (tr.length > this.trailMax) tr.shift(); }
        }
      }
      return { m, a };
    }
    prune(now = Date.now(), maxAge = 300000) { for (const [k, a] of this.ac) if (now - a.last > maxAge) this.ac.delete(k); }
    list() { return [...this.ac.values()]; }
    clear() { this.ac.clear(); this.msgs = 0; }
  }

  // ---------------------------------------------------------------- encoders (the demo's aircraft, and the tests)
  function setBits(b, start, len, v) { for (let k = len - 1; k >= 0; k--, v = Math.floor(v / 2)) { const p = start + k; if (v & 1) b[p >> 3] |= 0x80 >> (p & 7); else b[p >> 3] &= ~(0x80 >> (p & 7)); } }
  function frame(icao, me) {                                   // DF17, CA5, with its parity
    const b = new Uint8Array(14); b[0] = (17 << 3) | 5; b[1] = icao >> 16; b[2] = (icao >> 8) & 255; b[3] = icao & 255;
    b.set(me, 4); const p = syndrome(b, 14); b[11] = p >> 16; b[12] = (p >> 8) & 255; b[13] = p & 255; return b;
  }
  function encodeIdent(icao, call, cat = 3) {
    const me = new Uint8Array(7); setBits(me, 0, 5, 4); setBits(me, 5, 3, cat);
    const cs = (call.toUpperCase() + "        ").slice(0, 8); for (let k = 0; k < 8; k++) { const c = CHARS.indexOf(cs[k]); setBits(me, 8 + 6 * k, 6, c < 0 ? 32 : c); }
    return frame(icao, me);
  }
  function encodePos(icao, lat, lon, altFt, odd) {
    const me = new Uint8Array(7); setBits(me, 0, 5, 11);
    const n = Math.max(0, Math.round((altFt + 1000) / 25)); setBits(me, 8, 7, n >> 4); setBits(me, 15, 1, 1); setBits(me, 16, 4, n & 15);
    const c = cprEncode(lat, lon, odd); setBits(me, 21, 1, odd ? 1 : 0); setBits(me, 22, 17, c.lat); setBits(me, 39, 17, c.lon);
    return frame(icao, me);
  }
  function encodeVel(icao, gsKt, trkDeg, vrFpm) {
    const me = new Uint8Array(7); setBits(me, 0, 5, 19); setBits(me, 5, 3, 1);
    const vx = gsKt * Math.sin(trkDeg * Math.PI / 180), vy = gsKt * Math.cos(trkDeg * Math.PI / 180);
    setBits(me, 13, 1, vx < 0 ? 1 : 0); setBits(me, 14, 10, Math.round(Math.abs(vx)) + 1);
    setBits(me, 24, 1, vy < 0 ? 1 : 0); setBits(me, 25, 10, Math.round(Math.abs(vy)) + 1);
    setBits(me, 35, 1, 1); setBits(me, 36, 1, vrFpm < 0 ? 1 : 0); setBits(me, 37, 9, Math.round(Math.abs(vrFpm) / 64) + 1);
    return frame(icao, me);
  }
  // a frame's pulses, as [start, end) in µs from the start of the preamble
  function pulses(bytes) {
    const out = [[0, 0.5], [1, 1.5], [3.5, 4], [4.5, 5]];
    for (let k = 0; k < bytes.length * 8; k++) { const one = (bytes[k >> 3] >> (7 - (k & 7))) & 1, t = 8 + k + (one ? 0 : 0.5); out.push([t, t + 0.5]); }
    return out;
  }

  return { syndrome, decode, Demod, Tracker, NL, cprGlobal, cprLocal, cprEncode, encodeIdent, encodePos, encodeVel, pulses, hex, fromHex, icaoHex };
})();

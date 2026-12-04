// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS: raw sample (IQ) recording formats. No DOM, nothing from the rest of the app: runs in the page (the build
// pastes it into the main script) and under Node for tests/iq.test.mjs. Everything hangs off TS_IQ.
//
// The radio's samples are floats made from the stick's bytes the way webrtlsdr does it: v / 128 - 0.995. A .cu8
// recording uses the exact inverse, so it plays back at the same levels as the live stick.
//
// Formats:  cu8   unsigned 8-bit I,Q  (rtl_sdr, rtl_433 -r, SDR++ raw)      2 bytes a sample
//           cs8   signed 8-bit I,Q    (HackRF, rtl_433 .cs8)                 2
//           cs16  signed 16-bit LE    (rtl_433 .cs16, many tools)             4
//           cf32  float 32-bit LE     (GQRX "_fc.raw", GNU Radio, .cf32)      8
//           wav   RIFF WAVE, 2 channels, 8/16-bit PCM or 32-bit float (SDR#, SDR++ baseband)
const TS_IQ = (() => {
  const BYTES = { cu8: 2, cs8: 2, cs16: 4, cf32: 8 };
  const LABEL = { cu8: "8-bit unsigned (.cu8)", cs8: "8-bit signed (.cs8)", cs16: "16-bit signed (.cs16)", cf32: "32-bit float (.cf32)", wav: "WAV" };

  // ---------------------------------------------------------------- writing
  function toCu8(I, Q) {
    const n = I.length, out = new Uint8Array(2 * n);
    for (let k = 0; k < n; k++) {
      let a = Math.round((I[k] + 0.995) * 128), b = Math.round((Q[k] + 0.995) * 128);
      out[2 * k] = a < 0 ? 0 : a > 255 ? 255 : a; out[2 * k + 1] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    return out;
  }
  function toS16(I, Q) {                                        // -> bytes, little-endian (the platform's: every PC is)
    const n = I.length, out = new Int16Array(2 * n);
    for (let k = 0; k < n; k++) {
      let a = Math.round(I[k] * 32767), b = Math.round(Q[k] * 32767);
      out[2 * k] = a < -32768 ? -32768 : a > 32767 ? 32767 : a; out[2 * k + 1] = b < -32768 ? -32768 : b > 32767 ? 32767 : b;
    }
    return new Uint8Array(out.buffer);
  }
  // a 44-byte WAV header for 2-channel 16-bit PCM (sizes capped at 4 GB, which is as far as WAV goes)
  function wavHeader(rate, nSamples) {
    const data = Math.min(0xffffffff - 36, nSamples * 4), h = new DataView(new ArrayBuffer(44));
    const s = (o, t) => { for (let k = 0; k < 4; k++) h.setUint8(o + k, t.charCodeAt(k)); };
    s(0, "RIFF"); h.setUint32(4, 36 + data, true); s(8, "WAVE"); s(12, "fmt "); h.setUint32(16, 16, true);
    h.setUint16(20, 1, true); h.setUint16(22, 2, true); h.setUint32(24, Math.round(rate), true); h.setUint32(28, Math.round(rate) * 4, true);
    h.setUint16(32, 4, true); h.setUint16(34, 16, true); s(36, "data"); h.setUint32(40, data, true);
    return new Uint8Array(h.buffer);
  }
  // the name: frequency and rate in the form rtl_433 reads ("_433.920M_250k"), and the SDR# / SDR++ form for WAV
  // ("_1090000000Hz"), which those programs read back
  function fileName(f, rate, fmt, date = new Date()) {
    const t = date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const mhz = (f / 1e6).toFixed(3), ks = Math.round(rate / 1000);
    return fmt === "wav" ? `TS_${t}_${Math.round(f)}Hz_${ks}k_IQ.wav` : `TS_${t}_${mhz}M_${ks}k.${fmt}`;
  }

  // ---------------------------------------------------------------- reading
  // what a file's name says: {f, rate, fmt}, any of them null if it doesn't say
  function parseName(name) {
    const n = String(name || ""), low = n.toLowerCase(), r = { f: null, rate: null, fmt: null };
    const ext = (low.match(/\.([a-z0-9]+)$/) || [])[1] || "";
    if (ext === "wav") r.fmt = "wav"; else if (BYTES[ext]) r.fmt = ext; else if (ext === "fc32") r.fmt = "cf32";
    else if (/_fc\.raw$/.test(low)) r.fmt = "cf32"; else if (["bin", "iq", "raw", "dat"].includes(ext)) r.fmt = "cu8";
    let m;
    if ((m = n.match(/gqrx_\d{8}_\d{6}_(\d{5,})_(\d{4,})_fc\.raw$/i))) { r.f = +m[1]; r.rate = +m[2]; return r; }   // GQRX
    if ((m = n.match(/(\d{6,11})\s*Hz/i))) r.f = +m[1];                                          // SDR#, SDR++: _1090000000Hz
    else if ((m = n.match(/(?:^|[_\-\s])(\d{1,4}(?:\.\d+)?)\s*M(?:Hz)?(?=[_\-\s.]|$)/i))) r.f = +m[1] * 1e6;   // rtl_433: _433.92M
    if ((m = n.match(/(?:^|[_\-\s])(\d{2,5}(?:\.\d+)?)\s*k(?:sps|S\/s|Hz)?(?=[_\-\s.]|$)/i))) r.rate = +m[1] * 1e3;  // _250k, _2400k
    else if ((m = n.match(/(?:^|[_\-\s])(\d(?:\.\d+)?)\s*M(?:sps|S\/s)(?=[_\-\s.]|$)/i))) r.rate = +m[1] * 1e6;      // _2.4Msps
    return r;
  }
  // a WAV file's header -> {rate, channels, bits, float, offset, bytes} (offset/bytes: the samples), or an error
  function parseWav(buf) {
    const v = new DataView(buf), tag = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    if (buf.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return { error: "not a WAV file" };
    let o = 12, fmt = null;
    while (o + 8 <= buf.byteLength) {
      const id = tag(o), size = v.getUint32(o + 4, true), body = o + 8;
      if (id === "fmt ") {
        let code = v.getUint16(body, true); const channels = v.getUint16(body + 2, true), rate = v.getUint32(body + 4, true), bits = v.getUint16(body + 14, true);
        if (code === 0xfffe && size >= 40) code = v.getUint16(body + 24, true);        // (WAVE_FORMAT_EXTENSIBLE: the real format is in its GUID)
        fmt = { code, channels, rate, bits };
      } else if (id === "data") {
        if (!fmt) return { error: "WAV file with its data before its format" };
        if (fmt.channels !== 2) return { error: `a WAV file with ${fmt.channels} channel(s): an IQ recording has 2` };
        const ok = (fmt.code === 1 && (fmt.bits === 8 || fmt.bits === 16)) || (fmt.code === 3 && fmt.bits === 32);
        if (!ok) return { error: `a WAV format TS can't read (code ${fmt.code}, ${fmt.bits}-bit)` };
        const bytes = Math.min(size === 0xffffffff || size === 0 ? buf.byteLength - body : size, buf.byteLength - body);
        return { rate: fmt.rate, channels: 2, bits: fmt.bits, float: fmt.code === 3, offset: body, bytes };
      }
      o = body + size + (size & 1);
    }
    return { error: "WAV file without samples" };
  }
  // a reader over a file's bytes: n samples, and fill(first, I, Q, loop) puts samples first.. into I and Q
  function reader(buf, fmt, offset = 0, bytes = buf.byteLength - offset, wav = null) {
    let kind = fmt;
    if (fmt === "wav") kind = wav.float ? "cf32" : wav.bits === 16 ? "cs16" : "wu8";
    const per = kind === "wu8" ? 2 : BYTES[kind], n = Math.floor(bytes / per);
    const align = { cs16: 2, cf32: 4 }[kind] || 1;
    // (typed views need their offset aligned: a WAV with an odd-sized chunk before its data gets a copy)
    const src = offset % align ? buf.slice(offset, offset + n * per) : buf, at = offset % align ? 0 : offset;
    const A = kind === "cs16" ? new Int16Array(src, at, 2 * n) : kind === "cf32" ? new Float32Array(src, at, 2 * n) : kind === "cs8" ? new Int8Array(src, at, 2 * n) : new Uint8Array(src, at, 2 * n);
    const conv = kind === "cu8" ? (x => x / 128 - 0.995) : kind === "wu8" ? (x => (x - 128) / 128) : kind === "cs8" ? (x => x / 128) : kind === "cs16" ? (x => x / 32768) : (x => x);
    function fill(first, I, Q, loop = true) {
      const len = I.length;
      if (!n) { I.fill(0); Q.fill(0); return; }
      for (let k = 0; k < len; k++) {
        let j = first + k;
        if (j >= n) { if (!loop) { I[k] = 0; Q[k] = 0; continue; } j %= n; }
        I[k] = conv(A[2 * j]); Q[k] = conv(A[2 * j + 1]);
      }
    }
    return { n, fill, kind };
  }
  return { BYTES, LABEL, toCu8, toS16, wavHeader, fileName, parseName, parseWav, reader };
})();

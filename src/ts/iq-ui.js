// SPDX-License-Identifier: GPL-3.0-or-later
// ---- TS: recording the stick's raw samples, and playing a recording back as if it were the stick. Pasted by the build
// into the main script (after adsb-ui.js), so it uses the receiver's own state: running, radio, hwCenter, hwToDial,
// powerOn, powerToggle, jumpTo, setStatus, RtlProvider. The formats are in iq-core.js (TS_IQ).
//
// Recording: tsIqFeed() sees every block of raw samples (before the DC blocker or demodulator touch them), at the
// stick's centre and rate, and writes them out: straight to a file as it goes (Chrome's file saving, no size limit
// but the disk's), or into memory to download afterwards (up to TS_IQ_MEM_MAX).
// Playback: the library's simulated stick (as demo mode uses) is given a recording to read from instead of made-up
// signals. The rate and centre are held at the recording's while it plays (curRate and planCenter, patched), so the
// waterfall, the sound and every decoder work on it as on the live stick.
const TS_IQ_MEM_MAX = 500e6;                     // (a recording held in memory: 500 MB, about 100 s at 2.4 MS/s in .cu8)
const tsIq = { rec: null, play: null, recs: [], swapped: false, prevProvider: undefined, busy: false };

function tsIqFeed(b) {
  const r = tsIq.rec; if (!r || r.done) return;
  try {
    const c = hwToDial(b.frequency), rate = radio ? radio.getSampleRate() : 0;
    if (!r.n) {                                                    // (waiting for the first block at the right centre)
      if (Math.abs(c - r.f) > 1 || Math.abs(rate - r.rate) > 1) { if (performance.now() - r.t0 > 3000) tsIqStop("The radio didn't settle on the frequency: nothing was recorded"); return; }
    } else if (Math.abs(c - r.f) > 1 || Math.abs(rate - r.rate) > 1) { tsIqStop("Recording stopped: the radio retuned (a recording keeps to one centre frequency and rate)"); return; }
    let I = b.I, Q = b.Q;
    if (r.limit && r.n + I.length > r.limit) { const k = r.limit - r.n; I = I.subarray(0, k); Q = Q.subarray(0, k); }
    const chunk = r.fmt === "wav" ? TS_IQ.toS16(I, Q) : TS_IQ.toCu8(I, Q);
    r.n += I.length; r.bytes += chunk.length;
    if (r.w) r.q = r.q.then(() => r.w.write(chunk)).catch(e => { r.err = e; });
    else { r.parts.push(chunk); if (r.bytes >= TS_IQ_MEM_MAX) { tsIqStop("Recording stopped at the in-memory limit (500 MB): tick \"Save straight to a file\" for longer ones"); return; } }
    if (r.limit && r.n >= r.limit) tsIqStop();
  } catch (e) { console.warn("TS recorder:", e); tsIqStop("Recording stopped by an error: " + (e && e.message || e)); }
}

// start: opt = { secs (0: until stopped), fmt ("cu8" | "wav"), toFile }
async function tsIqStart(opt = {}) {
  if (tsIq.rec) return { ok: false, why: "Already recording" };
  if (tsIq.play) return { ok: false, why: "A recording is playing: stop it first" };
  if (!running || !radio) return { ok: false, why: "Power on the radio and tune to what you want to record first" };
  const f = hwCenter ?? curFreq(), rate = radio.getSampleRate(), fmt = opt.fmt === "wav" ? "wav" : "cu8";
  const secs = Math.max(0, Number(opt.secs) || 0), name = TS_IQ.fileName(f, rate, fmt);
  const r = { f, rate, fmt, name, n: 0, bytes: 0, parts: [], w: null, q: Promise.resolve(), t0: performance.now(), started: Date.now(), limit: secs ? Math.round(secs * rate) : 0, done: false };
  if (!secs && !opt.toFile) return { ok: false, why: "\"Until stopped\" needs \"Save straight to a file\" (an in-memory recording has a size limit)" };
  if (opt.toFile) {
    if (!window.showSaveFilePicker) return { ok: false, why: "This browser can't save straight to a file: untick it, and download the recording when it's done" };
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: fmt === "wav" ? "IQ recording (WAV)" : "IQ recording (.cu8)", accept: { "application/octet-stream": ["." + fmt] } }] });
      r.w = await h.createWritable(); r.name = h.name || name;
      if (fmt === "wav") r.q = r.q.then(() => r.w.write(TS_IQ.wavHeader(rate, 0)));
    } catch (e) { return { ok: false, why: e && e.name === "AbortError" ? "Not recording: no file chosen" : "Couldn't open the file: " + (e && e.message || e) }; }
  }
  tsIq.rec = r; setStatus(`Recording ${(f / 1e6).toFixed(3)} MHz at ${(rate / 1e6).toFixed(3)} MS/s${secs ? ` for ${secs} s` : ""}…`);
  return { ok: true };
}
async function tsIqStop(why) {
  const r = tsIq.rec; if (!r || r.done) return null; r.done = true; tsIq.rec = null;
  const secs = r.n / (r.rate || 1), entry = { name: r.name, f: r.f, rate: r.rate, fmt: r.fmt, bytes: r.bytes + (r.fmt === "wav" ? 44 : 0), secs, when: r.started, file: !!r.w };
  try {
    if (r.w) {
      await r.q; if (r.err) throw r.err;
      if (r.fmt === "wav") await r.w.write({ type: "write", position: 0, data: TS_IQ.wavHeader(r.rate, r.n) });
      await r.w.close();
    } else if (r.n) {
      const parts = r.fmt === "wav" ? [TS_IQ.wavHeader(r.rate, r.n), ...r.parts] : r.parts;
      entry.blob = new Blob(parts, { type: "application/octet-stream" }); entry.url = URL.createObjectURL(entry.blob);
    }
  } catch (e) { setStatus("The recording couldn't be finished: " + (e && e.message || e), true); return null; }
  r.parts = null;
  if (r.n) tsIq.recs.unshift(entry);
  setStatus(why || (r.n ? `Recorded ${secs.toFixed(1)} s (${(entry.bytes / 1e6).toFixed(1)} MB)${entry.file ? `, saved as ${entry.name}` : ": download it from the Recorder page"}` : "Nothing was recorded"), !!why && !r.n);
  return entry;
}

// ---- playback
function tsIqProvider() {
  // (as demo mode does: a half-second buffer in the library's simulated stick, so a busy moment doesn't make it skip)
  const RT = window.SDRLIB.realtime.RealTimeSource, FB = window.SDRLIB.buffers.Float32RingBuffer;
  if (!RT.prototype.__bigBuffer) {
    const orig = RT.prototype.setSampleRate;
    RT.prototype.setSampleRate = async function (rate) {
      const r = await orig.call(this, rate);
      this.I = new FB(Math.max(65536, Math.round(rate / 2))); this.Q = new FB(this.I.capacity);
      if (this.firstTs !== null) this.lastSampleInBuffer = Math.floor((performance.now() - this.firstTs) * this.sampleRate / 1000);
      return r;
    };
    RT.prototype.__bigBuffer = true;
  }
  const gen = (first, rate, center, I, Q) => {
    const P = tsIq.play;
    if (!P || Math.abs(rate - P.rate) > 1) { I.fill(0); Q.fill(0); return; }       // (until the rate is the recording's)
    if (P.base === undefined || first < P.base) P.base = first;                    // (the library counts samples from its start)
    P.rd.fill(first - P.base, I, Q, P.loop); P.pos = first - P.base + I.length;
    if (!P.loop && P.pos >= P.rd.n && !P.ended) { P.ended = true; setTimeout(() => setStatus("The recording has ended (tick Loop to play it round again)"), 0); }
  };
  return new RtlProvider(new window.SDRLIB.fakertl.FakeRtlDeviceProvider(gen));
}
// switch the radio's source: the recording (provider given) or back to the stick (none). A fresh Radio object is made
// at the next Power on for the new source, as after a lost stick.
async function tsIqSwap(provider) {
  if (running) { await powerToggle(); for (let k = 0; k < 40 && running; k++) await new Promise(r => setTimeout(r, 50)); }
  if (radio) { const old = radio; radio = null; hwCenter = null; try { old.source?.close?.()?.catch?.(() => {}); } catch { } }
  if (provider) { if (!tsIq.swapped) { tsIq.prevProvider = window.__sdrTestProvider; tsIq.swapped = true; } window.__sdrTestProvider = provider; }
  else if (tsIq.swapped) { if (tsIq.prevProvider === undefined) delete window.__sdrTestProvider; else window.__sdrTestProvider = tsIq.prevProvider; tsIq.swapped = false; }
}
// src: a File or Blob; meta: { name, f, rate, fmt, loop }
async function tsIqPlay(src, meta = {}) {
  if (tsIq.busy) return { ok: false, why: "Busy: try again in a moment" };
  if (tsIq.rec) await tsIqStop();
  if (src.size > 1.5 * 1073741824) return { ok: false, why: "That recording is over 1.5 GB: too big to play in the browser. Trim it first (for example with sox or inspectrum)" };
  tsIq.busy = true;
  try {
    const name = meta.name || src.name || "recording", guess = TS_IQ.parseName(name);
    let fmt = meta.fmt || guess.fmt || "cu8", rate = Number(meta.rate) || guess.rate, f = Number(meta.f) || guess.f;
    const buf = await src.arrayBuffer();
    let rd;
    if (fmt === "wav") { const w = TS_IQ.parseWav(buf); if (w.error) return { ok: false, why: `${name}: ${w.error}` }; rate = w.rate; rd = TS_IQ.reader(buf, "wav", w.offset, w.bytes, w); }
    else rd = TS_IQ.reader(buf, fmt);
    if (!f || f < 1e5 || f > 2e9) return { ok: false, why: "What frequency was it recorded at? Enter its centre frequency" };
    if (!rate || rate < 225e3 || rate > 3.2e6) return { ok: false, why: "What rate was it recorded at? Enter it (225 kS/s to 3.2 MS/s)" };
    if (!rd.n) return { ok: false, why: `${name} has no samples in it` };
    tsIq.play = { rd, f, rate, fmt, name, loop: meta.loop !== false, pos: 0, base: undefined, started: Date.now(), secs: rd.n / rate };
    await tsIqSwap(tsIqProvider());
    await powerOn();
    jumpTo(f);
    if (Math.abs(f - ADSB_F) < 0.3e6 && state.modes[state.band] !== "ADSB") chooseMode("ADSB:");     // (a 1090 MHz recording: ADS-B)
    setStatus(`Playing ${name}: ${(f / 1e6).toFixed(3)} MHz, ${(rate / 1e6).toFixed(3)} MS/s, ${(rd.n / rate).toFixed(1)} s${tsIq.play.loop ? ", looping" : ""}. Stop it on the Recorder page`);
    return { ok: true };
  } catch (e) { console.warn("TS playback:", e); tsIq.play = null; return { ok: false, why: "Couldn't play it: " + (e && e.message || e) }; }
  finally { tsIq.busy = false; }
}
async function tsIqPlayStop() {
  if (!tsIq.play) return;
  tsIq.play = null; await tsIqSwap(null);
  setStatus("Playback stopped. Power on to use the stick again");
}

window.TS = Object.assign(window.TS || {}, {
  iq: {
    start: tsIqStart, stop: tsIqStop, play: tsIqPlay, playStop: tsIqPlayStop, parseName: TS_IQ.parseName, fileName: TS_IQ.fileName, LABEL: TS_IQ.LABEL,
    canSaveToFile: () => typeof window.showSaveFilePicker === "function",
    status: () => {
      const r = tsIq.rec, p = tsIq.play;
      return { running, f: hwCenter ?? curFreq(), rate: radio && running ? radio.getSampleRate() : 0, demo: !!window.__sdrDemo,
        rec: r ? { name: r.name, secs: r.n / (r.rate || 1), bytes: r.bytes, limit: r.limit / (r.rate || 1), file: !!r.w, fmt: r.fmt, waiting: !r.n } : null,
        play: p ? { name: p.name, f: p.f, rate: p.rate, pos: (p.pos % p.rd.n) / p.rate, secs: p.secs, loop: p.loop, ended: !!p.ended } : null,
        recs: tsIq.recs.map(e => ({ name: e.name, f: e.f, rate: e.rate, fmt: e.fmt, bytes: e.bytes, secs: e.secs, file: e.file, url: e.url || null })) };
    },
    recording: k => tsIq.recs[k] || null,
    setLoop: v => { if (tsIq.play) tsIq.play.loop = !!v; },
  },
});

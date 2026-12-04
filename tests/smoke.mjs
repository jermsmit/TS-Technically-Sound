// SPDX-License-Identifier: GPL-3.0-or-later
// Browser smoke test: dist/index.html in headless Chrome. Checks the page loads without errors; in demo mode, that
// ADS-B, AIS and APRS put things on the Map, that a recording of the demo's ADS-B decodes again when played back, and
// that the radio goes back to its own source afterwards; without demo mode or a stick, that a .cu8 file chosen in the
// Recorder page plays and decodes. Run: node tests/smoke.mjs [--shots dir]
// (needs Playwright: npm install && npx playwright install chromium; TS_URL=http://... tests a served copy)
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const base = process.env.TS_URL ? process.env.TS_URL.replace(/\/?$/, "/") : new URL("../dist/index.html", import.meta.url).href;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
let fail = 0; const ok = (c, name, extra = "") => { console.log((c ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!c) fail++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" || /Content Security Policy|Refused to/i.test(m.text())) errors.push("console: " + m.text()); });
  await page.goto(base + query); await page.waitForTimeout(2500);
  return { page, errors };
}
const shot = async (page, n) => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };

// ---------------------------------------------------------------- demo mode
{ const { page, errors } = await open("?demo");
  ok(await page.title() === "TS · Technically Sound", "title");
  ok(await page.locator("#tsNav").isVisible(), "the page rail is there");
  await shot(page, "1-radio-off");
  await page.click("#powerBtn"); await page.waitForTimeout(2500);
  const demo = async label => { await page.locator(".demoitem", { hasText: label }).click(); };
  await demo("1090 MHz ADS-B"); await page.waitForTimeout(8000);
  const a = await page.evaluate(() => ({ s: window.TS.adsb.status(), list: window.TS.adsb.list().map(x => ({ call: x.call, lat: x.lat, lon: x.lon })) }));
  ok(a.s.on && Math.abs(a.s.rate - 2.4e6) < 1, "ADS-B on, at 2.4 MS/s", JSON.stringify(a.s));
  const pos = a.list.filter(x => x.lat !== undefined && x.lat > 39.5 && x.lat < 41.8 && x.lon > -75.8 && x.lon < -72.8);
  ok(pos.length >= 5, `aircraft around New York: ${pos.length} of 6`);
  await shot(page, "2-radio-adsb");
  await demo("161.975 MHz AIS"); await page.waitForTimeout(13000);
  await demo("144.800 MHz APRS"); await page.waitForTimeout(11000);
  const st = await page.evaluate(() => window.TS.map.status());
  ok(st.adsb >= 5 && st.ships >= 3 && st.aprs >= 1, `the map keeps all three: ${st.adsb} aircraft, ${st.ships} ships, ${st.aprs} APRS`);
  await page.click('.ts-navbtn[data-go="map"]'); await page.waitForTimeout(1500);
  ok(await page.locator("#tsPage-map").isVisible(), "the Map page opens");
  ok(await page.locator("#tsMapRows tr").count() >= 9, "its list has aircraft, ships and APRS", String(await page.locator("#tsMapRows tr").count()));
  await shot(page, "3-map");
  await page.locator("#tsMapRows tr.k-sea").first().click(); await page.waitForTimeout(500);
  ok(await page.locator("#tsMapCard").isVisible() && (await page.locator("#tsMapCard").innerText()).includes("MMSI"), "clicking a ship shows its card");
  await shot(page, "4-map-ship");
  await page.click('[data-layer="sea"]'); await page.waitForTimeout(900);
  ok(await page.locator("#tsMapRows tr.k-sea").count() === 0, "the Ships layer hides them");
  await page.click('[data-layer="sea"]');
  // record the demo's ADS-B, then play it back
  await page.click('.ts-navbtn[data-go="radio"]'); await demo("1090 MHz ADS-B"); await page.waitForTimeout(2000);
  await page.click('.ts-navbtn[data-go="record"]'); await page.waitForTimeout(500);
  await page.selectOption("#tsRecLen", "10"); await page.selectOption("#tsRecFmt", "cu8");
  if (await page.locator("#tsRecFile").isChecked()) await page.uncheck("#tsRecFile");
  await page.click("#tsRecGo"); await page.waitForTimeout(5500);
  await shot(page, "5-recording");
  await page.click("#tsRecStop"); await page.waitForTimeout(800);
  const rec = await page.evaluate(() => window.TS.iq.status().recs);
  ok(rec.length === 1 && rec[0].secs > 4 && Math.abs(rec[0].bytes / rec[0].secs - 4.8e6) < 0.1e6 && rec[0].f === 1090e6, "a 5 s recording of 1090 MHz at 2.4 MS/s (4.8 MB a second)", JSON.stringify(rec[0]));
  await page.evaluate(() => window.TS.map.clear());
  await page.locator("#tsRecRows button", { hasText: "Play" }).first().click();
  await page.waitForTimeout(9000);
  const pb = await page.evaluate(() => ({ iq: window.TS.iq.status(), map: window.TS.map.status() }));
  ok(pb.iq.play && pb.map.playing && pb.map.mode === "ADSB", "the recording plays, in ADS-B mode", JSON.stringify(pb.iq.play));
  ok(pb.map.adsb >= 5, `aircraft decoded again from the recording: ${pb.map.adsb}`);
  await shot(page, "6-playing");
  await page.click("#tsPlayStop"); await page.waitForTimeout(1500);
  const after = await page.evaluate(() => ({ s: window.TS.iq.status(), prov: !!window.__sdrTestProvider }));
  ok(!after.s.play && !after.s.running && after.prov, "stopping playback switches off and gives the demo stick back");
  await page.click('.ts-navbtn[data-go="radio"]'); await page.click("#powerBtn"); await page.waitForTimeout(2500);
  ok((await page.evaluate(() => window.TS.iq.status())).running, "...which powers on again");
  for (const [go, id] of [["roadmap", "#tsPage-roadmap"], ["about", "#tsPage-about"]]) { await page.click(`.ts-navbtn[data-go="${go}"]:not(.soon)`); await page.waitForTimeout(400); ok(await page.locator(id).isVisible(), `the ${go} page opens`); await shot(page, "7-" + go); }
  await page.click('.ts-navbtn[data-go="radio"]'); await page.click('.ts-navbtn[data-go="help"]'); await page.waitForTimeout(600);
  ok((await page.locator("#helpDlg").innerText()).includes("New in TS 1.1"), "Help has TS's section");
  const real = errors.filter(e => !/AudioContext|autoplay|user gesture/i.test(e));
  ok(real.length === 0, "no errors in the console (demo)", real.slice(0, 5).join(" | "));
  await page.close(); }

// ---------------------------------------------------------------- no demo, no stick: a .cu8 file played from the Recorder page
{ const src = readFileSync(fileURLToPath(new URL("../src/ts/adsb-core.js", import.meta.url)), "utf8") + readFileSync(fileURLToPath(new URL("../src/ts/iq-core.js", import.meta.url)), "utf8");
  const { A, Q } = (0, eval)(`(() => { ${src}; return { A: TS_ADSB, Q: TS_IQ }; })()`);
  const rate = 2.4e6, n = Math.round(rate * 3), I = new Float32Array(n), Qd = new Float32Array(n);
  let x = 7; const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  for (let k = 0; k < n; k++) { I[k] = 0.01 * (rnd() - 0.5); Qd[k] = 0.01 * (rnd() - 0.5); }
  const planes = [[0xa12345, "TSFILE1", 40.70, -74.00], [0xa23456, "TSFILE2", 40.90, -74.30]];
  for (let t = 0.01, m = 0; t < 2.9; t += 0.05, m++) for (const [icao, call, la, lo] of planes) {
    const b = m % 10 === 0 ? A.encodeIdent(icao, call) : A.encodePos(icao, la + m * 1e-4, lo, 12000, m & 1);
    const t0 = (t + (icao & 7) * 0.003) * rate;
    for (const [p, q] of A.pulses(b)) for (let k = Math.floor(t0 + p * 2.4); k < Math.ceil(t0 + q * 2.4); k++) { const c = Math.min(k + 1, t0 + q * 2.4) - Math.max(k, t0 + p * 2.4); if (c > 0) I[k] += 0.08 * c; }
  }
  const dir = mkdtempSync(join(tmpdir(), "ts-")), file = join(dir, "test_1090.000M_2400k.cu8"); writeFileSync(file, Q.toCu8(I, Qd));
  const { page, errors } = await open("#record");
  await page.waitForTimeout(500);
  ok(await page.locator("#tsPage-record").isVisible(), "the Recorder page opens from its address (#record)");
  await page.setInputFiles("#tsPlayFile", file); await page.waitForTimeout(300);
  ok(await page.inputValue("#tsPlayF") === "1090" && await page.inputValue("#tsPlayRate") === "2400", "the file's name fills in 1090 MHz and 2400 kS/s");
  await page.click("#tsPlayGo"); await page.waitForTimeout(6000);
  const r = await page.evaluate(() => ({ iq: window.TS.iq.status(), list: window.TS.adsb.list().map(a => a.call) }));
  ok(r.iq.play && r.list.includes("TSFILE1") && r.list.includes("TSFILE2"), "playing it with no stick decodes its two aircraft", JSON.stringify(r.list));
  await shot(page, "8-file-playing");
  await page.click("#tsPlayStop"); await page.waitForTimeout(1000);
  ok(!(await page.evaluate(() => !!window.__sdrTestProvider)), "stopping gives the real stick back (no simulated source left)");
  const real = errors.filter(e => !/AudioContext|autoplay|user gesture/i.test(e));
  ok(real.length === 0, "no errors in the console (file playback)", real.slice(0, 5).join(" | "));
  await page.close(); }

await browser.close();
console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);

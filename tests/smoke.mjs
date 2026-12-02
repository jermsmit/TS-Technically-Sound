// SPDX-License-Identifier: GPL-3.0-or-later
// Browser smoke test: dist/index.html in demo mode, in headless Chrome. Checks the page loads without errors, the
// radio powers on, the ADS-B demo station decodes aircraft with positions, and the TS pages open.
// Run: node tests/smoke.mjs [--shots dir]   (needs Playwright: npm i -D playwright && npx playwright install chromium)
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const url = process.env.TS_URL ? process.env.TS_URL.replace(/\/?$/, "/") + "?demo" : new URL("../dist/index.html?demo", import.meta.url).href;   // (TS_URL: test a served copy, with its headers)
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on("pageerror", e => errors.push("pageerror: " + e.message));
page.on("console", m => { if (m.type() === "error" || /Content Security Policy|Refused to/i.test(m.text())) errors.push("console: " + m.text()); });
let fail = 0; const ok = (c, name, extra = "") => { console.log((c ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!c) fail++; };

await page.goto(url);
await page.waitForTimeout(2500);                                   // (the splash)
ok(await page.title() === "TS · Technically Sound", "title", await page.title());
ok(await page.locator("#tsNav").isVisible(), "the page rail is there");
if (shots) await page.screenshot({ path: `${shots}/1-radio-off.png` });
await page.click("#powerBtn");
await page.waitForTimeout(2500);
const st0 = await page.evaluate(() => window.TS?.adsb?.status());
ok(st0 && st0.running, "the demo radio powers on", JSON.stringify(st0));
// the ADS-B demo station
const btn = page.locator(".demoitem", { hasText: "1090 MHz ADS-B" });
await btn.scrollIntoViewIfNeeded().catch(() => {});
await btn.click().catch(e => errors.push("click: " + e.message));
await page.waitForTimeout(9000);
const st = await page.evaluate(() => ({ s: window.TS.adsb.status(), list: window.TS.adsb.list().map(a => ({ hex: a.hex, call: a.call, lat: a.lat, lon: a.lon, alt: a.alt, gs: a.gs })) }));
ok(st.s.on, "ADS-B mode is on", JSON.stringify(st.s));
ok(Math.abs(st.s.rate - 2.4e6) < 1, "the stick runs at 2.4 MS/s", String(st.s.rate));
const withPos = st.list.filter(a => a.lat !== undefined && a.call);
ok(withPos.length >= 5, `aircraft with positions and flight numbers: ${withPos.length} of 6`, JSON.stringify(st.list.slice(0, 6)));
ok(withPos.every(a => a.lat > 39.5 && a.lat < 41.8 && a.lon > -75.8 && a.lon < -72.8), "their positions are around New York");
if (shots) await page.screenshot({ path: `${shots}/2-radio-adsb.png` });
await page.click('.ts-navbtn[data-go="aircraft"]');
await page.waitForTimeout(1800);
ok(await page.locator("#tsPage-aircraft").isVisible(), "the Aircraft page opens");
ok(await page.locator("#tsAcRows tr").count() >= 5, "its table lists them");
if (shots) await page.screenshot({ path: `${shots}/3-aircraft.png` });
await page.locator("#tsAcRows tr").first().click();
await page.waitForTimeout(600);
ok(await page.locator("#tsAcCard").isVisible(), "clicking one shows its card");
if (shots) await page.screenshot({ path: `${shots}/4-aircraft-selected.png` });
await page.click('.ts-navbtn[data-go="roadmap"]:not(.soon)'); await page.waitForTimeout(400);
ok(await page.locator("#tsPage-roadmap").isVisible(), "the Roadmap page opens");
if (shots) await page.screenshot({ path: `${shots}/5-roadmap.png` });
await page.click('.ts-navbtn[data-go="about"]'); await page.waitForTimeout(400);
ok(await page.locator("#tsPage-about").isVisible(), "the About page opens");
if (shots) await page.screenshot({ path: `${shots}/6-about.png` });
await page.click('.ts-navbtn[data-go="radio"]'); await page.waitForTimeout(300);
await page.click('.ts-navbtn[data-go="help"]'); await page.waitForTimeout(600);
ok(await page.locator("#helpDlg").isVisible(), "Help opens OFFgrid-SDR's help panel, with TS's section");
ok((await page.locator("#helpDlg").innerText()).includes("New in TS"), "...which has TS's section");
if (shots) await page.screenshot({ path: `${shots}/7-help.png` });
const real = errors.filter(e => !/AudioContext|autoplay|user gesture/i.test(e));
ok(real.length === 0, "no errors in the console", real.slice(0, 5).join(" | "));
await browser.close();
console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);

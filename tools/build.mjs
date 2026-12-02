#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// TS build: upstream OFFgrid-SDR (untouched, in upstream/offgrid-sdr) + TS's patches and files -> dist/index.html
//
//   node tools/build.mjs            build dist/index.html (and dist/SHA256SUMS, docs/PATCHES.md)
//   node tools/build.mjs --check    build in memory only, and fail if dist/ or docs/PATCHES.md are out of date
//
// No dependencies: Node 18 or later. Steps, in order:
//   1. read upstream/offgrid-sdr/index.html and check it is the release named in ts.config.json (sha256)
//   2. rebrand: "OFFgrid-SDR" -> "TS" in what the user sees (see tools/rebrand.mjs for exactly where)
//   3. apply patches/offgrid.mjs: each one an exact piece of text that must be found the stated number of times
//   4. paste in TS's own files (@@include:path@@) and settings ({{TS_VERSION}} and the like)
//   5. write dist/index.html, its checksum, and docs/PATCHES.md (the list of changes the GPL asks a modified copy to carry)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rebrand } from "./rebrand.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const rd = p => readFileSync(join(ROOT, p), "utf8");
const sha = s => createHash("sha256").update(s).digest("hex");
const check = process.argv.includes("--check");
const die = m => { console.error("build: " + m); process.exit(1); };

const cfg = JSON.parse(rd("ts.config.json"));
const date = cfg.date;

// 1. upstream
let html = rd("upstream/offgrid-sdr/index.html");
if (sha(html) !== cfg.upstream.sha256) die(`upstream/offgrid-sdr/index.html isn't OFFgrid-SDR ${cfg.upstream.version} (sha256 ${sha(html)}). If you've dropped in a new release, update upstream.version/date/sha256 in ts.config.json and check that every patch still applies.`);

// 2. rebrand
const rb = rebrand(html); html = rb.html;

// 3. patches
const { default: patches } = await import(new URL("../patches/offgrid.mjs", import.meta.url));
const ids = new Set();
for (const p of patches) {
  if (ids.has(p.id)) die(`two patches are called ${p.id}`); ids.add(p.id);
  const want = p.count ?? 1, have = html.split(p.find).length - 1;
  if (have !== want) die(`patch "${p.id}": expected to find its text ${want} time(s), found it ${have}. Upstream changed? Text: ${JSON.stringify(p.find.slice(0, 120))}`);
  html = html.split(p.find).join(p.replace);
}

// 4. includes and settings
const tokens = { TS_NAME: cfg.name, TS_FULLNAME: cfg.fullName, TS_VERSION: cfg.version, TS_DATE: date, TS_AUTHOR: cfg.author, TS_REPO: cfg.repo, TS_BRANCH: cfg.branch,
  TS_UPDATE_URL: `https://raw.githubusercontent.com/${cfg.repo}/${cfg.branch}/dist/index.html`, TS_REPO_URL: `https://github.com/${cfg.repo}`,
  TS_ICON_B64: Buffer.from(rd("src/ts/icon.svg").trim()).toString("base64"),
  UP_NAME: cfg.upstream.name, UP_VERSION: cfg.upstream.version, UP_DATE: cfg.upstream.date, UP_REPO_URL: `https://github.com/${cfg.upstream.repo}` };
const fill = s => s.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => k in tokens ? tokens[k] : die(`unknown setting {{${k}}}`));
for (let pass = 0; pass < 4 && html.includes("@@include:"); pass++)
  html = html.replace(/@@include:([A-Za-z0-9_./-]+)@@/g, (m, p) => { if (!existsSync(join(ROOT, p))) die(`include not found: ${p}`); return rd(p).replace(/^﻿/, ""); });
if (html.includes("@@include:")) die("includes nested too deeply");
html = fill(html);

// 5. out
const notes = ["# Changes TS makes to OFFgrid-SDR", "",
  `TS ${cfg.version} is a modified version of [OFFgrid-SDR](${tokens.UP_REPO_URL}) ${cfg.upstream.version} (${cfg.upstream.date}), under the GNU GPL version 3 or later.`,
  "The upstream file is kept unchanged in `upstream/offgrid-sdr/index.html`; `tools/build.mjs` makes TS from it with the changes below.",
  "This file is written by the build: edit `patches/offgrid.mjs` or `tools/rebrand.mjs` instead.", "",
  "## Rebrand", "", `- ${rb.count} user-visible mentions of "OFFgrid-SDR" become "TS" (${rb.where}). OFFgrid-SDR's own release history and credits in the help panel keep its name, and its copyright and licence notices are untouched.`, "",
  "## Patches", "", ...patches.map(p => `- **${p.id}**: ${p.why}`), "",
  "## TS's own files, pasted in by the build", "", ...[...new Set(patches.flatMap(p => [...p.replace.matchAll(/@@include:([^@]+)@@/g)].map(m => m[1])))].map(f => `- \`${f}\``), ""].join("\n");
const sums = `${sha(html)}  index.html\n`;
if (check) {
  const same = (p, s) => existsSync(join(ROOT, p)) && rd(p) === s;
  if (!same("dist/index.html", html) || !same("dist/SHA256SUMS", sums) || !same("docs/PATCHES.md", notes)) die("dist/ or docs/PATCHES.md is out of date: run `node tools/build.mjs` and commit the result");
  console.log("build --check: dist/ is up to date");
} else {
  mkdirSync(join(ROOT, "dist"), { recursive: true }); mkdirSync(join(ROOT, "docs"), { recursive: true });
  writeFileSync(join(ROOT, "dist/index.html"), html); writeFileSync(join(ROOT, "dist/SHA256SUMS"), sums); writeFileSync(join(ROOT, "docs/PATCHES.md"), notes);
  console.log(`build: dist/index.html, ${(html.length / 1048576).toFixed(2)} MB, sha256 ${sha(html).slice(0, 16)}…  (${rb.count} renames, ${patches.length} patches)`);
}

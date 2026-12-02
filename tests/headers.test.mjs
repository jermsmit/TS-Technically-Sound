// SPDX-License-Identifier: GPL-3.0-or-later
// docker/nginx.conf must send exactly the headers in docker/headers.json (which tools/serve.mjs sends too).
// Run: node tests/headers.test.mjs
import { readFileSync } from "node:fs";
const H = JSON.parse(readFileSync(new URL("../docker/headers.json", import.meta.url), "utf8")); delete H._comment;
const conf = readFileSync(new URL("../docker/nginx.conf", import.meta.url), "utf8");
const got = Object.fromEntries([...conf.matchAll(/add_header\s+([A-Za-z-]+)\s+"([^"]*)"\s+always;/g)].map(m => [m[1], m[2]]));
let bad = 0;
for (const [k, v] of Object.entries(H)) if (got[k] !== v) { bad++; console.log(`FAIL ${k}: nginx.conf has ${JSON.stringify(got[k])}`); }
console.log(bad ? `${bad} header(s) differ` : `headers: nginx.conf matches headers.json (${Object.keys(H).length})`);
process.exit(bad ? 1 : 0);

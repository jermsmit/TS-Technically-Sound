#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// A small static server for TS, with the same security headers as the Docker image. No dependencies.
//   node tools/serve.mjs                 http://localhost:8080 (this computer only)
//   node tools/serve.mjs --port 9000
//   node tools/serve.mjs --host 0.0.0.0  other devices on your network too (they need HTTPS for USB: see docs/docker.md)
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = Number(arg("--port", process.env.PORT || 8080)), host = arg("--host", "127.0.0.1");
const H = JSON.parse(readFileSync(join(ROOT, "docker/headers.json"), "utf8")); delete H._comment;
const TYPES = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".md": "text/markdown; charset=utf-8" };
// what's served: the page, its checksum, and the licences (the GPL asks for them to go with it)
const SERVE = { "/": "dist/index.html", "/index.html": "dist/index.html", "/SHA256SUMS": "dist/SHA256SUMS", "/LICENSE": "LICENSE" };

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/healthz") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("ok\n"); }
  let file = SERVE[path];
  if (!file && path.startsWith("/licenses/")) { const rel = normalize(path).replace(/^([/\\])+/, ""); if (!rel.includes("..")) file = join("upstream/offgrid-sdr", rel); }
  const full = file && join(ROOT, file);
  if (!full || !existsSync(full) || !statSync(full).isFile()) { res.writeHead(404, { "Content-Type": "text/plain", ...H }); return res.end("Not found\n"); }
  res.writeHead(200, { "Content-Type": TYPES[extname(full)] || "application/octet-stream", "Cache-Control": "no-cache", ...H });
  res.end(req.method === "HEAD" ? undefined : readFileSync(full));
}).listen(port, host, () => console.log(`TS at http://${host === "0.0.0.0" ? "localhost" : host}:${port}/  (Ctrl+C to stop)`));

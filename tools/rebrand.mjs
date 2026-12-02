// SPDX-License-Identifier: GPL-3.0-or-later
// The rebrand step of the TS build: "OFFgrid-SDR" -> "TS" where the user sees the program's name.
//
// Where it renames:
//   - the page's markup (outside HTML comments), and the code in its <script> and <script type="module"> blocks
//     (strings and comments alike: in this fork they describe TS)
// Where it doesn't:
//   - the <head> (its licence comments; the title and version lines are TS patches)
//   - the embedded libraries and demo data (<script type="text/plain">, and any <script> that opens with a licence
//     header, such as lamejs and webrtlsdr): used as they came
//   - the help panel's release history ("New in 3.1" down to the keyboard shortcuts) and its credits ("With thanks
//     to" to the end of the panel): those are OFFgrid-SDR's own history and acknowledgements
//   - a string that is exactly "OFFgrid-SDR": that's the settings-backup format's name, kept so TS and OFFgrid-SDR
//     can read each other's backups
//   - any line carrying a copyright, licence or SPDX notice
// Internal names (localStorage keys like "offgrid-drmslide:", the "offgrid-sdr-receiving" lock) are lower case and
// left alone, so settings carry over.
const NAMES = [["OFFgrid-SDR", "TS"], ["OFFGRID-SDR", "TS"]];
const KEEP_LINE = /copyright|licen[cs]e|spdx/i;

const ALWAYS_KEEP = ["diddy-boy/OFFgrid-SDR"];                 // (links to the original project stay links to it)
function renameIn(text, protect = []) {
  let n = 0; protect = [...ALWAYS_KEEP, ...protect];
  const out = text.split("\n").map(line => {
    if (KEEP_LINE.test(line)) return line;
    let l = line;
    for (const p of protect) l = l.split(p).join("\u0000" + protect.indexOf(p) + "\u0000");
    for (const [a, b] of NAMES) { const parts = l.split(a); n += parts.length - 1; l = parts.join(b); }
    return l.replace(/\u0000(\d+)\u0000/g, (m, k) => protect[+k]);
  }).join("\n");
  return { text: out, n };
}

export function rebrand(html) {
  const bodyAt = html.indexOf("<body>"); if (bodyAt < 0) throw new Error("rebrand: no <body>");
  const head = html.slice(0, bodyAt); let body = html.slice(bodyAt), count = 0;
  // cut the body into markup and scripts
  const parts = []; let at = 0; const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/g; let m;
  while ((m = re.exec(body))) { parts.push({ kind: "markup", s: body.slice(at, m.index) }); parts.push({ kind: /type="text\/plain"/.test(m[1]) ? "data" : "code", open: `<script${m[1]}>`, s: m[2] }); at = m.index + m[0].length; }
  parts.push({ kind: "markup", s: body.slice(at) });
  const where = new Set();
  for (const p of parts) {
    if (p.kind === "data") continue;
    if (p.kind === "code" && /\(c\)|licen[cs]e|LGPL|Apache/i.test(p.s.slice(0, 400))) continue;   // (a bundled library, with its own header: as it came)
    if (p.kind === "code") { const r = renameIn(p.s, ['"OFFgrid-SDR"']); p.s = r.text; count += r.n; if (r.n) where.add("the code's messages"); continue; }
    // markup: skip comments and the help panel's history and credits
    const keep = [];
    const mark = (from, to) => { const a = p.s.indexOf(from); if (a < 0) return; const b = p.s.indexOf(to, a); if (b < 0) throw new Error(`rebrand: no end for ${from}`); keep.push([a, b]); };
    mark("<h3>New in 3.1</h3>", "<h3>Keyboard shortcuts</h3>");
    mark("<h3>With thanks to</h3>", "</dialog>");
    for (const c of p.s.matchAll(/<!--[\s\S]*?-->/g)) keep.push([c.index, c.index + c[0].length]);
    keep.sort((x, y) => x[0] - y[0]);
    let out = "", i = 0;
    for (const [a, b] of keep) { if (a < i) { i = Math.max(i, b); continue; } const r = renameIn(p.s.slice(i, a)); out += r.text + p.s.slice(a, b); count += r.n; i = b; }
    const r = renameIn(p.s.slice(i)); out += r.text; count += r.n;
    if (out !== p.s) where.add("the page's text");
    p.s = out;
  }
  body = parts.map(p => p.kind === "markup" ? p.s : `${p.open}${p.s}</script>`).join("");
  return { html: head + body, count, where: [...where].join(" and ") || "nowhere" };
}

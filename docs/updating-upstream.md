# Bringing in a new OFFgrid-SDR release

TS keeps OFFgrid-SDR's `index.html` **unchanged** in `upstream/offgrid-sdr/`, and makes TS from it at build time (rebrand, then the patches in `patches/offgrid.mjs`, then TS's own files). So a new OFFgrid-SDR release can be taken in without redoing TS's changes by hand.

1. Download the new release's `index.html` (and its `licenses` folder) from https://github.com/diddy-boy/OFFgrid-SDR, and put them in `upstream/offgrid-sdr/` in place of the old ones. Update `upstream/offgrid-sdr/README.md` and `SDRconnect.md` too.
2. In `ts.config.json`, set `upstream.version`, `upstream.date` and `upstream.sha256`:
   ```sh
   sha256sum upstream/offgrid-sdr/index.html        # Linux
   ```
3. Build:
   ```sh
   node tools/build.mjs
   ```
   If a patch's text has changed upstream, the build stops and names the patch, for example:
   `patch "adsb-feed": expected to find its text 1 time(s), found it 0`.
   Open `upstream/offgrid-sdr/index.html`, find the new form of that line, and update the patch's `find` (and `replace`) in `patches/offgrid.mjs`.
4. Test:
   ```sh
   npm test                 # decoder and headers
   npm run smoke            # the page in headless Chrome, demo mode (npm install first)
   ```
   Then try it yourself with a stick, and in demo mode.
5. Bump TS's own `version` and `date` in `ts.config.json`, add a line to `CHANGES.md`, rebuild, and commit.

`docs/PATCHES.md` is rewritten by every build: it's the list of TS's changes that the GPL asks a modified version to carry.

# Upstream: OFFgrid-SDR

`offgrid-sdr/` holds **OFFgrid-SDR 3.1 (2026-11-29)** by diddy-boy, exactly as released at https://github.com/diddy-boy/OFFgrid-SDR, under the GNU GPL version 3 or later: its `index.html`, its `licenses` folder (licence texts, and the sources and build scripts of the decoders built in), its README, SDRconnect guide and icon. Its screenshots are left out to keep the repository small.

Don't edit these files: TS is built from them by `tools/build.mjs`, which checks `index.html`'s SHA-256 against `ts.config.json`. To take in a new release, see `docs/updating-upstream.md`.

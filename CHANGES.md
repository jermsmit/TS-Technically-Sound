# Changes

## TS 1.1.0 (2026-12-02)

- **Recorder:** the stick's raw samples (IQ) to a file, 10 s to unlimited, in .cu8 (rtl_sdr, rtl_433, SDR++) or 16-bit WAV (SDR#, SDR++, HDSDR). Straight to disk as it records in Chrome and Edge (File System Access), or in memory up to 500 MB to download. Names carry the frequency and rate in the forms other programs read.
- **Playback:** .cu8, .cs8, .cs16, .cf32 and WAV recordings played through the radio as if they were the stick, using the library's simulated device; rate and centre held at the recording's while it plays. Frequency and rate read from TS's, rtl_433's, SDR#'s, SDR++'s and GQRX's file names. Works with no stick, in any browser. A 1090 MHz recording switches to ADS-B.
- **Map page** (replaces the Aircraft page): aircraft (ADS-B), ships and coast stations (AIS) and APRS stations, with layers, Listen buttons for each, a details card with an online lookup, and a combined list. With no location set, it centres on the biggest group of what's been heard.
- **Fix:** ADS-B can be chosen under More from any band; in 1.0 it was greyed out on the FM band.
- **Tests:** recording formats (`tests/iq.test.mjs`); the browser test now records the demo's ADS-B and decodes it again on playback, and plays a synthetic .cu8 file with no stick.

## TS 1.0.0 (2026-12-02), based on OFFgrid-SDR 3.1

The first release of TS (Technically Sound), a fork of OFFgrid-SDR 3.1.

- **ADS-B (1090 MHz):** a new mode, with the stick at 2.4 MS/s and tuned exactly to 1090 MHz. Flight numbers, positions (global CPR pairs, then local), barometric and GNSS altitudes, ground speed and track, airspeed and heading, climb rate, and squawks (7500/7600/7700 flagged). CRC-checked, with single-bit repair. A list in the radio's decoder box, and the Aircraft page: an offline scope with range rings in km and nautical miles, trails, altitude colours, zoom and selection. AUTO recognises 1090 MHz. Demo station: six aircraft circling Newark and JFK.
- **TS look:** navy, cyan and orange, built on OFFgrid-SDR's design tokens. "TS cyan" is the default display colour; OFFgrid-SDR's amber is still in Settings → Display.
- **Rail of pages:** Radio, Aircraft, Logbook, coming features, Roadmap, Help, Settings, About.
- **Identity:** TS name, icon, splash, help section, About page. OFFgrid-SDR's release history and credits keep its name; settings backups stay compatible both ways; Check for updates reads TS's repository.
- **Build:** OFFgrid-SDR kept unchanged in `upstream/`, with TS made from it by a dependency-free build. `docs/PATCHES.md` lists every change.
- **Docker:** unprivileged nginx, read-only, with a Content Security Policy and other security headers; Compose with an optional Caddy HTTPS profile; multi-architecture images with SBOM and provenance on release tags.
- **Tests:** ADS-B decoder (published vectors, CPR round trips, synthetic signals at three sample rates), header consistency, and a browser smoke test in demo mode.

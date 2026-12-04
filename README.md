<p align="center"><img src="assets/ts-icon.svg" width="120" alt="TS"></p>

<h1 align="center">TS · Technically Sound</h1>
<p align="center"><b>A receive-only radio receiver in a web page.</b><br>Plug an RTL-SDR into your computer, open TS in Chrome or Edge, and listen. No install, no account, no internet.<br>By Jermal Smith (<a href="https://www.linkedin.com/in/jermsmit/">Technically Smith</a>) · a fork of <a href="https://github.com/diddy-boy/OFFgrid-SDR">OFFgrid-SDR</a></p>

![TS: the Map page, with aircraft (ADS-B), ships (AIS) and APRS](docs/screenshots/map.png)

TS is [OFFgrid-SDR](https://github.com/diddy-boy/OFFgrid-SDR), the single-file browser receiver, restyled in the Technically Smith look and growing toward a full radio workspace. Everything OFFgrid-SDR does is still here: long, medium and short wave, FM with RDS, airband, VHF/UHF, DAB+, DRM, AIS, APRS, ACARS, VDL2, FT8/FT4, WSPR, SSTV, weather fax, NAVTEX, RTTY, Morse and more. TS adds:

- **Aircraft (ADS-B, 1090 MHz):** flight numbers, positions, heights, speeds, tracks, climb rates and squawks, on an offline scope centred on you, with trails. Written for TS and tested against published example messages ([docs/adsb.md](docs/adsb.md)).
- **Map:** aircraft, ships and coast stations (AIS) and APRS stations together, with layers, Listen buttons that tune the stick to each, and details for whatever you click.
- **Recorder and playback:** the stick's raw samples to a file (.cu8 or WAV, readable by rtl_433, SDR#, SDR++ and others), and any recording played back as if it were the stick: waterfall, sound and decoders, with no stick needed ([docs/recording.md](docs/recording.md)).
- **The TS look:** navy, cyan and orange, with a rail of pages down the left (Radio, Map, Record, Logbook, what's coming, Roadmap, Help, Settings, About).
- **Docker:** an unprivileged nginx image with a Content Security Policy, and an HTTPS option for other devices on your network ([docs/docker.md](docs/docker.md)).
- **Receive-only, private by design:** no transmit code at all, and nothing is sent anywhere. The only network requests are ones you make.

## Quick start

**One file.** `dist/index.html` is all of TS. Download it, open it in **Google Chrome** or **Microsoft Edge** (or another Chromium browser), plug in the stick, press **Power on** and choose it.

- **Linux (Ubuntu, Fedora):** a one-time udev rule and driver blacklist: [docs/linux-setup.md](docs/linux-setup.md).
- **Windows:** run [Zadig](https://zadig.akeo.ie), choose *Options → List All Devices*, pick *Bulk-In, Interface (Interface 0)*, choose **WinUSB** and **Replace Driver**.
- **macOS, ChromeOS:** nothing to set up.
- **No stick?** Open `dist/index.html?demo`: simulated stations for every feature, including six aircraft on 1090 MHz. Or play a recording (Recorder page).

Works with the **RTL-SDR Blog V3 and V4** (and other R820T/R820T2/R828D sticks), and with an SDRplay RSP through SDRconnect.

**Docker:**

```sh
docker compose up -d        # -> http://localhost:8080
```

For other devices on your network, see [docs/docker.md](docs/docker.md): WebUSB needs HTTPS anywhere but localhost, and Tailscale or the included Caddy profile provides it.

## Screenshots

| The radio, with the ADS-B list | The Recorder |
|---|---|
| ![Radio](docs/screenshots/radio-adsb.png) | ![Recorder](docs/screenshots/recorder.png) |

## Roadmap

Receive-only, in this order: **Meshtastic (LoRa)** on 906.875 MHz, **433/915 MHz sensors**, **POCSAG pagers** (with a privacy mode on by default), **RS41 weather balloons**, then **logbook (ADIF), propagation and satellites**. Also planned: a presenter mode (large type, sensitive text blurred), an offline map, and a server-side stick bridge. The Roadmap page in the app has the details.

## How the repo works

TS keeps OFFgrid-SDR's release **unchanged** and builds TS from it, so new OFFgrid-SDR releases can be brought in ([docs/updating-upstream.md](docs/updating-upstream.md)).

```
upstream/offgrid-sdr/   OFFgrid-SDR 3.1 exactly as released (index.html, licences, its README)
patches/offgrid.mjs     each change TS makes to it: exact text found, what replaces it, and why
src/ts/                 TS's own code: ADS-B, recorder and playback, the Map, the shell (rail and pages), theme, icon
tools/build.mjs         upstream + rebrand + patches + src/ts  ->  dist/index.html   (no dependencies)
tools/rebrand.mjs       "OFFgrid-SDR" -> "TS" where users see it; OFFgrid-SDR's history and credits keep its name
tools/serve.mjs         a small server with the Docker image's security headers
dist/                   the built page and its SHA-256
docs/PATCHES.md         the list of changes, written by the build
tests/                  ADS-B and recording-format tests, header check, browser smoke test
docker/, Dockerfile, docker-compose.yml
```

```sh
node tools/build.mjs        # build dist/index.html (Node 18+; nothing to install)
npm test                    # ADS-B, recording-format and header tests
npm install && npm run smoke  # the page in headless Chrome, demo mode
npm run serve               # http://localhost:8080
```

Edit `src/ts/` or `patches/offgrid.mjs`, run the build, and commit `dist/` too: CI checks that `dist/` matches the source. Check for updates (in Help) reads `dist/index.html` from `jermsmit/TS-Technically-Sound`. If the repository has another name, change `repo` in `ts.config.json` and rebuild.

## Credits

TS stands on **[OFFgrid-SDR](https://github.com/diddy-boy/OFFgrid-SDR)** by diddy-boy: its receiver, decoders, demo and design are the heart of TS. Thank you. If OFFgrid-SDR is useful to you, its author has a [Buy Me a Coffee page](https://buymeacoffee.com/billynomates1974). OFFgrid-SDR in turn builds on Jacobo Tarrío's [webrtlsdr](https://github.com/jtarrio/webrtlsdr) and [signals](https://github.com/jtarrio/signals), FAAD2, libxaac, pl_mpeg, ft8_lib, RNNoise, lamejs and more: see [NOTICE.md](NOTICE.md) and the credits in the app's Help.

TS's ADS-B decoder follows ICAO Annex 10 and DO-260B as explained in Junzi Sun's *[The 1090 Megahertz Riddle](https://mode-s.org/1090mhz/)*, with dump1090's method as the model. No dump1090 code is used.

## Licence

GNU General Public License, version 3 or later ([LICENSE](LICENSE)), like OFFgrid-SDR. The parts it includes keep their own licences: [upstream/offgrid-sdr/licenses](upstream/offgrid-sdr/licenses). TS's changes to OFFgrid-SDR are listed in [docs/PATCHES.md](docs/PATCHES.md).

Listening is legal in most places, but some of what you hear is not yours to share. In the US, 47 U.S.C. 605 forbids divulging the contents of most non-broadcast communications you intercept.

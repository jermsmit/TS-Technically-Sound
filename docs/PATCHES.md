# Changes TS makes to OFFgrid-SDR

TS 1.1.0 is a modified version of [OFFgrid-SDR](https://github.com/diddy-boy/OFFgrid-SDR) 3.1 (2026-11-29), under the GNU GPL version 3 or later.
The upstream file is kept unchanged in `upstream/offgrid-sdr/index.html`; `tools/build.mjs` makes TS from it with the changes below.
This file is written by the build: edit `patches/offgrid.mjs` or `tools/rebrand.mjs` instead.

## Rebrand

- 101 user-visible mentions of "OFFgrid-SDR" become "TS" (the page's text and the code's messages). OFFgrid-SDR's own release history and credits in the help panel keep its name, and its copyright and licence notices are untouched.

## Patches

- **title**: The page's title, TS's version lines (OFFgrid-SDR's stay, as the version it's based on) and the TS icon.
- **favicon**: TS's icon in the browser tab.
- **theme-css**: TS's look (src/ts/theme.css), after OFFgrid-SDR's own styles so it can re-point their colour tokens.
- **version-read**: The version shown and compared is TS's (from its own meta lines).
- **date-read**: TS's release date.
- **version-text**: The help panel's version line names the OFFgrid-SDR release TS is based on.
- **update-url**: Check for updates looks at TS's repository, not OFFgrid-SDR's.
- **update-find**: ...and reads TS's version line there.
- **project-link**: The help panel links to TS's project page, and to OFFgrid-SDR's as the original.
- **help-title**: The help panel's title and tagline.
- **help-intro**: TS's own section at the top of the help panel (src/ts/help-intro.html), with OFFgrid-SDR's history kept below it under its own heading.
- **help-credits**: The credits add TS's own parts; OFFgrid-SDR's licence line stays and TS's is added beside it.
- **splash**: The welcome splash shows TS's icon and name.
- **splash-tag**: ...with the full name under it.
- **theme-default**: TS cyan is the default display colour; OFFgrid-SDR's amber stays as a choice.
- **theme-apply**: ...which the theme switcher knows about.
- **theme-select**: ...and the choice in Settings → Display.
- **theme-option**: ...with TS cyan at the top of the list.
- **shell-markup**: The rail of pages and the Aircraft, Roadmap and About pages (src/ts/shell.html), at the top of the page.
- **shell-script**: The shell's script (src/ts/shell.js), a plain script after everything else.
- **adsb-code**: TS's code inside the receiver, pasted in after the AIS decoder: the ADS-B decoder and its place in the radio (adsb-core.js, adsb-ui.js), the recorder and playback (iq-core.js, iq-ui.js) and the Map page's data and scope (map.js).
- **adsb-feed**: The stick's raw samples go to the ADS-B decoder (it does nothing unless the ADS-B mode is chosen) and to the recorder (nothing unless recording).
- **adsb-render**: The ADS-B box is drawn with the other decoders' boxes.
- **adsb-box**: The ADS-B box's markup (src/ts/adsb-box.html), beside AIS's.
- **adsb-mode**: ADS-B in the list of modes (under More).
- **adsb-key**: Choosing ADS-B away from 1090 MHz goes there first (as AIS does with its channel).
- **adsb-rate**: The stick runs at 2.4 MS/s for ADS-B: half-microsecond pulses need it.
- **adsb-centre**: For ADS-B the stick is tuned exactly to 1090 MHz, as for DAB: the signal is 2 MHz wide, and OFFgrid-SDR's usual offset (which keeps the stick's DC spike out of a narrow passband) would push part of it past the edge of the 2.4 MHz view. The decoder takes the DC out itself.
- **adsb-centre-keep**: ...and kept there (no 10 m parking or HF placing for it).
- **play-rate**: While a recording plays, the radio runs at the recording's rate.
- **play-centre**: ...and its centre stays at the recording's: tuning moves within the recording's span, as on a stick that can't retune.
- **adsb-anywhere**: ADS-B can be chosen from any band, the FM band included (choosing it goes to 1090 MHz), as AIS and APRS can.
- **adsb-sound**: What you hear in ADS-B mode: the pulses as AM (a buzz), like any receiver.
- **adsb-replay**: The waterfall's replay plays ADS-B as AM too.
- **adsb-auto**: AUTO recognises 1090 MHz as ADS-B.
- **adsb-lite**: ADS-B needs the full IQ stream, like AIS (SDRconnect's Lite mode pauses for it).
- **adsb-lite-full**: ...the same list, where Lite mode is switched.
- **adsb-demo-list**: A demo station for ADS-B: six aircraft circling Newark and JFK.
- **adsb-demo-station**: ...its transmitter in the demo stick.
- **adsb-demo-signal**: ...and its signal, made by the decoder's own encoder (adsb-ui.js).

## TS's own files, pasted in by the build

- `src/ts/theme.css`
- `src/ts/help-intro.html`
- `src/ts/shell.html`
- `src/ts/shell.js`
- `src/ts/adsb-core.js`
- `src/ts/adsb-ui.js`
- `src/ts/iq-core.js`
- `src/ts/iq-ui.js`
- `src/ts/map.js`
- `src/ts/adsb-box.html`

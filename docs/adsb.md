# ADS-B in TS

Aircraft broadcast **ADS-B** on 1090 MHz several times a second: their flight number, position, height, speed, track and climb rate. TS decodes it from the RTL-SDR's raw samples, in the browser.

## Using it

- **From the rail:** open **Map** and press **ADS-B** under Listen. TS powers on the stick, tunes to exactly 1090 MHz and runs it at **2.4 MS/s**.
- **From the radio:** choose **ADS-B** under **More** (from any band). Aircraft are listed bottom left; **Map** opens the Map page.
- **Set your location** (Settings → Location) to centre the scope on you and get distances and bearings.
- **Click** an aircraft, on the map or in the list, for its details and an online lookup link.
- **Zoom** with + / − or the mouse wheel; **Auto** fits the aircraft in view.

**Demo mode** (`index.html?demo`) has a "1090 MHz ADS-B" station: six aircraft circling Newark and JFK.

## Antenna

The stick's little telescopic antenna will hear aircraft overhead, but a 1090 MHz antenna does far better:

- A quarter-wave whip is **6.9 cm**, ideally over a ground plane (a metal plate, or four radials of the same length bent down 45°).
- Height and a clear sky view matter more than anything: an attic or high window beats a desk.
- Keep the USB cable short and the coax good: losses at 1090 MHz add up quickly.
- A 1090 MHz filter (such as the FlightAware or RTL-SDR Blog filters) helps near strong FM or cell transmitters.

Gain: start at automatic, then try a fixed gain a little below the maximum if strong nearby signals are overloading the stick.

## How it works

`src/ts/adsb-core.js` (no dependencies) does everything; `src/ts/adsb-ui.js` connects it to the radio.

1. **Demodulator:** the magnitude of each sample, the block's DC removed, summed into a running total so any stretch of time can be measured to a fraction of a sample. Each position is tested for the 8 µs preamble: four 0.5 µs pulses against the quiet gaps between them. A cheap whole-sample test first, then a finer one, at whole and half samples.
2. **Bits:** each bit is a 0.5 µs pulse in the first or second half of its microsecond. TS uses a matched filter that knows exactly how much of each sample a pulse covers, and subtracts what the previous bit's pulse spilled into the same samples. A few sub-sample phases are tried.
3. **Checking:** every DF17/18 message's 24-bit CRC must be zero. A single wrong bit is found from the CRC's syndrome and repaired. Replies without their own checksum (DF4/5/20/21) only count for aircraft already heard.
4. **Positions:** CPR pairs (an even and an odd message within 10 s) give a position anywhere in the world; after that, each message is decoded locally from the last fix. A jump of more than 50 km is ignored as a bad decode.

`tests/adsb.test.mjs` checks the decoder against the example messages in Junzi Sun's *The 1090 Megahertz Riddle*, round-trips the encoder used by the demo, and runs the demodulator on synthetic signals with noise at 2.0, 2.048 and 2.4 MS/s. At 2.4 MS/s it decodes 60 of 60 frames at 20 dB and 56 of 60 at 15 dB. It uses about 6% of one CPU core.

## Limits in 1.0

- **2.4 MS/s is the rate to use.** At 2.0 or 2.048 MS/s (an SDRplay RSP through SDRconnect) a 0.5 µs pulse is about one sample wide and smears into the gaps, so it works but catches fewer messages.
- Not decoded yet: surface (on the ground) positions, the old 100 ft "Gillham" altitude format, Mode A/C, and Comm-B (BDS) data.
- No multilateration (MLAT): that needs a network of receivers.
- The Map page has no map underneath (range rings and bearings only) so that it works offline. An offline map is on the roadmap.
- **Recordings:** a 1090 MHz recording (Recorder page) plays back through the decoder like the live stick, which is handy for testing an antenna or comparing gains later.

## Privacy

ADS-B is broadcast in the clear by design, for anyone to receive, and sites like ADS-B Exchange publish it worldwide. TS keeps what it hears in the browser's memory only, and forgets an aircraft five minutes after its last message.

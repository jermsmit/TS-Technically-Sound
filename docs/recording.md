# Recording and playback

The **Recorder** page (Record, in the left rail) saves the stick's raw samples (IQ) to a file, and plays recordings back as if they were the stick. Playback works with no stick, in any browser.

Use it to:
- Keep a signal to look at again: a burst of data, a weak station, a balloon passing over.
- Try decoders on real signals at home, or offline.
- **Help build TS's next decoders.** A minute of what your stick hears on a decoder's frequency is how a new decoder gets tested on real signals.

## Recording

1. Power on and tune to what you want. The recording covers the stick's whole view (2.4 MHz wide at 2.4 MS/s), centred where the stick is tuned. The Recorder page shows the centre and rate before you start.
2. Choose a **length**: 10 s, 30 s, 1 min, 5 min, or until you stop it.
3. Choose a **format**:
   - **.cu8**: what `rtl_sdr` writes; also read by rtl_433 (`rtl_433 -r file.cu8`), SDR++, inspectrum and GNU Radio. Half the size of WAV.
   - **WAV (16-bit)**: what SDR# and SDR++ record as "baseband"; opens in SDR#, SDR++ and HDSDR.
4. **Save straight to a file as it records** (Chrome and Edge on a computer) writes to disk as it goes, with no size limit but the disk's. You choose where the file goes when you start. Without it, the recording is held in memory, up to 500 MB (about 100 s at 2.4 MS/s in .cu8), and downloaded from "This session's recordings".

Sizes at 2.4 MS/s: **4.8 MB a second** in .cu8, 9.6 MB in WAV (about 290 MB a minute in .cu8).

Retuning stops a recording, because a recording keeps to one centre frequency and rate. Set the frequency first.

File names carry the frequency and rate, in the forms other programs read: `TS_20261202T045100Z_906.875M_2400k.cu8` (rtl_433's style) and `TS_20261202T045100Z_906875000Hz_2400k_IQ.wav` (SDR#'s and SDR++'s).

## Playback

1. **Play a recording:** choose the file. TS fills in the centre frequency and rate from its name where it can (its own names, rtl_433's `_433.92M_250k`, SDR#'s and SDR++'s `_1090000000Hz`, GQRX's `gqrx_..._fc.raw`). A WAV file's rate comes from its header. Otherwise, enter them.
2. **Format:** .cu8 (rtl_sdr), .cs8 (HackRF), .cs16, .cf32 (GQRX, GNU Radio) or WAV (8 or 16-bit PCM, or 32-bit float).
3. **Play.** The radio switches to the recording: the waterfall, the sound and every decoder work on it as they do on the live stick. Tune anywhere within the recording's span. A 1090 MHz recording switches to ADS-B by itself.
4. **Loop** plays it round again. **Stop playback** switches the radio off and gives it back to the stick: Power on as usual.

Files up to 1.5 GB play. For a longer recording, cut out the part you want first (for example with `sox` or inspectrum).

## Sending recordings for decoder work

For the decoders on the roadmap, a recording of a minute or two at 2.4 MS/s, centred on:

| What | Centre | Notes |
|---|---|---|
| Meshtastic (US LongFast) | **906.875 MHz** | Most traffic when a mesh is active nearby; an outdoor 915 MHz antenna helps a lot |
| Sensors | **433.920 MHz** and **915.000 MHz** | Weather stations send every 30–60 s; a car going past sends tyre pressures |
| Pagers | a frequency you know is in use (929–932 MHz or 152–159 MHz in the US) | Don't share anything readable from these: see below |
| Weather balloons | the flight's frequency, in **400–406 MHz** | NWS balloons go up about an hour before 00 and 12 UTC (around 6–7 am and pm Eastern); sondehub.org shows flights near you and their frequencies |

## Privacy

A recording holds everything the stick heard across its view, including other people's transmissions. Keep recordings private. In the US, 47 U.S.C. 605 forbids divulging the contents of most non-broadcast communications you receive: pagers and private messages above all. Aircraft, ships and APRS are broadcast for anyone to hear.

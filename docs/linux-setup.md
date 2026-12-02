# Linux setup (Ubuntu and Fedora)

TS talks to the RTL-SDR straight from the browser (WebUSB). Linux needs two one-time changes: stop the kernel's TV driver from grabbing the stick, and let your user open it. Both the **RTL-SDR Blog V3 and V4** show up as `0bda:2838`.

## 1. Check the stick is seen

```sh
lsusb | grep -i 0bda
# Bus 003 Device 007: ID 0bda:2838 Realtek Semiconductor Corp. RTL2838 DVB-T
```

## 2. Keep the TV driver off it

```sh
printf 'blacklist dvb_usb_rtl28xxu\nblacklist rtl2832_sdr\nblacklist rtl2832\n' | sudo tee /etc/modprobe.d/blacklist-rtlsdr.conf
sudo modprobe -r rtl2832_sdr dvb_usb_rtl28xxu rtl2832 2>/dev/null || true     # or reboot
```

## 3. Let your user open it

```sh
echo 'SUBSYSTEM=="usb", ATTRS{idVendor}=="0bda", ATTRS{idProduct}=="2838", MODE="0660", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/20-rtlsdr.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
```

Then unplug the stick and plug it back in. `TAG+="uaccess"` gives the stick to whoever is logged in at the desktop, which is tidier than making it world-writable. (Some older sticks are `0bda:2832`: add a second line with that product ID.)

Fedora's `rtl-sdr` package, if you have it installed, ships its own udev rules. The rule above works alongside them.

## 4. Your browser

| Browser | What to do |
|---|---|
| Google Chrome or Microsoft Edge (.deb / .rpm) | Nothing more. |
| Chromium as a **Snap** (Ubuntu's default) | `sudo snap connect chromium:raw-usb` |
| Chrome or Chromium as a **Flatpak** | `flatpak override --user --device=all com.google.Chrome` (or `org.chromium.Chromium`) |
| Firefox | No WebUSB. Use demo mode, or an SDRplay RSP through SDRconnect. |

## 5. Open TS

Open `dist/index.html` in Chrome (double-click it, or `google-chrome dist/index.html`), press **Power on** and choose the stick. Or serve it with `node tools/serve.mjs` / Docker and open `http://localhost:8080`.

Only one program can use the stick at a time: close SDR++, gqrx, rtl_tcp or dump1090 first.

## If it doesn't work

- **"Access denied" or the stick isn't offered:** check step 3, and that you unplugged and replugged. `ls -l /dev/bus/usb/*/*` should show your user's ACL (`getfacl`) on the stick's device.
- **The stick appears but won't start:** the TV driver still has it. Run `lsmod | grep rtl`: nothing should be listed.
- **Chrome's own log:** open `chrome://device-log` and look for USB errors.
- **RTL-SDR Blog V4:** HF works through its built-in upconverter with no settings to change. Leave direct sampling off.

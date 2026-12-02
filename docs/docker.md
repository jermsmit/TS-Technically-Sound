# Running TS with Docker

The container only **serves the page**. The RTL-SDR is plugged into the computer whose browser opens it: the browser talks to the stick over WebUSB, and nothing about the radio passes through the container. So:

| You want | Do this |
|---|---|
| TS on this computer | [A. Same computer](#a-same-computer): `http://localhost:8080` |
| TS on other devices on your network, each with its own stick | [B. Other devices](#b-other-devices-on-your-network): needs **HTTPS** |
| A stick plugged into the server, listened to from elsewhere | Not in 1.0: it's on the roadmap (an rtl_tcp-to-WebSocket bridge). |

Browsers only allow WebUSB on a *secure* page: `https://`, or `http://localhost`. That's why case B needs HTTPS.

## A. Same computer

```sh
docker compose up -d            # builds the image the first time
# open http://localhost:8080 in Chrome or Edge
```

Or without Compose:

```sh
docker build -t ts .
docker run -d --name ts --read-only --tmpfs /tmp --cap-drop ALL -p 8080:8080 ts
```

Once a release is tagged (see below), you can skip the build: `docker run -d -p 8080:8080 ghcr.io/jermsmit/ts-technically-sound:latest`.

**No Docker?** `node tools/serve.mjs` serves the same page with the same headers on `http://localhost:8080`. Or just open `dist/index.html`.

## B. Other devices on your network

### Option 1: Tailscale (easiest, with a real certificate)

On the computer running the container, with Tailscale installed and **HTTPS certificates** turned on for your tailnet (admin console → DNS → enable MagicDNS and HTTPS):

```sh
docker compose up -d
sudo tailscale serve --bg 8080
# -> https://<this-machine>.<your-tailnet>.ts.net
```

Any device on your tailnet opens that address in Chrome or Edge and uses its own stick. Nothing is exposed to the internet. (`tailscale serve reset` undoes it.)

### Option 2: Caddy with its own certificate authority

The `https` profile adds Caddy in front of TS on port 8443:

```sh
TS_HOST=192.168.1.50 docker compose --profile https up -d
# -> https://192.168.1.50:8443
```

`TS_HOST` is the address other devices use to reach this computer: an IP address or a local name like `ts.lan`.

Each device then trusts Caddy's root certificate **once**:

```sh
docker compose cp https:/data/caddy/pki/authorities/local/root.crt ./ts-root.crt
```

- **Linux (Chrome/Edge):** `certutil -d sql:$HOME/.pki/nssdb -A -t "C,," -n "TS local CA" -i ts-root.crt` (package `libnss3-tools` on Ubuntu, `nss-tools` on Fedora).
- **Windows:** double-click `ts-root.crt` → Install certificate → Local machine → "Trusted Root Certification Authorities".
- **macOS:** open it in Keychain Access → System → set it to "Always Trust".
- **Android:** Settings → Security → Encryption & credentials → Install a certificate → CA certificate. (Chrome on Android does WebUSB, with a USB-C adapter for the stick.)

Treat that root certificate like a key: anyone holding Caddy's private key (in the `caddy-data` volume) could make certificates your devices trust. It never leaves this machine unless you copy it.

## Notes

- **SDRconnect (SDRplay RSP) over the network** uses a plain `ws://` connection, which browsers block from an `https://` page. For SDRconnect, open TS from `http://localhost:8080` or from the file.
- **Security:** the image is nginx running as an unprivileged user on a read-only filesystem with no capabilities. It serves only the page, its checksum (`/SHA256SUMS`) and the licences (`/LICENSE`, `/licenses/`), with a Content Security Policy and the other headers in `docker/headers.json`. There's nothing to log in to and no data stored server-side: settings live in each browser.
- **Health check:** `/healthz` returns `ok`.
- **Releases:** pushing a tag such as `v1.0.0` runs `.github/workflows/docker.yml`, which builds for `linux/amd64` and `linux/arm64` (Raspberry Pi), attaches an SBOM and build provenance, and pushes to `ghcr.io/jermsmit/ts-technically-sound`. The package starts out private on GitHub: make it public in the package's settings if you want others to pull it.

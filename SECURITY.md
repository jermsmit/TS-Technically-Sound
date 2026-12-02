# Security

## Reporting a problem

Please report security issues privately, through GitHub's **"Report a vulnerability"** button on this repository's Security tab (private vulnerability reporting), rather than in a public issue. Include what you found, how to reproduce it, and what it lets someone do. I'll acknowledge reports and aim to fix confirmed issues promptly.

Problems in OFFgrid-SDR's own code are worth reporting upstream too: https://github.com/diddy-boy/OFFgrid-SDR

## What TS is, security-wise

- **A static page.** TS runs entirely in your browser. It has no server-side code, no accounts, no telemetry and no analytics. Settings, memories and the logbook are kept in the browser's local storage on your computer.
- **Network requests happen only when you ask:** Check for updates (to `raw.githubusercontent.com`), an SDRconnect server you set up, the location lookup you trigger (the browser asks permission), and links you click.
- **USB access** goes through the browser's WebUSB permission prompt, one device at a time, chosen by you.
- **Receive-only:** TS contains no transmit code.
- **The Docker image** runs nginx unprivileged on a read-only filesystem with all capabilities dropped. It serves only the page, its checksum and the licences, with a Content Security Policy (`docker/headers.json`). The policy has to allow `'unsafe-inline'` and `'unsafe-eval'`, because the single-file design starts its libraries and WebAssembly decoders from inside the page.
- **Integrity:** each build writes `dist/SHA256SUMS`. Release images carry an SBOM and signed build provenance (GitHub attestations): verify with `gh attestation verify oci://ghcr.io/jermsmit/ts-technically-sound:<tag> --owner jermsmit`.

## Supported versions

The latest release on `main`.

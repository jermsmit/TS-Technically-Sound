# syntax=docker/dockerfile:1
# SPDX-License-Identifier: GPL-3.0-or-later
# TS (Technically Sound): the page, served by an unprivileged nginx with security headers.
#   docker build -t ts .            docker run --rm -p 8080:8080 ts       ->  http://localhost:8080
# The radio is plugged into the computer whose browser opens the page, not into this container (see docs/docker.md).

# ---- 1. build the page from upstream OFFgrid-SDR + TS's patches, and run the tests that need no browser
FROM node:22-alpine AS build
WORKDIR /src
COPY . .
RUN node tools/build.mjs && node tests/adsb.test.mjs && node tests/headers.test.mjs

# ---- 2. serve it
FROM nginxinc/nginx-unprivileged:stable-alpine
LABEL org.opencontainers.image.title="TS · Technically Sound" \
      org.opencontainers.image.description="Receive-only RTL-SDR receiver in the browser (WebUSB). A fork of OFFgrid-SDR, with ADS-B." \
      org.opencontainers.image.authors="Jermal Smith (Technically Smith)" \
      org.opencontainers.image.source="https://github.com/jermsmit/TS-Technically-Sound" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"
USER root
RUN rm -f /etc/nginx/conf.d/default.conf
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /src/dist/index.html /src/dist/SHA256SUMS /src/LICENSE /usr/share/nginx/html/
# (the licences and sources of the parts built in, which the GPL asks to go with the page)
COPY --from=build /src/upstream/offgrid-sdr/licenses /usr/share/nginx/html/licenses
RUN chmod -R a+rX /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

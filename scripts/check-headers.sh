#!/usr/bin/env bash
# Builds the image, runs it, and checks the security headers on /, a deep SPA route and a
# static asset. Usage: scripts/check-headers.sh [image-tag]
set -euo pipefail

tag="${1:-jot-web:headers-check}"
name="jot-web-headers-check-$$"
port="${PORT:-18080}"

docker build -t "$tag" .
# nginx resolves the `api` upstream at startup, so give it a dummy address.
docker run -d --rm --name "$name" --add-host api:127.0.0.1 -p "$port:80" "$tag" >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT

for i in $(seq 1 30); do
  curl -fs -o /dev/null "http://localhost:$port/" && break
  sleep 1
done

asset="$(curl -fs "http://localhost:$port/" | grep -o '/assets/[^"]*\.js' | head -1)"
[ -n "$asset" ] || { echo "no built asset found in index.html"; exit 1; }

fail=0
for path in / /notes/some/deep/route "$asset"; do
  headers="$(curl -s -D - -o /dev/null "http://localhost:$port$path" | tr -d '\r')"
  for h in \
    "content-security-policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" \
    "x-content-type-options: nosniff" \
    "referrer-policy: no-referrer" \
    "x-frame-options: DENY"; do
    if ! grep -qixF "$h" <<<"$headers"; then
      echo "MISSING on $path: $h"
      fail=1
    fi
  done
  echo "checked $path"
done
exit $fail

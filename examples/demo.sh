#!/usr/bin/env bash
# Example workflow for jsondiffx.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")"/.. && pwd)"
cd "$ROOT"

mkdir -p /tmp/jsondiffx-demo

cat > /tmp/jsondiffx-demo/before.json <<'JSON'
{
  "service": "api",
  "version": "1.0.0",
  "endpoints": ["/users", "/orders", "/health"],
  "limits": { "rate": 100, "burst": 200 }
}
JSON

cat > /tmp/jsondiffx-demo/after.json <<'JSON'
{
  "service": "api",
  "version": "1.1.0",
  "endpoints": ["/users", "/orders", "/health", "/metrics"],
  "limits": { "rate": 250, "burst": 500 },
  "auth": { "type": "bearer" }
}
JSON

echo "==> diff:"
node dist/cli.js diff /tmp/jsondiffx-demo/before.json /tmp/jsondiffx-demo/after.json --pretty

echo "==> patch:"
node dist/cli.js diff /tmp/jsondiffx-demo/before.json /tmp/jsondiffx-demo/after.json --pretty \
  > /tmp/jsondiffx-demo/changes.json
node dist/cli.js patch /tmp/jsondiffx-demo/before.json /tmp/jsondiffx-demo/changes.json --pretty

echo "==> merge:"
cat > /tmp/jsondiffx-demo/overlay.json <<'JSON'
{
  "limits": { "rate": 500 },
  "deprecated": false
}
JSON
node dist/cli.js merge /tmp/jsondiffx-demo/before.json /tmp/jsondiffx-demo/overlay.json --pretty

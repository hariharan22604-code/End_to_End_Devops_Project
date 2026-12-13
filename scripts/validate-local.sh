#!/usr/bin/env bash
set -euo pipefail

echo "== Node =="
node --version
npm --version

echo "== Dependencies and tests =="
npm ci
npm run lint
npm test

echo "== Docker =="
docker --version
docker build -t nodejs-demo:local .
docker run -d --name nodejs-demo-check -p 3000:3000 nodejs-demo:local
trap 'docker rm -f nodejs-demo-check >/dev/null 2>&1 || true' EXIT
sleep 3
curl --fail http://localhost:3000/health

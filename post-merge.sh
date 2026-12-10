#!/usr/bin/env bash
set -euo pipefail

npm ci --no-audit --no-fund
npm ci --prefix server --no-audit --no-fund
npm ci --prefix client --no-audit --no-fund

npm test --prefix server
npm test --prefix client

npm run build --prefix client -- --outDir ../.cache/client --emptyOutDir

#!/usr/bin/env bash
set -euo pipefail
mkdir -p dist/server dist/.openai dist/drizzle
cp worker/index.js dist/server/index.js
cp .openai/hosting.json dist/.openai/hosting.json
cp drizzle/*.sql dist/drizzle/
node --check dist/server/index.js

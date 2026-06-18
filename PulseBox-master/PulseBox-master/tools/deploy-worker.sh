#!/bin/bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WORKER_DIR="$ROOT_DIR/worker"

if [ ! -d "$WORKER_DIR" ]; then
    echo "Worker directory not found: $WORKER_DIR"
    exit 1
fi

cd "$WORKER_DIR"

if ! command -v npx >/dev/null 2>&1; then
    echo "npx is required. Please install Node.js first."
    exit 1
fi

if [ ! -d "node_modules/.bin" ]; then
    echo "Installing worker dependencies..."
    npm install
fi

echo "Deploying Cloudflare Worker..."
npx wrangler deploy

echo "Done."

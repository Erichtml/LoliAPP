#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVER_DIR="$ROOT_DIR/server"

cd "$SERVER_DIR"

if [ ! -f pulsebox-server ]; then
    echo "Building server..."
    go build -o pulsebox-server .
fi

exec ./pulsebox-server "$@"

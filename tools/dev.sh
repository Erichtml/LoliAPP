#!/bin/bash

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export LOLIAPP_UI_BUILD_CMD="aiot-cli -p"
exec "$SCRIPT_DIR/build.sh" "$@"

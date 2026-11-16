#!/bin/sh
set -eu
lab_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
owner=$(pidof miniapp | awk '{print $1}')
[ -n "$owner" ] || { echo 'No display owner; refusing mode takeover.' >&2; exit 1; }
cd "$lab_dir"
exec ./loli-frame-lab --pen-owner "$owner" --seconds "${1:-60}" --assets "$lab_dir/assets"

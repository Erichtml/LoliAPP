set -e
url='https://sq.loliyc.com/a/posc/experiments/framelab-0537/8001687764241362.0_5_37.amr'
pkg='/tmp/framelab-0537.amr'
curl -fsSL --connect-timeout 15 --max-time 180 "$url" -o "$pkg"
echo '1b4c36b362146147357d9a53a9e0379a928cb9bac6f9e1903a9f874c068a7ffb  /tmp/framelab-0537.amr' | sha256sum -c -
miniapp_cli install "$pkg"
miniapp_cli start 8001687764241362 index
sleep 5
printf '\n--- host status ---\n'
cat /userdisk/loli-frame-lab/host-status.json
printf '\n--- renderer log ---\n'
tail -c 2500 /userdisk/loli-frame-lab/amr.log
miniapp_cli capture /tmp/framelab-0537.png
ls -l /tmp/framelab-0537.png

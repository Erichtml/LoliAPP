#!/bin/bash
echo "打包中……"
rm -rf node_modules/.cache
pnpm -C ui build:prod
echo "打包完成，正在安装到设备……"

adb push ./ui/8001768662037876.1_0_1.amr /userdisk/Favorite/miniapp.amr
adb shell "miniapp_cli install /userdisk/Favorite/miniapp.amr"

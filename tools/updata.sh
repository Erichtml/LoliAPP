cd ui
echo "打包中……"
rm -rf node_modules/.cache
cnpm run build:prod
echo "打包完成，正在安装到设备……"

export ADB_PATH="/mnt/h/Tools/ADB"

"$ADB_PATH/adb.exe" push 8001768662037876.1_0_1.amr /userdisk/Favorite/miniapp.amr
"$ADB_PATH/adb.exe" shell "miniapp_cli uninstall 8001768662037876"
"$ADB_PATH/adb.exe" shell "miniapp_cli install /userdisk/Favorite/miniapp.amr"
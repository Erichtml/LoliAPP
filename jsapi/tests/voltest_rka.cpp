/**
 * voltest_rka.cpp — rka (RV1106 / Y09) 音量实现的设备端验证程序
 *
 * 与 QuickJS 桥接共用 `jsapi/src_rka/Audio/SysVolume.hpp`，所以跑通它就等于验证了
 * bridge.Audio.getSystemVolume / setSystemVolume 的底层逻辑。
 *
 * ⚠️ 默认**只读**。写入必须显式 `--write <0..100>`，且写完会自动恢复原值。
 *    本机 `spk_volume` 出厂值可能是 0（= 硬静音地雷），所以不要盲目跑 `-s`。
 *
 * 交叉编译（rka = armv7 / uclibc，libstdc++ 必须动态，见 tools/build.sh 的说明）：
 *   TC=toolchains/rka/armv7-eabihf--uclibc--bleeding-edge-2018.11-1/bin/arm-linux-
 *   ${TC}g++ -std=c++17 -O2 -I jsapi/src -I jsapi/src_rka \
 *       -o voltest_rka jsapi/tests/voltest_rka.cpp jsapi/src/Log/Log.cpp -lpthread
 *
 * 用法：
 *   ./voltest_rka                # 只读：打印路由 / sysconfig / tinymix / 计算结果
 *   ./voltest_rka --write 50     # 写入 50% 并回读校验，然后恢复原值
 */

#include "Audio/SysVolume.hpp"

#include <cstdio>
#include <cstring>
#include <string>

using namespace loli_rka_sysvol;

static int g_fail = 0;

static void check(bool ok, const char* what, const std::string& detail = "") {
    printf("[%s] %s%s%s\n", ok ? " OK " : "FAIL", what,
           detail.empty() ? "" : " -- ", detail.c_str());
    if (!ok) g_fail++;
}

static void DumpState(const char* tag) {
    const RouteInfo r = ReadRoute();
    const SysVolTarget t = ResolveSysVolTarget();

    printf("--- %s ---\n", tag);
    printf("route      : speaker=%d digital=%d type_c=%d 3.5mm=%d bt=%d a2dp='%s'\n",
           (int)r.speaker, (int)r.digital, (int)r.typeCAnalog, (int)r.analog35,
           (int)r.bluetooth, r.a2dpAddr.c_str());
    printf("蓝牙能力   : %s\n", AudioOutputManager::BluetoothAvailable() ? "有" : "无");
    printf("target     : device=%s key=%s hwControllable=%d%s%s\n",
           t.device.c_str(), t.key.c_str(), (int)t.hwControllable,
           t.reason.empty() ? "" : " reason=", t.reason.c_str());
    printf("sysconfig  : spk=%d ahs=%d dhs=%d bt=%d\n",
           ReadSysConfigPercent("spk_volume"), ReadSysConfigPercent("ahs_volume"),
           ReadSysConfigPercent("dhs_volume"), ReadSysConfigPercent("bt_volume"));
    printf("tinymix    : DAC LINEOUT = %d (0..%d)\n", ReadDacLineoutRaw(), kDacLineoutMax);

    int raw = -1;
    std::string src;
    const int pct = ReadCurrentPercent(t, &raw, &src);
    printf("读回       : percent=%d raw=%d source=%s\n", pct, raw, src.c_str());

    // spk_volume=0 地雷提示：sysconfig 说 0 但硬件在响，说明那份 sysconfig 从没被推下去
    const int spk = ReadSysConfigPercent("spk_volume");
    const int hw  = ReadDacLineoutRaw();
    if (spk >= 0 && spk <= 3 && hw > 0) {
        printf("⚠ 注意     : spk_volume=%d（<=3 视为静音）但硬件 DAC LINEOUT=%d 正在响；\n"
               "             任何一次走 HAL 的 volume_set 都会把它写成 0 = 硬静音。\n", spk, hw);
    }
}

int main(int argc, char** argv) {
    printf("=== LoliAPP rka (RV1106/Y09) 音量验证 ===\n");

    int writePct = -1;
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--write") == 0 && i + 1 < argc) {
            writePct = atoi(argv[++i]);
        }
    }

    DumpState("before");

    // 只读断言：路由必须能解析出来，且扬声器应落到 spk_volume + hwControllable
    {
        const SysVolTarget t = ResolveSysVolTarget();
        check(t.ok, "解析出音量载体", t.reason);
        check(!t.key.empty(), "拿到 sys_config 键名", t.key);
    }

    if (writePct >= 0) {
        if (writePct > 100) writePct = 100;
        if (writePct < 0) writePct = 0;

        const int before = ReadSysConfigPercent("spk_volume");
        const int beforeRaw = ReadDacLineoutRaw();
        printf("原值       : spk_volume=%d DAC LINEOUT=%d\n", before, beforeRaw);

        SysVolTarget used;
        const bool ok = SetSystemVolumePercent(writePct, &used);
        const int raw = ReadDacLineoutRaw();
        int r2 = -1;
        std::string src2;
        const int back = ReadCurrentPercent(used, &r2, &src2);

        printf("写入 %3d%%  : applied=%d raw=%d(期望 %d) 读回=%d%% (%s)\n",
               writePct, (int)ok, raw,
               used.hwControllable ? PercentToRaw(writePct) : -1, back, src2.c_str());

        check(ok, "写入被确认（mixer 或 sysconfig 至少一边生效）");
        check(back == writePct || !used.hwControllable,
              ("读回等于 " + std::to_string(writePct)).c_str(), "got " + std::to_string(back));
        if (used.hwControllable) {
            check(raw == PercentToRaw(writePct), "硬件控件 raw 与公式一致",
                  "got " + std::to_string(raw) + " expect " + std::to_string(PercentToRaw(writePct)));
        }

        // 恢复必须按**硬件原始值**回写，不能按 sysconfig 的百分比回写：
        // 本机出厂 spk_volume=0 而硬件是 26(0dB)，若按 sysconf 回写就会把
        // DAC LINEOUT 写成 0 = TLV 硬静音，把人家的机器弄哑。
        if (used.hwControllable && beforeRaw >= 0) {
            WriteDacLineoutRaw(beforeRaw);
        }
        if (before >= 0) {
            WriteSysConfigPercent(used.key, before);
        }
        printf("已恢复     : spk_volume=%d DAC LINEOUT=%d(原 %d)\n",
               ReadSysConfigPercent(used.key), ReadDacLineoutRaw(), beforeRaw);
    } else {
        printf("(只读模式；要实测写入请加 --write <0..100>)\n");
    }

    printf("=== %s (failures=%d) ===\n", g_fail == 0 ? "PASS" : "FAIL", g_fail);
    return g_fail == 0 ? 0 : 1;
}

/**
 * voltest.cpp — x7 / RK 系统音量实现的设备端验证程序
 *
 * 它 include 与 QuickJS 桥接完全相同的 jsapi/src_rk/Audio/SysVolume.hpp，
 * 所以跑通它就等于验证了 bridge.Audio.getSystemVolume/setSystemVolume 的底层逻辑。
 *
 * 交叉编译（aarch64，静态 libstdc++）：
 *   TC=toolchains/rk/aarch64--glibc--stable-2018.11-1/bin/aarch64-buildroot-linux-gnu-
 *   ${TC}g++ -std=c++17 -O2 -static-libstdc++ -static-libgcc \
 *       -I jsapi/src -I jsapi/src_rk \
 *       -o voltest jsapi/tests/voltest.cpp jsapi/src/Log/Log.cpp -lpthread
 *
 * 设备上运行： ./voltest
 * 会临时改音量并在结束时恢复到运行前的值。
 */

#include "Audio/SysVolume.hpp"

#include <cstdio>
#include <string>

using namespace loli_sysvol;

static int g_fail = 0;

static void check(bool ok, const char* what, const std::string& detail = "") {
    printf("[%s] %s%s%s\n", ok ? " OK " : "FAIL", what,
           detail.empty() ? "" : " -- ", detail.c_str());
    if (!ok) g_fail++;
}

int main() {
    printf("=== LoliAPP x7 系统音量验证 ===\n");

    // 1) 输出设备探测
    const OutputInfo o = DetectOutput();
    printf("detected output : %s\n", o.name.c_str());

    const SysVolTarget t = ResolveSysVolTargetUncached();
    printf("target          : device=%s key=%s card='%s' numid=%d useCurve=%d\n",
           t.device.c_str(), t.key.c_str(), t.cardArg.c_str(), t.numid, (int)t.useCurve);

    check(t.ok, "解析出可用的音量载体", t.reason);
    check(!t.key.empty(), "拿到 sys_config 键名", t.key);

    const int origSysconf = ReadSysConfigPercent(t.key);
    const int origRaw     = ReadMixerRaw(t);
    const int origHal     = HalAudioGetPercent();
    printf("before          : sysconf=%d mixerRaw=%d hal-audio=%d\n", origSysconf, origRaw, origHal);

    if (origSysconf >= 0) {
        const int expectRaw = PercentToRaw(t, origSysconf);
        check(origRaw == expectRaw || !t.useCurve,
              "曲线自洽：sys_config 百分比反推的 raw 与 mixer 一致",
              "sysconf=" + std::to_string(origSysconf) + " raw=" + std::to_string(origRaw) +
              " expected=" + std::to_string(expectRaw));
    }

    // 2) 写入两个不同档位并回读
    const int probes[] = {42, 73};
    for (int p : probes) {
        SysVolTarget used;
        const bool ok = SetSystemVolumePercent(p, &used);
        const int raw  = ReadMixerRaw(used);
        const int back = ReadSysConfigPercent(used.key);
        const int expectRaw = PercentToRaw(used, p);

        printf("set %3d%%       : applied=%d mixerRaw=%d(expected %d) sysconf=%d\n",
               p, (int)ok, raw, expectRaw, back);
        check(ok, ("写入 " + std::to_string(p) + "% 被确认生效").c_str(),
              "applied=" + std::to_string((int)ok) + " persisted=" + std::to_string(back));
        check(back == p, ("sys_config 回读到 " + std::to_string(p)).c_str(),
              "got " + std::to_string(back));
        check(!used.useCurve || raw == expectRaw,
              ("mixer raw 等于曲线值 " + std::to_string(expectRaw)).c_str(),
              "got " + std::to_string(raw));
    }

    // 3) 与厂商 CLI 对照（每次约 2s，只跑一次）
    const int hal = HalAudioGetPercent();
    printf("hal-audio -g    : %d (after set 73)\n", hal);
    check(hal == 73, "hal-audio -g 与 sys_config 同源同值", "got " + std::to_string(hal));

    // 4) 反向同步：模拟「系统侧只动了 mixer」——直接写控件、故意不写 sys_config。
    //    ReadCurrentPercent 必须跟着 mixer 走，否则就是「只有 App→系统 单向同步」。
    {
        const int probePct = (origSysconf == 25 ? 60 : 25);
        const int probeRaw = PercentToRaw(t, probePct);
        RunCmdSilent("amixer " + t.cardArg + " cset numid=" + std::to_string(t.numid) +
                     " " + std::to_string(probeRaw) + " >/dev/null 2>&1");
        int raw2 = -1;
        std::string src2;
        const int got = ReadCurrentPercent(t, &raw2, &src2);
        const int sc2 = ReadSysConfigPercent(t.key);
        printf("sys-side only   : mixerRaw=%d(expect %d) sysconf=%d -> read=%d%% (%s)\n",
               raw2, probeRaw, sc2, got, src2.c_str());
        check(raw2 == probeRaw, "系统侧直写 mixer 生效", "got " + std::to_string(raw2));
        check(got == probePct, "系统侧只改 mixer 时读回跟随 mixer（不再依赖 sys_config）",
              "got " + std::to_string(got) + " expect " + std::to_string(probePct));
        check(src2 == "mixer", "source 标记为 mixer", "got " + src2);
    }

    // 5) 恢复
    if (origSysconf >= 0) {
        SysVolTarget used;
        SetSystemVolumePercent(origSysconf, &used);
        printf("restored        : sysconf=%d mixerRaw=%d\n",
               ReadSysConfigPercent(used.key), ReadMixerRaw(used));
    }

    printf("=== %s (failures=%d) ===\n", g_fail == 0 ? "PASS" : "FAIL", g_fail);
    return g_fail == 0 ? 0 : 1;
}

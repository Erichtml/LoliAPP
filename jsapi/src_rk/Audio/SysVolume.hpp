#pragma once

/**
 * SysVolume.hpp — x7 / RK (rk817 codec) 系统音量的公共实现
 *
 * 这里放的是「设备探测 + 音曲线 + sys_config/amixer 读写」的全部逻辑。
 * 它同时被两处使用，保证在设备上测的就是桥接里跑的那份代码：
 *   - jsapi/src_rk/Audio/Audio.cpp   （QuickJS 桥接）
 *   - jsapi/tests/voltest.cpp        （交叉编译后在设备上直接跑的验证程序）
 */

#include "loli_log.h"

#include <atomic>
#include <cerrno>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <mutex>
#include <string>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>

// ============================================================
//  系统音量：x7 / RK (rk817-codec) 的真实链路
//
//  设备实测（adb 100.79.182.84，YoudaoDictionaryPen，PCBA Cherry-3566_V0）：
//    /proc/asound/cards :
//        card0 rockchip,rk817-codec   ← 真实声卡（扬声器/耳机都在这张卡上）
//        card7 Loopback               ← 虚拟卡，没有任何音量控件
//    /usr/configs/youdao_hal_audio_config.json → profile "Cherry-3566_V0" :
//        speaker_card_id        = 0 , speaker_vol_ctl_numid        = 3
//        analog_type_c_hs_card  = 0 , analog_type_c_hs_vol_numid   = 5
//        analog_3_5_mm_hs_card  = 0 , analog_3_5_mm_hs_vol_numid   = 5
//        digital_hs_card_id     = 1
//        cvitek_platform_flag   = false        ← 明确不是 CVI 平台
//    amixer -c 0 controls :
//        numid=3 'Master Playback Volume'   0~255   （扬声器）
//        numid=5 'Master APlayback Volume'  0~255   （模拟耳机）
//    sys_config 键：spk_volume / ahs_volume / dhs_volume / bt_volume（百分比 0~100）
//
//    厂商 CLI 的行为（实测）：
//        /usr/bin/hal-audio -s 50
//            → (amixer_cset) amixer cset hw:0 numid=3 value=176     # 曲线值
//            → sys_config spk_volume 50                             # 落盘
//        /usr/bin/hal-audio -g
//            → 只读 sys_config，不碰 mixer（改 mixer 后 -g 不变，改 sys_config 后 -g 立刻变）
//        但 hal-audio 每次调用都要跑 youdao_hal_config_init（解析 18KB JSON + 探测命令），
//        实测固定耗时 2017ms —— 放在 JS 线程会冻 UI，所以这里复刻它的快路径：
//            读   sys_config <key>                 ≈ 8ms
//            写   amixer cset + sys_config <key>   ≈ 23ms
//        hal-audio 只作为兜底（快路径失败时）。
//
//    曲线 kVolumeCurve 与 HAL(libydhal_devices.so) 完全一致，已在设备上逐点核对：
//        0→0 10→77 20→103 37→146 50→176 61→195 80→225 90→241 100→255
//
//    注意：老的 VideoBridge::setAudioVolume 用的是 amixer sset Master（按百分比直接写
//    0~255），既不走曲线也不落盘，调完系统状态栏/设置页不知道。本文件不再使用它。

namespace loli_sysvol {


// 百分比 → mixer 原始值（与 libydhal_devices.so 的 101 项表一致）
const int kVolumeCurve[101] = {
    0, 3, 12, 21, 30, 39, 48, 57, 66, 75,
    77, 79, 82, 86, 90, 92, 94, 96, 98, 100,
    103, 106, 109, 111, 115, 117, 119, 121, 123, 125,
    128, 131, 134, 136, 140, 142, 144, 146, 148, 150,
    153, 156, 159, 161, 165, 167, 169, 171, 173, 175,
    176, 178, 180, 182, 184, 186, 187, 189, 190, 191,
    193, 195, 197, 199, 201, 203, 204, 205, 206, 207,
    209, 211, 213, 215, 217, 219, 220, 221, 222, 223,
    225, 227, 229, 231, 233, 235, 236, 237, 238, 239,
    241, 243, 245, 247, 249, 251, 252, 253, 254, 255,
    255
};

const char* const kSysConfigBin = "/usr/bin/sys_config";
const char* const kHalAudioBin  = "/usr/bin/hal-audio";
const char* const kSysConfigFile = "/data/cfg/sys_config.conf";

std::string TrimStr(const std::string& s) {
    size_t b = s.find_first_not_of(" \t\r\n");
    if (b == std::string::npos) return "";
    size_t e = s.find_last_not_of(" \t\r\n");
    return s.substr(b, e - b + 1);
}

int64_t monoMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

// 带超时的命令执行（合并 stdout；需要 stderr 时由调用方在 cmd 里写 2>&1）。
//
// 为什么不用 popen：实测设备上 amixer 访问声卡控件可能瞬时挂死（>200s 不返回），
// 而音量轮询如果跑在 JS 主线程上会把整个 App 堵死。这里 fork/exec + 非阻塞读 +
// poll 超时，到点 SIGKILL，最坏只阻塞 timeoutMs。
std::string RunCmdCapture(const std::string& cmd, int timeoutMs = 500) {
    std::string out;
    int fds[2];
    if (pipe(fds) != 0) return out;

    pid_t pid = fork();
    if (pid < 0) { close(fds[0]); close(fds[1]); return out; }
    if (pid == 0) {
        close(fds[0]);
        dup2(fds[1], STDOUT_FILENO);
        close(fds[1]);
        int devnull = open("/dev/null", O_WRONLY);
        if (devnull >= 0) { dup2(devnull, STDERR_FILENO); close(devnull); }
        execl("/bin/sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        _exit(127);
    }

    close(fds[1]);
    fcntl(fds[0], F_SETFL, O_NONBLOCK);
    const int64_t deadline = monoMs() + (timeoutMs > 0 ? timeoutMs : 500);
    bool timedOut = false;
    char buf[512];
    for (;;) {
        int64_t remain = deadline - monoMs();
        if (remain <= 0) { timedOut = true; break; }
        struct pollfd pfd;
        pfd.fd = fds[0];
        pfd.events = POLLIN;
        pfd.revents = 0;
        int slice = (int)(remain > 50 ? 50 : remain);
        int pr = poll(&pfd, 1, slice);
        if (pr > 0) {
            if (pfd.revents & (POLLIN | POLLHUP | POLLERR)) {
                ssize_t n = read(fds[0], buf, sizeof(buf));
                if (n > 0) out.append(buf, (size_t)n);
                else if (n == 0) break;
                else if (errno != EAGAIN && errno != EINTR) break;
            }
        } else if (pr < 0 && errno != EINTR) {
            break;
        }
    }
    close(fds[0]);
    if (timedOut) {
        // miniapp 框架把 SIGCHLD 设成 SIG_IGN，子进程会被自动回收，waitpid 拿不到状态；
        // 这里只做一次尽力而为的 SIGKILL。
        kill(pid, SIGKILL);
        LOG_W("[Audio] 命令超时 %dms 已杀掉: %s", timeoutMs, cmd.c_str());
    }
    return out;
}

// 返回 shell 退出码（不可靠：SIGCHLD=SIG_IGN 时 system() 一律返回 -1，命令其实已执行）
int RunCmdSilent(const std::string& cmd) {
    int rc = system(cmd.c_str());
    if (rc == -1 || !WIFEXITED(rc)) return -1;
    return WEXITSTATUS(rc);
}

bool FileExists(const char* path) {
    struct stat st;
    return stat(path, &st) == 0;
}

// 取可执行文件的绝对路径（优先 /usr/bin，退回 PATH）
std::string BinPath(const char* abs, const char* name) {
    if (FileExists(abs)) return abs;
    return std::string(name);
}

// ── 输出设备探测（对齐 HAL 的 verify 命令，均为廉价文件/短命令）──
enum class OutputKind { kSpeaker, kAnalogHs, kDigitalHs, kBluetooth };

struct OutputInfo {
    OutputKind  kind = OutputKind::kSpeaker;
    std::string name = "speaker";
};

bool BluetoothConnected() {
    const std::string out = RunCmdCapture("bluealsa-aplay -L 2>/dev/null", 300);
    return out.find("bluealsa:") != std::string::npos;
}

// Type-C 模拟耳机：HAL 用 `cat /sys/kernel/debug/gpio | grep gpio-14 | awk '{print $6}'`，
// "lo" = 插入（对齐厂商约定：lo=插入, hi=未插入）
bool TypeCAnalogInserted() {
    const std::string out = TrimStr(RunCmdCapture(
        "cat /sys/kernel/debug/gpio 2>/dev/null | grep gpio-14 | head -1 | awk '{print $6}'", 300));
    return out == "lo";
}

// 3.5mm 耳机：/sys/class/switch/h2w/state > 0 视为插入（该文件在本机型不存在）
bool Analog35Inserted() {
    FILE* f = fopen("/sys/class/switch/h2w/state", "r");
    if (!f) return false;
    int v = 0;
    const bool ok = (fscanf(f, "%d", &v) == 1);
    fclose(f);
    return ok && v > 0;
}

// 优先级：数字耳机 > Type-C 模拟耳机 > 3.5mm > 蓝牙 > 扬声器（与 HAL/旧实现一致）
OutputInfo DetectOutput() {
    OutputInfo o;
    if (FileExists("/sys/class/sound/card1")) {
        o.kind = OutputKind::kDigitalHs;
        o.name = "digital_hs";
        return o;
    }
    if (TypeCAnalogInserted()) {
        o.kind = OutputKind::kAnalogHs;
        o.name = "analog_hs";
        return o;
    }
    if (Analog35Inserted()) {
        o.kind = OutputKind::kAnalogHs;
        o.name = "analog_hs";
        return o;
    }
    if (BluetoothConnected()) {
        o.kind = OutputKind::kBluetooth;
        o.name = "bt";
        return o;
    }
    o.kind = OutputKind::kSpeaker;
    o.name = "speaker";
    return o;
}

// 当前输出设备对应的音量载体
struct SysVolTarget {
    bool        ok = false;
    std::string device;    // speaker / analog_hs / digital_hs / bt
    std::string key;       // sys_config 键名
    std::string cardArg;   // amixer 卡参数："-c 0" 或 "-D bluealsa"
    int         numid = -1;
    bool        useCurve = true;  // true=101 项曲线；false=按控件量程百分比换算
    int         vmin = 0;
    int         vmax = 0;
    std::string reason;
};

// 对齐 HAL 的 amixer_find_numid_by_name_needle：在指定卡上按控件名关键字找 numid
int FindNumidByNeedle(const std::string& cardArg, const std::string& needle) {
    const std::string out = RunCmdCapture("amixer " + cardArg + " controls 2>/dev/null", 500);
    size_t pos = 0;
    while (pos < out.size()) {
        size_t eol = out.find('\n', pos);
        const std::string line = out.substr(pos, eol == std::string::npos ? std::string::npos : eol - pos);
        pos = (eol == std::string::npos) ? out.size() : eol + 1;
        if (line.find(needle) == std::string::npos) continue;
        size_t n = line.find("numid=");
        if (n == std::string::npos) continue;
        return atoi(line.c_str() + n + 6);
    }
    return -1;
}

struct MixerControlInfo {
    bool ok = false;
    int  min = 0;
    int  max = 0;
    int  value = 0;
};

// 解析 `amixer <card> cget numid=N`：
//   ; type=INTEGER,...,values=2,min=0,max=255,step=0
//   : values=176,176
// 两个坑：① 类型行里的 values= 是通道数，真正的值在 ": values=" 行；
//        ② 量程只在 type 行里找（dBscale 行还有别的 min/max）。
MixerControlInfo QueryControl(const std::string& cardArg, int numid) {
    MixerControlInfo info;
    if (numid < 0 || cardArg.empty()) return info;
    const std::string out = RunCmdCapture("amixer " + cardArg + " cget numid=" +
                                          std::to_string(numid) + " 2>/dev/null", 500);
    const size_t typeLine = out.find("type=");
    if (typeLine != std::string::npos) {
        size_t eol = out.find('\n', typeLine);
        if (eol == std::string::npos) eol = out.size();
        const std::string head = out.substr(typeLine, eol - typeLine);
        const size_t mn = head.find(",min=");
        const size_t mx = head.find(",max=");
        if (mn != std::string::npos) info.min = atoi(head.c_str() + mn + 5);
        if (mx != std::string::npos) info.max = atoi(head.c_str() + mx + 5);
    }
    const size_t v = out.find(": values=");
    if (v == std::string::npos) return info;
    info.value = atoi(out.c_str() + v + 9);
    info.ok = true;
    return info;
}

void ReadControlRange(const std::string& cardArg, int numid, int* vmin, int* vmax) {
    const MixerControlInfo info = QueryControl(cardArg, numid);
    if (info.ok) { *vmin = info.min; *vmax = info.max; }
}

SysVolTarget ResolveSysVolTargetUncached() {
    SysVolTarget t;
    const OutputInfo o = DetectOutput();
    t.device = o.name;

    switch (o.kind) {
        case OutputKind::kBluetooth:
            t.key      = "bt_volume";
            t.cardArg  = "-D bluealsa";
            t.useCurve = false;   // A2DP 是 AVRCP 绝对音量，量程任意（常见 0~127）
            t.numid    = FindNumidByNeedle(t.cardArg, "A2DP Playback Volum");
            if (t.numid < 0) t.numid = FindNumidByNeedle(t.cardArg, "Playback Volume");
            if (t.numid < 0) t.numid = FindNumidByNeedle(t.cardArg, "Master");
            if (t.numid >= 0) ReadControlRange(t.cardArg, t.numid, &t.vmin, &t.vmax);
            t.ok = (t.numid >= 0 && t.vmax > t.vmin);
            if (!t.ok) t.reason = "bluealsa 无可用音量控件（耳机未连接或未开 --a2dp-volume）";
            return t;

        case OutputKind::kDigitalHs:
            // USB/Type-C 数字耳机在 card1，控件量程任意 → 按量程换算
            t.key      = "dhs_volume";
            t.cardArg  = "-c 1";
            t.useCurve = false;
            t.numid    = FindNumidByNeedle(t.cardArg, "Playback Volume");
            if (t.numid >= 0) ReadControlRange(t.cardArg, t.numid, &t.vmin, &t.vmax);
            t.ok = (t.numid >= 0 && t.vmax > t.vmin);
            if (!t.ok) t.reason = "card1 无可用音量控件";
            return t;

        case OutputKind::kAnalogHs:
            // 模拟耳机（Type-C / 3.5mm 共用 card0 numid5），与 HAL profile 一致
            t.key     = "ahs_volume";
            t.cardArg = "-c 0";
            t.numid   = FindNumidByNeedle(t.cardArg, "Master APlayback Volume");
            if (t.numid < 0) t.numid = 5;
            t.ok      = true;
            return t;

        case OutputKind::kSpeaker:
        default:
            // 内置扬声器：card0 numid3 'Master Playback Volume'（HAL speaker_vol_ctl_numid=3）
            t.key     = "spk_volume";
            t.cardArg = "-c 0";
            t.numid   = FindNumidByNeedle(t.cardArg, "Master Playback Volume");
            if (t.numid < 0) t.numid = 3;
            t.ok      = true;
            return t;
    }
}

// 带缓存的目标解析：探测要跑 gpio/bluealsa-aplay + amixer controls，
// 输出设备不会秒变，缓存 5s。
//
// 注意：本函数同时被 JS 线程（SetSystemVolumePercent）与后台音量线程
// （refreshVolumeCache）调用，static 缓存必须加锁，否则是两个线程同时写。
SysVolTarget ResolveSysVolTarget() {
    static std::mutex     mtx;
    static SysVolTarget   cached;
    static int64_t        cachedAtMs = 0;
    std::lock_guard<std::mutex> lk(mtx);
    const int64_t now = monoMs();
    if (cachedAtMs != 0 && now - cachedAtMs < 5000) return cached;
    cachedAtMs = now;
    cached = ResolveSysVolTargetUncached();
    return cached;
}

// 读 sys_config 百分比（0~100）：先问 sysconfig-manager（权威且即时，≈8ms），
// /data/cfg/sys_config.conf 只作兜底。
int ReadSysConfigPercent(const std::string& key) {
    if (key.empty()) return -1;
    const std::string out = TrimStr(RunCmdCapture(
        BinPath(kSysConfigBin, "sys_config") + " " + key + " 2>/dev/null", 500));
    if (!out.empty()) {
        bool numeric = true;
        for (size_t i = 0; i < out.size(); ++i) {
            if (out[i] < '0' || out[i] > '9') { numeric = false; break; }
        }
        if (numeric) return atoi(out.c_str());
    }

    FILE* f = fopen(kSysConfigFile, "r");
    if (f) {
        char line[256];
        while (fgets(line, sizeof(line), f)) {
            std::string s(line);
            const size_t eq = s.find('=');
            if (eq == std::string::npos) continue;
            if (TrimStr(s.substr(0, eq)) != key) continue;
            fclose(f);
            return atoi(TrimStr(s.substr(eq + 1)).c_str());
        }
        fclose(f);
    }
    return -1;
}

int ReadMixerRaw(const SysVolTarget& t) {
    const MixerControlInfo info = QueryControl(t.cardArg, t.numid);
    return info.ok ? info.value : -1;
}

int CurveToPercent(int raw) {
    if (raw < 0) return -1;
    if (raw > kVolumeCurve[100]) return 100;
    int best = 0, bestDiff = 1 << 30;
    for (int i = 0; i <= 100; ++i) {
        const int d = kVolumeCurve[i] > raw ? kVolumeCurve[i] - raw : raw - kVolumeCurve[i];
        if (d < bestDiff) { bestDiff = d; best = i; }
    }
    return best;
}

int PercentToRaw(const SysVolTarget& t, int percent) {
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;
    if (t.useCurve) return kVolumeCurve[percent];
    if (t.vmax <= t.vmin) return -1;
    return t.vmin + (int)(((long long)(t.vmax - t.vmin) * percent + 50) / 100);
}

int RawToPercent(const SysVolTarget& t, int raw) {
    if (raw < 0) return -1;
    if (t.useCurve) return CurveToPercent(raw);
    if (t.vmax <= t.vmin) return -1;
    int r = raw;
    if (r < t.vmin) r = t.vmin;
    if (r > t.vmax) r = t.vmax;
    const long long span = t.vmax - t.vmin;
    return (int)(((long long)(r - t.vmin) * 100 + span / 2) / span);
}

// 读「当前真实音量」。
//
// **以 mixer 回读为准**，sys_config 只作 mixer 读不到时的兜底：
//   状态栏 / 音量键 / 设置页 / HAL 任何一方改了音量，最终都会落到 mixer 控件上，
//   所以回读控件是唯一能双向同步的读法。
//   反过来只读 sys_config（cvi 老实现的做法）会出现「App 改音量 → 系统看得到，
//   系统改音量 → App 读不到」的单向同步。
//
// 返回 0~100；失败返回 -1。可选输出 raw（控件原始值）与 source（"mixer"/"sysconf"）。
int ReadCurrentPercent(const SysVolTarget& t, int* rawOut, std::string* sourceOut) {
    int percent = -1;
    int raw = -1;
    std::string source = "none";

    if (t.ok) {
        raw = ReadMixerRaw(t);
        if (raw >= 0) {
            percent = RawToPercent(t, raw);
            if (percent >= 0) source = "mixer";
        }
        const int sysconf = ReadSysConfigPercent(t.key);
        if (percent < 0) {
            percent = sysconf;
            if (percent >= 0) source = "sysconf";
        } else if (sysconf >= 0 && (sysconf > percent ? sysconf - percent : percent - sysconf) > 1) {
            LOG_W("[Audio] 音量不一致: mixer=%d%% sysconf(%s)=%d%% → 以 mixer 为准",
                  percent, t.key.c_str(), sysconf);
        }
    }

    if (rawOut) *rawOut = raw;
    if (sourceOut) *sourceOut = source;
    return percent;
}

// 兜底：厂商 CLI（每次 ~2s，只在快路径失败时用一次）
int HalAudioGetPercent() {
    const std::string out = RunCmdCapture(
        BinPath(kHalAudioBin, "hal-audio") + " -g 2>&1", 5000);
    const size_t p = out.rfind("volume=");
    if (p == std::string::npos) return -1;
    return atoi(out.c_str() + p + 7);
}

bool HalAudioSetPercent(int percent) {
    const std::string out = RunCmdCapture(
        BinPath(kHalAudioBin, "hal-audio") + " -s " + std::to_string(percent) + " 2>&1", 8000);
    return out.find("TEST type=") != std::string::npos &&
           out.find("set volume error") == std::string::npos;
}

// 写 mixer + 落盘 sysconfig；返回是否至少有一边被确认生效
bool SetSystemVolumePercent(int percent, SysVolTarget* used) {
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;

    SysVolTarget t = ResolveSysVolTarget();
    if (used) *used = t;

    int  raw     = -1;
    bool applied = false;
    if (t.ok) {
        raw = PercentToRaw(t, percent);
        if (raw >= 0) {
            RunCmdSilent("amixer " + t.cardArg + " cset numid=" + std::to_string(t.numid) +
                         " " + std::to_string(raw) + " >/dev/null 2>&1");
            for (int i = 0; i < 3 && !applied; ++i) {
                if (i) usleep(20000);
                applied = (ReadMixerRaw(t) == raw);
            }
            if (!applied) {
                LOG_W("[Audio] 音量 mixer 回读不一致 device=%s numid=%d 期望=%d 实际=%d",
                      t.device.c_str(), t.numid, raw, ReadMixerRaw(t));
            }
        }
    }

    // 落盘：状态栏 / 设置页 / hal-audio -g 读到的就是同一个值
    bool persisted = false;
    if (!t.key.empty()) {
        RunCmdSilent(BinPath(kSysConfigBin, "sys_config") + " " + t.key + " " +
                     std::to_string(percent) + " >/dev/null 2>&1");
        for (int i = 0; i < 3 && !persisted; ++i) {
            if (i) usleep(20000);
            persisted = (ReadSysConfigPercent(t.key) == percent);
        }
    }

    bool halOk = false;
    if (!applied && !persisted) {
        halOk = HalAudioSetPercent(percent);
    }

    LOG_I("[Audio] 系统音量 setSystemVolume: device=%s key=%s %d%% -> raw=%d applied=%d persisted=%d hal=%d%s%s",
          t.device.c_str(), t.key.c_str(), percent, raw, (int)applied, (int)persisted, (int)halOk,
          t.reason.empty() ? "" : " reason=", t.reason.c_str());
    return applied || persisted || halOk;
}

}  // namespace loli_sysvol

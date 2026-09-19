#include "Audio.hpp"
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
#include <thread>
#include <vector>

#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

// ============================================================
//  播放：x7 没有独立音频引擎，全部委托给 VideoBridge 的 ffmpeg|aplay
// ============================================================

AudioBridge::AudioBridge() {
    // 与 cvi/rka 的 AudioBridge 构造函数保持一致：初始化共享日志。
    // 不做这一步时 g_logLevel 恒为 LOG_ERROR 且 LoliAPP.log 从不创建，
    // /userdata/applog/loglevel 也就成了死配置（音量/播放的 INFO/WARN 全丢）。
    loli_log_init();
    video = new VideoBridge();
}

AudioBridge::~AudioBridge() {
    vol_thread_run_.store(false);
    if (vol_thread_.joinable()) vol_thread_.join();
    delete video;
}

void AudioBridge::play(JQUTIL_NS::JQFunctionInfo& info) {
    video->playAudio(info);
}

void AudioBridge::pause(JQUTIL_NS::JQFunctionInfo& info) {
    video->pauseAudio(info);
}

void AudioBridge::resume(JQUTIL_NS::JQFunctionInfo& info) {
    video->resumeAudio(info);
}

void AudioBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    video->stopAudio(info);
}

void AudioBridge::seek(JQUTIL_NS::JQFunctionInfo& info) {
    video->seekAudio(info);
}

void AudioBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    video->getAudioInfo(info);
}

void AudioBridge::poll(JQUTIL_NS::JQFunctionInfo& info) {
    // x7 的音频播放暂未实现完善的事件轮询，先返回空数组
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_NewArray(ctx));
}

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
// ============================================================

// 音量实现（设备探测 + 音曲线 + sys_config/amixer 读写）放在 SysVolume.hpp，
// 与 jsapi/tests/voltest.cpp 共用同一份代码。
#include "SysVolume.hpp"
using namespace loli_sysvol;

// ============================================================
//  音量缓存 / 后台监视线程
// ============================================================

void AudioBridge::storeVolumeCache(int percent, int raw, bool ok,
                                   const std::string& device, const std::string& key,
                                   const std::string& source,
                                   const std::string& reason) {
    {
        std::lock_guard<std::mutex> lk(vol_mutex_);
        vol_device_ = device;
        vol_key_    = key;
        vol_source_ = source;
        vol_reason_ = reason;
    }
    vol_percent_.store(percent);
    vol_raw_.store(raw);
    vol_ok_.store(ok);
    vol_updated_ms_.store(monoMs());
}

void AudioBridge::refreshVolumeCache() {
    const SysVolTarget t = ResolveSysVolTarget();
    int raw = -1;
    std::string source = "none";

    // 以 mixer 回读为准（双向同步的关键），sys_config 只作兜底；
    // 具体判定在 SysVolume.hpp 的 ReadCurrentPercent()，与设备端 voltest 共用一份。
    int percent = ReadCurrentPercent(t, &raw, &source);

    // 快路径全失败才退回 2s 的厂商 CLI，并限流到 60s 一次，避免拖垮后台线程
    if (percent < 0) {
        static int64_t lastHalMs = 0;
        const int64_t now = monoMs();
        if (now - lastHalMs > 60000) {
            lastHalMs = now;
            const int v = HalAudioGetPercent();
            if (v >= 0) { percent = v; source = "hal"; }
        }
    }

    storeVolumeCache(percent, raw, (percent >= 0), t.device, t.key, source, t.reason);

    static int lastPercent = -2;
    static std::string lastDevice;
    if (percent != lastPercent || t.device != lastDevice) {
        lastPercent = percent;
        lastDevice = t.device;
        LOG_I("[Audio] 系统音量: device=%s key=%s percent=%d raw=%d source=%s%s%s",
              t.device.c_str(), t.key.c_str(), percent, raw, source.c_str(),
              t.reason.empty() ? "" : " reason=", t.reason.c_str());
    }
}

void AudioBridge::volumeMonitorFn() {
    LOG_I("[Audio] 音量监视线程启动");
    while (vol_thread_run_.load()) {
        refreshVolumeCache();
        for (int i = 0; i < 60 && vol_thread_run_.load(); ++i) usleep(50000);
        // 30 秒内没人再查（页面关了 / App 已销毁）就自行退出
        if (monoMs() - vol_last_query_ms_.load() > 30000) break;
    }
    vol_thread_run_.store(false);
    LOG_I("[Audio] 音量监视线程退出");
}

void AudioBridge::ensureVolumeMonitor() {
    vol_last_query_ms_.store(monoMs());
    if (vol_thread_run_.load()) return;
    if (vol_thread_.joinable()) vol_thread_.join();
    vol_thread_run_.store(true);
    vol_thread_ = std::thread([this]() { volumeMonitorFn(); });
}

// ============================================================
//  JS API：setVolume(0.0~1.0) / getSystemVolume / setSystemVolume
// ============================================================

void AudioBridge::setVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    double vol = 1.0;
    if (JS_ToFloat64(ctx, &vol, info[0]) != 0) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    if (vol < 0.0) vol = 0.0;
    if (vol > 1.0) vol = 1.0;
    const int pct = (int)(vol * 100.0 + 0.5);

    SysVolTarget used;
    const bool ok = SetSystemVolumePercent(pct, &used);
    if (ok) storeVolumeCache(pct, PercentToRaw(used, pct), true, used.device, used.key, "set", used.reason);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void AudioBridge::getSystemVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();

    // 本函数**不跑任何命令**：只把后台监视线程拉起来，然后立刻返回缓存值。
    ensureVolumeMonitor();

    bool        ok = false;
    int         percent = -1, raw = -1;
    int64_t     updatedMs = 0;
    std::string device, key, source, reason;
    {
        std::lock_guard<std::mutex> lk(vol_mutex_);
        ok        = vol_ok_.load();
        percent   = vol_percent_.load();
        raw       = vol_raw_.load();
        updatedMs = vol_updated_ms_.load();
        device    = vol_device_;
        key       = vol_key_;
        source    = vol_source_;
        reason    = vol_reason_;
    }
    const int64_t ageMs = updatedMs > 0 ? (monoMs() - updatedMs) : -1;

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "ok",     JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, obj, "volume", JS_NewInt32(ctx, percent));
    JS_SetPropertyStr(ctx, obj, "device", JS_NewString(ctx, device.c_str()));
    JS_SetPropertyStr(ctx, obj, "key",    JS_NewString(ctx, key.c_str()));
    JS_SetPropertyStr(ctx, obj, "raw",    JS_NewInt32(ctx, raw));
    JS_SetPropertyStr(ctx, obj, "source", JS_NewString(ctx, source.c_str()));
    JS_SetPropertyStr(ctx, obj, "reason", JS_NewString(ctx, reason.c_str()));
    JS_SetPropertyStr(ctx, obj, "ageMs",  JS_NewInt32(ctx, (int32_t)ageMs));
    info.GetReturnValue().Set(obj);
}

void AudioBridge::setSystemVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    int32_t percent = 0;
    if (JS_ToInt32(ctx, &percent, info[0]) != 0) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;

    SysVolTarget used;
    const bool ok = SetSystemVolumePercent((int)percent, &used);
    if (ok) storeVolumeCache((int)percent, PercentToRaw(used, (int)percent), true,
                             used.device, used.key, "set", used.reason);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

// ============================================================
//  JS API：setAudioOutput / getAudioOutput / listAudioDevices
//
//  x7 的输出路由由 HAL 按硬件检测决定（插拔耳机/蓝牙），App 只能读不能切；
//  setAudioOutput 仅记录并告警，避免前端误以为切换生效。
// ============================================================

void AudioBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    const char* p = JS_ToCString(ctx, info[0]);
    LOG_W("[Audio] setAudioOutput('%s') 被忽略：x7 输出路由由 HAL 按硬件检测决定",
          p ? p : "");
    if (p) JS_FreeCString(ctx, p);
    info.GetReturnValue().Set(JS_NewBool(ctx, false));
}

void AudioBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    const OutputInfo o = DetectOutput();
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), o.name.c_str()));
}

void AudioBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    const OutputInfo cur = DetectOutput();
    JSValue arr = JS_NewArray(ctx);

    struct Entry { const char* name; const char* type; const char* label; };
    static const Entry kEntries[] = {
        {"speaker",    "alsa", "Internal Speaker (card0)"},
        {"analog_hs",  "alsa", "Analog Headset (card0)"},
        {"digital_hs", "alsa", "Digital Headset (card1)"},
        {"bt",         "bt",   "Bluetooth A2DP (bluealsa)"},
    };
    uint32_t idx = 0;
    for (size_t i = 0; i < sizeof(kEntries) / sizeof(kEntries[0]); ++i) {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, kEntries[i].name));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, kEntries[i].type));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, kEntries[i].label));
        JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, cur.name == kEntries[i].name));
        JS_DefinePropertyValueUint32(ctx, arr, idx++, obj, JS_PROP_C_W_E);
    }
    info.GetReturnValue().Set(arr);
}

JSValue AudioBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl =
        JQUTIL_NS::JQFunctionTemplate::New(env, "Audio");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new AudioBridge();
    });

    tpl->SetProtoMethod("play", &AudioBridge::play);
    tpl->SetProtoMethod("pause", &AudioBridge::pause);
    tpl->SetProtoMethod("resume", &AudioBridge::resume);
    tpl->SetProtoMethod("stop", &AudioBridge::stop);
    tpl->SetProtoMethod("seek", &AudioBridge::seek);

    tpl->SetProtoMethod("getState", &AudioBridge::getState);
    tpl->SetProtoMethod("poll", &AudioBridge::poll);

    tpl->SetProtoMethod("setVolume",       &AudioBridge::setVolume);
    tpl->SetProtoMethod("getSystemVolume", &AudioBridge::getSystemVolume);
    tpl->SetProtoMethod("setSystemVolume", &AudioBridge::setSystemVolume);

    tpl->SetProtoMethod("setAudioOutput",   &AudioBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",   &AudioBridge::getAudioOutput);
    tpl->SetProtoMethod("listAudioDevices", &AudioBridge::listAudioDevices);

    return tpl->CallConstructor();
}

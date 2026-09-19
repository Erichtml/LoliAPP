#pragma once

/**
 * Audio.hpp — LoliAPP x7 / RK (rk817 codec) 音频桥
 *
 * x7 没有独立音频引擎：播放全部委托给 VideoBridge 的 ffmpeg|aplay 子进程。
 * 本类在委托之外，补齐「真正的系统音量」读写：
 *
 *   读：sys_config <key>（8ms，不碰声卡，不会挂死）
 *   写：amixer cset numid=<N> <曲线值>（15ms）+ sys_config <key> <pct> 落盘（8ms）
 *
 * 曲线与控件号对齐厂商 HAL（/usr/bin/hal-audio + libydhal_devices.so），
 * 详见 Audio.cpp 顶部注释。命令全部在后台音量线程里跑，JS 线程只读缓存。
 */

#include "jqutil_v2/jqutil.h"
#include "Video/Video.h"

#include <atomic>
#include <cstdint>
#include <mutex>
#include <string>
#include <thread>

class AudioBridge : public JQUTIL_NS::JQBaseObject {
public:
    AudioBridge();
    ~AudioBridge() override;

    // ── 播放控制（委托给 VideoBridge 的 ffmpeg|aplay 引擎）──
    void play(JQUTIL_NS::JQFunctionInfo& info);
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);

    // ── 状态查询 ────────────────────────────────────────────
    void getState(JQUTIL_NS::JQFunctionInfo& info);
    void poll(JQUTIL_NS::JQFunctionInfo& info);

    // ── 音量 ────────────────────────────────────────────────
    void setVolume(JQUTIL_NS::JQFunctionInfo& info);        // (0.0~1.0) → 系统音量，返回 bool
    void getSystemVolume(JQUTIL_NS::JQFunctionInfo& info);  // → { ok, volume, device, key, raw, source, reason, ageMs }
    void setSystemVolume(JQUTIL_NS::JQFunctionInfo& info);  // (0~100) → bool

    // ── 输出设备 ────────────────────────────────────────────
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    VideoBridge* video;

    // ── 后台音量监视 ────────────────────────────────────────
    // 所有取音量的命令（sys_config / amixer / bluealsa-aplay）都只在这个线程里跑，
    // JS 线程的 getSystemVolume() 只读下面的缓存，绝不阻塞。
    std::thread          vol_thread_;
    std::atomic<bool>    vol_thread_run_{false};
    std::atomic<int64_t> vol_last_query_ms_{0};   // 最近一次被 JS 查询的时间
    std::atomic<int64_t> vol_updated_ms_{0};      // 缓存刷新时间
    std::atomic<bool>    vol_ok_{false};
    std::atomic<int>     vol_percent_{-1};
    std::atomic<int>     vol_raw_{-1};
    std::mutex           vol_mutex_;
    std::string          vol_device_, vol_key_, vol_source_, vol_reason_;

    void ensureVolumeMonitor();
    void volumeMonitorFn();
    void refreshVolumeCache();
    void storeVolumeCache(int percent, int raw, bool ok,
                          const std::string& device, const std::string& key,
                          const std::string& source, const std::string& reason);
};

#pragma once

/**
 * Audio.hpp — LoliAPP a6/uclibc 独立音频播放引擎（Speaker 侧载）
 *
 * 适用范围：设备内置扬声器。蓝牙、耳机、LINEOUT 外接设备不在本指南范围内。
 *
 * 已确认链路：
 *   侧载音频 → ffmpeg 解码/重采样 → PCM s16le 48k/2ch
 *            → 本进程增益线程（软件音量，HAL 音量驱动）
 *            → ffmpeg 输出 → ALSA hw:0,0 → 内置扬声器
 *
 * 为什么不用 aplay/tinyplay：
 *   - a6 无 aplay 链路（s6 才用 aplay）
 *   - tinyplay /dev/stdin 段错误，不能做流式播放器
 *
 * 音量规则（HAL 音量侧载）：
 *   - hal-audio-volume volum 输出 TEST 行中的 volume=NN（0~100），
 *     轮询线程周期读取（超时 1.5s > 命令内部 1s timeout）
 *   - 只采信 is_okay=1 的 TEST 行；is_okay=0（hal 调用失败）视为无效，
 *     回退保留上次音量 / 默认满音量，避免误压低音量成静音
 *   - 线性增益 G = (V/100)²（dB = 40·log10(V/100)）
 *   - 再乘以 JS setVolume 传入的附加增益
 *   - 增益在 PCM 流中逐采样线性渐变（满幅 ~21ms@48k），
 *     静音↔非静音不产生爆音；音量变化绝不重启 ffmpeg（会断音）
 *
 * 进程拓扑：
 *   ffmpeg(A,解码) ──匿名管道──▶ 增益线程(本进程) ──匿名管道──▶ ffmpeg(B,ALSA)
 *     -progress FIFO ──▶ progressReader 线程
 *   SIGSTOP/SIGCONT 同时作用于 A/B 实现暂停/恢复
 */

#include "jqutil_v2/jqutil.h"
#include "loli_log.h"

#include <string>
#include <vector>
#include <thread>
#include <mutex>
#include <atomic>
#include <queue>
#include <cstdint>
#include <sys/types.h>

// ============================================================
//  事件
// ============================================================

enum class AudioEventType {
    PROGRESS,
    END,
    ERROR,
    STATE_CHANGE
};

struct AudioEvent {
    AudioEventType type;
    int64_t  position = 0;   // ms (PROGRESS)
    int64_t  duration = 0;   // ms (PROGRESS)
    std::string message;     // ERROR
    std::string state;       // STATE_CHANGE: "playing"|"paused"|"stopped"
};

// ============================================================
//  AudioBridge
// ============================================================

class AudioBridge : public JQUTIL_NS::JQBaseObject {
public:
    AudioBridge();
    ~AudioBridge() override;

    // ── 播放控制 ────────────────────────────────────────────
    void play(JQUTIL_NS::JQFunctionInfo& info);     // (path [, startMs])
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);     // (ms)
    void stop(JQUTIL_NS::JQFunctionInfo& info);

    // ── 状态查询 ────────────────────────────────────────────
    void getState(JQUTIL_NS::JQFunctionInfo& info);
    // → { playing, paused, position(ms), duration(ms) }

    // ── 事件轮询 ────────────────────────────────────────────
    void poll(JQUTIL_NS::JQFunctionInfo& info);
    // → [ {type, position, duration, message, state}, ... ]

    // ── 音频输出 ────────────────────────────────────────────
    void setVolume(JQUTIL_NS::JQFunctionInfo& info);      // (0.0~1.0) JS 附加增益
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info); // 仅支持 hw:0,0
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // ── 进程句柄 ────────────────────────────────────────────
    pid_t ffmpeg_pid_ = -1;   // 解码端 ffmpeg
    pid_t alsa_pid_   = -1;   // ALSA 输出端 ffmpeg

    // 增益线程管道：ffmpeg(A) → 本进程 → ffmpeg(B)
    int pcm_pipe_read_  = -1;   // 增益线程读端（A 的 PCM 输出）
    int gain_pipe_write_ = -1;  // 增益线程写端（B 的 PCM 输入）

    // ── 进度管道 ────────────────────────────────────────────
    // ffmpeg -progress /tmp/loli_audio_prog.fifo → progress_reader 线程
    static constexpr const char* PROGRESS_FIFO = "/tmp/loli_audio_prog.fifo";

    // ── 状态 ────────────────────────────────────────────────
    std::atomic<bool>    is_playing_{false};
    std::atomic<bool>    is_paused_{false};
    std::atomic<int64_t> pos_ms_{0};
    std::atomic<int64_t> duration_ms_{0};

    // 当前播放的文件路径（seek/restart 时用）
    std::string current_path_;
    int64_t     current_start_ms_ = 0;   // 最近一次 play/seek 的起点

    // 暂停时间戳（用于 pos 修正）
    int64_t pause_at_ms_ = 0;
    int64_t paused_acc_ms_ = 0;

    // ── 音量（增益线程 / HAL 音量线程 / setVolume 三方共享） ──
    // 硬件 mixer 保持不动（tinymix DAC LINEOUT/HPMIX 是 codec 增益），
    // 侧载音量统一在 PCM 软件层完成。
    std::mutex gain_mutex_;
    double target_gain_ = 1.0;   // 期望增益：js_gain × (V/100)²
    double js_gain_     = 1.0;   // JS setVolume 附加增益
    int    hal_volume_  = -1;    // 最近一次 HAL 音量 V（0~100）

    // ── 音频设备（a6 固定内置扬声器 hw:0,0） ────────────────
    std::string audio_device_;  // 信息用（持久化自 audio_device.cfg）

    // ── 线程 ────────────────────────────────────────────────
    std::thread gain_thread_;        // PCM 实时增益
    std::thread hal_volume_thread_;  // HAL 音量轮询（~200ms）
    std::thread progress_reader_thread_;
    std::thread monitor_thread_;
    std::atomic<bool> threads_running_{false};

    void gainFn();
    void halVolumeFn();
    void progressReaderFn();
    void monitorFn();

    // ── 事件队列（线程安全） ─────────────────────────────────
    std::mutex              event_mutex_;
    std::queue<AudioEvent>  event_queue_;
    void pushEvent(AudioEvent evt);

    // ── 内部操作 ────────────────────────────────────────────
    void stopInternal();    // kill 两个进程 + join 线程 + 重置状态
    bool startProcesses(const std::string& path, int64_t startMs);
    void startThreads();

    // 从 ffprobe 异步获取时长
    void probeDurationAsync(const std::string& path);

    // HAL 音量读取（hal-audio-volume 输出解析 volume=NN）
    int readHalVolumeOnce(int timeoutMs);

    // 扬声器状态检查（hal-audio-state → is_speaker_on）
    // 返回 1=开启 0=关闭 -1=未知（命令缺失等）
    int checkSpeakerOn();

    static int64_t nowMs();
};

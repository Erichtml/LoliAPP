#pragma once

/**
 * Audio.hpp — LoliAPP 独立音频播放引擎
 *
 * 实现原理：
 *  - ffmpeg 子进程：解码任意格式 → PCM s16le → stdout 管道
 *                   同时写 -progress 到命名管道，提供准确的实时进度
 *  - aplay  子进程：从管道读 PCM，输出到 ALSA / 蓝牙 bluealsa
 *  - progress_reader 线程：读 ffmpeg -progress 命名管道，更新 pos_ms_
 *  - monitor 线程：waitpid(WNOHANG) 检测 ffmpeg 自然结束，推 END 事件
 *
 * JS 侧通过 poll() 轮询事件队列（与 Fetch.downloadPoll 相同模式）。
 * 暂停/恢复：SIGSTOP/SIGCONT 同时作用于 ffmpeg 和 aplay 两个 pid。
 * Seek：kill 两者后用 -ss 重启，准确定位。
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
    void setVolume(JQUTIL_NS::JQFunctionInfo& info);      // (0.0~1.0)
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info); // (deviceName)
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // ── 进程句柄 ────────────────────────────────────────────
    pid_t   ffmpeg_pid_  = -1;
    pid_t   aplay_pid_   = -1;

    // 音频管道：ffmpeg stdout → aplay stdin
    int     pipe_read_  = -1;   // aplay 读端
    int     pipe_write_ = -1;   // ffmpeg 写端（父进程不持有，仅用于生命周期管理）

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

    // ── 音频设备 ────────────────────────────────────────────
    std::string audio_device_;  // 空=自动探测
    std::string getAlsaDevice();

    // ── 线程 ────────────────────────────────────────────────
    std::thread progress_reader_thread_;
    std::thread monitor_thread_;
    std::atomic<bool> threads_running_{false};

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

    static int64_t nowMs();
};

/**
 * Audio.cpp — LoliAPP 独立音频播放引擎实现
 */

#define LOG_MODULE "Audio"
#include "loli_log.h"
#include "Audio.hpp"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <ctime>
#include <cassert>

#include <unistd.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>
#include <dirent.h>

// 注意：loli_log_l 的签名是 (level, fmt, ...)，没有 module 参数，
// 模块名必须拼进格式串（与 loli_log.h 的 VLOG 宏同款写法）。
// 旧写法把 "Audio" 当格式串、真实消息被当成了可变参数丢弃，只输出 "[I] Audio"。
#define ALOG_I(fmt, ...) loli_log_l(LOG_ALL,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_W(fmt, ...) loli_log_l(LOG_ERR,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_E(fmt, ...) loli_log_l(LOG_ERR,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_D(fmt, ...) loli_log_l(LOG_ALL,   "[Audio] " fmt, ##__VA_ARGS__)
#define ALOG_F(fmt, ...) loli_log_l(LOG_FATAL, "[Audio] " fmt, ##__VA_ARGS__)

// ============================================================
//  工具
// ============================================================

static bool isNumericProcName(const char* name) {
    if (!name || !*name) return false;
    for (const char* p = name; *p; ++p) {
        if (*p < '0' || *p > '9') return false;
    }
    return true;
}

static std::string readProcCmdline(pid_t pid) {
    char path[64];
    snprintf(path, sizeof(path), "/proc/%d/cmdline", (int)pid);
    FILE* f = fopen(path, "rb");
    if (!f) return "";
    char buf[4096];
    size_t n = fread(buf, 1, sizeof(buf) - 1, f);
    fclose(f);
    if (n == 0) return "";
    buf[n] = '\0';
    std::string cmd(buf, n);
    for (char& ch : cmd) {
        if (ch == '\0') ch = ' ';
    }
    return cmd;
}

static bool isStaleCviAudioProcess(const std::string& cmd) {
    if (cmd.empty()) return false;
    if (cmd.find("aplay") != std::string::npos) return true;
    if (cmd.find("ffmpeg") != std::string::npos &&
        cmd.find("-nostdin -hide_banner -loglevel error -i") != std::string::npos) {
        return true;
    }
    if (cmd.find("ffmpeg") != std::string::npos &&
        cmd.find("/tmp/loli_audio_prog.fifo") != std::string::npos) {
        return true;
    }
    if (cmd.find("/tmp/loli_audio_s6.fifo") != std::string::npos &&
        cmd.find("aplay") != std::string::npos) {
        return true;
    }
    return false;
}

static void killStaleCviAudioProcesses(const char* reason) {
    DIR* dir = opendir("/proc");
    if (!dir) {
        ALOG_W("清理旧音频进程失败: opendir(/proc): %s", strerror(errno));
        return;
    }

    int killed = 0;
    const pid_t self = getpid();
    struct dirent* entry = nullptr;
    while ((entry = readdir(dir)) != nullptr) {
        if (!isNumericProcName(entry->d_name)) continue;
        pid_t pid = (pid_t)atoi(entry->d_name);
        if (pid <= 1 || pid == self) continue;
        std::string cmd = readProcCmdline(pid);
        if (!isStaleCviAudioProcess(cmd)) continue;
        ALOG_W("%s: kill stale audio pid=%d cmd=%s", reason, (int)pid, cmd.c_str());
        if (kill(pid, SIGKILL) == 0) ++killed;
    }
    closedir(dir);
    ALOG_I("%s: 清理旧音频进程完成 killed=%d", reason, killed);
    usleep(100000);
}

int64_t AudioBridge::nowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000LL + ts.tv_nsec / 1000000LL;
}

// ============================================================
//  构造 / 析构
// ============================================================

AudioBridge::AudioBridge() {
    loli_log_init();
    // 读持久化音频设备配置（与 Video 模块共用同一配置文件）
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "r");
    if (f) {
        char buf[256] = {0};
        if (fgets(buf, sizeof(buf), f)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) audio_device_ = buf;
        }
        fclose(f);
    }
    ALOG_I("AudioBridge 初始化，设备=%s",
           audio_device_.empty() ? "自动" : audio_device_.c_str());
}

AudioBridge::~AudioBridge() {
    ALOG_I("AudioBridge 析构");
    stopInternal();
}

// ============================================================
//  ALSA 设备探测（10s 缓存）
// ============================================================

std::string AudioBridge::getAlsaDevice() {
    if (!audio_device_.empty()) return audio_device_;

    static std::string cached;
    static time_t last_check = 0;
    time_t now_t = time(nullptr);
    if (!cached.empty() && (now_t - last_check) < 10)
        return cached;
    last_check = now_t;

    // 探测蓝牙 A2DP 设备
    FILE* fp = popen(
        "bluealsa-aplay -L 2>/dev/null | grep 'PROFILE=a2dp' | head -1 "
        "| sed 's/.*DEV=\\([^,]*\\).*/\\1/'",
        "r");
    if (fp) {
        char buf[64] = {};
        if (fgets(buf, sizeof(buf), fp)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) == 17) {  // MAC 地址固定 17 字符
                cached = "bluealsa:DEV=";
                cached += buf;
                cached += ",PROFILE=a2dp";
                pclose(fp);
                ALOG_D("自动选择蓝牙: %s", cached.c_str());
                return cached;
            }
        }
        pclose(fp);
    }

    cached = "default";
    return cached;
}

// ============================================================
//  事件队列
// ============================================================

void AudioBridge::pushEvent(AudioEvent evt) {
    std::lock_guard<std::mutex> lk(event_mutex_);
    // 最多保留 64 个事件，避免无人消费时内存无限增长
    if (event_queue_.size() < 64) {
        event_queue_.push(std::move(evt));
    }
}

// ============================================================
//  进度读取线程
//
//  读取 ffmpeg -progress 输出的命名管道，解析 out_time_ms。
//  格式（每 ~500ms 一帧）：
//    out_time_us=2000000
//    out_time_ms=2000
//    out_time=00:00:02.000000
//    progress=continue   ← 每组最后一行
//    ...
//    progress=end        ← 播放自然结束
// ============================================================

void AudioBridge::progressReaderFn() {
    ALOG_D("progressReaderFn 启动");

    // 以阻塞读方式打开 FIFO（会等待 ffmpeg 打开写端）
    int fd = open(PROGRESS_FIFO, O_RDONLY);
    if (fd < 0) {
        ALOG_E("打开 progress FIFO 失败: %s", strerror(errno));
        return;
    }

    FILE* fp = fdopen(fd, "r");
    if (!fp) {
        close(fd);
        ALOG_E("fdopen progress FIFO 失败");
        return;
    }

    char line[256];
    while (threads_running_.load() && fgets(line, sizeof(line), fp)) {
        line[strcspn(line, "\r\n")] = '\0';

        if (strncmp(line, "out_time_ms=", 12) == 0) {
            int64_t t = (int64_t)atoll(line + 12);
            // ffmpeg 的 out_time_ms 单位是微秒(microseconds)，需除以 1000 转为毫秒
            if (t >= 0) pos_ms_.store(t / 1000);

        } else if (strncmp(line, "Duration: ", 10) == 0) {
            // ffmpeg 有时也把 duration 写进 progress（实际不多见）
            // 主要靠 ffprobe 取，这里是补充
        } else if (strcmp(line, "progress=end") == 0) {
            ALOG_I("progress=end 检测到播放自然结束");
            AudioEvent evt;
            evt.type = AudioEventType::END;
            pushEvent(evt);
            break;
        }
        // progress=continue → 忽略，继续读
    }

    fclose(fp);
    is_playing_.store(false);
    ALOG_D("progressReaderFn 退出");
}

// ============================================================
//  监控线程（备用结束检测 + pid 回收）
//
//  等待 ffmpeg 进程退出；如果是自然退出（WIFEXITED）且 progressReader
//  没有先推 END 事件，则这里推一个 END 事件（双保险）。
// ============================================================

void AudioBridge::monitorFn() {
    ALOG_D("monitorFn 启动，ffmpeg_pid=%d", (int)ffmpeg_pid_);

    while (threads_running_.load()) {
        usleep(200000);  // 200ms 轮询
        if (ffmpeg_pid_ <= 0) break;

        int st;
        pid_t r = waitpid(ffmpeg_pid_, &st, WNOHANG);
        if (r == 0) continue;  // 还在跑
        if (r < 0) break;      // 出错（进程已被其他地方回收）

        // 进程退出
        ffmpeg_pid_ = -1;

        if (WIFEXITED(st) || WIFSIGNALED(st)) {
            bool natural = WIFEXITED(st) && (WEXITSTATUS(st) == 0);
            ALOG_I("ffmpeg 退出: exit=%d sig=%d natural=%d",
                   WIFEXITED(st) ? WEXITSTATUS(st) : -1,
                   WIFSIGNALED(st) ? WTERMSIG(st) : -1,
                   (int)natural);
            if (natural) {
                // progressReaderFn 已经推了 END，这里不重复推
                // 但如果它没推（异常路径），则在这里补一个
                // 用一个 500ms 的等待判断事件队列
                usleep(500000);
                // 暂无简单方法判断是否已有 END，所以这里多推一个
                // JS 侧 poll() 处理时对多余 END 去重即可
                if (!is_playing_.load()) {
                    AudioEvent evt;
                    evt.type = AudioEventType::END;
                    pushEvent(evt);
                }
            }
        }
        break;
    }

    ALOG_D("monitorFn 退出");
}

// ============================================================
//  ffprobe 异步获取时长
// ============================================================

void AudioBridge::probeDurationAsync(const std::string& path) {
    std::thread([this, path]() {
        char cmd[4096];
        // ffprobe 输出纯数字秒数
        snprintf(cmd, sizeof(cmd),
            "ffprobe -v quiet -show_entries format=duration "
            "-of csv=p=0 \"%s\" 2>/dev/null",
            path.c_str());
        FILE* fp = popen(cmd, "r");
        if (!fp) return;
        char buf[64] = {0};
        if (fgets(buf, sizeof(buf), fp)) {
            double sec = atof(buf);
            if (sec > 0) {
                int64_t ms = (int64_t)(sec * 1000.0);
                duration_ms_.store(ms);
                ALOG_I("ffprobe 时长: %.2fs (%lldms)", sec, (long long)ms);
                // 同时推一个进度事件让 JS 侧及时感知到 duration 更新
                AudioEvent evt;
                evt.type     = AudioEventType::PROGRESS;
                evt.position = pos_ms_.load();
                evt.duration = ms;
                pushEvent(evt);
            }
        }
        pclose(fp);
    }).detach();
}

// ============================================================
//  停止内部（清理进程、线程、管道）
// ============================================================

void AudioBridge::stopInternal() {
    ALOG_D("stopInternal");
    threads_running_.store(false);

    // 先杀 ffmpeg（它关闭写端后 aplay 读到 EOF 会自然退出）
    if (ffmpeg_pid_ > 0) {
        kill(ffmpeg_pid_, SIGKILL);
        waitpid(ffmpeg_pid_, nullptr, 0);
        ffmpeg_pid_ = -1;
    }

    // 关闭管道（促使 aplay stdin 得到 EOF 尽快退出）
    if (pipe_write_ >= 0) { close(pipe_write_); pipe_write_ = -1; }
    if (pipe_read_  >= 0) { close(pipe_read_);  pipe_read_  = -1; }

    // 等 aplay 自然退出（最多 1s）；超时就强杀
    if (aplay_pid_ > 0) {
        for (int i = 0; i < 10; i++) {
            int st;
            if (waitpid(aplay_pid_, &st, WNOHANG) > 0) {
                aplay_pid_ = -1; break;
            }
            usleep(100000);
        }
        if (aplay_pid_ > 0) {
            kill(aplay_pid_, SIGKILL);
            waitpid(aplay_pid_, nullptr, 0);
            aplay_pid_ = -1;
        }
    }

    // join 线程（线程内会检测 threads_running_ 退出）
    if (progress_reader_thread_.joinable()) progress_reader_thread_.join();
    if (monitor_thread_.joinable())         monitor_thread_.join();

    // 清理 FIFO
    unlink(PROGRESS_FIFO);

    is_playing_.store(false);
    is_paused_.store(false);
    pos_ms_.store(0);
    pause_at_ms_   = 0;
    paused_acc_ms_ = 0;
}

// ============================================================
//  启动进程（ffmpeg + aplay）
// ============================================================

bool AudioBridge::startProcesses(const std::string& path, int64_t startMs) {
    std::string dev = getAlsaDevice();
    ALOG_I("startProcesses: path=%s startMs=%lld dev=%s",
           path.c_str(), (long long)startMs, dev.c_str());

    // 创建进度 FIFO
    unlink(PROGRESS_FIFO);
    if (mkfifo(PROGRESS_FIFO, 0666) < 0 && errno != EEXIST) {
        ALOG_W("mkfifo 失败: %s", strerror(errno));
        // 继续运行，只是没有准确进度了
    }

    // 创建音频传输管道：ffmpeg stdout → aplay stdin
    int pfd[2];
    if (pipe(pfd) < 0) {
        ALOG_E("pipe: %s", strerror(errno));
        return false;
    }

    // ── fork ffmpeg ──────────────────────────────────────────
    pid_t fpid = fork();
    if (fpid < 0) {
        ALOG_E("fork ffmpeg: %s", strerror(errno));
        close(pfd[0]); close(pfd[1]); return false;
    }

    if (fpid == 0) {
        // 子进程：ffmpeg
        setsid();
        close(STDIN_FILENO);
        // stdout → 管道写端（音频 PCM）
        dup2(pfd[1], STDOUT_FILENO);
        close(pfd[0]); close(pfd[1]);
        // stderr → 日志文件
        int lfd = open(LOLI_LOG_PATH,
                       O_WRONLY | O_CREAT | O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        // 构建参数（避免 shell 注入，使用 execvp）
        std::vector<const char*> args;
        args.push_back("ffmpeg");
        args.push_back("-y");

        // Seek 起点
        char ssStr[32] = "";
        if (startMs > 0) {
            snprintf(ssStr, sizeof(ssStr), "%.3f", startMs / 1000.0);
            args.push_back("-ss");
            args.push_back(ssStr);
        }

        args.push_back("-i");
        args.push_back(path.c_str());

        // 全局选项
        args.push_back("-nostdin");
        args.push_back("-v"); args.push_back("warning");

        // 输出：PCM → stdout（pipe:1）
        args.push_back("-vn");
        args.push_back("-af"); args.push_back("aresample=44100");
        args.push_back("-c:a"); args.push_back("pcm_s16le");
        args.push_back("-f"); args.push_back("s16le");
        args.push_back("-ar"); args.push_back("44100");
        args.push_back("-ac"); args.push_back("2");

        // 进度输出 → FIFO（每 500ms 一次）
        args.push_back("-progress");
        args.push_back(PROGRESS_FIFO);

        // 隐藏 stats（避免与 progress 格式冲突）
        args.push_back("-nostats");

        // 输出到 stdout
        args.push_back("pipe:1");
        args.push_back(nullptr);

        execvp("ffmpeg", const_cast<char* const*>(args.data()));
        fprintf(stderr, "[Audio] execvp ffmpeg 失败: %s\n", strerror(errno));
        _exit(1);
    }

    // ── 父进程：记录写端（不需要它，但先保留以便 stopInternal 关闭）
    close(pfd[1]);  // 父进程关闭写端；ffmpeg 独占写端
    // 注：pipe_write_ 在 fork 前已经关闭，这里不需要额外保存

    // ── fork aplay ───────────────────────────────────────────
    pid_t apid = fork();
    if (apid < 0) {
        ALOG_E("fork aplay: %s", strerror(errno));
        kill(fpid, SIGKILL); waitpid(fpid, nullptr, 0);
        close(pfd[0]);
        return false;
    }

    if (apid == 0) {
        // 子进程：aplay
        setsid();
        // stdin → 管道读端（PCM 来自 ffmpeg）
        dup2(pfd[0], STDIN_FILENO);
        close(pfd[0]);
        // stdout/stderr → 日志
        int lfd = open(LOLI_LOG_PATH,
                       O_WRONLY | O_CREAT | O_APPEND, 0644);
        if (lfd >= 0) {
            dup2(lfd, STDOUT_FILENO);
            dup2(lfd, STDERR_FILENO);
            close(lfd);
        }

        execlp("aplay", "aplay",
               "-f", "S16_LE", "-r", "44100", "-c", "2",
               "-D", dev.c_str(),
               "-",
               (char*)nullptr);
        fprintf(stderr, "[Audio] execvp aplay 失败: %s\n", strerror(errno));
        _exit(1);
    }

    // 父进程关闭读端（aplay 独占）
    close(pfd[0]);

    ffmpeg_pid_ = fpid;
    aplay_pid_  = apid;
    pipe_read_  = -1;   // 已交给 aplay
    pipe_write_ = -1;   // 已交给 ffmpeg

    ALOG_I("ffmpeg pid=%d  aplay pid=%d  dev=%s", (int)fpid, (int)apid, dev.c_str());
    return true;
}

// ============================================================
//  启动监控线程
// ============================================================

void AudioBridge::startThreads() {
    threads_running_.store(true);
    progress_reader_thread_ = std::thread(&AudioBridge::progressReaderFn, this);
    monitor_thread_         = std::thread(&AudioBridge::monitorFn,         this);
}

// ============================================================
//  JS API：play(path [, startMs])
// ============================================================

void AudioBridge::play(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        JS_ThrowTypeError(ctx, "Audio.play: 需要路径参数");
        return;
    }
    const char* pc = JS_ToCString(ctx, info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string path = pc;
    JS_FreeCString(ctx, pc);

    int64_t startMs = 0;
    if (info.Length() >= 2) {
        int32_t v = 0; JS_ToInt32(ctx, &v, info[1]); startMs = (int64_t)v;
    }

    ALOG_I("play: \"%s\" startMs=%lld", path.c_str(), (long long)startMs);

    killStaleCviAudioProcesses("Audio.play");
    stopInternal();

    current_path_      = path;
    current_start_ms_  = startMs;
    pos_ms_.store(startMs);
    duration_ms_.store(0);  // 异步更新

    if (!startProcesses(path, startMs)) {
        AudioEvent err;
        err.type    = AudioEventType::ERROR;
        err.message = "启动 ffmpeg/aplay 失败";
        pushEvent(err);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    startThreads();
    is_playing_.store(true);
    is_paused_.store(false);
    paused_acc_ms_ = 0;
    pause_at_ms_   = 0;

    // 异步获取时长
    probeDurationAsync(path);

    // 状态变更事件
    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "playing";
    pushEvent(evt);

    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// ============================================================
//  JS API：pause()
// ============================================================

void AudioBridge::pause(JQUTIL_NS::JQFunctionInfo& info) {
    if (!is_playing_.load() || is_paused_.load()) return;

    // 先停 ffmpeg（解码），再停 aplay（播放）
    // 顺序：先停 ffmpeg 避免管道再写入，再停 aplay 让它保留当前缓冲
    if (ffmpeg_pid_ > 0) kill(ffmpeg_pid_, SIGSTOP);
    if (aplay_pid_  > 0) kill(aplay_pid_,  SIGSTOP);

    is_paused_.store(true);
    pause_at_ms_ = nowMs();
    ALOG_I("pause");

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "paused";
    pushEvent(evt);
}

// ============================================================
//  JS API：resume()
// ============================================================

void AudioBridge::resume(JQUTIL_NS::JQFunctionInfo& info) {
    if (!is_playing_.load() || !is_paused_.load()) return;

    // 先恢复 aplay（开始消费缓冲），再恢复 ffmpeg（继续解码）
    if (aplay_pid_  > 0) kill(aplay_pid_,  SIGCONT);
    if (ffmpeg_pid_ > 0) kill(ffmpeg_pid_, SIGCONT);

    if (pause_at_ms_ > 0) {
        paused_acc_ms_ += nowMs() - pause_at_ms_;
        pause_at_ms_ = 0;
    }
    is_paused_.store(false);
    ALOG_I("resume");

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "playing";
    pushEvent(evt);
}

// ============================================================
//  JS API：seek(ms)
// ============================================================

void AudioBridge::seek(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int32_t ms = 0; JS_ToInt32(ctx, &ms, info[0]);
    if (ms < 0) ms = 0;
    ALOG_I("seek(%dms)", ms);

    if (current_path_.empty()) {
        ALOG_W("seek: 无当前播放文件");
        return;
    }

    // 停止旧进程
    stopInternal();

    // 重置状态并重启
    current_start_ms_  = (int64_t)ms;
    pos_ms_.store((int64_t)ms);
    paused_acc_ms_ = 0;
    pause_at_ms_   = 0;

    if (!startProcesses(current_path_, (int64_t)ms)) {
        AudioEvent err;
        err.type    = AudioEventType::ERROR;
        err.message = "seek 重启失败";
        pushEvent(err);
        return;
    }

    startThreads();
    is_playing_.store(true);
    is_paused_.store(false);

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "playing";
    pushEvent(evt);
}

// ============================================================
//  JS API：stop()
// ============================================================

void AudioBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    ALOG_I("stop");
    stopInternal();
    current_path_.clear();

    AudioEvent evt;
    evt.type  = AudioEventType::STATE_CHANGE;
    evt.state = "stopped";
    pushEvent(evt);
}

// ============================================================
//  JS API：getState() → {playing, paused, position, duration}
// ============================================================

void AudioBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();

    int64_t pos = pos_ms_.load();
    int64_t dur = duration_ms_.load();

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "playing",  JS_NewBool(ctx,  is_playing_.load()));
    JS_SetPropertyStr(ctx, obj, "paused",   JS_NewBool(ctx,  is_paused_.load()));
    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, dur));
    info.GetReturnValue().Set(obj);
}

// ============================================================
//  JS API：poll() → 事件数组（drain）
// ============================================================

void AudioBridge::poll(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    uint32_t idx = 0;

    std::queue<AudioEvent> drain;
    {
        std::lock_guard<std::mutex> lk(event_mutex_);
        std::swap(drain, event_queue_);
    }

    // 对 END 事件去重（monitorFn 可能重复推）
    bool end_pushed = false;

    while (!drain.empty()) {
        AudioEvent& e = drain.front();

        if (e.type == AudioEventType::END) {
            if (end_pushed) { drain.pop(); continue; }
            end_pushed = true;
        }

        JSValue obj = JS_NewObject(ctx);
        switch (e.type) {
            case AudioEventType::PROGRESS:
                JS_SetPropertyStr(ctx, obj, "type",     JS_NewString(ctx, "progress"));
                JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, e.position));
                JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, e.duration));
                break;
            case AudioEventType::END:
                JS_SetPropertyStr(ctx, obj, "type", JS_NewString(ctx, "end"));
                break;
            case AudioEventType::ERROR:
                JS_SetPropertyStr(ctx, obj, "type",    JS_NewString(ctx, "error"));
                JS_SetPropertyStr(ctx, obj, "message", JS_NewString(ctx, e.message.c_str()));
                break;
            case AudioEventType::STATE_CHANGE:
                JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "stateChange"));
                JS_SetPropertyStr(ctx, obj, "state", JS_NewString(ctx, e.state.c_str()));
                break;
        }
        JS_DefinePropertyValueUint32(ctx, arr, idx++, obj, JS_PROP_C_W_E);
        drain.pop();
    }

    // 始终附加一个当前进度（方便 JS 不订阅 PROGRESS 事件也能知道位置）
    // 只在播放中时附加
    if (is_playing_.load()) {
        JSValue prog = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, prog, "type",     JS_NewString(ctx, "progress"));
        JS_SetPropertyStr(ctx, prog, "position", JS_NewInt64(ctx, pos_ms_.load()));
        JS_SetPropertyStr(ctx, prog, "duration", JS_NewInt64(ctx, duration_ms_.load()));
        JS_DefinePropertyValueUint32(ctx, arr, idx++, prog, JS_PROP_C_W_E);
    }

    info.GetReturnValue().Set(arr);
}

// ============================================================
//  JS API：setVolume(0.0~1.0)
// ============================================================

void AudioBridge::setVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    double vol = 1.0;
    JS_ToFloat64(ctx, &vol, info[0]);
    if (vol < 0.0) vol = 0.0;
    if (vol > 1.0) vol = 1.0;
    int pct = (int)(vol * 100.0);
    char cmd[128];
    snprintf(cmd, sizeof(cmd),
        "amixer -q sset Master %d%% 2>>" LOLI_LOG_PATH, pct);
    if (system(cmd) != 0)
        ALOG_W("amixer 失败，音量可能未生效");
    else
        ALOG_I("音量设置 %.2f (%d%%)", vol, pct);
}

// ============================================================
//  JS API：setAudioOutput / getAudioOutput / listAudioDevices
// ============================================================

void AudioBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    audio_device_ = p;
    JS_FreeCString(ctx, p);
    // 持久化
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "w");
    if (f) { fprintf(f, "%s\n", audio_device_.c_str()); fclose(f); }
    ALOG_I("音频输出设备: %s", audio_device_.c_str());
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void AudioBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), audio_device_.c_str()));
}

void AudioBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    // 蓝牙 A2DP
    FILE* bt = popen("bluealsa-aplay -L 2>/dev/null", "r");
    if (bt) {
        char buf[256];
        while (fgets(buf, sizeof(buf), bt)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strncmp(buf, "bluealsa:", 9) != 0 || !strstr(buf, "a2dp")) continue;
            std::string pcm(buf);
            std::string label = "蓝牙 A2DP: ";
            size_t s = pcm.find("DEV="), e = pcm.find(",", s);
            if (s != std::string::npos && e != std::string::npos)
                label += pcm.substr(s + 4, e - s - 4);
            JSValue obj = JS_NewObject(ctx);
            JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, pcm.c_str()));
            JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "bt"));
            JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, label.c_str()));
            JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
        }
        pclose(bt);
    }

    // ALSA 声卡
    FILE* al = popen("aplay -l 2>/dev/null | grep '^card' | head -4", "r");
    if (al) {
        char buf[256];
        while (fgets(buf, sizeof(buf), al)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            int cardN = -1, devM = 0;
            sscanf(buf, "card %d:", &cardN);
            char* dp = strstr(buf, "device ");
            if (dp) sscanf(dp, "device %d:", &devM);
            if (cardN < 0) continue;
            char devName[32]; snprintf(devName, sizeof(devName), "hw:%d,%d", cardN, devM);
            std::string label = "声卡: " + std::string(buf);
            if (label.length() > 40) label = label.substr(0, 40);
            JSValue obj = JS_NewObject(ctx);
            JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, devName));
            JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "alsa"));
            JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, label.c_str()));
            JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
        }
        pclose(al);
    }

    // default
    {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, "default"));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "alsa"));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, "系统默认 (default)"));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
    }

    info.GetReturnValue().Set(arr);
}

// ============================================================
//  模块注册
// ============================================================

JSValue AudioBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Audio");
    tpl->InstanceTemplate()->setObjectCreator([]() { return new AudioBridge(); });

    // 播放控制
    tpl->SetProtoMethod("play",    &AudioBridge::play);
    tpl->SetProtoMethod("pause",   &AudioBridge::pause);
    tpl->SetProtoMethod("resume",  &AudioBridge::resume);
    tpl->SetProtoMethod("seek",    &AudioBridge::seek);
    tpl->SetProtoMethod("stop",    &AudioBridge::stop);

    // 状态 & 事件
    tpl->SetProtoMethod("getState", &AudioBridge::getState);
    tpl->SetProtoMethod("poll",     &AudioBridge::poll);

    // 音频输出
    tpl->SetProtoMethod("setVolume",       &AudioBridge::setVolume);
    tpl->SetProtoMethod("setAudioOutput",  &AudioBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",  &AudioBridge::getAudioOutput);
    tpl->SetProtoMethod("listAudioDevices",&AudioBridge::listAudioDevices);

    return tpl->CallConstructor();
}

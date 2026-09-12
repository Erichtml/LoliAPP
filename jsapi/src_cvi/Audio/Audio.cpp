/**
 * Audio.cpp — LoliAPP 独立音频播放引擎实现
 */

#define LOG_MODULE "Audio"
#include "loli_log.h"
#include "Audio.hpp"
#include "../Video/AudioOutputManager.h"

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
#include <poll.h>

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
    vol_thread_run_.store(false);                       // 先让音量监视线程退出
    if (vol_thread_.joinable()) vol_thread_.join();     // 分片睡 50ms，最多等一小下
    stopInternal();
}

// ============================================================
//  ALSA 设备探测（10s 缓存）
// ============================================================

std::string AudioBridge::getAlsaDevice() {
    if (!audio_device_.empty()) return audio_device_;

    // 复用与视频路径同一套输出探测（AudioOutputManager）。它返回的名字就是
    // /etc/asound.conf 里定义好的 PCM，路由与厂商 youdao_hal_audio_config.json
    // 的 card 映射一致：speaker→hw:1,0(card1)、tc_analog→hw:3,0(card3)、
    // tc_digital→plughw:4,0(card4)、蓝牙→bluealsa。
    // 旧实现只探测「蓝牙，否则 default」，而 asound.conf 把 default 固定成 speaker，
    // 于是插有线耳机时系统声走 card3/card4、音乐却仍从扬声器出——输出到了错的卡。
    AudioOutputManager mgr;
    AudioOutputSnapshot snap = mgr.Scan();
    if (!snap.preferred.name.empty()) {
        ALOG_I("自动选择输出: %s [%s]",
               snap.preferred.name.c_str(), snap.preferred.label.c_str());
        return snap.preferred.name;
    }

    ALOG_I("自动选择输出: fallback 'default'");
    return "default";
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
            // ffmpeg 的 out_time_ms 单位是微秒(microseconds)，需除以 1000 转为毫秒。
            // 注意：-ss 放在 -i 之前属于「输入定位」，ffmpeg 的输出时间戳会从 0 重算，
            // 所以必须加上本次起播的 seek 偏移；否则 seek 之后上报位置会跳回 0，
            // 表现就是「进度条重置、但音乐确实已经被拉到新位置」。
            if (t >= 0) pos_ms_.store(current_start_ms_ + t / 1000);

        } else if (strncmp(line, "Duration: ", 10) == 0) {
            // ffmpeg 有时也把 duration 写进 progress（实际不多见）
            // 主要靠 ffprobe 取，这里是补充
        } else if (strcmp(line, "progress=end") == 0) {
            ALOG_I("progress=end 检测到播放自然结束");
            natural_end_.store(true);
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

        // aplay 先于 ffmpeg 退出 = 输出设备没了（蓝牙断开 / 耳机拔掉 / 声卡被占）：
        // 这是「被打断」，绝不能当成自然播完，否则前端会一路自动切歌。
        if (aplay_pid_ > 0) {
            int ast = 0;
            pid_t ar = waitpid(aplay_pid_, &ast, WNOHANG);
            if (ar == aplay_pid_) {
                aplay_pid_ = -1;
                if (ffmpeg_pid_ > 0) {
                    ALOG_W("aplay 提前退出（输出设备丢失？）exit=%d sig=%d → 判定为被打断",
                           WIFEXITED(ast) ? WEXITSTATUS(ast) : -1,
                           WIFSIGNALED(ast) ? WTERMSIG(ast) : -1);
                    natural_end_.store(false);
                    is_playing_.store(false);
                    kill(ffmpeg_pid_, SIGKILL);   // 别让它继续解码
                }
            }
        }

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
                natural_end_.store(true);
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
    natural_end_.store(false);   // 主动停止/切歌/seek 都不算「自然播完」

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
            int r = waitpid(aplay_pid_, &st, WNOHANG);
            // >0 已退出；<0(ECHILD) 说明已被 monitorFn 收掉，同样可以收工
            if (r != 0) { aplay_pid_ = -1; break; }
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
    natural_end_.store(false);   // 新一轮播放，先撤销上一轮的「自然播完」标记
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
    // ended：本轮是不是真的播到结尾（前端据此区分「下一首」与「被打断→暂停」）
    JS_SetPropertyStr(ctx, obj, "ended",    JS_NewBool(ctx, natural_end_.load()));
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
//  系统音量：与厂商 HAL（SoundPlayer / libydhal_devices.so）同源
//
//  逆向 /usr/lib/libydhal_devices.so（YDAL 音频 HAL）得到的结论：
//    · 系统音量按输出设备分别存成百分比（0~100），落盘 /data/cfg/sys_config.conf，
//      键名 spk_volume / ahs_volume / dhs_volume / bt_volume，
//      由 /usr/bin/sys_config <key> [value] 读写（sysconfig-manager 提供服务）。
//      `sys_config <key> <v>` 只改配置、不会自己落到硬件，必须由调用方写 mixer。
//    · mixer 类输出（扬声器 / 模拟耳机 / 数字耳机）不是线性映射，而是查一张
//      101 项的表（控件为 0~255、0.18dB/step）。实测 80% → 225，与设备上
//      card3(模拟耳机) Master Playback Volume=225、ahs_volume=80 完全吻合。
//    · 蓝牙 A2DP 走 bluealsa 的 "… - A2DP Playback Volume" 控件（AVRCP 绝对音量，
//      量程 0~127）。HAL 对这支控件用的是 amixer_cset 的 force=1 分支：入参是百分比，
//      由 cset 自己换算成 min + (max-min)*p/100。绝不能把百分比当原始值直接写——
//      那样 80% 只到 63%，而且永远到不了 100%（这是之前蓝牙音量"坏了"的原因）。
//  这样 App 自己就能读写真正的系统音量：不再依赖系统级 JSAPI 的 volume 模块，
//  也不会再出现「界面永远 100%、与实际音量无关」的假值。
//  卡号/numid 对齐 /usr/configs/youdao_hal_audio_config.json 的
//  Cherry_Cvitek_1826_V0 profile（speaker card1 numid7、analog_hs card3 numid5）。
// ============================================================

namespace {

// 百分比 → mixer 原始值（取自 HAL .data 0x207a8；0x2093c 的第二份与其完全一致）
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

const char* const kSysConfigPath = "/data/cfg/sys_config.conf";
const char* const kSysConfigBin  = "/usr/bin/sys_config";

std::string TrimStr(const std::string& s) {
    size_t b = s.find_first_not_of(" \t\r\n");
    if (b == std::string::npos) return "";
    size_t e = s.find_last_not_of(" \t\r\n");
    return s.substr(b, e - b + 1);
}

// 单调时钟毫秒（RunCmdCapture 的超时判断用）
int64_t monoMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

// 带超时的命令执行。
// 之前的 popen 有个致命问题：只要子进程卡住（实测设备上 `amixer -c 1 cget` 访问声卡
// 控件会瞬时挂死、>200s 不返回），调用线程就被永久堵住；而音量轮询跑在 JS 主线程上，
// 一堵整个 App 就冻死，随后被 JQuick-Watchdog 杀掉。这里改成 fork/exec + 非阻塞读 +
// poll 超时，到点直接 SIGKILL 子进程，最坏也只阻塞 timeoutMs。
std::string RunCmdCapture(const std::string& cmd, int timeoutMs = 400) {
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
    const int64_t deadline = monoMs() + (timeoutMs > 0 ? timeoutMs : 400);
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
                else if (n == 0) break;                        // EOF：子进程结束
                else if (errno != EAGAIN && errno != EINTR) break;
            }
        } else if (pr < 0 && errno != EINTR) {
            break;
        }
    }
    close(fds[0]);

    if (timedOut) {
        // 注意：本进程 SIGCHLD 被框架设成 SIG_IGN，子进程会被自动回收，waitpid 拿不到
        // 状态；这里只做一次尽力而为的 SIGKILL。
        kill(pid, SIGKILL);
        ALOG_W("命令超时 %dms 已杀掉: %s（已读到 %u 字节）",
               timeoutMs, cmd.c_str(), (unsigned)out.size());
    }
    return out;
}

// 执行 shell 命令。返回值不可靠：miniapp 框架把 SIGCHLD 设为 SIG_IGN，
// 子进程收不上来，system() 会返回 -1（命令本身已执行）。需要判断成败时请回读校验。
int RunCmdSilent(const std::string& cmd) {
    int rc = system(cmd.c_str());
    if (rc == -1 || !WIFEXITED(rc)) return -1;
    return WEXITSTATUS(rc);
}

// 当前输出设备对应的音量载体
struct SysVolTarget {
    bool        ok = false;
    std::string device;    // speaker / analog_hs / digital_hs / bt
    std::string key;       // sys_config 键名
    std::string cardArg;   // amixer 的卡参数："-c 3" 或 "-D bluealsa"
    int         numid = -1;
    bool        useCurve = true;  // true=查 101 项曲线；false=百分比按控件量程换算
    int         vmin = 0;         // 控件量程（仅 useCurve=false 时有意义）
    int         vmax = 0;
    std::string reason;    // 失败原因（便于日志排查）
};

// 对齐 HAL 的 amixer_find_numid_by_name_needle：在指定卡上按控件名关键字找 numid
int FindNumidByNeedle(const std::string& cardArg, const std::string& needle) {
    const std::string out = RunCmdCapture("amixer " + cardArg + " controls 2>/dev/null");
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

// amixer cget 的解析结果
struct MixerControlInfo {
    bool ok = false;
    int  min = 0;
    int  max = 0;
    int  value = 0;
};

// 解析 `amixer <card> cget numid=N`：
//   ; type=INTEGER,access=rw---R--,values=2,min=0,max=127,step=1
//   : values=20,20
// 两个坑：① 类型行里的 values= 是通道数，真正的值在 ": values=" 行；
//        ② dBrange 行里还有 rangemin= / dBminmax-min=，所以量程只在 type 行里找。
MixerControlInfo QueryControl(const std::string& cardArg, int numid) {
    MixerControlInfo info;
    if (numid < 0 || cardArg.empty()) return info;
    const std::string out = RunCmdCapture("amixer " + cardArg + " cget numid=" +
                                          std::to_string(numid) + " 2>/dev/null");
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

    AudioOutputManager mgr;
    const AudioOutputSnapshot snap = mgr.Scan();
    const std::string name = snap.preferred.name;

    // 蓝牙：AudioOutputManager 认出 kBluetooth，或设备名是 bluealsa / MAC 形式
    const bool isBt = (snap.preferred.type == AudioOutputType::kBluetooth) ||
                      (name.rfind("bluealsa", 0) == 0) ||
                      (name.size() >= 17 && name[2] == ':' && name[5] == ':');
    if (isBt) {
        t.device   = "bt";
        t.key      = "bt_volume";
        t.cardArg  = "-D bluealsa";
        t.useCurve = false;   // A2DP 的那支控件是 AVRCP 绝对音量，量程 0~127
        // needle 对齐 HAL（libydhal_devices.so 里是 "A2DP Playback Volum"）
        t.numid    = FindNumidByNeedle(t.cardArg, "A2DP Playback Volum");
        if (t.numid < 0) t.numid = FindNumidByNeedle(t.cardArg, "Playback Volume");
        if (t.numid < 0) t.numid = FindNumidByNeedle(t.cardArg, "Master");
        if (t.numid >= 0) ReadControlRange(t.cardArg, t.numid, &t.vmin, &t.vmax);
        // 量程读不到（min==max）就没法按百分比换算，直接判失败，别乱写
        t.ok = (t.numid >= 0 && t.vmax > t.vmin);
        if (!t.ok) t.reason = "bluealsa 无可用音量控件（耳机未连接或未开 --a2dp-volume）";
        return t;
    }

    if (name == "tc_digital") {
        t.device  = "digital_hs";
        t.key     = "dhs_volume";
        t.cardArg = "-c 4";
        // HAL 里只有 type 0 与 2/3（扬声器/两路模拟耳机）查曲线表，其余走 force=1
        // 的百分比换算；USB 声卡的控件量程又是任意的，所以这里按量程换算更稳。
        t.useCurve = false;
        t.numid   = FindNumidByNeedle(t.cardArg, "Playback Volume");
        if (t.numid >= 0) ReadControlRange(t.cardArg, t.numid, &t.vmin, &t.vmax);
        t.ok      = (t.numid >= 0 && t.vmax > t.vmin);
        if (!t.ok) t.reason = "card4 无可用音量控件";
        return t;
    }

    if (name == "tc_analog") {
        // 3.5mm 与 Type-C 模拟耳机共用 card3 的 numid 5（见 HAL profile）
        t.device  = "analog_hs";
        t.key     = "ahs_volume";
        t.cardArg = "-c 3";
        t.numid   = 5;
        t.ok      = true;
        return t;
    }

    // 内置扬声器（含 default 兜底）
    t.device  = "speaker";
    t.key     = "spk_volume";
    t.cardArg = "-c 1";
    t.numid   = 7;   // Master Playback Volume (AW883xx)
    t.ok      = true;
    return t;
}

// 带缓存的目标解析：探测一次要跑 bluealsa-aplay/aplay（AudioOutputManager::Scan）
// 再跑 amixer 找 numid/量程，而前端每 2s 就会读一次音量——输出设备不可能那么快变，
// 缓存 5s，避免把单核 CPU 反复花在 popen 上（实测缓存前每次轮询 5 个 popen）。
SysVolTarget ResolveSysVolTarget() {
    static SysVolTarget cached;
    static int64_t cachedAtMs = 0;
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    const int64_t now = (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
    if (cachedAtMs != 0 && now - cachedAtMs < 5000) return cached;
    cachedAtMs = now;
    cached = ResolveSysVolTargetUncached();
    return cached;
}

// 读系统音量百分比（0~100）；拿不到返回 -1
//
// 先问 sysconfig-manager（/usr/bin/sys_config <key>）：它是权威值且即时。
// /data/cfg/sys_config.conf 只是落盘副本，实测有明显延迟（写完立刻读还是旧值，
// 隔几秒才一致），所以只作为兜底。
int ReadSysConfigPercent(const std::string& key) {
    const std::string out = TrimStr(RunCmdCapture(std::string(kSysConfigBin) + " " + key + " 2>/dev/null"));
    if (!out.empty()) {
        bool numeric = true;
        for (size_t i = 0; i < out.size(); ++i) {
            if (out[i] < '0' || out[i] > '9') { numeric = false; break; }
        }
        if (numeric) return atoi(out.c_str());
    }

    FILE* f = fopen(kSysConfigPath, "r");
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

// 读 mixer 原始值；拿不到返回 -1
int ReadMixerRaw(const SysVolTarget& t) {
    const MixerControlInfo info = QueryControl(t.cardArg, t.numid);
    return info.ok ? info.value : -1;
}

// 曲线反查：mixer 原始值 → 最接近的百分比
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

// 百分比 → 控件原始值
//   · 扬声器 / 模拟耳机 / 数字耳机：HAL 的 101 项曲线表（force=0，直接写原始值）
//   · 蓝牙 A2DP：HAL 的 force=1 语义——min + (max-min)*p/100（四舍五入）。
//     bluealsa 那支控件是 AVRCP 绝对音量，量程 0~127，绝不能把百分比直接当原始值写：
//     那样 80% 只到 63%，而且永远摸不到 100%。
int PercentToRaw(const SysVolTarget& t, int percent) {
    if (t.useCurve) return kVolumeCurve[percent];
    if (t.vmax <= t.vmin) return -1;
    return t.vmin + (int)(((long long)(t.vmax - t.vmin) * percent + 50) / 100);
}

// 控件原始值 → 百分比（曲线反查 / 按量程线性换算）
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

// 写 mixer + 落盘 sysconfig
//
// 不用 system()/pclose() 的退出码判断成败：miniapp 框架把 SIGCHLD 设成了 SIG_IGN，
// 这种情况下 system() 拿不到子进程状态、一律返回 -1（实测：命令其实已经执行，
// 但 rc 非 0）。所以改成「写完回读校验」，既不依赖 SIGCHLD，又能真正证明生效。
bool SetSystemVolumePercent(int percent, SysVolTarget* used) {
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;

    SysVolTarget t = ResolveSysVolTarget();
    if (used) *used = t;

    int  raw     = -1;
    bool applied = false;
    if (t.ok) {
        raw = PercentToRaw(t, percent);
        RunCmdSilent("amixer " + t.cardArg + " cset numid=" + std::to_string(t.numid) +
                     " " + std::to_string(raw) + " >/dev/null 2>&1");
        for (int i = 0; i < 3 && !applied && raw >= 0; ++i) {
            if (i) usleep(60000);
            applied = (ReadMixerRaw(t) == raw);
        }
        if (!applied && raw >= 0) {
            ALOG_W("系统音量: mixer 回读不一致 device=%s numid=%d 期望=%d 实际=%d",
                   t.device.c_str(), t.numid, raw, ReadMixerRaw(t));
        }
    }

    // 落盘：状态栏 / 设置页读到的就是同一个值
    RunCmdSilent(std::string(kSysConfigBin) + " " + t.key + " " + std::to_string(percent) +
                 " >/dev/null 2>&1");
    bool persisted = false;
    for (int i = 0; i < 3 && !persisted; ++i) {
        if (i) usleep(60000);
        persisted = (ReadSysConfigPercent(t.key) == percent);
    }

    ALOG_I("系统音量 setSystemVolume: device=%s key=%s %d%% -> raw=%d applied=%d persisted=%d%s%s",
           t.device.c_str(), t.key.c_str(), percent, raw, (int)applied, (int)persisted,
           t.reason.empty() ? "" : " reason=", t.reason.c_str());
    return applied || persisted;
}

}  // namespace

void AudioBridge::storeVolumeCache(int percent, int raw, bool ok,
                                   const std::string& device, const std::string& source,
                                   const std::string& reason) {
    {
        std::lock_guard<std::mutex> lk(vol_mutex_);
        vol_device_ = device;
        vol_source_ = source;
        vol_reason_ = reason;
    }
    vol_percent_.store(percent);
    vol_raw_.store(raw);
    vol_ok_.store(ok);
    vol_updated_ms_.store(monoMs());
}

// 后台刷音量缓存（只有这里会 popen，且有 400ms 超时上限）
void AudioBridge::refreshVolumeCache() {
    const SysVolTarget t = ResolveSysVolTarget();
    int percent = -1;
    int raw = -1;
    std::string source = "none";

    // 蓝牙 A2DP：bluealsa 控件才是真实音量（耳机自己的音量键改的就是它），优先读控件；
    // 其余输出：sysconfig 是权威且即时的值，读不到再退回反查 mixer。
    if (t.ok) {
        if (!t.useCurve) {
            raw = ReadMixerRaw(t);
            if (raw >= 0) { percent = RawToPercent(t, raw); if (percent >= 0) source = "mixer"; }
            if (percent < 0) { percent = ReadSysConfigPercent(t.key); if (percent >= 0) source = "sysconf"; }
        } else {
            percent = ReadSysConfigPercent(t.key);
            if (percent >= 0) {
                source = "sysconf";
            } else {
                raw = ReadMixerRaw(t);
                if (raw >= 0) { percent = RawToPercent(t, raw); if (percent >= 0) source = "mixer"; }
            }
        }
    }

    storeVolumeCache(percent, raw, (t.ok && percent >= 0), t.device, source, t.reason);

    // 只在值/设备变化时打日志，避免刷屏
    static int lastPercent = -2;
    static std::string lastDevice;
    if (percent != lastPercent || t.device != lastDevice) {
        lastPercent = percent;
        lastDevice = t.device;
        ALOG_I("系统音量: device=%s key=%s percent=%d raw=%d source=%s%s%s",
               t.device.c_str(), t.key.c_str(), percent, raw, source.c_str(),
               t.reason.empty() ? "" : " reason=", t.reason.c_str());
    }
}

void AudioBridge::volumeMonitorFn() {
    ALOG_I("音量监视线程启动");
    while (vol_thread_run_.load()) {
        refreshVolumeCache();
        // 3 秒一刷；按 50ms 分片睡，便于被要求退出时立刻响应
        for (int i = 0; i < 60 && vol_thread_run_.load(); ++i) usleep(50000);
        // 30 秒内没人再查（页面关了 / App 已销毁，析构不一定跑得到）就自行退出，
        // 免得残留线程一直 popen 后端命令。
        if (monoMs() - vol_last_query_ms_.load() > 30000) break;
    }
    vol_thread_run_.store(false);
    ALOG_I("音量监视线程退出");
}

void AudioBridge::ensureVolumeMonitor() {
    vol_last_query_ms_.store(monoMs());
    if (vol_thread_run_.load()) return;
    if (vol_thread_.joinable()) vol_thread_.join();   // 回收上一轮已结束的线程
    vol_thread_run_.store(true);
    vol_thread_ = std::thread([this]() { volumeMonitorFn(); });
}

// ============================================================
//  JS API：setVolume(0.0~1.0) / getSystemVolume / setSystemVolume
// ============================================================

void AudioBridge::setVolume(JQUTIL_NS::JQFunctionInfo& info) {
    // 旧实现 `amixer -q sset Master N%` 没带 -c，固定落到 card0（snd_aloop 虚拟卡、
    // 没有任何控件）→ 一直静默失败。现在按厂商 HAL 的方式写「当前输出设备」的音量。
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    double vol = 1.0;
    if (JS_ToFloat64(ctx, &vol, info[0]) != 0) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    if (vol < 0.0) vol = 0.0;
    if (vol > 1.0) vol = 1.0;
    int pct = (int)(vol * 100.0 + 0.5);
    SysVolTarget used;
    const bool ok = SetSystemVolumePercent(pct, &used);
    if (ok) storeVolumeCache(pct, PercentToRaw(used, pct), true, used.device, "set", used.reason);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void AudioBridge::getSystemVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();

    // 本函数**不跑任何命令**：只把后台监视线程拉起来 + 立刻返回缓存值。
    // 取音量要 popen sys_config/amixer，而设备上 amixer 访问声卡控件会瞬时挂死
    // （实测 >200s 不返回）——以前在 JS 线程里同步跑，一堵整个 App 就冻死。
    ensureVolumeMonitor();

    bool     ok = false;
    int      percent = -1, raw = -1;
    int64_t  updatedMs = 0;
    std::string device, source, reason;
    {
        std::lock_guard<std::mutex> lk(vol_mutex_);
        ok        = vol_ok_.load();
        percent   = vol_percent_.load();
        raw       = vol_raw_.load();
        updatedMs = vol_updated_ms_.load();
        device    = vol_device_;
        source    = vol_source_;
        reason    = vol_reason_;
    }
    int64_t ageMs = updatedMs > 0 ? (monoMs() - updatedMs) : -1;

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "ok",     JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, obj, "volume", JS_NewInt32(ctx, percent));
    JS_SetPropertyStr(ctx, obj, "device", JS_NewString(ctx, device.c_str()));
    JS_SetPropertyStr(ctx, obj, "key",    JS_NewString(ctx, ""));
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
    SysVolTarget used;
    const bool ok = SetSystemVolumePercent((int)percent, &used);
    if (ok) storeVolumeCache((int)percent, PercentToRaw(used, (int)percent), true,
                             used.device, "set", used.reason);
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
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
    tpl->SetProtoMethod("getSystemVolume", &AudioBridge::getSystemVolume);
    tpl->SetProtoMethod("setSystemVolume", &AudioBridge::setSystemVolume);
    tpl->SetProtoMethod("setAudioOutput",  &AudioBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",  &AudioBridge::getAudioOutput);
    tpl->SetProtoMethod("listAudioDevices",&AudioBridge::listAudioDevices);

    return tpl->CallConstructor();
}

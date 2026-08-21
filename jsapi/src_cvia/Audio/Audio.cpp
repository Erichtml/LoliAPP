/**
 * Audio.cpp — LoliAPP a6/uclibc 独立音频播放引擎（Speaker 侧载）
 *
 * 链路：ffmpeg(解码) → 增益线程(软件音量) → ffmpeg(-f alsa hw:0,0)
 * 音量：HAL 音量 V(0~100) 每 ~200ms 轮询，G=(V/100)²，PCM 逐采样渐变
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
#include <sys/poll.h>
#include <time.h>
#include <dirent.h>
#include <math.h>

// a6 固定输出设备：内置扬声器（/dev/snd/pcmC0D0p）
static const char* const A6_ALSA_DEVICE = "hw:0,0";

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
    // a6 ALSA 输出端：ffmpeg -i pipe:0 -f alsa hw:0,0
    if (cmd.find("ffmpeg") != std::string::npos &&
        cmd.find("pipe:0") != std::string::npos &&
        cmd.find("hw:0,0") != std::string::npos) {
        return true;
    }
    return false;
}

static void killStaleCviAudioProcesses(const char* reason) {
    DIR* dir = opendir("/proc");
    if (!dir) {
        LOG_I("清理旧音频进程失败: opendir(/proc): %s", strerror(errno));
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
        LOG_I("%s: kill stale audio pid=%d cmd=%s", reason, (int)pid, cmd.c_str());
        if (kill(pid, SIGKILL) == 0) ++killed;
    }
    closedir(dir);
    LOG_I("%s: 清理旧音频进程完成 killed=%d", reason, killed);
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
    // 读持久化音频设备配置（信息用；a6 实际固定 hw:0,0）
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "r");
    if (f) {
        char buf[256] = {0};
        if (fgets(buf, sizeof(buf), f)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) audio_device_ = buf;
        }
        fclose(f);
    }
    if (audio_device_.empty()) audio_device_ = A6_ALSA_DEVICE;
    // v3 标记：日志里出现它才说明设备加载的是本版本 .so（用于区分旧包）
    LOG_I("AudioBridge 初始化 (a6/speaker v3)，设备=%s", audio_device_.c_str());
}

AudioBridge::~AudioBridge() {
    LOG_I("AudioBridge 析构");
    stopInternal();
}

// ============================================================
//  HAL 音量读取
//
//  hal-audio-volume volum 输出（含大量调试噪音），有效音量在 TEST 行：
//    TEST type=0, volume=4, is_okay=1.
//  只解析 TEST 行（取最后一条），且 is_okay=1 才认为可信。
//  is_okay=0 表示 hal 本次调用失败（如 ret=34），值不可信 → 判定失败，
//  上层回退到默认满音量，避免把音量错误压低成静音。
// ============================================================

// 从输出中解析音量；成功返回 0~100，未命中/不可信/越界返回 -1。
static int parseVolumeFromOutput(const std::string& out) {
    int ret = -1;
    size_t pos = 0;
    while (pos < out.size()) {
        size_t lineEnd = out.find('\n', pos);
        if (lineEnd == std::string::npos) lineEnd = out.size();
        std::string line = out.substr(pos, lineEnd - pos);
        pos = lineEnd + 1;

        if (line.find("TEST") == std::string::npos) continue;
        size_t vo = line.find("volume=");
        if (vo == std::string::npos) continue;
        int v = atoi(line.c_str() + vo + 7);
        if (v < 0 || v > 100) continue;

        // hal 调用失败时（is_okay=0）值不可信
        size_t io = line.find("is_okay=");
        if (io != std::string::npos && atoi(line.c_str() + io + 8) != 1) continue;

        ret = v;  // 多条 TEST 行时取最后一条
    }
    return ret;
}

// 运行一条命令，收集完整输出后解析 volume=NN；
// 成功返回 0~100，失败/超时返回 -1。timeoutMs 内拿不到结果会杀进程。
// rawOut 非空时回传原始输出（供失败时排查）。
static int runCommandParseVolume(const char* cmd, int timeoutMs, std::string* rawOut = nullptr) {
    int pfd[2];
    if (pipe(pfd) != 0) return -1;

    pid_t pid = fork();
    if (pid < 0) {
        close(pfd[0]);
        close(pfd[1]);
        return -1;
    }

    if (pid == 0) {
        dup2(pfd[1], STDOUT_FILENO);
        dup2(pfd[1], STDERR_FILENO);
        close(pfd[0]);
        close(pfd[1]);
        execl("/bin/sh", "sh", "-c", cmd, (char*)nullptr);
        _exit(127);
    }

    close(pfd[1]);

    std::string out;
    char buf[512];
    int waited = 0;
    while (waited < timeoutMs) {
        struct pollfd p;
        p.fd = pfd[0];
        p.events = POLLIN;
        int r = poll(&p, 1, 50);
        if (r > 0) {
            ssize_t n = read(pfd[0], buf, sizeof(buf) - 1);
            if (n > 0) {
                buf[n] = '\0';
                out += buf;
            } else {
                break;  // EOF
            }
        } else if (r < 0) {
            if (errno == EINTR) continue;
            break;
        }
        waited += 50;
    }

    kill(pid, SIGKILL);
    waitpid(pid, nullptr, 0);
    close(pfd[0]);

    if (rawOut) *rawOut = out;
    return parseVolumeFromOutput(out);
}

int AudioBridge::readHalVolumeOnce(int timeoutMs) {
    static const char* kProbeCmds[] = {
        "hal-audio-volume volum 2>&1",
        "hal-audio-volume volume 2>&1",
    };
    static bool s_dumped = false;   // 首次全部失败时 dump 一次原始输出
    std::string lastRaw;
    for (size_t i = 0; i < sizeof(kProbeCmds) / sizeof(kProbeCmds[0]); ++i) {
        std::string raw;
        int v = runCommandParseVolume(kProbeCmds[i], timeoutMs, &raw);
        if (v >= 0) return v;
        if (!raw.empty()) lastRaw = raw;
    }
    if (!s_dumped && !lastRaw.empty()) {
        s_dumped = true;
        if (lastRaw.size() > 800) lastRaw.resize(800);
        LOG_I("hal-audio-volume 全部探测失败，原始输出(截断):\n%s", lastRaw.c_str());
    }
    return -1;
}

// ============================================================
//  扬声器状态检查
//
//  hal-audio-state 输出：
//    is_speaker_on: true
//    is_digital_on: false
//    ...
//  a6 侧载只走内置扬声器：is_speaker_on=false 时拒绝播放。
// ============================================================

int AudioBridge::checkSpeakerOn() {
    FILE* fp = popen("hal-audio-state 2>/dev/null", "r");
    if (!fp) {
        LOG_I("hal-audio-state 无法执行，视为未知");
        return -1;
    }
    int result = -1;
    char line[128];
    while (fgets(line, sizeof(line), fp)) {
        char key[32] = {0}, val[32] = {0};
        if (sscanf(line, " %31[^:]: %31s", key, val) == 2 &&
            strcmp(key, "is_speaker_on") == 0) {
            if (strcmp(val, "true") == 0 || strcmp(val, "1") == 0 ||
                strcmp(val, "yes") == 0) {
                result = 1;
            } else {
                result = 0;
            }
            break;
        }
    }
    pclose(fp);
    LOG_I("is_speaker_on=%d", result);
    return result;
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
    LOG_I("progressReaderFn 启动");

    // 以阻塞读方式打开 FIFO（会等待 ffmpeg 打开写端）
    int fd = open(PROGRESS_FIFO, O_RDONLY);
    if (fd < 0) {
        LOG_E("打开 progress FIFO 失败: %s", strerror(errno));
        return;
    }

    FILE* fp = fdopen(fd, "r");
    if (!fp) {
        close(fd);
        LOG_E("fdopen progress FIFO 失败");
        return;
    }

    char line[256];
    while (threads_running_.load() && fgets(line, sizeof(line), fp)) {
        line[strcspn(line, "\r\n")] = '\0';

        if (strncmp(line, "out_time_ms=", 12) == 0) {
            int64_t t = (int64_t)atoll(line + 12);
            // ffmpeg 的 out_time_ms 单位是微秒(microseconds)，需除以 1000 转为毫秒
            if (t >= 0) pos_ms_.store(t / 1000);

        } else if (strcmp(line, "progress=end") == 0) {
            LOG_I("progress=end 检测到播放自然结束");
            AudioEvent evt;
            evt.type = AudioEventType::END;
            pushEvent(evt);
            break;
        }
        // progress=continue → 忽略，继续读
    }

    fclose(fp);
    is_playing_.store(false);
    LOG_I("progressReaderFn 退出");
}

// ============================================================
//  监控线程（备用结束检测 + pid 回收）
//
//  等待解码端 ffmpeg 进程退出；如果是自然退出（WIFEXITED）且
//  progressReader 没有先推 END 事件，则这里推一个 END 事件（双保险）。
// ============================================================

void AudioBridge::monitorFn() {
    LOG_I("monitorFn 启动，ffmpeg_pid=%d", (int)ffmpeg_pid_);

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
            LOG_I("ffmpeg(解码) 退出: exit=%d sig=%d natural=%d",
                   WIFEXITED(st) ? WEXITSTATUS(st) : -1,
                   WIFSIGNALED(st) ? WTERMSIG(st) : -1,
                   (int)natural);
            if (natural) {
                usleep(500000);
                if (!is_playing_.load()) {
                    AudioEvent evt;
                    evt.type = AudioEventType::END;
                    pushEvent(evt);
                }
            }
        }
        break;
    }

    LOG_I("monitorFn 退出");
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
                LOG_I("ffprobe 时长: %.2fs (%lldms)", sec, (long long)ms);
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
//  增益线程（PCM 实时软件音量）
//
//  从 ffmpeg(解码) 读 PCM s16le 48k/2ch → 逐采样乘以当前增益（线性渐变）
//  → 写入 ffmpeg(ALSA)。增益渐变步进 1/1024，满幅约 21ms@48k，
//  静音↔非静音切换不爆音；音量变化不重启 ffmpeg。
// ============================================================

void AudioBridge::gainFn() {
    LOG_I("gainFn 启动 pcm_fd=%d gain_fd=%d", pcm_pipe_read_, gain_pipe_write_);

    // 防止写入已退出的 ffmpeg(ALSA) 时被 SIGPIPE 干掉
    sigset_t set;
    sigemptyset(&set);
    sigaddset(&set, SIGPIPE);
    pthread_sigmask(SIG_BLOCK, &set, nullptr);

    int16_t buf[4096];   // 8192 字节，对齐安全
    const double kStep = 1.0 / 1024.0;   // 每采样最大渐变步进（~21ms 满幅@48k）
    double cur = 1.0;
    int64_t totalBytes = 0;
    bool firstChunk = true;

    while (threads_running_.load()) {
        ssize_t n = read(pcm_pipe_read_, buf, sizeof(buf));
        if (n <= 0) {
            if (n < 0 && errno == EINTR) continue;
            LOG_I("gainFn: 读端 EOF/错误 n=%zd errno=%d(%s)，退出",
                   n, errno, strerror(errno));
            break;  // EOF：解码端 ffmpeg 已退出/被杀
        }
        totalBytes += n;
        if (firstChunk) {
            firstChunk = false;
            LOG_I("gainFn: 收到首批 PCM %zd 字节（之后正常时不重复打印）", n);
        }

        double tgt;
        {
            std::lock_guard<std::mutex> lk(gain_mutex_);
            tgt = target_gain_;
        }
        if (cur != tgt) {
            LOG_I("gainFn: 增益渐变 %.4f → %.4f", cur, tgt);
        }

        const ssize_t count = n / 2;
        for (ssize_t i = 0; i < count; ++i) {
            // 逐采样线性渐变到目标增益
            if (cur < tgt) {
                cur += kStep;
                if (cur > tgt) cur = tgt;
            } else if (cur > tgt) {
                cur -= kStep;
                if (cur < tgt) cur = tgt;
            }
            if (cur != 1.0) {
                double v = (double)buf[i] * cur;
                if (v > 32767.0) v = 32767.0;
                else if (v < -32768.0) v = -32768.0;
                buf[i] = (int16_t)v;
            }
        }

        // 写入 ALSA 端 ffmpeg（处理部分写/信号中断）
        const char* p = (const char*)buf;
        ssize_t remain = n;
        while (remain > 0) {
            ssize_t w = write(gain_pipe_write_, p, (size_t)remain);
            if (w < 0) {
                if (errno == EINTR) continue;
                LOG_I("gainFn 写入失败: %s", strerror(errno));
                break;
            }
            p += w;
            remain -= w;
        }
        if (remain > 0) {
            LOG_I("gainFn: 写端异常退出（共转发 %lld 字节）", (long long)totalBytes);
            break;  // 对端已死
        }
    }

    LOG_I("gainFn 退出（共转发 %lld 字节）", (long long)totalBytes);
}

// ============================================================
//  HAL 音量轮询线程（~200ms）
//
//  读取 HAL 音量 V(0~100) → G=(V/100)²，与 JS 附加增益合成 target_gain_，
//  由增益线程渐变生效。读取失败（hal-audio-volume 缺失等）时保留旧值。
// ============================================================

void AudioBridge::halVolumeFn() {
    LOG_I("halVolumeFn 启动");

    int last = -1;
    int failCount = 0;

    while (threads_running_.load()) {
        // 超时需大于 hal-audio-volume 内部 1000ms timeout，否则读不到值
        int v = readHalVolumeOnce(1500);
        if (v >= 0) {
            failCount = 0;
            if (v != last) {
                last = v;
                double g = ((double)v / 100.0) * ((double)v / 100.0);
                {
                    std::lock_guard<std::mutex> lk(gain_mutex_);
                    hal_volume_ = v;
                    target_gain_ = js_gain_ * g;
                }
                LOG_I("HAL 音量 V=%d → 增益=%.4f (%.1fdB)",
                       v, g, 40.0 * log10(v > 0 ? g : 1e-9));
            }
        } else {
            ++failCount;
            if (failCount == 1 || failCount % 10 == 0) {
                LOG_I("读取 HAL 音量失败 %d 次（hal-audio-volume 不可用或超时），保留上次音量",
                       failCount);
            }
        }
        usleep(200000);
    }

    LOG_I("halVolumeFn 退出");
}

// ============================================================
//  停止内部（清理进程、线程、管道）
// ============================================================

void AudioBridge::stopInternal() {
    LOG_I("stopInternal");
    threads_running_.store(false);

    // 1. 先杀两个 ffmpeg（先杀解码端：其写端关闭后增益线程 read 得到 EOF；
    //    再杀 ALSA 端：避免增益线程阻塞在写满的管道上等它读）
    if (ffmpeg_pid_ > 0) {
        kill(ffmpeg_pid_, SIGKILL);
        waitpid(ffmpeg_pid_, nullptr, 0);
        ffmpeg_pid_ = -1;
    }
    if (alsa_pid_ > 0) {
        kill(alsa_pid_, SIGKILL);
        waitpid(alsa_pid_, nullptr, 0);
        alsa_pid_ = -1;
    }
    LOG_I("stopInternal: 已杀 ffmpeg(解码) 与 ffmpeg(ALSA)");

    // 2. join 增益线程（读端 EOF / 写端 EPIPE 后退出）
    if (gain_thread_.joinable()) {
        gain_thread_.join();
    }
    if (pcm_pipe_read_  >= 0) { close(pcm_pipe_read_);  pcm_pipe_read_  = -1; }
    if (gain_pipe_write_ >= 0) { close(gain_pipe_write_); gain_pipe_write_ = -1; }

    // 3. join 其余线程（线程内会检测 threads_running_ 退出）
    if (hal_volume_thread_.joinable())     hal_volume_thread_.join();
    if (progress_reader_thread_.joinable()) progress_reader_thread_.join();
    if (monitor_thread_.joinable())        monitor_thread_.join();
    LOG_I("stopInternal: 线程已全部回收");

    // 4. 清理 FIFO & 重置状态
    unlink(PROGRESS_FIFO);

    is_playing_.store(false);
    is_paused_.store(false);
    pos_ms_.store(0);
    pause_at_ms_   = 0;
    paused_acc_ms_ = 0;
}

// ============================================================
//  启动进程（ffmpeg 解码端 + ffmpeg ALSA 输出端）
// ============================================================

bool AudioBridge::startProcesses(const std::string& path, int64_t startMs) {
    LOG_I("startProcesses: path=%s startMs=%lld dev=%s",
           path.c_str(), (long long)startMs, A6_ALSA_DEVICE);

    // 创建进度 FIFO
    unlink(PROGRESS_FIFO);
    if (mkfifo(PROGRESS_FIFO, 0666) < 0 && errno != EEXIST) {
        LOG_I("mkfifo 失败: %s", strerror(errno));
        // 继续运行，只是没有准确进度了
    }

    // 两条匿名管道：ffmpeg(A) stdout → 增益线程 → ffmpeg(B) stdin
    int pcm[2], g[2];
    if (pipe(pcm) < 0) {
        LOG_E("pipe(pcm): %s", strerror(errno));
        return false;
    }
    // 加大 PCM 管道缓冲（默认 64KB ≈ 0.33s@48k/2ch → 512KB ≈ 2.7s），
    // 吸收网络流抖动与解码停顿，避免 ALSA 欠载 xrun
    fcntl(pcm[0], F_SETPIPE_SZ, 512 * 1024);
    if (pipe(g) < 0) {
        LOG_E("pipe(gain): %s", strerror(errno));
        close(pcm[0]); close(pcm[1]);
        return false;
    }

    // ── fork ffmpeg A（解码端） ─────────────────────────────
    LOG_I("startProcesses: 启动解码端 ffmpeg: -re -nostdin [-ss %.3fs] -i \"%s\" "
           "-map 0:a:0 -vn -c:a pcm_s16le -f s16le -ar 48000 -ac 2 "
           "-progress %s -nostats pipe:1",
           startMs / 1000.0, path.c_str(), PROGRESS_FIFO);
    pid_t fpid = fork();
    if (fpid < 0) {
        LOG_E("fork ffmpeg A: %s", strerror(errno));
        close(pcm[0]); close(pcm[1]); close(g[0]); close(g[1]);
        return false;
    }

    if (fpid == 0) {
        // 子进程：ffmpeg 解码
        setsid();
        close(STDIN_FILENO);
        // stdout → 管道写端（PCM s16le 48k/2ch）
        dup2(pcm[1], STDOUT_FILENO);
        close(pcm[0]); close(pcm[1]);
        close(g[0]); close(g[1]);
        // stderr → 日志文件
        int lfd = loli_log_open_child_stderr();
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        // 构建参数（避免 shell 注入，使用 execvp）
        std::vector<const char*> args;
        args.push_back("ffmpeg");
        args.push_back("-re");
        args.push_back("-nostdin");

        // Seek 起点
        char ssStr[32] = "";
        if (startMs > 0) {
            snprintf(ssStr, sizeof(ssStr), "%.3f", startMs / 1000.0);
            args.push_back("-ss");
            args.push_back(ssStr);
        }

        args.push_back("-i");
        args.push_back(path.c_str());

        args.push_back("-map");
        args.push_back("0:a:0");   // 只取第一条音频流
        args.push_back("-vn");

        // 输出：PCM s16le 48k/2ch → stdout（pipe:1）
        args.push_back("-c:a");
        args.push_back("pcm_s16le");
        args.push_back("-f");
        args.push_back("s16le");
        args.push_back("-ar");
        args.push_back("48000");
        args.push_back("-ac");
        args.push_back("2");

        // 进度输出 → FIFO（每 500ms 一次）
        args.push_back("-progress");
        args.push_back(PROGRESS_FIFO);

        // 隐藏 stats（避免与 progress 格式冲突）
        args.push_back("-nostats");

        args.push_back("pipe:1");
        args.push_back(nullptr);

        execvp("ffmpeg", const_cast<char* const*>(args.data()));
        fprintf(stderr, "[Audio] execvp ffmpeg A 失败: %s\n", strerror(errno));
        _exit(1);
    }

    // 父进程关闭写端（ffmpeg A 独占）
    close(pcm[1]);

    // ── fork ffmpeg B（ALSA 输出端） ────────────────────────
    LOG_I("startProcesses: 启动 ALSA 输出端 ffmpeg: "
           "-nostdin -v warning -f s16le -ar 48000 -ac 2 -i pipe:0 "
           "-f alsa %s", A6_ALSA_DEVICE);
    pid_t apid = fork();
    if (apid < 0) {
        LOG_E("fork ffmpeg B: %s", strerror(errno));
        kill(fpid, SIGKILL); waitpid(fpid, nullptr, 0);
        close(pcm[0]); close(g[0]); close(g[1]);
        return false;
    }

    if (apid == 0) {
        // 子进程：ffmpeg ALSA 输出
        setsid();
        // stdin ← 管道读端（PCM 来自增益线程）
        dup2(g[0], STDIN_FILENO);
        close(g[0]); close(g[1]);
        close(pcm[0]); close(pcm[1]);
        // stdout/stderr → 日志
        int lfd = loli_log_open_child_stderr();
        if (lfd >= 0) {
            dup2(lfd, STDOUT_FILENO);
            dup2(lfd, STDERR_FILENO);
            close(lfd);
        }

        // 注意：ffmpeg 4.4 的 ALSA 输出端没有 buffer_size/period_size
        // 选项（alsa_enc.c 无 options 表），传了会报 Unrecognized option；
        // 周期/缓冲由设备决定（源码注释：period = 设备支持的最小值）。
        // 任何选项都必须以 -key value 形式写在输出 URL 之前。
        execlp("ffmpeg", "ffmpeg",
               "-nostdin",
               "-v", "warning",
               "-f", "s16le",
               "-ar", "48000",
               "-ac", "2",
               "-i", "pipe:0",
               "-f", "alsa",
               A6_ALSA_DEVICE,
               (char*)nullptr);
        fprintf(stderr, "[Audio] execvp ffmpeg B 失败: %s\n", strerror(errno));
        _exit(1);
    }

    // 父进程关闭读端（ffmpeg B 独占）；增益线程持有 pcm[0] 与 g[1]
    close(g[0]);

    ffmpeg_pid_      = fpid;
    alsa_pid_        = apid;
    pcm_pipe_read_   = pcm[0];
    gain_pipe_write_ = g[1];

    LOG_I("ffmpeg(解码) pid=%d  ffmpeg(ALSA) pid=%d  dev=%s",
           (int)fpid, (int)apid, A6_ALSA_DEVICE);
    return true;
}

// ============================================================
//  启动线程
// ============================================================

void AudioBridge::startThreads() {
    threads_running_.store(true);
    gain_thread_          = std::thread(&AudioBridge::gainFn, this);
    hal_volume_thread_    = std::thread(&AudioBridge::halVolumeFn, this);
    progress_reader_thread_ = std::thread(&AudioBridge::progressReaderFn, this);
    monitor_thread_         = std::thread(&AudioBridge::monitorFn, this);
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

    LOG_I("play: \"%s\" startMs=%lld", path.c_str(), (long long)startMs);

    killStaleCviAudioProcesses("Audio.play");
    stopInternal();

    // 扬声器状态门控：a6 侧载只走内置扬声器
    int spk = checkSpeakerOn();
    if (spk == 0) {
        LOG_I("play 拒绝：内置扬声器未开启 (is_speaker_on=false)");
        AudioEvent err;
        err.type    = AudioEventType::ERROR;
        err.message = "内置扬声器未开启";
        pushEvent(err);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    if (spk < 0) {
        LOG_I("play: 无法读取扬声器状态，继续播放");
    }

    // 启动前读取一次 HAL 音量，避免开场短暂满音量
    // 超时需大于 hal-audio-volume 内部 1000ms timeout，否则读不到值
    int v0 = readHalVolumeOnce(1500);
    if (v0 < 0) {
        LOG_I("play: 读取 HAL 音量失败，暂按 V=100");
        v0 = 100;
    }
    {
        std::lock_guard<std::mutex> lk(gain_mutex_);
        hal_volume_  = v0;
        target_gain_ = js_gain_ * ((double)v0 / 100.0) * ((double)v0 / 100.0);
    }
    LOG_I("play: 初始 HAL 音量 V=%d, 目标增益=%.4f", v0, js_gain_ * ((double)v0 / 100.0) * ((double)v0 / 100.0));

    current_path_     = path;
    current_start_ms_ = startMs;
    pos_ms_.store(startMs);
    duration_ms_.store(0);  // 异步更新

    if (!startProcesses(path, startMs)) {
        AudioEvent err;
        err.type    = AudioEventType::ERROR;
        err.message = "启动 ffmpeg 失败";
        pushEvent(err);
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    startThreads();
    is_playing_.store(true);
    is_paused_.store(false);
    paused_acc_ms_ = 0;
    pause_at_ms_   = 0;
    LOG_I("play: 启动完成 ffmpeg(解码)=%d ffmpeg(ALSA)=%d，播放中", (int)ffmpeg_pid_, (int)alsa_pid_);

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

    // 先停解码端（不再写入管道），再停 ALSA 输出端
    if (ffmpeg_pid_ > 0) kill(ffmpeg_pid_, SIGSTOP);
    if (alsa_pid_  > 0) kill(alsa_pid_,  SIGSTOP);

    is_paused_.store(true);
    pause_at_ms_ = nowMs();
    LOG_I("pause");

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

    // 先恢复 ALSA 输出端（开始消费缓冲），再恢复解码端
    if (alsa_pid_  > 0) kill(alsa_pid_,  SIGCONT);
    if (ffmpeg_pid_ > 0) kill(ffmpeg_pid_, SIGCONT);

    if (pause_at_ms_ > 0) {
        paused_acc_ms_ += nowMs() - pause_at_ms_;
        pause_at_ms_ = 0;
    }
    is_paused_.store(false);
    LOG_I("resume");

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
    LOG_I("seek(%dms)", ms);

    if (current_path_.empty()) {
        LOG_I("seek: 无当前播放文件");
        return;
    }

    // 停止旧进程
    stopInternal();

    // 重置状态并重启
    current_start_ms_  = (int64_t)ms;
    pos_ms_.store((int64_t)ms);
    paused_acc_ms_ = 0;
    pause_at_ms_   = 0;

    // 重启后沿用最近一次 HAL 音量
    {
        int v = hal_volume_ < 0 ? 100 : hal_volume_;
        std::lock_guard<std::mutex> lk(gain_mutex_);
        target_gain_ = js_gain_ * ((double)v / 100.0) * ((double)v / 100.0);
    }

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
    LOG_I("stop");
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
//  JS API：setVolume(0.0~1.0) — JS 附加增益（叠加在 HAL 音量之上）
//
//  a6 规则：硬件 mixer（DAC LINEOUT/HPMIX）保持不动，音量统一在 PCM
//  软件层完成。这里只改软件增益，HAL 音量的变化仍会被轮询线程跟踪。
// ============================================================

void AudioBridge::setVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    double vol = 1.0;
    JS_ToFloat64(ctx, &vol, info[0]);
    if (vol < 0.0) vol = 0.0;
    if (vol > 1.0) vol = 1.0;

    int v = 100;
    std::lock_guard<std::mutex> lk(gain_mutex_);
    js_gain_ = vol;
    if (hal_volume_ >= 0) v = hal_volume_;
    target_gain_ = vol * ((double)v / 100.0) * ((double)v / 100.0);
    LOG_I("setVolume: JS 增益=%.2f HAL V=%d → 目标增益=%.4f",
           vol, v, target_gain_);
}

// ============================================================
//  JS API：setAudioOutput / getAudioOutput / listAudioDevices
//
//  a6 侧载仅支持内置扬声器（hw:0,0）；蓝牙/耳机/LINEOUT 不在范围。
// ============================================================

void AudioBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    audio_device_ = p;
    JS_FreeCString(ctx, p);
    // 持久化（信息用；实际输出固定 hw:0,0）
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "w");
    if (f) { fprintf(f, "%s\n", audio_device_.c_str()); fclose(f); }
    if (audio_device_ != A6_ALSA_DEVICE) {
        LOG_I("a6 仅支持内置扬声器 hw:0,0，请求 '%s' 将被忽略", audio_device_.c_str());
    }
    LOG_I("音频输出设备: %s", audio_device_.c_str());
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void AudioBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), audio_device_.c_str()));
}

void AudioBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    // a6 侧载只有内置扬声器
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, A6_ALSA_DEVICE));
    JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "alsa"));
    JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, "内置扬声器 (hw:0,0)"));
    JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);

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

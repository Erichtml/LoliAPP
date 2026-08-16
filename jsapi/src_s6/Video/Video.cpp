/**
 * Video.cpp — LoliAPP S6 版本
 *
 * 设计原则：
 *  1. 视频帧：ffmpeg 解码 → rawvideo BGRA pipe → C++ → /dev/fb0 子区域
 *  2. 音频：同一 ffmpeg 命令解码音轨，通过命名管道(FIFO) → aplay/bluealsa-aplay 实时播放
 *     同一进程保证音视频天然同步，误差 < 100ms
 *  3. 倍速：同时对 vf setpts 和 af atempo 应用，音画保持同步
 *  4. 网络流(http/https/rtsp/rtmp)：直接传给 ffmpeg -i，无额外处理
 *  5. Bilibili CDN：自动附加 Referer 头
 *
 * 日志等级（持久化到 /userdata/applog/loglevel）：
 *   0=DEBUG  1=INFO  2=WARN  3=ERROR(默认)
 */

#include "Video/Video.h"
#include "Video/BluetoothAudioRoute.h"
#include "FalconVideoSurface/FalconVideoSurfaceHost.h"
#include "RimeIme/RimeResources.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <ctime>
#include <climits>

#include <unistd.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <sys/file.h>
#include <linux/fb.h>
#include <linux/videodev2.h>
#include <dlfcn.h>
#include <time.h>

#include <string>
#include <vector>
#include <thread>
#include <mutex>
#include <atomic>
#include <algorithm>
#include <cmath>
#include <chrono>
#include <sstream>
#include <map>
#include <unordered_set>

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/prctl.h>

#include <linux/input.h>
#include <dirent.h>
#include <poll.h>
#include <limits.h>

#include "Fetch/CurlRuntime.hpp"

// CV1826's display node accepts V4L2 USERPTR buffers whose userptr field is
// the physical address of an ION carveout allocation.  The S6 cross sysroot
// does not ship linux/ion.h, so keep the small, stable new-ION ABI local to
// this translation unit instead of taking a runtime dependency on vendor SDK
// libraries (whose global SYS init/exit affects unrelated firmware blocks).
namespace {
struct LoliIonAllocationData {
    uint64_t len;
    uint32_t heap_id_mask;
    uint32_t flags;
    uint32_t fd;
    uint32_t unused;
    uint64_t paddr;
    char name[32];
};

struct LoliIonHeapData {
    char name[32];
    uint32_t type;
    uint32_t heap_id;
    uint32_t reserved0;
    uint32_t reserved1;
    uint32_t reserved2;
};

struct LoliIonHeapQuery {
    uint32_t cnt;
    uint32_t reserved0;
    uint64_t heaps;
    uint32_t reserved1;
    uint32_t reserved2;
};

#define LOLI_ION_IOC_ALLOC _IOWR('I', 0, LoliIonAllocationData)
#define LOLI_ION_IOC_HEAP_QUERY _IOWR('I', 8, LoliIonHeapQuery)

static bool findLoliCarveoutHeap(int fd, uint32_t& heapId) {
    LoliIonHeapQuery query = {};
    if (ioctl(fd, LOLI_ION_IOC_HEAP_QUERY, &query) != 0 || query.cnt == 0 || query.cnt > 32) return false;
    std::vector<LoliIonHeapData> heaps(query.cnt);
    query.heaps = static_cast<uint64_t>(reinterpret_cast<uintptr_t>(heaps.data()));
    if (ioctl(fd, LOLI_ION_IOC_HEAP_QUERY, &query) != 0) return false;
    for (const auto& heap : heaps) {
        if (std::strncmp(heap.name, "carveout", sizeof(heap.name)) == 0) {
            heapId = heap.heap_id;
            return heapId < 32;
        }
    }
    return false;
}
}

// ============================================================
//  日志系统（带等级）
// ============================================================
static FILE*      g_logFp    = nullptr;
static std::mutex g_logMtx;
static std::mutex g_videoBridgeRegistryMutex;
static std::unordered_set<VideoBridge*> g_videoBridgeRegistry;

static void arm_child_parent_death_sig() {
    prctl(PR_SET_PDEATHSIG, SIGKILL);
    if (getppid() == 1) _exit(1);
}
static int        g_logLevel = LOG_ERROR;

struct S6MediaProbe {
    std::string codec;
    int width = 0;
    int height = 0;
    uint32_t fpsNumerator = 25;
    uint32_t fpsDenominator = 1;
    bool valid = false;
    std::string errorCategory;
};

static bool readAllFd(int fd, std::string& output, size_t limit) {
    char buffer[512];
    while (output.size() < limit) {
        const ssize_t got = read(fd, buffer, std::min(sizeof(buffer), limit - output.size()));
        if (got > 0) { output.append(buffer, static_cast<size_t>(got)); continue; }
        if (got < 0 && errno == EINTR) continue;
        return got == 0;
    }
    return false;
}

static S6MediaProbe probeS6Media(const std::string& path,
                                 const std::vector<std::string>& requestHeaders = {}) {
    S6MediaProbe result;
    int pipefd[2];
    if (pipe(pipefd) != 0) { result.errorCategory = "pipe_failed"; return result; }
    const pid_t pid = fork();
    if (pid == 0) {
        arm_child_parent_death_sig();
        dup2(pipefd[1], STDOUT_FILENO);
        int nullFd = open("/dev/null", O_WRONLY | O_CLOEXEC);
        if (nullFd >= 0) { dup2(nullFd, STDERR_FILENO); close(nullFd); }
        close(pipefd[0]); close(pipefd[1]);
        static const char* kBiliHeaders =
            "Referer: https://www.bilibili.com\r\n"
            "Origin: https://www.bilibili.com\r\n"
            "User-Agent: Mozilla/5.0 (Linux armv7l)\r\n";
        std::string headerBlock;
        for (const std::string& header : requestHeaders) {
            // Proxy headers are already stored as one HTTP header per item.
            // Reject embedded line breaks rather than letting an untrusted
            // value synthesize additional request headers.
            if (header.empty() || header.find('\r') != std::string::npos ||
                header.find('\n') != std::string::npos) continue;
            headerBlock.append(header);
            headerBlock.append("\r\n");
        }
        std::vector<const char*> args = {
            "ffprobe", "-v", "error",
            "-probesize", "524288", "-analyzeduration", "1000000",
            "-read_intervals", "%+2", "-select_streams", "v:0",
            "-show_entries", "stream=codec_name,width,height,avg_frame_rate",
            "-of", "csv=p=0"
        };
        if (!headerBlock.empty()) {
            args.push_back("-headers"); args.push_back(headerBlock.c_str());
        } else if (path.find("hdslb.com") != std::string::npos || path.find("bilivideo.com") != std::string::npos) {
            args.push_back("-headers"); args.push_back(kBiliHeaders);
        }
        args.push_back(path.c_str()); args.push_back(nullptr);
        execvp("ffprobe", const_cast<char* const*>(args.data()));
        _exit(127);
    }
    close(pipefd[1]);
    std::string output;
    readAllFd(pipefd[0], output, 1024);
    close(pipefd[0]);
    int status = 0;
    if (pid <= 0 || waitpid(pid, &status, 0) != pid || !WIFEXITED(status) || WEXITSTATUS(status) != 0) {
        result.errorCategory = "ffprobe_failed";
        return result;
    }
    char codec[32] = {};
    unsigned fpsN = 0, fpsD = 0;
    if (sscanf(output.c_str(), "%31[^,],%d,%d,%u/%u", codec, &result.width, &result.height, &fpsN, &fpsD) < 3) {
        result.errorCategory = "probe_parse_failed";
        return result;
    }
    result.codec = codec;
    if (fpsN && fpsD) { result.fpsNumerator = fpsN; result.fpsDenominator = fpsD; }
    result.valid = result.width >= 16 && result.height >= 16 && result.width <= 4096 && result.height <= 4096;
    if (!result.valid) result.errorCategory = "invalid_dimensions";
    return result;
}

static bool copyBoundedFile(const std::string& source, const std::string& target, mode_t mode) {
    int input = open(source.c_str(), O_RDONLY | O_CLOEXEC);
    if (input < 0) return false;
    struct stat st = {};
    if (fstat(input, &st) != 0 || st.st_size <= 0 || st.st_size > 4 * 1024 * 1024) { close(input); return false; }
    int output = open(target.c_str(), O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, mode);
    if (output < 0) { close(input); return false; }
    char buffer[65536];
    bool ok = true;
    for (;;) {
        const ssize_t got = read(input, buffer, sizeof(buffer));
        if (got == 0) break;
        if (got < 0) { if (errno == EINTR) continue; ok = false; break; }
        size_t offset = 0;
        while (offset < static_cast<size_t>(got)) {
            const ssize_t put = write(output, buffer + offset, static_cast<size_t>(got) - offset);
            if (put > 0) offset += static_cast<size_t>(put);
            else if (put < 0 && errno == EINTR) continue;
            else { ok = false; break; }
        }
        if (!ok) break;
    }
    if (ok) ok = fsync(output) == 0;
    close(output); close(input);
    if (!ok) { unlink(target.c_str()); return false; }
    return chmod(target.c_str(), mode) == 0;
}

static bool readBoundedTextFile(const std::string& path, std::string& output, size_t limit) {
    output.clear();
    int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
    struct stat st = {};
    if (fstat(fd, &st) != 0 || st.st_size <= 0 || static_cast<uint64_t>(st.st_size) > limit) {
        close(fd);
        return false;
    }
    output.resize(static_cast<size_t>(st.st_size));
    size_t offset = 0;
    while (offset < output.size()) {
        const ssize_t got = read(fd, &output[offset], output.size() - offset);
        if (got > 0) { offset += static_cast<size_t>(got); continue; }
        if (got < 0 && errno == EINTR) continue;
        close(fd);
        output.clear();
        return false;
    }
    close(fd);
    return true;
}

static bool sha256File(const std::string& path, std::string& digest) {
    digest = loli::rime::ComputeFileSha256(path);
    return digest.size() == 64;
}

static bool manifestFileMatches(const std::string& manifest, const char* name,
                                uint64_t size, const std::string& sha256) {
    const std::string pathField = std::string("\"path\": \"") + name + "\"";
    const size_t begin = manifest.find(pathField);
    if (begin == std::string::npos) return false;
    const size_t end = manifest.find('}', begin);
    if (end == std::string::npos || end - begin > 512) return false;
    const std::string entry = manifest.substr(begin, end - begin);
    const std::string sizeField = std::string("\"size\": ") + std::to_string(size);
    const std::string shaField = std::string("\"sha256\": \"") + sha256 + "\"";
    return entry.find(sizeField) != std::string::npos && entry.find(shaField) != std::string::npos;
}

static bool prepareS6VpuResources(std::string& worker, std::string& module) {
    Dl_info info = {};
    if (!dladdr(reinterpret_cast<void*>(&prepareS6VpuResources), &info) || !info.dli_fname) return false;
    std::string library = info.dli_fname;
    const size_t libsSlash = library.find_last_of('/');
    if (libsSlash == std::string::npos) return false;
    std::string slot = library.substr(0, libsSlash);
    const size_t slotSlash = slot.find_last_of('/');
    if (slotSlash == std::string::npos) return false;
    slot.resize(slotSlash);
    const std::string sourceRoot = slot + "/vcodec/s6";
    const std::string tempRoot = "/tmp/loli-s6-vdec-0.6.0";
    if (mkdir(tempRoot.c_str(), 0700) != 0 && errno != EEXIST) return false;
    worker = tempRoot + "/loli_s6_vdec_worker";
    module = tempRoot + "/cv182x_vcodec_compat.ko";
    const std::string sourceWorker = sourceRoot + "/loli_s6_vdec_worker";
    const std::string sourceModule = sourceRoot + "/cv182x_vcodec_compat.ko";
    std::string manifest;
    if (!readBoundedTextFile(sourceRoot + "/manifest.json", manifest, 64U * 1024U) ||
        manifest.find("\"packageId\": \"cv1826-vcodec-compat-0.6.0\"") == std::string::npos ||
        manifest.find("\"boardModel\": \"Cvitek Cv1826 for Youdao Plum V0 version\"") == std::string::npos ||
        manifest.find("\"kernelRelease\": \"4.19.164-tag--g98c5e35349c5\"") == std::string::npos) {
        return false;
    }
    struct stat workerStat = {}, moduleStat = {};
    std::string workerSha, moduleSha;
    if (stat(sourceWorker.c_str(), &workerStat) != 0 || stat(sourceModule.c_str(), &moduleStat) != 0 ||
        workerStat.st_size <= 0 || moduleStat.st_size <= 0 ||
        !sha256File(sourceWorker, workerSha) || !sha256File(sourceModule, moduleSha) ||
        moduleSha != "96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b" ||
        !manifestFileMatches(manifest, "loli_s6_vdec_worker", static_cast<uint64_t>(workerStat.st_size), workerSha) ||
        !manifestFileMatches(manifest, "cv182x_vcodec_compat.ko", static_cast<uint64_t>(moduleStat.st_size), moduleSha)) {
        return false;
    }
    unlink(worker.c_str());
    unlink(module.c_str());
    if (!copyBoundedFile(sourceWorker, worker, 0700) || !copyBoundedFile(sourceModule, module, 0600)) {
        unlink(worker.c_str()); unlink(module.c_str());
        return false;
    }
    std::string copiedWorkerSha, copiedModuleSha;
    if (!sha256File(worker, copiedWorkerSha) || !sha256File(module, copiedModuleSha) ||
        copiedWorkerSha != workerSha || copiedModuleSha != moduleSha) {
        unlink(worker.c_str()); unlink(module.c_str());
        return false;
    }
    return true;
}

static void releaseS6VpuOwnership(pid_t workerPid) {
    if (workerPid <= 0) return;
    FILE* marker = fopen("/tmp/loli-s6-vdec.owner", "r");
    long ownerPid = -1;
    if (!marker || fscanf(marker, "%ld", &ownerPid) != 1 || ownerPid != static_cast<long>(workerPid)) {
        if (marker) fclose(marker);
        return;
    }
    fclose(marker);

    int lockFd = open("/tmp/loli-s6-vdec.lock", O_CREAT | O_RDWR | O_CLOEXEC, 0600);
    if (lockFd < 0 || flock(lockFd, LOCK_EX | LOCK_NB) != 0) {
        if (lockFd >= 0) close(lockFd);
        return;
    }
    // The CV1826 ISP panic record shows a delayed wait-list corruption after
    // a compatibility-module unload. Keep the verified module resident for
    // the remainder of this boot and release only this worker's ownership. The
    // module pins its bounded VDI allocations until reboot so delayed codec
    // DMA can never target pages recycled into the ISP or another subsystem.
    // Channels, userspace mappings and worker processes still end per session.
    unlink("/tmp/loli-s6-vdec.owner");
    flock(lockFd, LOCK_UN);
    close(lockFd);
}

static const char* s6VpuWorkerExitCategory(int status) {
    if (!WIFEXITED(status)) return "vpu_runtime_error";
    switch (WEXITSTATUS(status)) {
        case 20: return "kernel_mismatch";
        case 21: return "board_mismatch";
        case 22: return "vpu_memory_unavailable";
        case 23: return "module_load_failed";
        case 24: case 25: return "vendor_library_missing";
        case 26: case 27: case 28: case 29: case 30: return "channel_init_failed";
        case 31: return "conversion_unavailable";
        case 32: return "frame_timeout";
        default: return "vpu_runtime_error";
    }
}

static const char* levelStr(int lv) {
    switch(lv) {
        case LOG_NET:   return "N";
        case LOG_DEBUG: return "D";
        case LOG_INFO:  return "I";
        case LOG_WARN:  return "W";
        case LOG_ERROR: return "E";
        default:        return "?";
    }
}

void loli_log_init() {
    std::lock_guard<std::mutex> lk(g_logMtx);
    if (g_logFp) return;
    ::system("mkdir -p /userdata/applog 2>/dev/null");
    g_logFp = fopen("/userdata/applog/loli_s6_dev.txt", "a");
    if (!g_logFp) {
        fprintf(stderr, "[loli] 无法打开日志文件: %s\n", strerror(errno));
    }
    // 读持久化等级
    FILE* lf = fopen("/userdata/applog/loglevel", "r");
    if (lf) {
        int saved = LOG_ERROR;
        if (fscanf(lf, "%d", &saved) == 1 && saved >= 0 && saved <= 4)
            g_logLevel = saved;
        fclose(lf);
    }
    if (g_logFp) {
        time_t t = time(nullptr);
        char tb[64];
        strftime(tb, sizeof(tb), "%Y-%m-%d %H:%M:%S", localtime(&t));
        fprintf(g_logFp, "\n=== LoliAPP S6 启动 %s  日志等级=%d ===\n", tb, g_logLevel);
        fflush(g_logFp);
    }
}

void loli_log_l(int level, const char* fmt, ...) {
    if (level < g_logLevel) return;
    char buf[2048];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    std::lock_guard<std::mutex> lk(g_logMtx);
    fprintf(stderr, "[%s] %s\n", levelStr(level), buf);
    if (g_logFp) {
        fprintf(g_logFp, "[%s] %s\n", levelStr(level), buf);
        fflush(g_logFp);
    }
}

void loli_set_log_level(int level) {
    if (level < 0) level = 0;
    if (level > 4) level = 4;
    { std::lock_guard<std::mutex> lk(g_logMtx); g_logLevel = level; }
    FILE* lf = fopen("/userdata/applog/loglevel", "w");
    if (lf) { fprintf(lf, "%d\n", level); fclose(lf); }
    LOG_E("[Log] 日志等级已设置为 %d (%s)", level, levelStr(level));
}

int loli_get_log_level() { return g_logLevel; }

// ============================================================
//  工具函数
// ============================================================
int64_t VideoBridge::nowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000LL + ts.tv_nsec / 1000000LL;
}

bool VideoBridge::isHttpUrl(const std::string& p) {
    return p.rfind("http://",0)==0 || p.rfind("https://",0)==0
        || p.rfind("rtmp://",0)==0 || p.rfind("rtsp://",0)==0;
}

bool VideoBridge::needBiliHeader(const std::string& path) {
    return path.find("bilivideo.com") != std::string::npos
        || path.find("bilibili.com")  != std::string::npos
        || path.find("akamaized.net") != std::string::npos
        || path.find("mountaintoys.cn") != std::string::npos
        || path.find("hdslb.com")    != std::string::npos
        || path.find("bvc=vod")      != std::string::npos
        || path.find("os=mcdn")      != std::string::npos;
}

bool VideoBridge::queryFramebufferGeometry(int& physW, int& physH, int& virtW, int& virtH) {
    FILE* fp = popen("fbset -fb /dev/fb0 -s 2>/dev/null", "r");
    if (!fp) return false;

    char line[256];
    bool ok = false;
    while (fgets(line, sizeof(line), fp)) {
        char* geometry = strstr(line, "geometry");
        if (!geometry) continue;

        int x = 0;
        int y = 0;
        int vx = 0;
        int vy = 0;
        int bpp = 0;
        if (sscanf(geometry, "geometry %d %d %d %d %d", &x, &y, &vx, &vy, &bpp) == 5 &&
            x > 0 && y > 0) {
            physW = x;
            physH = y;
            virtW = vx > 0 ? vx : x;
            virtH = vy > 0 ? vy : y;
            ok = true;
            break;
        }
    }

    pclose(fp);
    return ok;
}

bool VideoBridge::refreshDisplayGeometry() {
    int physW = physW_;
    int physH = physH_;
    int virtW = 0;
    int virtH = 0;

    if (queryFramebufferGeometry(physW, physH, virtW, virtH)) {
        physW_ = physW;
        physH_ = physH;
        VLOG_I("fbset geometry: phys=%dx%d virt=%dx%d", physW_, physH_, virtW, virtH);
    } else {
        physW_ = VIDEO_DEFAULT_PHYS_W;
        physH_ = VIDEO_DEFAULT_PHYS_H;
        VLOG_W("fbset 读取失败，回退默认 geometry %dx%d", physW_, physH_);
    }

    logicW_ = physH_;
    logicH_ = physW_;
    return true;
}

/**
 * 获取 ALSA 音频设备（基于 AudioOutputManager 扫描结果）
 *
 * 优先级：用户手动指定 > snapshot.preferred（通常为内置扬声器）
 * 蓝牙设备仅在用户手动 SET_OUTPUT 时使用，不会自动选择。
 */
std::string VideoBridge::getAlsaDevice() {
    // 优先使用手动指定的设备
    if (!manualOutputName_.empty()) {
        VLOG_I("getAlsaDevice: manual='%s'", manualOutputName_.c_str());
        return manualOutputName_;
    }
    if (!audioOutputDevice_.empty()) {
        VLOG_I("getAlsaDevice: audioOutputDevice_='%s'", audioOutputDevice_.c_str());
        return audioOutputDevice_;
    }

    // 使用 snapshot 中的 preferred（内置扬声器）
    if (!audioSnapshot_.preferred.name.empty()) {
        VLOG_I("getAlsaDevice: preferred='%s' label='%s'",
               audioSnapshot_.preferred.name.c_str(),
               audioSnapshot_.preferred.label.c_str());
        return audioSnapshot_.preferred.name;
    }

    VLOG_I("getAlsaDevice: fallback to 'default'");
    return "default";
}

/**
 * 逻辑横屏坐标(lx,ly,lw,lh) → fb0 物理坐标(px,py,pw,ph)
 * 硬件 270°CW 旋转：逻辑(x,y) = 物理(y, H-1-x)
 * 所以物理区域：px=ly, py=H-lx-lw, pw=lh, ph=lw
 */
void VideoBridge::logicToPhys(int lx, int ly, int lw, int lh,
                              int& px, int& py, int& pw, int& ph) const {
    px = ly;
    py = physH_ - lx - lw;
    pw = lh;
    ph = lw;
    if (px < 0) px = 0;
    if (py < 0) py = 0;
    if (px + pw > physW_) pw = physW_ - px;
    if (py + ph > physH_) ph = physH_ - py;
}

int64_t VideoBridge::currentPlaybackPositionMs() const {
    int64_t elapsed = nowMs() - tStart_;
    int64_t paused = tPausedAcc_;
    if (tPauseAt_ > 0) paused += nowMs() - tPauseAt_;
    int64_t posMs = tSeekBase_ + (int64_t)((elapsed - paused) * playbackSpeed_);
    if (posMs < 0) posMs = 0;
    if (tDuration_ > 0 && posMs > tDuration_) posMs = tDuration_;
    return posMs;
}

int64_t VideoBridge::currentStandaloneAudioPositionMs() const {
    if (actx_.pid <= 0) return audioLastPositionMs_.load();
    int64_t elapsed = nowMs() - actx_.startMs;
    int64_t paused = actx_.pauseAcc;
    if (actx_.pauseAt > 0) paused += nowMs() - actx_.pauseAt;
    int64_t posMs = actx_.seekMs + (elapsed - paused);
    if (posMs < 0) posMs = 0;
    if (actx_.durationMs > 0 && posMs > actx_.durationMs) posMs = actx_.durationMs;
    return posMs;
}

void VideoBridge::recalcVideoRectLocked() {
    int lx = vctx_.lx;
    int ly = vctx_.ly;
    int lw = vctx_.lw;
    int lh = vctx_.lh;

    // Surface callers already reserve their own controls.  The historical
    // 50px bars belonged to tools_fmpeg and must not shrink VideoSurface's
    // explicit full-screen rectangle.
    const int maxLw = autoLayout_ ? std::max(1, logicW_ - VIDEO_LEFT_BAR_W - VIDEO_SIDE_PANEL_W)
                                  : std::max(1, logicW_);
    const int maxLh = autoLayout_ ? std::max(1, logicH_ - VIDEO_BOTTOM_BAR_H)
                                  : std::max(1, logicH_);
    if (autoLayout_ || lw <= 0 || lh <= 0) {
        lw = maxLw;
        lh = maxLh;
        // Legacy auto-layout keeps the old tools_fmpeg control gutters.
        lx = VIDEO_LEFT_BAR_W;
        ly = 0;
    } else {
        // 短板边自适应：当请求尺寸超出可用区域时，按短边优先等比缩放，避免溢出
        bool resized = false;
        if (lw > maxLw || lh > maxLh) {
            const double reqW = std::max(1, lw);
            const double reqH = std::max(1, lh);
            const double aspect = reqW / reqH;
            const int shortSide = std::max(1, std::min(maxLw, maxLh));

            int fitLw = 0;
            int fitLh = 0;
            if (aspect >= 1.0) {
                fitLh = shortSide;
                fitLw = (int)std::lround((double)fitLh * aspect);
            } else {
                fitLw = shortSide;
                fitLh = (int)std::lround((double)fitLw / std::max(0.001, aspect));
            }

            // 二次限幅，确保严格落在可用区域内
            double scale = std::min((double)maxLw / std::max(1, fitLw),
                                    (double)maxLh / std::max(1, fitLh));
            if (scale < 1.0) {
                fitLw = (int)std::floor(fitLw * scale);
                fitLh = (int)std::floor(fitLh * scale);
            }
            lw = std::max(1, std::min(maxLw, fitLw));
            lh = std::max(1, std::min(maxLh, fitLh));
            resized = true;
        }

        // 发生缩放时按可用区域居中，避免贴边
        if (resized) {
            lx = std::max(0, (maxLw - lw) / 2);
            ly = std::max(0, (maxLh - lh) / 2);
        } else {
            if (lx < 0) lx = 0;
            if (ly < 0) ly = 0;
            if (lx + lw > maxLw) lx = std::max(0, maxLw - lw);
            if (ly + lh > maxLh) ly = std::max(0, maxLh - lh);
        }
    }

    vctx_.lx = lx;
    vctx_.ly = ly;
    vctx_.lw = lw;
    vctx_.lh = lh;
    logicToPhys(lx, ly, lw, lh, vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    VLOG_I("逻辑区域自适应: logic(%d,%d,%d,%d) max(%d,%d) auto=%d",
           vctx_.lx, vctx_.ly, vctx_.lw, vctx_.lh, maxLw, maxLh, (int)autoLayout_);
}

void VideoBridge::clearRegionOnAllPages(int px, int py, int pw, int ph) {
    if (!fbBuf_ || fbLineBytes_ <= 0 || fbBytesPerPixel_ <= 0) return;
    int cw = std::min(pw, physW_ - px);
    int ch = std::min(ph, physH_ - py);
    if (cw <= 0 || ch <= 0) return;

    const size_t rowBytes = (size_t)cw * fbBytesPerPixel_;
    for (int page = 0; page < fbPageCount_; ++page) {
        uint8_t* base = fbBuf_ + (size_t)page * physH_ * fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            memset(base + (size_t)(py + row) * fbLineBytes_ + (size_t)px * fbBytesPerPixel_, 0, rowBytes);
        }
    }
}

// ============================================================
//  探测视频时长（ffprobe，仅本地文件）
// ============================================================
int64_t VideoBridge::probeDurationMs(const std::string& path) {
    if (isHttpUrl(path)) return 0;
    char cmd[2048];
    snprintf(cmd, sizeof(cmd),
        "ffprobe -v quiet -show_entries format=duration -of csv=p=0 \"%s\" 2>/dev/null",
        path.c_str());
    FILE* fp = popen(cmd, "r");
    if (!fp) return 0;
    char buf[64] = {0};
    int64_t ms = 0;
    if (fgets(buf, sizeof(buf), fp)) {
        double sec = atof(buf);
        ms = (int64_t)(sec * 1000.0);
        VLOG_I("时长: %.2fs", sec);
    }
    pclose(fp);
    return ms;
}

// ============================================================
//  帧缓冲管理
// ============================================================
bool VideoBridge::openFb() {
    if (fbFd_ >= 0) return true;
    refreshDisplayGeometry();
    fbFd_ = open("/dev/fb0", O_RDWR);
    if (fbFd_ < 0) { VLOG_E("打开 /dev/fb0 失败: %s", strerror(errno)); return false; }
    struct fb_var_screeninfo var;
    struct fb_fix_screeninfo fix;
    if (ioctl(fbFd_, FBIOGET_VSCREENINFO, &var) < 0) {
        VLOG_E("FBIOGET_VSCREENINFO: %s", strerror(errno));
        close(fbFd_); fbFd_ = -1; return false;
    }
    if (ioctl(fbFd_, FBIOGET_FSCREENINFO, &fix) < 0) {
        VLOG_E("FBIOGET_FSCREENINFO: %s", strerror(errno));
        close(fbFd_); fbFd_ = -1; return false;
    }
    // 以 fbset 结果为主，仅在 fbset 失效时才回退到 ioctl 尺寸
    if ((physW_ <= 0 || physH_ <= 0) && var.xres > 0 && var.yres > 0) {
        physW_ = (int)var.xres;
        physH_ = (int)var.yres;
        logicW_ = physH_;
        logicH_ = physW_;
        VLOG_W("fbset无效，回退到fb0尺寸 %dx%d", physW_, physH_);
    } else if (var.xres > 0 && var.yres > 0 &&
               (physW_ != (int)var.xres || physH_ != (int)var.yres)) {
        VLOG_I("保持fbset尺寸 %dx%d（fb0报告 %ux%u）",
               physW_, physH_, var.xres, var.yres);
    }

    fbBpp_ = (int)var.bits_per_pixel;
    if (fbBpp_ <= 0) fbBpp_ = 32;
    fbBytesPerPixel_ = std::max(1, (fbBpp_ + 7) / 8);
    fbPageH_ = (int)var.yres;
    if (fbPageH_ <= 0) fbPageH_ = physH_;

    // 先尝试开启双缓冲：虚拟高度至少两页
    if ((int)var.yres_virtual < fbPageH_ * 2) {
        struct fb_var_screeninfo req = var;
        req.yres_virtual = (unsigned)(fbPageH_ * 2);
        req.activate = FB_ACTIVATE_NOW;
        if (ioctl(fbFd_, FBIOPUT_VSCREENINFO, &req) < 0) {
            VLOG_W("FBIOPUT_VSCREENINFO(双缓冲)失败: %s，降级单缓冲", strerror(errno));
        } else {
            if (ioctl(fbFd_, FBIOGET_VSCREENINFO, &var) < 0) {
                VLOG_W("刷新VSCREENINFO失败: %s", strerror(errno));
            }
        }
    }

    fbVirtH_ = (int)var.yres_virtual;
    if (fbVirtH_ <= 0) fbVirtH_ = fbPageH_;
    fbLineBytes_ = (int)fix.line_length;
    if (fbLineBytes_ <= 0) {
        fbLineBytes_ = (int)(var.xres_virtual > 0 ? var.xres_virtual : physW_) * fbBytesPerPixel_;
    }
    fbPageCount_ = std::max(1, fbVirtH_ / std::max(1, fbPageH_));
    fbCanPan_ = (fbPageCount_ >= 2);
    fbActivePage_ = 0;
    fbMapSize_ = fix.smem_len > 0
        ? (size_t)fix.smem_len
        : (size_t)fbLineBytes_ * fbVirtH_;

    VLOG_I("fb0: phys=%dx%d pageH=%d virtH=%d lineBytes=%d pages=%d bpp=%d pan=%d",
           physW_, physH_, fbPageH_, fbVirtH_, fbLineBytes_, fbPageCount_, fbBpp_, (int)fbCanPan_);

    fbBuf_ = (uint8_t*)mmap(nullptr, fbMapSize_, PROT_READ|PROT_WRITE, MAP_SHARED, fbFd_, 0);
    if (fbBuf_ == MAP_FAILED) {
        VLOG_E("mmap fb0: %s", strerror(errno));
        fbBuf_ = nullptr; close(fbFd_); fbFd_ = -1; return false;
    }
    VLOG_I("fb0 mmap 成功 mapSz=%zu", fbMapSize_);
    return true;
}

void VideoBridge::closeFb() {
    if (fbBuf_) { munmap(fbBuf_, fbMapSize_); fbBuf_=nullptr; }
    fbVirtH_ = 0;
    fbPageH_ = 0;
    fbLineBytes_ = 0;
    fbPageCount_ = 1;
    fbMapSize_ = 0;
    fbActivePage_ = 0;
    fbCanPan_ = false;
    fbBpp_ = 32;
    fbBytesPerPixel_ = 4;
    if (fbFd_ >= 0) { close(fbFd_); fbFd_ = -1; }
}

bool VideoBridge::openNativeVo(int px, int py, int width, int height) {
    closeNativeVo();
    if (width <= 0 || height <= 0 || px < 0 || py < 0) return false;

    nativeVoIonFd_ = open("/dev/ion", O_RDWR | O_DSYNC | O_CLOEXEC);
    if (nativeVoIonFd_ < 0) {
        VLOG_W("S6 VO: ion_open_failed errno=%d", errno);
        closeNativeVo();
        return false;
    }
    uint32_t heapId = 0;
    if (!findLoliCarveoutHeap(nativeVoIonFd_, heapId)) {
        VLOG_W("S6 VO: carveout_heap_unavailable errno=%d", errno);
        closeNativeVo();
        return false;
    }

    nativeVoFd_ = open("/dev/video109", O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (nativeVoFd_ < 0) {
        VLOG_W("S6 VO: display_open_failed errno=%d", errno);
        closeNativeVo();
        return false;
    }

    const v4l2_buf_type type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE;
    v4l2_format fmt = {};
    fmt.type = type;
    fmt.fmt.pix_mp.width = static_cast<uint32_t>(width);
    fmt.fmt.pix_mp.height = static_cast<uint32_t>(height);
    fmt.fmt.pix_mp.pixelformat = V4L2_PIX_FMT_BGR24;
    fmt.fmt.pix_mp.field = V4L2_FIELD_NONE;
    fmt.fmt.pix_mp.num_planes = 1;
    if (ioctl(nativeVoFd_, VIDIOC_S_FMT, &fmt) != 0 || fmt.fmt.pix_mp.num_planes != 1 ||
        fmt.fmt.pix_mp.width != static_cast<uint32_t>(width) ||
        fmt.fmt.pix_mp.height != static_cast<uint32_t>(height) ||
        fmt.fmt.pix_mp.plane_fmt[0].bytesperline < static_cast<uint32_t>(width * 3) ||
        fmt.fmt.pix_mp.plane_fmt[0].sizeimage == 0) {
        VLOG_W("S6 VO: format_rejected errno=%d", errno);
        closeNativeVo();
        return false;
    }

    v4l2_selection selection = {};
    selection.type = type;
    selection.target = V4L2_SEL_TGT_COMPOSE;
    selection.r.left = px;
    selection.r.top = py;
    selection.r.width = static_cast<uint32_t>(width);
    selection.r.height = static_cast<uint32_t>(height);
    if (ioctl(nativeVoFd_, VIDIOC_S_SELECTION, &selection) != 0) {
        VLOG_W("S6 VO: compose_rejected errno=%d", errno);
        closeNativeVo();
        return false;
    }

    v4l2_requestbuffers req = {};
    req.type = type;
    req.memory = V4L2_MEMORY_USERPTR;
    req.count = 3;
    if (ioctl(nativeVoFd_, VIDIOC_REQBUFS, &req) != 0 || req.count == 0) {
        VLOG_W("S6 VO: reqbufs_failed errno=%d count=%u", errno, req.count);
        closeNativeVo();
        return false;
    }

    nativeVoWidth_ = width;
    nativeVoHeight_ = height;
    nativeVoStride_ = static_cast<int>(fmt.fmt.pix_mp.plane_fmt[0].bytesperline);
    nativeVoFrameSize_ = static_cast<size_t>(fmt.fmt.pix_mp.plane_fmt[0].sizeimage);
    nativeVoBuffers_.resize(std::min<uint32_t>(req.count, 3));
    for (size_t i = 0; i < nativeVoBuffers_.size(); ++i) {
        LoliIonAllocationData allocation = {};
        allocation.len = nativeVoFrameSize_;
        allocation.heap_id_mask = 1u << heapId;
        std::snprintf(allocation.name, sizeof(allocation.name), "loli_vo_%u", static_cast<unsigned>(i));
        if (ioctl(nativeVoIonFd_, LOLI_ION_IOC_ALLOC, &allocation) != 0 ||
            allocation.fd > static_cast<uint32_t>(INT_MAX) || allocation.paddr == 0 ||
            allocation.paddr > static_cast<uint64_t>(ULONG_MAX)) {
            VLOG_W("S6 VO: ion_alloc_failed errno=%d index=%u", errno, static_cast<unsigned>(i));
            closeNativeVo();
            return false;
        }
        NativeVoBuffer& slot = nativeVoBuffers_[i];
        slot.dmaFd = static_cast<int>(allocation.fd);
        slot.length = static_cast<size_t>(allocation.len);
        slot.physical = allocation.paddr;
        slot.data = static_cast<uint8_t*>(mmap(nullptr, slot.length, PROT_READ | PROT_WRITE,
                                               MAP_SHARED, slot.dmaFd, 0));
        if (slot.data == MAP_FAILED) {
            slot.data = nullptr;
            VLOG_W("S6 VO: ion_mmap_failed errno=%d index=%u", errno, static_cast<unsigned>(i));
            closeNativeVo();
            return false;
        }
        std::memset(slot.data, 0, slot.length);
    }

    nativeVoPresented_ = 0;
    nativeVoDropped_ = 0;
    nativeVoStreaming_ = false;
    nativeVoActive_ = true;
    VLOG_I("S6 VO: ready format=bgr24 size=%dx%d stride=%d buffers=%u compose=%d,%d,%dx%d",
           nativeVoWidth_, nativeVoHeight_, nativeVoStride_,
           static_cast<unsigned>(nativeVoBuffers_.size()), px, py, width, height);
    return true;
}

void VideoBridge::reclaimNativeVoBuffers() {
    if (nativeVoFd_ < 0 || !nativeVoStreaming_) return;
    for (;;) {
        v4l2_buffer buffer = {};
        v4l2_plane plane = {};
        buffer.type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE;
        buffer.memory = V4L2_MEMORY_USERPTR;
        buffer.length = 1;
        buffer.m.planes = &plane;
        if (ioctl(nativeVoFd_, VIDIOC_DQBUF, &buffer) != 0) {
            if (errno != EAGAIN && errno != EINTR) VLOG_W("S6 VO: dqbuf_failed errno=%d", errno);
            break;
        }
        if (buffer.index < nativeVoBuffers_.size()) nativeVoBuffers_[buffer.index].queued = false;
    }
}

bool VideoBridge::submitNativeVoFrame(const uint8_t* frame, int width, int height) {
    if (!nativeVoActive_ || nativeVoFd_ < 0 || !frame || width != nativeVoWidth_ || height != nativeVoHeight_) return false;
    reclaimNativeVoBuffers();
    size_t index = nativeVoBuffers_.size();
    for (size_t i = 0; i < nativeVoBuffers_.size(); ++i) {
        if (!nativeVoBuffers_[i].queued) { index = i; break; }
    }
    if (index >= nativeVoBuffers_.size()) {
        ++nativeVoDropped_;
        return false;
    }

    NativeVoBuffer& slot = nativeVoBuffers_[index];
    const size_t sourceStride = static_cast<size_t>(width) * 3u;
    for (int row = 0; row < height; ++row) {
        uint8_t* destination = slot.data + static_cast<size_t>(row) * nativeVoStride_;
        std::memcpy(destination, frame + static_cast<size_t>(row) * sourceStride, sourceStride);
        if (static_cast<size_t>(nativeVoStride_) > sourceStride) {
            std::memset(destination + sourceStride, 0, static_cast<size_t>(nativeVoStride_) - sourceStride);
        }
    }
    // CV1826's carveout heap is DMA coherent for cvi-disp.  Its dma-buf mmap
    // rejects msync(EINVAL); the USERPTR consumer observes writes directly.

    v4l2_buffer buffer = {};
    v4l2_plane plane = {};
    buffer.type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE;
    buffer.memory = V4L2_MEMORY_USERPTR;
    buffer.index = static_cast<uint32_t>(index);
    buffer.length = 1;
    buffer.m.planes = &plane;
    plane.m.userptr = static_cast<unsigned long>(slot.physical);
    plane.length = static_cast<uint32_t>(slot.length);
    plane.bytesused = static_cast<uint32_t>(nativeVoStride_ * nativeVoHeight_);
    if (ioctl(nativeVoFd_, VIDIOC_QBUF, &buffer) != 0) {
        VLOG_W("S6 VO: qbuf_failed errno=%d index=%u", errno, static_cast<unsigned>(index));
        ++nativeVoDropped_;
        return false;
    }
    slot.queued = true;
    if (!nativeVoStreaming_) {
        v4l2_buf_type type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE;
        if (ioctl(nativeVoFd_, VIDIOC_STREAMON, &type) != 0) {
            VLOG_W("S6 VO: streamon_failed errno=%d", errno);
            slot.queued = false;
            ++nativeVoDropped_;
            return false;
        }
        nativeVoStreaming_ = true;
        VLOG_I("S6 VO: first_frame");
    }
    ++nativeVoPresented_;
    return true;
}

void VideoBridge::closeNativeVo() {
    if (nativeVoFd_ >= 0 && nativeVoStreaming_) {
        v4l2_buf_type type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE;
        if (ioctl(nativeVoFd_, VIDIOC_STREAMOFF, &type) != 0) VLOG_W("S6 VO: streamoff_failed errno=%d", errno);
    }
    nativeVoStreaming_ = false;
    if (nativeVoFd_ >= 0) {
        v4l2_requestbuffers req = {};
        req.type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE;
        req.memory = V4L2_MEMORY_USERPTR;
        req.count = 0;
        ioctl(nativeVoFd_, VIDIOC_REQBUFS, &req);
    }
    for (auto& slot : nativeVoBuffers_) {
        if (slot.data) munmap(slot.data, slot.length);
        if (slot.dmaFd >= 0) close(slot.dmaFd);
        slot = NativeVoBuffer();
    }
    nativeVoBuffers_.clear();
    if (nativeVoFd_ >= 0) close(nativeVoFd_);
    if (nativeVoIonFd_ >= 0) close(nativeVoIonFd_);
    if (nativeVoActive_ || nativeVoPresented_ || nativeVoDropped_) {
        VLOG_I("S6 VO: closed presented=%llu dropped=%llu",
               static_cast<unsigned long long>(nativeVoPresented_),
               static_cast<unsigned long long>(nativeVoDropped_));
    }
    nativeVoFd_ = -1;
    nativeVoIonFd_ = -1;
    nativeVoWidth_ = 0;
    nativeVoHeight_ = 0;
    nativeVoStride_ = 0;
    nativeVoFrameSize_ = 0;
    nativeVoActive_ = false;
    nativeVoPresented_ = 0;
    nativeVoDropped_ = 0;
}

void VideoBridge::renderFrameToRegion(const uint8_t* frame, int px, int py, int pw, int ph) {
    if (!fbBuf_ || fbFd_ < 0 || fbLineBytes_ <= 0 || fbBytesPerPixel_ <= 0) return;
    int cw = std::min(pw, physW_ - px);
    int ch = std::min(ph, physH_ - py);
    if (cw <= 0 || ch <= 0) return;

    const size_t srcRowBytes = (size_t)pw * fbBytesPerPixel_;
    std::vector<SurfaceRect> logicalExcluded;
    {
        std::lock_guard<std::mutex> lock(surfaceMutex_);
        logicalExcluded = surfaceExcludedRects_;
    }
    std::vector<SurfaceRect> physicalExcluded;
    physicalExcluded.reserve(logicalExcluded.size());
    for (const auto& logical : logicalExcluded) {
        SurfaceRect physical;
        logicToPhys(logical.x, logical.y, logical.width, logical.height,
                    physical.x, physical.y, physical.width, physical.height);
        if (physical.width > 0 && physical.height > 0) physicalExcluded.push_back(physical);
    }

    // Falcon owns framebuffer page flipping. The video writer mirrors only
    // the pixels it owns into every page and never calls FBIOPAN_DISPLAY.
    // This prevents full-screen video from racing Falcon and exposing a half
    // updated page. Small control rectangles are skipped so the video copy
    // cannot overwrite the Vue controls on the same framebuffer.

    for (int page = 0; page < fbPageCount_; ++page) {
        uint8_t* base = fbBuf_ + (size_t)page * (size_t)std::max(1, fbPageH_) * (size_t)fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            const int destY = py + row;
            std::vector<std::pair<int, int> > blocked;
            for (const auto& excluded : physicalExcluded) {
                if (destY < excluded.y || destY >= excluded.y + excluded.height) continue;
                const int begin = std::max(px, excluded.x);
                const int end = std::min(px + cw, excluded.x + excluded.width);
                if (end > begin) blocked.push_back(std::make_pair(begin, end));
            }
            std::sort(blocked.begin(), blocked.end());
            int cursor = px;
            for (const auto& span : blocked) {
                if (span.first > cursor) {
                    const size_t count = (size_t)(span.first - cursor) * fbBytesPerPixel_;
                    memcpy(base + (size_t)destY * fbLineBytes_ + (size_t)cursor * fbBytesPerPixel_,
                           frame + (size_t)row * srcRowBytes + (size_t)(cursor - px) * fbBytesPerPixel_, count);
                }
                cursor = std::max(cursor, span.second);
            }
            if (cursor < px + cw) {
                const size_t count = (size_t)(px + cw - cursor) * fbBytesPerPixel_;
                memcpy(base + (size_t)destY * fbLineBytes_ + (size_t)cursor * fbBytesPerPixel_,
                       frame + (size_t)row * srcRowBytes + (size_t)(cursor - px) * fbBytesPerPixel_, count);
            }
        }
    }
}

// ============================================================
//  核心：启动统一的 ffmpeg 进程
//
//  一个 ffmpeg 命令同时处理视频帧和音频：
//    ffmpeg -i input
//           -map 0:v -vf scale+setpts -f rawvideo -pix_fmt bgra pipe:1   (视频→stdout)
//           -map 0:a -af aresample+atempo -f s16le /tmp/loli_audio.fifo  (音频→FIFO)
//
//  同一个 ffmpeg 进程保证音视频天然同步，即使倍速也完全对齐
//  aplay/bluealsa-aplay 以独立进程读取 FIFO 播放音频
// ============================================================

static const char* AUDIO_FIFO = "/tmp/loli_audio_s6.fifo";

bool VideoBridge::startCombinedProcess(const std::string& path, double seekSec) {
    // 创建音频 FIFO（如不存在则创建）
    unlink(AUDIO_FIFO);
    if (mkfifo(AUDIO_FIFO, 0666) < 0 && errno != EEXIST) {
        VLOG_W("mkfifo 失败: %s，降级为纯视频", strerror(errno));
    }

    // ffmpeg 直接输出目标物理区域大小的帧。
    // 等比模式下使用 scale+pad 补黑边；拉伸模式下直接铺满。
    const int pw = vctx_.pw;
    const int ph = vctx_.ph;
    double spd = playbackSpeed_;
    bool useRgb = false;
    { std::lock_guard<std::mutex> lock(rgbMutex_); useRgb = rgbBound_ && rgbInlineMode_; }
    const char* rawPixFmt = "bgra";
    if (nativeVoActive_) rawPixFmt = "bgr24";
    else if (!useRgb && fbBytesPerPixel_ == 2) rawPixFmt = "rgb565le";
    else if (!useRgb && fbBytesPerPixel_ == 3) rawPixFmt = "bgr24";

    char vf[512], af[256], sizeStr[32];
    snprintf(sizeStr, sizeof(sizeStr), "%dx%d", pw, ph);

    if (spd < 0.99 || spd > 1.01) {
        double pts_factor = 1.0 / spd;
        if (videoRotate_ && !useRgb) {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=w='max(2,trunc(min(%d,iw*%d/ih)/2)*2)':h='max(2,trunc(min(%d,ih*%d/iw)/2)*2)':flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setpts=%.6f*PTS,transpose=2",
                    ph, pw, pw, ph, ph, pw, pts_factor);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,setpts=%.6f*PTS,transpose=2",
                    ph, pw, pts_factor);
            }
        } else {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=w='max(2,trunc(min(%d,iw*%d/ih)/2)*2)':h='max(2,trunc(min(%d,ih*%d/iw)/2)*2)':flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setpts=%.6f*PTS",
                    pw, ph, ph, pw, pw, ph, pts_factor);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,setpts=%.6f*PTS",
                    pw, ph, pts_factor);
            }
        }
        if (spd >= 0.5 && spd <= 2.0) {
            snprintf(af, sizeof(af), "aresample=48000,atempo=%.4f", spd);
        } else if (spd > 2.0) {
            double a1 = sqrt(spd); double a2 = spd / a1;
            snprintf(af, sizeof(af), "aresample=48000,atempo=%.4f,atempo=%.4f", a1, a2);
        } else {
            snprintf(af, sizeof(af), "aresample=48000,atempo=0.5,atempo=%.4f", spd/0.5);
        }
    } else {
        if (videoRotate_ && !useRgb) {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=w='max(2,trunc(min(%d,iw*%d/ih)/2)*2)':h='max(2,trunc(min(%d,ih*%d/iw)/2)*2)':flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,transpose=2",
                    ph, pw, pw, ph, ph, pw);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,transpose=2", ph, pw);
            }
        } else {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=w='max(2,trunc(min(%d,iw*%d/ih)/2)*2)':h='max(2,trunc(min(%d,ih*%d/iw)/2)*2)':flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black",
                    pw, ph, ph, pw, pw, ph);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear", pw, ph);
            }
        }
        snprintf(af, sizeof(af), "aresample=48000");
    }

    bool isNet = isHttpUrl(path);
    bool needHdr = needBiliHeader(path);
    const char* headers =
        "Referer: https://www.bilibili.com\r\n"
        "Origin: https://www.bilibili.com\r\n"
        "User-Agent: Mozilla/5.0 (Linux armv7l)\r\n";

    char ssStr[32] = "";
    if (seekSec > 0.01) snprintf(ssStr, sizeof(ssStr), "%.3f", seekSec);

    // H.264 on the verified Youdao S6 firmware is decoded out-of-process by
    // the CV1826 VDEC worker. The existing FFmpeg process remains responsible
    // for demux, Annex-B/AUD normalization and audio only; it never software-
    // decodes the video stream on this path.
    if (useRgb && decoderCodec_ == "h264" && !vpuRuntimeFailed_.load()) {
        std::string vpuFailureCategory = "resource_corrupt";
        std::string workerPath, modulePath;
        if (prepareS6VpuResources(workerPath, modulePath)) {
            vpuFailureCategory = "channel_init_failed";
            int bitstreamPipe[2] = {-1, -1};
            int framePipe[2] = {-1, -1};
            if (pipe(bitstreamPipe) == 0 && pipe(framePipe) == 0) {
                const pid_t workerPid = fork();
                if (workerPid == 0) {
                    arm_child_parent_death_sig();
                    dup2(bitstreamPipe[0], STDIN_FILENO);
                    dup2(framePipe[1], STDOUT_FILENO);
                    close(bitstreamPipe[0]); close(bitstreamPipe[1]);
                    close(framePipe[0]); close(framePipe[1]);
                    int logFd = open("/userdata/applog/loli_s6_vdec_worker.txt", O_WRONLY | O_CREAT | O_APPEND, 0600);
                    if (logFd >= 0) { dup2(logFd, STDERR_FILENO); close(logFd); }
                    char widthArg[16], heightArg[16], fpsNumArg[16], fpsDenArg[16], speedArg[24];
                    snprintf(widthArg, sizeof(widthArg), "%d", vpuSourceWidth_);
                    snprintf(heightArg, sizeof(heightArg), "%d", vpuSourceHeight_);
                    snprintf(fpsNumArg, sizeof(fpsNumArg), "%u", vpuFpsNumerator_);
                    snprintf(fpsDenArg, sizeof(fpsDenArg), "%u", vpuFpsDenominator_);
                    snprintf(speedArg, sizeof(speedArg), "%.4f", playbackSpeed_);
                    execl(workerPath.c_str(), "loli_s6_vdec_worker",
                          "--module", modulePath.c_str(), "--width", widthArg, "--height", heightArg,
                          "--fps-num", fpsNumArg, "--fps-den", fpsDenArg, "--speed", speedArg,
                          static_cast<char*>(nullptr));
                    _exit(127);
                }
                if (workerPid > 0) {
                    const pid_t ffmpegPid = fork();
                    if (ffmpegPid == 0) {
                        arm_child_parent_death_sig();
                        setsid();
                        close(STDIN_FILENO);
                        dup2(bitstreamPipe[1], STDOUT_FILENO);
                        close(bitstreamPipe[0]); close(bitstreamPipe[1]);
                        close(framePipe[0]); close(framePipe[1]);
                        int logFd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY | O_CREAT | O_APPEND, 0644);
                        if (logFd >= 0) { dup2(logFd, STDERR_FILENO); close(logFd); }
                        std::vector<const char*> args;
                        args.push_back("ffmpeg"); args.push_back("-y");
                        if (needHdr) { args.push_back("-headers"); args.push_back(headers); }
                        if (ssStr[0]) { args.push_back("-ss"); args.push_back(ssStr); }
                        args.push_back("-i"); args.push_back(path.c_str());
                        const bool separateAudio = !audioTrackUrl_.empty();
                        if (separateAudio) {
                            if (needBiliHeader(audioTrackUrl_)) { args.push_back("-headers"); args.push_back(headers); }
                            args.push_back("-i"); args.push_back(audioTrackUrl_.c_str());
                        }
                        args.push_back("-nostdin"); args.push_back("-v"); args.push_back("warning");
                        args.push_back("-map"); args.push_back(separateAudio ? "1:a:0" : "0:a:0?");
                        args.push_back("-af"); args.push_back(af);
                        args.push_back("-c:a"); args.push_back("pcm_s16le");
                        args.push_back("-f"); args.push_back("s16le");
                        args.push_back("-ar"); args.push_back("48000");
                        args.push_back("-ac"); args.push_back("2");
                        args.push_back("-vn"); args.push_back(AUDIO_FIFO);
                        args.push_back("-map"); args.push_back("0:v:0");
                        args.push_back("-c:v"); args.push_back("copy");
                        args.push_back("-bsf:v"); args.push_back("h264_mp4toannexb,h264_metadata=aud=insert");
                        args.push_back("-an"); args.push_back("-f"); args.push_back("h264");
                        args.push_back("pipe:1"); args.push_back(nullptr);
                        execvp("ffmpeg", const_cast<char* const*>(args.data()));
                        _exit(127);
                    }
                    close(bitstreamPipe[0]); close(bitstreamPipe[1]);
                    close(framePipe[1]);
                    if (ffmpegPid > 0) {
                        FILE* fp = fdopen(framePipe[0], "rb");
                        if (fp) {
                            setvbuf(fp, nullptr, _IONBF, 0);
                            vctx_.pid = ffmpegPid;
                            vctx_.vpuPid = workerPid;
                            vctx_.fp = fp;
                            vpuActive_ = true;
                            decoderBackend_ = "cvi-vdec";
                            decoderHardware_ = true;
                            decoderFallbackReason_.clear();
                            usleep(120000);
                            int workerStatus = 0;
                            if (waitpid(workerPid, &workerStatus, WNOHANG) == 0) {
                                VLOG_I("decoder backend=cvi-vdec hardware=1 codec=h264 worker=ready");
                                return true;
                            }
                            vpuFailureCategory = s6VpuWorkerExitCategory(workerStatus);
                            vctx_.vpuPid = -1;
                            vctx_.pid = -1;
                            vctx_.fp = nullptr;
                            fclose(fp);
                            framePipe[0] = -1;
                            kill(ffmpegPid, SIGKILL); waitpid(ffmpegPid, nullptr, 0);
                            vpuActive_ = false;
                            VLOG_W("VPU worker exited during initialization category=%s", vpuFailureCategory.c_str());
                        }
                        else { kill(ffmpegPid, SIGKILL); waitpid(ffmpegPid, nullptr, 0); }
                    }
                    if (framePipe[0] >= 0) close(framePipe[0]);
                    int workerStatus = 0;
                    if (waitpid(workerPid, &workerStatus, WNOHANG) == 0) {
                        kill(workerPid, SIGTERM);
                        waitpid(workerPid, nullptr, 0);
                    }
                    releaseS6VpuOwnership(workerPid);
                } else {
                    close(bitstreamPipe[0]); close(bitstreamPipe[1]);
                    close(framePipe[0]); close(framePipe[1]);
                }
            } else {
                if (bitstreamPipe[0] >= 0) { close(bitstreamPipe[0]); close(bitstreamPipe[1]); }
                if (framePipe[0] >= 0) { close(framePipe[0]); close(framePipe[1]); }
            }
        }
        vpuRuntimeFailed_.store(true);
        vpuActive_ = false;
        // Never disguise an H.264 VPU failure by continuing into the CPU BGRA
        // decoder below. That fallback saturates S6 and hides the real worker
        // error from both the UI and diagnostics. Non-H.264 codecs still use
        // the legacy software path outside this branch.
        decoderBackend_ = "cvi-vdec";
        decoderHardware_ = false;
        decoderFallbackReason_ = vpuFailureCategory;
        VLOG_W("decoder backend=cvi-vdec hardware=0 codec=h264 failure=%s software_fallback=refused",
               decoderFallbackReason_.c_str());
        unlink(AUDIO_FIFO);
        return false;
    }

    VLOG_I("启动 ffmpeg: vf=%s af=%s size=%s ss=%s net=%d bili=%d",
           vf, af, sizeStr, ssStr, (int)isNet, (int)needHdr);

    // 管道：ffmpeg stdout → 视频帧
    int pfd[2];
    if (pipe(pfd) < 0) { VLOG_E("pipe: %s", strerror(errno)); return false; }

    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("fork: %s", strerror(errno));
        close(pfd[0]); close(pfd[1]); return false;
    }

    if (pid == 0) {
        // 子进程
        arm_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO);
        // stderr → 日志文件（记录 ffmpeg 详细输出）
        int lfd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY|O_CREAT|O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }
        dup2(pfd[1], STDOUT_FILENO);
        close(pfd[0]); close(pfd[1]);

        // 构建 ffmpeg 参数数组（避免 shell 注入，使用 execvp）
        std::vector<const char*> args;
        args.push_back("ffmpeg");
        args.push_back("-y");

        // HTTP 头
        if (needHdr) {
            args.push_back("-headers");
            args.push_back(headers);
        }

        // Always pace demux/decode against the media clock. This is not an
        // arbitrary frame-rate cap: every source frame is still emitted at
        // its native cadence. Without -re a network DASH stream can decode as
        // fast as the CPU permits whenever audio falls back to the /dev/null
        // drain, saturating S6 with BGRA conversion and Falcon submissions.
        args.push_back("-re");

        // Seek
        if (ssStr[0]) { args.push_back("-ss"); args.push_back(ssStr); }

        // 输入（视频）
        args.push_back("-i");
        args.push_back(path.c_str());

        // 如果有独立音轨（DASH分离流），加第二个输入
        bool hasSeparateAudio = !audioTrackUrl_.empty();
        if (hasSeparateAudio) {
            if (needBiliHeader(audioTrackUrl_)) {
                args.push_back("-headers");
                args.push_back(headers);
            }
            args.push_back("-i");
            args.push_back(audioTrackUrl_.c_str());
            VLOG_I("独立音轨: %s", audioTrackUrl_.c_str());
        }

        // ── 全局选项（在输入之后、输出之前）──
        args.push_back("-nostdin");
        args.push_back("-v"); args.push_back("warning");

        // ══════════════════════════════════════════════
        // 重要：ffmpeg 多输出时，每组输出选项必须紧跟
        // 其对应的输出文件名，且顺序不能混淆
        // 正确顺序：[音频选项] FIFO  [视频选项] pipe:1
        // ══════════════════════════════════════════════

        // ── 输出1：音频 → FIFO（始终输出，静音时由排水进程消费）──
        {
            // 有独立音轨时从第二个输入取音频，否则从视频文件取
            args.push_back("-map");
            args.push_back(hasSeparateAudio ? "1:a:0" : "0:a:0");
            args.push_back("-af"); args.push_back(af);
            args.push_back("-c:a"); args.push_back("pcm_s16le");
            args.push_back("-f"); args.push_back("s16le");
            // aplay 端固定按 48 kHz 读取；ffmpeg 必须输出相同采样率，否则会变速变调。
            args.push_back("-ar"); args.push_back("48000");
            args.push_back("-ac"); args.push_back("2");
            args.push_back("-vn");          // 此输出仅音频
            args.push_back(AUDIO_FIFO);
        }

        // ── 输出2：视频 → stdout (pipe:1) ──
        args.push_back("-map"); args.push_back("0:v:0");
        std::string videoFilter = vf;
        args.push_back("-vf"); args.push_back(videoFilter.c_str());
        args.push_back("-f"); args.push_back("rawvideo");
        args.push_back("-pix_fmt"); args.push_back(rawPixFmt);
        args.push_back("-s"); args.push_back(sizeStr);
        args.push_back("-an");              // 此输出仅视频
        args.push_back("-threads"); args.push_back("2");
        args.push_back("pipe:1");
        args.push_back(nullptr);

        execvp("ffmpeg", const_cast<char* const*>(args.data()));
        // 子进程 fork 后不能使用带锁的 loli_log_l，直接用 write 写入日志文件
        {
            char ebuf[256];
            int len = snprintf(ebuf, sizeof(ebuf), "[E] [Video] execvp ffmpeg 失败: %s\n", strerror(errno));
            int fd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY | O_APPEND | O_CREAT, 0644);
            if (fd >= 0) { write(fd, ebuf, (size_t)len); close(fd); }
        }
        fprintf(stderr, "[Video] execvp ffmpeg 失败: %s\n", strerror(errno));
        _exit(1);
    }

    close(pfd[1]);
    FILE* fp = fdopen(pfd[0], "rb");
    if (!fp) {
        VLOG_E("fdopen: %s", strerror(errno));
        close(pfd[0]); kill(pid, SIGKILL); waitpid(pid, nullptr, 0);
        return false;
    }
    setvbuf(fp, nullptr, _IONBF, 0);
    vctx_.pid = pid;
    vctx_.fp  = fp;
    VLOG_I("ffmpeg pid=%d 帧尺寸=%dx%d pixfmt=%s", (int)pid, pw, ph, rawPixFmt);
    return true;
}

/**
 * 启动音频播放进程（读取 FIFO → aplay 或 bluealsa-aplay）
 * 在 startCombinedProcess 之后立即调用
 * 因为 ffmpeg 已经在写 FIFO，只需要打开 FIFO 读端播放
 */
pid_t VideoBridge::spawnAudioConsumer(bool drain, const std::string& dev) {
    VLOG_I("spawnAudioConsumer: drain=%d dev='%s'", drain ? 1 : 0, dev.c_str());
    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("%s fork: %s", drain ? "静音排水" : "音频", strerror(errno));
        return -1;
    }

    if (pid == 0) {
        arm_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO); close(STDOUT_FILENO);
        int lfd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY|O_CREAT|O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        if (drain) {
            VLOG_I("spawnAudioConsumer[child]: 启动 drain cat FIFO");
            std::string cmd = std::string("cat '") + AUDIO_FIFO + "' > /dev/null";
            execlp("sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        } else {
            VLOG_I("spawnAudioConsumer[child]: 启动 aplay -D '%s'", dev.c_str());
            execlp("aplay", "aplay",
                   "-f", "S16_LE", "-r", "48000", "-c", "2",
                   "-D", dev.c_str(),
                   AUDIO_FIFO, (char*)nullptr);
        }
        VLOG_E("spawnAudioConsumer[child]: execlp 失败: %s", strerror(errno));
        _exit(1);
    }
    VLOG_I("spawnAudioConsumer: 子进程 pid=%d", (int)pid);
    return pid;
}

void VideoBridge::startAudioPlayer() {
    if (videoMuted_) {
        // 静音模式：启动排水进程，消费 FIFO 保持 ffmpeg 不阻塞
        pid_t pid = spawnAudioConsumer(true, "");
        if (pid <= 0) return;
        vctx_.apid = pid;
        vctx_.audioDevice = "__mute_drain__";
        VLOG_I("静音排水进程 pid=%d", (int)pid);
        return;
    }
    std::string dev = getAlsaDevice();
    pid_t pid = spawnAudioConsumer(false, dev);
    if (pid <= 0) return;

    // 检测 aplay 是否存活（蓝牙设备可能初始化失败）
    usleep(100000);
    int status = 0;
    pid_t ret = waitpid(pid, &status, WNOHANG);
    if (ret == pid) {
        VLOG_W("startAudioPlayer: aplay 启动即退出(dev=%s) exit=%d，回退到静音排水",
               dev.c_str(), WIFEXITED(status) ? WEXITSTATUS(status) : -1);
        pid_t drainPid = spawnAudioConsumer(true, "");
        if (drainPid > 0) {
            vctx_.apid = drainPid;
            vctx_.audioDevice = "__mute_drain__";
            videoMuted_ = true;
            VLOG_W("startAudioPlayer: 已回退到静音排水 pid=%d", (int)drainPid);
        }
        return;
    }

    vctx_.apid = pid;
    vctx_.audioDevice = dev;
    VLOG_I("音频播放器 pid=%d dev=%s", (int)pid, dev.c_str());
}

void VideoBridge::startAudioDrain() {
    pid_t pid = spawnAudioConsumer(true, "");
    if (pid <= 0) return;
    vctx_.apid = pid;
    vctx_.audioDevice = "__mute_drain__";
    VLOG_I("静音排水进程 pid=%d", (int)pid);
}

void VideoBridge::stopAudioPlayer(bool removeFifo) {
    if (vctx_.apid > 0) {
        kill(vctx_.apid, SIGKILL);
        waitpid(vctx_.apid, nullptr, 0);
        VLOG_D("音频播放器 pid=%d 已停止", (int)vctx_.apid);
        vctx_.apid = -1;
    }
    vctx_.audioDevice.clear();
    if (removeFifo) unlink(AUDIO_FIFO);
}

// ============================================================
//  渲染线程
// ============================================================
void VideoBridge::renderThreadFn() {
    VLOG_I("渲染线程启动 帧=%dx%d", vctx_.pw, vctx_.ph);
    const bool renderToNativeVo = nativeVoActive_;
    bool renderToFalcon = false;
    uint32_t renderGeneration = 0;
    {
        std::lock_guard<std::mutex> lock(rgbMutex_);
        renderToFalcon = !renderToNativeVo && rgbBound_ && rgbInlineMode_;
        renderGeneration = rgbGeneration_;
    }
    const int framePixelBytes = renderToNativeVo ? 3 : fbBytesPerPixel_;
    const size_t frameBytes = (size_t)vctx_.pw * vctx_.ph * framePixelBytes;
    std::vector<uint8_t> buf(frameBytes);
    struct VpuFrameHeader {
        uint32_t magic, version, width, height, yStride, uvStride, yBytes, uvBytes;
        uint64_t pts, sequence;
    };
    const bool renderFromVpu = vpuActive_;
    std::vector<uint8_t> vpuY;
    std::vector<uint8_t> vpuUv;
    uint64_t cnt = 0;
    while (renderRunning_.load()) {
        if (!vctx_.fp) { usleep(5000); continue; }
        if (renderFromVpu) {
            VpuFrameHeader header = {};
            const size_t headerBytes = fread(&header, 1, sizeof(header), vctx_.fp);
            if (headerBytes != sizeof(header) || header.magic != 0x4c565046U || header.version != 1 ||
                header.width < 2 || header.height < 2 || header.width > 4096 || header.height > 4096 ||
                header.yStride < header.width || header.uvStride < header.width ||
                header.yBytes != header.width * header.height ||
                header.uvBytes != header.width * ((header.height + 1U) / 2U) ||
                static_cast<uint64_t>(header.yBytes) + header.uvBytes > 32U * 1024U * 1024U) {
                if (headerBytes && headerBytes != sizeof(header)) VLOG_W("VPU frame header truncated");
                break;
            }
            vpuY.resize(header.yBytes);
            vpuUv.resize(header.uvBytes);
            if (fread(vpuY.data(), 1, vpuY.size(), vctx_.fp) != vpuY.size() ||
                fread(vpuUv.data(), 1, vpuUv.size(), vctx_.fp) != vpuUv.size()) break;
            if (cnt == 0) VLOG_I("VPU first frame ready");
            // Pausing must keep draining the VPU worker pipe.  Stopping this
            // reader can fill the pipe while the worker still owns a vendor
            // VDEC frame, which makes a later resume depend on an internal
            // lock/ReleaseFrame path that is not safely suspendable.  Keep the
            // last Falcon front bitmap visible and discard the bounded amount
            // already in flight instead.
            const bool framePaused = renderPaused_.load();
            if (!framePaused && renderToFalcon && FalconVideoSurfaceHost::instance().accepts(renderGeneration)) {
                if (!FalconVideoSurfaceHost::instance().submitNv12Planes(
                        vpuY.data(), static_cast<int>(header.yStride),
                        vpuUv.data(), static_cast<int>(header.uvStride),
                        static_cast<int>(header.width), static_cast<int>(header.height))) ++rgbDropped_;
                else ++rgbDelivered_;
            }
            ++cnt;
            continue;
        }
        size_t got = fread(buf.data(), 1, frameBytes, vctx_.fp);
        if (got != frameBytes) {
            if (ferror(vctx_.fp)) VLOG_W("fread错误: %s", strerror(errno));
            else VLOG_I("视频结束，共%llu帧", (unsigned long long)cnt);
            break;
        }
        const bool framePaused = renderPaused_.load();
        if (!framePaused && renderToFalcon && FalconVideoSurfaceHost::instance().accepts(renderGeneration)) {
            if (!FalconVideoSurfaceHost::instance().submitBgra(buf.data(), vctx_.pw, vctx_.ph, vctx_.pw * 4)) ++rgbDropped_;
            else ++rgbDelivered_;
        }
        else if (!framePaused && renderToNativeVo) submitNativeVoFrame(buf.data(), vctx_.pw, vctx_.ph);
        else if (!framePaused && surfaceVisible_.load()) renderFrameToRegion(buf.data(), vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
        ++cnt;
    }
    const bool exitedUnexpectedly = renderRunning_.exchange(false);
    if (renderFromVpu && cnt == 0 && exitedUnexpectedly) {
        vpuRuntimeFailed_.store(true);
        decoderHardware_ = false;
        decoderBackend_ = "cvi-vdec";
        decoderFallbackReason_ = "frame_timeout";
    }
    VLOG_I("渲染线程退出 共%llu帧", (unsigned long long)cnt);
}

// ============================================================
//  停止视频（内部）
// ============================================================
void VideoBridge::stopVideoPipeline(bool closeFramebuffer) {
    renderRunning_.store(false);
    renderPaused_.store(false);
    if (vctx_.pid > 0) {
        kill(vctx_.pid, SIGKILL);
        waitpid(vctx_.pid, nullptr, 0);
        VLOG_D("ffmpeg pid=%d 已终止", (int)vctx_.pid);
        vctx_.pid = -1;
    }
    if (vctx_.vpuPid > 0) {
        const pid_t workerPid = vctx_.vpuPid;
        kill(workerPid, SIGTERM);
        for (int attempt = 0; attempt < 30; ++attempt) {
            if (waitpid(workerPid, nullptr, WNOHANG) == workerPid) { vctx_.vpuPid = -1; break; }
            usleep(10000);
        }
        if (vctx_.vpuPid > 0) { kill(workerPid, SIGKILL); waitpid(workerPid, nullptr, 0); vctx_.vpuPid = -1; }
        releaseS6VpuOwnership(workerPid);
    }
    if (renderThread_.joinable()) renderThread_.join();
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        if (vctx_.fp) { fclose(vctx_.fp); vctx_.fp = nullptr; }
    }
    stopAudioPlayer();
    closeNativeVo();
    if (closeFramebuffer) closeFb();
    vpuActive_ = false;
}

void VideoBridge::stopVideoInternal() {
    stopSurfaceTouch();
    stopVideoPipeline(true);
    VLOG_I("视频已停止");
}

bool VideoBridge::restartVideoAtCurrentPosition(bool preservePauseState) {
    if (!renderRunning_.load() || videoPath_.empty()) return false;

    const bool wasPaused = renderPaused_.load();
    const int64_t posMs = currentPlaybackPositionMs();
    const double sec = posMs / 1000.0;
    bool useRgb = false;
    { std::lock_guard<std::mutex> rgbLock(rgbMutex_); useRgb = rgbBound_ && rgbInlineMode_; }
    const bool useNativeVo = !useRgb && nativeVoMode_;

    stopVideoPipeline(false);
    if (!useRgb) refreshDisplayGeometry();
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        if (useRgb) {
            vctx_.px = 0; vctx_.py = 0; vctx_.pw = rgbWidth_; vctx_.ph = rgbHeight_;
        } else {
            recalcVideoRectLocked();
        }
    }
    if (useNativeVo) {
        if (!openNativeVo(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph)) {
            if (!openFb()) return false;
            nativeVoMode_ = false;
            clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
        }
    } else if (!useRgb) {
        if (!openFb()) return false;
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    if (!startCombinedProcess(videoPath_, sec)) return false;
    usleep(100000);
    startAudioPlayer();

    tSeekBase_ = posMs;
    tStart_ = nowMs();
    tPausedAcc_ = 0;
    tPauseAt_ = 0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);

    if (preservePauseState && wasPaused) {
        renderPaused_.store(true);
        tPauseAt_ = nowMs();
        if (vctx_.pid > 0) kill(vctx_.pid, SIGSTOP);
        if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
    }
    return true;
}

bool VideoBridge::restartAudioAtCurrentPosition(bool preservePauseState) {
    if (actx_.url.empty()) return false;

    const bool wasPaused = actx_.paused;
    const int64_t posMs = currentStandaloneAudioPositionMs();
    const double sec = posMs / 1000.0;
    const std::string path = actx_.url;
    const std::string dev = getAlsaDevice();
    const int64_t durationMs = actx_.durationMs;
    const int recoveryAttempts = audioRecoveryAttempts_;

    stopAudioInternal();

    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("restartAudioAtCurrentPosition fork: %s", strerror(errno));
        return false;
    }

    if (pid == 0) {
        arm_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO);
        close(STDOUT_FILENO);
        int lfd = open("/userdata/applog/loli_s6_dev.txt", O_WRONLY|O_CREAT|O_APPEND, 0644);
        if (lfd >= 0) { dup2(lfd, STDERR_FILENO); close(lfd); }

        char ssArg[32] = {0};
        if (sec > 0.0) snprintf(ssArg, sizeof(ssArg), "%.3f", sec);

        std::string cmd = "ffmpeg -nostdin -hide_banner -loglevel error ";
        if (ssArg[0]) {
            cmd += "-ss ";
            cmd += ssArg;
            cmd += " ";
        }
        cmd += "-i '";
        cmd += path;
        std::string filter = "aresample=48000";
        if (audioPlaybackRate_ != 1.0) {
            double r = audioPlaybackRate_;
            while (r > 2.0)  { filter += ",atempo=2.0"; r /= 2.0; }
            while (r < 0.5)  { filter += ",atempo=0.5"; r /= 0.5; }
            if (r != 1.0)    { char b[32]; snprintf(b,sizeof(b),",atempo=%.3f",r); filter += b; }
        }
        cmd += "' -vn -af " + filter + " -c:a pcm_s16le -f s16le -ar 48000 -ac 2 -"
               " 2>>/userdata/applog/loli_s6_dev.txt"
               " | aplay -q -f S16_LE -r 48000 -c 2 -D '";
        cmd += dev;
        cmd += "' -";
        execlp("sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        _exit(1);
    }

    actx_.pid = pid;
    actx_.paused = false;
    actx_.seekMs = posMs;
    actx_.startMs = nowMs();
    actx_.pauseAcc = 0;
    actx_.pauseAt = 0;
    actx_.url = path;
    actx_.outputDevice = dev;
    actx_.durationMs = durationMs;
    audioExitState_.store(0);
    audioRecoveryPending_.store(false);
    audioLastPositionMs_.store(posMs);
    audioRecoveryAttempts_ = recoveryAttempts;
    audioNextRecoveryMs_ = 0;
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    if (preservePauseState && wasPaused) {
        kill(-actx_.pid, SIGSTOP);
        actx_.paused = true;
        actx_.pauseAt = nowMs();
    }

    VLOG_I("audio restart pos=%lldms route=%s paused=%d attempt=%d",
           (long long)posMs, loli_audio::RedactedRouteKind(dev),
           preservePauseState && wasPaused ? 1 : 0, recoveryAttempts);
    return true;
}

// ============================================================
//  本地代理 — curl 宏（与 Fetch.cpp 一致，通过 CurlRuntime 动态调用）
// ============================================================
#ifdef curl_easy_setopt
#undef curl_easy_setopt
#endif
#ifdef curl_easy_getinfo
#undef curl_easy_getinfo
#endif
#define curl_easy_init CurlRuntime::Instance().EasyInit
#define curl_easy_cleanup CurlRuntime::Instance().EasyCleanup
#define curl_easy_perform CurlRuntime::Instance().EasyPerform
#define curl_easy_strerror CurlRuntime::Instance().EasyStrerror
#define curl_easy_setopt CurlRuntime::Instance().EasySetopt
#define curl_easy_getinfo CurlRuntime::Instance().EasyGetinfo
#define curl_slist_append CurlRuntime::Instance().SlistAppend
#define curl_slist_free_all CurlRuntime::Instance().SlistFreeAll

// ============================================================
//  本地代理工具函数
// ============================================================
static std::string trimString(const std::string& value) {
    size_t start = 0;
    while (start < value.size() && std::isspace(static_cast<unsigned char>(value[start]))) start++;
    size_t end = value.size();
    while (end > start && std::isspace(static_cast<unsigned char>(value[end - 1]))) end--;
    return value.substr(start, end - start);
}

static std::string toLowerString(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

static std::string urlEncodePath(const std::string& value) {
    std::ostringstream encoded;
    for (unsigned char c : value) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
            c == '/' || c == '-' || c == '_' || c == '.') {
            encoded << c;
        } else {
            char buf[4];
            std::snprintf(buf, sizeof(buf), "%02X", c);
            encoded << '%' << buf;
        }
    }
    return encoded.str();
}

static bool sendAllToSocket(int fd, const char* data, size_t length) {
    size_t sent = 0;
    while (sent < length) {
        const ssize_t written = send(fd, data + sent, length - sent, 0);
        if (written <= 0) return false;
        sent += static_cast<size_t>(written);
    }
    return true;
}

static bool sendAllToSocket(int fd, const std::string& data) {
    return sendAllToSocket(fd, data.data(), data.size());
}

static std::string buildSimpleHttpResponse(
    const std::string& status,
    const std::string& contentType,
    const std::string& body) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << body.size() << "\r\n";
    response << "Connection: close\r\n\r\n";
    response << body;
    return response.str();
}

static std::string getProxyServerBaseUrl(int port) {
    return std::string("http://127.0.0.1:") + std::to_string(port);
}

static std::string proxyPathToToken(const std::string& requestPath) {
    const std::string path = requestPath.substr(0, requestPath.find('?'));
    const std::string prefix = "/__video_proxy__/";
    if (path.rfind(prefix, 0) != 0) return "";
    return path.substr(prefix.size());
}

struct ProxyHeaderState {
    int clientFd = -1;
    bool headOnly = false;
    bool sendFailed = false;
    bool sentResponseHeaders = false;
    std::string currentStatusLine;
    std::vector<std::string> currentHeaders;
    std::string finalStatusLine;
    std::vector<std::string> finalHeaders;
};

static void resetProxyResponseState(ProxyHeaderState& state) {
    state.currentStatusLine.clear();
    state.currentHeaders.clear();
    state.finalStatusLine.clear();
    state.finalHeaders.clear();
}

static bool isRetryableProxyError(CURLcode code) {
    switch (code) {
        case CURLE_COULDNT_RESOLVE_PROXY:
        case CURLE_COULDNT_RESOLVE_HOST:
        case CURLE_COULDNT_CONNECT:
        case CURLE_OPERATION_TIMEDOUT:
        case CURLE_SEND_ERROR:
        case CURLE_RECV_ERROR:
        case CURLE_GOT_NOTHING:
        case CURLE_PARTIAL_FILE:
        case CURLE_HTTP2:
        case CURLE_HTTP2_STREAM:
            return true;
        default:
            return false;
    }
}

static std::string normalizeStatusLine(const std::string& rawStatusLine, long fallbackStatusCode) {
    std::string line = trimString(rawStatusLine);
    if (!line.empty() && line.rfind("HTTP/", 0) == 0) {
        size_t pos = line.find(' ');
        if (pos != std::string::npos && pos + 1 < line.size()) return line.substr(pos + 1);
    }
    if (fallbackStatusCode == 206) return "206 Partial Content";
    if (fallbackStatusCode == 404) return "404 Not Found";
    if (fallbackStatusCode == 416) return "416 Range Not Satisfiable";
    if (fallbackStatusCode >= 400) return std::to_string(fallbackStatusCode) + " Upstream Error";
    return std::to_string(fallbackStatusCode > 0 ? fallbackStatusCode : 200) + " OK";
}

static bool sendProxyResponseHeaders(ProxyHeaderState* state, long statusCode) {
    if (!state || state->sendFailed || state->sentResponseHeaders) return !state || !state->sendFailed;

    std::ostringstream response;
    response << "HTTP/1.1 " << normalizeStatusLine(state->finalStatusLine, statusCode) << "\r\n";
    bool hasContentLength = false;
    bool hasContentType = false;

    for (size_t i = 0; i < state->finalHeaders.size(); i++) {
        std::string headerLine = trimString(state->finalHeaders[i]);
        if (headerLine.empty()) continue;
        size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        std::string key = toLowerString(trimString(headerLine.substr(0, colonPos)));
        if (key == "transfer-encoding" || key == "connection" || key == "content-encoding") continue;
        if (key == "content-length") hasContentLength = true;
        if (key == "content-type") hasContentType = true;
        response << headerLine << "\r\n";
    }

    if (!hasContentType) response << "Content-Type: application/octet-stream\r\n";
    if (!hasContentLength && state->headOnly) response << "Content-Length: 0\r\n";
    response << "Connection: close\r\n\r\n";

    if (!sendAllToSocket(state->clientFd, response.str())) {
        state->sendFailed = true;
        return false;
    }
    state->sentResponseHeaders = true;
    return true;
}

static size_t proxyHeaderCallback(char* buffer, size_t size, size_t nitems, void* userdata) {
    ProxyHeaderState* state = static_cast<ProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nitems;
    std::string line(buffer, total);
    std::string trimmed = trimString(line);

    if (trimmed.rfind("HTTP/", 0) == 0) {
        state->currentStatusLine = trimmed;
        state->currentHeaders.clear();
    } else if (trimmed.empty()) {
        if (!state->currentStatusLine.empty()) {
            state->finalStatusLine = state->currentStatusLine;
            state->finalHeaders = state->currentHeaders;
        }
    } else {
        state->currentHeaders.push_back(trimmed);
    }
    return total;
}

static size_t proxyWriteCallback(char* contents, size_t size, size_t nmemb, void* userdata) {
    ProxyHeaderState* state = static_cast<ProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nmemb;
    if (!state->sentResponseHeaders) {
        if (!sendProxyResponseHeaders(state, 200)) return 0;
    }
    if (!sendAllToSocket(state->clientFd, contents, total)) {
        state->sendFailed = true;
        return 0;
    }
    return total;
}

static void handleProxyClient(int clientFd, VideoBridge* bridge) {
    if (!bridge) { close(clientFd); return; }

    std::string rawRequest;
    char buffer[4096];
    while (rawRequest.find("\r\n\r\n") == std::string::npos &&
           rawRequest.find("\n\n") == std::string::npos &&
           rawRequest.size() < 65536) {
        const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
        if (bytesRead <= 0) break;
        rawRequest.append(buffer, static_cast<size_t>(bytesRead));
    }
    if (rawRequest.empty()) { close(clientFd); return; }

    size_t headerEnd = rawRequest.find("\r\n\r\n");
    size_t headerSize = 4;
    if (headerEnd == std::string::npos) {
        headerEnd = rawRequest.find("\n\n");
        headerSize = 2;
    }
    if (headerEnd == std::string::npos) { close(clientFd); return; }

    std::istringstream requestStream(rawRequest.substr(0, headerEnd + headerSize));
    std::string requestLine;
    std::getline(requestStream, requestLine);
    if (!requestLine.empty() && requestLine.back() == '\r') requestLine.pop_back();

    std::istringstream lineStream(requestLine);
    std::string method;
    std::string requestPath;
    std::string version;
    lineStream >> method >> requestPath >> version;
    const bool headOnly = (method == "HEAD");
    if ((method != "GET" && method != "HEAD") || requestPath.empty()) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("405 Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed"));
        close(clientFd);
        return;
    }

    std::map<std::string, std::string> headers;
    std::string headerLine;
    while (std::getline(requestStream, headerLine)) {
        if (!headerLine.empty() && headerLine.back() == '\r') headerLine.pop_back();
        if (headerLine.empty()) break;
        const size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        headers[toLowerString(trimString(headerLine.substr(0, colonPos)))] = trimString(headerLine.substr(colonPos + 1));
    }

    if (requestPath == "/__ping__") {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("200 OK", "text/plain; charset=utf-8", "pong"));
        close(clientFd);
        return;
    }

    const std::string token = proxyPathToToken(requestPath);
    VideoBridge::ProxyTarget target;
    if (token.empty() || !bridge->getProxyTarget(token, target)) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found"));
        close(clientFd);
        return;
    }

    struct curl_slist* headerList = nullptr;
    for (size_t i = 0; i < target.headers.size(); i++) {
        headerList = curl_slist_append(headerList, target.headers[i].c_str());
    }
    headerList = curl_slist_append(headerList, "Accept-Encoding: identity");
    std::map<std::string, std::string>::const_iterator rangeIter = headers.find("range");
    if (rangeIter != headers.end() && !rangeIter->second.empty()) {
        headerList = curl_slist_append(headerList, ("Range: " + rangeIter->second).c_str());
    }

    ProxyHeaderState state;
    state.clientFd = clientFd;
    state.headOnly = headOnly;

    CURLcode result = CURLE_FAILED_INIT;
    long statusCode = 0;
    std::string errorDetail = "curl init failed";

    for (int attempt = 1; attempt <= 2; ++attempt) {
        CURL* curl = curl_easy_init();
        if (!curl) break;

        resetProxyResponseState(state);
        char errorBuffer[CURL_ERROR_SIZE] = {0};
        curl_easy_setopt(curl, CURLOPT_URL, target.url.c_str());
        curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 10L);
        curl_easy_setopt(curl, CURLOPT_TIMEOUT, 0L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_LIMIT, 1L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_TIME, 30L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPALIVE, 1L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPIDLE, 30L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPINTVL, 15L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_ERRORBUFFER, errorBuffer);
        curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, proxyHeaderCallback);
        curl_easy_setopt(curl, CURLOPT_HEADERDATA, &state);
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, proxyWriteCallback);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, &state);
        if (headOnly) curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);
        if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
        if (attempt == 2) {
            curl_easy_setopt(curl, CURLOPT_HTTP_VERSION, CURL_HTTP_VERSION_1_1);
            curl_easy_setopt(curl, CURLOPT_FRESH_CONNECT, 1L);
        }

        result = curl_easy_perform(curl);
        statusCode = 0;
        double connectTime = 0.0;
        double startTransferTime = 0.0;
        double totalTime = 0.0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);
        curl_easy_getinfo(curl, CURLINFO_CONNECT_TIME, &connectTime);
        curl_easy_getinfo(curl, CURLINFO_STARTTRANSFER_TIME, &startTransferTime);
        curl_easy_getinfo(curl, CURLINFO_TOTAL_TIME, &totalTime);
        errorDetail = errorBuffer[0] ? errorBuffer : curl_easy_strerror(result);

        LOG_I("[Video Proxy] token=%s method=%s attempt=%d curl=%d error=%s http=%ld headers=%d sendFailed=%d connect=%.3f ttfb=%.3f total=%.3f",
              token.c_str(), method.c_str(), attempt, static_cast<int>(result), errorDetail.c_str(),
              statusCode, state.sentResponseHeaders ? 1 : 0, state.sendFailed ? 1 : 0,
              connectTime, startTransferTime, totalTime);

        curl_easy_cleanup(curl);

        const bool canRetry = attempt == 1 && result != CURLE_OK &&
                              isRetryableProxyError(result) &&
                              !state.sentResponseHeaders && !state.sendFailed;
        if (!canRetry) break;
        std::this_thread::sleep_for(std::chrono::milliseconds(200));
    }

    if (result != CURLE_OK && !state.sentResponseHeaders && !state.sendFailed) {
        std::string body = std::string("proxy error: ") + errorDetail;
        sendAllToSocket(clientFd, buildSimpleHttpResponse("502 Bad Gateway", "text/plain; charset=utf-8", body));
    } else if (!state.sentResponseHeaders && !state.sendFailed) {
        sendProxyResponseHeaders(&state, statusCode);
    }

    if (headerList) curl_slist_free_all(headerList);
    close(clientFd);
}

static void runProxyServerLoop(int serverFd, VideoBridge* bridge, std::atomic<bool>& runningFlag) {
    while (runningFlag.load()) {
        fd_set readfds;
        FD_ZERO(&readfds);
        FD_SET(serverFd, &readfds);
        struct timeval tv;
        tv.tv_sec = 0;
        tv.tv_usec = 500000;
        int ret = select(serverFd + 1, &readfds, nullptr, nullptr, &tv);
        if (ret <= 0) {
            if (!runningFlag.load()) break;
            continue;
        }

        sockaddr_in clientAddr;
        socklen_t clientLen = sizeof(clientAddr);
        int clientFd = accept(serverFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
        if (clientFd < 0) continue;

        if (bridge) bridge->onProxyClientStart();
        std::thread([clientFd, bridge]() {
            handleProxyClient(clientFd, bridge);
            if (bridge) bridge->onProxyClientFinish();
        }).detach();
    }
}

// ============================================================
//  构造 / 析构
// ============================================================
VideoBridge::VideoBridge() {
    loli_log_init();
    VLOG_I("VideoBridge 构造开始");

    // 首次扫描声卡
    audioSnapshot_ = audioOutputMgr_.Scan();
    VLOG_I("声卡扫描: %zu 个设备, preferred=%s [%s]",
           audioSnapshot_.outputs.size(),
           audioSnapshot_.preferred.label.c_str(),
           audioSnapshot_.preferred.name.c_str());

    // 从文件读取手动指定的设备名
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "r");
    if (f) {
        char buf[256] = {0};
        if (fgets(buf, sizeof(buf), f)) {
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) {
                manualOutputName_ = buf;
                // 同时设置 preferred（如果手动设备存在于列表中）
                for (const auto& out : audioSnapshot_.outputs) {
                    if (out.name == manualOutputName_) {
                        audioSnapshot_.preferred = out;
                        break;
                    }
                }
            }
        }
        fclose(f);
    }
    VLOG_I("VideoBridge 构造完成，音频设备=%s",
           getAlsaDevice().c_str());
    {
        std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
        g_videoBridgeRegistry.insert(this);
    }
    startMediaKeyMonitor();
}

VideoBridge::~VideoBridge() {
    VLOG_D("VideoBridge 析构");
    stopVideoInternal();
    cleanupRecord();
    stopAudioInternal();
    stopProxyServer();
    stopMediaKeyMonitor();
    std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
    g_videoBridgeRegistry.erase(this);
}

// ============================================================
//  play(path, lx, ly, lw, lh)
// ============================================================
void VideoBridge::play(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        JS_ThrowTypeError(ctx, "play: 需要路径"); return;
    }
    const char* pc = JS_ToCString(ctx, info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string path = pc;
    JS_FreeCString(ctx, pc);

    int lx = 0, ly = 0, lw = 0, lh = 0;
    if (info.Length() >= 5) {
        JS_ToInt32(ctx, &lx, info[1]); JS_ToInt32(ctx, &ly, info[2]);
        JS_ToInt32(ctx, &lw, info[3]); JS_ToInt32(ctx, &lh, info[4]);
    }
    autoLayout_ = !(lw > 0 && lh > 0);
    VLOG_I("play: manual=%d rect=(%d,%d,%d,%d)", autoLayout_ ? 0 : 1, lx, ly, lw, lh);

    stopVideoInternal();
    videoPath_ = path;
    tDuration_ = probeDurationMs(path);
    std::string mediaProbePath = path;
    const std::string proxyMarker = "/__video_proxy__/";
    const size_t proxyAt = path.find(proxyMarker);
    bool resolvedProxyTarget = false;
    ProxyTarget resolvedTarget;
    if (proxyAt != std::string::npos) {
        const std::string token = path.substr(proxyAt + proxyMarker.size());
        if (getProxyTarget(token, resolvedTarget) && !resolvedTarget.url.empty()) {
            mediaProbePath = resolvedTarget.url;
            resolvedProxyTarget = true;
        }
    }
    // A valid source hint is supplied by the Bilibili quality selector before
    // play(). It is deliberately consumed before any ffprobe: probing the
    // local HTTP proxy is synchronous on QuickJS's UI thread and can take many
    // seconds on a cold connection, allowing the initiating tap's trailing
    // event to land on the newly-mounted pause control. The isolated VDEC
    // worker remains the authority for codec/first-frame validation and emits
    // each decoded frame's real dimensions.
    const bool usedLocalProxyProbe = proxyAt != std::string::npos;
    const bool usedSourceHint = sourceHintValid_ && sourceHintWidth_ >= 16 && sourceHintHeight_ >= 16;
    S6MediaProbe mediaProbe;
    if (usedSourceHint) {
        mediaProbe.codec = sourceHintCodec_;
        mediaProbe.width = sourceHintWidth_;
        mediaProbe.height = sourceHintHeight_;
        mediaProbe.fpsNumerator = sourceHintFpsNumerator_ ? sourceHintFpsNumerator_ : 25;
        mediaProbe.fpsDenominator = sourceHintFpsDenominator_ ? sourceHintFpsDenominator_ : 1;
        mediaProbe.valid = mediaProbe.codec == "h264" || mediaProbe.codec == "hevc" ||
                           mediaProbe.codec == "vp9" || mediaProbe.codec == "mpeg4";
        if (!mediaProbe.valid) mediaProbe.errorCategory = "unsupported_codec";
    } else {
        mediaProbe = probeS6Media(usedLocalProxyProbe ? path : mediaProbePath,
            (!usedLocalProxyProbe && resolvedProxyTarget) ? resolvedTarget.headers : std::vector<std::string>{});
    }
    if (!usedSourceHint && usedLocalProxyProbe && !mediaProbe.valid) {
        // The first range request can race a cold upstream connection. One
        // bounded retry uses the same authoritative proxy after it has seen
        // the initial request; never spin or keep probing during seek/mode
        // changes.
        usleep(100000);
        mediaProbe = probeS6Media(path);
    }
    sourceHintValid_ = false;
    VLOG_I("media probe valid=%d codec=%s dimensions=%dx%d fps=%u/%u source=%s error=%s",
           mediaProbe.valid ? 1 : 0, mediaProbe.codec.c_str(), mediaProbe.width, mediaProbe.height,
           mediaProbe.fpsNumerator, mediaProbe.fpsDenominator,
           usedSourceHint ? "hint" : (usedLocalProxyProbe ? "local_proxy" :
               (resolvedProxyTarget ? "resolved_proxy" :
                   (proxyAt != std::string::npos ? "local_proxy" : "direct"))),
           mediaProbe.errorCategory.c_str());
    decoderBackend_ = "software";
    decoderHardware_ = false;
    decoderFallbackReason_.clear();
    vpuActive_ = false;
    vpuAttempted_ = false;
    vpuRuntimeFailed_.store(false);
    decoderCodec_ = mediaProbe.codec == "h264" ? "h264" :
                    (mediaProbe.codec == "hevc" || mediaProbe.codec == "h265") ? "hevc" :
                    mediaProbe.codec == "vp9" ? "vp9" :
                    mediaProbe.codec == "mpeg4" ? "mpeg4" : "unknown";
    vpuSourceWidth_ = mediaProbe.width;
    vpuSourceHeight_ = mediaProbe.height;
    vpuFpsNumerator_ = mediaProbe.fpsNumerator;
    vpuFpsDenominator_ = mediaProbe.fpsDenominator;
    if (!mediaProbe.valid) decoderFallbackReason_ = "demux_abi_mismatch";
    else if (decoderCodec_ != "h264") decoderFallbackReason_ = "unsupported_codec";
    VLOG_I("decoder backend=%s hardware=%d codec=%s fallback=%s",
           decoderBackend_.c_str(), (int)decoderHardware_, decoderCodec_.c_str(), decoderFallbackReason_.c_str());

    // Network playback already uses optional audio mapping and a separate
    // DASH audio URL when supplied. A synchronous network ffprobe here only
    // blocks the UI and its result never changes pipeline construction.
    if (isHttpUrl(path)) {
        VLOG_I("音频流探测: 网络流(跳过探测)");
    } else {
        char cmd[2048];
        snprintf(cmd, sizeof(cmd),
            "ffprobe -v quiet -select_streams a -show_entries stream=codec_type -of csv=p=0 \"%s\" 2>/dev/null",
            path.c_str());
        FILE* afp = popen(cmd, "r");
        bool hasAudio = false;
        if (afp) {
            char abuf[32] = {0};
            if (fgets(abuf, sizeof(abuf), afp)) {
                hasAudio = (strstr(abuf, "audio") != nullptr);
            }
            pclose(afp);
        }
        VLOG_I("音频流探测: %s", hasAudio ? "有音频流" : "无音频流(纯视频)");
    }

    bool useRgb = false;
    {
        std::lock_guard<std::mutex> rgbLock(rgbMutex_);
        useRgb = rgbBound_ && rgbInlineMode_ && rgbWidth_ > 0 && rgbHeight_ > 0;
        if (useRgb && FalconVideoSurfaceHost::instance().active()) {
            // FalconVideoSurfaceHost resolves the real CanvasView backing
            // size after the constructor hook captures it.  On S6 that is
            // 640x260 fullscreen (not the 936x380 design coordinate space).
            // Feed FFmpeg the real backing size so it does not scale 2.1x as
            // many BGRA pixels only for Falcon to shrink them immediately.
            const int hostWidth = FalconVideoSurfaceHost::instance().width();
            const int hostHeight = FalconVideoSurfaceHost::instance().height();
            if (hostWidth >= 2 && hostHeight >= 2) {
                rgbWidth_ = hostWidth;
                rgbHeight_ = hostHeight;
                rgbStride_ = hostWidth * 4;
            }
        }
    }
    nativeVoMode_ = !useRgb;
    if (!useRgb) refreshDisplayGeometry();
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        vctx_.lx = lx;
        vctx_.ly = ly;
        vctx_.lw = lw;
        vctx_.lh = lh;
        if (useRgb) {
            vctx_.px = 0; vctx_.py = 0; vctx_.pw = rgbWidth_; vctx_.ph = rgbHeight_;
        } else {
            recalcVideoRectLocked();
        }
    }
    if (!useRgb && !openNativeVo(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph)) {
        VLOG_W("S6 VO: unavailable, using framebuffer fullscreen fallback");
        if (!openFb()) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    VLOG_I("物理坐标: (%d,%d,%d,%d)", vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);

    if (vctx_.pw <= 0 || vctx_.ph <= 0) {
        VLOG_E("物理尺寸无效 pw=%d ph=%d", vctx_.pw, vctx_.ph);
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }

    // 先创建 FIFO（让 ffmpeg 可以开始写），再启动播放器进程读
    // 但 FIFO open 会阻塞直到两端都打开，所以先 fork ffmpeg，再 fork aplay
    // 通过非阻塞方式处理：先创建 FIFO，ffmpeg 异步写，aplay 异步读
    if (!startCombinedProcess(path, 0.0)) {
        if (!useRgb) { closeNativeVo(); closeFb(); }
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    // 稍等 ffmpeg 启动后再启动播放器（避免 FIFO 两端时序问题）
    usleep(100000);  // 100ms
    startAudioPlayer();

    // Do not synchronously wait for a network first frame on QuickJS's UI
    // thread. A cold local proxy can legitimately need more than two seconds;
    // killing the worker at that boundary races a valid stream and leaves the
    // initiating touch queued. The render thread owns first-frame validation
    // and reports an eventual EOF/error without software H.264 fallback.
    tStart_=nowMs(); tPausedAcc_=0; tPauseAt_=0; tSeekBase_=0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);

    VLOG_I("play 成功 时长=%lldms 静音=%d", (long long)tDuration_, videoMuted_);

    // 记录当前系统音量状态，便于排查无声问题
    {
        FILE* vfp = popen("amixer -M sget 'Speaker' 2>/dev/null || amixer -M sget 'Master' 2>/dev/null || amixer -M sget 'Headphone' 2>/dev/null", "r");
        if (vfp) {
            char vbuf[256] = {0};
            if (fgets(vbuf, sizeof(vbuf), vfp)) {
                size_t vlen = strlen(vbuf);
                while (vlen > 0 && (vbuf[vlen-1] == '\n' || vbuf[vlen-1] == '\r')) vbuf[--vlen] = '\0';
                VLOG_I("amixer 音量: %s", vbuf);
            }
            pclose(vfp);
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// ============================================================
//  pause / resume / stop
// ============================================================
void VideoBridge::pause(JQUTIL_NS::JQFunctionInfo& info) {
    if (!renderRunning_.load()) return;
    renderPaused_.store(true);
    tPauseAt_ = nowMs();
    // Stop only the upstream demux/audio producers.  The VPU worker must stay
    // runnable so it can release every vendor frame and drain the finite
    // amount of already-submitted input.  renderThreadFn keeps consuming its
    // pipe while preserving the last presented Falcon frame.
    if (vctx_.pid  > 0) kill(vctx_.pid,  SIGSTOP);
    if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
    VLOG_I("pause");
}

void VideoBridge::setRenderRect(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 4 || !renderRunning_.load()) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }
    int32_t lx=0, ly=0, lw=0, lh=0;
    JS_ToInt32(ctx, &lx, info[0]); JS_ToInt32(ctx, &ly, info[1]);
    JS_ToInt32(ctx, &lw, info[2]); JS_ToInt32(ctx, &lh, info[3]);
    if (lx < 0 || ly < 0 || lw <= 0 || lh <= 0 || lw > 10000 || lh > 10000) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        autoLayout_ = false;
        vctx_.lx = lx; vctx_.ly = ly; vctx_.lw = lw; vctx_.lh = lh;
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, restartVideoAtCurrentPosition(true)));
}

void VideoBridge::getRenderGeometry(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewObject(ctx);
    int x = 0, y = 0, width = 0, height = 0;
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        x = vctx_.lx; y = vctx_.ly; width = vctx_.lw; height = vctx_.lh;
    }
    auto makeRect = [&](int rx, int ry, int rw, int rh) {
        JSValue rect = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, rect, "x", JS_NewInt32(ctx, rx));
        JS_SetPropertyStr(ctx, rect, "y", JS_NewInt32(ctx, ry));
        JS_SetPropertyStr(ctx, rect, "width", JS_NewInt32(ctx, rw));
        JS_SetPropertyStr(ctx, rect, "height", JS_NewInt32(ctx, rh));
        return rect;
    };
    JS_SetPropertyStr(ctx, result, "valid", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, result, "revision", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, result, "fit", JS_NewString(ctx, "contain"));
    JS_SetPropertyStr(ctx, result, "frameWidth", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, result, "frameHeight", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, result, "pixelAspectNumerator", JS_NewInt32(ctx, 1));
    JS_SetPropertyStr(ctx, result, "pixelAspectDenominator", JS_NewInt32(ctx, 1));
    JS_SetPropertyStr(ctx, result, "nativeEnvelope", makeRect(x, y, width, height));
    JS_SetPropertyStr(ctx, result, "nativeVisible", makeRect(x, y, width, height));
    info.GetReturnValue().Set(result);
}

void VideoBridge::resume(JQUTIL_NS::JQFunctionInfo& info) {
    if (!renderRunning_.load()) return;
    if (!videoMuted_ && !vctx_.audioDevice.empty()) {
        const std::string nextDev = getAlsaDevice();
        if (nextDev != vctx_.audioDevice) {
            VLOG_I("resume: 输出设备变化 %s -> %s，按当前位置重启视频播放",
                   vctx_.audioDevice.c_str(), nextDev.c_str());
            restartVideoAtCurrentPosition(false);
            return;
        }
    }
    if (tPauseAt_ > 0) { tPausedAcc_ += nowMs()-tPauseAt_; tPauseAt_=0; }
    if (vctx_.pid  > 0) kill(vctx_.pid,  SIGCONT);
    if (vctx_.apid > 0) kill(vctx_.apid, SIGCONT);
    renderPaused_.store(false);
    VLOG_I("resume");
}

void VideoBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    VLOG_I("stop");
    stopVideoInternal();
}

// ============================================================
//  seek(ms) — 重启 ffmpeg 从精确位置开始，音视频同步
// ============================================================
void VideoBridge::seek(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    int32_t ms = 0; JS_ToInt32(ctx, &ms, info[0]);
    if (ms < 0) ms = 0;
    VLOG_I("seek(%dms)", ms);
    if (videoPath_.empty()) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }

    bool wasRunning = renderRunning_.load();
    stopVideoInternal();
    if (!wasRunning) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }

    double sec = ms / 1000.0;
    bool useRgb = false;
    { std::lock_guard<std::mutex> rgbLock(rgbMutex_); useRgb = rgbBound_ && rgbInlineMode_; }
    const bool useNativeVo = !useRgb && nativeVoMode_;
    if (!useRgb) refreshDisplayGeometry();
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        if (useRgb) {
            vctx_.px = 0; vctx_.py = 0; vctx_.pw = rgbWidth_; vctx_.ph = rgbHeight_;
        } else {
            recalcVideoRectLocked();
        }
    }
    if (useNativeVo) {
        if (!openNativeVo(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph)) {
            if (!openFb()) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
            nativeVoMode_ = false;
            clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
        }
    } else if (!useRgb) {
        if (!openFb()) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    if (!startCombinedProcess(videoPath_, sec)) { if (!useRgb) { closeNativeVo(); closeFb(); } info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    usleep(100000);
    startAudioPlayer();

    tSeekBase_=ms; tStart_=nowMs(); tPausedAcc_=0; tPauseAt_=0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);
    VLOG_I("seek(%dms) 完成", ms);
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// ============================================================
//  设备变化检测（getInfo 调用频率约 1~2 秒/次，顺便扫描）
// ============================================================
void VideoBridge::CheckAudioOutputChange() {
    const int64_t scanNow = nowMs();
    if (scanNow < audioOutputNextScanMs_) return;
    audioOutputNextScanMs_ = scanNow + 1500;
    AudioOutputSnapshot next = audioOutputMgr_.Scan();
    if (next.signature == audioSnapshot_.signature) return;

    VLOG_I("声卡变化: %s → %s",
           audioSnapshot_.preferred.label.c_str(),
           next.preferred.label.c_str());

    audioSnapshot_ = next;

    // 自动模式下按当前位置重启管线，使新插入的耳机立即接管输出；保留原暂停态。
    if (manualOutputName_.empty() && renderRunning_.load() && !videoPath_.empty()) {
        const bool wasPaused = renderPaused_.load();
        if (restartVideoAtCurrentPosition(wasPaused)) {
            VLOG_I("声卡变化，视频已切换到 %s", getAlsaDevice().c_str());
        } else {
            VLOG_E("声卡变化后视频音频输出重启失败");
        }
    }

    if (manualOutputName_.empty() && actx_.pid > 0 && !actx_.url.empty()) {
        const bool wasPaused = actx_.paused;
        if (restartAudioAtCurrentPosition(wasPaused)) {
            VLOG_I("声卡变化，独立音频已切换到 %s", getAlsaDevice().c_str());
        } else {
            VLOG_E("声卡变化后独立音频输出重启失败");
        }
    }
}

// ============================================================
//  getInfo → {position, duration}
// ============================================================
void VideoBridge::getInfo(JQUTIL_NS::JQFunctionInfo& info) {
    // 每次前端轮询时顺便检测设备变化
    CheckAudioOutputChange();

    JSContext* ctx = info.GetContext();
    int64_t pos = 0;
    if (renderRunning_.load()) {
        int64_t elapsed = nowMs() - tStart_;
        int64_t paused  = tPausedAcc_;
        if (tPauseAt_ > 0) paused += nowMs() - tPauseAt_;
        // 倍速下经过的实际内容时间 = elapsed * speed
        pos = tSeekBase_ + (int64_t)((elapsed - paused) * playbackSpeed_);
        if (pos < 0) pos = 0;
        if (tDuration_ > 0 && pos > tDuration_) pos = tDuration_;
    }
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration",  JS_NewInt64(ctx, tDuration_));
    JS_SetPropertyStr(ctx, obj, "decoderBackend", JS_NewString(ctx, decoderBackend_.c_str()));
    JS_SetPropertyStr(ctx, obj, "decoderHardware", JS_NewBool(ctx, decoderHardware_));
    JS_SetPropertyStr(ctx, obj, "codec", JS_NewString(ctx, decoderCodec_.c_str()));
    JS_SetPropertyStr(ctx, obj, "driverVersion", JS_NewString(ctx, decoderHardware_ ? "0.6.0" : ""));
    JS_SetPropertyStr(ctx, obj, "workerState", JS_NewString(ctx,
        vctx_.vpuPid > 0 ? (renderPaused_.load() ? "draining" : "running") : "stopped"));
    JS_SetPropertyStr(ctx, obj, "fallbackReason", JS_NewString(ctx, decoderFallbackReason_.c_str()));
    JS_SetPropertyStr(ctx, obj, "decodedFrames", JS_NewInt64(ctx, rgbDelivered_ + rgbDropped_));
    JS_SetPropertyStr(ctx, obj, "presentedFrames", JS_NewInt64(ctx, rgbDelivered_));
    JS_SetPropertyStr(ctx, obj, "droppedFrames", JS_NewInt64(ctx, rgbDropped_));
    info.GetReturnValue().Set(obj);
}

void VideoBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    const char* state = "none";
    const char* errorMsg = "";

    if (renderRunning_.load()) {
        if (renderPaused_.load())
            state = "paused";
        else
            state = "playing";
    } else if (!videoPath_.empty()) {
        state = "ended";
    }

    JS_SetPropertyStr(ctx, obj, "state",   JS_NewString(ctx, state));
    JS_SetPropertyStr(ctx, obj, "error",   JS_NewString(ctx, errorMsg));
    JS_SetPropertyStr(ctx, obj, "message", JS_NewString(ctx, ""));
    info.GetReturnValue().Set(obj);
}

// ============================================================
//  录音接口（arecord）
// ============================================================
void VideoBridge::cleanupRecord() {
    if (recPid_ > 0) {
        kill(recPid_, SIGINT);
        int st; waitpid(recPid_,&st,0);
        recPid_=-1; VLOG_D("录音进程已停止");
    }
    recording_=false; recStartMs_=0; recError_.clear();
}


// ── 自动检测可用的 ALSA 录音设备 ──────────────────────────────
static std::string detectRecordDevice() {
    // 方法1：直接尝试 hw:0,0（最常见）
    // 方法2：用 arecord -l 找有 Capture 能力的声卡
    FILE* fp = popen("arecord -l 2>/dev/null | grep -m1 'card' | awk '{print $2}' | tr -d ':'", "r");
    if (fp) {
        char buf[16] = {0};
        if (fgets(buf, sizeof(buf), fp)) {
            pclose(fp);
            buf[strcspn(buf, "\r\n")] = '\0';
            if (strlen(buf) > 0) {
                std::string dev = "plughw:";
                dev += buf;
                dev += ",0";
                return dev;
            }
        } else { pclose(fp); }
    }
    return "plughw:0,0";
}

void VideoBridge::startRecord(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (recording_) cleanupRecord();
    if (info.Length() < 1) { JS_ThrowTypeError(ctx,"startRecord: 需要路径"); return; }
    const char* pc = JS_ToCString(ctx, info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    recPath_=pc; JS_FreeCString(ctx,pc);
    recRate_=44100;
    if (info.Length() >= 2) { int32_t r=44100; JS_ToInt32(ctx,&r,info[1]); if(r>=8000&&r<=96000) recRate_=r; }
    recTmp_=recPath_+".tmp.wav";
    VLOG_I("startRecord: 自动检测设备 rate=%d -> %s", recRate_, recTmp_.c_str());
    pid_t pid=fork();
    if (pid<0) { VLOG_E("录音fork: %s",strerror(errno)); info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    if (pid==0) {
        arm_child_parent_death_sig();
        char rs[16]; snprintf(rs,sizeof(rs),"%d",recRate_);
        // 自动检测录音设备（plughw 会自动处理格式转换）
        std::string recDev = detectRecordDevice();
        // 录音前取消麦克风静音（部分设备默认静音）
        system("amixer -q sset 'Mic' unmute 100% 2>/dev/null || true");
        system("amixer -q sset 'Capture' unmute 100% 2>/dev/null || true");
        system("amixer -q sset 'Mic Boost' 1 2>/dev/null || true");
        fprintf(stderr, "[Video] 录音设备: %s\n", recDev.c_str());
        execlp("arecord","arecord","-D",recDev.c_str(),"-f","S16_LE","-r",rs,"-c","2",recTmp_.c_str(),(char*)nullptr);
        _exit(1);
    }
    recPid_=pid; recording_=true; recStartMs_=nowMs(); recError_.clear();
    VLOG_I("录音开始 pid=%d", (int)recPid_);
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::stopRecord(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (!recording_||recPid_<=0) { info.GetReturnValue().Set(JS_NewString(ctx,"")); return; }
    kill(recPid_,SIGINT); int st; waitpid(recPid_,&st,0); recPid_=-1; recording_=false;
    FILE* chk=fopen(recTmp_.c_str(),"r");
    if (!chk) { VLOG_E("临时文件不存在: %s",recTmp_.c_str()); info.GetReturnValue().Set(JS_NewString(ctx,"")); return; }
    fclose(chk);
    char cmd[2048]; int ret;
    snprintf(cmd,sizeof(cmd),"ffmpeg -y -i \"%s\" -ac 1 -ar %d \"%s\" 2>>/userdata/applog/loli_s6_dev.txt",
             recTmp_.c_str(),recRate_,recPath_.c_str());
    ret=system(cmd);
    if (ret!=0) { char cmd2[2048]; snprintf(cmd2,sizeof(cmd2),"cp \"%s\" \"%s\"",recTmp_.c_str(),recPath_.c_str()); system(cmd2); }
    unlink(recTmp_.c_str());
    VLOG_I("录音完成: %s", recPath_.c_str());
    info.GetReturnValue().Set(JS_NewString(ctx,recPath_.c_str()));
}

void VideoBridge::getRecordInfo(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (recording_&&recPid_>0) { int st; if(waitpid(recPid_,&st,WNOHANG)!=0){recording_=false;recPid_=-1;} }
    JSValue obj = JS_NewObject(ctx);
    bool rec = recording_;
    int64_t elapsed = 0;
    if (recStartMs_ > 0 && rec)
        elapsed = nowMs() - recStartMs_;
    JS_SetPropertyStr(ctx, obj, "recording",  JS_NewBool(ctx, rec));
    JS_SetPropertyStr(ctx, obj, "file",       JS_NewString(ctx, recPath_.c_str()));
    JS_SetPropertyStr(ctx, obj, "elapsedMs",  JS_NewInt64(ctx, elapsed));
    JS_SetPropertyStr(ctx, obj, "error",      JS_NewString(ctx, recError_.c_str()));
    info.GetReturnValue().Set(obj);
}

// ============================================================
//  独立音频播放接口（用于音乐，不走 FIFO，直接 ffmpeg→ALSA）
// ============================================================
void VideoBridge::audioMonitorFn() {
    while (audioMonRunning_.load()) {
        usleep(300000);
        if (actx_.pid <= 0) continue;

        // 方式1：进程退出检测
        int st;
        if (waitpid(actx_.pid,&st,WNOHANG)>0) {
            const int64_t lastPosition = currentStandaloneAudioPositionMs();
            const bool reachedEnd = actx_.durationMs > 0 &&
                lastPosition >= std::max<int64_t>(0, actx_.durationMs - 2000);
            VLOG_I("audio process_exit route=%s result=%s",
                   loli_audio::RedactedRouteKind(actx_.outputDevice),
                   reachedEnd ? "ended" : "failed");
            actx_.pid=-1; actx_.paused=false;
            audioLastPositionMs_.store(lastPosition);
            audioExitState_.store(reachedEnd ? 1 : 2);
            if (!reachedEnd && loli_audio::IsBluetoothPcm(actx_.outputDevice) &&
                audioRecoveryAttempts_ < 3) {
                audioRecoveryAttempts_++;
                audioNextRecoveryMs_ = nowMs() + 500LL * audioRecoveryAttempts_;
                audioRecoveryPending_.store(true);
            }
            audioMonRunning_.store(false);
            return;
        }

        // 方式2：基于时长的兜底检测
        // sh/aplay 在歌曲结束后可能因 snd_pcm_drain 阻塞而不退出
        if (actx_.durationMs > 0 && !actx_.paused) {
            int64_t elapsed = nowMs() - actx_.startMs - actx_.pauseAcc;
            if (actx_.pauseAt > 0) elapsed -= (nowMs() - actx_.pauseAt);
            int64_t posMs = actx_.seekMs + elapsed;
            if (posMs >= actx_.durationMs + 1000) {
                VLOG_I("音频播放到达时长 %lldms >= %lldms，判定结束",
                       (long long)posMs, (long long)actx_.durationMs);
                kill(-actx_.pid, SIGKILL);
                waitpid(actx_.pid, nullptr, 0);
                actx_.pid=-1; actx_.paused=false;
                audioLastPositionMs_.store(actx_.durationMs);
                audioExitState_.store(1);
                audioRecoveryPending_.store(false);
                audioMonRunning_.store(false);
                return;
            }
        }
    }
}

void VideoBridge::stopAudioInternal() {
    audioMonRunning_.store(false);
    if (audioMonThread_.joinable()) audioMonThread_.join();
    if (actx_.pid>0) {
        kill(-actx_.pid,SIGKILL); waitpid(actx_.pid,nullptr,0);
        VLOG_D("独立音频 pid=%d 已停止",(int)actx_.pid);
        actx_.pid=-1;
    }
    actx_.paused=false;
    actx_.seekMs=0;
    actx_.durationMs=0;
    actx_.startMs=0;
    actx_.pauseAcc=0;
    actx_.pauseAt=0;
    actx_.url.clear();
    actx_.outputDevice.clear();
    audioExitState_.store(0);
    audioRecoveryPending_.store(false);
    audioLastPositionMs_.store(0);
    audioRecoveryAttempts_ = 0;
    audioNextRecoveryMs_ = 0;
}

void VideoBridge::playAudio(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) { JS_ThrowTypeError(ctx,"playAudio: 需要路径"); return; }
    const char* pc=JS_ToCString(ctx,info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    std::string path=pc; JS_FreeCString(ctx,pc);
    VLOG_I("playAudio source=%s", isHttpUrl(path) ? "network" : "local");
    stopAudioInternal();
    std::string dev=getAlsaDevice();
    // 优先用前端传入的时长，ffprobe 仅作为本地文件的兜底
    int64_t durationMs = 0;
    if (info.Length() >= 2) { int64_t d=0; JS_ToInt64(ctx,&d,info[1]); if(d>0) durationMs=d; }
    if (durationMs <= 0) durationMs = probeDurationMs(path);
    pid_t pid=fork();
    if (pid<0) { VLOG_E("playAudio fork: %s",strerror(errno)); info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    if (pid==0) {
        arm_child_parent_death_sig();
        setsid(); close(STDIN_FILENO); close(STDOUT_FILENO);
        int lfd=open("/userdata/applog/loli_s6_dev.txt",O_WRONLY|O_CREAT|O_APPEND,0644);
        if (lfd>=0) { dup2(lfd,STDERR_FILENO); close(lfd); }
    // ffmpeg 解码 → 重采样到48kHz → atempo(不变调变速) → s16le → aplay 播放
    std::string filter = "aresample=48000";
    if (audioPlaybackRate_ != 1.0) {
        double r = audioPlaybackRate_;
        while (r > 2.0)  { filter += ",atempo=2.0"; r /= 2.0; }
        while (r < 0.5)  { filter += ",atempo=0.5"; r /= 0.5; }
        if (r != 1.0)    { char b[32]; snprintf(b,sizeof(b),",atempo=%.3f",r); filter += b; }
    }
        execlp("sh","sh","-c",
            (std::string("ffmpeg -nostdin -hide_banner -loglevel error -i '") + path +
             "' -vn -af " + filter + " -c:a pcm_s16le -f s16le -ar 48000 -ac 2 -"
             " 2>>/userdata/applog/loli_s6_dev.txt"
             " | aplay -q -f S16_LE -r 48000 -c 2 -D '" + dev + "' -").c_str(),
            (char*)nullptr);
        _exit(1);
    }
    actx_.pid=pid; actx_.paused=false;
    actx_.seekMs=0; actx_.durationMs=durationMs; actx_.startMs=nowMs(); actx_.pauseAcc=0; actx_.pauseAt=0;
    actx_.url=path; actx_.outputDevice=dev;
    audioExitState_.store(0);
    audioRecoveryPending_.store(false);
    audioLastPositionMs_.store(0);
    audioRecoveryAttempts_ = 0;
    audioNextRecoveryMs_ = 0;
    audioMonRunning_.store(true);
    audioMonThread_=std::thread(&VideoBridge::audioMonitorFn,this);
    VLOG_I("playAudio pid=%d durationMs=%lld route=%s", (int)pid,
           (long long)durationMs, loli_audio::RedactedRouteKind(dev));
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::pauseAudio(JQUTIL_NS::JQFunctionInfo& info) {
    if (actx_.pid>0&&!actx_.paused) { kill(-actx_.pid,SIGSTOP); actx_.paused=true; actx_.pauseAt=nowMs(); VLOG_D("pauseAudio pgid=%d",(int)actx_.pid); }
}
void VideoBridge::resumeAudio(JQUTIL_NS::JQFunctionInfo& info) {
    if (actx_.pid>0&&actx_.paused) {
        const std::string nextDev = getAlsaDevice();
        if (!actx_.outputDevice.empty() && !actx_.url.empty() && nextDev != actx_.outputDevice) {
            VLOG_I("resumeAudio route_change %s -> %s",
                   loli_audio::RedactedRouteKind(actx_.outputDevice),
                   loli_audio::RedactedRouteKind(nextDev));
            restartAudioAtCurrentPosition(false);
            return;
        }
        if (actx_.pauseAt>0) { actx_.pauseAcc+=nowMs()-actx_.pauseAt; actx_.pauseAt=0; }
        kill(-actx_.pid,SIGCONT); actx_.paused=false; VLOG_D("resumeAudio pgid=%d",(int)actx_.pid);
    }
}
void VideoBridge::stopAudio(JQUTIL_NS::JQFunctionInfo& info) { VLOG_I("stopAudio"); stopAudioInternal(); }

void VideoBridge::seekAudio(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    int32_t ms=0; JS_ToInt32(ctx,&ms,info[0]);
    actx_.seekMs=ms;
    VLOG_D("seekAudio(%dms) 已记录", ms);
}

void VideoBridge::getAudioInfo(JQUTIL_NS::JQFunctionInfo& info) {
    // 纯音频播放链也需要参与设备变化检测，否则 QQ 音乐/文件管理不会自动暂停
    CheckAudioOutputChange();
    if (actx_.pid <= 0 && audioRecoveryPending_.load() && !actx_.url.empty() &&
        nowMs() >= audioNextRecoveryMs_) {
        restartAudioAtCurrentPosition(false);
    }

    JSContext* ctx=info.GetContext();
    bool playing=(actx_.pid>0&&!actx_.paused);
    bool paused=(actx_.pid>0&&actx_.paused);
    int64_t pos=currentStandaloneAudioPositionMs();
    if (actx_.pid>0) {
        int64_t elapsed=nowMs()-actx_.startMs;
        int64_t acc=actx_.pauseAcc;
        if (actx_.pauseAt>0) acc+=nowMs()-actx_.pauseAt;
        pos=actx_.seekMs+(elapsed-acc);
        if (pos<0) pos=0;
        if (actx_.durationMs > 0 && pos > actx_.durationMs) pos = actx_.durationMs;
    }
    JSValue obj=JS_NewObject(ctx);
    JS_SetPropertyStr(ctx,obj,"position",JS_NewInt64(ctx,pos));
    JS_SetPropertyStr(ctx,obj,"duration",JS_NewInt64(ctx,actx_.durationMs));
    JS_SetPropertyStr(ctx,obj,"playing",JS_NewBool(ctx,playing));
    JS_SetPropertyStr(ctx,obj,"paused",JS_NewBool(ctx,paused));
    const int exitState = audioExitState_.load();
    JS_SetPropertyStr(ctx,obj,"ended",JS_NewBool(ctx,exitState == 1));
    JS_SetPropertyStr(ctx,obj,"failed",JS_NewBool(ctx,exitState == 2));
    JS_SetPropertyStr(ctx,obj,"routeState",JS_NewString(ctx,
        audioRecoveryPending_.load() ? "recovering" :
        (exitState == 2 ? "error" : (playing || paused ? "ready" : "idle"))));
    JS_SetPropertyStr(ctx,obj,"outputType",JS_NewString(ctx,
        loli_audio::RedactedRouteKind(actx_.outputDevice)));
    info.GetReturnValue().Set(obj);
}

void VideoBridge::isAudioPlaying(JQUTIL_NS::JQFunctionInfo& info) {
    bool playing=(actx_.pid>0&&!actx_.paused);
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(),playing));
}

void VideoBridge::setAudioVolume(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    double vol=1.0; JS_ToFloat64(ctx,&vol,info[0]);
    if (vol<0.0) vol=0.0;
    if (vol>2.0) vol=2.0;
    int pct=(int)(vol*100.0);
    char cmd[128];
    snprintf(cmd,sizeof(cmd),"amixer -q sset Master %d%% 2>>/userdata/applog/loli_s6_dev.txt",pct);
    if (system(cmd)!=0) VLOG_W("amixer 失败，音量可能未生效");
    else VLOG_I("音量设置 %.2f (%d%%)",vol,pct);
}

// ============================================================
//  setMuted — 静音/开声（实时效果）
// ============================================================
void VideoBridge::setMuted(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    bool mute=true;
    if (JS_IsBool(info[0])) mute=(bool)JS_ToBool(ctx,info[0]);
    else { int32_t v=1; JS_ToInt32(ctx,&v,info[0]); mute=(v!=0); }
    VLOG_I("setMuted: %s", mute?"静音":"出声");
    bool wasMuted = videoMuted_;
    if (videoMuted_ == mute) return;
    videoMuted_=mute;
    if (!renderRunning_.load() || videoPath_.empty()) return;

    auto stopConsumerPid = [](pid_t pid) {
        if (pid <= 0) return;
        VLOG_I("stopConsumerPid: killing pid=%d", (int)pid);
        kill(pid, SIGKILL);
        waitpid(pid, nullptr, 0);
        VLOG_I("stopConsumerPid: pid=%d 已回收", (int)pid);
    };

    // 已开声音频流 -> 切静音：只替换 FIFO 读端，避免重启视频链导致卡顿。
    if (!wasMuted && mute && vctx_.pid > 0) {
        pid_t oldPid = vctx_.apid;
        VLOG_I("setMuted: 开声→静音 oldPid=%d", (int)oldPid);
        pid_t newPid = spawnAudioConsumer(true, "");
        VLOG_I("setMuted: drain spawn newPid=%d", (int)newPid);
        if (newPid > 0) {
            vctx_.apid = newPid;
            vctx_.audioDevice = "__mute_drain__";
            usleep(30000);
            stopConsumerPid(oldPid);
            VLOG_I("setMuted: 已切到静音排水模式 old=%d new=%d", (int)oldPid, (int)newPid);
            return;
        }
    }

    // 已有静音排水进程 -> 切回开声：直接接回 aplay，不重启视频链。
    if (wasMuted && !mute && vctx_.pid > 0 && vctx_.apid > 0) {
        pid_t oldPid = vctx_.apid;
        std::string dev = getAlsaDevice();
        VLOG_I("setMuted: 开声 oldPid=%d dev='%s' isBT=%d",
               (int)oldPid, dev.c_str(), dev.compare(0, 9, "bluealsa:") == 0 ? 1 : 0);
        pid_t newPid = spawnAudioConsumer(false, dev);
        VLOG_I("setMuted: spawnAudioConsumer 返回 newPid=%d", (int)newPid);
        if (newPid > 0) {
            // 等 100ms 后检查新进程是否存活（蓝牙设备可能初始化失败）
            usleep(100000);
            int status = 0;
            pid_t ret = waitpid(newPid, &status, WNOHANG);
            VLOG_I("setMuted: waitpid(%d) ret=%d status=%d WIFEXITED=%d WEXITSTATUS=%d",
                   (int)newPid, (int)ret, status,
                   WIFEXITED(status) ? 1 : 0,
                   WIFEXITED(status) ? WEXITSTATUS(status) : -1);
            if (ret == newPid) {
                // aplay 已退出（初始化失败），保留旧 drain，回退到静音
                VLOG_W("setMuted: aplay 启动失败(dev=%s)，回退到静音排水", dev.c_str());
                videoMuted_ = true;
                return;
            }
            VLOG_I("setMuted: aplay 存活，杀旧 drain pid=%d", (int)oldPid);
            vctx_.apid = newPid;
            vctx_.audioDevice = dev;
            stopConsumerPid(oldPid);
            VLOG_I("setMuted: 已从静音排水模式恢复音频 old=%d new=%d dev=%s",
                   (int)oldPid, (int)newPid, dev.c_str());
            return;
        } else {
            VLOG_W("setMuted: spawnAudioConsumer 失败");
        }
    }

    // 兜底：正常情况下不应走到这里（ffmpeg 始终输出音频，drain/aplay 可热切换）
    VLOG_W("setMuted: drain/aplay 切换失败(vctx_.pid=%d vctx_.apid=%d)，尝试重启播放链",
           (int)vctx_.pid, (int)vctx_.apid);
    if (restartVideoAtCurrentPosition(true)) {
        VLOG_I("setMuted: 已按当前位置重启播放链 mute=%d", mute ? 1 : 0);
    }
}

// ============================================================
//  setSpeed — 倍速播放（音视频同步重启）
// ============================================================
void VideoBridge::setPlaybackRate(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    double rate=1.0; JS_ToFloat64(ctx,&rate,info[0]);
    if (rate<0.25) rate=0.25;
    if (rate>5.0) rate=5.0;
    VLOG_I("setPlaybackRate: %.2fx", rate);
    if (std::fabs(rate - playbackSpeed_) < 0.0001) {
        audioPlaybackRate_ = rate;
        info.GetReturnValue().Set(JS_NewBool(ctx, true));
        return;
    }
    playbackSpeed_=rate;
    audioPlaybackRate_=rate;
    bool ok = true;
    // 视频倍速
    if (renderRunning_.load() && !videoPath_.empty()) {
        ok = restartVideoAtCurrentPosition(true);
        VLOG_I("setPlaybackRate(%.2fx) 视频已重启", rate);
    }
    // 独立音频倍速
    if (actx_.pid > 0 && !actx_.url.empty()) {
        bool wasPaused = actx_.paused;
        restartAudioAtCurrentPosition(wasPaused);
        VLOG_I("setPlaybackRate(%.2fx) 音频已重启", rate);
    }
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), ok));
}

// ============================================================
//  音频设备管理
// ============================================================
void VideoBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    VLOG_D("listAudioDevices: begin");

    // 每次查询时重新扫描，确保插拔后列表是最新的
    audioSnapshot_ = audioOutputMgr_.Scan();
    VLOG_D("listAudioDevices: scan done outputs=%zu", audioSnapshot_.outputs.size());

    JSValue arr = JS_NewArray(ctx);
    int idx = 0;
    const std::string current = getAlsaDevice();
    VLOG_D("listAudioDevices: current=%s", current.c_str());

    for (const auto& out : audioSnapshot_.outputs) {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, out.name.c_str()));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx,
            out.type == AudioOutputType::kBluetooth ? "bt" : "alsa"));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, out.label.c_str()));
        JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, out.name == current));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
    }

    // 兜底：如果列表为空
    if (idx == 0) {
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "name",  JS_NewString(ctx, "default"));
        JS_SetPropertyStr(ctx, obj, "type",  JS_NewString(ctx, "alsa"));
        JS_SetPropertyStr(ctx, obj, "label", JS_NewString(ctx, "Default ALSA Output"));
        JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, true));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
    }

    VLOG_D("listAudioDevices: end idx=%d", idx);
    info.GetReturnValue().Set(arr);
}

void VideoBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    VLOG_I("setAudioOutput: begin");
    if (info.Length() < 1) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string name(p);
    JS_FreeCString(ctx, p);

    if (name == "auto" || name == "automatic") {
        // 恢复自动选择
        manualOutputName_.clear();
        audioOutputDevice_.clear();
        audioSnapshot_ = audioOutputMgr_.Scan();
    } else {
        manualOutputName_ = name;
        audioOutputDevice_ = name;
        // 立即更新 preferred
        for (const auto& out : audioSnapshot_.outputs) {
            if (out.name == name) {
                audioSnapshot_.preferred = out;
                break;
            }
        }
    }

    // 持久化到文件
    FILE* f = fopen("/userdata/applog/audio_device.cfg", "w");
    if (f) { fprintf(f, "%s\n", manualOutputName_.c_str()); fclose(f); }

    VLOG_I("setAudioOutput: end device=%s", getAlsaDevice().c_str());
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void VideoBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    const std::string current = getAlsaDevice();
    VLOG_D("getAudioOutput: %s", current.c_str());
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), current.c_str()));
}


// ============================================================
//  setRotate(bool) — 横竖屏旋转控制
//  true  = 横屏模式：对视频帧应用 transpose=2（270°旋转）
//  false = 竖屏模式：不旋转，适合竖向内容（9:16等）
// ============================================================

// ============================================================
//  setAudioTrack(url) — 设置独立音轨（DASH分离流）
//  在 play() 之前调用，下次 play/seek 时生效
// ============================================================
void VideoBridge::setAudioTrack(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) {
        // 无参数：清除独立音轨
        audioTrackUrl_.clear();
        VLOG_I("清除独立音轨");
        return;
    }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) return;
    audioTrackUrl_ = (strlen(p) > 0) ? std::string(p) : std::string();
    JS_FreeCString(ctx, p);
    VLOG_I("设置独立音轨: %s", audioTrackUrl_.empty() ? "(清除)" : audioTrackUrl_.c_str());
}

void VideoBridge::setRotate(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    bool rot = true;
    if (JS_IsBool(info[0])) rot = (bool)JS_ToBool(ctx, info[0]);
    else { int32_t v=1; JS_ToInt32(ctx,&v,info[0]); rot=(v!=0); }
    if (videoRotate_ == rot) return;
    VLOG_I("setRotate: %s", rot?"横屏(transpose=2)":"竖屏(无旋转)");
    videoRotate_ = rot;
    if (renderRunning_.load() && !videoPath_.empty()) {
        restartVideoAtCurrentPosition(true);
    }
}

void VideoBridge::setScaleMode(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    bool keep = true;
    if (JS_IsBool(info[0])) keep = (bool)JS_ToBool(ctx, info[0]);
    else { int32_t v = 1; JS_ToInt32(ctx, &v, info[0]); keep = (v != 0); }
    if (videoKeepAspect_ == keep) return;

    videoKeepAspect_ = keep;
    VLOG_I("setScaleMode: %s", keep ? "keep-aspect" : "stretch");

    if (renderRunning_.load() && !videoPath_.empty()) {
        restartVideoAtCurrentPosition(true);
    }
}

void VideoBridge::setLogLevel(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    int32_t lv=LOG_ERROR; JS_ToInt32(ctx,&lv,info[0]);
    loli_set_log_level((int)lv);
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::getLogLevel(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewInt32(info.GetContext(), loli_get_log_level()));
}

void VideoBridge::release(JQUTIL_NS::JQFunctionInfo& info) {
    VLOG_I("JS调用 Video.release() 释放资源");
    stopVideoInternal();
    cleanupRecord();
    stopAudioInternal();
    stopProxyServer();
    stopMediaKeyMonitor();
    info.GetReturnValue().Set(JS_UNDEFINED);
}

void VideoBridge::ForceReleaseAll() {
    std::vector<VideoBridge*> bridges;
    {
        std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
        bridges.assign(g_videoBridgeRegistry.begin(), g_videoBridgeRegistry.end());
    }
    for (VideoBridge* bridge : bridges) {
        if (!bridge) continue;
        bridge->stopVideoInternal();
        bridge->cleanupRecord();
        bridge->stopAudioInternal();
        bridge->stopProxyServer();
        bridge->stopMediaKeyMonitor();
    }
    FalconVideoSurfaceHost::instance().releaseAll();
}

void VideoBridge::onProxyClientStart() {
    proxyClientCount.fetch_add(1);
}

void VideoBridge::onProxyClientFinish() {
    proxyClientCount.fetch_sub(1);
    std::lock_guard<std::mutex> lock(proxyClientMutex);
    proxyClientCv.notify_all();
}

void VideoBridge::waitForProxyClients() {
    std::unique_lock<std::mutex> lock(proxyClientMutex);
    proxyClientCv.wait(lock, [this]() {
        return proxyClientCount.load() <= 0;
    });
}


// ============================================================
//  本地代理 — 类方法
// ============================================================
bool VideoBridge::ensureProxyServer(const std::string& host, int port, int waitMs) {
    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        if (proxyServerRunning.load() && proxyServerReady.load() &&
            proxyServerHost == host && proxyServerPort == port) {
            return true;
        }
    }
    stopProxyServer();

    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) return false;

    int opt = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    sockaddr_in address;
    std::memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    if (inet_pton(AF_INET, host.c_str(), &address.sin_addr) != 1) {
        close(serverFd);
        return false;
    }
    address.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) < 0) {
        close(serverFd);
        return false;
    }
    if (listen(serverFd, 8) < 0) {
        close(serverFd);
        return false;
    }

    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        proxyServerHost = host;
        proxyServerPort = port;
        proxyServerFd = serverFd;
        proxyServerRunning = true;
        proxyServerReady = true;
    }

    proxyServerThread = std::thread([this, serverFd]() {
        runProxyServerLoop(serverFd, this, this->proxyServerRunning);
        close(serverFd);
    });

    if (waitMs > 0) std::this_thread::sleep_for(std::chrono::milliseconds(waitMs));
    return proxyServerReady.load();
}

void VideoBridge::stopProxyServer() {
    int fd = -1;
    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        if (!proxyServerRunning.load() && !proxyServerThread.joinable()) {
            proxyTargets.clear();
            return;
        }
        proxyServerRunning = false;
        proxyServerReady = false;
        fd = proxyServerFd.exchange(-1);
        proxyTargets.clear();
    }
    if (fd >= 0) shutdown(fd, SHUT_RDWR);
    if (proxyServerThread.joinable()) proxyServerThread.join();
    waitForProxyClients();
}

std::string VideoBridge::registerProxyTarget(const std::string& url, const std::vector<std::string>& headers) {
    std::lock_guard<std::mutex> lock(proxyMutex);
    proxyTokenSeed++;
    std::string token = std::to_string(static_cast<unsigned long long>(proxyTokenSeed));
    proxyTargets[token] = ProxyTarget{url, headers};
    return token;
}

bool VideoBridge::getProxyTarget(const std::string& token, ProxyTarget& target) {
    std::lock_guard<std::mutex> lock(proxyMutex);
    auto it = proxyTargets.find(token);
    if (it == proxyTargets.end()) return false;
    target = it->second;
    return true;
}

void VideoBridge::getProxyUrl(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "Args: url, [referer], [userAgent], [origin]");
        return;
    }

    const char* urlCstr = JS_ToCString(ctx, info[0]);
    if (!urlCstr) return;
    std::string url = urlCstr;
    JS_FreeCString(ctx, urlCstr);

    std::string referer;
    if (info.Length() >= 2 && JS_IsString(info[1])) {
        const char* refererCstr = JS_ToCString(ctx, info[1]);
        if (refererCstr) {
            referer = refererCstr;
            JS_FreeCString(ctx, refererCstr);
        }
    }

    std::string userAgent;
    if (info.Length() >= 3 && JS_IsString(info[2])) {
        const char* uaCstr = JS_ToCString(ctx, info[2]);
        if (uaCstr) {
            userAgent = uaCstr;
            JS_FreeCString(ctx, uaCstr);
        }
    }

    std::string origin;
    if (info.Length() >= 4 && JS_IsString(info[3])) {
        const char* originCstr = JS_ToCString(ctx, info[3]);
        if (originCstr) {
            origin = originCstr;
            JS_FreeCString(ctx, originCstr);
        }
    }

    bool ready = false;
    for (int port = 18180; port <= 18185; port++) {
        if (ensureProxyServer("127.0.0.1", port, 20)) { ready = true; break; }
    }
    if (!ready) {
        JS_ThrowInternalError(ctx, "Failed to start local video proxy server");
        return;
    }

    std::vector<std::string> headers;
    if (!referer.empty()) headers.push_back("Referer: " + referer);
    if (!userAgent.empty()) headers.push_back("User-Agent: " + userAgent);
    if (!origin.empty()) headers.push_back("Origin: " + origin);
    const std::string token = registerProxyTarget(url, headers);
    const std::string proxyUrl = getProxyServerBaseUrl(proxyServerPort) + "/__video_proxy__/" + urlEncodePath(token);
    info.GetReturnValue().Set(JS_NewString(ctx, proxyUrl.c_str()));
}

// ============================================================
//  媒体按键监听（蓝牙 AVRCP / 有线线控）
//  扫描 /dev/input/event* 找到支持 KEY_PLAYPAUSE 的设备
//  后台线程读取按键事件并放入队列，前端定时轮询 pollMediaKeys() 消费
// ============================================================

void VideoBridge::startMediaKeyMonitor() {
    if (mediaKeyRunning_.load()) return;

    DIR* dir = opendir("/dev/input");
    if (!dir) {
        VLOG_I("[MediaKey] 无法打开 /dev/input");
        return;
    }

    std::string foundPath;
    struct dirent* entry;
    while ((entry = readdir(dir)) != nullptr) {
        const char* name = entry->d_name;
        if (strncmp(name, "event", 5) != 0) continue;
        std::string path = std::string("/dev/input/") + name;

        int fd = open(path.c_str(), O_RDONLY | O_NONBLOCK);
        if (fd < 0) continue;

        unsigned long keyBits[KEY_CNT / (sizeof(unsigned long) * 8) + 1];
        memset(keyBits, 0, sizeof(keyBits));
        if (ioctl(fd, EVIOCGBIT(EV_KEY, sizeof(keyBits)), keyBits) < 0) {
            close(fd);
            continue;
        }

        bool hasPlayPause = (keyBits[KEY_PLAYPAUSE / (sizeof(unsigned long) * 8)]
                             & (1UL << (KEY_PLAYPAUSE % (sizeof(unsigned long) * 8)))) != 0;
        bool hasNextSong  = (keyBits[KEY_NEXTSONG / (sizeof(unsigned long) * 8)]
                             & (1UL << (KEY_NEXTSONG % (sizeof(unsigned long) * 8)))) != 0;

        if (hasPlayPause || hasNextSong) {
            foundPath = path;
            // 保持非阻塞，使用 poll/select 监听
            mediaKeyFd_ = fd;
            break;
        }
        close(fd);
    }
    closedir(dir);

    if (mediaKeyFd_ < 0) {
        VLOG_I("[MediaKey] 未找到支持媒体按键的 input 设备");
        return;
    }

    if (pipe(mediaKeyWakeupFd_) < 0) {
        VLOG_I("[MediaKey] 创建唤醒 pipe 失败");
        close(mediaKeyFd_);
        mediaKeyFd_ = -1;
        return;
    }

    mediaKeyRunning_.store(true);
    mediaKeyThread_ = std::thread(&VideoBridge::mediaKeyMonitorFn, this);
    VLOG_I("[MediaKey] 启动监控 %s", foundPath.c_str());
}

void VideoBridge::stopMediaKeyMonitor() {
    const bool wasRunning = mediaKeyRunning_.exchange(false);
    
    if (wasRunning && mediaKeyWakeupFd_[1] >= 0) {
        write(mediaKeyWakeupFd_[1], "q", 1);
    }

    if (mediaKeyThread_.joinable()) {
        mediaKeyThread_.join();
    }
    
    if (mediaKeyFd_ >= 0) {
        close(mediaKeyFd_);
        mediaKeyFd_ = -1;
    }
    if (mediaKeyWakeupFd_[0] >= 0) {
        close(mediaKeyWakeupFd_[0]);
        mediaKeyWakeupFd_[0] = -1;
    }
    if (mediaKeyWakeupFd_[1] >= 0) {
        close(mediaKeyWakeupFd_[1]);
        mediaKeyWakeupFd_[1] = -1;
    }
    VLOG_I("[MediaKey] 已停止监控");
}

void VideoBridge::mediaKeyMonitorFn() {
    VLOG_I("[MediaKey] 监控线程启动 fd=%d", mediaKeyFd_);
    struct input_event ev;
    while (mediaKeyRunning_.load()) {
        int fd = mediaKeyFd_;
        if (fd < 0) break;

        struct pollfd pfd[2];
        pfd[0].fd = fd;
        pfd[0].events = POLLIN;
        pfd[1].fd = mediaKeyWakeupFd_[0];
        pfd[1].events = POLLIN;

        int ret = poll(pfd, 2, -1); // infinite timeout
        if (ret < 0) {
            if (errno == EINTR) continue;
            break;
        }
        
        if (pfd[1].revents & POLLIN) {
            // 被唤醒退出
            break;
        }

        if (pfd[0].revents & (POLLERR | POLLHUP | POLLNVAL)) {
            mediaKeyRunning_.store(false);
            break;
        }
        if (!(pfd[0].revents & POLLIN)) {
            continue;
        }

        ssize_t n = read(fd, &ev, sizeof(ev));
        if (n < 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            break;
        }
        if (n != sizeof(ev)) continue;

        if (ev.type != EV_KEY || ev.value != 1) continue;

        MediaKeyEvent mkev;
        bool valid = false;
        switch (ev.code) {
            case KEY_PLAYPAUSE:
            case KEY_PLAY:
            case KEY_PAUSE:
                mkev.action = "toggle"; valid = true; break;
            case KEY_NEXTSONG:
                mkev.action = "next"; valid = true; break;
            case KEY_PREVIOUSSONG:
                mkev.action = "prev"; valid = true; break;
            default: break;
        }
        if (!valid) continue;

        VLOG_I("[MediaKey] 按键: %s", mkev.action.c_str());
        {
            std::lock_guard<std::mutex> lk(mediaKeyMutex_);
            if (mediaKeyQueue_.size() < 32) {
                mediaKeyQueue_.push(mkev);
            }
        }
    }
    VLOG_I("[MediaKey] 监控线程退出");
}

void VideoBridge::pollMediaKeys(JQUTIL_NS::JQFunctionInfo& info) {
    const int64_t scanNow = nowMs();
    if (!mediaKeyRunning_.load() && scanNow >= mediaKeyNextScanMs_) {
        stopMediaKeyMonitor();
        mediaKeyNextScanMs_ = scanNow + 3000;
        startMediaKeyMonitor();
    }
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    std::lock_guard<std::mutex> lk(mediaKeyMutex_);
    while (!mediaKeyQueue_.empty()) {
        const auto& ev = mediaKeyQueue_.front();
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "action", JS_NewString(ctx, ev.action.c_str()));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
        mediaKeyQueue_.pop();
    }
    info.GetReturnValue().Set(arr);
}

void VideoBridge::configureDanmakuOverlay(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, result, "backend", JS_NewString(ctx, "unsupported"));
    JS_SetPropertyStr(ctx, result, "maxItems", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, result, "error", JS_NewString(ctx, "drm_overlay_unsupported"));
    info.GetReturnValue().Set(result);
}
void VideoBridge::renderDanmakuFrame(JQUTIL_NS::JQFunctionInfo& info) { info.GetReturnValue().Set(JS_NewBool(info.GetContext(), false)); }
void VideoBridge::clearDanmakuOverlay(JQUTIL_NS::JQFunctionInfo& info) { info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true)); }
void VideoBridge::setRenderViewport(JQUTIL_NS::JQFunctionInfo& info) {
    // S6's framebuffer renderer keeps the same public ABI and uses the
    // existing render-rectangle restart path when a viewport is requested.
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), false));
}

static int surfaceObjectInt(JSContext* ctx, JSValueConst object, const char* name, int fallback = 0) {
    JSValue value = JS_GetPropertyStr(ctx, object, name); int32_t result = fallback;
    if (!JS_IsUndefined(value) && !JS_IsNull(value)) JS_ToInt32(ctx, &result, value);
    JS_FreeValue(ctx, value); return result;
}

static std::string surfaceObjectString(JSContext* ctx, JSValueConst object, const char* name) {
    JSValue value = JS_GetPropertyStr(ctx, object, name); std::string result;
    if (JS_IsString(value)) { const char* raw = JS_ToCString(ctx, value); if (raw) { result = raw; JS_FreeCString(ctx, raw); } }
    JS_FreeValue(ctx, value); return result;
}

void VideoBridge::setSourceInfo(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    sourceHintValid_ = false;
    sourceHintCodec_.clear();
    sourceHintWidth_ = sourceHintHeight_ = 0;
    sourceHintFpsNumerator_ = sourceHintFpsDenominator_ = 0;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        std::string codec = surfaceObjectString(ctx, info[0], "codec");
        std::transform(codec.begin(), codec.end(), codec.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        if (codec.find("avc1") != std::string::npos || codec == "avc" || codec == "h.264") codec = "h264";
        else if (codec.find("hev1") != std::string::npos || codec.find("hvc1") != std::string::npos || codec == "h265") codec = "hevc";
        const int width = surfaceObjectInt(ctx, info[0], "width");
        const int height = surfaceObjectInt(ctx, info[0], "height");
        const int fpsNumerator = surfaceObjectInt(ctx, info[0], "fpsNumerator");
        const int fpsDenominator = surfaceObjectInt(ctx, info[0], "fpsDenominator", 1);
        if ((codec == "h264" || codec == "hevc" || codec == "vp9" || codec == "mpeg4") &&
            width >= 16 && height >= 16 && width <= 4096 && height <= 4096) {
            sourceHintCodec_ = codec;
            sourceHintWidth_ = width;
            sourceHintHeight_ = height;
            sourceHintFpsNumerator_ = static_cast<uint32_t>(std::max(0, fpsNumerator));
            sourceHintFpsDenominator_ = static_cast<uint32_t>(std::max(1, fpsDenominator));
            sourceHintValid_ = true;
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, sourceHintValid_));
}

static VideoBridge::SurfaceRect readS6SurfaceRect(JSContext* ctx, JSValueConst owner, const char* property) {
    VideoBridge::SurfaceRect result;
    JSValue rect = property ? JS_GetPropertyStr(ctx, owner, property) : JS_DupValue(ctx, owner);
    if (JS_IsObject(rect)) {
        result.x = surfaceObjectInt(ctx, rect, "x", surfaceObjectInt(ctx, rect, "left"));
        result.y = surfaceObjectInt(ctx, rect, "y", surfaceObjectInt(ctx, rect, "top"));
        result.width = surfaceObjectInt(ctx, rect, "width"); result.height = surfaceObjectInt(ctx, rect, "height");
    }
    JS_FreeValue(ctx, rect); return result;
}

static bool validS6SurfaceRect(const VideoBridge::SurfaceRect& rect) {
    return rect.x >= -10000 && rect.y >= -10000 && rect.x <= 10000 && rect.y <= 10000 && rect.width > 0 && rect.height > 0 && rect.width <= 10000 && rect.height <= 10000;
}

bool VideoBridge::openSurfaceTouchDevice(const std::string& path) {
    if (path.empty() || path.size() >= PATH_MAX || path.rfind("/dev/input/", 0) != 0) return false;
    char resolved[PATH_MAX] = {0};
    if (!realpath(path.c_str(), resolved) || strncmp(resolved, "/dev/input/", 11) != 0) return false;
    struct stat st; if (stat(resolved, &st) != 0 || !S_ISCHR(st.st_mode)) return false;
    int fd = open(resolved, O_RDONLY | O_NONBLOCK | O_CLOEXEC); if (fd < 0) return false;
    struct input_absinfo xi, yi; memset(&xi, 0, sizeof(xi)); memset(&yi, 0, sizeof(yi));
    int xc = ABS_MT_POSITION_X, yc = ABS_MT_POSITION_Y;
    bool valid = ioctl(fd, EVIOCGABS(xc), &xi) == 0 && ioctl(fd, EVIOCGABS(yc), &yi) == 0;
    if (!valid) { xc = ABS_X; yc = ABS_Y; valid = ioctl(fd, EVIOCGABS(xc), &xi) == 0 && ioctl(fd, EVIOCGABS(yc), &yi) == 0; }
    if (!valid || xi.maximum <= xi.minimum || yi.maximum <= yi.minimum) { close(fd); return false; }
    surfaceTouchFd_ = fd; surfaceTouchMinX_ = xi.minimum; surfaceTouchMaxX_ = xi.maximum;
    surfaceTouchMinY_ = yi.minimum; surfaceTouchMaxY_ = yi.maximum; surfaceTouchXCode_ = xc; surfaceTouchYCode_ = yc;
    return true;
}

void VideoBridge::enqueueSurfaceTouch(const SurfaceTouchEvent& event) {
    std::lock_guard<std::mutex> lock(surfaceTouchMutex_);
    if (event.phase == "move" && !surfaceTouchQueue_.empty() && surfaceTouchQueue_.back().phase == "move" && surfaceTouchQueue_.back().pointerId == event.pointerId) {
        surfaceTouchQueue_.back() = event; return;
    }
    if (surfaceTouchQueue_.size() >= 64) {
        auto move = std::find_if(surfaceTouchQueue_.begin(), surfaceTouchQueue_.end(), [](const SurfaceTouchEvent& item) { return item.phase == "move"; });
        if (move != surfaceTouchQueue_.end()) surfaceTouchQueue_.erase(move);
        else if (event.phase == "move") return;
        else surfaceTouchQueue_.pop_front();
    }
    surfaceTouchQueue_.push_back(event);
}

bool VideoBridge::startSurfaceTouch(const SurfaceTouchConfig& config) {
    if (config.logicalW <= 0 || config.logicalH <= 0) return false;
    if (!surfaceTouchRunning_.load() && surfaceTouchThread_.joinable()) stopSurfaceTouch();
    { std::lock_guard<std::mutex> lock(surfaceTouchMutex_); surfaceTouchConfig_ = config; if (!surfaceTouchRunning_.load()) surfaceTouchQueue_.clear(); }
    if (surfaceTouchRunning_.load()) return true;
    bool opened = openSurfaceTouchDevice(config.device);
    if (!opened) {
        DIR* dir = opendir("/dev/input"); if (dir) { struct dirent* entry;
            while ((entry = readdir(dir)) != nullptr) { if (strncmp(entry->d_name, "event", 5) == 0 && openSurfaceTouchDevice(std::string("/dev/input/") + entry->d_name)) break; }
            closedir(dir);
        }
    }
    if (surfaceTouchFd_ < 0 || pipe(surfaceTouchWakeup_) < 0) { if (surfaceTouchFd_ >= 0) close(surfaceTouchFd_); surfaceTouchFd_ = -1; return false; }
    surfaceTouchRunning_.store(true); surfaceTouchThread_ = std::thread(&VideoBridge::surfaceTouchLoop, this); return true;
}

void VideoBridge::stopSurfaceTouch() {
    if (surfaceTouchRunning_.exchange(false) && surfaceTouchWakeup_[1] >= 0) write(surfaceTouchWakeup_[1], "q", 1);
    if (surfaceTouchThread_.joinable()) surfaceTouchThread_.join();
    if (surfaceTouchFd_ >= 0) close(surfaceTouchFd_);
    surfaceTouchFd_ = -1;
    if (surfaceTouchWakeup_[0] >= 0) close(surfaceTouchWakeup_[0]);
    surfaceTouchWakeup_[0] = -1;
    if (surfaceTouchWakeup_[1] >= 0) close(surfaceTouchWakeup_[1]);
    surfaceTouchWakeup_[1] = -1;
    std::lock_guard<std::mutex> lock(surfaceTouchMutex_); surfaceTouchQueue_.clear();
}

void VideoBridge::surfaceTouchLoop() {
    int x = 0, y = 0, slot = 0, pointer = 0; bool active = false, down = false, up = false, dirty = false, emitted = false, insideVisible = false;
    SurfaceTouchConfig frozen; struct input_event events[16];
    auto mapPoint = [&](const SurfaceTouchConfig& cfg, int rawX, int rawY, int& outX, int& outY) {
        int minX = std::max(surfaceTouchMinX_, std::min(surfaceTouchMaxX_ - 1, surfaceTouchMinX_ + cfg.offsetX));
        int minY = std::max(surfaceTouchMinY_, std::min(surfaceTouchMaxY_ - 1, surfaceTouchMinY_ + cfg.offsetY));
        double nx = std::max(0.0, std::min(1.0, double(rawX - minX) / std::max(1, surfaceTouchMaxX_ - minX)));
        double ny = std::max(0.0, std::min(1.0, double(rawY - minY) / std::max(1, surfaceTouchMaxY_ - minY)));
        double tx = nx, ty = ny; if (cfg.rotation == 90) { tx = ny; ty = 1.0 - nx; } else if (cfg.rotation == 180) { tx = 1.0 - nx; ty = 1.0 - ny; } else if (cfg.rotation == 270) { tx = 1.0 - ny; ty = nx; }
        outX = int(std::lround(tx * std::max(0, cfg.screenW - 1))); outY = int(std::lround(ty * std::max(0, cfg.screenH - 1)));
    };
    auto inside = [](int px, int py, int rx, int ry, int rw, int rh) { return rw > 0 && rh > 0 && px >= rx && py >= ry && px < rx + rw && py < ry + rh; };
    auto publish = [&](const char* phase) { int lx = 0, ly = 0; mapPoint(frozen, x, y, lx, ly); SurfaceTouchEvent event; event.phase = phase; event.pointerId = pointer; event.x = lx; event.y = ly; event.timestampMs = nowMs(); event.generation = frozen.generation; event.insideVisible = insideVisible; enqueueSurfaceTouch(event); };
    while (surfaceTouchRunning_.load()) {
        struct pollfd fds[2] = {{surfaceTouchFd_, POLLIN, 0}, {surfaceTouchWakeup_[0], POLLIN, 0}};
        int pr = poll(fds, 2, -1); if (pr < 0) { if (errno == EINTR) continue; break; } if (fds[1].revents & POLLIN) break; if (!(fds[0].revents & POLLIN)) continue;
        ssize_t bytes = read(surfaceTouchFd_, events, sizeof(events)); if (bytes <= 0) { if (errno == EAGAIN || errno == EINTR) continue; break; }
        for (size_t i = 0; i < size_t(bytes) / sizeof(struct input_event); ++i) { const struct input_event& ev = events[i];
            if (ev.type == EV_ABS && ev.code == ABS_MT_SLOT) slot = ev.value;
            else if (ev.type == EV_ABS && slot == 0 && ev.code == surfaceTouchXCode_) { x = ev.value; dirty = true; }
            else if (ev.type == EV_ABS && slot == 0 && ev.code == surfaceTouchYCode_) { y = ev.value; dirty = true; }
            else if (slot == 0 && ((ev.type == EV_KEY && ev.code == BTN_TOUCH && ev.value == 1) || (ev.type == EV_ABS && ev.code == ABS_MT_TRACKING_ID && ev.value >= 0))) { if (!active) { active = true; down = true; pointer = ev.type == EV_ABS ? ev.value : pointer + 1; } }
            else if (slot == 0 && ((ev.type == EV_KEY && ev.code == BTN_TOUCH && ev.value == 0) || (ev.type == EV_ABS && ev.code == ABS_MT_TRACKING_ID && ev.value < 0))) { if (active) up = true; }
            else if (ev.type == EV_SYN && ev.code == SYN_REPORT) {
                if (down) { { std::lock_guard<std::mutex> lock(surfaceTouchMutex_); frozen = surfaceTouchConfig_; } int lx = 0, ly = 0; mapPoint(frozen, x, y, lx, ly); emitted = inside(lx, ly, frozen.logicalX, frozen.logicalY, frozen.logicalW, frozen.logicalH); insideVisible = inside(lx, ly, frozen.visibleX, frozen.visibleY, frozen.visibleW, frozen.visibleH); if (emitted) publish("down"); down = false; dirty = false; }
                else if (dirty && active && emitted && !up) { publish("move"); dirty = false; }
                if (up) { if (emitted) publish("up"); active = false; up = false; dirty = false; emitted = false; insideVisible = false; }
            }
        }
    }
    if (emitted) publish("cancel");
    surfaceTouchRunning_.store(false);
}

void VideoBridge::getSurfaceCapabilities(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "continuousTouch", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "snapshot", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, result, "hotRect", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, result, "viewportCrop", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "danmakuOverlay", JS_NewBool(ctx, false));
    info.GetReturnValue().Set(result);
}

void VideoBridge::openSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        const SurfaceRect target = readS6SurfaceRect(ctx, info[0], "targetRect");
        SurfaceTouchConfig touch; touch.generation = generation;
        JSValue touchValue = JS_GetPropertyStr(ctx, info[0], "touch");
        JSValue logicalRect = JS_IsObject(touchValue) ? JS_GetPropertyStr(ctx, touchValue, "logicalRect") : JS_UNDEFINED;
        JSValue visibleRect = JS_IsObject(touchValue) ? JS_GetPropertyStr(ctx, touchValue, "visibleRect") : JS_UNDEFINED;
        if (JS_IsObject(logicalRect)) {
            touch.logicalX = surfaceObjectInt(ctx, logicalRect, "x", surfaceObjectInt(ctx, logicalRect, "left")); touch.logicalY = surfaceObjectInt(ctx, logicalRect, "y", surfaceObjectInt(ctx, logicalRect, "top"));
            touch.logicalW = surfaceObjectInt(ctx, logicalRect, "width"); touch.logicalH = surfaceObjectInt(ctx, logicalRect, "height");
        } else { touch.logicalX = target.x; touch.logicalY = target.y; touch.logicalW = target.width; touch.logicalH = target.height; }
        if (JS_IsObject(visibleRect)) {
            touch.visibleX = surfaceObjectInt(ctx, visibleRect, "x", surfaceObjectInt(ctx, visibleRect, "left")); touch.visibleY = surfaceObjectInt(ctx, visibleRect, "y", surfaceObjectInt(ctx, visibleRect, "top")); touch.visibleW = surfaceObjectInt(ctx, visibleRect, "width"); touch.visibleH = surfaceObjectInt(ctx, visibleRect, "height");
        } else { touch.visibleX = touch.logicalX; touch.visibleY = touch.logicalY; touch.visibleW = touch.logicalW; touch.visibleH = touch.logicalH; }
        touch.screenW = JS_IsObject(touchValue) ? surfaceObjectInt(ctx, touchValue, "screenWidth", logicW_) : logicW_;
        touch.screenH = JS_IsObject(touchValue) ? surfaceObjectInt(ctx, touchValue, "screenHeight", logicH_) : logicH_;
        touch.rotation = JS_IsObject(touchValue) ? surfaceObjectInt(ctx, touchValue, "rotation") : 0;
        touch.offsetX = JS_IsObject(touchValue) ? surfaceObjectInt(ctx, touchValue, "offsetX") : 0; touch.offsetY = JS_IsObject(touchValue) ? surfaceObjectInt(ctx, touchValue, "offsetY") : 0;
        touch.device = JS_IsObject(touchValue) ? surfaceObjectString(ctx, touchValue, "device") : std::string();
        JS_FreeValue(ctx, logicalRect); JS_FreeValue(ctx, visibleRect); JS_FreeValue(ctx, touchValue);
        std::vector<SurfaceRect> excludedRects;
        JSValue excluded = JS_GetPropertyStr(ctx, info[0], "excludedRects");
        if (JS_IsArray(ctx, excluded)) {
            JSValue lengthValue = JS_GetPropertyStr(ctx, excluded, "length"); int32_t length = 0;
            JS_ToInt32(ctx, &length, lengthValue); JS_FreeValue(ctx, lengthValue);
            for (int32_t i = 0; i < std::min(length, 32); ++i) {
                JSValue item = JS_GetPropertyUint32(ctx, excluded, static_cast<uint32_t>(i));
                SurfaceRect rect = readS6SurfaceRect(ctx, item, nullptr); JS_FreeValue(ctx, item);
                if (validS6SurfaceRect(rect)) excludedRects.push_back(rect);
            }
        }
        JS_FreeValue(ctx, excluded);
        if (generation > 0 && validS6SurfaceRect(target) && renderRunning_.load()) {
            bool shouldRestart = false;
            {
                std::lock_guard<std::mutex> lock(surfaceMutex_);
                surfaceGeneration_ = generation;
                surfaceTargetRect_ = target;
                surfaceTouchConfig_ = touch;
                surfaceActive_ = true;
                surfaceVisible_.store(true);
                surfaceSuspended_ = false;
                surfaceExcludedRects_ = excludedRects;
            }
            {
                std::lock_guard<std::mutex> videoLock(videoMtx_);
                shouldRestart = autoLayout_ || vctx_.lx != target.x || vctx_.ly != target.y ||
                                vctx_.lw != target.width || vctx_.lh != target.height;
                vctx_.lx = target.x;
                vctx_.ly = target.y;
                vctx_.lw = target.width;
                vctx_.lh = target.height;
                autoLayout_ = false;
            }
            // play() starts the legacy pipeline before the JS surface can be
            // opened.  Apply the explicit surface rectangle immediately so
            // the first visible S6 frame does not remain in the old
            // tools_fmpeg side-gutter layout.  The bounded restart preserves
            // the current position and paused state.
            bool inlineRgb = false;
            { std::lock_guard<std::mutex> rgbLock(rgbMutex_); inlineRgb = rgbBound_ && rgbInlineMode_; }
            ok = inlineRgb || !shouldRestart || restartVideoAtCurrentPosition(true);
            if (ok) ok = startSurfaceTouch(touch);
        }
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "inputBackend", JS_NewString(ctx, surfaceTouchRunning_.load() ? "native" : "dom"));
    JS_SetPropertyStr(ctx, result, "snapshotBackend", JS_NewString(ctx, "none"));
    info.GetReturnValue().Set(result);
}

void VideoBridge::updateSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        const SurfaceRect target = readS6SurfaceRect(ctx, info[0], "targetRect");
        JSValue visibleValue = JS_GetPropertyStr(ctx, info[0], "visible"); const bool visible = JS_IsUndefined(visibleValue) || JS_ToBool(ctx, visibleValue) == 1; JS_FreeValue(ctx, visibleValue);
        std::vector<SurfaceRect> updatedExcluded;
        JSValue excluded = JS_GetPropertyStr(ctx, info[0], "excludedRects");
        if (JS_IsArray(ctx, excluded)) {
            JSValue lengthValue = JS_GetPropertyStr(ctx, excluded, "length"); int32_t length = 0;
            JS_ToInt32(ctx, &length, lengthValue); JS_FreeValue(ctx, lengthValue);
            for (int32_t i = 0; i < std::min(length, 32); ++i) {
                JSValue item = JS_GetPropertyUint32(ctx, excluded, static_cast<uint32_t>(i));
                SurfaceRect rect = readS6SurfaceRect(ctx, item, nullptr); JS_FreeValue(ctx, item);
                if (validS6SurfaceRect(rect)) updatedExcluded.push_back(rect);
            }
        }
        JS_FreeValue(ctx, excluded);
        bool shouldRestart = false;
        SurfaceTouchConfig updatedTouch;
        {
            std::lock_guard<std::mutex> lock(surfaceMutex_);
            if (surfaceActive_ && generation == surfaceGeneration_ && validS6SurfaceRect(target)) {
                surfaceTargetRect_ = target;
                surfaceExcludedRects_ = updatedExcluded;
                surfaceTouchConfig_.logicalX = target.x; surfaceTouchConfig_.logicalY = target.y; surfaceTouchConfig_.logicalW = target.width; surfaceTouchConfig_.logicalH = target.height;
                surfaceTouchConfig_.visibleX = target.x; surfaceTouchConfig_.visibleY = target.y; surfaceTouchConfig_.visibleW = target.width; surfaceTouchConfig_.visibleH = target.height;
                updatedTouch = surfaceTouchConfig_;
                if (!visible) {
                    surfaceVisible_.store(false);
                    std::lock_guard<std::mutex> videoLock(videoMtx_); clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph); ok = true;
                } else {
                    surfaceVisible_.store(true);
                    std::lock_guard<std::mutex> videoLock(videoMtx_);
                    shouldRestart = vctx_.lx != target.x || vctx_.ly != target.y || vctx_.lw != target.width || vctx_.lh != target.height;
                    vctx_.lx = target.x; vctx_.ly = target.y; vctx_.lw = target.width; vctx_.lh = target.height; autoLayout_ = false;
                    ok = true;
                }
            }
        }
        if (ok && shouldRestart) ok = restartVideoAtCurrentPosition(true);
        if (ok && visible) startSurfaceTouch(updatedTouch); else if (ok) stopSurfaceTouch();
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::suspendSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false; int64_t position = 0;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        std::lock_guard<std::mutex> lock(surfaceMutex_);
            if (surfaceActive_ && generation == surfaceGeneration_ && renderRunning_.load()) {
                surfaceVisible_.store(false);
            surfacePausedBeforeSuspend_ = renderPaused_.load(); position = currentPlaybackPositionMs();
            renderPaused_.store(true); tPauseAt_ = nowMs();
            if (vctx_.pid > 0) kill(vctx_.pid, SIGSTOP);
            if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
            { std::lock_guard<std::mutex> videoLock(videoMtx_); clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph); }
            surfaceSuspended_ = true; ok = true;
        }
    }
    if (ok) stopSurfaceTouch();
    JSValue result = JS_NewObject(ctx); JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok)); JS_SetPropertyStr(ctx, result, "position", JS_NewInt64(ctx, position));
    JSValue snapshot = JS_NewObject(ctx); JS_SetPropertyStr(ctx, snapshot, "available", JS_NewBool(ctx, false)); JS_SetPropertyStr(ctx, snapshot, "format", JS_NewString(ctx, "none")); JS_SetPropertyStr(ctx, result, "snapshot", snapshot);
    info.GetReturnValue().Set(result);
}

void VideoBridge::resumeSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        const SurfaceRect target = readS6SurfaceRect(ctx, info[0], "targetRect");
        JSValue pausedValue = JS_GetPropertyStr(ctx, info[0], "paused"); const bool paused = JS_ToBool(ctx, pausedValue) == 1; JS_FreeValue(ctx, pausedValue);
        {
            std::lock_guard<std::mutex> lock(surfaceMutex_);
            if (surfaceActive_ && generation == surfaceGeneration_ && validS6SurfaceRect(target)) {
                surfaceTargetRect_ = target; surfaceVisible_.store(true); surfaceSuspended_ = false;
                { std::lock_guard<std::mutex> videoLock(videoMtx_); vctx_.lx = target.x; vctx_.ly = target.y; vctx_.lw = target.width; vctx_.lh = target.height; autoLayout_ = false; }
                ok = true;
            }
        }
        if (ok) {
            ok = restartVideoAtCurrentPosition(true);
            if (ok && paused) {
                renderPaused_.store(true); tPauseAt_ = nowMs();
                if (vctx_.pid > 0) kill(vctx_.pid, SIGSTOP);
                if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
            } else if (ok) {
                if (tPauseAt_ > 0) { tPausedAcc_ += nowMs() - tPauseAt_; tPauseAt_ = 0; }
                if (vctx_.pid > 0) kill(vctx_.pid, SIGCONT);
                if (vctx_.apid > 0) kill(vctx_.apid, SIGCONT);
                renderPaused_.store(false);
            }
            if (ok) startSurfaceTouch(surfaceTouchConfig_);
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::pollSurfaceEvents(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue array = JS_NewArray(ctx); uint32_t index = 0; uint32_t generation = 0; bool active = false;
    { std::lock_guard<std::mutex> lock(surfaceMutex_); generation = surfaceGeneration_; active = surfaceActive_ && !surfaceSuspended_; }
    std::lock_guard<std::mutex> lock(surfaceTouchMutex_);
    while (!surfaceTouchQueue_.empty()) {
        SurfaceTouchEvent event = surfaceTouchQueue_.front(); surfaceTouchQueue_.pop_front();
        if (!active || event.generation != generation) continue;
        JSValue object = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, object, "version", JS_NewInt32(ctx, 2));
        JS_SetPropertyStr(ctx, object, "generation", JS_NewInt32(ctx, event.generation));
        JS_SetPropertyStr(ctx, object, "phase", JS_NewString(ctx, event.phase.c_str()));
        JS_SetPropertyStr(ctx, object, "pointerId", JS_NewInt32(ctx, event.pointerId));
        JS_SetPropertyStr(ctx, object, "x", JS_NewInt32(ctx, event.x)); JS_SetPropertyStr(ctx, object, "y", JS_NewInt32(ctx, event.y));
        JS_SetPropertyStr(ctx, object, "timestamp", JS_NewInt64(ctx, event.timestampMs)); JS_SetPropertyStr(ctx, object, "insideVisible", JS_NewBool(ctx, event.insideVisible));
        JS_DefinePropertyValueUint32(ctx, array, index++, object, JS_PROP_C_W_E);
    }
    info.GetReturnValue().Set(array);
}

// Input-only compatibility API used by Falcon Canvas playback.  Unlike
// openSurface(), this never changes the video rectangle or restarts FFmpeg;
// it merely observes the configured evdev stream without EVIOCGRAB.
void VideoBridge::startHoleTouch(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0]) && renderRunning_.load()) {
        SurfaceTouchConfig touch;
        touch.generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        JSValue logical = JS_GetPropertyStr(ctx, info[0], "logicalRect");
        JSValue visible = JS_GetPropertyStr(ctx, info[0], "visibleRect");
        SurfaceRect logicalRect = readS6SurfaceRect(ctx, logical, nullptr);
        SurfaceRect visibleRect = readS6SurfaceRect(ctx, visible, nullptr);
        JS_FreeValue(ctx, logical); JS_FreeValue(ctx, visible);
        touch.logicalX = logicalRect.x; touch.logicalY = logicalRect.y;
        touch.logicalW = logicalRect.width; touch.logicalH = logicalRect.height;
        if (validS6SurfaceRect(visibleRect)) {
            touch.visibleX = visibleRect.x; touch.visibleY = visibleRect.y;
            touch.visibleW = visibleRect.width; touch.visibleH = visibleRect.height;
        } else {
            touch.visibleX = touch.logicalX; touch.visibleY = touch.logicalY;
            touch.visibleW = touch.logicalW; touch.visibleH = touch.logicalH;
        }
        touch.screenW = surfaceObjectInt(ctx, info[0], "screenWidth", logicW_);
        touch.screenH = surfaceObjectInt(ctx, info[0], "screenHeight", logicH_);
        touch.rotation = surfaceObjectInt(ctx, info[0], "touchRotation");
        touch.offsetX = std::max(0, surfaceObjectInt(ctx, info[0], "touchOffsetX"));
        touch.offsetY = std::max(0, surfaceObjectInt(ctx, info[0], "touchOffsetY"));
        touch.device = surfaceObjectString(ctx, info[0], "touchDevice");
        if (touch.generation > 0 && validS6SurfaceRect(logicalRect)) ok = startSurfaceTouch(touch);
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::stopHoleTouch(JQUTIL_NS::JQFunctionInfo& info) {
    stopSurfaceTouch();
    info.GetReturnValue().Set(JS_UNDEFINED);
}

void VideoBridge::pollHoleTouches(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue array = JS_NewArray(ctx); uint32_t index = 0;
    std::lock_guard<std::mutex> lock(surfaceTouchMutex_);
    while (!surfaceTouchQueue_.empty()) {
        SurfaceTouchEvent event = surfaceTouchQueue_.front(); surfaceTouchQueue_.pop_front();
        JSValue object = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, object, "version", JS_NewInt32(ctx, 2));
        JS_SetPropertyStr(ctx, object, "generation", JS_NewInt32(ctx, event.generation));
        JS_SetPropertyStr(ctx, object, "phase", JS_NewString(ctx, event.phase.c_str()));
        JS_SetPropertyStr(ctx, object, "pointerId", JS_NewInt32(ctx, event.pointerId));
        JS_SetPropertyStr(ctx, object, "x", JS_NewInt32(ctx, event.x));
        JS_SetPropertyStr(ctx, object, "y", JS_NewInt32(ctx, event.y));
        JS_SetPropertyStr(ctx, object, "timestamp", JS_NewInt64(ctx, event.timestampMs));
        JS_SetPropertyStr(ctx, object, "insideVisible", JS_NewBool(ctx, event.insideVisible));
        JS_DefinePropertyValueUint32(ctx, array, index++, object, JS_PROP_C_W_E);
    }
    info.GetReturnValue().Set(array);
}

void VideoBridge::closeSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        { std::lock_guard<std::mutex> lock(surfaceMutex_); if (surfaceActive_ && generation == surfaceGeneration_) { surfaceActive_ = false; surfaceVisible_.store(false); surfaceSuspended_ = false; surfaceGeneration_ = 0; surfaceExcludedRects_.clear(); ok = true; } }
        if (ok) { stopSurfaceTouch(); stopVideoInternal(); }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::resetRgbSlotsLocked() {
    for (auto& slot : rgbBuffers_) {
        slot.data = nullptr;
        slot.size = 0;
        slot.state = RgbBufferSlot::Free;
        slot.sequence = 0;
    }
    rgbSequence_ = rgbDelivered_ = rgbDropped_ = rgbPending_ = 0;
}

bool VideoBridge::copyFrameToRgbSurface(const uint8_t* frame, size_t bytes, int64_t ptsMs) {
    int index = -1;
    int64_t sequence = 0;
    uint32_t generation = 0;
    {
        std::lock_guard<std::mutex> lock(rgbMutex_);
        if (!rgbBound_ || !rgbInlineMode_ || !frame || bytes < static_cast<size_t>(rgbStride_) * rgbHeight_) return false;
        for (int i = 0; i < 2; ++i) {
            if (rgbBuffers_[i].state == RgbBufferSlot::Free) { index = i; break; }
        }
        if (index < 0) { ++rgbDropped_; return false; }
        RgbBufferSlot& slot = rgbBuffers_[index];
        slot.state = RgbBufferSlot::Writing;
        const size_t required = static_cast<size_t>(rgbStride_) * rgbHeight_;
        if (!slot.data || slot.size < required) { slot.state = RgbBufferSlot::Free; ++rgbDropped_; return false; }
        std::memcpy(slot.data, frame, required);
        sequence = ++rgbSequence_;
        slot.sequence = sequence;
        slot.state = RgbBufferSlot::Ready;
        generation = rgbGeneration_;
        ++rgbDelivered_;
        ++rgbPending_;
    }
    onRgbFrame.emit(static_cast<int64_t>(generation), sequence, index, ptsMs);
    return true;
}

void VideoBridge::bindRgbSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewObject(ctx); bool ok = false;
    if (info.Length() >= 3 && JS_IsObject(info[0])) {
        int width = surfaceObjectInt(ctx, info[0], "width");
        int height = surfaceObjectInt(ctx, info[0], "height");
        int stride = surfaceObjectInt(ctx, info[0], "stride", width * 4);
        int fps = std::max(1, std::min(20, surfaceObjectInt(ctx, info[0], "fps", 20)));
        uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        size_t sizes[2] = {0, 0};
        uint8_t* buffers[2] = { JS_GetArrayBuffer(ctx, &sizes[0], info[1]), JS_GetArrayBuffer(ctx, &sizes[1], info[2]) };
        size_t required = width > 0 && height > 0 && stride >= width * 4 ? static_cast<size_t>(stride) * height : 0;
        if (generation > 0 && width > 0 && height > 0 && width <= 1920 && height <= 1080 && required > 0 && buffers[0] && buffers[1] && sizes[0] >= required && sizes[1] >= required) {
            std::lock_guard<std::mutex> lock(rgbMutex_);
            resetRgbSlotsLocked();
            rgbGeneration_ = generation; rgbWidth_ = width; rgbHeight_ = height; rgbStride_ = stride; rgbFps_ = fps;
            for (int i = 0; i < 2; ++i) { rgbBuffers_[i].data = buffers[i]; rgbBuffers_[i].size = sizes[i]; }
            rgbBound_ = true; rgbInlineMode_ = true; ok = true;
        }
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "pixelFormat", JS_NewString(ctx, "BGRA8888"));
    JS_SetPropertyStr(ctx, result, "width", JS_NewInt32(ctx, rgbWidth_));
    JS_SetPropertyStr(ctx, result, "height", JS_NewInt32(ctx, rgbHeight_));
    JS_SetPropertyStr(ctx, result, "fps", JS_NewInt32(ctx, rgbFps_));
    info.GetReturnValue().Set(result);
}

void VideoBridge::ackRgbFrame(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        int index = surfaceObjectInt(ctx, info[0], "bufferIndex", -1);
        int64_t sequence = 0; JSValue sv = JS_GetPropertyStr(ctx, info[0], "sequence"); JS_ToInt64(ctx, &sequence, sv); JS_FreeValue(ctx, sv);
        std::lock_guard<std::mutex> lock(rgbMutex_);
        if (rgbBound_ && generation == rgbGeneration_ && index >= 0 && index < 2 && rgbBuffers_[index].sequence == sequence && (rgbBuffers_[index].state == RgbBufferSlot::Ready || rgbBuffers_[index].state == RgbBufferSlot::Drawing)) {
            rgbBuffers_[index].state = RgbBufferSlot::Free; rgbPending_ = std::max<int64_t>(0, rgbPending_ - 1); ok = true;
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::unbindRgbSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    uint32_t generation = 0;
    if (info.Length() >= 1 && JS_IsObject(info[0])) generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
    {
        std::lock_guard<std::mutex> lock(rgbMutex_);
        if (rgbBound_ && (!generation || generation == rgbGeneration_)) { rgbBound_ = false; rgbInlineMode_ = false; rgbGeneration_ = 0; resetRgbSlotsLocked(); ok = true; }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

bool VideoBridge::restartForSurfaceMode(bool inlineRgb, const SurfaceRect& target, bool paused, int64_t& positionMs) {
    positionMs = currentPlaybackPositionMs();
    if (videoPath_.empty()) return false;
    stopVideoPipeline(true);
    {
        std::lock_guard<std::mutex> lock(rgbMutex_);
        rgbInlineMode_ = inlineRgb;
    }
    nativeVoMode_ = !inlineRgb;
    if (!inlineRgb) refreshDisplayGeometry();
    {
        std::lock_guard<std::mutex> lock(videoMtx_);
        vctx_.lx = target.x; vctx_.ly = target.y; vctx_.lw = target.width; vctx_.lh = target.height; autoLayout_ = false;
        if (inlineRgb) { vctx_.px = 0; vctx_.py = 0; vctx_.pw = rgbWidth_; vctx_.ph = rgbHeight_; }
        else recalcVideoRectLocked();
    }
    if (!inlineRgb && !openNativeVo(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph)) {
        VLOG_W("S6 VO: mode_switch_fallback_framebuffer");
        nativeVoMode_ = false;
        if (!openFb()) return false;
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    if (!startCombinedProcess(videoPath_, positionMs / 1000.0)) {
        if (!inlineRgb) { closeNativeVo(); closeFb(); }
        return false;
    }
    usleep(100000); startAudioPlayer();
    tStart_ = nowMs(); tPausedAcc_ = 0; tPauseAt_ = 0; tSeekBase_ = positionMs;
    renderRunning_.store(true); renderPaused_.store(false); renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);
    if (paused) {
        renderPaused_.store(true); tPauseAt_ = nowMs();
        if (vctx_.pid > 0) kill(vctx_.pid, SIGSTOP);
        if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
    }
    return true;
}

void VideoBridge::switchSurfaceMode(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx); bool ok = false; bool restarted = false; int64_t position = currentPlaybackPositionMs();
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        uint32_t generation = static_cast<uint32_t>(std::max(0, surfaceObjectInt(ctx, info[0], "generation")));
        std::string mode = surfaceObjectString(ctx, info[0], "mode"); SurfaceRect target = readS6SurfaceRect(ctx, info[0], "targetRect");
        JSValue pv = JS_GetPropertyStr(ctx, info[0], "paused"); bool paused = JS_ToBool(ctx, pv) == 1; JS_FreeValue(ctx, pv);
        bool inlineRgb = mode == "inline-rgb";
        {
            std::lock_guard<std::mutex> lock(rgbMutex_);
            ok = generation == rgbGeneration_ &&
                 ((inlineRgb && rgbBound_) || (mode == "fullscreen-native" && !videoPath_.empty()));
        }
        if (ok && validS6SurfaceRect(target)) { ok = restartForSurfaceMode(inlineRgb, target, paused, position); restarted = ok; }
        else ok = false;
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok)); JS_SetPropertyStr(ctx, result, "restarted", JS_NewBool(ctx, restarted)); JS_SetPropertyStr(ctx, result, "position", JS_NewInt64(ctx, position));
    info.GetReturnValue().Set(result);
}

void VideoBridge::getSurfaceStatus(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx);
    std::lock_guard<std::mutex> lock(rgbMutex_);
    JS_SetPropertyStr(ctx, result, "mode", JS_NewString(ctx, rgbInlineMode_ ? "inline-rgb" : "fullscreen-native"));
    JS_SetPropertyStr(ctx, result, "decoderBackend", JS_NewString(ctx, decoderBackend_.c_str()));
    JS_SetPropertyStr(ctx, result, "decoderHardware", JS_NewBool(ctx, decoderHardware_));
    JS_SetPropertyStr(ctx, result, "codec", JS_NewString(ctx, decoderCodec_.c_str()));
    if (!decoderFallbackReason_.empty()) JS_SetPropertyStr(ctx, result, "fallbackReason", JS_NewString(ctx, decoderFallbackReason_.c_str()));
    JS_SetPropertyStr(ctx, result, "deliveredFps", JS_NewInt32(ctx, rgbFps_));
    JS_SetPropertyStr(ctx, result, "droppedFrames", JS_NewInt64(ctx, rgbDropped_));
    JS_SetPropertyStr(ctx, result, "pendingFrames", JS_NewInt64(ctx, rgbPending_));
    info.GetReturnValue().Set(result);
}

static std::string falconS6SurfaceStatusWire(const FalconVideoSurfaceHost::Status& status) {
    char wire[640] = {};
    std::snprintf(wire, sizeof(wire),
                  "v1|%u|%s|%s|%d|%d|%d|%d|%d|%d|%llu|%llu|%llu|%s|0|0|0|0|%d|%d|%u|%u",
                  status.generation, status.hostToken.c_str(), status.state.c_str(),
                  status.attached ? 1 : 0, status.firstFrame ? 1 : 0,
                  status.width, status.height, status.sourceWidth, status.sourceHeight,
                  static_cast<unsigned long long>(status.convertedFrames),
                  static_cast<unsigned long long>(status.presentedFrames),
                  static_cast<unsigned long long>(status.droppedFrames),
                  status.errorCategory.c_str(), status.viewWidth, status.viewHeight,
                  status.sampledNonBlack, status.sampledOpaque);
    return std::string(wire) + "|" + status.candidateDimensions +
           "|" + std::to_string(status.viewHasBitmap ? 1 : 0) +
           "|" + std::to_string(status.viewDrawn ? 1 : 0);
}

static JSValue falconS6SurfaceStatusObject(JSContext* ctx, const FalconVideoSurfaceHost::Status& status) {
    JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "wire", JS_NewString(ctx, falconS6SurfaceStatusWire(status).c_str()));
    JS_SetPropertyStr(ctx, result, "supported", JS_NewBool(ctx, status.supported));
    JS_SetPropertyStr(ctx, result, "attached", JS_NewBool(ctx, status.attached));
    JS_SetPropertyStr(ctx, result, "firstFrame", JS_NewBool(ctx, status.firstFrame));
    JS_SetPropertyStr(ctx, result, "state", JS_NewString(ctx, status.state.c_str()));
    JS_SetPropertyStr(ctx, result, "backend", JS_NewString(ctx, status.backend.c_str()));
    JS_SetPropertyStr(ctx, result, "generation", JS_NewInt32(ctx, static_cast<int32_t>(status.generation)));
    JS_SetPropertyStr(ctx, result, "hostToken", JS_NewString(ctx, status.hostToken.c_str()));
    JS_SetPropertyStr(ctx, result, "outputWidth", JS_NewInt32(ctx, status.width));
    JS_SetPropertyStr(ctx, result, "outputHeight", JS_NewInt32(ctx, status.height));
    JS_SetPropertyStr(ctx, result, "sourceWidth", JS_NewInt32(ctx, status.sourceWidth));
    JS_SetPropertyStr(ctx, result, "sourceHeight", JS_NewInt32(ctx, status.sourceHeight));
    JS_SetPropertyStr(ctx, result, "viewWidth", JS_NewInt32(ctx, status.viewWidth));
    JS_SetPropertyStr(ctx, result, "viewHeight", JS_NewInt32(ctx, status.viewHeight));
    JS_SetPropertyStr(ctx, result, "sampledNonBlack", JS_NewInt32(ctx, static_cast<int32_t>(status.sampledNonBlack)));
    JS_SetPropertyStr(ctx, result, "sampledOpaque", JS_NewInt32(ctx, static_cast<int32_t>(status.sampledOpaque)));
    JS_SetPropertyStr(ctx, result, "decoderBackend", JS_NewString(ctx, "software"));
    JS_SetPropertyStr(ctx, result, "decoderHardware", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, result, "convertedFrames", JS_NewInt64(ctx, static_cast<int64_t>(status.convertedFrames)));
    JS_SetPropertyStr(ctx, result, "presentedFrames", JS_NewInt64(ctx, static_cast<int64_t>(status.presentedFrames)));
    JS_SetPropertyStr(ctx, result, "droppedFrames", JS_NewInt64(ctx, static_cast<int64_t>(status.droppedFrames)));
    if (!status.errorCategory.empty()) JS_SetPropertyStr(ctx, result, "errorCategory", JS_NewString(ctx, status.errorCategory.c_str()));
    return result;
}

void VideoBridge::getFalconSurfaceCapabilities(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(falconS6SurfaceStatusObject(info.GetContext(), FalconVideoSurfaceHost::instance().status()));
}

void VideoBridge::attachFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    FalconVideoSurfaceHost::instance().ensureJsHandler(ctx);
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        uint32_t generation = static_cast<uint32_t>(std::max(0, objectForm ? surfaceObjectInt(ctx, info[0], "generation") : 0));
        std::string token = objectForm ? surfaceObjectString(ctx, info[0], "hostToken") : std::string();
        int width = objectForm ? surfaceObjectInt(ctx, info[0], "width") : 0; int height = objectForm ? surfaceObjectInt(ctx, info[0], "height") : 0; int32_t scalar = 0; const int base = objectForm ? 1 : 0;
        if (JS_IsString(info[0])) { const char* raw = JS_ToCString(ctx, info[0]); char parsedToken[160] = {}; unsigned parsedGeneration = 0; if (raw && std::sscanf(raw, "v1:%u:%159[^:]:%d:%d", &parsedGeneration, parsedToken, &width, &height) == 4) { generation = parsedGeneration; token = parsedToken; } if (raw) JS_FreeCString(ctx, raw); }
        if (!generation && info.Length() > static_cast<size_t>(base) && JS_ToInt32(ctx, &scalar, info[base]) == 0) generation = static_cast<uint32_t>(std::max(0, scalar));
        if (token.empty() && info.Length() > static_cast<size_t>(base + 1)) { const char* raw = JS_ToCString(ctx, info[base + 1]); if (raw) { token = raw; JS_FreeCString(ctx, raw); } }
        if (width < 2 && info.Length() > static_cast<size_t>(base + 2) && JS_ToInt32(ctx, &scalar, info[base + 2]) == 0) width = scalar;
        if (height < 2 && info.Length() > static_cast<size_t>(base + 3) && JS_ToInt32(ctx, &scalar, info[base + 3]) == 0) height = scalar;
        ok = FalconVideoSurfaceHost::instance().attach(generation, token, width, height);
        if (ok) {
            std::lock_guard<std::mutex> lock(rgbMutex_);
            rgbGeneration_ = generation; rgbWidth_ = width; rgbHeight_ = height; rgbStride_ = width * 4;
            rgbBound_ = true; rgbInlineMode_ = true;
        }
    }
    JSValue result = falconS6SurfaceStatusObject(ctx, FalconVideoSurfaceHost::instance().status());
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "attachOk", JS_NewString(ctx, ok ? "1" : "0"));
    info.GetReturnValue().Set(result);
}

void VideoBridge::getFalconSurfaceStatus(JQUTIL_NS::JQFunctionInfo& info) {
    const auto status = FalconVideoSurfaceHost::instance().status();
    if (info.Length() && JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewString(info.GetContext(), falconS6SurfaceStatusWire(status).c_str()));
        return;
    }
    info.GetReturnValue().Set(falconS6SurfaceStatusObject(info.GetContext(), status));
}

void VideoBridge::pumpFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    uint32_t generation = 0;
    std::string token;
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        generation = static_cast<uint32_t>(std::max(0, objectForm ? surfaceObjectInt(ctx, info[0], "generation") : 0));
        token = objectForm ? surfaceObjectString(ctx, info[0], "hostToken") : std::string();
        if (JS_IsString(info[0])) {
            const char* raw = JS_ToCString(ctx, info[0]);
            char parsedToken[160] = {};
            unsigned parsedGeneration = 0;
            if (raw && std::sscanf(raw, "v1:%u:%159[^:]", &parsedGeneration, parsedToken) == 2) {
                generation = parsedGeneration;
                token = parsedToken;
            }
            if (raw) JS_FreeCString(ctx, raw);
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, FalconVideoSurfaceHost::instance().pump(generation, token)));
}

void VideoBridge::updateFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        uint32_t generation = static_cast<uint32_t>(std::max(0, objectForm ? surfaceObjectInt(ctx, info[0], "generation") : 0));
        std::string token = objectForm ? surfaceObjectString(ctx, info[0], "hostToken") : std::string();
        int width = objectForm ? surfaceObjectInt(ctx, info[0], "width") : 0; int height = objectForm ? surfaceObjectInt(ctx, info[0], "height") : 0; int32_t scalar = 0; const int base = objectForm ? 1 : 0;
        int stringVisible = 1;
        if (JS_IsString(info[0])) { const char* raw = JS_ToCString(ctx, info[0]); char parsedToken[160] = {}; unsigned parsedGeneration = 0; if (raw && std::sscanf(raw, "v1:%u:%159[^:]:%d:%d:%d", &parsedGeneration, parsedToken, &width, &height, &stringVisible) == 5) { generation = parsedGeneration; token = parsedToken; } if (raw) JS_FreeCString(ctx, raw); }
        if (!generation && info.Length() > static_cast<size_t>(base) && JS_ToInt32(ctx, &scalar, info[base]) == 0) generation = static_cast<uint32_t>(std::max(0, scalar));
        if (token.empty() && info.Length() > static_cast<size_t>(base + 1)) { const char* raw = JS_ToCString(ctx, info[base + 1]); if (raw) { token = raw; JS_FreeCString(ctx, raw); } }
        if (width < 2 && info.Length() > static_cast<size_t>(base + 2) && JS_ToInt32(ctx, &scalar, info[base + 2]) == 0) width = scalar;
        if (height < 2 && info.Length() > static_cast<size_t>(base + 3) && JS_ToInt32(ctx, &scalar, info[base + 3]) == 0) height = scalar;
        JSValue visibleValue = objectForm ? JS_GetPropertyStr(ctx, info[0], "visible") : JS_UNDEFINED;
        bool visible = JS_IsUndefined(visibleValue) || JS_ToBool(ctx, visibleValue) == 1;
        if (JS_IsString(info[0])) visible = stringVisible != 0;
        if (!objectForm && info.Length() > static_cast<size_t>(base + 4)) visible = JS_ToBool(ctx, info[base + 4]) == 1;
        if (objectForm) JS_FreeValue(ctx, visibleValue);
        ok = FalconVideoSurfaceHost::instance().update(generation, token, width, height, visible);
        if (ok) { std::lock_guard<std::mutex> lock(rgbMutex_); rgbWidth_ = width; rgbHeight_ = height; rgbStride_ = width * 4; }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::detachFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        uint32_t generation = static_cast<uint32_t>(std::max(0, objectForm ? surfaceObjectInt(ctx, info[0], "generation") : 0));
        std::string token = objectForm ? surfaceObjectString(ctx, info[0], "hostToken") : std::string(); int32_t scalar = 0; const int base = objectForm ? 1 : 0;
        if (JS_IsString(info[0])) { const char* raw = JS_ToCString(ctx, info[0]); char parsedToken[160] = {}; unsigned parsedGeneration = 0; if (raw && std::sscanf(raw, "v1:%u:%159[^:]", &parsedGeneration, parsedToken) == 2) { generation = parsedGeneration; token = parsedToken; } if (raw) JS_FreeCString(ctx, raw); }
        if (!generation && info.Length() > static_cast<size_t>(base) && JS_ToInt32(ctx, &scalar, info[base]) == 0) generation = static_cast<uint32_t>(std::max(0, scalar));
        if (token.empty() && info.Length() > static_cast<size_t>(base + 1)) { const char* raw = JS_ToCString(ctx, info[base + 1]); if (raw) { token = raw; JS_FreeCString(ctx, raw); } }
        ok = FalconVideoSurfaceHost::instance().detach(generation, token);
        if (ok) { std::lock_guard<std::mutex> lock(rgbMutex_); rgbBound_ = false; rgbInlineMode_ = false; }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

// ============================================================
//  模块注册
// ============================================================
JSValue VideoBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    FalconVideoSurfaceHost::instance().setJsHandler(env->jsHandler());
    auto tpl=JQUTIL_NS::JQFunctionTemplate::New(env,"Video");
    tpl->InstanceTemplate()->setObjectCreator([](){ return new VideoBridge(); });
    // 视频
    tpl->SetProtoMethod("play",       &VideoBridge::play);
    tpl->SetProtoMethod("pause",      &VideoBridge::pause);
    tpl->SetProtoMethod("resume",     &VideoBridge::resume);
    tpl->SetProtoMethod("stop",       &VideoBridge::stop);
    tpl->SetProtoMethod("seek",       &VideoBridge::seek);
    tpl->SetProtoMethod("setRenderRect", &VideoBridge::setRenderRect);
    tpl->SetProtoMethod("getRenderGeometry", &VideoBridge::getRenderGeometry);
    tpl->SetProtoMethod("configureDanmakuOverlay", &VideoBridge::configureDanmakuOverlay);
    tpl->SetProtoMethod("renderDanmakuFrame", &VideoBridge::renderDanmakuFrame);
    tpl->SetProtoMethod("clearDanmakuOverlay", &VideoBridge::clearDanmakuOverlay);
    tpl->SetProtoMethod("setRenderViewport", &VideoBridge::setRenderViewport);
    tpl->SetProtoMethod("getSurfaceCapabilities", &VideoBridge::getSurfaceCapabilities);
    tpl->SetProtoMethod("openSurface", &VideoBridge::openSurface);
    tpl->SetProtoMethod("updateSurface", &VideoBridge::updateSurface);
    tpl->SetProtoMethod("suspendSurface", &VideoBridge::suspendSurface);
    tpl->SetProtoMethod("resumeSurface", &VideoBridge::resumeSurface);
    tpl->SetProtoMethod("pollSurfaceEvents", &VideoBridge::pollSurfaceEvents);
    tpl->SetProtoMethod("closeSurface", &VideoBridge::closeSurface);
    tpl->SetProtoMethod("startHoleTouch", &VideoBridge::startHoleTouch);
    tpl->SetProtoMethod("stopHoleTouch", &VideoBridge::stopHoleTouch);
    tpl->SetProtoMethod("pollHoleTouches", &VideoBridge::pollHoleTouches);
    tpl->SetProtoMethod("bindRgbSurface", &VideoBridge::bindRgbSurface);
    tpl->SetProtoMethod("ackRgbFrame", &VideoBridge::ackRgbFrame);
    tpl->SetProtoMethod("unbindRgbSurface", &VideoBridge::unbindRgbSurface);
    tpl->SetProtoMethod("switchSurfaceMode", &VideoBridge::switchSurfaceMode);
    tpl->SetProtoMethod("getSurfaceStatus", &VideoBridge::getSurfaceStatus);
    tpl->SetProtoMethod("getFalconSurfaceCapabilities", &VideoBridge::getFalconSurfaceCapabilities);
    tpl->SetProtoMethod("attachFalconSurface", &VideoBridge::attachFalconSurface);
    tpl->SetProtoMethod("getFalconSurfaceStatus", &VideoBridge::getFalconSurfaceStatus);
    tpl->SetProtoMethod("pumpFalconSurface", &VideoBridge::pumpFalconSurface);
    tpl->SetProtoMethod("updateFalconSurface", &VideoBridge::updateFalconSurface);
    tpl->SetProtoMethod("detachFalconSurface", &VideoBridge::detachFalconSurface);
    tpl->InstanceTemplate()->Set("onRgbFrame", &VideoBridge::onRgbFrame);
    tpl->SetProtoMethod("getInfo",    &VideoBridge::getInfo);
    tpl->SetProtoMethod("getState",   &VideoBridge::getState);
    tpl->SetProtoMethod("setPlaybackRate", &VideoBridge::setPlaybackRate);
    // 录音
    tpl->SetProtoMethod("startRecord",   &VideoBridge::startRecord);
    tpl->SetProtoMethod("stopRecord",    &VideoBridge::stopRecord);
    tpl->SetProtoMethod("getRecordInfo", &VideoBridge::getRecordInfo);
    // 独立音频
    tpl->SetProtoMethod("playAudio",      &VideoBridge::playAudio);
    tpl->SetProtoMethod("pauseAudio",     &VideoBridge::pauseAudio);
    tpl->SetProtoMethod("resumeAudio",    &VideoBridge::resumeAudio);
    tpl->SetProtoMethod("stopAudio",      &VideoBridge::stopAudio);
    tpl->SetProtoMethod("seekAudio",      &VideoBridge::seekAudio);
    tpl->SetProtoMethod("getAudioInfo",   &VideoBridge::getAudioInfo);
    tpl->SetProtoMethod("isAudioPlaying", &VideoBridge::isAudioPlaying);
    tpl->SetProtoMethod("setAudioVolume", &VideoBridge::setAudioVolume);
    // 控制
    tpl->SetProtoMethod("setMuted",         &VideoBridge::setMuted);
    tpl->SetProtoMethod("setRotate",        &VideoBridge::setRotate);
    tpl->SetProtoMethod("setScaleMode",     &VideoBridge::setScaleMode);
    tpl->SetProtoMethod("setSourceInfo",    &VideoBridge::setSourceInfo);
    tpl->SetProtoMethod("setAudioTrack",    &VideoBridge::setAudioTrack);
    tpl->SetProtoMethod("listAudioDevices", &VideoBridge::listAudioDevices);
    tpl->SetProtoMethod("setAudioOutput",   &VideoBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",   &VideoBridge::getAudioOutput);
    tpl->SetProtoMethod("setLogLevel",      &VideoBridge::setLogLevel);
    tpl->SetProtoMethod("getLogLevel",      &VideoBridge::getLogLevel);
    tpl->SetProtoMethod("getProxyUrl",      &VideoBridge::getProxyUrl);
    tpl->SetProtoMethod("pollMediaKeys",    &VideoBridge::pollMediaKeys);
    tpl->SetProtoMethod("release",          &VideoBridge::release);
    return tpl->CallConstructor();
}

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
#include <linux/fb.h>
#include <time.h>

#include <string>
#include <vector>
#include <thread>
#include <mutex>
#include <atomic>
#include <algorithm>
#include <cmath>

// ============================================================
//  日志系统（带等级）
// ============================================================
static FILE*      g_logFp    = nullptr;
static std::mutex g_logMtx;
static int        g_logLevel = LOG_ERROR;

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
        || path.find("bvc=vod")       != std::string::npos;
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
    if (actx_.pid <= 0) return 0;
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

    const int maxLw = std::max(1, logicW_ - VIDEO_LEFT_BAR_W - VIDEO_SIDE_PANEL_W);
    const int maxLh = std::max(1, logicH_ - VIDEO_BOTTOM_BAR_H);
    if (autoLayout_ || lw <= 0 || lh <= 0) {
        lw = maxLw;
        lh = maxLh;
        // 左侧进度条区域留空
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

void VideoBridge::renderFrameToRegion(const uint8_t* frame, int px, int py, int pw, int ph) {
    if (!fbBuf_ || fbFd_ < 0 || fbLineBytes_ <= 0 || fbBytesPerPixel_ <= 0) return;
    int cw = std::min(pw, physW_ - px);
    int ch = std::min(ph, physH_ - py);
    if (cw <= 0 || ch <= 0) return;

    const size_t srcRowBytes = (size_t)pw * fbBytesPerPixel_;
    const size_t copyRowBytes = (size_t)cw * fbBytesPerPixel_;

    // 自适应双缓冲：能翻页时写“后台页”并PAN；失败时自动退回旧方案（多页镜像写）
    if (fbCanPan_ && fbPageCount_ >= 2 && fbPageH_ > 0) {
        int writePage = (fbActivePage_ + 1) % fbPageCount_;
        uint8_t* base = fbBuf_ + (size_t)writePage * (size_t)fbPageH_ * (size_t)fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            memcpy(base + (size_t)(py + row) * (size_t)fbLineBytes_ + (size_t)px * (size_t)fbBytesPerPixel_,
                   frame + (size_t)row * srcRowBytes, copyRowBytes);
        }

        struct fb_var_screeninfo var;
        if (ioctl(fbFd_, FBIOGET_VSCREENINFO, &var) == 0) {
            var.yoffset = (unsigned)(writePage * fbPageH_);
            if (ioctl(fbFd_, FBIOPAN_DISPLAY, &var) == 0) {
                fbActivePage_ = writePage;
                // 不同驱动可能不支持VSYNC，失败可忽略
                ioctl(fbFd_, FBIO_WAITFORVSYNC, 0);
                return;
            } else {
                VLOG_W("FBIOPAN_DISPLAY失败: %s，回退旧方案", strerror(errno));
                fbCanPan_ = false;
                fbActivePage_ = 0;
            }
        } else {
            fbCanPan_ = false;
            fbActivePage_ = 0;
        }
    }

    for (int page = 0; page < fbPageCount_; ++page) {
        uint8_t* base = fbBuf_ + (size_t)page * (size_t)std::max(1, fbPageH_) * (size_t)fbLineBytes_;
        for (int row = 0; row < ch; ++row) {
            memcpy(base + (size_t)(py + row) * (size_t)fbLineBytes_ + (size_t)px * (size_t)fbBytesPerPixel_,
                   frame + (size_t)row * srcRowBytes, copyRowBytes);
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
    const char* rawPixFmt = "bgra";
    if (fbBytesPerPixel_ == 2) rawPixFmt = "rgb565le";
    else if (fbBytesPerPixel_ == 3) rawPixFmt = "bgr24";

    char vf[512], af[256], sizeStr[32];
    snprintf(sizeStr, sizeof(sizeStr), "%dx%d", pw, ph);

    if (spd < 0.99 || spd > 1.01) {
        double pts_factor = 1.0 / spd;
        if (videoRotate_) {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setpts=%.6f*PTS,transpose=2",
                    ph, pw, ph, pw, pts_factor);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,setpts=%.6f*PTS,transpose=2",
                    ph, pw, pts_factor);
            }
        } else {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setpts=%.6f*PTS",
                    pw, ph, pw, ph, pts_factor);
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
        if (videoRotate_) {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,transpose=2",
                    ph, pw, ph, pw);
            } else {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:flags=fast_bilinear,transpose=2", ph, pw);
            }
        } else {
            if (videoKeepAspect_) {
                snprintf(vf, sizeof(vf),
                    "scale=%d:%d:force_original_aspect_ratio=decrease:flags=fast_bilinear,"
                    "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black",
                    pw, ph, pw, ph);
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

        // 限速（本地文件用 -re，网络流不限）
        if (!isNet) args.push_back("-re");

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
            args.push_back("-ar"); args.push_back("44100");
            args.push_back("-ac"); args.push_back("2");
            args.push_back("-vn");          // 此输出仅音频
            args.push_back(AUDIO_FIFO);
        }

        // ── 输出2：视频 → stdout (pipe:1) ──
        args.push_back("-map"); args.push_back("0:v:0");
        args.push_back("-vf"); args.push_back(vf);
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
    const size_t frameBytes = (size_t)vctx_.pw * vctx_.ph * fbBytesPerPixel_;
    std::vector<uint8_t> buf(frameBytes);
    uint64_t cnt = 0;
    while (renderRunning_.load()) {
        if (renderPaused_.load()) { usleep(20000); continue; }
        if (!vctx_.fp) { usleep(5000); continue; }
        size_t got = fread(buf.data(), 1, frameBytes, vctx_.fp);
        if (got != frameBytes) {
            if (ferror(vctx_.fp)) VLOG_W("fread错误: %s", strerror(errno));
            else VLOG_I("视频结束，共%llu帧", (unsigned long long)cnt);
            break;
        }
        renderFrameToRegion(buf.data(), vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
        ++cnt;
    }
    renderRunning_.store(false);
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
    if (renderThread_.joinable()) renderThread_.join();
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        if (vctx_.fp) { fclose(vctx_.fp); vctx_.fp = nullptr; }
    }
    stopAudioPlayer();
    if (closeFramebuffer) closeFb();
}

void VideoBridge::stopVideoInternal() {
    stopVideoPipeline(true);
    VLOG_I("视频已停止");
}

bool VideoBridge::restartVideoAtCurrentPosition(bool preservePauseState) {
    if (!renderRunning_.load() || videoPath_.empty()) return false;

    const bool wasPaused = renderPaused_.load();
    const int64_t posMs = currentPlaybackPositionMs();
    const double sec = posMs / 1000.0;

    stopVideoPipeline(false);
    if (!openFb()) return false;
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        recalcVideoRectLocked();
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
    if (actx_.pid <= 0 || actx_.url.empty()) return false;

    const bool wasPaused = actx_.paused;
    const int64_t posMs = currentStandaloneAudioPositionMs();
    const double sec = posMs / 1000.0;
    const std::string path = actx_.url;
    const std::string dev = getAlsaDevice();
    const int64_t durationMs = actx_.durationMs;

    stopAudioInternal();

    pid_t pid = fork();
    if (pid < 0) {
        VLOG_E("restartAudioAtCurrentPosition fork: %s", strerror(errno));
        return false;
    }

    if (pid == 0) {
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
        cmd += "' -vn -af aresample=48000 -c:a pcm_s16le -f s16le -ar 48000 -ac 2 -"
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
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    if (preservePauseState && wasPaused) {
        kill(-actx_.pid, SIGSTOP);
        actx_.paused = true;
        actx_.pauseAt = nowMs();
    }

    VLOG_I("独立音频已按当前位置重启 pos=%lldms dev=%s paused=%d",
           (long long)posMs, dev.c_str(), preservePauseState && wasPaused ? 1 : 0);
    return true;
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
}

VideoBridge::~VideoBridge() {
    VLOG_D("VideoBridge 析构");
    stopVideoInternal();
    cleanupRecord();
    stopAudioInternal();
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

    // 强制自动布局：完全忽略前端传入的手动尺寸
    int lx = 0, ly = 0, lw = 0, lh = 0;
    autoLayout_ = true;
    VLOG_I("play: \"%s\" (强制自动布局，忽略手动尺寸)", path.c_str());

    stopVideoInternal();
    videoPath_ = path;
    tDuration_ = probeDurationMs(path);

    // 探测源是否包含音频流
    {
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
        VLOG_I("音频流探测: %s", hasAudio ? "有音频流" : (isHttpUrl(path) ? "网络流(跳过探测)" : "无音频流(纯视频)"));
    }

    if (!openFb()) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        vctx_.lx = lx;
        vctx_.ly = ly;
        vctx_.lw = lw;
        vctx_.lh = lh;
        recalcVideoRectLocked();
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
        closeFb(); info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }

    // 稍等 ffmpeg 启动后再启动播放器（避免 FIFO 两端时序问题）
    usleep(100000);  // 100ms
    startAudioPlayer();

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
    // 同时暂停 ffmpeg（SIGSTOP）保持音视频同步暂停
    if (vctx_.pid  > 0) kill(vctx_.pid,  SIGSTOP);
    if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
    VLOG_I("pause");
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
    if (info.Length() < 1) return;
    int32_t ms = 0; JS_ToInt32(ctx, &ms, info[0]);
    if (ms < 0) ms = 0;
    VLOG_I("seek(%dms)", ms);
    if (videoPath_.empty()) return;

    bool wasRunning = renderRunning_.load();
    stopVideoInternal();
    if (!wasRunning) return;

    double sec = ms / 1000.0;
    if (!openFb()) return;
    {
        std::lock_guard<std::mutex> lk(videoMtx_);
        recalcVideoRectLocked();
        clearRegionOnAllPages(vctx_.px, vctx_.py, vctx_.pw, vctx_.ph);
    }
    if (!startCombinedProcess(videoPath_, sec)) { closeFb(); return; }
    usleep(100000);
    startAudioPlayer();

    tSeekBase_=ms; tStart_=nowMs(); tPausedAcc_=0; tPauseAt_=0;
    renderRunning_.store(true);
    renderPaused_.store(false);
    renderThread_ = std::thread(&VideoBridge::renderThreadFn, this);
    VLOG_I("seek(%dms) 完成", ms);
}

// ============================================================
//  设备变化检测（getInfo 调用频率约 1~2 秒/次，顺便扫描）
// ============================================================
void VideoBridge::CheckAudioOutputChange() {
    AudioOutputSnapshot next = audioOutputMgr_.Scan();
    if (next.signature == audioSnapshot_.signature) return;

    VLOG_I("声卡变化: %s → %s",
           audioSnapshot_.preferred.label.c_str(),
           next.preferred.label.c_str());

    audioSnapshot_ = next;

    // 设备变化 → 自动暂停视频播放
    if (renderRunning_.load() && !renderPaused_.load()) {
        renderPaused_.store(true);
        tPauseAt_ = nowMs();
        if (vctx_.pid  > 0) kill(vctx_.pid,  SIGSTOP);
        if (vctx_.apid > 0) kill(vctx_.apid, SIGSTOP);
        VLOG_I("声卡变化，视频播放已暂停");
    }

    // 设备变化 → 自动暂停独立音频播放
    if (actx_.pid > 0 && !actx_.paused) {
        // 独立音频是 shell + ffmpeg + aplay 的进程组，必须暂停整个进程组
        kill(-actx_.pid, SIGSTOP);
        actx_.paused = true;
        actx_.pauseAt = nowMs();
        VLOG_I("声卡变化，音频播放已暂停");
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
    recording_=false;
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
    recPid_=pid; recording_=true;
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

void VideoBridge::isRecording(JQUTIL_NS::JQFunctionInfo& info) {
    if (recording_&&recPid_>0) { int st; if(waitpid(recPid_,&st,WNOHANG)!=0){recording_=false;recPid_=-1;} }
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(),recording_));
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
            VLOG_I("音频进程 pid=%d 自然结束",(int)actx_.pid);
            actx_.pid=-1; actx_.paused=false;
            continue;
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
}

void VideoBridge::playAudio(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) { JS_ThrowTypeError(ctx,"playAudio: 需要路径"); return; }
    const char* pc=JS_ToCString(ctx,info[0]);
    if (!pc) { info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    std::string path=pc; JS_FreeCString(ctx,pc);
    VLOG_I("playAudio: %s", path.c_str());
    stopAudioInternal();
    std::string dev=getAlsaDevice();
    // 优先用前端传入的时长，ffprobe 仅作为本地文件的兜底
    int64_t durationMs = 0;
    if (info.Length() >= 2) { int64_t d=0; JS_ToInt64(ctx,&d,info[1]); if(d>0) durationMs=d; }
    if (durationMs <= 0) durationMs = probeDurationMs(path);
    pid_t pid=fork();
    if (pid<0) { VLOG_E("playAudio fork: %s",strerror(errno)); info.GetReturnValue().Set(JS_NewBool(ctx,false)); return; }
    if (pid==0) {
        setsid(); close(STDIN_FILENO); close(STDOUT_FILENO);
        int lfd=open("/userdata/applog/loli_s6_dev.txt",O_WRONLY|O_CREAT|O_APPEND,0644);
        if (lfd>=0) { dup2(lfd,STDERR_FILENO); close(lfd); }
    // ffmpeg 解码 → 重采样到48kHz → s16le → aplay 播放
        execlp("sh","sh","-c",
            (std::string("ffmpeg -nostdin -hide_banner -loglevel error -i '") + path +
             "' -vn -af aresample=48000 -c:a pcm_s16le -f s16le -ar 48000 -ac 2 -"
             " 2>>/userdata/applog/loli_s6_dev.txt"
             " | aplay -q -f S16_LE -r 48000 -c 2 -D '" + dev + "' -").c_str(),
            (char*)nullptr);
        _exit(1);
    }
    actx_.pid=pid; actx_.paused=false;
    actx_.seekMs=0; actx_.durationMs=durationMs; actx_.startMs=nowMs(); actx_.pauseAcc=0; actx_.pauseAt=0;
    actx_.url=path; actx_.outputDevice=dev;
    audioMonRunning_.store(true);
    audioMonThread_=std::thread(&VideoBridge::audioMonitorFn,this);
    VLOG_I("playAudio 启动 pid=%d durationMs=%lld", (int)pid, (long long)durationMs);
    info.GetReturnValue().Set(JS_NewBool(ctx,true));
}

void VideoBridge::pauseAudio(JQUTIL_NS::JQFunctionInfo& info) {
    if (actx_.pid>0&&!actx_.paused) { kill(-actx_.pid,SIGSTOP); actx_.paused=true; actx_.pauseAt=nowMs(); VLOG_D("pauseAudio pgid=%d",(int)actx_.pid); }
}
void VideoBridge::resumeAudio(JQUTIL_NS::JQFunctionInfo& info) {
    if (actx_.pid>0&&actx_.paused) {
        const std::string nextDev = getAlsaDevice();
        if (!actx_.outputDevice.empty() && !actx_.url.empty() && nextDev != actx_.outputDevice) {
            VLOG_I("resumeAudio: 输出设备变化 %s -> %s，按当前位置重启独立音频",
                   actx_.outputDevice.c_str(), nextDev.c_str());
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

    JSContext* ctx=info.GetContext();
    bool playing=(actx_.pid>0&&!actx_.paused);
    bool paused=(actx_.pid>0&&actx_.paused);
    int64_t pos=0;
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
    if (vol<0.0) vol=0.0; if (vol>2.0) vol=2.0;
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
void VideoBridge::setSpeed(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    if (info.Length()<1) return;
    double rate=1.0; JS_ToFloat64(ctx,&rate,info[0]);
    if (rate<0.25) rate=0.25; if (rate>4.0) rate=4.0;
    VLOG_I("setSpeed: %.2fx", rate);
    playbackSpeed_=rate;
    if (!renderRunning_.load()||videoPath_.empty()) return;
    if (restartVideoAtCurrentPosition(true)) {
        VLOG_I("setSpeed(%.2fx) 已按当前位置重启", rate);
    }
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
    info.GetReturnValue().Set(JS_UNDEFINED);
}


// ============================================================
//  模块注册
// ============================================================
JSValue VideoBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl=JQUTIL_NS::JQFunctionTemplate::New(env,"Video");
    tpl->InstanceTemplate()->setObjectCreator([](){ return new VideoBridge(); });
    // 视频
    tpl->SetProtoMethod("play",    &VideoBridge::play);
    tpl->SetProtoMethod("pause",   &VideoBridge::pause);
    tpl->SetProtoMethod("resume",  &VideoBridge::resume);
    tpl->SetProtoMethod("stop",    &VideoBridge::stop);
    tpl->SetProtoMethod("seek",    &VideoBridge::seek);
    tpl->SetProtoMethod("getInfo", &VideoBridge::getInfo);
    // 录音
    tpl->SetProtoMethod("startRecord", &VideoBridge::startRecord);
    tpl->SetProtoMethod("stopRecord",  &VideoBridge::stopRecord);
    tpl->SetProtoMethod("isRecording", &VideoBridge::isRecording);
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
    tpl->SetProtoMethod("setAudioTrack",    &VideoBridge::setAudioTrack);
    tpl->SetProtoMethod("setSpeed",         &VideoBridge::setSpeed);
    tpl->SetProtoMethod("listAudioDevices", &VideoBridge::listAudioDevices);
    tpl->SetProtoMethod("setAudioOutput",   &VideoBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput",   &VideoBridge::getAudioOutput);
    tpl->SetProtoMethod("setLogLevel",      &VideoBridge::setLogLevel);
    tpl->SetProtoMethod("getLogLevel",      &VideoBridge::getLogLevel);
    tpl->SetProtoMethod("release",          &VideoBridge::release);
    return tpl->CallConstructor();
}

/**
 * Video.h — LoliAPP S6 版本
 *
 * 完全移除 GStreamer，所有功能均通过 ffmpeg 子进程实现：
 *  - 视频播放：ffmpeg → rawvideo BGRA → pipe → C++ 旋转 → /dev/fb0 子区域
 *  - 视频音轨：ffmpeg -vn → ALSA (自动探测蓝牙 bluealsa)
 *  - 独立音频 API：ffmpeg 子进程，SIGSTOP/SIGCONT 暂停恢复
 *  - 录音：arecord 子进程
 *  - 网络流媒体：URL 直接传给 ffmpeg，-re 控制帧率
 *
 * 坐标约定：play(path, lx, ly, lw, lh) 均为逻辑横屏坐标系（640×260）
 *   - 物理屏幕 260×640，硬件旋转 270° CW 后显示为 640×260 横屏
 *   - 为给控制条留位置，建议 lw≤590（右侧 50px 留给 Weex 控制条）
 *
 * 日志：所有运行时错误写入 /userdata/applog/loli_s6_dev.txt
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"

#include <string>
#include <vector>
#include <thread>
#include <atomic>
#include <mutex>
#include <cstdint>
#include <cstdio>
#include <cstdarg>
#include <sys/types.h>

// ============================================================
//  framebuffer 缺省参数（正常会被 fbset 读取到的真实值覆盖）
// ============================================================
constexpr int FB_FALLBACK_PHYS_W = 260;
constexpr int FB_FALLBACK_PHYS_H = 640;
constexpr int FB_PIXEL_BYTES = 4;
constexpr int VIDEO_UI_SIDE_PANEL_W = 50;
constexpr int VIDEO_UI_BOTTOM_BAR_H = 40;

// ============================================================
//  全局日志
// ============================================================
#include "loli_log.h"

// ============================================================
//  VideoBridge
// ============================================================
class VideoBridge : public JQUTIL_NS::JQBaseObject {
public:
    VideoBridge();
    ~VideoBridge() override;

    // 视频播放接口（ffmpeg→/dev/fb0 子区域）
    // 未传坐标时默认铺满逻辑屏幕，并预留右侧控制栏和底部进度条
    void play(JQUTIL_NS::JQFunctionInfo& info);   // (path, lx, ly, lw, lh)
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);   // (position_ms)
    void getInfo(JQUTIL_NS::JQFunctionInfo& info);// → {position, duration}

    // 录音接口（arecord）
    void startRecord(JQUTIL_NS::JQFunctionInfo& info);
    void stopRecord(JQUTIL_NS::JQFunctionInfo& info);
    void isRecording(JQUTIL_NS::JQFunctionInfo& info);

    // 独立音频播放接口（ffmpeg→ALSA）
    void playAudio(JQUTIL_NS::JQFunctionInfo& info);
    void pauseAudio(JQUTIL_NS::JQFunctionInfo& info);
    void resumeAudio(JQUTIL_NS::JQFunctionInfo& info);
    void stopAudio(JQUTIL_NS::JQFunctionInfo& info);
    void seekAudio(JQUTIL_NS::JQFunctionInfo& info);
    void getAudioInfo(JQUTIL_NS::JQFunctionInfo& info);
    void isAudioPlaying(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioVolume(JQUTIL_NS::JQFunctionInfo& info);
    void setMuted(JQUTIL_NS::JQFunctionInfo& info);  // true=静音,false=出声
    void setRotate(JQUTIL_NS::JQFunctionInfo& info);  // true=横屏(旋转270°),false=竖屏(不旋转)
    void setScaleMode(JQUTIL_NS::JQFunctionInfo& info); // true=等比缩放,false=拉伸铺满
    void setSpeed(JQUTIL_NS::JQFunctionInfo& info);   // (speed: 0.5~4.0)

    // 音频输出设备管理
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info); // → [{name,type,label}]
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info);   // (deviceName: str)
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);   // → deviceName: str

    // 日志等级控制（供开发者模式调用）
    void setLogLevel(JQUTIL_NS::JQFunctionInfo& info);  // (level: 0-3)
    void getLogLevel(JQUTIL_NS::JQFunctionInfo& info);  // → level: int

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // ── 视频内部 ─────────────────────────────────────────────
    struct VideoCtx {
        pid_t   pid    = -1;   // ffmpeg 统一进程（视频+音频通过FIFO）
        FILE*   fp     = nullptr;
        pid_t   apid   = -1;   // aplay/bluealsa-aplay 进程
        int lx=0, ly=0, lw=FB_FALLBACK_PHYS_H-VIDEO_UI_SIDE_PANEL_W,
            lh=FB_FALLBACK_PHYS_W-VIDEO_UI_BOTTOM_BAR_H;
        int px=0, py=0, pw=0,  ph=0;
    } vctx_;

    std::thread       renderThread_;
    std::atomic<bool> renderRunning_{false};
    std::atomic<bool> renderPaused_{false};
    std::mutex        videoMtx_;

    // fb0 双缓冲
    int       fbFd_       = -1;
    uint32_t* fbBuf_      = nullptr;
    int       fbPhysW_    = FB_FALLBACK_PHYS_W;
    int       fbPhysH_    = FB_FALLBACK_PHYS_H;
    int       fbStrideW_  = FB_FALLBACK_PHYS_W;
    int       fbPageH_    = FB_FALLBACK_PHYS_H;
    int       fbPageCnt_  = 1;
    int       fbVirtH_    = 0;
    int       fbBufIdx_   = 0;

    // 旋转临时缓冲（最大视频区域）

    // 时间跟踪（ms）
    int64_t tStart_    = 0;
    int64_t tPausedAcc_= 0;
    int64_t tPauseAt_  = 0;
    int64_t tSeekBase_ = 0;
    int64_t tDuration_ = 0;

    std::string videoPath_;
    bool videoMuted_  = true;   // 默认静音，前端点击后开声
    bool videoRotate_ = true;   // true=横屏(transpose=2), false=竖屏(无旋转)
    bool videoKeepAspect_ = true; // true=等比缩放+黑边, false=拉伸铺满
    double playbackSpeed_ = 1.0;  // 播放倍速
    std::string audioOutputDevice_;   // 用户选择的音频输出设备（空=自动）

    bool    openFb();
    void    closeFb();
    void    renderFrameToRegion(const uint8_t* frame, int px, int py, int pw, int ph);
    void    renderThreadFn();
    void    stopVideoInternal();
    bool    startCombinedProcess(const std::string& path, double seekSec);
    void    startAudioPlayer();
    void    stopAudioPlayer();
    int64_t probeDurationMs(const std::string& path);
    static  int64_t nowMs();
    static  bool    isHttpUrl(const std::string& path);
    static  bool    needBiliHeader(const std::string& path);
    bool    loadFbGeometryFromFbset(int& physW, int& physH, int& virtW, int& virtH, int& bpp) const;
    void    refreshFbGeometry();
    int     logicWidth() const;
    int     logicHeight() const;
    // 逻辑→物理坐标转换（270° CW 硬件旋转下）
    void    logicToPhys(int lx, int ly, int lw, int lh,
                        int& px, int& py, int& pw, int& ph) const;

    // ── 录音内部 ─────────────────────────────────────────────
    pid_t       recPid_   = -1;
    std::string recPath_;
    std::string recTmp_;
    bool        recording_= false;
    int         recRate_  = 44100;
    void cleanupRecord();

    // ── 音频播放内部（ffmpeg→ALSA 子进程）────────────────────
    struct AudioCtx {
        pid_t   pid   = -1;
        // 音频监控：定期 waitpid(WNOHANG) 检测播放结束
        bool    paused= false;
        int64_t seekMs= 0;   // 最近一次 seek 位置
        int64_t startMs=0;
        int64_t pauseAcc=0;
        int64_t pauseAt =0;
    } actx_;

    std::thread audioMonThread_;
    std::atomic<bool> audioMonRunning_{false};

    void stopAudioInternal();
    void audioMonitorFn();
    std::string getAlsaDevice();
};

#endif // VIDEO_H

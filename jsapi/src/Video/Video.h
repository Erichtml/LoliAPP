/**
 * Video.h — LoliAPP S6 版本
 *
 * 以参考版（硬编码常量+双缓冲fb）为基础，附加 setScaleMode 功能。
 * 硬编码 PHYS_W/H 彻底规避 fbset 查询失败问题。
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"

#include <string>
#include <thread>
#include <atomic>
#include <mutex>
#include <cstdint>
#include <cstdio>
#include <cstdarg>
#include <sys/types.h>

// S6 硬件固定参数（物理屏 270°CW 旋转）
constexpr int PHYS_W  = 260;
constexpr int PHYS_H  = 640;
constexpr int LOGIC_W = PHYS_H;   // 逻辑横屏宽 640
constexpr int LOGIC_H = PHYS_W;   // 逻辑横屏高 260
#define PIXEL_BYTES 4

#include "loli_log.h"

class VideoBridge : public JQUTIL_NS::JQBaseObject {
public:
    VideoBridge();
    ~VideoBridge() override;

    void play(JQUTIL_NS::JQFunctionInfo& info);
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);
    void getInfo(JQUTIL_NS::JQFunctionInfo& info);

    void startRecord(JQUTIL_NS::JQFunctionInfo& info);
    void stopRecord(JQUTIL_NS::JQFunctionInfo& info);
    void isRecording(JQUTIL_NS::JQFunctionInfo& info);

    void playAudio(JQUTIL_NS::JQFunctionInfo& info);
    void pauseAudio(JQUTIL_NS::JQFunctionInfo& info);
    void resumeAudio(JQUTIL_NS::JQFunctionInfo& info);
    void stopAudio(JQUTIL_NS::JQFunctionInfo& info);
    void seekAudio(JQUTIL_NS::JQFunctionInfo& info);
    void getAudioInfo(JQUTIL_NS::JQFunctionInfo& info);
    void isAudioPlaying(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioVolume(JQUTIL_NS::JQFunctionInfo& info);

    void setMuted(JQUTIL_NS::JQFunctionInfo& info);
    void setRotate(JQUTIL_NS::JQFunctionInfo& info);
    void setScaleMode(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioTrack(JQUTIL_NS::JQFunctionInfo& info);
    void setSpeed(JQUTIL_NS::JQFunctionInfo& info);

    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);

    void setLogLevel(JQUTIL_NS::JQFunctionInfo& info);
    void getLogLevel(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    struct VideoCtx {
        pid_t  pid  = -1;
        FILE*  fp   = nullptr;
        pid_t  apid = -1;
        int lx=0, ly=0, lw=0, lh=0;
        int px=0, py=0, pw=0, ph=0;
    } vctx_;

    std::thread        renderThread_;
    std::atomic<bool>  renderRunning_{false};
    std::atomic<bool>  renderPaused_{false};
    std::mutex         videoMtx_;

    // 帧缓冲（双缓冲 + vsync）
    int       fbFd_     = -1;
    uint32_t* fbBuf_    = nullptr;
    int       fbVirtH_  = 0;
    int       fbBufIdx_ = 0;

    // 时间跟踪
    int64_t tStart_     = 0;
    int64_t tPausedAcc_ = 0;
    int64_t tPauseAt_   = 0;
    int64_t tSeekBase_  = 0;
    int64_t tDuration_  = 0;

    std::string videoPath_;
    std::string audioTrackUrl_;
    bool   videoMuted_      = true;
    bool   videoRotate_     = true;
    bool   videoKeepAspect_ = true;
    double playbackSpeed_   = 1.0;
    std::string audioOutputDevice_;

    bool openFb();
    void closeFb();
    void stopVideoInternal();
    void renderFrameToRegion(const uint8_t* frame, int px, int py, int pw, int ph);
    void renderThreadFn();
    bool startCombinedProcess(const std::string& path, double seekSec);
    void startAudioPlayer();
    void stopAudioPlayer();
    int64_t probeDurationMs(const std::string& path);
    static int64_t nowMs();
    static bool    isHttpUrl(const std::string& path);
    static bool    needBiliHeader(const std::string& path);
    static void    logicToPhys(int lx, int ly, int lw, int lh,
                               int& px, int& py, int& pw, int& ph);
    std::string    getAlsaDevice();

    // 录音
    pid_t       recPid_   = -1;
    std::string recPath_, recTmp_;
    bool        recording_= false;
    int         recRate_  = 44100;
    void cleanupRecord();

    // 独立音频
    struct AudioCtx {
        pid_t   pid    = -1;
        bool    paused = false;
        int64_t seekMs = 0;
        int64_t startMs= 0;
        int64_t pauseAcc=0;
        int64_t pauseAt =0;
    } actx_;

    std::thread       audioMonThread_;
    std::atomic<bool> audioMonRunning_{false};
    void stopAudioInternal();
    void audioMonitorFn();
};

#endif // VIDEO_H

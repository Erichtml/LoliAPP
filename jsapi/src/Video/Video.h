/**
 * Video.h
 * 嵌入式 GStreamer 播放器 + 音频播放 + ALSA 录音功能
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"
#include "jqutil_v2/JQSignal.h"
#include <atomic>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <queue>
#include <string>
#include <thread>
#include <unordered_map>
#include <dlfcn.h>
#include <vector>
#include <sys/types.h>

class DanmakuOverlay;

// ---------------------------------------------------------
// GStreamer ABI Defines
// ---------------------------------------------------------

typedef struct _GstElement GstElement;
typedef struct _GstBus GstBus;
typedef struct _GstMessage GstMessage;
typedef struct _GstPad GstPad;
typedef struct _GstCaps GstCaps;
typedef struct _GstStructure GstStructure;
typedef struct _GError GError;

typedef enum {
    GST_STATE_VOID_PENDING = 0,
    GST_STATE_NULL         = 1,
    GST_STATE_READY        = 2,
    GST_STATE_PAUSED       = 3,
    GST_STATE_PLAYING      = 4
} GstState;

typedef enum {
    GST_FORMAT_UNDEFINED = 0,
    GST_FORMAT_DEFAULT   = 1,
    GST_FORMAT_BYTES     = 2,
    GST_FORMAT_TIME      = 3,
    GST_FORMAT_BUFFERS   = 4,
    GST_FORMAT_PERCENT   = 5
} GstFormat;

typedef enum {
    GST_SEEK_FLAG_NONE     = 0,
    GST_SEEK_FLAG_FLUSH    = (1 << 0),
    GST_SEEK_FLAG_ACCURATE = (1 << 1),
    GST_SEEK_FLAG_KEY_UNIT = (1 << 2),
    GST_SEEK_FLAG_SEGMENT  = (1 << 3),
} GstSeekFlags;

typedef enum {
    GST_SEEK_TYPE_NONE = 0,
    GST_SEEK_TYPE_SET  = 1,
    GST_SEEK_TYPE_END  = 2
} GstSeekType;

// GstMessageType 是位域
typedef enum {
    GST_MESSAGE_UNKNOWN       = 0,
    GST_MESSAGE_EOS           = (1 << 0),
    GST_MESSAGE_ERROR         = (1 << 1),
    GST_MESSAGE_WARNING       = (1 << 2),
    GST_MESSAGE_INFO          = (1 << 3),
    GST_MESSAGE_TAG           = (1 << 4),
    GST_MESSAGE_BUFFERING     = (1 << 5),
    GST_MESSAGE_STATE_CHANGED = (1 << 6),
} GstMessageType;

// GstStateChangeReturn
typedef enum {
    GST_STATE_CHANGE_FAILURE    = 0,
    GST_STATE_CHANGE_SUCCESS    = 1,
    GST_STATE_CHANGE_ASYNC      = 2,
    GST_STATE_CHANGE_NO_PREROLL = 3
} GstStateChangeReturn;

#define GST_MSECOND ((long long)1000000)
#define GST_SECOND  ((long long)1000000000)

// ---------------------------------------------------------
// Helper: Dynamic Loader
// ---------------------------------------------------------
struct GstLib {
    void* handle = nullptr;
    void* gobject_handle = nullptr;
    void* glib_handle = nullptr;
    void* gstvideo_handle = nullptr;
    bool loaded = false;

    // 基础函数
    void (*gst_init)(int *argc, char **argv[]) = nullptr;
    GstElement* (*gst_parse_launch)(const char *pipeline_description, GError **error) = nullptr;
    int (*gst_element_set_state)(GstElement *element, GstState state) = nullptr;
    void (*gst_object_unref)(void *object) = nullptr;
    int (*gst_element_seek_simple)(GstElement *element, GstFormat format,
                                   GstSeekFlags flags, long long position) = nullptr;
    int (*gst_element_seek)(GstElement *element, double rate, GstFormat format,
                            GstSeekFlags flags, GstSeekType start_type,
                            long long start, GstSeekType stop_type,
                            long long stop) = nullptr;
    int (*gst_element_query_position)(GstElement *element, GstFormat format,
                                      long long *cur) = nullptr;
    int (*gst_element_query_duration)(GstElement *element, GstFormat format,
                                      long long *duration) = nullptr;
    int (*gst_element_get_state)(GstElement *element, GstState *state,
                                 GstState *pending, long long timeout) = nullptr;

    // Bus 消息
    GstBus* (*gst_element_get_bus)(GstElement *element) = nullptr;
    GstMessage* (*gst_bus_timed_pop_filtered)(GstBus *bus, long long timeout,
                                              GstMessageType types) = nullptr;
    GstMessage* (*gst_bus_pop)(GstBus *bus) = nullptr;
    void (*gst_message_unref)(GstMessage *msg) = nullptr;
    void (*gst_mini_object_unref)(void *mini_object) = nullptr;

    // Bin 操作
    void* (*gst_bin_get_by_name)(GstElement *bin, const char *name) = nullptr;
    GstPad* (*gst_element_get_static_pad)(GstElement *element, const char *name) = nullptr;
    GstCaps* (*gst_pad_get_current_caps)(GstPad *pad) = nullptr;
    const GstStructure* (*gst_caps_get_structure)(const GstCaps *caps, unsigned int index) = nullptr;
    int (*gst_structure_get_int)(const GstStructure *structure, const char *fieldname, int *value) = nullptr;
    int (*gst_structure_get_fraction)(const GstStructure *structure, const char *fieldname, int *value_numerator, int *value_denominator) = nullptr;

    // GstVideoOverlay. kmssink's render-rectangle property is a
    // GstValueArray, so it must not be written through g_object_set as a
    // string vararg.
    void (*gst_video_overlay_set_render_rectangle)(void *overlay, int x, int y,
                                                   int width, int height) = nullptr;

    // GObject
    void (*g_object_set)(void *object, const char *first_property_name, ...) = nullptr;
    void (*g_object_get)(void *object, const char *first_property_name, ...) = nullptr;

    // GError
    void (*g_error_free)(GError *error) = nullptr;

    // Message 解析
    void (*gst_message_parse_error)(GstMessage *message, GError **gerror, char **debug) = nullptr;
    void (*g_free)(void *mem) = nullptr;

    // 获取消息类型 — 通过结构体偏移直接读取
    GstMessageType getMessageType(GstMessage *msg);

    static GstLib& get();
private:
    GstLib();
    ~GstLib();
};

// ---------------------------------------------------------
// VideoBridge Class
// ---------------------------------------------------------
class VideoBridge : public JQUTIL_NS::JQBaseObject {
public:
    struct ProxyTarget {
        std::string url;
        std::vector<std::string> headers;
    };

    struct MediaKeyEvent {
        std::string action;  // "toggle", "next", "prev"
    };

    struct HoleTouchEvent {
        int version = 1;
        std::string phase;
        int pointerId = 0;
        int x;
        int y;
        int maxX;
        int maxY;
        long long timestampMs;
        uint32_t generation = 0;
        bool insideVisible = false;
    };

    struct HoleTouchConfig {
        bool streamV2 = false;
        uint32_t generation = 0;
        int logicalX = 0;
        int logicalY = 0;
        int logicalW = 0;
        int logicalH = 0;
        int visibleX = 0;
        int visibleY = 0;
        int visibleW = 0;
        int visibleH = 0;
        int screenW = 0;
        int screenH = 0;
        int touchRotation = 0;
        int touchOffsetX = 0;
        int touchOffsetY = 0;
        std::string touchDevice;
    };

    struct SurfaceRect { int x = 0; int y = 0; int width = 0; int height = 0; };

    VideoBridge();
    virtual ~VideoBridge();

    // Native RGB window output.  The signal carries
    // generation, sequence, buffer index and PTS (ms).
    JQUTIL_NS::JQSignal<int64_t, int64_t, int, int64_t> onRgbFrame;

    // JS API - 视频
    void play(JQUTIL_NS::JQFunctionInfo &info);
    void pause(JQUTIL_NS::JQFunctionInfo &info);
    void resume(JQUTIL_NS::JQFunctionInfo &info);
    void stop(JQUTIL_NS::JQFunctionInfo &info);
    void seek(JQUTIL_NS::JQFunctionInfo &info);
    void setRenderRect(JQUTIL_NS::JQFunctionInfo &info);
    void getRenderGeometry(JQUTIL_NS::JQFunctionInfo &info);
    void setPlaybackRate(JQUTIL_NS::JQFunctionInfo &info);
    void setSourceInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getState(JQUTIL_NS::JQFunctionInfo &info);
    void getProxyUrl(JQUTIL_NS::JQFunctionInfo &info);
    void getAudioProxyUrl(JQUTIL_NS::JQFunctionInfo &info);
    void pollMediaKeys(JQUTIL_NS::JQFunctionInfo &info);
    void startHoleTouch(JQUTIL_NS::JQFunctionInfo &info);
    void stopHoleTouch(JQUTIL_NS::JQFunctionInfo &info);
    void pollHoleTouches(JQUTIL_NS::JQFunctionInfo &info);
    void configureDanmakuOverlay(JQUTIL_NS::JQFunctionInfo &info);
    void renderDanmakuFrame(JQUTIL_NS::JQFunctionInfo &info);
    void clearDanmakuOverlay(JQUTIL_NS::JQFunctionInfo &info);
    void setRenderViewport(JQUTIL_NS::JQFunctionInfo &info);
    void getSurfaceCapabilities(JQUTIL_NS::JQFunctionInfo &info);
    void openSurface(JQUTIL_NS::JQFunctionInfo &info);
    void updateSurface(JQUTIL_NS::JQFunctionInfo &info);
    void suspendSurface(JQUTIL_NS::JQFunctionInfo &info);
    void resumeSurface(JQUTIL_NS::JQFunctionInfo &info);
    void pollSurfaceEvents(JQUTIL_NS::JQFunctionInfo &info);
    void closeSurface(JQUTIL_NS::JQFunctionInfo &info);
    void bindRgbSurface(JQUTIL_NS::JQFunctionInfo &info);
    void ackRgbFrame(JQUTIL_NS::JQFunctionInfo &info);
    void unbindRgbSurface(JQUTIL_NS::JQFunctionInfo &info);
    void switchSurfaceMode(JQUTIL_NS::JQFunctionInfo &info);
    void getSurfaceStatus(JQUTIL_NS::JQFunctionInfo &info);
    void getFalconSurfaceCapabilities(JQUTIL_NS::JQFunctionInfo &info);
    void attachFalconSurface(JQUTIL_NS::JQFunctionInfo &info);
    void getFalconSurfaceStatus(JQUTIL_NS::JQFunctionInfo &info);
    void pumpFalconSurface(JQUTIL_NS::JQFunctionInfo &info);
    void updateFalconSurface(JQUTIL_NS::JQFunctionInfo &info);
    void detachFalconSurface(JQUTIL_NS::JQFunctionInfo &info);

    // JS API - 音频播放
    void playAudio(JQUTIL_NS::JQFunctionInfo &info);
    void pauseAudio(JQUTIL_NS::JQFunctionInfo &info);
    void resumeAudio(JQUTIL_NS::JQFunctionInfo &info);
    void stopAudio(JQUTIL_NS::JQFunctionInfo &info);
    void seekAudio(JQUTIL_NS::JQFunctionInfo &info);
    void getAudioInfo(JQUTIL_NS::JQFunctionInfo &info);
    void isAudioPlaying(JQUTIL_NS::JQFunctionInfo &info);
    void setAudioVolume(JQUTIL_NS::JQFunctionInfo &info);
    void release(JQUTIL_NS::JQFunctionInfo &info);
    bool getProxyTarget(const std::string& token, ProxyTarget& target);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();
    void onProxyClientStart();
    void onProxyClientFinish();

private:
    // 视频相关
    GstElement *pipeline;
    long long last_duration_ms;
    double current_playback_rate;
    int renderRectX_ = 0;
    int renderRectY_ = 0;
    int renderRectW_ = 0;
    int renderRectH_ = 0;
    uint32_t renderGeometryRevision_ = 0;
    std::mutex renderGeometryMutex_;
    std::unique_ptr<DanmakuOverlay> danmakuOverlay_;
    void cleanup();

    struct RgbBufferSlot {
        uint8_t* data = nullptr;
        size_t size = 0;
        enum State { Free, Writing, Ready, Drawing } state = Free;
        int64_t sequence = 0;
    };
    std::mutex rgbMutex_;
    RgbBufferSlot rgbBuffers_[2];
    uint32_t rgbGeneration_ = 0;
    int rgbWidth_ = 0;
    int rgbHeight_ = 0;
    int rgbStride_ = 0;
    int rgbFps_ = 20;
    bool rgbBound_ = false;
    bool rgbInlineMode_ = false;
    bool rgbNv12_ = false;
    std::atomic<bool> rgbPullRunning_{false};
    std::atomic<bool> rgbPullSinkFound_{false};
    std::atomic<uint64_t> rgbPulledSamples_{0};
    std::atomic<uint64_t> rgbMappedFrames_{0};
    std::thread rgbPullThread_;
    int64_t rgbSequence_ = 0;
    int64_t rgbDelivered_ = 0;
    int64_t rgbDropped_ = 0;
    int64_t rgbPending_ = 0;
    std::string decoderBackend_ = "software";
    std::string decoderCodec_ = "unknown";
    std::string decoderFallbackReason_;
    bool decoderHardware_ = false;
    void startRgbPullThread();
    void stopRgbPullThread();
    void rgbPullLoop();
    void resetRgbSlotsLocked();
    bool setPipelineOutputMode(bool inlineRgb);

    // 音频播放相关（ffmpeg 子进程 + aplay，支持 atempo 变速不变调）
    pid_t audioPid_ = -1;
    bool audioPaused;
    int64_t audioSeekMs_ = 0;
    int64_t audioDurationMs_ = 0;
    int64_t audioStartMs_ = 0;
    int64_t audioPauseAcc_ = 0;
    int64_t audioPauseAt_ = 0;
    std::string currentAudioPath;
    std::string audioOutputDevice_;
    std::string videoAudioOutputDevice_;
    // Falcon owns the user-facing system volume.  Direct ALSA PCMs on newer
    // RK3562 firmware bypass that mixer, so mirror the same 0..1 value into
    // the media pipeline instead of letting alsasink play at unity gain.
    std::atomic<double> audioVolume_{1.0};
    // 0=active/stopped, 1=ended normally, 2=output/decode failure.
    std::atomic<int> audioExitState_{0};
    std::atomic<bool> audioRecoveryPending_{false};
    std::atomic<int64_t> audioLastPositionMs_{0};
    int audioRecoveryAttempts_ = 0;
    int64_t audioNextRecoveryMs_ = 0;
    double audioPlaybackRate_ = 1.0;
    std::thread audioMonThread_;
    std::atomic<bool> audioMonRunning_{false};
    void cleanupAudio();
    void stopAudioInternal();
    void audioMonitorFn();
    bool restartStandaloneAudio(bool preservePauseState, int64_t explicitSeekMs = -1);
    void refreshVideoAudioOutput();
    int64_t currentStandaloneAudioPositionMs() const;
    int64_t probeAudioDurationMs(const std::string& path, bool allowNetwork = false);

    std::atomic<int> proxyServerFd;
    std::atomic<bool> proxyServerRunning;
    std::atomic<bool> proxyServerReady;
    std::atomic<int> proxyClientCount{0};
    std::mutex proxyMutex;
    std::string proxyServerHost;
    int proxyServerPort;
    unsigned long long proxyTokenSeed;
    std::unordered_map<std::string, ProxyTarget> proxyTargets;
    std::thread proxyServerThread;
    std::mutex proxyClientMutex;
    std::condition_variable proxyClientCv;

    bool ensureProxyServer(const std::string& host, int port, int waitMs);
    void stopProxyServer();
    std::string registerProxyTarget(const std::string& url, const std::vector<std::string>& headers);
    void waitForProxyClients();

    // 通用辅助
    bool checkPipelineError(GstElement *pipe, const char *tag);
    bool seekElementRate(GstElement *elem, double rate);

    // ---- 录音 ----
public:
    void startRecord(JQUTIL_NS::JQFunctionInfo &info);
    void stopRecord(JQUTIL_NS::JQFunctionInfo &info);
    void getRecordInfo(JQUTIL_NS::JQFunctionInfo &info);

private:
    enum class RecordState { Idle, Recording, Stopping };

    struct RecordParams {
        std::string device;     // ALSA 设备，如 "hw:1,0"
        std::string filePath;   // 输出文件路径
        int rate;               // 采样率
        int channels;           // 声道数
        int format;             // SND_PCM_FORMAT_* 值（枚举整数）
        int maxSeconds;         // 0=不限制
    };

    std::atomic<RecordState>  recordState{RecordState::Idle};
    std::thread               recordThread;
    std::mutex                recordMutex;
    std::condition_variable   recordCv;

    std::string               recordFilePath;
    long long                 recordStartTimeMs{0};
    long long                 recordStopTimeMs{0};
    std::string               recordError;

    void runRecordThread(RecordParams params);

    // ── 媒体按键监听（蓝牙 AVRCP / 有线线控）──────────────────
    int  mediaKeyFd_ = -1;
    int  mediaKeyWakeupFd_[2] = {-1, -1};
    std::thread mediaKeyThread_;
    std::atomic<bool> mediaKeyRunning_{false};
    int64_t mediaKeyNextScanMs_ = 0;
    std::mutex mediaKeyMutex_;
    std::queue<MediaKeyEvent> mediaKeyQueue_;

    void startMediaKeyMonitor();
    void stopMediaKeyMonitor();
    void mediaKeyMonitorFn();

    // Explicit, playback-scoped observer for touches that land on a <hole>.
    // The evdev fd is opened only after startHoleTouch(), never grabbed, and
    // closed by stop/cleanup/release/destruction.
    int  holeTouchFd_ = -1;
    int  holeTouchWakeupFd_[2] = {-1, -1};
    int  holeTouchMaxX_ = 0;
    int  holeTouchMaxY_ = 0;
    int  holeTouchMinX_ = 0;
    int  holeTouchMinY_ = 0;
    int  holeTouchXCode_ = 0;
    int  holeTouchYCode_ = 0;
    int  holeTouchX_ = 0;
    int  holeTouchY_ = 0;
    int  holeTouchW_ = 0;
    int  holeTouchH_ = 0;
    std::thread holeTouchThread_;
    std::atomic<bool> holeTouchRunning_{false};
    std::mutex holeTouchMutex_;
    std::deque<HoleTouchEvent> holeTouchQueue_;
    HoleTouchConfig holeTouchConfig_;

    std::mutex surfaceMutex_;
    uint32_t surfaceGeneration_ = 0;
    bool surfaceActive_ = false;
    bool surfaceSuspended_ = false;
    bool surfacePausedBeforeSuspend_ = false;
    SurfaceRect surfaceTargetRect_;
    std::vector<SurfaceRect> surfaceExcludedRects_;
    HoleTouchConfig surfaceTouchConfig_;

    bool startHoleTouchMonitor(const HoleTouchConfig& config);
    void stopHoleTouchMonitor();
    void holeTouchMonitorFn();
    bool openConfiguredTouchDevice(const std::string& path);
    void enqueueHoleTouchEvent(const HoleTouchEvent& event);
};

#endif // VIDEO_H

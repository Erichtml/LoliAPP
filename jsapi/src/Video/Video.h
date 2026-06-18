/**
 * Video.h
 * 嵌入式 GStreamer 播放器 + 音频播放 + ALSA 录音功能
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_map>
#include <dlfcn.h>
#include <vector>
#include <sys/types.h>

// ---------------------------------------------------------
// GStreamer ABI Defines
// ---------------------------------------------------------

typedef struct _GstElement GstElement;
typedef struct _GstBus GstBus;
typedef struct _GstMessage GstMessage;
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

    VideoBridge();
    virtual ~VideoBridge();

    // JS API - 视频
    void play(JQUTIL_NS::JQFunctionInfo &info);
    void pause(JQUTIL_NS::JQFunctionInfo &info);
    void resume(JQUTIL_NS::JQFunctionInfo &info);
    void stop(JQUTIL_NS::JQFunctionInfo &info);
    void seek(JQUTIL_NS::JQFunctionInfo &info);
    void setPlaybackRate(JQUTIL_NS::JQFunctionInfo &info);
    void getInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getState(JQUTIL_NS::JQFunctionInfo &info);
    void getProxyUrl(JQUTIL_NS::JQFunctionInfo &info);

    // JS API - 音频播放
    void playAudio(JQUTIL_NS::JQFunctionInfo &info);
    void pauseAudio(JQUTIL_NS::JQFunctionInfo &info);
    void resumeAudio(JQUTIL_NS::JQFunctionInfo &info);
    void stopAudio(JQUTIL_NS::JQFunctionInfo &info);
    void seekAudio(JQUTIL_NS::JQFunctionInfo &info);
    void getAudioInfo(JQUTIL_NS::JQFunctionInfo &info);
    void isAudioPlaying(JQUTIL_NS::JQFunctionInfo &info);
    void setAudioVolume(JQUTIL_NS::JQFunctionInfo &info);
    bool getProxyTarget(const std::string& token, ProxyTarget& target);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // 视频相关
    GstElement *pipeline;
    long long last_duration_ms;
    double current_playback_rate;
    void cleanup();

    // 音频播放相关
    GstElement *audioPipeline;
    long long last_audio_duration_ms;
    bool audioPaused;
    std::string currentAudioPath;
    void cleanupAudio();
    bool checkAudioEOS();

    std::atomic<int> proxyServerFd;
    std::atomic<bool> proxyServerRunning;
    std::atomic<bool> proxyServerReady;
    std::mutex proxyMutex;
    std::string proxyServerHost;
    int proxyServerPort;
    unsigned long long proxyTokenSeed;
    std::unordered_map<std::string, ProxyTarget> proxyTargets;

    bool ensureProxyServer(const std::string& host, int port, int waitMs);
    void stopProxyServer();
    std::string registerProxyTarget(const std::string& url, const std::vector<std::string>& headers);

    // 通用辅助
    bool checkPipelineError(GstElement *pipe, const char *tag);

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
};

#endif // VIDEO_H

/**
 * Video.h
 * * 嵌入式 GStreamer 播放器 (运行时动态加载版)
 */
#ifndef VIDEO_H
#define VIDEO_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <dlfcn.h>
#include <vector>

// ---------------------------------------------------------
// GStreamer ABI Defines (Reflected)
// ---------------------------------------------------------

typedef struct _GstElement GstElement;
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
    GST_FORMAT_TIME      = 3, // nanoseconds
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

#define GST_MSECOND ((long long)1000000)
#define GST_SECOND  ((long long)1000000000)

// ---------------------------------------------------------
// Helper: Dynamic Loader
// ---------------------------------------------------------
struct GstLib {
    void* handle = nullptr;
    bool loaded = false;

    void (*gst_init)(int *argc, char **argv[]) = nullptr;
    GstElement* (*gst_parse_launch)(const char *pipeline_description, GError **error) = nullptr;
    int (*gst_element_set_state)(GstElement *element, GstState state) = nullptr;
    void (*gst_object_unref)(void *object) = nullptr;
    bool (*gst_element_seek_simple)(GstElement *element, GstFormat format, int flags, long long position) = nullptr;
    bool (*gst_element_query_position)(GstElement *element, GstFormat format, long long *cur) = nullptr;
    bool (*gst_element_query_duration)(GstElement *element, GstFormat format, long long *duration) = nullptr;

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
    VideoBridge();
    virtual ~VideoBridge();

    // JS API
    void play(JQUTIL_NS::JQFunctionInfo &info);   // (path, x, y, w, h)
    void pause(JQUTIL_NS::JQFunctionInfo &info);
    void resume(JQUTIL_NS::JQFunctionInfo &info);
    void stop(JQUTIL_NS::JQFunctionInfo &info);
    void seek(JQUTIL_NS::JQFunctionInfo &info);   // (pos_ms)
    void getInfo(JQUTIL_NS::JQFunctionInfo &info); // -> { position, duration }

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    GstElement *pipeline;
    long long last_duration_ms;
    
    void cleanup();
};

#endif // VIDEO_H
#include "Video/Video.h"
#include <cstdio>
#include <cstring>
#include <iostream>

// ---------------------------------------------------------
// GstLib Implementation
// ---------------------------------------------------------
GstLib& GstLib::get() {
    static GstLib instance;
    return instance;
}

GstLib::GstLib() {
    const char* lib_paths[] = {
        "/usr/lib/libgstreamer-1.0.so",
        "/usr/lib/libgstreamer-1.0.so.0",
        "/usr/lib/aarch64-linux-gnu/libgstreamer-1.0.so",
        NULL
    };

    for (int i = 0; lib_paths[i]; i++) {
        handle = dlopen(lib_paths[i], RTLD_LAZY | RTLD_GLOBAL);
        if (handle) break;
    }

    if (!handle) {
        fprintf(stderr, "[Video] Failed to load libgstreamer-1.0.so\n");
        return;
    }

    #define LOAD(x) x = (decltype(x))dlsym(handle, #x)
    LOAD(gst_init);
    LOAD(gst_parse_launch);
    LOAD(gst_element_set_state);
    LOAD(gst_object_unref);
    LOAD(gst_element_seek_simple);
    LOAD(gst_element_query_position);
    LOAD(gst_element_query_duration);
    #undef LOAD

    if (gst_init) {
        gst_init(nullptr, nullptr);
        loaded = true;
    }
}

GstLib::~GstLib() {
    // Keep open to avoid destructor issues
}

// ---------------------------------------------------------
// VideoBridge Implementation
// ---------------------------------------------------------

VideoBridge::VideoBridge() : pipeline(nullptr), last_duration_ms(0) {
}

VideoBridge::~VideoBridge() {
    cleanup();
}

void VideoBridge::cleanup() {
    if (pipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_NULL);
        GstLib::get().gst_object_unref(pipeline);
        pipeline = nullptr;
    }
}

// 辅助函数：判断是否为网络URL
static bool isHttpUrl(const std::string& path) {
    return (path.rfind("http://", 0) == 0 || path.rfind("https://", 0) == 0);
}

static std::string getAudioSinkDevice() {
    // 尝试获取已连接的蓝牙A2DP设备
    FILE* fp = popen("bluealsa-aplay -L 2>/dev/null | grep 'PROFILE=a2dp' | head -1 | sed 's/.*DEV=\\([^,]*\\).*/\\1/'", "r");
    if (fp) {
        char buf[64] = {0};
        if (fgets(buf, sizeof(buf), fp)) {
            pclose(fp);
            // 去除换行符
            char* p = strchr(buf, '\n');
            if (p) *p = '\0';
            
            if (strlen(buf) == 17) { // MAC地址格式 XX:XX:XX:XX:XX:XX
                std::string device = "bluealsa:DEV=";
                device += buf;
                device += ",PROFILE=a2dp";
                printf("[Video] Using Bluetooth audio: %s\n", device.c_str());
                return device;
            }
        }
        pclose(fp);
    }
    
    // 默认使用本地声卡
    printf("[Video] Using local audio: default\n");
    return "default";
}

void VideoBridge::play(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    auto& gst = GstLib::get();

    if (!gst.loaded) {
        JS_ThrowInternalError(ctx, "GStreamer not loaded");
        return;
    }

    if (info.Length() < 5) {
        JS_ThrowTypeError(ctx, "Args: path, x, y, w, h");
        return;
    }

    const char* path_cstr = JS_ToCString(ctx, info[0]);
    if (!path_cstr) return;
    std::string path = path_cstr;
    JS_FreeCString(ctx, path_cstr);

    int32_t x, y, w, h;
    JS_ToInt32(ctx, &x, info[1]);
    JS_ToInt32(ctx, &y, info[2]);
    JS_ToInt32(ctx, &w, info[3]);
    JS_ToInt32(ctx, &h, info[4]);

    cleanup();

    // 获取音频输出设备
    std::string audioDevice = getAudioSinkDevice();
    
    char pipe_str[2048];
    
    if (isHttpUrl(path)) {
        snprintf(pipe_str, sizeof(pipe_str),
            "souphttpsrc location=\"%s\" ! qtdemux name=d "
            "d.video_0 ! queue ! h264parse ! mppvideodec rotation=270 ! "
            "kmssink plane-id=75 driver-name=rockchip sync=true force-aspect-ratio=true "
            "render-rectangle=\"<%d,%d,%d,%d>\" "
            "d.audio_0 ! queue ! decodebin ! audioconvert ! audioresample ! alsasink device=%s",
            path.c_str(), x, y, w, h, audioDevice.c_str()
        );
    } else {
        snprintf(pipe_str, sizeof(pipe_str),
            "filesrc location=\"%s\" ! qtdemux name=d "
            "d.video_0 ! queue ! h264parse ! mppvideodec rotation=270 ! "
            "kmssink plane-id=75 driver-name=rockchip sync=true force-aspect-ratio=true "
            "render-rectangle=\"<%d,%d,%d,%d>\" "
            "d.audio_0 ! queue ! decodebin ! audioconvert ! audioresample ! alsasink device=%s",
            path.c_str(), x, y, w, h, audioDevice.c_str()
        );
    }

    printf("[Video] Launching: %s\n", pipe_str);

    GError *err = nullptr;
    pipeline = gst.gst_parse_launch(pipe_str, &err);

    if (err || !pipeline) {
        fprintf(stderr, "[Video] Error: %s\n", err ? (char*)((void**)err)[2] : "Unknown");
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    int ret = gst.gst_element_set_state(pipeline, GST_STATE_PLAYING);
    if (ret == 0) {
        cleanup();
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
    } else {
        info.GetReturnValue().Set(JS_NewBool(ctx, true));
    }
}

void VideoBridge::pause(JQUTIL_NS::JQFunctionInfo &info) {
    if (pipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_PAUSED);
    }
}

void VideoBridge::resume(JQUTIL_NS::JQFunctionInfo &info) {
    if (pipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_PLAYING);
    }
}

void VideoBridge::stop(JQUTIL_NS::JQFunctionInfo &info) {
    cleanup();
}

void VideoBridge::seek(JQUTIL_NS::JQFunctionInfo &info) {
    if (!pipeline || !GstLib::get().loaded) return;
    if (info.Length() < 1) return;

    int32_t pos_ms = 0;
    JS_ToInt32(info.GetContext(), &pos_ms, info[0]);
    long long pos_ns = (long long)pos_ms * GST_MSECOND;

    GstLib::get().gst_element_seek_simple(
        pipeline, 
        GST_FORMAT_TIME, 
        (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_KEY_UNIT), 
        pos_ns
    );
}

void VideoBridge::getInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    long long pos = 0, dur = 0;

    if (pipeline && GstLib::get().loaded) {
        auto& gst = GstLib::get();
        long long val_ns = 0;
        
        if (gst.gst_element_query_position(pipeline, GST_FORMAT_TIME, &val_ns)) {
            pos = val_ns / GST_MSECOND;
        }
        if (gst.gst_element_query_duration(pipeline, GST_FORMAT_TIME, &val_ns)) {
            dur = val_ns / GST_MSECOND;
            last_duration_ms = dur;
        } else {
            dur = last_duration_ms;
        }
    }

    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, dur));
    
    info.GetReturnValue().Set(obj);
}

JSValue VideoBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Video");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new VideoBridge();
    });

    tpl->SetProtoMethod("play", &VideoBridge::play);
    tpl->SetProtoMethod("pause", &VideoBridge::pause);
    tpl->SetProtoMethod("resume", &VideoBridge::resume);
    tpl->SetProtoMethod("stop", &VideoBridge::stop);
    tpl->SetProtoMethod("seek", &VideoBridge::seek);
    tpl->SetProtoMethod("getInfo", &VideoBridge::getInfo);

    return tpl->CallConstructor();
}
#include "jqutil_v2/jqutil.h"
#include "utils/log.h"

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <chrono>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dirent.h>
#include <dlfcn.h>
#include <fstream>
#include <functional>
#include <ctime>
#include <mutex>
#include <sstream>
#include <string>
#include <signal.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <thread>
#include <unistd.h>
#include <vector>

using namespace JQUTIL_NS;

extern "C" {

typedef unsigned long MiniappGType;

struct MiniappGEnumValue {
    int value;
    const char* value_name;
    const char* value_nick;
};

int g_tls_connection_get_protocol_version(void*)
{
    return 0;
}

const char* g_tls_connection_get_ciphersuite_name(void*)
{
    return nullptr;
}

MiniappGType g_tls_protocol_version_get_type()
{
    static MiniappGType cachedType = 0;
    if (cachedType) return cachedType;

    typedef MiniappGType (*RegisterEnumFunc)(const char*, const MiniappGEnumValue*);
    RegisterEnumFunc registerEnum =
        reinterpret_cast<RegisterEnumFunc>(dlsym(RTLD_DEFAULT, "g_enum_register_static"));
    if (!registerEnum) return 0;

    static const MiniappGEnumValue values[] = {
        {0, "G_TLS_PROTOCOL_VERSION_UNKNOWN", "unknown"},
        {1, "G_TLS_PROTOCOL_VERSION_SSL_3_0", "ssl-3-0"},
        {2, "G_TLS_PROTOCOL_VERSION_TLS_1_0", "tls-1-0"},
        {3, "G_TLS_PROTOCOL_VERSION_TLS_1_1", "tls-1-1"},
        {4, "G_TLS_PROTOCOL_VERSION_TLS_1_2", "tls-1-2"},
        {5, "G_TLS_PROTOCOL_VERSION_TLS_1_3", "tls-1-3"},
        {201, "G_TLS_PROTOCOL_VERSION_DTLS_1_0", "dtls-1-0"},
        {202, "G_TLS_PROTOCOL_VERSION_DTLS_1_2", "dtls-1-2"},
        {0, nullptr, nullptr}
    };
    cachedType = registerEnum("GTlsProtocolVersion", values);
    return cachedType;
}

void* g_power_profile_monitor_dup_default()
{
    typedef MiniappGType (*GetObjectTypeFunc)();
    typedef void* (*ObjectNewFunc)(MiniappGType, const char*, ...);

    GetObjectTypeFunc getObjectType =
        reinterpret_cast<GetObjectTypeFunc>(dlsym(RTLD_DEFAULT, "g_object_get_type"));
    ObjectNewFunc objectNew =
        reinterpret_cast<ObjectNewFunc>(dlsym(RTLD_DEFAULT, "g_object_new"));
    if (!getObjectType || !objectNew) return nullptr;
    return objectNew(getObjectType(), nullptr);
}

int g_power_profile_monitor_get_power_saver_enabled(void*)
{
    return 0;
}

struct MiniappGnutlsDatum {
    unsigned char* data;
    unsigned int size;
};

int gnutls_alpn_set_protocols(void* session,
                              const MiniappGnutlsDatum*,
                              unsigned int,
                              unsigned int flags)
{
    typedef int (*SetAlpnFunc)(void*, const MiniappGnutlsDatum*, unsigned int, unsigned int);
    static SetAlpnFunc realSetAlpn =
        reinterpret_cast<SetAlpnFunc>(dlsym(RTLD_NEXT, "gnutls_alpn_set_protocols"));
    if (!realSetAlpn) return 0;

    static unsigned char http11[] = "http/1.1";
    MiniappGnutlsDatum protocol;
    protocol.data = http11;
    protocol.size = 8;
    return realSetAlpn(session, &protocol, 1, flags);
}

}

namespace webui {
namespace {

const char* kTag = "miniapp-browser";
const char* kRoot = "/userdisk/chroot/rootfs/debian-12-arm64";
const char* kPrivateRoot = "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi";
const char* kPrivateLib = "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib";
const char* kIcuData =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/libicudata.so.72";
const char* kIcuUc =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/libicuuc.so.72";
const char* kIcuI18n =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/libicui18n.so.72";
const char* kWpeCore =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/libwpe-1.0.so.1";
const char* kWpeBackend =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/libWPEBackend-fdo-1.0.so.1";
const char* kWebKit =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/libWPEWebKit-1.1.so.0";
const char* kPrivateLibexec =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/libexec/wpe-webkit-1.1";
const char* kWrappedLibexec = "/tmp/wpe-hostabi-libexec";
const char* kInjectedBundle =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/wpe-webkit-1.1/injected-bundle";
const char* kPrivateShare =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/share";
const char* kPrivateDri =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/dri";
const char* kEglVendorDir =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/share/glvnd/egl_vendor.d";
const char* kEglVendorFile =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/share/glvnd/egl_vendor.d/50_mesa_hostabi.json";
const char* kFontConfigPath =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/etc/fonts";
const char* kFontConfigFile =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/etc/fonts/fonts.conf";
const char* kGioModuleDir =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/gio/modules";
const char* kPrivateGioModuleDir =
    "/userdisk/chroot/rootfs/debian-12-arm64/opt/wpe-hostabi/lib/gio/modules";
const char* kCaCertFile =
    "/userdisk/chroot/rootfs/debian-12-arm64/etc/ssl/certs/ca-certificates.crt";
const char* kCaCertDir =
    "/userdisk/chroot/rootfs/debian-12-arm64/etc/ssl/certs";
const char* kDefaultUrl = "https://m.baidu.com/";
const char* kGstPluginPath = "/usr/lib/gstreamer-1.0";
const char* kGstPluginScanner = "/usr/libexec/gstreamer-1.0/gst-plugin-scanner";
const char* kGstRegistry = "/tmp/gstreamer-1.0/registry-miniapp-browser.bin";
const int kFrameSampleStepX = 8;
const int kFrameSampleStepY = 4;
const int kStableFrameSettleFrames = 2;
const int kInitialFrameBurst = 45;
const int kLoadFrameBurst = 45;
const int kInteractionFrameBurst = 30;
const int kScrollFrameBurst = 8;
const uint32_t kFrameCacheMinIntervalMs = 250;
const uint32_t kSurfaceHeartbeatTicks = 30;

#ifndef RTLD_NOLOAD
#define RTLD_NOLOAD 0x00004
#endif

typedef int gboolean;
typedef unsigned int guint;
typedef unsigned long gulong;
typedef void* gpointer;
typedef int (*GSourceFunc)(gpointer);
typedef void (*GAsyncReadyCallback)(void*, void*, gpointer);

struct MiniappGError {
    guint domain;
    int code;
    char* message;
};

struct WpeViewBackendExportableFdoClient {
    void (*export_buffer_resource)(void*, void*);
    void (*export_dmabuf_resource)(void*, void*);
    void (*export_shm_buffer)(void*, void*);
    void (*_wpe_reserved0)(void);
    void (*_wpe_reserved1)(void);
};

enum WpeInputPointerEventType {
    wpe_input_pointer_event_type_null = 0,
    wpe_input_pointer_event_type_motion = 1,
    wpe_input_pointer_event_type_button = 2
};

struct WpeInputPointerEvent {
    WpeInputPointerEventType type;
    uint32_t time;
    int x;
    int y;
    uint32_t button;
    uint32_t state;
    uint32_t modifiers;
};

enum WpeInputAxisEventType {
    wpe_input_axis_event_type_null = 0,
    wpe_input_axis_event_type_motion = 1,
    wpe_input_axis_event_type_motion_smooth = 2,
    wpe_input_axis_event_type_mask_2d = 1 << 16
};

struct WpeInputAxisEvent {
    WpeInputAxisEventType type;
    uint32_t time;
    int x;
    int y;
    uint32_t axis;
    int32_t value;
    uint32_t modifiers;
};

struct WpeInputAxis2dEvent {
    WpeInputAxisEvent base;
    double x_axis;
    double y_axis;
};

enum WpeInputTouchEventType {
    wpe_input_touch_event_type_null = 0,
    wpe_input_touch_event_type_down = 1,
    wpe_input_touch_event_type_motion = 2,
    wpe_input_touch_event_type_up = 3
};

struct WpeInputTouchEventRaw {
    WpeInputTouchEventType type;
    uint32_t time;
    int id;
    int32_t x;
    int32_t y;
};

struct WpeInputTouchEvent {
    const WpeInputTouchEventRaw* touchpoints;
    uint64_t touchpoints_length;
    WpeInputTouchEventType type;
    int32_t id;
    uint32_t time;
    uint32_t modifiers;
};

enum WpeViewActivityState {
    wpe_view_activity_state_visible = 1 << 0,
    wpe_view_activity_state_focused = 1 << 1,
    wpe_view_activity_state_in_window = 1 << 2
};

enum WpeInputPointerModifier {
    wpe_input_pointer_modifier_button1 = 1 << 20
};

enum WebKitLoadEvent {
    WEBKIT_LOAD_STARTED = 0,
    WEBKIT_LOAD_REDIRECTED = 1,
    WEBKIT_LOAD_COMMITTED = 2,
    WEBKIT_LOAD_FINISHED = 3
};

struct WpeRuntimeSymbols {
    bool resolved = false;

    bool (*wpe_loader_init)(const char*) = nullptr;
    bool (*wpe_fdo_initialize_shm)() = nullptr;
    void* (*wpe_view_backend_exportable_fdo_create)(const WpeViewBackendExportableFdoClient*, void*, uint32_t, uint32_t) = nullptr;
    void (*wpe_view_backend_exportable_fdo_destroy)(void*) = nullptr;
    void* (*wpe_view_backend_exportable_fdo_get_view_backend)(void*) = nullptr;
    void (*wpe_view_backend_exportable_fdo_dispatch_frame_complete)(void*) = nullptr;
    void (*wpe_view_backend_exportable_fdo_dispatch_release_shm_exported_buffer)(void*, void*) = nullptr;
    void (*wpe_view_backend_dispatch_set_size)(void*, uint32_t, uint32_t) = nullptr;
    void (*wpe_view_backend_dispatch_set_device_scale_factor)(void*, float) = nullptr;
    void (*wpe_view_backend_add_activity_state)(void*, uint32_t) = nullptr;
    void (*wpe_view_backend_dispatch_pointer_event)(void*, WpeInputPointerEvent*) = nullptr;
    void (*wpe_view_backend_dispatch_axis_event)(void*, WpeInputAxisEvent*) = nullptr;
    void (*wpe_view_backend_dispatch_touch_event)(void*, WpeInputTouchEvent*) = nullptr;

    void* (*webkit_web_context_get_default)() = nullptr;
    void (*webkit_web_context_set_sandbox_enabled)(void*, gboolean) = nullptr;
    void (*webkit_web_context_set_preferred_languages)(void*, const char* const*) = nullptr;
    void (*webkit_web_context_set_tls_errors_policy)(void*, int) = nullptr;
    void* (*webkit_web_view_backend_new)(void*, void (*)(void*), void*) = nullptr;
    void* (*webkit_web_view_new)(void*) = nullptr;
    void* (*webkit_web_view_new_with_context)(void*, void*) = nullptr;
    void* (*webkit_web_view_new_with_settings)(void*, void*) = nullptr;
    void (*webkit_web_view_load_uri)(void*, const char*) = nullptr;
    void (*webkit_web_view_load_html)(void*, const char*, const char*) = nullptr;
    void (*webkit_web_view_set_zoom_level)(void*, double) = nullptr;
    void* (*webkit_web_view_get_settings)(void*) = nullptr;
    const char* (*webkit_web_view_get_uri)(void*) = nullptr;
    const char* (*webkit_web_view_get_title)(void*) = nullptr;
    double (*webkit_web_view_get_estimated_load_progress)(void*) = nullptr;
    void (*webkit_policy_decision_ignore)(void*) = nullptr;
    void* (*webkit_navigation_policy_decision_get_navigation_action)(void*) = nullptr;
    void* (*webkit_navigation_action_get_request)(void*) = nullptr;
    const char* (*webkit_uri_request_get_uri)(void*) = nullptr;
    void (*webkit_web_view_reload)(void*) = nullptr;
    void (*webkit_web_view_stop_loading)(void*) = nullptr;
    void (*webkit_web_view_go_back)(void*) = nullptr;
    void (*webkit_web_view_go_forward)(void*) = nullptr;
    gboolean (*webkit_web_view_can_go_back)(void*) = nullptr;
    gboolean (*webkit_web_view_can_go_forward)(void*) = nullptr;
    void (*webkit_web_view_execute_editing_command_with_argument)(void*, const char*, const char*) = nullptr;
    void (*webkit_web_view_run_javascript)(void*, const char*, void*, GAsyncReadyCallback, gpointer) = nullptr;
    void* (*webkit_web_view_run_javascript_finish)(void*, void*, MiniappGError**) = nullptr;
    void* (*webkit_javascript_result_get_js_value)(void*) = nullptr;
    void (*webkit_javascript_result_unref)(void*) = nullptr;
    char* (*jsc_value_to_string)(void*) = nullptr;
    gboolean (*webkit_hit_test_result_context_is_editable)(void*) = nullptr;
    void* (*webkit_settings_new)() = nullptr;
    void (*webkit_settings_set_user_agent)(void*, const char*) = nullptr;
    void (*webkit_settings_set_enable_webgl)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_accelerated_2d_canvas)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_media)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_mediasource)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_media_stream)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_media_capabilities)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_webaudio)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_encrypted_media)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_smooth_scrolling)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_page_cache)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_offline_web_application_cache)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_enable_hyperlink_auditing)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_media_playback_allows_inline)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_media_playback_requires_user_gesture)(void*, gboolean) = nullptr;
    void (*webkit_settings_set_media_content_types_requiring_hardware_support)(void*, const char*) = nullptr;

    void* (*g_main_context_new)() = nullptr;
    void (*g_main_context_unref)(void*) = nullptr;
    void (*g_main_context_push_thread_default)(void*) = nullptr;
    void (*g_main_context_pop_thread_default)(void*) = nullptr;
    void* (*g_main_loop_new)(void*, gboolean) = nullptr;
    void (*g_main_loop_run)(void*) = nullptr;
    void (*g_main_loop_quit)(void*) = nullptr;
    void (*g_main_loop_unref)(void*) = nullptr;
    void (*g_main_context_invoke)(void*, GSourceFunc, void*) = nullptr;
    void* (*g_main_context_default)() = nullptr;
    gboolean (*g_main_context_iteration)(void*, gboolean) = nullptr;
    gboolean (*g_main_context_pending)(void*) = nullptr;
    void* (*g_timeout_source_new)(guint) = nullptr;
    void (*g_source_set_callback)(void*, GSourceFunc, void*, void (*)(void*)) = nullptr;
    void (*g_source_set_priority)(void*, int) = nullptr;
    guint (*g_source_attach)(void*, void*) = nullptr;
    void (*g_source_destroy)(void*) = nullptr;
    void (*g_source_unref)(void*) = nullptr;
    gulong (*g_signal_connect_data)(void*, const char*, void*, void*, void (*)(void*, void*), int) = nullptr;
    void (*g_object_unref)(void*) = nullptr;
    void (*g_free)(void*) = nullptr;
    void (*g_error_free)(MiniappGError*) = nullptr;

    void* (*wpe_fdo_shm_exported_buffer_get_shm_buffer)(void*) = nullptr;
    void (*wl_shm_buffer_begin_access)(void*) = nullptr;
    void (*wl_shm_buffer_end_access)(void*) = nullptr;
    void* (*wl_shm_buffer_get_data)(void*) = nullptr;
    int32_t (*wl_shm_buffer_get_stride)(void*) = nullptr;
    int32_t (*wl_shm_buffer_get_width)(void*) = nullptr;
    int32_t (*wl_shm_buffer_get_height)(void*) = nullptr;
    uint32_t (*wl_shm_buffer_get_format)(void*) = nullptr;
};

std::string dlopenError();
void appendProbeLog(const std::string& line);

bool startsWith(const std::string& value, const char* prefix)
{
    return value.compare(0, strlen(prefix), prefix) == 0;
}

bool isAllowedNavigationUri(const std::string& uri)
{
    size_t colon = uri.find(':');
    if (colon == std::string::npos) return true;

    std::string scheme = uri.substr(0, colon);
    std::transform(scheme.begin(), scheme.end(), scheme.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return scheme == "http" || scheme == "https" || scheme == "about" ||
           scheme == "data" || scheme == "file" || scheme == "blob" ||
           scheme == "javascript";
}

bool shouldRememberNavigationUri(const std::string& uri)
{
    size_t colon = uri.find(':');
    if (colon == std::string::npos) return true;

    std::string scheme = uri.substr(0, colon);
    std::transform(scheme.begin(), scheme.end(), scheme.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return scheme == "http" || scheme == "https" || scheme == "about" ||
           scheme == "data" || scheme == "file";
}

int hexValue(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

std::string percentDecode(const std::string& encoded)
{
    std::string decoded;
    decoded.reserve(encoded.size());
    for (size_t i = 0; i < encoded.size(); ++i) {
        if (encoded[i] == '%' && i + 2 < encoded.size()) {
            int hi = hexValue(encoded[i + 1]);
            int lo = hexValue(encoded[i + 2]);
            if (hi >= 0 && lo >= 0) {
                decoded.push_back(static_cast<char>((hi << 4) | lo));
                i += 2;
                continue;
            }
        }
        decoded.push_back(encoded[i] == '+' ? ' ' : encoded[i]);
    }
    return decoded;
}

template<typename T>
bool resolveRequired(T& target, const char* name, std::string* error)
{
    dlerror();
    target = reinterpret_cast<T>(dlsym(RTLD_DEFAULT, name));
    if (!target) {
        if (error) *error = std::string("missing runtime symbol ") + name + ": " + dlopenError();
        return false;
    }
    return true;
}

template<typename T>
void resolveOptional(T& target, const char* name)
{
    dlerror();
    target = reinterpret_cast<T>(dlsym(RTLD_DEFAULT, name));
}

int clampInt(int value, int low, int high)
{
    if (value < low) return low;
    if (value > high) return high;
    return value;
}

std::string jsonEscape(const std::string& value)
{
    std::string out;
    out.reserve(value.size() + 16);
    for (char ch: value) {
        switch (ch) {
        case '\\': out += "\\\\"; break;
        case '"': out += "\\\""; break;
        case '\n': out += "\\n"; break;
        case '\r': out += "\\r"; break;
        case '\t': out += "\\t"; break;
        default:
            if (static_cast<unsigned char>(ch) < 0x20) {
                char buf[8];
                snprintf(buf, sizeof(buf), "\\u%04x", ch);
                out += buf;
            } else {
                out += ch;
            }
        }
    }
    return out;
}

std::string statePayload(const std::string& state,
                         const std::string& detail,
                         const std::string& url,
                         const std::string& title,
                         double progress,
                         uint32_t frame,
                         const std::string& profile)
{
    char progressBuf[32];
    snprintf(progressBuf, sizeof(progressBuf), "%.3f", progress);
    return std::string("{\"state\":\"") + jsonEscape(state) +
        "\",\"detail\":\"" + jsonEscape(detail) +
        "\",\"url\":\"" + jsonEscape(url) +
        "\",\"title\":\"" + jsonEscape(title) +
        "\",\"progress\":" + progressBuf +
        ",\"frame\":" + std::to_string(frame) +
        ",\"profile\":\"" + jsonEscape(profile) + "\"}";
}

bool fileContains(const std::string& path, const std::string& needle)
{
    std::ifstream in(path.c_str(), std::ios::binary);
    if (!in) return false;

    std::string data;
    char buffer[4096];
    while (in.read(buffer, sizeof(buffer)) || in.gcount() > 0) {
        data.append(buffer, static_cast<size_t>(in.gcount()));
        if (data.find(needle) != std::string::npos) return true;
        if (data.size() > needle.size() + sizeof(buffer)) {
            data.erase(0, data.size() - needle.size());
        }
    }
    return false;
}

bool shouldScanAbi(const std::string& path)
{
    return path.find(".so") != std::string::npos;
}

bool scanFileForAny(const std::string& path, const std::vector<std::string>& needles, std::string* found)
{
    std::ifstream in(path.c_str(), std::ios::binary);
    if (!in) return false;

    std::string data;
    char buffer[8192];
    size_t maxNeedle = 0;
    for (const std::string& needle: needles) {
        maxNeedle = std::max(maxNeedle, needle.size());
    }

    while (in.read(buffer, sizeof(buffer)) || in.gcount() > 0) {
        data.append(buffer, static_cast<size_t>(in.gcount()));
        for (const std::string& needle: needles) {
            if (data.find(needle) != std::string::npos) {
                if (found) *found = needle;
                return true;
            }
        }
        if (data.size() > maxNeedle + sizeof(buffer)) {
            data.erase(0, data.size() - maxNeedle);
        }
    }
    return false;
}

std::vector<std::string> forbiddenAbiTokens()
{
    std::vector<std::string> tokens;
    for (int minor = 30; minor <= 60; ++minor) {
        tokens.push_back(std::string("GLIBCXX_3.4.") + std::to_string(minor));
    }
    for (int minor = 37; minor <= 80; ++minor) {
        tokens.push_back(std::string("GLIBC_2.") + std::to_string(minor));
    }
    return tokens;
}

bool scanDirectoryForForbiddenAbi(const std::string& dir, std::string* offendingPath, std::string* offendingToken)
{
    DIR* dp = opendir(dir.c_str());
    if (!dp) return false;

    const std::vector<std::string> tokens = forbiddenAbiTokens();
    struct dirent* entry = nullptr;
    while ((entry = readdir(dp)) != nullptr) {
        std::string name = entry->d_name;
        if (name == "." || name == "..") continue;
        std::string path = dir + "/" + name;

        struct stat st;
        if (stat(path.c_str(), &st) != 0) continue;
        if (S_ISDIR(st.st_mode)) {
            if (scanDirectoryForForbiddenAbi(path, offendingPath, offendingToken)) {
                closedir(dp);
                return true;
            }
            continue;
        }

        if (!S_ISREG(st.st_mode) || !shouldScanAbi(path)) continue;
        std::string found;
        if (scanFileForAny(path, tokens, &found)) {
            if (offendingPath) *offendingPath = path;
            if (offendingToken) *offendingToken = found;
            closedir(dp);
            return true;
        }
    }

    closedir(dp);
    return false;
}

bool fileExists(const char* path);

std::vector<std::string> listSharedObjects(const std::string& dir)
{
    std::vector<std::string> paths;
    DIR* dp = opendir(dir.c_str());
    if (!dp) return paths;

    struct dirent* entry = nullptr;
    while ((entry = readdir(dp)) != nullptr) {
        std::string name = entry->d_name;
        if (name == "." || name == ".." || name.find(".so") == std::string::npos) continue;
        std::string path = dir + "/" + name;
        struct stat st;
        if (stat(path.c_str(), &st) == 0 && S_ISREG(st.st_mode)) {
            paths.push_back(path);
        }
    }
    closedir(dp);
    std::sort(paths.begin(), paths.end());
    paths.erase(std::unique(paths.begin(), paths.end()), paths.end());
    return paths;
}

std::string findMappedLibrary(const std::string& needle)
{
    std::ifstream maps("/proc/self/maps");
    std::string line;
    while (std::getline(maps, line)) {
        size_t pos = line.find('/');
        if (pos == std::string::npos) continue;
        std::string path = line.substr(pos);
        if (path.find(needle) != std::string::npos) return path;
    }
    return "";
}

std::string currentSharedObjectPath()
{
    Dl_info info;
    memset(&info, 0, sizeof(info));
    if (dladdr(reinterpret_cast<void*>(&currentSharedObjectPath), &info) &&
        info.dli_fname && info.dli_fname[0]) {
        return info.dli_fname;
    }
    return "";
}

bool promoteOwnCompatSymbols(std::string* error)
{
    std::string self = currentSharedObjectPath();
    if (self.empty()) self = findMappedLibrary("libjsapi_bridge");
    if (self.empty()) self = findMappedLibrary("libjsapi_browser");
    if (self.empty()) {
        if (error) *error = "cannot find current jsapi shared object for compat symbol promotion";
        return false;
    }

    dlerror();
    void* handle = dlopen(self.c_str(), RTLD_NOW | RTLD_GLOBAL | RTLD_NOLOAD);
    if (!handle) {
        dlerror();
        handle = dlopen(self.c_str(), RTLD_NOW | RTLD_GLOBAL);
    }
    if (!handle) {
        if (error) *error = std::string("cannot promote JSAPI compat symbols: ") + dlopenError();
        return false;
    }

    dlerror();
    bool ok = dlsym(RTLD_DEFAULT, "g_tls_connection_get_protocol_version") &&
              dlsym(RTLD_DEFAULT, "g_tls_connection_get_ciphersuite_name") &&
              dlsym(RTLD_DEFAULT, "g_tls_protocol_version_get_type") &&
              dlsym(RTLD_DEFAULT, "g_power_profile_monitor_dup_default") &&
              dlsym(RTLD_DEFAULT, "g_power_profile_monitor_get_power_saver_enabled");
    appendProbeLog(std::string(kTag) + " compat symbol promotion " +
                   (ok ? "ok " : "failed ") + self);
    if (!ok && error) {
        *error = "GIO compat symbols are still not visible after JSAPI promotion";
    }
    return ok;
}

bool fileExists(const char* path)
{
    return access(path, R_OK) == 0;
}

bool directoryExists(const char* path)
{
    struct stat st;
    return stat(path, &st) == 0 && S_ISDIR(st.st_mode);
}

void appendProbeLog(const std::string& line)
{
    FILE* fp = fopen("/tmp/miniapp-browser.log", "a");
    if (!fp) return;
    time_t now = time(nullptr);
    fprintf(fp, "%ld %s\n", static_cast<long>(now), line.c_str());
    fclose(fp);
}

std::string dlopenError()
{
    const char* err = dlerror();
    return err ? err : "unknown dlopen error";
}

uint32_t monotonicTimeMs()
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return static_cast<uint32_t>((static_cast<uint64_t>(ts.tv_sec) * 1000ULL) +
                                 (static_cast<uint64_t>(ts.tv_nsec) / 1000000ULL));
}

bool isNumericName(const std::string& value)
{
    if (value.empty()) return false;
    for (char ch: value) {
        if (!std::isdigit(static_cast<unsigned char>(ch))) return false;
    }
    return true;
}

std::string readProcessFile(const std::string& path, bool firstLineOnly)
{
    std::ifstream in(path.c_str(), std::ios::binary);
    if (!in) return "";
    if (firstLineOnly) {
        std::string line;
        std::getline(in, line);
        return line;
    }
    return std::string((std::istreambuf_iterator<char>(in)),
                       std::istreambuf_iterator<char>());
}

const std::vector<std::string>& browserChildProcessNeedles()
{
    static const std::vector<std::string> needles = {
        "WPEWebProcess",
        "WPENetworkProcess",
        "wpe-webkit-1.1/WPEWebProcess",
        "wpe-webkit-1.1/WPENetworkProcess",
        "/tmp/wpe-hostabi-libexec/WPEWebProcess",
        "/tmp/wpe-hostabi-libexec/WPENetworkProcess"
    };
    return needles;
}

std::vector<pid_t> findBrowserChildProcesses()
{
    std::vector<pid_t> pids;
    DIR* dp = opendir("/proc");
    if (!dp) return pids;

    const pid_t selfPid = getpid();
    struct dirent* entry = nullptr;
    while ((entry = readdir(dp)) != nullptr) {
        std::string name = entry->d_name;
        if (!isNumericName(name)) continue;

        pid_t pid = static_cast<pid_t>(strtol(name.c_str(), nullptr, 10));
        if (pid <= 1 || pid == selfPid) continue;

        const std::string procDir = std::string("/proc/") + name;
        std::string comm = readProcessFile(procDir + "/comm", true);
        std::string cmdline = readProcessFile(procDir + "/cmdline", false);
        std::replace(cmdline.begin(), cmdline.end(), '\0', ' ');
        const std::string haystack = comm + " " + cmdline;

        for (const std::string& needle: browserChildProcessNeedles()) {
            if (haystack.find(needle) != std::string::npos) {
                pids.push_back(pid);
                break;
            }
        }
    }

    closedir(dp);
    std::sort(pids.begin(), pids.end());
    pids.erase(std::unique(pids.begin(), pids.end()), pids.end());
    return pids;
}

void terminateBrowserChildProcesses(const char* reason)
{
    std::vector<pid_t> firstPass = findBrowserChildProcesses();
    if (firstPass.empty()) {
        appendProbeLog(std::string(kTag) + " child_cleanup none reason=" + reason);
        return;
    }

    appendProbeLog(std::string(kTag) + " child_cleanup begin reason=" + reason +
                   " count=" + std::to_string(firstPass.size()));

    // Aggressive: SIGKILL immediately (no SIGTERM wait). WPE child
    // processes handle sudden death gracefully — WebKit will respawn
    // them on next navigation. Then retry up to 3 times in case the
    // WebContext's process pool re-spawns a network process.
    int totalKilled = 0;
    for (int attempt = 0; attempt < 3; ++attempt) {
        std::vector<pid_t> pids = findBrowserChildProcesses();
        if (pids.empty()) break;

        for (pid_t pid : pids) {
            kill(pid, SIGKILL);
            ++totalKilled;
        }
        usleep(200 * 1000);  // 200 ms — let the kernel reap the processes
    }

    std::vector<pid_t> remaining = findBrowserChildProcesses();
    if (!remaining.empty()) {
        appendProbeLog(std::string(kTag) + " child_cleanup stubborn reason=" + reason +
                       " remaining=" + std::to_string(remaining.size()) +
                       " totalKilled=" + std::to_string(totalKilled));
    } else {
        appendProbeLog(std::string(kTag) + " child_cleanup done reason=" + reason +
                       " totalKilled=" + std::to_string(totalKilled));
    }
}

}  // namespace

class JSBrowserPlayer: public JQBaseObject {
public:
    JSBrowserPlayer()
        : _width(0),
          _height(0),
          _buffer(nullptr),
          _bufferSize(0),
          _frameIntervalMs(33),
          _running(false),
          _paused(false),
          _stopThread(false),
          _loadGeneration(0),
          _loadCompleted(false),
          _abiChecked(false),
          _abiOk(false),
          _rendererReady(false),
          _frameCounter(0),
          _lastEditableHitMs(0)
    {
        _viewportProfile = "mobile";
        _progress = 0.0;
        _lastGoodUrl = kDefaultUrl;
        _lastFrameChecksum = 0;
        _lastFrameWidth = 0;
        _lastFrameHeight = 0;
        _sameFrameStreak = 0;
        _hasFrameSample = false;
        _lastFrameCacheWidth = 0;
        _lastFrameCacheHeight = 0;
        _lastFrameCacheChecksum = 0;
        _lastFrameCacheNonWhiteSamples = 0;
        _lastFrameCacheAtMs = 0;
    }

    ~JSBrowserPlayer()
    {
        stopWorker();
        terminateBrowserChildProcesses("destructor");
    }

    // Called by the framework when the JS value is finalized (JS context
    // destroyed). The mini-app runtime kills the page without calling our
    // lifecycle hooks (onUnload / beforeDestroy), so this is the ONLY
    // reliable signal that the user exited. Kill child processes here so
    // they don't stay alive as orphans across a suspend.
    void OnGCCollect() override
    {
        appendProbeLog(std::string(kTag) + " OnGCCollect running=" +
                       (_running.load() ? "1" : "0") +
                       " paused=" + (_paused.load() ? "1" : "0"));
        if (_running.load()) {
            // The mini-app runtime kills pages without calling onUnload /
            // beforeDestroy. This GC finalizer is the ONLY reliable signal
            // that the JS context is gone. Do a soft cleanup immediately,
            // then schedule a deep teardown after a grace period.
            pauseRendering();
            postWebTask([this]() {
                if (_webView && _wpe.webkit_web_view_stop_loading) {
                    _wpe.webkit_web_view_stop_loading(_webView);
                }
                if (_webView && _wpe.webkit_web_view_load_uri) {
                    _wpe.webkit_web_view_load_uri(_webView, "about:blank");
                }
            });
            // Schedule deep cleanup: if the browser is not re-opened within
            // 5 seconds, tear down the worker thread + WebView to release
            // virtual memory and reduce thread count. The singleton stays
            // alive (dlopen'd libs stay mapped), but the WebKit per-view
            // state and the worker thread are freed.
            _needsDeepCleanup.store(true);
            _deepCleanupScheduledMs = monotonicTimeMs();
            appendProbeLog(std::string(kTag) + " OnGCCollect deep cleanup scheduled");
        }
    }

    // Called from the singleton creator when the previous JS context is gone
    // and we want to clear leftover state before re-attaching to a new ctx.
    // Cannot call into JS land, must not emit signals. Soft path only — see
    // the comment in shutdown() for why hard teardown is unsafe here.
    void forceShutdownForRebuild()
    {
        appendProbeLog(std::string(kTag) + " forceShutdownForRebuild enter running=" +
                       (_running.load() ? "1" : "0"));
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _buffer = nullptr;
            _bufferSize = 0;
            _hasFrameSample = false;
            _sameFrameStreak = 0;
            _lastFrameChecksum = 0;
            _lastFrameWidth = 0;
            _lastFrameHeight = 0;
            _lastFrameCache.clear();
            _lastFrameCacheWidth = 0;
            _lastFrameCacheHeight = 0;
            _lastFrameCacheChecksum = 0;
            _lastFrameCacheNonWhiteSamples = 0;
            _lastFrameCacheAtMs = 0;
        }
        pauseRendering();
        postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_stop_loading) {
                _wpe.webkit_web_view_stop_loading(_webView);
            }
            if (_webView && _wpe.webkit_web_view_load_uri) {
                _wpe.webkit_web_view_load_uri(_webView, "about:blank");
            }
        });
        terminateBrowserChildProcesses("force_rebuild");
        appendProbeLog(std::string(kTag) + " forceShutdownForRebuild done");
    }

    JQSignal<> onDrawFrame;
    JQSignal<std::string> onStateChanged;
    JQSignal<std::string> onError;

    void setVideoInfo(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        if (info.Length() < 2 || !JS_IsNumber(info[0]) || !JS_IsNumber(info[1])) {
            info.GetReturnValue().ThrowTypeError("setVideoInfo(width, height) expects two numbers");
            return;
        }

        int32_t width = JQNumber(ctx, info[0]).getInt32();
        int32_t height = JQNumber(ctx, info[1]).getInt32();
        if (width <= 0 || height <= 0) {
            info.GetReturnValue().ThrowRangeError("width and height must be positive");
            return;
        }

        std::lock_guard<std::mutex> lock(_mutex);
        _width = width;
        _height = height;
        LOGI("%s setVideoInfo %dx%d", kTag, _width, _height);
        appendProbeLog(std::string(kTag) + " setVideoInfo " + std::to_string(_width) + "x" + std::to_string(_height));
        info.GetReturnValue().Set(true);
    }

    void setImageDataBuffer(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        bindSignalsToCurrentLooper();
        if (info.Length() < 1 || !JQ_IsABOrABView(ctx, info[0])) {
            info.GetReturnValue().ThrowTypeError("setImageDataBuffer(buffer) expects ArrayBuffer");
            return;
        }

        JQArrayBufferView view(ctx, info[0]);
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _buffer = view.Data();
            _bufferSize = view.ByteLength();
            _hasFrameSample = false;
            _sameFrameStreak = 0;
            _lastFrameChecksum = 0;
            _lastFrameWidth = 0;
            _lastFrameHeight = 0;
            // Drop any cached frame so a freshly mounted canvas starts blank.
            // Replaying old frames here caused "ghost previous page" on re-entry.
            _lastFrameCache.clear();
            _lastFrameCacheWidth = 0;
            _lastFrameCacheHeight = 0;
            _lastFrameCacheChecksum = 0;
            _lastFrameCacheNonWhiteSamples = 0;
            _lastFrameCacheAtMs = 0;
        }
        requestFrameBurst(kInitialFrameBurst);
        LOGI("%s setImageDataBuffer %zu bytes", kTag, _bufferSize);
        appendProbeLog(std::string(kTag) + " setImageDataBuffer " +
                       std::to_string(_bufferSize) + " bytes reset_frame_sample cache_cleared");
        info.GetReturnValue().Set(static_cast<uint32_t>(_bufferSize));
    }

    void setFrameInterval(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        if (info.Length() < 1 || !JS_IsNumber(info[0])) {
            info.GetReturnValue().ThrowTypeError("setFrameInterval(ms) expects number");
            return;
        }
        int32_t ms = JQNumber(ctx, info[0]).getInt32();
        ms = clampInt(ms, 5, 1000);
        _frameIntervalMs.store(ms);
        info.GetReturnValue().Set(ms);
    }

    void setViewportProfile(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        if (info.Length() < 1 || !JS_IsString(info[0])) {
            info.GetReturnValue().ThrowTypeError("setViewportProfile(profile) expects string");
            return;
        }
        JQString profileValue(ctx, info[0]);
        std::string profile = profileValue.getString();
        if (profile != "mobile" && profile != "desktopFit") {
            info.GetReturnValue().ThrowRangeError("profile must be mobile or desktopFit");
            return;
        }

        {
            std::lock_guard<std::mutex> lock(_mutex);
            _viewportProfile = profile;
        }
        postWebTask([this]() {
            applyCurrentViewportProfile();
            requestFrameBurst(kInteractionFrameBurst);
        });
        publishState("profile_changed", profile);
        info.GetReturnValue().Set(true);
    }

    void start(JQFunctionInfo& info)
    {
        bindSignalsToCurrentLooper();
        {
            std::lock_guard<std::mutex> lock(_mutex);
            if (_width <= 0 || _height <= 0 || !_buffer ||
                _bufferSize < static_cast<size_t>(_width) * static_cast<size_t>(_height) * 4) {
                info.GetReturnValue().ThrowInternalError("browser frame buffer is not ready");
                return;
            }
        }

        info.GetReturnValue().Set(startWorker());
    }

    void stop(JQFunctionInfo& info)
    {
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _buffer = nullptr;
            _bufferSize = 0;
            _hasFrameSample = false;
            _sameFrameStreak = 0;
            _lastFrameChecksum = 0;
            _lastFrameWidth = 0;
            _lastFrameHeight = 0;
        }
        _paused.store(true);
        _framePending.store(false);
        _frameBurstBudget.store(0);
        publishState("surface_detached", "renderer kept alive");
        info.GetReturnValue().Set(true);
    }

    void shutdown(JQFunctionInfo& info)
    {
        appendProbeLog(std::string(kTag) + " shutdown enter running=" +
                       (_running.load() ? "1" : "0") +
                       " paused=" + (_paused.load() ? "1" : "0") +
                       " rendererReady=" + (_rendererReady.load() ? "1" : "0"));
        // Soft shutdown only. Hard teardown (stopWorker -> quit main loop ->
        // unref webView) crashes the device on the *second* mount, because
        // WebKit's default WebContext + default GMainContext are process
        // singletons that we cannot re-initialize within one process. So we
        // keep the renderer thread + webView alive and just park them on
        // about:blank.
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _buffer = nullptr;
            _bufferSize = 0;
            _hasFrameSample = false;
            _sameFrameStreak = 0;
            _lastFrameChecksum = 0;
            _lastFrameWidth = 0;
            _lastFrameHeight = 0;
            _lastFrameCache.clear();
            _lastFrameCacheWidth = 0;
            _lastFrameCacheHeight = 0;
            _lastFrameCacheChecksum = 0;
            _lastFrameCacheNonWhiteSamples = 0;
            _lastFrameCacheAtMs = 0;
        }
        pauseRendering();
        // Park the webView so the next mount does not see the previous page.
        postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_stop_loading) {
                _wpe.webkit_web_view_stop_loading(_webView);
            }
            if (_webView && _wpe.webkit_web_view_load_uri) {
                _wpe.webkit_web_view_load_uri(_webView, "about:blank");
            }
            // WebKit's process pool may auto-respawn the network process
            // after pauseRendering() killed it above. Schedule a delayed
            // re-check so we don't leave orphan processes across a suspend.
            std::thread([](JSBrowserPlayer* self) {
                usleep(3000 * 1000);
                terminateBrowserChildProcesses("shutdown_delayed");
            }, this).detach();
        });
        appendProbeLog(std::string(kTag) + " shutdown soft (worker kept alive)");
        publishState("shutdown", "renderer paused, parked on about:blank");
        info.GetReturnValue().Set(true);
    }

    // Hard "we are leaving the browser page for real" cleanup. Park the
    // webView on about:blank like shutdown(), then kill the WPE child
    // processes (WPEWebProcess / WPENetworkProcess) so they do not stay
    // running in the background. WebKit auto-respawns them on the next
    // load_uri, so this is safe to invoke from page unload paths.
    //
    // The motivation is power management: on this firmware, leaving the
    // WPEWebProcess alive after the user has left the browser and then
    // suspending (power button) deadlocks the device. Killing the child
    // before suspend avoids that path entirely.
    void terminateChildren(JQFunctionInfo& info)
    {
        appendProbeLog(std::string(kTag) + " terminateChildren enter running=" +
                       (_running.load() ? "1" : "0") +
                       " paused=" + (_paused.load() ? "1" : "0"));
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _buffer = nullptr;
            _bufferSize = 0;
            _hasFrameSample = false;
            _sameFrameStreak = 0;
            _lastFrameChecksum = 0;
            _lastFrameWidth = 0;
            _lastFrameHeight = 0;
            _lastFrameCache.clear();
            _lastFrameCacheWidth = 0;
            _lastFrameCacheHeight = 0;
            _lastFrameCacheChecksum = 0;
            _lastFrameCacheNonWhiteSamples = 0;
            _lastFrameCacheAtMs = 0;
        }
        pauseRendering();
        postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_stop_loading) {
                _wpe.webkit_web_view_stop_loading(_webView);
            }
            if (_webView && _wpe.webkit_web_view_load_uri) {
                _wpe.webkit_web_view_load_uri(_webView, "about:blank");
            }
        });
        terminateBrowserChildProcesses("terminateChildren");
        publishState("terminate_children", "WPE child processes killed");
        info.GetReturnValue().Set(true);
    }

    void isRunning(JQFunctionInfo& info)
    {
        info.GetReturnValue().Set(_running.load() && !_paused.load());
    }

    void getState(JQFunctionInfo& info)
    {
        std::string state;
        std::string detail;
        {
            std::lock_guard<std::mutex> lock(_stateMutex);
            state = _lastStateName;
            detail = _lastStateDetail;
        }
        info.GetReturnValue().Set(makeCurrentStatePayload(state, detail));
    }

    void getFrameCounter(JQFunctionInfo& info)
    {
        info.GetReturnValue().Set(_frameCounter.load());
    }

    bool runAbiProbeForLoader()
    {
        return probeAbi();
    }

    const std::string& lastError() const
    {
        return _lastError;
    }

    void loadUrl(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        if (info.Length() < 1 || !JS_IsString(info[0])) {
            info.GetReturnValue().ThrowTypeError("loadUrl(url) expects string");
            return;
        }
        JQString url(ctx, info[0]);
        const std::string urlValue = normalizeUrl(url.getString());
        const uint32_t generation = beginLoad(urlValue);
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _url = urlValue;
        }
        postWebTask([this, urlValue, generation]() {
            loadWebContent(urlValue, generation);
        });
        publishState("load_requested", urlValue);
        info.GetReturnValue().Set(true);
    }

    void goBack(JQFunctionInfo& info)
    {
        bool posted = postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_can_go_back && _wpe.webkit_web_view_go_back &&
                _wpe.webkit_web_view_can_go_back(_webView)) {
                _wpe.webkit_web_view_go_back(_webView);
            }
        });
        publishState("go_back_requested", posted ? "posted" : "renderer not ready");
        info.GetReturnValue().Set(posted);
    }

    void goForward(JQFunctionInfo& info)
    {
        bool posted = postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_can_go_forward && _wpe.webkit_web_view_go_forward &&
                _wpe.webkit_web_view_can_go_forward(_webView)) {
                _wpe.webkit_web_view_go_forward(_webView);
            }
        });
        publishState("go_forward_requested", posted ? "posted" : "renderer not ready");
        info.GetReturnValue().Set(posted);
    }

    void reload(JQFunctionInfo& info)
    {
        const std::string urlValue = currentUrl();
        postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_reload) {
                _wpe.webkit_web_view_reload(_webView);
            }
        });
        publishState("reload_requested", urlValue);
        info.GetReturnValue().Set(true);
    }

    void stopLoading(JQFunctionInfo& info)
    {
        const std::string urlValue = currentUrl();
        postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_stop_loading) {
                _wpe.webkit_web_view_stop_loading(_webView);
            }
        });
        publishState("stop_loading_requested", urlValue);
        info.GetReturnValue().Set(true);
    }

    void dispatchClick(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        double x = 0;
        double y = 0;
        if (info.Length() >= 2) {
            x = JQNumber(ctx, info[0]).getDouble();
            y = JQNumber(ctx, info[1]).getDouble();
        }
        char detail[96];
        snprintf(detail, sizeof(detail), "%.1f,%.1f", x, y);
        postPointerClick(static_cast<int>(x), static_cast<int>(y));
        publishState("click_requested", detail);
        schedulePageMetricsProbe("click");
        info.GetReturnValue().Set(true);
    }

    void dispatchScroll(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        double x = 0;
        double y = 0;
        double deltaY = 0;
        if (info.Length() >= 3) {
            x = JQNumber(ctx, info[0]).getDouble();
            y = JQNumber(ctx, info[1]).getDouble();
            deltaY = JQNumber(ctx, info[2]).getDouble();
        }
        const int scrollY = clampInt(static_cast<int>(deltaY), -600, 600);
        postPointerScroll(static_cast<int>(x), static_cast<int>(y), scrollY);
        info.GetReturnValue().Set(true);
    }

    void dispatchScrollEnd(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        double x = 0;
        double y = 0;
        if (info.Length() >= 2) {
            x = JQNumber(ctx, info[0]).getDouble();
            y = JQNumber(ctx, info[1]).getDouble();
        }
        postPointerScroll(static_cast<int>(x), static_cast<int>(y), 0);
        info.GetReturnValue().Set(true);
    }

    void dispatchDomScroll(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        double x = 0;
        double y = 0;
        double deltaY = 0;
        if (info.Length() >= 3) {
            x = JQNumber(ctx, info[0]).getDouble();
            y = JQNumber(ctx, info[1]).getDouble();
            deltaY = JQNumber(ctx, info[2]).getDouble();
        }
        const int scrollY = clampInt(static_cast<int>(deltaY), -600, 600);
        if (scrollY == 0) {
            info.GetReturnValue().Set(false);
            return;
        }
        postDomScroll(static_cast<int>(x), static_cast<int>(y), scrollY);
        info.GetReturnValue().Set(true);
    }

    void dispatchTouchStart(JQFunctionInfo& info)
    {
        dispatchTouch(info, wpe_input_touch_event_type_down, "touch_start");
    }

    void dispatchTouchMove(JQFunctionInfo& info)
    {
        dispatchTouch(info, wpe_input_touch_event_type_motion, "touch_move");
    }

    void dispatchTouchEnd(JQFunctionInfo& info)
    {
        dispatchTouch(info, wpe_input_touch_event_type_up, "touch_end");
    }

    // Escape `value` for safe embedding inside a JS single-quoted string literal.
    static std::string escapeForJsString(const std::string& value)
    {
        std::string out;
        out.reserve(value.size() + 16);
        for (char ch : value) {
            switch (ch) {
            case '\\': out += "\\\\"; break;
            case '\'': out += "\\'"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:   out += ch;
            }
        }
        return out;
    }

    void insertText(JQFunctionInfo& info)
    {
        JSContext* ctx = info.GetContext();
        if (info.Length() < 1 || !JS_IsString(info[0])) {
            info.GetReturnValue().ThrowTypeError("insertText(text) expects string");
            return;
        }
        JQString text(ctx, info[0]);
        std::string value = text.getString();
        LOGI("%s insertText called value='%s' len=%zu", kTag, value.c_str(), value.size());
        appendProbeLog(std::string(kTag) + " insertText called len=" +
                       std::to_string(value.size()) + " value='" + value + "'");

        // Use JavaScript to set the value directly. Prefer the element
        // captured by publishEditableHit (window.__miniappEl) over the
        // current activeElement — the keyboard overlay hides/shows the
        // page which often moves focus away from the input field.
        std::string escaped = escapeForJsString(value);
        std::string script =
            "(function(){"
            "var el=window.__miniappEl||document.activeElement;"
            "if(el&&('value' in el)){"
            "el.focus();"
            "el.value='" + escaped + "';"
            "el.dispatchEvent(new Event('input',{bubbles:true}));"
            "}"
            "window.__miniappEl=null;"
            "})()";

        bool posted = postWebTask([this, script]() {
            if (_webView && _wpe.webkit_web_view_run_javascript) {
                _wpe.webkit_web_view_run_javascript(
                    _webView, script.c_str(), nullptr, nullptr, nullptr);
                requestFrameBurst(kInteractionFrameBurst);
                appendProbeLog(std::string(kTag) + " insertText js executed");
            } else {
                appendProbeLog(std::string(kTag) + " insertText skipped webView=" +
                               (_webView ? "ok" : "null") +
                               " hasRunJs=" +
                               (_wpe.webkit_web_view_run_javascript ? "1" : "0"));
            }
        });
        LOGI("%s insertText postWebTask result=%d", kTag, posted ? 1 : 0);
        publishState("text_requested", value);
        info.GetReturnValue().Set(true);
    }

private:
    void dispatchTouch(JQFunctionInfo& info, WpeInputTouchEventType type, const char* state)
    {
        (void)state;
        JSContext* ctx = info.GetContext();
        double x = 0;
        double y = 0;
        if (info.Length() >= 2) {
            x = JQNumber(ctx, info[0]).getDouble();
            y = JQNumber(ctx, info[1]).getDouble();
        }
        const int ix = clampInt(static_cast<int>(x), -4096, 4096);
        const int iy = clampInt(static_cast<int>(y), -4096, 4096);
        postTouchEvent(type, ix, iy);
        info.GetReturnValue().Set(true);
    }

    std::string normalizeUrl(const std::string& raw)
    {
        if (raw.empty()) return "about:blank";
        if (raw.find("://") != std::string::npos || raw.find("about:") == 0 ||
            raw.find("file:") == 0 || raw.find("data:") == 0) {
            return raw;
        }
        return "http://" + raw;
    }

    std::string currentUrl()
    {
        std::lock_guard<std::mutex> lock(_mutex);
        return _url;
    }

    std::string lastGoodUrl()
    {
        std::lock_guard<std::mutex> lock(_mutex);
        return _lastGoodUrl.empty() ? std::string(kDefaultUrl) : _lastGoodUrl;
    }

    std::string currentViewportProfile()
    {
        std::lock_guard<std::mutex> lock(_mutex);
        return _viewportProfile;
    }

    uint32_t beginLoad(const std::string& url)
    {
        _loadCompleted.store(false);
        const uint32_t generation = _loadGeneration.fetch_add(1) + 1;
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _url = url;
            if (isAllowedNavigationUri(url) && shouldRememberNavigationUri(url)) {
                _lastGoodUrl = url;
            }
            _title.clear();
            _progress = 0.0;
        }
        appendProbeLog(std::string(kTag) + " load_generation " +
                       std::to_string(generation) + " " + url);
        return generation;
    }

    void markLoadCompleted()
    {
        _loadCompleted.store(true);
    }

    void loadWebContent(const std::string& url, uint32_t generation)
    {
        if (!_webView) return;
        requestFrameBurst(kLoadFrameBurst);
        const char* dataPrefix = "data:text/html";
        if (startsWith(url, dataPrefix) && _wpe.webkit_web_view_load_html) {
            size_t comma = url.find(',');
            if (comma != std::string::npos) {
                std::string html = percentDecode(url.substr(comma + 1));
                appendProbeLog(std::string(kTag) + " load_html bytes=" + std::to_string(html.size()));
                _wpe.webkit_web_view_load_html(_webView, html.c_str(), nullptr);
                return;
            }
        }
        if (_wpe.webkit_web_view_load_uri) {
            appendProbeLog(std::string(kTag) + " load_uri " + url);
            _wpe.webkit_web_view_load_uri(_webView, url.c_str());
        }
    }

    std::string privateLibraryPath(const char* soname)
    {
        return std::string(kPrivateLib) + "/" + soname;
    }

    std::string makeCurrentStatePayload(const std::string& state, const std::string& detail)
    {
        std::string url;
        std::string title;
        std::string profile;
        double progress = 0.0;
        {
            std::lock_guard<std::mutex> lock(_mutex);
            url = _url;
            title = _title;
            progress = _progress;
            profile = _viewportProfile;
        }
        return statePayload(state, detail, url, title, progress, _frameCounter.load(), profile);
    }

    void publishState(const std::string& state, const std::string& detail)
    {
        std::string payload = makeCurrentStatePayload(state, detail);
        LOGI("%s state %s %s", kTag, state.c_str(), detail.c_str());
        appendProbeLog(std::string(kTag) + " state " + state + " " + detail);
        {
            std::lock_guard<std::mutex> lock(_stateMutex);
            _lastStateName = state;
            _lastStateDetail = detail;
            _lastStatePayload = payload;
        }
        onStateChanged.emit(payload);
    }

    void publishError(const std::string& message)
    {
        LOGE("%s error %s", kTag, message.c_str());
        appendProbeLog(std::string(kTag) + " error " + message);
        {
            std::lock_guard<std::mutex> lock(_stateMutex);
            _lastStateName = "error";
            _lastStateDetail = message;
            _lastStatePayload = makeCurrentStatePayload("error", message);
        }
        onError.emit(message);
    }

    void requestFrameBurst(int frames)
    {
        if (frames <= 0) return;
        int current = _frameBurstBudget.load();
        while (current < frames &&
               !_frameBurstBudget.compare_exchange_weak(current, frames)) {
        }
        _framePending.store(true);
        _lastRenderActivityMs = monotonicTimeMs();
        scheduleFrameTick();
    }

    void bindSignalsToCurrentLooper()
    {
        JQuick::sp<JQuick::Looper> looper = JQuick::Looper::myLooper();
        if (!looper.get()) return;
        onDrawFrame.setLooper(looper);
        onStateChanged.setLooper(looper);
        onError.setLooper(looper);
    }

    void preloadPrivateSharedObjects()
    {
        std::vector<std::string> pending = listSharedObjects(kPrivateLib);
        pending.erase(std::remove(pending.begin(), pending.end(), std::string(kIcuData)), pending.end());
        pending.erase(std::remove(pending.begin(), pending.end(), std::string(kIcuUc)), pending.end());
        pending.erase(std::remove(pending.begin(), pending.end(), std::string(kIcuI18n)), pending.end());
        pending.erase(std::remove(pending.begin(), pending.end(), std::string(kWpeCore)), pending.end());
        pending.erase(std::remove(pending.begin(), pending.end(), std::string(kWpeBackend)), pending.end());
        pending.erase(std::remove(pending.begin(), pending.end(), std::string(kWebKit)), pending.end());

        size_t loaded = 0;
        std::string lastError;
        for (int pass = 0; pass < 12 && !pending.empty(); ++pass) {
            bool progressed = false;
            for (auto it = pending.begin(); it != pending.end();) {
                dlerror();
                void* handle = dlopen(it->c_str(), RTLD_NOW | RTLD_GLOBAL);
                if (handle) {
                    _handles.push_back(handle);
                    appendProbeLog(std::string(kTag) + " preload ok " + *it);
                    ++loaded;
                    progressed = true;
                    it = pending.erase(it);
                    continue;
                }
                lastError = std::string(*it) + ": " + dlopenError();
                ++it;
            }
            if (!progressed) break;
        }

        appendProbeLog(std::string(kTag) + " preload private deps loaded=" +
                       std::to_string(loaded) + " unresolved=" + std::to_string(pending.size()));
        if (!pending.empty()) {
            appendProbeLog(std::string(kTag) + " preload unresolved sample " + lastError);
        }
    }

    bool probeAbi()
    {
        std::lock_guard<std::mutex> lock(_probeMutex);
        if (_abiChecked) return _abiOk;
        _abiChecked = true;

        LOGI("%s ABI probe start root=%s private=%s", kTag, kRoot, kPrivateRoot);
        appendProbeLog(std::string(kTag) + " ABI probe start root=" + kRoot +
                       " private=" + kPrivateRoot);

        std::string stdcpp = findMappedLibrary("libstdc++.so");
        if (!stdcpp.empty()) {
            bool hasTooNewAbi = fileContains(stdcpp, "GLIBCXX_3.4.30");
            bool hasTargetAbi = fileContains(stdcpp, "GLIBCXX_3.4.29");
            LOGI("%s host libstdc++=%s GLIBCXX_3.4.29=%d GLIBCXX_3.4.30=%d",
                 kTag, stdcpp.c_str(), hasTargetAbi ? 1 : 0, hasTooNewAbi ? 1 : 0);
            appendProbeLog(std::string(kTag) + " host libstdc++=" + stdcpp +
                           " GLIBCXX_3.4.29=" + (hasTargetAbi ? "1" : "0") +
                           " GLIBCXX_3.4.30=" + (hasTooNewAbi ? "1" : "0"));
            if (!hasTargetAbi) {
                _lastError = "host libstdc++ lacks GLIBCXX_3.4.29; cannot validate host ABI runtime";
                _abiOk = false;
                return false;
            }
        } else {
            LOGI("%s host libstdc++ was not mapped before probe", kTag);
            appendProbeLog(std::string(kTag) + " host libstdc++ was not mapped before probe");
        }

        if (!directoryExists(kPrivateLib)) {
            _lastError = std::string("missing private WPE runtime lib directory: ") + kPrivateLib;
            _abiOk = false;
            return false;
        }

        appendProbeLog(std::string(kTag) +
                       " private ABI candidate scan skipped at runtime; bundle prevalidated max<=GLIBCXX_3.4.29 GLIBC<=2.36");

        std::string compatError;
        if (!promoteOwnCompatSymbols(&compatError)) {
            _lastError = compatError;
            _abiOk = false;
            return false;
        }

        if (!fileExists(kWebKit)) {
            _lastError = std::string("missing WPE WebKit library: ") + kWebKit;
            _abiOk = false;
            return false;
        }

        const std::vector<std::string> libraries = {
            privateLibraryPath("libz.so.1"),
            privateLibraryPath("liblzma.so.5"),
            privateLibraryPath("libzstd.so.1"),
            privateLibraryPath("liblz4.so.1"),
            privateLibraryPath("libcap.so.2"),
            privateLibraryPath("libgpg-error.so.0"),
            privateLibraryPath("libgcrypt.so.20"),
            privateLibraryPath("libpcre2-8.so.0"),
            privateLibraryPath("libffi.so.8"),
            privateLibraryPath("libatomic.so.1"),
            privateLibraryPath("libbrotlicommon.so.1"),
            privateLibraryPath("libbrotlidec.so.1"),
            kIcuData,
            kIcuUc,
            kIcuI18n,
            privateLibraryPath("libunistring.so.2"),
            privateLibraryPath("libidn2.so.0"),
            privateLibraryPath("libmd.so.0"),
            privateLibraryPath("libbsd.so.0"),
            privateLibraryPath("libXau.so.6"),
            privateLibraryPath("libXdmcp.so.6"),
            privateLibraryPath("libxcb.so.1"),
            privateLibraryPath("libX11.so.6"),
            privateLibraryPath("libXext.so.6"),
            privateLibraryPath("libXrender.so.1"),
            privateLibraryPath("libxcb-render.so.0"),
            privateLibraryPath("libxcb-shm.so.0"),
            privateLibraryPath("libpixman-1.so.0"),
            privateLibraryPath("libexpat.so.1"),
            privateLibraryPath("libpng16.so.16"),
            privateLibraryPath("libjpeg.so.62"),
            privateLibraryPath("libwebp.so.7"),
            privateLibraryPath("libwebpdemux.so.2"),
            privateLibraryPath("libsqlite3.so.0"),
            privateLibraryPath("libgmp.so.10"),
            privateLibraryPath("libnettle.so.8"),
            privateLibraryPath("libhogweed.so.6"),
            privateLibraryPath("libtasn1.so.6"),
            privateLibraryPath("libp11-kit.so.0"),
            privateLibraryPath("libgnutls.so.30"),
            privateLibraryPath("libnghttp2.so.14"),
            privateLibraryPath("libpsl.so.5"),
            privateLibraryPath("libkeyutils.so.1"),
            privateLibraryPath("libcom_err.so.2"),
            privateLibraryPath("libkrb5support.so.0"),
            privateLibraryPath("libk5crypto.so.3"),
            privateLibraryPath("libkrb5.so.3"),
            privateLibraryPath("libgssapi_krb5.so.2"),
            privateLibraryPath("libblkid.so.1"),
            privateLibraryPath("libselinux.so.1"),
            privateLibraryPath("libmount.so.1"),
            privateLibraryPath("libsystemd.so.0"),
            privateLibraryPath("libxml2.so.2"),
            privateLibraryPath("libxslt.so.1"),
            privateLibraryPath("libfreetype.so.6"),
            privateLibraryPath("libfontconfig.so.1"),
            privateLibraryPath("libgraphite2.so.3"),
            privateLibraryPath("libharfbuzz.so.0"),
            privateLibraryPath("libharfbuzz-icu.so.0"),
            privateLibraryPath("libsoup-3.0.so.0"),
            privateLibraryPath("libcairo.so.2"),
            privateLibraryPath("libepoxy.so.0"),
            privateLibraryPath("libxkbcommon.so.0"),
            privateLibraryPath("libwayland-client.so.0"),
            privateLibraryPath("libwayland-cursor.so.0"),
            privateLibraryPath("libwayland-egl.so.1"),
            privateLibraryPath("libwayland-server.so.0"),
            kWpeCore,
            kWpeBackend,
            kWebKit
        };

        for (const std::string& library: libraries) {
            if (!fileExists(library.c_str())) {
                _lastError = std::string("missing private runtime library: ") + library;
                _abiOk = false;
                return false;
            }

            dlerror();
            appendProbeLog(std::string(kTag) + " dlopen begin " + library);
            void* handle = dlopen(library.c_str(), RTLD_NOW | RTLD_GLOBAL);
            if (!handle) {
                _lastError = std::string("dlopen failed ") + library + ": " + dlopenError();
                _abiOk = false;
                return false;
            }
            _handles.push_back(handle);
            LOGI("%s dlopen ok %s", kTag, library.c_str());
            appendProbeLog(std::string(kTag) + " dlopen ok " + library);
        }

        _abiOk = true;
        _lastError.clear();
        return true;
    }

    bool resolveRuntimeSymbols()
    {
        if (_wpe.resolved) return true;

        std::string error;
        bool ok = true;
        ok = ok && resolveRequired(_wpe.wpe_loader_init, "wpe_loader_init", &error);
        resolveOptional(_wpe.wpe_fdo_initialize_shm, "wpe_fdo_initialize_shm");
        ok = ok && resolveRequired(_wpe.wpe_view_backend_exportable_fdo_create, "wpe_view_backend_exportable_fdo_create", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_exportable_fdo_destroy, "wpe_view_backend_exportable_fdo_destroy", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_exportable_fdo_get_view_backend, "wpe_view_backend_exportable_fdo_get_view_backend", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_exportable_fdo_dispatch_frame_complete, "wpe_view_backend_exportable_fdo_dispatch_frame_complete", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_exportable_fdo_dispatch_release_shm_exported_buffer, "wpe_view_backend_exportable_fdo_dispatch_release_shm_exported_buffer", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_dispatch_set_size, "wpe_view_backend_dispatch_set_size", &error);
        resolveOptional(_wpe.wpe_view_backend_dispatch_set_device_scale_factor, "wpe_view_backend_dispatch_set_device_scale_factor");
        ok = ok && resolveRequired(_wpe.wpe_view_backend_add_activity_state, "wpe_view_backend_add_activity_state", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_dispatch_pointer_event, "wpe_view_backend_dispatch_pointer_event", &error);
        ok = ok && resolveRequired(_wpe.wpe_view_backend_dispatch_axis_event, "wpe_view_backend_dispatch_axis_event", &error);
        resolveOptional(_wpe.wpe_view_backend_dispatch_touch_event, "wpe_view_backend_dispatch_touch_event");

        resolveOptional(_wpe.webkit_web_context_get_default, "webkit_web_context_get_default");
        resolveOptional(_wpe.webkit_web_context_set_sandbox_enabled, "webkit_web_context_set_sandbox_enabled");
        resolveOptional(_wpe.webkit_web_context_set_preferred_languages, "webkit_web_context_set_preferred_languages");
        resolveOptional(_wpe.webkit_web_context_set_tls_errors_policy, "webkit_web_context_set_tls_errors_policy");
        ok = ok && resolveRequired(_wpe.webkit_web_view_backend_new, "webkit_web_view_backend_new", &error);
        ok = ok && resolveRequired(_wpe.webkit_web_view_new, "webkit_web_view_new", &error);
        resolveOptional(_wpe.webkit_web_view_new_with_context, "webkit_web_view_new_with_context");
        resolveOptional(_wpe.webkit_web_view_new_with_settings, "webkit_web_view_new_with_settings");
        ok = ok && resolveRequired(_wpe.webkit_web_view_load_uri, "webkit_web_view_load_uri", &error);
        resolveOptional(_wpe.webkit_web_view_load_html, "webkit_web_view_load_html");
        resolveOptional(_wpe.webkit_web_view_set_zoom_level, "webkit_web_view_set_zoom_level");
        resolveOptional(_wpe.webkit_web_view_get_settings, "webkit_web_view_get_settings");
        resolveOptional(_wpe.webkit_web_view_get_uri, "webkit_web_view_get_uri");
        resolveOptional(_wpe.webkit_web_view_get_title, "webkit_web_view_get_title");
        resolveOptional(_wpe.webkit_web_view_get_estimated_load_progress, "webkit_web_view_get_estimated_load_progress");
        resolveOptional(_wpe.webkit_policy_decision_ignore, "webkit_policy_decision_ignore");
        resolveOptional(_wpe.webkit_navigation_policy_decision_get_navigation_action,
                        "webkit_navigation_policy_decision_get_navigation_action");
        resolveOptional(_wpe.webkit_navigation_action_get_request, "webkit_navigation_action_get_request");
        resolveOptional(_wpe.webkit_uri_request_get_uri, "webkit_uri_request_get_uri");
        ok = ok && resolveRequired(_wpe.webkit_web_view_reload, "webkit_web_view_reload", &error);
        ok = ok && resolveRequired(_wpe.webkit_web_view_stop_loading, "webkit_web_view_stop_loading", &error);
        ok = ok && resolveRequired(_wpe.webkit_web_view_go_back, "webkit_web_view_go_back", &error);
        ok = ok && resolveRequired(_wpe.webkit_web_view_go_forward, "webkit_web_view_go_forward", &error);
        ok = ok && resolveRequired(_wpe.webkit_web_view_can_go_back, "webkit_web_view_can_go_back", &error);
        ok = ok && resolveRequired(_wpe.webkit_web_view_can_go_forward, "webkit_web_view_can_go_forward", &error);
        resolveOptional(_wpe.webkit_web_view_execute_editing_command_with_argument, "webkit_web_view_execute_editing_command_with_argument");
        resolveOptional(_wpe.webkit_web_view_run_javascript, "webkit_web_view_run_javascript");
        resolveOptional(_wpe.webkit_web_view_run_javascript_finish, "webkit_web_view_run_javascript_finish");
        resolveOptional(_wpe.webkit_javascript_result_get_js_value, "webkit_javascript_result_get_js_value");
        resolveOptional(_wpe.webkit_javascript_result_unref, "webkit_javascript_result_unref");
        resolveOptional(_wpe.jsc_value_to_string, "jsc_value_to_string");
        resolveOptional(_wpe.webkit_hit_test_result_context_is_editable, "webkit_hit_test_result_context_is_editable");
        resolveOptional(_wpe.webkit_settings_new, "webkit_settings_new");
        resolveOptional(_wpe.webkit_settings_set_user_agent, "webkit_settings_set_user_agent");
        resolveOptional(_wpe.webkit_settings_set_enable_webgl, "webkit_settings_set_enable_webgl");
        resolveOptional(_wpe.webkit_settings_set_enable_accelerated_2d_canvas, "webkit_settings_set_enable_accelerated_2d_canvas");
        resolveOptional(_wpe.webkit_settings_set_enable_media, "webkit_settings_set_enable_media");
        resolveOptional(_wpe.webkit_settings_set_enable_mediasource, "webkit_settings_set_enable_mediasource");
        resolveOptional(_wpe.webkit_settings_set_enable_media_stream, "webkit_settings_set_enable_media_stream");
        resolveOptional(_wpe.webkit_settings_set_enable_media_capabilities, "webkit_settings_set_enable_media_capabilities");
        resolveOptional(_wpe.webkit_settings_set_enable_webaudio, "webkit_settings_set_enable_webaudio");
        resolveOptional(_wpe.webkit_settings_set_enable_encrypted_media, "webkit_settings_set_enable_encrypted_media");
        resolveOptional(_wpe.webkit_settings_set_enable_smooth_scrolling, "webkit_settings_set_enable_smooth_scrolling");
        resolveOptional(_wpe.webkit_settings_set_enable_page_cache, "webkit_settings_set_enable_page_cache");
        resolveOptional(_wpe.webkit_settings_set_enable_offline_web_application_cache,
                        "webkit_settings_set_enable_offline_web_application_cache");
        resolveOptional(_wpe.webkit_settings_set_enable_hyperlink_auditing,
                        "webkit_settings_set_enable_hyperlink_auditing");
        resolveOptional(_wpe.webkit_settings_set_media_playback_allows_inline, "webkit_settings_set_media_playback_allows_inline");
        resolveOptional(_wpe.webkit_settings_set_media_playback_requires_user_gesture, "webkit_settings_set_media_playback_requires_user_gesture");
        resolveOptional(_wpe.webkit_settings_set_media_content_types_requiring_hardware_support,
                        "webkit_settings_set_media_content_types_requiring_hardware_support");

        ok = ok && resolveRequired(_wpe.g_main_context_new, "g_main_context_new", &error);
        ok = ok && resolveRequired(_wpe.g_main_context_unref, "g_main_context_unref", &error);
        ok = ok && resolveRequired(_wpe.g_main_context_push_thread_default, "g_main_context_push_thread_default", &error);
        ok = ok && resolveRequired(_wpe.g_main_context_pop_thread_default, "g_main_context_pop_thread_default", &error);
        ok = ok && resolveRequired(_wpe.g_main_loop_new, "g_main_loop_new", &error);
        ok = ok && resolveRequired(_wpe.g_main_loop_run, "g_main_loop_run", &error);
        ok = ok && resolveRequired(_wpe.g_main_loop_quit, "g_main_loop_quit", &error);
        ok = ok && resolveRequired(_wpe.g_main_loop_unref, "g_main_loop_unref", &error);
        ok = ok && resolveRequired(_wpe.g_main_context_invoke, "g_main_context_invoke", &error);
        resolveOptional(_wpe.g_main_context_default, "g_main_context_default");
        resolveOptional(_wpe.g_main_context_iteration, "g_main_context_iteration");
        resolveOptional(_wpe.g_main_context_pending, "g_main_context_pending");
        resolveOptional(_wpe.g_timeout_source_new, "g_timeout_source_new");
        resolveOptional(_wpe.g_source_set_callback, "g_source_set_callback");
        resolveOptional(_wpe.g_source_set_priority, "g_source_set_priority");
        resolveOptional(_wpe.g_source_attach, "g_source_attach");
        resolveOptional(_wpe.g_source_destroy, "g_source_destroy");
        resolveOptional(_wpe.g_source_unref, "g_source_unref");
        resolveOptional(_wpe.g_signal_connect_data, "g_signal_connect_data");
        resolveOptional(_wpe.g_object_unref, "g_object_unref");
        resolveOptional(_wpe.g_free, "g_free");
        resolveOptional(_wpe.g_error_free, "g_error_free");

        ok = ok && resolveRequired(_wpe.wpe_fdo_shm_exported_buffer_get_shm_buffer, "wpe_fdo_shm_exported_buffer_get_shm_buffer", &error);
        ok = ok && resolveRequired(_wpe.wl_shm_buffer_begin_access, "wl_shm_buffer_begin_access", &error);
        ok = ok && resolveRequired(_wpe.wl_shm_buffer_end_access, "wl_shm_buffer_end_access", &error);
        ok = ok && resolveRequired(_wpe.wl_shm_buffer_get_data, "wl_shm_buffer_get_data", &error);
        ok = ok && resolveRequired(_wpe.wl_shm_buffer_get_stride, "wl_shm_buffer_get_stride", &error);
        ok = ok && resolveRequired(_wpe.wl_shm_buffer_get_width, "wl_shm_buffer_get_width", &error);
        ok = ok && resolveRequired(_wpe.wl_shm_buffer_get_height, "wl_shm_buffer_get_height", &error);
        resolveOptional(_wpe.wl_shm_buffer_get_format, "wl_shm_buffer_get_format");

        if (!ok) {
            _lastError = error;
            return false;
        }
        _wpe.resolved = true;
        appendProbeLog(std::string(kTag) + " WPE runtime symbols resolved");
        return true;
    }

    bool writeExecutableFile(const std::string& path, const std::string& content)
    {
        std::ofstream out(path.c_str(), std::ios::out | std::ios::trunc);
        if (!out) {
            appendProbeLog(std::string(kTag) + " wrapper write failed " + path +
                           " errno=" + std::to_string(errno));
            return false;
        }
        out << content;
        out.close();
        if (chmod(path.c_str(), 0755) != 0) {
            appendProbeLog(std::string(kTag) + " wrapper chmod failed " + path +
                           " errno=" + std::to_string(errno));
            return false;
        }
        return true;
    }

    void writeWebKitProcessWrapper(const char* name)
    {
        const std::string wrapperPath = std::string(kWrappedLibexec) + "/" + name;
        const std::string targetPath = std::string(kPrivateLibexec) + "/" + name;
        std::string script;
        script += "#!/bin/sh\n";
        script += "export LD_LIBRARY_PATH=" + std::string(kPrivateLib) + "\n";
        script += "export GIO_MODULE_DIR=" + std::string(kPrivateGioModuleDir) + "\n";
        script += "export GIO_EXTRA_MODULES=" + std::string(kPrivateGioModuleDir) + "\n";
        script += "export GIO_USE_TLS=gnutls\n";
        script += "export G_TLS_GNUTLS_PRIORITY=NORMAL:%COMPAT\n";
        script += "export SSL_CERT_FILE=" + std::string(kCaCertFile) + "\n";
        script += "export SSL_CERT_DIR=" + std::string(kCaCertDir) + "\n";
        script += "export LANG=zh_CN.UTF-8\n";
        script += "export LANGUAGE=zh_CN:zh:en_US:en\n";
        script += "export GST_PLUGIN_SYSTEM_PATH=" + std::string(kGstPluginPath) + "\n";
        script += "export GST_PLUGIN_PATH=" + std::string(kGstPluginPath) + "\n";
        script += "export GST_PLUGIN_SCANNER=" + std::string(kGstPluginScanner) + "\n";
        script += "export GST_REGISTRY=" + std::string(kGstRegistry) + "\n";
        script += "export GST_DEBUG=2\n";
        script += "export GST_DEBUG_FILE=/tmp/miniapp-gst.log\n";
        script += "export WEBKIT_GST_DISABLE_GL_SINK=1\n";
        script += "exec " + targetPath + " \"$@\"\n";
        if (writeExecutableFile(wrapperPath, script)) {
            appendProbeLog(std::string(kTag) + " wrapper ready " + wrapperPath +
                           " -> " + targetPath);
        }
    }

    void ensureWebKitProcessWrappers()
    {
        if (mkdir(kWrappedLibexec, 0755) != 0 && errno != EEXIST) {
            appendProbeLog(std::string(kTag) + " wrapper dir failed " + kWrappedLibexec +
                           " errno=" + std::to_string(errno));
            return;
        }
        writeWebKitProcessWrapper("WPEWebProcess");
        writeWebKitProcessWrapper("WPENetworkProcess");
    }

    void configureRuntimeEnvironment()
    {
        ensureWebKitProcessWrappers();
        setenv("LD_LIBRARY_PATH", kPrivateLib, 1);
        setenv("WEBKIT_EXEC_PATH", kWrappedLibexec, 1);
        setenv("WEBKIT_INJECTED_BUNDLE_PATH", kInjectedBundle, 1);
        setenv("XDG_DATA_DIRS", kPrivateShare, 1);
        setenv("WPE_BACKEND_LIBRARY", kWpeBackend, 1);
        setenv("FONTCONFIG_PATH", kFontConfigPath, 1);
        setenv("FONTCONFIG_FILE", kFontConfigFile, 1);
        unsetenv("FONTCONFIG_SYSROOT");
        setenv("GIO_MODULE_DIR", kGioModuleDir, 1);
        setenv("GIO_EXTRA_MODULES", kGioModuleDir, 1);
        setenv("GIO_USE_TLS", "gnutls", 1);
        setenv("G_TLS_GNUTLS_PRIORITY", "NORMAL:%COMPAT", 1);
        setenv("SSL_CERT_FILE", kCaCertFile, 1);
        setenv("SSL_CERT_DIR", kCaCertDir, 1);
        setenv("LANG", "zh_CN.UTF-8", 1);
        setenv("LANGUAGE", "zh_CN:zh:en_US:en", 1);
        setenv("XDG_CACHE_HOME", "/tmp", 1);
        setenv("HOME", "/tmp", 1);
        setenv("LIBGL_DRIVERS_PATH", kPrivateDri, 1);
        setenv("LIBGL_ALWAYS_SOFTWARE", "1", 1);
        setenv("MESA_SHADER_CACHE_DIR", "/tmp/mesa-shader-cache", 1);
        setenv("MESA_LOADER_DRIVER_OVERRIDE", "swrast", 1);
        setenv("__EGL_VENDOR_LIBRARY_DIRS", kEglVendorDir, 1);
        setenv("__EGL_VENDOR_LIBRARY_FILENAMES", kEglVendorFile, 1);
        unsetenv("LIBGL_DEBUG");
        unsetenv("MESA_DEBUG");
        unsetenv("EGL_LOG_LEVEL");
        setenv("GST_PLUGIN_SYSTEM_PATH", kGstPluginPath, 1);
        setenv("GST_PLUGIN_PATH", kGstPluginPath, 1);
        setenv("GST_PLUGIN_SCANNER", kGstPluginScanner, 1);
        setenv("GST_REGISTRY", kGstRegistry, 1);
        setenv("GST_DEBUG", "2", 1);
        setenv("GST_DEBUG_FILE", "/tmp/miniapp-gst.log", 1);
        setenv("WEBKIT_GST_DISABLE_GL_SINK", "1", 1);
    }

    const char* userAgentForProfile(const std::string& profile) const
    {
        if (profile == "desktopFit") {
            return "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";
        }
        return "Mozilla/5.0 (Linux; Android 10; MiniApp WPE) AppleWebKit/537.36 "
               "(KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36";
    }

    void applyWebSettings(void* settings, const std::string& profile)
    {
        if (!settings) return;
        if (_wpe.webkit_settings_set_user_agent) {
            _wpe.webkit_settings_set_user_agent(settings, userAgentForProfile(profile));
        }
        if (_wpe.webkit_settings_set_enable_webgl) {
            _wpe.webkit_settings_set_enable_webgl(settings, 0);
        }
        if (_wpe.webkit_settings_set_enable_accelerated_2d_canvas) {
            _wpe.webkit_settings_set_enable_accelerated_2d_canvas(settings, 0);
        }
        if (_wpe.webkit_settings_set_enable_media) {
            _wpe.webkit_settings_set_enable_media(settings, 1);
        }
        if (_wpe.webkit_settings_set_enable_mediasource) {
            _wpe.webkit_settings_set_enable_mediasource(settings, 1);
        }
        if (_wpe.webkit_settings_set_enable_media_stream) {
            _wpe.webkit_settings_set_enable_media_stream(settings, 1);
        }
        if (_wpe.webkit_settings_set_enable_media_capabilities) {
            _wpe.webkit_settings_set_enable_media_capabilities(settings, 1);
        }
        if (_wpe.webkit_settings_set_enable_webaudio) {
            _wpe.webkit_settings_set_enable_webaudio(settings, 1);
        }
        if (_wpe.webkit_settings_set_enable_encrypted_media) {
            _wpe.webkit_settings_set_enable_encrypted_media(settings, 0);
        }
        if (_wpe.webkit_settings_set_enable_smooth_scrolling) {
            _wpe.webkit_settings_set_enable_smooth_scrolling(settings, 0);
        }
        if (_wpe.webkit_settings_set_enable_page_cache) {
            _wpe.webkit_settings_set_enable_page_cache(settings, 0);
        }
        if (_wpe.webkit_settings_set_enable_offline_web_application_cache) {
            _wpe.webkit_settings_set_enable_offline_web_application_cache(settings, 0);
        }
        if (_wpe.webkit_settings_set_enable_hyperlink_auditing) {
            _wpe.webkit_settings_set_enable_hyperlink_auditing(settings, 0);
        }
        if (_wpe.webkit_settings_set_media_playback_allows_inline) {
            _wpe.webkit_settings_set_media_playback_allows_inline(settings, 1);
        }
        if (_wpe.webkit_settings_set_media_playback_requires_user_gesture) {
            _wpe.webkit_settings_set_media_playback_requires_user_gesture(settings, 0);
        }
        if (_wpe.webkit_settings_set_media_content_types_requiring_hardware_support) {
            _wpe.webkit_settings_set_media_content_types_requiring_hardware_support(settings, "");
        }
        appendProbeLog(std::string(kTag) + " renderer settings profile=" + profile +
                       " webgl=0 accelerated_2d_canvas=0 media=1 mediasource=1 inline=1 smooth=0 cache=0");
    }

    void applyWebContextPreferences(void* webContext)
    {
        if (!webContext) return;
        if (_wpe.webkit_web_context_set_tls_errors_policy) {
            _wpe.webkit_web_context_set_tls_errors_policy(webContext, 1);
            appendProbeLog(std::string(kTag) + " renderer tls_errors_policy ignore");
        }
        if (_wpe.webkit_web_context_set_preferred_languages) {
            static const char* languages[] = { "zh-CN", "zh", "en-US", "en", nullptr };
            _wpe.webkit_web_context_set_preferred_languages(webContext, languages);
            appendProbeLog(std::string(kTag) +
                           " renderer preferred_languages zh-CN,zh,en-US,en");
        }
    }

    void configureWebSettings(void* settings, const std::string& profile)
    {
        applyWebSettings(settings, profile);
    }

    void applyViewportProfileToWebView(void* webView,
                                       const std::string& profile,
                                       int width,
                                       int visibleHeight)
    {
        if (!webView) return;
        if (_wpe.webkit_web_view_get_settings) {
            void* settings = _wpe.webkit_web_view_get_settings(webView);
            applyWebSettings(settings, profile);
        }

        const double zoomLevel = pageZoomLevel(width, visibleHeight, profile);
        if (_wpe.webkit_web_view_set_zoom_level) {
            _wpe.webkit_web_view_set_zoom_level(webView, zoomLevel);
            char zoomLog[64];
            snprintf(zoomLog, sizeof(zoomLog), "%.2f", zoomLevel);
            appendProbeLog(std::string(kTag) + " renderer zoom " + zoomLog +
                           " profile=" + profile);
        } else {
            appendProbeLog(std::string(kTag) + " renderer zoom unsupported profile=" + profile);
        }
    }

    void applyCurrentViewportProfile()
    {
        void* webView = nullptr;
        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            webView = _webView;
        }
        if (!webView) return;

        int width = 0;
        int height = 0;
        std::string profile;
        {
            std::lock_guard<std::mutex> lock(_mutex);
            width = _width;
            height = _height;
            profile = _viewportProfile;
        }
        applyViewportProfileToWebView(webView, profile, width, height);
    }

    bool startWorker()
    {
        bool expected = false;
        if (!_running.compare_exchange_strong(expected, true)) {
            // Resume an already-running worker.
            _needsDeepCleanup.store(false); // cancel any scheduled deep cleanup
            _paused.store(false);
            _frameTickScheduled.store(false);
            _framePending.store(true);
            requestFrameBurst(kInitialFrameBurst);
            postWebTask([this]() {
                applyCurrentViewportProfile();
                void* ctx = nullptr;
                {
                    std::lock_guard<std::mutex> lock(_rendererMutex);
                    ctx = _wpeContext;
                }
                if (ctx && !_heartbeatSource) {
                    createHeartbeatSource(ctx);
                }
            });
            scheduleFrameTick();
            appendProbeLog(std::string(kTag) + " renderer already running resume");
            return true;
        }
        if (_worker.joinable()) {
            _worker.join();
        }
        _paused.store(false);
        _stopThread.store(false);
        _rendererReady.store(false);
        _framePending.store(false);
        _frameBurstBudget.store(kInitialFrameBurst);
        _frameTickScheduled.store(false);
        _hasFrameSample = false;
        _sameFrameStreak = 0;
        _lastFrameChecksum = 0;
        _lastFrameWidth = 0;
        _lastFrameHeight = 0;
        _frameCounter.store(0);
        _vsyncCounter = 0;
        terminateBrowserChildProcesses("before_start");
        _worker = std::thread([this]() { rendererLoop(); });
        return true;
    }

    void pauseWorker()
    {
        if (!_running.load()) {
            _paused.store(true);
            return;
        }
        _paused.store(true);
        _frameTickScheduled.store(false);
        postWebTask([this]() {
            if (_webView && _wpe.webkit_web_view_stop_loading) {
                _wpe.webkit_web_view_stop_loading(_webView);
            }
            destroyHeartbeatSource();
        });
    }

    // Full teardown: quit the GLib main loop, unref the WebView (which
    // cascades to the backend → exportable via destroy_notify), join the
    // worker thread. Called only when the JS context is destroyed AND the
    // browser is not re-opened within the grace period.
    void deepCleanup()
    {
        if (!_running.load()) {
            _needsDeepCleanup.store(false);
            return;
        }
        appendProbeLog(std::string(kTag) + " deepCleanup begin running=" +
                       (_running.load() ? "1" : "0"));
        _needsDeepCleanup.store(false);
        _hardTeardown.store(true);
        stopWorker();
        _hardTeardown.store(false);
        _rendererReady.store(false);
        // Release our dlopen refcounts. The libraries stay mapped because
        // the default WebContext (process singleton) still holds references.
        for (void* h : _handles) dlclose(h);
        _handles.clear();
        // Reset ABI probe so the next mount re-initialises everything fresh.
        _abiChecked = false;
        _abiOk = false;
        appendProbeLog(std::string(kTag) + " deepCleanup done");
    }

    void stopWorker()
    {
        bool wasRunning = _running.exchange(false);
        appendProbeLog(std::string(kTag) + " stopWorker enter wasRunning=" +
                       (wasRunning ? "1" : "0") +
                       " workerJoinable=" + (_worker.joinable() ? "1" : "0"));
        _paused.store(false);
        _stopThread.store(true);
        if (wasRunning) {
            // Drain in-flight load before tearing down. Without this the
            // WebProcess may still be IPC-replying while we unref the WebView,
            // which crashed the host on this firmware historically.
            postWebTask([this]() {
                if (_webView && _wpe.webkit_web_view_stop_loading) {
                    _wpe.webkit_web_view_stop_loading(_webView);
                }
            });
            postWebTask([this]() {
                if (_wpeLoop && _wpe.g_main_loop_quit) {
                    _wpe.g_main_loop_quit(_wpeLoop);
                }
            });
        }
        if (_worker.joinable()) {
            _worker.join();
        }
        appendProbeLog(std::string(kTag) + " stopWorker done");
    }

    static int runPostedTask(void* data)
    {
        std::function<void()>* task = static_cast<std::function<void()>*>(data);
        if (task) {
            (*task)();
            delete task;
        }
        return 0;
    }

    bool postWebTask(const std::function<void()>& task)
    {
        void* context = nullptr;
        void (*invoke)(void*, GSourceFunc, void*) = nullptr;
        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            context = _wpeContext;
            invoke = _wpe.g_main_context_invoke;
        }
        if (!context || !invoke) return false;
        std::function<void()>* heapTask = new std::function<void()>(task);
        invoke(context, &JSBrowserPlayer::runPostedTask, heapTask);
        return true;
    }

    void rendererLoop()
    {
        appendProbeLog(std::string(kTag) + " renderer thread start");
        configureRuntimeEnvironment();

        if (!probeAbi()) {
            failRenderer("abi_failed: " + _lastError);
            return;
        }
        publishState("abi_ok", "WPE libraries can be loaded");

        if (!resolveRuntimeSymbols()) {
            failRenderer(_lastError);
            return;
        }

        uint32_t width = 0;
        uint32_t height = 0;
        std::string url;
        std::string profile;
        {
            std::lock_guard<std::mutex> lock(_mutex);
            width = static_cast<uint32_t>(_width);
            height = static_cast<uint32_t>(_height);
            url = _url;
            profile = _viewportProfile;
        }
        const uint32_t layoutHeight = static_cast<uint32_t>(layoutViewportHeight(
            static_cast<int>(width), static_cast<int>(height)));

        appendProbeLog(std::string(kTag) + " renderer wpe_loader_init begin");
        if (!_wpe.wpe_loader_init("libWPEBackend-fdo-1.0.so.1")) {
            failRenderer("wpe_loader_init failed for libWPEBackend-fdo-1.0.so.1");
            return;
        }
        appendProbeLog(std::string(kTag) + " renderer wpe_loader_init ok");
        if (_wpe.wpe_fdo_initialize_shm) {
            appendProbeLog(std::string(kTag) + " renderer wpe_fdo_initialize_shm begin");
            bool shmOk = _wpe.wpe_fdo_initialize_shm();
            appendProbeLog(std::string(kTag) + " renderer wpe_fdo_initialize_shm " + (shmOk ? "ok" : "failed"));
        }

        bool ownsContext = false;
        appendProbeLog(std::string(kTag) + " renderer g_main_context begin");
        void* context = _wpe.g_main_context_default ? _wpe.g_main_context_default() : nullptr;
        if (!context) {
            context = _wpe.g_main_context_new();
            ownsContext = true;
        }
        if (!context) {
            failRenderer("g_main_context failed");
            return;
        }
        appendProbeLog(std::string(kTag) + " renderer g_main_context " +
                       std::string(ownsContext ? "new" : "default"));

        appendProbeLog(std::string(kTag) + " renderer g_main_loop_new begin");
        _wpe.g_main_context_push_thread_default(context);
        void* loop = _wpe.g_main_loop_new(context, 0);
        if (!loop) {
            _wpe.g_main_context_pop_thread_default(context);
            if (ownsContext) _wpe.g_main_context_unref(context);
            failRenderer("g_main_loop_new failed");
            return;
        }
        appendProbeLog(std::string(kTag) + " renderer g_main_loop_new ok");

        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            _wpeContext = context;
            _wpeLoop = loop;
        }

        static const WpeViewBackendExportableFdoClient client = {
            &JSBrowserPlayer::exportBufferResourceCallback,
            &JSBrowserPlayer::exportDmabufResourceCallback,
            &JSBrowserPlayer::exportShmBufferCallback,
            nullptr,
            nullptr
        };

        appendProbeLog(std::string(kTag) + " renderer exportable create begin");
        void* exportable = _wpe.wpe_view_backend_exportable_fdo_create(&client, this, width, layoutHeight);
        appendProbeLog(std::string(kTag) + " renderer exportable create " + (exportable ? "ok" : "failed"));
        void* viewBackend = exportable ? _wpe.wpe_view_backend_exportable_fdo_get_view_backend(exportable) : nullptr;
        appendProbeLog(std::string(kTag) + " renderer viewBackend " + (viewBackend ? "ok" : "failed"));
        appendProbeLog(std::string(kTag) + " renderer web_view_backend_new begin");
        // Tie exportable lifetime to the WebKitWebViewBackend: when WebKit
        // finalizes the backend it will call this notify with `exportable` as
        // user data, which is the correct destroy path for a fdo exportable.
        // Calling exportable_destroy manually after webView unref races with
        // WebKit's own teardown and crashed the host.
        void* webViewBackend = viewBackend
            ? _wpe.webkit_web_view_backend_new(viewBackend,
                                               _wpe.wpe_view_backend_exportable_fdo_destroy,
                                               exportable)
            : nullptr;
        appendProbeLog(std::string(kTag) + " renderer web_view_backend_new " + (webViewBackend ? "ok" : "failed"));
        void* webContext = _wpe.webkit_web_context_get_default ? _wpe.webkit_web_context_get_default() : nullptr;
        appendProbeLog(std::string(kTag) + " renderer web_context " + (webContext ? "ok" : "null"));
        if (webContext && _wpe.webkit_web_context_set_sandbox_enabled) {
            _wpe.webkit_web_context_set_sandbox_enabled(webContext, 0);
        }
        applyWebContextPreferences(webContext);
        void* webView = nullptr;
        void* settings = nullptr;
        if (webViewBackend) {
            appendProbeLog(std::string(kTag) + " renderer web_view_new begin");
            if (_wpe.webkit_settings_new) {
                settings = _wpe.webkit_settings_new();
                configureWebSettings(settings, profile);
            }
            if (settings && _wpe.webkit_web_view_new_with_settings) {
                webView = _wpe.webkit_web_view_new_with_settings(webViewBackend, settings);
            } else {
                webView = (webContext && _wpe.webkit_web_view_new_with_context)
                    ? _wpe.webkit_web_view_new_with_context(webViewBackend, webContext)
                    : _wpe.webkit_web_view_new(webViewBackend);
            }
            if (settings && _wpe.g_object_unref) {
                _wpe.g_object_unref(settings);
            }
            appendProbeLog(std::string(kTag) + " renderer web_view_new " + (webView ? "ok" : "failed"));
        }

        if (!exportable || !viewBackend || !webViewBackend || !webView) {
            // If webViewBackend was created, unref-ing it fires the
            // destroy_notify we installed on creation, which already destroys
            // the exportable. Only destroy exportable manually when we never
            // got to create the backend.
            if (webViewBackend && _wpe.g_object_unref) {
                _wpe.g_object_unref(webViewBackend);
            } else if (exportable && _wpe.wpe_view_backend_exportable_fdo_destroy) {
                _wpe.wpe_view_backend_exportable_fdo_destroy(exportable);
            }
            clearRendererPointers();
            _wpe.g_main_loop_unref(loop);
            _wpe.g_main_context_pop_thread_default(context);
            if (ownsContext) _wpe.g_main_context_unref(context);
            failRenderer("failed to create WPE view backend/web view");
            return;
        }

        applyViewportProfileToWebView(webView, profile, static_cast<int>(width), static_cast<int>(height));

        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            _exportable = exportable;
            _viewBackend = viewBackend;
            _webViewBackend = webViewBackend;
            _webView = webView;
        }
        createVsyncSource(context);

        if (_wpe.g_signal_connect_data) {
            _wpe.g_signal_connect_data(webView, "decide-policy",
                                       reinterpret_cast<void*>(&JSBrowserPlayer::decidePolicyCallback),
                                       this, nullptr, 0);
            _wpe.g_signal_connect_data(webView, "load-changed",
                                       reinterpret_cast<void*>(&JSBrowserPlayer::loadChangedCallback),
                                       this, nullptr, 0);
            _wpe.g_signal_connect_data(webView, "load-failed",
                                       reinterpret_cast<void*>(&JSBrowserPlayer::loadFailedCallback),
                                       this, nullptr, 0);
            _wpe.g_signal_connect_data(webView, "load-failed-with-tls-errors",
                                       reinterpret_cast<void*>(&JSBrowserPlayer::tlsErrorsCallback),
                                       this, nullptr, 0);
            _wpe.g_signal_connect_data(webView, "mouse-target-changed",
                                       reinterpret_cast<void*>(&JSBrowserPlayer::mouseTargetChangedCallback),
                                       this, nullptr, 0);
        }

        _wpe.wpe_view_backend_dispatch_set_size(viewBackend, width, layoutHeight);
        if (_wpe.wpe_view_backend_dispatch_set_device_scale_factor) {
            _wpe.wpe_view_backend_dispatch_set_device_scale_factor(viewBackend, 1.0f);
            appendProbeLog(std::string(kTag) + " renderer device_scale_factor 1.00");
        }
        _wpe.wpe_view_backend_add_activity_state(
            viewBackend,
            wpe_view_activity_state_visible | wpe_view_activity_state_focused | wpe_view_activity_state_in_window);

        _rendererReady.store(true);
        publishState("running", "WPE renderer active");
        appendProbeLog(std::string(kTag) + " renderer running " +
                       std::to_string(width) + "x" + std::to_string(layoutHeight) +
                       " visible=" + std::to_string(width) + "x" + std::to_string(height) +
                       " profile=" + profile + " " + url);

        std::thread initialLoadThread([this, url]() {
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
            const uint32_t generation = beginLoad(url);
            postWebTask([this, url, generation]() {
                appendProbeLog(std::string(kTag) + " renderer initial_load begin " + url);
                if (_webView) {
                    loadWebContent(url, generation);
                    appendProbeLog(std::string(kTag) + " renderer initial_load posted");
                } else {
                    appendProbeLog(std::string(kTag) + " renderer initial_load skipped");
                }
            });
        });

        if (!_stopThread.load()) {
            _wpe.g_main_loop_run(loop);
        }
        if (initialLoadThread.joinable()) {
            initialLoadThread.join();
        }

        appendProbeLog(std::string(kTag) + " renderer thread stopping");
        destroyVsyncSource();

        if (_hardTeardown.load()) {
            // Deep cleanup path: the JS context was destroyed (app killed)
            // and the grace period expired without a re-open. Properly
            // tear down the WebView so the next mount starts fresh.
            // The destroy_notify on WebKitWebViewBackend automatically
            // destroys the fdo exportable (wpe_view_backend) when the
            // WebView is finalized.
            void* viewToDrop = nullptr;
            {
                std::lock_guard<std::mutex> lock(_rendererMutex);
                viewToDrop = _webView;
                _webView = nullptr;
                _viewBackend = nullptr;
                _webViewBackend = nullptr;
                _exportable = nullptr;
                _wpeLoop = nullptr;
                _wpeContext = nullptr;
            }
            if (viewToDrop && _wpe.g_object_unref) {
                appendProbeLog(std::string(kTag) +
                               " renderer teardown g_object_unref webView");
                _wpe.g_object_unref(viewToDrop);
                // unref posts cleanup tasks to the default GMainContext.
                // Drain them now so they don't linger and crash the next
                // mount (which would run them against freed memory).
                if (_wpe.g_main_context_iteration) {
                    int drained = 0;
                    while (_wpe.g_main_context_iteration(context, 0)) {
                        if (++drained > 100) break; // safety valve
                    }
                    appendProbeLog(std::string(kTag) +
                                   " renderer teardown drained " +
                                   std::to_string(drained) + " pending tasks");
                }
            }
        } else {
            // Soft shutdown: keep the WebView alive for fast resume within
            // the same app session. Hard teardown here would crash the host
            // when the framework re-opens the page without restarting the
            // miniapp process — WebKit's default WebContext is a process
            // singleton that cannot be re-initialised.
            appendProbeLog(std::string(kTag) + " renderer skip WPE object teardown");
            clearRendererPointers();
        }
        _wpe.g_main_loop_unref(loop);
        _wpe.g_main_context_pop_thread_default(context);
        if (ownsContext) _wpe.g_main_context_unref(context);
        appendProbeLog(std::string(kTag) + " renderer thread stopped");
    }

    void createVsyncSource(void* context)
    {
        // We no longer use a continuous vsync timer. Frame dispatch is
        // demand-driven: requestFrameBurst posts a one-shot tick via
        // g_main_context_invoke, and dispatchFrameTick re-posts itself as
        // long as frames are flowing. A slow heartbeat (2000 ms) keeps
        // requestAnimationFrame and CSS animations alive when the page is
        // active. All timer sources are destroyed in pauseRendering() so
        // the GLib main loop can sleep with zero sources attached — this
        // is what makes system suspend safe.
        createHeartbeatSource(context);
        _vsyncCounter = 0;
        appendProbeLog(std::string(kTag) + " renderer demand-driven dispatch active");
    }

    void createHeartbeatSource(void* context)
    {
        if (!_wpe.g_timeout_source_new || !_wpe.g_source_set_callback ||
            !_wpe.g_source_set_priority || !_wpe.g_source_attach) return;

        void* source = _wpe.g_timeout_source_new(2000);
        if (!source) return;
        _wpe.g_source_set_callback(source, &JSBrowserPlayer::heartbeatCallback, this, nullptr);
        _wpe.g_source_set_priority(source, -10); // lower priority than frame ticks
        guint sourceId = _wpe.g_source_attach(source, context);
        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            _heartbeatSource = source;
        }
        appendProbeLog(std::string(kTag) + " renderer heartbeat source attached id=" +
                       std::to_string(sourceId));
    }

    void destroyHeartbeatSource()
    {
        void* source = nullptr;
        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            source = _heartbeatSource;
            _heartbeatSource = nullptr;
        }
        if (!source) return;
        if (_wpe.g_source_destroy) _wpe.g_source_destroy(source);
        if (_wpe.g_source_unref) _wpe.g_source_unref(source);
        appendProbeLog(std::string(kTag) + " renderer heartbeat source destroyed");
    }

    void destroyVsyncSource()
    {
        // Legacy — now just destroys the heartbeat.
        destroyHeartbeatSource();
    }

    static int heartbeatCallback(void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self || self->_paused.load()) return 1; // keep timer, skip work

        // Detect suspend/resume by monitoring the gap between heartbeats.
        // The timer fires every 2000 ms; if the gap is > 5000 ms the
        // kernel suspended and resumed us. WPE child processes may have
        // survived the suspend cycle with stale SHM buffers — kill them
        // before they corrupt the DRM/dma-buf state and cause flickering
        // or permanent screen damage ("花屏").
        uint32_t now = monotonicTimeMs();
        uint32_t prev = self->_lastHeartbeatMs;
        self->_lastHeartbeatMs = now;
        if (prev != 0 && (now - prev) > 5000) {
            appendProbeLog(std::string(kTag) +
                           " suspend_resume_detected heartbeat_gap_ms=" +
                           std::to_string(now - prev));
            // Kill child processes so WebKit respawns them with fresh
            // SHM allocations on the next interaction. The DRM subsystem
            // resumes before userspace, so by the time this callback runs
            // the display pipeline is already re-initialised.
            terminateBrowserChildProcesses("suspend_resume");
            self->postWebTask([self]() {
                if (self->_webView && self->_wpe.webkit_web_view_stop_loading)
                    self->_wpe.webkit_web_view_stop_loading(self->_webView);
                if (self->_webView && self->_wpe.webkit_web_view_load_uri)
                    self->_wpe.webkit_web_view_load_uri(self->_webView, "about:blank");
            });
            self->_framePending.store(false);
            self->_frameBurstBudget.store(0);
            return 1;
        }

        // Check for pending deep cleanup (scheduled by OnGCCollect when the
        // JS context was destroyed). After a 5 s grace period with no re-open,
        // tear down the worker thread to free virtual memory and threads.
        if (self->_needsDeepCleanup.load()) {
            uint32_t elapsed = now - self->_deepCleanupScheduledMs;
            if (elapsed > 5000) {
                appendProbeLog(std::string(kTag) +
                               " deep_cleanup triggered elapsed_ms=" +
                               std::to_string(elapsed));
                self->deepCleanup();
                return 1;
            }
        }

        // Only dispatch if there's pending work — a slow heartbeat keeps
        // requestAnimationFrame from stalling forever on pages that use it.
        if (self->_framePending.load() || self->_frameBurstBudget.load() > 0) {
            self->scheduleFrameTick();
        }
        return 1; // G_SOURCE_CONTINUE
    }

    // Post a one-shot dispatchFrameTick to the WPE main loop. Idempotent:
    // if a tick is already scheduled, this is a no-op (the pending tick
    // will see the latest burst/frame_pending state).
    void scheduleFrameTick()
    {
        if (_frameTickScheduled.exchange(true)) return;
        void* ctx = nullptr;
        void (*invoke)(void*, GSourceFunc, void*) = nullptr;
        {
            std::lock_guard<std::mutex> lock(_rendererMutex);
            ctx = _wpeContext;
            invoke = _wpe.g_main_context_invoke;
        }
        if (!ctx || !invoke) {
            _frameTickScheduled.store(false);
            return;
        }
        std::function<void()>* task = new std::function<void()>([this]() {
            _frameTickScheduled.store(false);
            dispatchFrameTick();
        });
        invoke(ctx, &JSBrowserPlayer::runPostedTask, task);
    }

    void pauseRendering()
    {
        _paused.store(true);
        _framePending.store(false);
        _frameBurstBudget.store(0);
        _frameTickScheduled.store(false);
        // destroyHeartbeatSource must run on the main-loop thread.
        postWebTask([this]() {
            destroyHeartbeatSource();
        });
        // Kill WPE child processes so they do not hold SHM buffers / DRM
        // fds across a system suspend. Without this, the device may flicker
        // or exhibit ghost-touch after suspend+resume.
        terminateBrowserChildProcesses("pause");
        appendProbeLog(std::string(kTag) + " rendering paused (timers + children killed)");
    }

    void dispatchFrameTick()
    {
        if (_paused.load()) return;
        void* exportable = _exportable;
        if (!exportable || !_wpe.wpe_view_backend_exportable_fdo_dispatch_frame_complete) return;

        uint32_t tick = ++_vsyncCounter;
        bool pending = _framePending.exchange(false);
        int burstBefore = _frameBurstBudget.load();
        bool burstPending = burstBefore > 0;
        if (burstPending) {
            _frameBurstBudget.fetch_sub(1);
        }

        _wpe.wpe_view_backend_exportable_fdo_dispatch_frame_complete(exportable);

        // Re-check _framePending: copyShmFrame (called synchronously from
        // dispatch_frame_complete above) sets it when a new frame arrived.
        bool moreWork = _framePending.load() || _frameBurstBudget.load() > 0;
        if (moreWork) {
            scheduleFrameTick();
        }

        if (tick % kSurfaceHeartbeatTicks == 0 && !_paused.load()) {
            onDrawFrame.emit();
        }
        if (tick <= 3 || tick % 60 == 0) {
            appendProbeLog(std::string(kTag) + " vsync tick=" + std::to_string(tick) +
                           " pending=" + (pending ? "1" : "0") +
                           " burst=" + (burstPending ? "1" : "0") +
                           " demand=1 frames=" + std::to_string(_frameCounter.load()));
        }
    }

    void clearRendererPointers()
    {
        std::lock_guard<std::mutex> lock(_rendererMutex);
        _exportable = nullptr;
        _viewBackend = nullptr;
        _webViewBackend = nullptr;
        _webView = nullptr;
        _wpeLoop = nullptr;
        _wpeContext = nullptr;
        _heartbeatSource = nullptr;
    }

    void failRenderer(const std::string& message)
    {
        _lastError = message;
        _rendererReady.store(false);
        _running.store(false);
        appendProbeLog(std::string(kTag) + " renderer_failed " + message);
        publishState("renderer_failed", message);
        publishError(message);
    }

    static void exportBufferResourceCallback(void* data, void* buffer)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (self) self->handleUnsupportedBuffer("wl_resource", buffer);
    }

    static void exportDmabufResourceCallback(void* data, void* dmabuf)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (self) self->handleUnsupportedBuffer("dmabuf", dmabuf);
    }

    static void exportShmBufferCallback(void* data, void* exportedBuffer)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (self) self->copyShmFrame(exportedBuffer);
    }

    void handleUnsupportedBuffer(const char* kind, void*)
    {
        appendProbeLog(std::string(kTag) + " unsupported WPE frame buffer kind=" + kind);
    }

    int layoutViewportHeight(int width, int visibleHeight) const
    {
        (void)width;
        return std::max(1, visibleHeight);
    }

    double pageZoomLevel(int width, int visibleHeight, const std::string& profile) const
    {
        if (profile == "desktopFit") {
            if (width >= 700 && visibleHeight > 0 && visibleHeight <= 260) return 0.50;
            if (width >= 700 && visibleHeight > 0 && visibleHeight <= 360) return 0.68;
            return 1.0;
        }
        return 1.0;
    }

    uint64_t sampleFrameChecksum(const uint8_t* src,
                                 int32_t srcStride,
                                 int width,
                                 int height,
                                 uint32_t* nonWhiteSamples,
                                 uint32_t* sampleCount) const
    {
        uint64_t checksum = 1469598103934665603ULL;
        uint32_t nonWhite = 0;
        uint32_t count = 0;
        for (int y = 0; y < height; y += kFrameSampleStepY) {
            const uint8_t* row = src + static_cast<size_t>(y) * static_cast<size_t>(srcStride);
            for (int x = 0; x < width; x += kFrameSampleStepX) {
                const uint8_t* px = row + static_cast<size_t>(x) * 4;
                checksum ^= static_cast<uint64_t>(px[0]) |
                            (static_cast<uint64_t>(px[1]) << 8) |
                            (static_cast<uint64_t>(px[2]) << 16);
                checksum *= 1099511628211ULL;
                if (!(px[0] == 0xff && px[1] == 0xff && px[2] == 0xff)) {
                    ++nonWhite;
                }
                ++count;
            }
        }
        if (nonWhiteSamples) *nonWhiteSamples = nonWhite;
        if (sampleCount) *sampleCount = count;
        return checksum;
    }

    void copyFrameRowsOpaque(uint8_t* dst,
                             size_t dstStride,
                             const uint8_t* src,
                             int32_t srcStride,
                             int copyWidth,
                             int copyHeight)
    {
        const size_t rowBytes = static_cast<size_t>(copyWidth) * 4;
        for (int y = 0; y < copyHeight; ++y) {
            uint8_t* dstRow = dst + static_cast<size_t>(y) * dstStride;
            const uint8_t* srcRow = src + static_cast<size_t>(y) * static_cast<size_t>(srcStride);
            memcpy(dstRow, srcRow, rowBytes);
            uint32_t* dstPixels = reinterpret_cast<uint32_t*>(dstRow);
            for (int x = 0; x < copyWidth; ++x) {
                dstPixels[x] |= 0xff000000U;
            }
        }
    }

    bool replayCachedFrameLocked()
    {
        if (_lastFrameCache.empty() || _lastFrameCacheWidth <= 0 || _lastFrameCacheHeight <= 0 ||
            !_buffer || _width <= 0 || _height <= 0 ||
            _bufferSize < static_cast<size_t>(_width) * static_cast<size_t>(_height) * 4) {
            return false;
        }

        const int copyWidth = std::min(_width, _lastFrameCacheWidth);
        const int copyHeight = std::min(_height, _lastFrameCacheHeight);
        if (copyWidth <= 0 || copyHeight <= 0) return false;

        const size_t dstStride = static_cast<size_t>(_width) * 4;
        const size_t srcStride = static_cast<size_t>(_lastFrameCacheWidth) * 4;
        const size_t rowBytes = static_cast<size_t>(copyWidth) * 4;
        for (int y = 0; y < copyHeight; ++y) {
            uint8_t* dstRow = _buffer + static_cast<size_t>(y) * dstStride;
            const uint8_t* srcRow = _lastFrameCache.data() + static_cast<size_t>(y) * srcStride;
            memcpy(dstRow, srcRow, rowBytes);
        }

        _lastFrameChecksum = _lastFrameCacheChecksum;
        _lastFrameWidth = copyWidth;
        _lastFrameHeight = copyHeight;
        _sameFrameStreak = 0;
        _hasFrameSample = true;
        return true;
    }

    void updateFrameCacheLocked(const uint8_t* src,
                                int32_t srcStride,
                                int copyWidth,
                                int copyHeight,
                                uint64_t checksum,
                                uint32_t nonWhiteSamples)
    {
        if (!src || copyWidth <= 0 || copyHeight <= 0 || srcStride < copyWidth * 4) return;

        const uint32_t now = monotonicTimeMs();
        const bool sameGeometry = copyWidth == _lastFrameCacheWidth &&
                                  copyHeight == _lastFrameCacheHeight;
        if (!_lastFrameCache.empty() && sameGeometry &&
            checksum == _lastFrameCacheChecksum) {
            return;
        }
        if (!_lastFrameCache.empty() && sameGeometry &&
            _lastFrameCacheNonWhiteSamples > 0 &&
            now - _lastFrameCacheAtMs < kFrameCacheMinIntervalMs) {
            return;
        }

        const size_t cacheStride = static_cast<size_t>(copyWidth) * 4;
        const size_t cacheSize = cacheStride * static_cast<size_t>(copyHeight);
        try {
            _lastFrameCache.resize(cacheSize);
        } catch (...) {
            _lastFrameCache.clear();
            _lastFrameCacheWidth = 0;
            _lastFrameCacheHeight = 0;
            return;
        }

        for (int y = 0; y < copyHeight; ++y) {
            uint8_t* dstRow = _lastFrameCache.data() + static_cast<size_t>(y) * cacheStride;
            const uint8_t* srcRow = src + static_cast<size_t>(y) * static_cast<size_t>(srcStride);
            memcpy(dstRow, srcRow, cacheStride);
            uint32_t* dstPixels = reinterpret_cast<uint32_t*>(dstRow);
            for (int x = 0; x < copyWidth; ++x) {
                dstPixels[x] |= 0xff000000U;
            }
        }

        _lastFrameCacheWidth = copyWidth;
        _lastFrameCacheHeight = copyHeight;
        _lastFrameCacheChecksum = checksum;
        _lastFrameCacheNonWhiteSamples = nonWhiteSamples;
        _lastFrameCacheAtMs = now;
    }

    void copyShmFrame(void* exportedBuffer)
    {
        if (!exportedBuffer) return;
        void* shmBuffer = _wpe.wpe_fdo_shm_exported_buffer_get_shm_buffer(exportedBuffer);
        if (!shmBuffer) return;

        _wpe.wl_shm_buffer_begin_access(shmBuffer);
        uint8_t* src = static_cast<uint8_t*>(_wpe.wl_shm_buffer_get_data(shmBuffer));
        int32_t srcStride = _wpe.wl_shm_buffer_get_stride(shmBuffer);
        int32_t srcWidth = _wpe.wl_shm_buffer_get_width(shmBuffer);
        int32_t srcHeight = _wpe.wl_shm_buffer_get_height(shmBuffer);
        uint32_t format = _wpe.wl_shm_buffer_get_format ? _wpe.wl_shm_buffer_get_format(shmBuffer) : 0;

        const uint32_t nextFrameNumber = _frameCounter.load() + 1;
        const bool shouldLogFrame = nextFrameNumber <= 3 || nextFrameNumber % 60 == 0;
        bool validFrame = false;
        bool copied = false;
        bool frameChanged = false;
        uint64_t sampleChecksum = 1469598103934665603ULL;
        uint32_t nonWhiteSamples = 0;
        uint32_t sampleCount = 0;
        int sameFrameStreak = 0;
        int burstBefore = _frameBurstBudget.load();
        const bool forceCopyForBurst = false;
        {
            std::lock_guard<std::mutex> lock(_mutex);
            if (src && srcWidth > 0 && srcHeight > 0 && srcStride >= srcWidth * 4 &&
                _buffer && _width > 0 && _height > 0 &&
                _bufferSize >= static_cast<size_t>(_width) * static_cast<size_t>(_height) * 4) {
                const int copyWidth = std::min(_width, srcWidth);
                const int copyHeight = std::min(_height, srcHeight);
                const size_t dstStride = static_cast<size_t>(_width) * 4;
                validFrame = true;

                sampleChecksum = sampleFrameChecksum(src,
                                                     srcStride,
                                                     copyWidth,
                                                     copyHeight,
                                                     &nonWhiteSamples,
                                                     &sampleCount);
                frameChanged = !_hasFrameSample ||
                               sampleChecksum != _lastFrameChecksum ||
                               copyWidth != _lastFrameWidth ||
                               copyHeight != _lastFrameHeight;
                if (frameChanged) {
                    _sameFrameStreak = 0;
                    _lastFrameChecksum = sampleChecksum;
                    _lastFrameWidth = copyWidth;
                    _lastFrameHeight = copyHeight;
                    _hasFrameSample = true;
                } else {
                    ++_sameFrameStreak;
                }
                if (frameChanged || forceCopyForBurst) {
                    copyFrameRowsOpaque(_buffer, dstStride, src, srcStride, copyWidth, copyHeight);
                    updateFrameCacheLocked(src,
                                           srcStride,
                                           copyWidth,
                                           copyHeight,
                                           sampleChecksum,
                                           nonWhiteSamples);
                    copied = true;
                }
                sameFrameStreak = _sameFrameStreak;
            }
        }

        const bool requestNextFrame = validFrame &&
                                      (frameChanged ||
                                       burstBefore > 0 ||
                                       sameFrameStreak < kStableFrameSettleFrames);
        if (requestNextFrame) {
            _framePending.store(true);
        }
        _wpe.wl_shm_buffer_end_access(shmBuffer);

        if (_exportable) {
            _wpe.wpe_view_backend_exportable_fdo_dispatch_release_shm_exported_buffer(_exportable, exportedBuffer);
        }
        if (copied) {
            uint32_t frameNumber = _frameCounter.fetch_add(1) + 1;
            if (shouldLogFrame) {
                appendProbeLog(std::string(kTag) + " frame " + std::to_string(frameNumber) +
                               " " + std::to_string(srcWidth) + "x" + std::to_string(srcHeight) +
                               " stride=" + std::to_string(srcStride) +
                               " format=" + std::to_string(format) +
                               " samples=" + std::to_string(sampleCount) +
                               " nonwhite=" + std::to_string(nonWhiteSamples) +
                               " checksum=" + std::to_string(sampleChecksum) +
                               " burst=" + std::to_string(std::max(0, burstBefore)) +
                               " forced=" + (forceCopyForBurst && !frameChanged ? "1" : "0"));
            }
            if (!_paused.load()) {
                onDrawFrame.emit();
            }
        } else if (shouldLogFrame && sameFrameStreak == kStableFrameSettleFrames) {
            appendProbeLog(std::string(kTag) + " frame stable " +
                           std::to_string(srcWidth) + "x" + std::to_string(srcHeight) +
                           " checksum=" + std::to_string(sampleChecksum));
        }
    }

    void updateWebMetadata(void* webView)
    {
        if (!webView) return;
        const char* uri = _wpe.webkit_web_view_get_uri ? _wpe.webkit_web_view_get_uri(webView) : nullptr;
        const char* title = _wpe.webkit_web_view_get_title ? _wpe.webkit_web_view_get_title(webView) : nullptr;
        double progress = -1.0;
        if (_wpe.webkit_web_view_get_estimated_load_progress) {
            progress = _wpe.webkit_web_view_get_estimated_load_progress(webView);
        }

        std::lock_guard<std::mutex> lock(_mutex);
        if (uri && uri[0]) {
            std::string currentUri = uri;
            if (isAllowedNavigationUri(currentUri)) {
                _url = currentUri;
                if (shouldRememberNavigationUri(currentUri)) {
                    _lastGoodUrl = currentUri;
                }
            }
        }
        _title = title ? title : "";
        if (progress >= 0.0 && progress <= 1.0) {
            _progress = progress;
        } else if (progress > 1.0) {
            _progress = 1.0;
        } else if (progress < 0.0) {
            _progress = 0.0;
        }
    }

    void schedulePageMetricsProbe(const std::string& reason)
    {
        if (!_wpe.webkit_web_view_run_javascript ||
            !_wpe.webkit_web_view_run_javascript_finish ||
            !_wpe.webkit_javascript_result_get_js_value ||
            !_wpe.webkit_javascript_result_unref ||
            !_wpe.jsc_value_to_string) {
            return;
        }
        const uint32_t generation = _loadGeneration.load();
        std::thread([this, generation, reason]() {
            std::this_thread::sleep_for(std::chrono::milliseconds(900));
            if (!_running.load() || _loadGeneration.load() != generation) return;
            postWebTask([this, generation, reason]() {
                if (!_webView || _loadGeneration.load() != generation ||
                    !_wpe.webkit_web_view_run_javascript) {
                    return;
                }
                static const char* script = R"JS(
	(function(){
	function rect(sel){var e=document.querySelector(sel);if(!e)return null;var r=e.getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),cls:String(e.className||'')};}
	function videos(){var out=[];try{var list=document.querySelectorAll('video');for(var i=0;i<list.length&&i<4;i++){var v=list[i],r=v.getBoundingClientRect(),er=v.error;out.push({x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),paused:v.paused,ended:v.ended,muted:v.muted,controls:v.controls,ready:v.readyState,network:v.networkState,ct:Math.round((v.currentTime||0)*10)/10,dur:isFinite(v.duration)?Math.round(v.duration*10)/10:-1,src:v.currentSrc||v.src||'',err:er?er.code:0});}}catch(_){}return out;}
	if(document.activeElement&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName||'')&&document.activeElement.blur){document.activeElement.blur();}
	var uaData=navigator.userAgentData?{mobile:navigator.userAgentData.mobile}:null;
	var videoList=videos();
	return JSON.stringify({
href:location.href,
title:document.title,
ua:navigator.userAgent,
lang:navigator.language,
languages:navigator.languages,
iw:window.innerWidth,
ih:window.innerHeight,
ow:window.outerWidth,
oh:window.outerHeight,
dpr:window.devicePixelRatio,
docw:document.documentElement.clientWidth,
doch:document.documentElement.clientHeight,
body:document.body?String(document.body.className||''):'',
sbox:rect('.sbox'),
sb_form:rect('#sb_form'),
	q:rect('input[name=q],textarea[name=q],input[type=search]'),
	hp_body:rect('.hp_body'),
	videoCount:videoList.length,
	videos:videoList,
	uaData:uaData
	});
})()
)JS";
                appendProbeLog(std::string(kTag) + " page_metrics begin " + reason);
                _wpe.webkit_web_view_run_javascript(
                    _webView,
                    script,
                    nullptr,
                    &JSBrowserPlayer::javascriptProbeCallback,
                    this);
            });
        }).detach();
    }

    static void javascriptProbeCallback(void* webView, void* result, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self || !self->_wpe.webkit_web_view_run_javascript_finish) return;

        MiniappGError* error = nullptr;
        void* jsResult = self->_wpe.webkit_web_view_run_javascript_finish(webView, result, &error);
        if (!jsResult) {
            std::string message = "page_metrics failed";
            if (error) {
                message += " code=" + std::to_string(error->code);
                if (error->message) {
                    message += " message=";
                    message += error->message;
                }
                if (self->_wpe.g_error_free) self->_wpe.g_error_free(error);
            }
            appendProbeLog(std::string(kTag) + " " + message);
            return;
        }

        void* value = self->_wpe.webkit_javascript_result_get_js_value
            ? self->_wpe.webkit_javascript_result_get_js_value(jsResult)
            : nullptr;
        char* text = (value && self->_wpe.jsc_value_to_string)
            ? self->_wpe.jsc_value_to_string(value)
            : nullptr;
        if (text) {
            appendProbeLog(std::string(kTag) + " page_metrics " + text);
            if (self->_wpe.g_free) self->_wpe.g_free(text);
        } else {
            appendProbeLog(std::string(kTag) + " page_metrics empty");
        }
        if (self->_wpe.webkit_javascript_result_unref) {
            self->_wpe.webkit_javascript_result_unref(jsResult);
        }
    }

    bool blockExternalNavigation(const std::string& uri, const char* source, bool recover)
    {
        if (uri.empty() || isAllowedNavigationUri(uri)) return false;

        const std::string keepUrl = lastGoodUrl();
        appendProbeLog(std::string(kTag) + " external_scheme_blocked " + source + " " + uri);
        if (_webView && _wpe.webkit_web_view_stop_loading) {
            _wpe.webkit_web_view_stop_loading(_webView);
        }
        {
            std::lock_guard<std::mutex> lock(_mutex);
            _url = keepUrl;
            _progress = 1.0;
        }
        publishState("external_scheme_blocked", uri);

        if (!recover || !_webView) return true;
        if (_wpe.webkit_web_view_can_go_back && _wpe.webkit_web_view_go_back &&
            _wpe.webkit_web_view_can_go_back(_webView)) {
            appendProbeLog(std::string(kTag) + " external_scheme_recover go_back " + keepUrl);
            _wpe.webkit_web_view_go_back(_webView);
            return true;
        }
        if (_wpe.webkit_web_view_load_uri) {
            const uint32_t generation = beginLoad(keepUrl);
            appendProbeLog(std::string(kTag) + " external_scheme_recover reload " + keepUrl);
            loadWebContent(keepUrl, generation);
        }
        return true;
    }

    void installScrollHelper()
    {
        if (!_webView || !_wpe.webkit_web_view_run_javascript) return;
        static const char* script = R"JS(
(function(){
if(window.__miniappScrollVersion===3)return;
window.__miniappScrollVersion=3;
try{
  var st=document.getElementById('__miniapp_scroll_style');
  if(!st){st=document.createElement('style');st.id='__miniapp_scroll_style';st.textContent='html,body,*{scroll-behavior:auto!important;}';(document.head||document.documentElement).appendChild(st);}
}catch(_){}
window.__miniappScroll=function(x,y,dy){
function add(list,item){if(item&&list.indexOf(item)<0)list.push(item);}
function scrollNode(node,delta){
  if(!node)return false;
  var max=(node.scrollHeight||0)-(node.clientHeight||0);
  if(max<=1)return false;
  var before=node.scrollTop||0;
  var next=Math.max(0,Math.min(max,before+delta));
  if(next===before)return false;
  node.scrollTop=next;
  return true;
}
var iw=window.innerWidth||x+1,ih=window.innerHeight||y+1;
var ex=Math.max(0,Math.min(iw-1,x)),ey=Math.max(0,Math.min(ih-1,y));
var nodes=[],e=document.elementFromPoint?document.elementFromPoint(ex,ey):null;
while(e&&e.nodeType===1){add(nodes,e);e=e.parentElement;}
add(nodes,document.scrollingElement||document.documentElement||document.body);
add(nodes,document.documentElement);
add(nodes,document.body);
['.hp_cont','.hpl','.bottom_row','#scroll_cont','#vs_cont','main','[role=main]'].forEach(function(sel){
  try{add(nodes,document.querySelector(sel));}catch(_){}
});
	for(var i=0;i<nodes.length;i++){if(scrollNode(nodes[i],dy))return true;}
	try{window.scrollBy(0,dy);}catch(_){}
	return true;
	};
if(window.__miniappMediaVersion!==1){
window.__miniappMediaVersion=1;
function patchVideo(v){
  if(!v||v.__miniappVideoPatched)return;
  v.__miniappVideoPatched=1;
  try{v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','');v.setAttribute('x5-playsinline','');}catch(_){}
  try{v.controls=true;}catch(_){}
}
function patchVideos(){try{var list=document.querySelectorAll('video');for(var i=0;i<list.length;i++)patchVideo(list[i]);}catch(_){}}
window.__miniappPlayVideos=function(){
  patchVideos();
  try{var list=document.querySelectorAll('video');for(var i=0;i<list.length;i++){var p=list[i].play&&list[i].play();if(p&&p.catch)p.catch(function(){});}}catch(_){}
};
try{
  patchVideos();
  var obs=new MutationObserver(function(){patchVideos();});
  obs.observe(document.documentElement||document,{childList:true,subtree:true});
  ['click','touchend'].forEach(function(name){
    document.addEventListener(name,function(){setTimeout(window.__miniappPlayVideos,0);},true);
  });
}catch(_){}
}
	})()
	)JS";
        _wpe.webkit_web_view_run_javascript(_webView, script, nullptr, nullptr, nullptr);
        appendProbeLog(std::string(kTag) + " scroll_helper installed");
    }

    static int decidePolicyCallback(void*, void* decision, int type, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self || !decision) return 0;
        if (type != 0 && type != 1) return 0;
        if (!self->_wpe.webkit_navigation_policy_decision_get_navigation_action ||
            !self->_wpe.webkit_navigation_action_get_request ||
            !self->_wpe.webkit_uri_request_get_uri) {
            return 0;
        }

        void* navigationAction = self->_wpe.webkit_navigation_policy_decision_get_navigation_action(decision);
        void* request = navigationAction ? self->_wpe.webkit_navigation_action_get_request(navigationAction) : nullptr;
        const char* rawUri = request ? self->_wpe.webkit_uri_request_get_uri(request) : nullptr;
        std::string uri = rawUri ? rawUri : "";
        if (uri.empty() || isAllowedNavigationUri(uri)) return 0;

        appendProbeLog(std::string(kTag) + " external_scheme_blocked decide_policy " + uri);
        if (self->_wpe.webkit_policy_decision_ignore) {
            self->_wpe.webkit_policy_decision_ignore(decision);
        }
        self->publishState("external_scheme_blocked", uri);
        return 1;
    }

    static void loadChangedCallback(void* webView, int event, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self) return;
        const char* rawUri = self->_wpe.webkit_web_view_get_uri
            ? self->_wpe.webkit_web_view_get_uri(webView)
            : nullptr;
        std::string eventUri = rawUri ? rawUri : "";
        if (self->blockExternalNavigation(eventUri, "load_changed",
                                          event == WEBKIT_LOAD_COMMITTED ||
                                          event == WEBKIT_LOAD_FINISHED)) {
            return;
        }
        self->updateWebMetadata(webView);
        const char* name = "unknown";
        if (event == WEBKIT_LOAD_STARTED) name = "load_started";
        else if (event == WEBKIT_LOAD_REDIRECTED) name = "load_redirected";
        else if (event == WEBKIT_LOAD_COMMITTED) name = "load_committed";
        else if (event == WEBKIT_LOAD_FINISHED) name = "load_finished";
        if (event == WEBKIT_LOAD_STARTED || event == WEBKIT_LOAD_FINISHED) {
            std::lock_guard<std::mutex> lock(self->_mutex);
            self->_progress = event == WEBKIT_LOAD_FINISHED ? 1.0 : 0.0;
        }
        if (event == WEBKIT_LOAD_COMMITTED || event == WEBKIT_LOAD_FINISHED) {
            self->markLoadCompleted();
            self->requestFrameBurst(kLoadFrameBurst);
            self->installScrollHelper();
        }
        self->publishState(name, self->currentUrl());
        if (event == WEBKIT_LOAD_FINISHED) {
            self->schedulePageMetricsProbe(name);
        }
    }

    static int loadFailedCallback(void* webView, int, const char* uri, void* errorPtr, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self) return 0;
        std::string failedUri = uri ? uri : "";
        if (self->blockExternalNavigation(failedUri, "load_failed", false)) {
            self->markLoadCompleted();
            return 1;
        }
        self->updateWebMetadata(webView);
        std::string detail = failedUri;
        MiniappGError* error = static_cast<MiniappGError*>(errorPtr);
        if (error) {
            detail += " code=" + std::to_string(error->code);
            if (error->message) {
                detail += " message=";
                detail += error->message;
            }
        }
        self->markLoadCompleted();
        self->publishState("load_failed", detail);
        return 0;
    }

    static int tlsErrorsCallback(void*, const char* uri, void*, unsigned int errors, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self) return 1;
        std::string detail = uri ? uri : "";
        detail += " tls_errors=" + std::to_string(errors);
        appendProbeLog(std::string(kTag) + " tls_errors_ignored " + detail);
        self->publishState("tls_errors_ignored", detail);
        return 1;
    }

    static void mouseTargetChangedCallback(void*, void* hitTestResult, guint, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self || !hitTestResult || !self->_wpe.webkit_hit_test_result_context_is_editable) return;
        if (self->_wpe.webkit_hit_test_result_context_is_editable(hitTestResult)) {
            self->publishEditableHit();
        }
    }

    void publishEditableHit()
    {
        const uint32_t now = monotonicTimeMs();
        const uint32_t previous = _lastEditableHitMs;
        if (previous && static_cast<uint32_t>(now - previous) < 800) return;
        _lastEditableHitMs = now;

        // Store the active element in a global so insertText can find it
        // even after the keyboard overlay hides/shows the page and WebKit
        // moves focus away from the input field.
        if (_webView && _wpe.webkit_web_view_run_javascript) {
            _wpe.webkit_web_view_run_javascript(
                _webView,
                "(function(){var e=document.activeElement;if(e&&('value' in e))window.__miniappEl=e})()",
                nullptr, nullptr, nullptr);
        }

        // Include timestamp in detail so every emission produces a unique
        // payload. Without this the Vue handleNativeState dedup (based on
        // identical JSON strings) would drop every editable_hit after the
        // page stabilises (frame counter stops incrementing → all fields
        // in the state payload are identical → second tap silently ignored).
        publishState("editable_hit", std::to_string(now));
    }

    void postPointerClick(int x, int y)
    {
        postWebTask([this, x, y]() {
            if (!_viewBackend || !_wpe.wpe_view_backend_dispatch_pointer_event) return;
            requestFrameBurst(kInteractionFrameBurst);
            const uint32_t now = monotonicTimeMs();
            WpeInputPointerEvent motion;
            memset(&motion, 0, sizeof(motion));
            motion.type = wpe_input_pointer_event_type_motion;
            motion.time = now;
            motion.x = x;
            motion.y = y;
            _wpe.wpe_view_backend_dispatch_pointer_event(_viewBackend, &motion);

            WpeInputPointerEvent down;
            memset(&down, 0, sizeof(down));
            down.type = wpe_input_pointer_event_type_button;
            down.time = now + 1;
            down.x = x;
            down.y = y;
            down.button = 1;
            down.state = 1;
            down.modifiers = wpe_input_pointer_modifier_button1;
            _wpe.wpe_view_backend_dispatch_pointer_event(_viewBackend, &down);

            WpeInputPointerEvent up = down;
            up.time = now + 2;
            up.state = 0;
            up.modifiers = 0;
            _wpe.wpe_view_backend_dispatch_pointer_event(_viewBackend, &up);
        });
    }

    void postPointerScroll(int x, int y, int deltaY)
    {
        postWebTask([this, x, y, deltaY]() {
            if (!_viewBackend || !_wpe.wpe_view_backend_dispatch_axis_event) return;
            requestFrameBurst(kScrollFrameBurst);
            const uint32_t scrollCount = ++_pointerScrollCounter;
            if (scrollCount <= 8 || scrollCount % 20 == 0) {
                appendProbeLog(std::string(kTag) + " pointer_scroll " +
                               std::to_string(scrollCount) + " " +
                               std::to_string(x) + "," + std::to_string(y) +
                               " dy=" + std::to_string(deltaY));
            }
            const uint32_t now = monotonicTimeMs();
            if (_wpe.wpe_view_backend_dispatch_pointer_event) {
                WpeInputPointerEvent motion;
                memset(&motion, 0, sizeof(motion));
                motion.type = wpe_input_pointer_event_type_motion;
                motion.time = now;
                motion.x = x;
                motion.y = y;
                _wpe.wpe_view_backend_dispatch_pointer_event(_viewBackend, &motion);
            }

            WpeInputAxis2dEvent event;
            memset(&event, 0, sizeof(event));
            event.base.type = static_cast<WpeInputAxisEventType>(
                wpe_input_axis_event_type_mask_2d | wpe_input_axis_event_type_motion_smooth);
            event.base.time = now + 1;
            event.base.x = x;
            event.base.y = y;
            event.y_axis = static_cast<double>(deltaY);
            _wpe.wpe_view_backend_dispatch_axis_event(_viewBackend, &event.base);
            _framePending.store(true);
        });
    }

    void postDomScroll(int x, int y, int deltaY)
    {
        requestFrameBurst(kScrollFrameBurst);
        bool shouldSchedule = false;
        {
            std::lock_guard<std::mutex> lock(_scrollMutex);
            _domScrollX = x;
            _domScrollY = y;
            _domScrollDeltaY = clampInt(_domScrollDeltaY + deltaY, -1200, 1200);
            if (!_domScrollTaskPending) {
                _domScrollTaskPending = true;
                shouldSchedule = true;
            }
        }
        if (!shouldSchedule) return;

        postWebTask([this]() {
            runDomScrollBatch();
        });
    }

    void runDomScrollBatch()
    {
        if (!_webView || !_wpe.webkit_web_view_run_javascript) {
            finishDomScrollBatch();
            return;
        }

        int x = 0;
        int y = 0;
        int deltaY = 0;
        {
            std::lock_guard<std::mutex> lock(_scrollMutex);
            x = _domScrollX;
            y = _domScrollY;
            deltaY = _domScrollDeltaY;
            _domScrollDeltaY = 0;
        }
        if (deltaY == 0) {
            finishDomScrollBatch();
            return;
        }

        const uint32_t batchCount = ++_domScrollBatchCounter;
        if (batchCount <= 8 || batchCount % 20 == 0) {
            appendProbeLog(std::string(kTag) + " dom_scroll batch " +
                           std::to_string(batchCount) + " " +
                           std::to_string(x) + "," + std::to_string(y) +
                           " dy=" + std::to_string(deltaY));
        }

        int width = 0;
        int height = 0;
        {
            std::lock_guard<std::mutex> lock(_mutex);
            width = _width;
            height = _height;
        }
        const int sx = clampInt(x, 0, std::max(0, width - 1));
        const int sy = clampInt(y, 0, std::max(0, height - 1));

        char script[256];
        snprintf(script, sizeof(script), R"JS(
if(window.__miniappScroll)window.__miniappScroll(%d,%d,%d);else window.scrollBy(0,%d);
)JS", sx, sy, deltaY, deltaY);

        _wpe.webkit_web_view_run_javascript(
            _webView, script, nullptr, &JSBrowserPlayer::domScrollCallback, this);
        _framePending.store(true);
    }

    static void domScrollCallback(void* webView, void* result, void* data)
    {
        JSBrowserPlayer* self = static_cast<JSBrowserPlayer*>(data);
        if (!self) return;
        if (self->_wpe.webkit_web_view_run_javascript_finish) {
            MiniappGError* error = nullptr;
            void* jsResult = self->_wpe.webkit_web_view_run_javascript_finish(webView, result, &error);
            if (jsResult && self->_wpe.webkit_javascript_result_unref) {
                self->_wpe.webkit_javascript_result_unref(jsResult);
            }
            if (error && self->_wpe.g_error_free) {
                self->_wpe.g_error_free(error);
            }
        }
        self->finishDomScrollBatch();
    }

    void finishDomScrollBatch()
    {
        bool shouldSchedule = false;
        {
            std::lock_guard<std::mutex> lock(_scrollMutex);
            _domScrollTaskPending = false;
            if (_domScrollDeltaY != 0) {
                _domScrollTaskPending = true;
                shouldSchedule = true;
            }
        }
        if (shouldSchedule) {
            postWebTask([this]() {
                runDomScrollBatch();
            });
        }
    }

    void postTouchEvent(WpeInputTouchEventType type, int x, int y)
    {
        postWebTask([this, type, x, y]() {
            if (!_viewBackend || !_wpe.wpe_view_backend_dispatch_touch_event) return;
            requestFrameBurst(kScrollFrameBurst);
            const uint32_t now = monotonicTimeMs();
            WpeInputTouchEventRaw point;
            memset(&point, 0, sizeof(point));
            point.type = type;
            point.time = now;
            point.id = 0;
            point.x = x;
            point.y = y;

            WpeInputTouchEvent event;
            memset(&event, 0, sizeof(event));
            event.touchpoints = &point;
            event.touchpoints_length = 1;
            event.type = type;
            event.id = point.id;
            event.time = now;
            _wpe.wpe_view_backend_dispatch_touch_event(_viewBackend, &event);
        });
    }

private:
    std::mutex _mutex;
    int _width;
    int _height;
    uint8_t* _buffer;
    size_t _bufferSize;
    std::atomic<int> _frameIntervalMs;
    std::atomic<bool> _running;
    std::atomic<bool> _paused;
    std::atomic<bool> _stopThread;
    std::atomic<uint32_t> _loadGeneration;
    std::atomic<bool> _loadCompleted;
    std::thread _worker;
    std::string _url = "about:blank";
    std::string _lastGoodUrl;
    std::string _title;
    double _progress;
    std::string _viewportProfile;
    std::mutex _stateMutex;
    std::string _lastStateName;
    std::string _lastStateDetail;
    std::string _lastStatePayload;

    std::mutex _probeMutex;
    bool _abiChecked;
    bool _abiOk;
    std::string _lastError;
    std::vector<void*> _handles;

    std::mutex _rendererMutex;
    WpeRuntimeSymbols _wpe;
    void* _wpeContext = nullptr;
    void* _wpeLoop = nullptr;
    void* _exportable = nullptr;
    void* _viewBackend = nullptr;
    void* _webViewBackend = nullptr;
    void* _webView = nullptr;
    void* _heartbeatSource = nullptr;
    std::atomic<bool> _frameTickScheduled{false};
    std::atomic<bool> _needsDeepCleanup{false};
    std::atomic<bool> _hardTeardown{false};
    uint32_t _deepCleanupScheduledMs = 0;
    std::atomic<bool> _rendererReady;
    std::atomic<bool> _framePending{false};
    std::atomic<int> _frameBurstBudget{0};
    std::mutex _scrollMutex;
    bool _domScrollTaskPending = false;
    int _domScrollX = 0;
    int _domScrollY = 0;
    int _domScrollDeltaY = 0;
    std::atomic<uint32_t> _pointerScrollCounter{0};
    std::atomic<uint32_t> _domScrollBatchCounter{0};

    std::atomic<uint32_t> _frameCounter;
    uint32_t _vsyncCounter = 0;
    uint32_t _lastEditableHitMs;
    uint32_t _lastRenderActivityMs = 0;
    uint32_t _lastHeartbeatMs = 0;
    uint64_t _lastFrameChecksum;
    int _lastFrameWidth;
    int _lastFrameHeight;
    int _sameFrameStreak;
    bool _hasFrameSample;
    std::vector<uint8_t> _lastFrameCache;
    int _lastFrameCacheWidth;
    int _lastFrameCacheHeight;
    uint64_t _lastFrameCacheChecksum;
    uint32_t _lastFrameCacheNonWhiteSamples;
    uint32_t _lastFrameCacheAtMs;
};

void browser_probe_abi_on_load()
{
    static std::mutex probeMutex;
    static bool didProbe = false;
    std::lock_guard<std::mutex> lock(probeMutex);
    if (didProbe) return;
    didProbe = true;

    appendProbeLog(std::string(kTag) + " preload probe requested");
    JSBrowserPlayer probe;
    if (probe.runAbiProbeForLoader()) {
        appendProbeLog(std::string(kTag) + " state abi_ok preload probe passed");
        return;
    }
    appendProbeLog(std::string(kTag) + " state abi_failed " + probe.lastError());
}

// Singleton accessor. Called from createBrowserPlayer on every module init
// so we can reset transient state before the new JS context binds methods on
// the player. Returns the same cpp object for the entire process lifetime —
// we never destroy the WPE renderer because WebKit's default WebContext +
// default GMainContext cannot be re-initialised within one process.
static JSBrowserPlayer* getOrInitBrowserPlayerSingleton()
{
    static std::mutex s_mutex;
    static JSBrowserPlayer* s_player = nullptr;
    std::lock_guard<std::mutex> lock(s_mutex);
    if (!s_player) {
        s_player = new JSBrowserPlayer();
        s_player->REF();
        appendProbeLog(std::string(kTag) + " webuiPlayer process singleton created");
    } else {
        // The previous JS context is gone — drop renderer state so the new
        // page starts fresh.
        appendProbeLog(std::string(kTag) +
                       " webuiPlayer singleton reuse, soft-resetting renderer state disabled_before=" +
                       (s_player->isJSCallDisabled() ? "1" : "0"));
        s_player->forceShutdownForRebuild();
        // Clear the cached JS ctx pointer so the SDK's attach path treats the
        // upcoming NewObject() call as a fresh attach (and re-enables JS
        // dispatch). Without this the singleton stays stuck in the
        // "js call is disabled" state on the second miniapp launch.
        s_player->resetJSContextForReuse();
        appendProbeLog(std::string(kTag) +
                       " webuiPlayer singleton resetJSContextForReuse disabled_after=" +
                       (s_player->isJSCallDisabled() ? "1" : "0"));
    }
    return s_player;
}

static JSValue createBrowserPlayer(JQModuleEnv* env)
{
    appendProbeLog(std::string(kTag) + " createBrowserPlayer enter env=" +
                   (env ? "ok" : "null"));
    // Force the singleton's lifecycle reset here (independent of the
    // setObjectCreator lambda firing). This way we always clear state before
    // the new module binds JS methods, even if the runtime decides to skip
    // the creator for any reason.
    JSBrowserPlayer* singleton = getOrInitBrowserPlayerSingleton();
    JQFunctionTemplateRef tpl = JQFunctionTemplate::New(env, "webuiPlayer");
    tpl->InstanceTemplate()->setObjectCreator([singleton]() {
        // High-visibility: both log channels in case probe log isn't flushing.
        LOGI("%s webuiPlayer creator lambda fired disabled_before=%d", kTag,
             singleton->isJSCallDisabled() ? 1 : 0);
        appendProbeLog(std::string(kTag) +
                       " webuiPlayer creator lambda fired disabled_before=" +
                       (singleton->isJSCallDisabled() ? "1" : "0"));
        return singleton;
    });

    tpl->SetProtoMethod("setVideoInfo", &JSBrowserPlayer::setVideoInfo);
    tpl->SetProtoMethod("setImageDataBuffer", &JSBrowserPlayer::setImageDataBuffer);
    tpl->SetProtoMethod("setFrameInterval", &JSBrowserPlayer::setFrameInterval);
    tpl->SetProtoMethod("setViewportProfile", &JSBrowserPlayer::setViewportProfile);
    tpl->SetProtoMethod("start", &JSBrowserPlayer::start);
    tpl->SetProtoMethod("stop", &JSBrowserPlayer::stop);
    tpl->SetProtoMethod("shutdown", &JSBrowserPlayer::shutdown);
    tpl->SetProtoMethod("terminateChildren", &JSBrowserPlayer::terminateChildren);
    tpl->SetProtoMethod("loadUrl", &JSBrowserPlayer::loadUrl);
    tpl->SetProtoMethod("goBack", &JSBrowserPlayer::goBack);
    tpl->SetProtoMethod("goForward", &JSBrowserPlayer::goForward);
    tpl->SetProtoMethod("reload", &JSBrowserPlayer::reload);
    tpl->SetProtoMethod("stopLoading", &JSBrowserPlayer::stopLoading);
    tpl->SetProtoMethod("dispatchClick", &JSBrowserPlayer::dispatchClick);
    tpl->SetProtoMethod("dispatchScroll", &JSBrowserPlayer::dispatchScroll);
    tpl->SetProtoMethod("dispatchScrollEnd", &JSBrowserPlayer::dispatchScrollEnd);
    tpl->SetProtoMethod("dispatchDomScroll", &JSBrowserPlayer::dispatchDomScroll);
    tpl->SetProtoMethod("dispatchTouchStart", &JSBrowserPlayer::dispatchTouchStart);
    tpl->SetProtoMethod("dispatchTouchMove", &JSBrowserPlayer::dispatchTouchMove);
    tpl->SetProtoMethod("dispatchTouchEnd", &JSBrowserPlayer::dispatchTouchEnd);
    tpl->SetProtoMethod("insertText", &JSBrowserPlayer::insertText);
    tpl->SetProtoMethod("isRunning", &JSBrowserPlayer::isRunning);
    tpl->SetProtoMethod("getState", &JSBrowserPlayer::getState);
    tpl->SetProtoMethod("getFrameCounter", &JSBrowserPlayer::getFrameCounter);
    tpl->PrototypeTemplate()->Set("onDrawFrame", &JSBrowserPlayer::onDrawFrame);
    tpl->PrototypeTemplate()->Set("onStateChanged", &JSBrowserPlayer::onStateChanged);
    tpl->PrototypeTemplate()->Set("onError", &JSBrowserPlayer::onError);

    return tpl->CallConstructor();
}

void webui_init(JQModuleEnv* env)
{
    appendProbeLog(std::string(kTag) + " webui_init module import");
    env->setModuleExport("webuiPlayer", createBrowserPlayer(env));
    appendProbeLog(std::string(kTag) + " webui_init webuiPlayer exported");
}

}  // namespace webui

#include "DanmakuOverlay.h"

#include <algorithm>
#include <cerrno>
#include <cmath>
#include <cstring>
#include <dlfcn.h>
#include <fcntl.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <unistd.h>
// drm.h uses `virtual` as a struct member name, which is a C++ keyword.
#define virtual drm_virtual_member
#include <drm/drm.h>
#undef virtual
#include <drm/drm_mode.h>

#ifdef LOLI_HAVE_FREETYPE_HEADERS
#include <ft2build.h>
#include FT_FREETYPE_H
#endif

// libdrm headers are intentionally not required by the cross sysroot.  These
// ABI declarations are the stable public structs used by libdrm 2.x.
struct drmModeRes { int count_fbs; uint32_t* fbs; int count_crtcs; uint32_t* crtcs; int count_connectors; uint32_t* connectors; int count_encoders; uint32_t* encoders; uint32_t min_width, max_width, min_height, max_height; };
struct drmModePlaneRes { uint32_t count_planes; uint32_t* planes; };
struct drmModePlane { uint32_t count_formats; uint32_t* formats; uint32_t plane_id, crtc_id, fb_id, crtc_x, crtc_y, x, y; uint32_t possible_crtcs, gamma_size; };
struct drmModePropertyEnum { uint64_t value; char name[32]; };
struct drmModePropertyRes { uint32_t prop_id, flags; char name[32]; int count_values; uint64_t* values; int count_enums; drmModePropertyEnum* enums; int count_blobs; uint32_t* blob_ids; };
struct drmModeObjectProperties { uint32_t count_props; uint32_t* props; uint64_t* prop_values; };

namespace {
constexpr uint32_t FOURCC_AR24 = 0x34325241u;
constexpr uint32_t DRM_MODE_OBJECT_PLANE_LOCAL = 0xeeeeeeeeu;

struct DrmApi {
    void* handle = nullptr;
    drmModeRes* (*getResources)(int) = nullptr;
    void (*freeResources)(drmModeRes*) = nullptr;
    drmModePlaneRes* (*getPlaneResources)(int) = nullptr;
    void (*freePlaneResources)(drmModePlaneRes*) = nullptr;
    drmModePlane* (*getPlane)(int, uint32_t) = nullptr;
    void (*freePlane)(drmModePlane*) = nullptr;
    drmModeObjectProperties* (*getObjectProperties)(int, uint32_t, uint32_t) = nullptr;
    void (*freeObjectProperties)(drmModeObjectProperties*) = nullptr;
    drmModePropertyRes* (*getProperty)(int, uint32_t) = nullptr;
    void (*freeProperty)(drmModePropertyRes*) = nullptr;
    int (*objectSetProperty)(int, uint32_t, uint32_t, uint32_t, uint64_t) = nullptr;
    int (*addFB2)(int, uint32_t, uint32_t, uint32_t, const uint32_t[4], const uint32_t[4], const uint32_t[4], uint32_t*, uint32_t) = nullptr;
    int (*rmFB)(int, uint32_t) = nullptr;
    int (*setPlane)(int, uint32_t, uint32_t, uint32_t, uint32_t, int32_t, int32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t) = nullptr;
    bool load() {
        if (handle) return true;
        handle = dlopen("libdrm.so.2", RTLD_NOW | RTLD_LOCAL);
        if (!handle) return false;
#define LOAD_DRM(member, symbol) member = reinterpret_cast<decltype(member)>(dlsym(handle, symbol))
        LOAD_DRM(getResources, "drmModeGetResources"); LOAD_DRM(freeResources, "drmModeFreeResources");
        LOAD_DRM(getPlaneResources, "drmModeGetPlaneResources"); LOAD_DRM(freePlaneResources, "drmModeFreePlaneResources");
        LOAD_DRM(getPlane, "drmModeGetPlane"); LOAD_DRM(freePlane, "drmModeFreePlane");
        LOAD_DRM(getObjectProperties, "drmModeObjectGetProperties"); LOAD_DRM(freeObjectProperties, "drmModeFreeObjectProperties");
        LOAD_DRM(getProperty, "drmModeGetProperty"); LOAD_DRM(freeProperty, "drmModeFreeProperty");
        LOAD_DRM(objectSetProperty, "drmModeObjectSetProperty"); LOAD_DRM(addFB2, "drmModeAddFB2");
        LOAD_DRM(rmFB, "drmModeRmFB"); LOAD_DRM(setPlane, "drmModeSetPlane");
#undef LOAD_DRM
        return getResources && freeResources && getPlaneResources && freePlaneResources && getPlane && freePlane
            && getObjectProperties && freeObjectProperties && getProperty && freeProperty
            && objectSetProperty && addFB2 && rmFB && setPlane;
    }
};

struct PropertyInfo { uint32_t id = 0; uint64_t value = 0; };
static PropertyInfo propertyByName(DrmApi& api, int fd, uint32_t object, const char* name) {
    PropertyInfo result;
    drmModeObjectProperties* props = api.getObjectProperties(fd, object, DRM_MODE_OBJECT_PLANE_LOCAL);
    if (!props) return result;
    for (uint32_t i = 0; i < props->count_props; ++i) {
        drmModePropertyRes* prop = api.getProperty(fd, props->props[i]);
        if (prop) {
            if (std::strncmp(prop->name, name, sizeof(prop->name)) == 0) { result.id = prop->prop_id; result.value = props->prop_values[i]; }
            api.freeProperty(prop);
        }
        if (result.id) break;
    }
    api.freeObjectProperties(props);
    return result;
}

static uint8_t clampByte(int value) { return static_cast<uint8_t>(std::max(0, std::min(255, value))); }
}

struct DanmakuOverlay::Impl {
    DrmApi drm;
    int fd = -1;
    uint32_t crtc = 0, plane = 0, videoPlane = 0;
    uint32_t videoZProp = 0, overlayZProp = 0;
    uint64_t oldVideoZ = 0, oldOverlayZ = 0;
    int nativeW = 0, nativeH = 0;
    Config config;
    struct Buffer { uint32_t handle = 0, pitch = 0, size = 0, fb = 0; void* map = MAP_FAILED; } buffers[2];
    int front = 0;
    bool configured = false, clearSubmitted = false;
#ifdef LOLI_HAVE_FREETYPE_HEADERS
    void* ftHandle = nullptr;
    FT_Library ft = nullptr;
    FT_Face face = nullptr;
    FT_Error (*FT_Init_FreeType_p)(FT_Library*) = nullptr;
    FT_Error (*FT_New_Face_p)(FT_Library, const char*, FT_Long, FT_Face*) = nullptr;
    FT_Error (*FT_Set_Pixel_Sizes_p)(FT_Face, FT_UInt, FT_UInt) = nullptr;
    FT_Error (*FT_Load_Char_p)(FT_Face, FT_ULong, FT_Int32) = nullptr;
    FT_Error (*FT_Done_Face_p)(FT_Face) = nullptr;
    FT_Error (*FT_Done_FreeType_p)(FT_Library) = nullptr;
#endif

    bool createBuffer(Buffer& b) {
        drm_mode_create_dumb create{}; create.width = nativeW; create.height = nativeH; create.bpp = 32;
        if (ioctl(fd, DRM_IOCTL_MODE_CREATE_DUMB, &create) != 0) return false;
        b.handle = create.handle; b.pitch = create.pitch; b.size = create.size;
        uint32_t handles[4] = { b.handle, 0, 0, 0 }, pitches[4] = { b.pitch, 0, 0, 0 }, offsets[4] = {0,0,0,0};
        if (drm.addFB2(fd, nativeW, nativeH, FOURCC_AR24, handles, pitches, offsets, &b.fb, 0) != 0) return false;
        drm_mode_map_dumb map{}; map.handle = b.handle;
        if (ioctl(fd, DRM_IOCTL_MODE_MAP_DUMB, &map) != 0) return false;
        b.map = mmap(nullptr, b.size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, map.offset);
        return b.map != MAP_FAILED;
    }
    void destroyBuffer(Buffer& b) {
        if (b.map != MAP_FAILED) { munmap(b.map, b.size); b.map = MAP_FAILED; }
        if (b.fb) { drm.rmFB(fd, b.fb); b.fb = 0; }
        if (b.handle) { drm_mode_destroy_dumb destroy{}; destroy.handle = b.handle; ioctl(fd, DRM_IOCTL_MODE_DESTROY_DUMB, &destroy); b.handle = 0; }
    }
    bool loadFont() {
#ifdef LOLI_HAVE_FREETYPE_HEADERS
        ftHandle = dlopen("/usr/lib/libfreetype.so.6.17.4", RTLD_NOW | RTLD_LOCAL);
        if (!ftHandle) ftHandle = dlopen("libfreetype.so.6", RTLD_NOW | RTLD_LOCAL);
        if (!ftHandle) return false;
#define LOAD_FT(name) name##_p = reinterpret_cast<decltype(name##_p)>(dlsym(ftHandle, #name))
        LOAD_FT(FT_Init_FreeType); LOAD_FT(FT_New_Face); LOAD_FT(FT_Set_Pixel_Sizes); LOAD_FT(FT_Load_Char); LOAD_FT(FT_Done_Face); LOAD_FT(FT_Done_FreeType);
#undef LOAD_FT
        if (!FT_Init_FreeType_p || !FT_New_Face_p || !FT_Set_Pixel_Sizes_p || !FT_Load_Char_p) return false;
        if (FT_Init_FreeType_p(&ft) != 0) return false;
        const char* fonts[] = { "/etc/miniapp/resources/fonts/HarmonyOS_Sans_SC_Regular.ttf", "/etc/miniapp/resources/fonts/Alibaba-PuHuiTi-Regular.otf", "/oem/secondary/etc/miniapp/resources/fonts/NotoSansSC-Regular.otf", nullptr };
        for (int i = 0; fonts[i]; ++i) if (FT_New_Face_p(ft, fonts[i], 0, &face) == 0) return true;
#endif
        return false;
    }
    void unloadFont() {
#ifdef LOLI_HAVE_FREETYPE_HEADERS
        if (face && FT_Done_Face_p) FT_Done_Face_p(face);
        face = nullptr;
        if (ft && FT_Done_FreeType_p) FT_Done_FreeType_p(ft);
        ft = nullptr;
        if (ftHandle) dlclose(ftHandle);
        ftHandle = nullptr;
#endif
    }
    void putPixel(uint32_t* pixels, int lx, int ly, uint32_t rgba, uint8_t alpha) {
        if (lx < config.visibleLeft || ly < config.visibleTop || lx >= config.visibleLeft + config.visibleWidth || ly >= config.visibleTop + config.visibleHeight) return;
        int nx = lx, ny = ly;
        if (config.rotation == 270) { nx = ly; ny = config.screenWidth - 1 - lx; }
        else if (config.rotation == 90) { nx = config.screenHeight - 1 - ly; ny = lx; }
        else if (config.rotation == 180) { nx = config.screenWidth - 1 - lx; ny = config.screenHeight - 1 - ly; }
        if (nx < 0 || ny < 0 || nx >= nativeW || ny >= nativeH) return;
        uint8_t a = static_cast<uint8_t>((static_cast<unsigned>(alpha) * ((rgba >> 24) & 0xffu)) / 255u);
        uint8_t r = static_cast<uint8_t>((((rgba >> 16) & 0xffu) * a) / 255u), g = static_cast<uint8_t>((((rgba >> 8) & 0xffu) * a) / 255u), b = static_cast<uint8_t>(((rgba & 0xffu) * a) / 255u);
        pixels[static_cast<size_t>(ny) * (buffers[1-front].pitch / 4) + nx] = (static_cast<uint32_t>(a) << 24) | (static_cast<uint32_t>(r) << 16) | (static_cast<uint32_t>(g) << 8) | b;
    }
    static uint32_t nextCodepoint(const std::string& s, size_t& p) {
        unsigned char c = static_cast<unsigned char>(s[p++]);
        if (c < 0x80) return c;
        int n = (c & 0xe0) == 0xc0 ? 1 : ((c & 0xf0) == 0xe0 ? 2 : ((c & 0xf8) == 0xf0 ? 3 : -1));
        uint32_t cp = n == 1 ? c & 0x1f : (n == 2 ? c & 0x0f : (n == 3 ? c & 0x07 : 0xfffd));
        if (n < 0 || p + static_cast<size_t>(n) > s.size()) return 0xfffd;
        for (int i = 0; i < n; ++i) { unsigned char d = static_cast<unsigned char>(s[p++]); if ((d & 0xc0) != 0x80) return 0xfffd; cp = (cp << 6) | (d & 0x3f); }
        return cp;
    }
    void drawText(uint32_t* pixels, const Item& item) {
#ifdef LOLI_HAVE_FREETYPE_HEADERS
        if (!face) return;
        int size = std::max(9, std::min(28, item.fontSize)); FT_Set_Pixel_Sizes_p(face, 0, size);
        int penX = static_cast<int>(std::lround(item.left)); int baseline = static_cast<int>(std::lround(item.top)) + size;
        size_t p = 0; int glyphs = 0; const uint8_t overall = clampByte(static_cast<int>(item.opacity * 255.0f));
        while (p < item.text.size() && glyphs++ < 80 && penX < config.visibleLeft + config.visibleWidth) {
            uint32_t cp = nextCodepoint(item.text, p);
            if (FT_Load_Char_p(face, cp, FT_LOAD_RENDER) != 0) continue;
            FT_GlyphSlot slot = face->glyph; FT_Bitmap& bm = slot->bitmap;
            int gx = penX + slot->bitmap_left, gy = baseline - slot->bitmap_top;
            for (int y = 0; y < static_cast<int>(bm.rows); ++y) for (int x = 0; x < static_cast<int>(bm.width); ++x) {
                uint8_t cov = bm.buffer[y * bm.pitch + x]; if (!cov) continue;
                uint8_t a = static_cast<uint8_t>((static_cast<unsigned>(cov) * overall) / 255u);
                putPixel(pixels, gx + x - 1, gy + y, 0xff000000u, static_cast<uint8_t>(a * 3 / 4));
                putPixel(pixels, gx + x + 1, gy + y, 0xff000000u, static_cast<uint8_t>(a * 3 / 4));
                putPixel(pixels, gx + x, gy + y - 1, 0xff000000u, static_cast<uint8_t>(a * 3 / 4));
                putPixel(pixels, gx + x, gy + y + 1, 0xff000000u, static_cast<uint8_t>(a * 3 / 4));
            }
            for (int y = 0; y < static_cast<int>(bm.rows); ++y) for (int x = 0; x < static_cast<int>(bm.width); ++x) {
                uint8_t cov = bm.buffer[y * bm.pitch + x]; if (!cov) continue;
                uint8_t a = static_cast<uint8_t>((static_cast<unsigned>(cov) * overall) / 255u);
                putPixel(pixels, gx + x, gy + y, item.color, a);
            }
            penX += static_cast<int>(slot->advance.x >> 6);
        }
#else
        (void)pixels; (void)item;
#endif
    }
};

DanmakuOverlay::DanmakuOverlay() : impl_(new Impl) {}
DanmakuOverlay::~DanmakuOverlay() { release(); }

bool DanmakuOverlay::configure(int drmFd, const Config& config, std::string& error) {
    if (impl_->configured && config.screenWidth == impl_->config.screenWidth && config.screenHeight == impl_->config.screenHeight && config.rotation == impl_->config.rotation) {
        impl_->config = config;
        // GstVideoOverlay and this overlay are updated on different threads.
        // A second drmModeSetPlane while kmssink changes its rectangle can
        // transiently fail with EBUSY and must not disable danmaku for the
        // rest of the playback session. Both dumb buffers are shared scanout
        // memory, so clearing them is enough here; the next scheduled frame
        // performs the only required plane flip for the new generation.
        for (auto& buffer : impl_->buffers) {
            if (buffer.map != MAP_FAILED && buffer.size > 0) std::memset(buffer.map, 0, buffer.size);
        }
        impl_->clearSubmitted = true;
        error.clear();
        return true;
    }
    release();
    if (drmFd < 0 || config.screenWidth <= 0 || config.screenHeight <= 0 || config.visibleWidth <= 0 || config.visibleHeight <= 0) { error = "invalid_config"; return false; }
    if (!impl_->drm.load()) { error = "libdrm_unavailable"; return false; }
    impl_->fd = dup(drmFd); if (impl_->fd < 0) { error = "drm_dup_failed"; return false; }
    impl_->config = config;
    drmModeRes* res = impl_->drm.getResources(impl_->fd); drmModePlaneRes* planes = impl_->drm.getPlaneResources(impl_->fd);
    if (!res || !planes || res->count_crtcs <= 0) { if (res) impl_->drm.freeResources(res); if (planes) impl_->drm.freePlaneResources(planes); error = "drm_resources"; release(); return false; }
    impl_->crtc = res->crtcs[0]; int crtcIndex = 0;
    for (int c = 0; c < res->count_crtcs; ++c) if (res->crtcs[c] == impl_->crtc) crtcIndex = c;
    impl_->nativeW = config.rotation == 90 || config.rotation == 270 ? config.screenHeight : config.screenWidth;
    impl_->nativeH = config.rotation == 90 || config.rotation == 270 ? config.screenWidth : config.screenHeight;
    for (uint32_t i = 0; i < planes->count_planes; ++i) {
        drmModePlane* p = impl_->drm.getPlane(impl_->fd, planes->planes[i]); if (!p) continue;
        if (p->crtc_id == impl_->crtc && p->fb_id != 0) {
            PropertyInfo type = propertyByName(impl_->drm, impl_->fd, p->plane_id, "type");
            if (type.value == 0) impl_->videoPlane = p->plane_id;
        }
        impl_->drm.freePlane(p);
    }
    for (uint32_t i = 0; i < planes->count_planes && !impl_->plane; ++i) {
        drmModePlane* p = impl_->drm.getPlane(impl_->fd, planes->planes[i]); if (!p) continue;
        bool ar24 = false; for (uint32_t f = 0; f < p->count_formats; ++f) if (p->formats[f] == FOURCC_AR24) ar24 = true;
        PropertyInfo type = propertyByName(impl_->drm, impl_->fd, p->plane_id, "type");
        if (p->fb_id == 0 && (p->possible_crtcs & (1u << crtcIndex)) && ar24 && type.value == 0 && p->plane_id != impl_->videoPlane) impl_->plane = p->plane_id;
        impl_->drm.freePlane(p);
    }
    impl_->drm.freePlaneResources(planes); impl_->drm.freeResources(res);
    if (!impl_->plane || !impl_->videoPlane) { error = "overlay_plane_unavailable"; release(); return false; }
    PropertyInfo vz = propertyByName(impl_->drm, impl_->fd, impl_->videoPlane, "zpos"); PropertyInfo oz = propertyByName(impl_->drm, impl_->fd, impl_->plane, "zpos");
    impl_->videoZProp = vz.id; impl_->overlayZProp = oz.id; impl_->oldVideoZ = vz.value; impl_->oldOverlayZ = oz.value;
    if (!vz.id || !oz.id || impl_->drm.objectSetProperty(impl_->fd, impl_->videoPlane, DRM_MODE_OBJECT_PLANE_LOCAL, vz.id, 1) != 0 || impl_->drm.objectSetProperty(impl_->fd, impl_->plane, DRM_MODE_OBJECT_PLANE_LOCAL, oz.id, 2) != 0) { error = "overlay_zpos"; release(); return false; }
    if (!impl_->createBuffer(impl_->buffers[0]) || !impl_->createBuffer(impl_->buffers[1])) { error = "overlay_buffer"; release(); return false; }
    std::memset(impl_->buffers[0].map, 0, impl_->buffers[0].size); std::memset(impl_->buffers[1].map, 0, impl_->buffers[1].size);
    if (!impl_->loadFont()) { error = "font_unavailable"; release(); return false; }
    impl_->configured = true;
    if (!render(config.generation, {}, error)) { release(); return false; }
    return true;
}

bool DanmakuOverlay::render(uint32_t generation, const std::vector<Item>& items, std::string& error) {
    if (!impl_->configured || generation != impl_->config.generation) { error = "stale_generation"; return false; }
    if (items.empty() && impl_->clearSubmitted) return true;
    int back = 1 - impl_->front; auto& b = impl_->buffers[back]; std::memset(b.map, 0, b.size);
    uint32_t* pixels = static_cast<uint32_t*>(b.map);
    const size_t count = std::min<size_t>(items.size(), maxItems()); for (size_t i = 0; i < count; ++i) impl_->drawText(pixels, items[i]);
    if (impl_->drm.setPlane(impl_->fd, impl_->plane, impl_->crtc, b.fb, 0, 0, 0, impl_->nativeW, impl_->nativeH, 0, 0, static_cast<uint32_t>(impl_->nativeW) << 16, static_cast<uint32_t>(impl_->nativeH) << 16) != 0) { error = "plane_commit"; return false; }
    impl_->front = back; impl_->clearSubmitted = items.empty(); return true;
}

void DanmakuOverlay::clear() { std::string ignored; if (impl_->configured) render(impl_->config.generation, {}, ignored); }
void DanmakuOverlay::release() {
    if (!impl_) return;
    if (impl_->fd >= 0 && impl_->configured && impl_->plane) impl_->drm.setPlane(impl_->fd, impl_->plane, impl_->crtc, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    impl_->destroyBuffer(impl_->buffers[0]); impl_->destroyBuffer(impl_->buffers[1]); impl_->unloadFont();
    if (impl_->fd >= 0 && impl_->videoZProp) impl_->drm.objectSetProperty(impl_->fd, impl_->videoPlane, DRM_MODE_OBJECT_PLANE_LOCAL, impl_->videoZProp, impl_->oldVideoZ);
    if (impl_->fd >= 0 && impl_->overlayZProp) impl_->drm.objectSetProperty(impl_->fd, impl_->plane, DRM_MODE_OBJECT_PLANE_LOCAL, impl_->overlayZProp, impl_->oldOverlayZ);
    if (impl_->fd >= 0) close(impl_->fd);
    impl_->fd = -1; impl_->crtc = impl_->plane = impl_->videoPlane = 0; impl_->configured = false; impl_->clearSubmitted = false;
}
bool DanmakuOverlay::ready() const { return impl_ && impl_->configured; }
uint32_t DanmakuOverlay::generation() const { return impl_ ? impl_->config.generation : 0; }

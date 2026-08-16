#include "FalconVideoSurfaceHost.h"

#include "JQuickContext.h"
#include "looper/FunctionalTask.h"

#include <algorithm>
#include <chrono>
#include <cerrno>
#include <cstdio>
#include <cstring>
#include <dlfcn.h>
#include <elf.h>
#include <link.h>
#include <sys/mman.h>
#include <unistd.h>

namespace {

using CanvasCtor = void* (*)(void*);
using CanvasDtor = void (*)(void*);
using CanvasPostFrame = void (*)(void*, void*);
using BitmapCtor = void* (*)(void*, int, int, int, bool);
using BitmapDtor = void (*)(void*);
using BitmapGetPixels = void* (*)(void*);
using ViewGetDimension = int (*)(void*);
using OperatorNew = void* (*)(size_t);
using OperatorDelete = void (*)(void*);

constexpr const char* kCanvasCtorSymbol = "_ZN6JQuick10CanvasViewC1Ev";
constexpr const char* kCanvasDtorSymbol = "_ZN6JQuick10CanvasViewD1Ev";
constexpr const char* kCanvasPostFrameSymbol = "_ZN6JQuick10CanvasView9postFrameEPN7greenui6BitmapE";
constexpr const char* kBitmapCtorSymbol = "_ZN7greenui6BitmapC1ENS_11PixelFormatEiib";
constexpr const char* kBitmapDtorSymbol = "_ZN7greenui6BitmapD1Ev";
constexpr const char* kBitmapGetPixelsSymbol = "_ZN7greenui6Bitmap9getPixelsEv";
constexpr const char* kViewGetWidthSymbol = "_ZNK7greenui4View8getWidthEv";
constexpr const char* kViewGetHeightSymbol = "_ZNK7greenui4View9getHeightEv";
constexpr const char* kViewGetMeasuredWidthSymbol = "_ZNK7greenui4View16getMeasuredWidthEv";
constexpr const char* kViewGetMeasuredHeightSymbol = "_ZNK7greenui4View17getMeasuredHeightEv";
constexpr size_t kBitmapStorageBytes = 512;
constexpr int kMaxFalconSurfaceDimension = 4096;
constexpr int64_t kMaxFalconSurfacePixels = 1920LL * 1080LL;

// Do not encode a landscape-only 1920x1080 bound here.  Y07 exposes a
// portrait 568x1210 Falcon viewport, which is substantially smaller in total
// pixels than Full HD but has a height greater than 1080.  Bound both axes and
// the allocation size independently so portrait firmware remains valid
// without allowing an unexpectedly large Bitmap allocation.
bool supportsFalconSurfaceDimensions(int width, int height) {
    return width >= 2 && height >= 2 &&
           width <= kMaxFalconSurfaceDimension && height <= kMaxFalconSurfaceDimension &&
           static_cast<int64_t>(width) * static_cast<int64_t>(height) <= kMaxFalconSurfacePixels;
}

CanvasCtor gOriginalCanvasCtor = nullptr;
CanvasDtor gOriginalCanvasDtor = nullptr;
CanvasPostFrame gCanvasPostFrame = nullptr;
BitmapCtor gBitmapCtor = nullptr;
BitmapDtor gBitmapDtor = nullptr;
BitmapGetPixels gBitmapGetPixels = nullptr;
ViewGetDimension gViewGetWidth = nullptr;
ViewGetDimension gViewGetHeight = nullptr;
ViewGetDimension gViewGetMeasuredWidth = nullptr;
ViewGetDimension gViewGetMeasuredHeight = nullptr;
OperatorNew gOperatorNew = nullptr;
OperatorDelete gOperatorDelete = nullptr;

// Minimal librga im2d ABI declarations. These mirror Rockchip's Apache-2.0
// public headers and are deliberately local: librga is optional and resolved
// dynamically, so S6 never acquires a new runtime dependency.
using RgaBufferHandle = uint32_t;
struct RgaColorKeyRange { int max; int min; };
struct RgaNn { int scale_r; int scale_g; int scale_b; int offset_r; int offset_g; int offset_b; };
struct RgaBuffer {
    void* vir_addr;
    void* phy_addr;
    int fd;
    int width;
    int height;
    int wstride;
    int hstride;
    int format;
    int color_space_mode;
    union { int global_alpha; struct { uint16_t alpha0; uint16_t alpha1; } alpha_bit; };
    int rd_mode;
    int color;
    RgaColorKeyRange colorkey_range;
    RgaNn nn;
    int rop_code;
    RgaBufferHandle handle;
};

using WrapVirtualAddress = RgaBuffer (*)(void*, int, int, int, int, int);
// imresize_t uses the formats carried by rga_buffer_t and performs scaling
// and format conversion in one operation. imcvtcolor_t only converts colour;
// feeding it differently-sized source/destination buffers can return success
// without producing a valid scaled frame on the X7 rga_api 1.9.2 runtime.
using RgaResize = int (*)(RgaBuffer, RgaBuffer, double, double, int, int);

constexpr int kRgaFormatBgra8888 = 0x3 << 8;
constexpr int kRgaFormatNv12 = 0xa << 8;
constexpr int kRgaStatusSuccess = 1;
constexpr int kRgaStatusNoError = 2;

class RgaRuntime {
public:
    static RgaRuntime& instance() { static RgaRuntime runtime; return runtime; }

    bool ready() {
        std::call_once(once_, [this]() { initialize(); });
        return ready_;
    }

    bool convert(const uint8_t* src, int srcWidth, int srcHeight, int srcStride,
                 uint8_t* dst, int dstWidth, int dstHeight) {
        if (!ready() || !src || !dst || srcWidth < 2 || srcHeight < 2 ||
            dstWidth < 2 || dstHeight < 2 || srcStride < srcWidth) return false;
        const double scale = std::min(static_cast<double>(dstWidth) / srcWidth,
                                      static_cast<double>(dstHeight) / srcHeight);
        int fittedWidth = std::max(2, std::min(dstWidth, static_cast<int>(srcWidth * scale + 0.5)));
        int fittedHeight = std::max(2, std::min(dstHeight, static_cast<int>(srcHeight * scale + 0.5)));
        fittedWidth &= ~1;
        fittedHeight &= ~1;
        const int offsetX = (dstWidth - fittedWidth) / 2;
        const int offsetY = (dstHeight - fittedHeight) / 2;
        RgaBuffer source = wrap_(const_cast<uint8_t*>(src), srcWidth, srcHeight,
                                 srcStride, srcHeight, kRgaFormatNv12);
        // Convert and scale into the top-left of the full-stride destination,
        // then center the fitted rows. This preserves contain semantics while
        // keeping conversion and scaling in one RGA operation.
        RgaBuffer destination = wrap_(dst, fittedWidth, fittedHeight,
                                      dstWidth, dstHeight, kRgaFormatBgra8888);
        const int result = resize_(source, destination, 0.0, 0.0, 1, 1);
        if (result != kRgaStatusSuccess && result != kRgaStatusNoError) return false;
        if (offsetX || offsetY) {
            for (int y = fittedHeight - 1; y >= 0; --y) {
                uint8_t* sourceRow = dst + static_cast<size_t>(y) * dstWidth * 4U;
                uint8_t* targetRow = dst + (static_cast<size_t>(y + offsetY) * dstWidth + offsetX) * 4U;
                std::memmove(targetRow, sourceRow, static_cast<size_t>(fittedWidth) * 4U);
            }
            for (int y = 0; y < offsetY; ++y) {
                std::memset(dst + static_cast<size_t>(y) * dstWidth * 4U, 0, static_cast<size_t>(dstWidth) * 4U);
            }
            for (int y = offsetY + fittedHeight; y < dstHeight; ++y) {
                std::memset(dst + static_cast<size_t>(y) * dstWidth * 4U, 0, static_cast<size_t>(dstWidth) * 4U);
            }
            for (int y = offsetY; y < offsetY + fittedHeight; ++y) {
                uint8_t* row = dst + static_cast<size_t>(y) * dstWidth * 4U;
                if (offsetX) std::memset(row, 0, static_cast<size_t>(offsetX) * 4U);
                const int right = dstWidth - offsetX - fittedWidth;
                if (right > 0) std::memset(row + static_cast<size_t>(offsetX + fittedWidth) * 4U, 0, static_cast<size_t>(right) * 4U);
            }
        }
        // Some Rockchip conversion paths leave the X byte undefined when
        // producing 32-bit RGB. greenui::Bitmap is alpha-aware, so an all-zero
        // X channel makes a valid video frame fully transparent. Make only the
        // fitted video pixels opaque; letterbox pixels remain transparent over
        // the host's black background.
        for (int y = offsetY; y < offsetY + fittedHeight; ++y) {
            uint8_t* row = dst + (static_cast<size_t>(y) * dstWidth + offsetX) * 4U;
            for (int x = 0; x < fittedWidth; ++x) row[static_cast<size_t>(x) * 4U + 3U] = 0xff;
        }
        return true;
    }

private:
    void initialize() {
        handle_ = dlopen("librga.so.2", RTLD_NOW | RTLD_LOCAL);
        if (!handle_) handle_ = dlopen("librga.so", RTLD_NOW | RTLD_LOCAL);
        if (!handle_) return;
        wrap_ = reinterpret_cast<WrapVirtualAddress>(dlsym(handle_, "wrapbuffer_virtualaddr_t"));
        resize_ = reinterpret_cast<RgaResize>(dlsym(handle_, "imresize_t"));
        if (!wrap_ || !resize_) return;

        // A bounded real-driver self-test prevents selecting an ABI-compatible
        // symbol set whose kernel driver cannot accept virtual-address buffers.
        alignas(64) uint8_t nv12[16 * 16 * 3 / 2];
        alignas(64) uint8_t bgra[8 * 8 * 4];
        std::memset(nv12, 128, sizeof(nv12));
        std::memset(nv12, 16, 16 * 16);
        std::memset(bgra, 0x5a, sizeof(bgra));
        RgaBuffer source = wrap_(nv12, 16, 16, 16, 16, kRgaFormatNv12);
        RgaBuffer destination = wrap_(bgra, 8, 8, 8, 8, kRgaFormatBgra8888);
        const int result = resize_(source, destination, 0.0, 0.0, 1, 1);
        ready_ = result == kRgaStatusSuccess || result == kRgaStatusNoError;
    }

    std::once_flag once_;
    void* handle_ = nullptr;
    WrapVirtualAddress wrap_ = nullptr;
    RgaResize resize_ = nullptr;
    bool ready_ = false;
};

uintptr_t dynamicAddress(uintptr_t base, uintptr_t value) {
    return value >= base ? value : base + value;
}

struct HookSearch { const char* symbol = nullptr; void** slot = nullptr; };

int findFalconPltSlot(dl_phdr_info* info, size_t, void* opaque) {
    HookSearch* search = static_cast<HookSearch*>(opaque);
    if (!info || !search || !info->dlpi_name || !std::strstr(info->dlpi_name, "libfalcon.so")) return 0;
    const uintptr_t base = static_cast<uintptr_t>(info->dlpi_addr);
    const ElfW(Dyn)* dynamic = nullptr;
    for (ElfW(Half) i = 0; i < info->dlpi_phnum; ++i) {
        if (info->dlpi_phdr[i].p_type == PT_DYNAMIC) {
            dynamic = reinterpret_cast<const ElfW(Dyn)*>(base + info->dlpi_phdr[i].p_vaddr);
            break;
        }
    }
    if (!dynamic) return 0;
    const ElfW(Sym)* symbols = nullptr;
    const char* strings = nullptr;
    const void* relocs = nullptr;
    size_t relocBytes = 0;
    int relocType = DT_REL;
    for (const ElfW(Dyn)* item = dynamic; item->d_tag != DT_NULL; ++item) {
        if (item->d_tag == DT_SYMTAB) symbols = reinterpret_cast<const ElfW(Sym)*>(dynamicAddress(base, item->d_un.d_ptr));
        else if (item->d_tag == DT_STRTAB) strings = reinterpret_cast<const char*>(dynamicAddress(base, item->d_un.d_ptr));
        else if (item->d_tag == DT_JMPREL) relocs = reinterpret_cast<const void*>(dynamicAddress(base, item->d_un.d_ptr));
        else if (item->d_tag == DT_PLTRELSZ) relocBytes = static_cast<size_t>(item->d_un.d_val);
        else if (item->d_tag == DT_PLTREL) relocType = static_cast<int>(item->d_un.d_val);
    }
    if (!symbols || !strings || !relocs || !relocBytes) return 0;
    if (relocType == DT_RELA) {
        const auto* entries = static_cast<const ElfW(Rela)*>(relocs);
        const size_t count = relocBytes / sizeof(ElfW(Rela));
        for (size_t i = 0; i < count; ++i) {
#if __SIZEOF_POINTER__ == 4
            const size_t symbolIndex = ELF32_R_SYM(entries[i].r_info);
#else
            const size_t symbolIndex = ELF64_R_SYM(entries[i].r_info);
#endif
            if (std::strcmp(strings + symbols[symbolIndex].st_name, search->symbol) == 0) {
                search->slot = reinterpret_cast<void**>(base + entries[i].r_offset);
                return 1;
            }
        }
    } else {
        const auto* entries = static_cast<const ElfW(Rel)*>(relocs);
        const size_t count = relocBytes / sizeof(ElfW(Rel));
        for (size_t i = 0; i < count; ++i) {
#if __SIZEOF_POINTER__ == 4
            const size_t symbolIndex = ELF32_R_SYM(entries[i].r_info);
#else
            const size_t symbolIndex = ELF64_R_SYM(entries[i].r_info);
#endif
            if (std::strcmp(strings + symbols[symbolIndex].st_name, search->symbol) == 0) {
                search->slot = reinterpret_cast<void**>(base + entries[i].r_offset);
                return 1;
            }
        }
    }
    return 0;
}

bool writePointer(void** slot, void* replacement, void** original) {
    if (!slot || !replacement || !original) return false;
    const long pageSize = sysconf(_SC_PAGESIZE);
    if (pageSize <= 0) return false;
    const uintptr_t page = reinterpret_cast<uintptr_t>(slot) & ~(static_cast<uintptr_t>(pageSize) - 1U);
    int originalProtection = PROT_READ;
    FILE* maps = std::fopen("/proc/self/maps", "r");
    if (maps) {
        char line[512];
        while (std::fgets(line, sizeof(line), maps)) {
            unsigned long start = 0, end = 0; char permissions[5] = {};
            if (std::sscanf(line, "%lx-%lx %4s", &start, &end, permissions) == 3 &&
                reinterpret_cast<uintptr_t>(slot) >= start && reinterpret_cast<uintptr_t>(slot) < end) {
                originalProtection = 0;
                if (permissions[0] == 'r') originalProtection |= PROT_READ;
                if (permissions[1] == 'w') originalProtection |= PROT_WRITE;
                if (permissions[2] == 'x') originalProtection |= PROT_EXEC;
                break;
            }
        }
        std::fclose(maps);
    }
    if (mprotect(reinterpret_cast<void*>(page), static_cast<size_t>(pageSize), PROT_READ | PROT_WRITE) != 0) return false;
    *original = *slot;
    __atomic_store_n(slot, replacement, __ATOMIC_RELEASE);
    __builtin___clear_cache(reinterpret_cast<char*>(page), reinterpret_cast<char*>(page + pageSize));
    mprotect(reinterpret_cast<void*>(page), static_cast<size_t>(pageSize), originalProtection);
    return true;
}

extern "C" void* loliFalconVideoCanvasCtorHook(void* self) {
    void* result = gOriginalCanvasCtor ? gOriginalCanvasCtor(self) : self;
    FalconVideoSurfaceHost::instance().captureConstructedView(self);
    return result;
}

extern "C" void loliFalconVideoCanvasDtorHook(void* self) {
    // Invalidate the captured view before Falcon frees its storage. This is a
    // process-lifetime pass-through hook; unrelated CanvasView instances are
    // ignored by captureDestroyedView().
    FalconVideoSurfaceHost::instance().captureDestroyedView(self);
    if (gOriginalCanvasDtor) gOriginalCanvasDtor(self);
}

} // namespace

FalconVideoSurfaceHost& FalconVideoSurfaceHost::instance() {
    static FalconVideoSurfaceHost host;
    return host;
}

FalconVideoSurfaceHost::~FalconVideoSurfaceHost() { releaseAll(); }

void FalconVideoSurfaceHost::setJsHandler(const JQuick::sp<JQuick::Handler>& handler) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (handler.get()) jsHandler_ = handler;
}

void FalconVideoSurfaceHost::ensureJsHandler(JSContext* ctx) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!jsHandler_.get() && ctx) {
        jsHandler_ = new JQuick::Handler(JQuick::getJSLooper(JS_GetRuntime(ctx)));
    }
}

bool FalconVideoSurfaceHost::installHooksLocked() {
    if (hooksInstalled_) return true;
    gCanvasPostFrame = reinterpret_cast<CanvasPostFrame>(dlsym(RTLD_DEFAULT, kCanvasPostFrameSymbol));
    gBitmapCtor = reinterpret_cast<BitmapCtor>(dlsym(RTLD_DEFAULT, kBitmapCtorSymbol));
    gBitmapDtor = reinterpret_cast<BitmapDtor>(dlsym(RTLD_DEFAULT, kBitmapDtorSymbol));
    gBitmapGetPixels = reinterpret_cast<BitmapGetPixels>(dlsym(RTLD_DEFAULT, kBitmapGetPixelsSymbol));
    gViewGetWidth = reinterpret_cast<ViewGetDimension>(dlsym(RTLD_DEFAULT, kViewGetWidthSymbol));
    gViewGetHeight = reinterpret_cast<ViewGetDimension>(dlsym(RTLD_DEFAULT, kViewGetHeightSymbol));
    gViewGetMeasuredWidth = reinterpret_cast<ViewGetDimension>(dlsym(RTLD_DEFAULT, kViewGetMeasuredWidthSymbol));
    gViewGetMeasuredHeight = reinterpret_cast<ViewGetDimension>(dlsym(RTLD_DEFAULT, kViewGetMeasuredHeightSymbol));
    gOperatorNew = reinterpret_cast<OperatorNew>(dlsym(RTLD_DEFAULT, sizeof(void*) == 8 ? "_Znwm" : "_Znwj"));
    if (!gOperatorNew) gOperatorNew = reinterpret_cast<OperatorNew>(dlsym(RTLD_DEFAULT, "_Znwm"));
    if (!gOperatorNew) gOperatorNew = reinterpret_cast<OperatorNew>(dlsym(RTLD_DEFAULT, "_Znwj"));
    gOperatorDelete = reinterpret_cast<OperatorDelete>(dlsym(RTLD_DEFAULT, "_ZdlPv"));
    CanvasCtor resolvedCtor = reinterpret_cast<CanvasCtor>(dlsym(RTLD_DEFAULT, kCanvasCtorSymbol));
    CanvasDtor resolvedDtor = reinterpret_cast<CanvasDtor>(dlsym(RTLD_DEFAULT, kCanvasDtorSymbol));
    if (!resolvedCtor || !resolvedDtor || !gCanvasPostFrame || !gBitmapCtor || !gBitmapDtor || !gBitmapGetPixels || !gOperatorNew || !gOperatorDelete) {
        failLocked("symbols_missing");
        return false;
    }
    HookSearch ctorSearch{kCanvasCtorSymbol, nullptr};
    HookSearch dtorSearch{kCanvasDtorSymbol, nullptr};
    dl_iterate_phdr(&findFalconPltSlot, &ctorSearch);
    dl_iterate_phdr(&findFalconPltSlot, &dtorSearch);
    if (!ctorSearch.slot || !dtorSearch.slot) {
        failLocked("hook_relocation_missing");
        return false;
    }
    void* dtorOriginal = nullptr;
    if (!writePointer(dtorSearch.slot, reinterpret_cast<void*>(&loliFalconVideoCanvasDtorHook), &dtorOriginal)) {
        failLocked("hook_install_failed");
        return false;
    }
    void* ctorOriginal = nullptr;
    if (!writePointer(ctorSearch.slot, reinterpret_cast<void*>(&loliFalconVideoCanvasCtorHook), &ctorOriginal)) {
        failLocked("hook_install_failed");
        return false;
    }
    // dlsym returns the real functions even when a PLT slot still contains a
    // lazy resolver trampoline.
    gOriginalCanvasCtor = resolvedCtor;
    gOriginalCanvasDtor = resolvedDtor;
    hooksInstalled_ = true;
    state_ = "ready";
    errorCategory_.clear();
    return true;
}

bool FalconVideoSurfaceHost::attach(uint32_t generation, const std::string& hostToken, int width, int height) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!generation) { failLocked("invalid_generation"); return false; }
    if (hostToken.empty()) { failLocked("invalid_host_token"); return false; }
    if (!supportsFalconSurfaceDimensions(width, height)) { failLocked("invalid_dimensions"); return false; }
    if (!jsHandler_.get()) { failLocked("js_handler_unavailable"); return false; }
    if (!installHooksLocked()) return false;
    if (handoffGeneration_ && handoffGeneration_ != generation) clearHandoffFrameLocked();
    if (generation_ == generation && firstFrame_ && falconPixels_) captureHandoffFrameLocked(generation);
    destroyBitmapLocked();
    view_ = nullptr; candidates_.clear(); generation_ = generation; hostToken_ = hostToken;
    width_ = width; height_ = height; sourceWidth_ = sourceHeight_ = 0;
    convertedFrames_ = presentedFrames_ = droppedFrames_ = 0;
    nextInlineFrameNs_ = 0;
    sampledNonBlack_ = sampledOpaque_ = 0;
    sequence_ = 0;
    attached_ = false; firstFrame_ = false; frameReady_ = false; visible_ = true;
    armed_ = true;
    state_ = "waiting_for_canvas"; errorCategory_.clear();
    const uint32_t pendingGeneration = generation_;
    const std::string pendingToken = hostToken_;
    jsHandler_->postDelayed(new JQuick::std::FunctionalTask([pendingGeneration, pendingToken]() {
        FalconVideoSurfaceHost::instance().expirePendingAttach(pendingGeneration, pendingToken);
    }), 800);
    return true;
}

bool FalconVideoSurfaceHost::update(uint32_t generation, const std::string& hostToken, int width, int height, bool visible) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (generation != generation_ || hostToken != hostToken_ || !attached_) return false;
    visible_ = visible;
    if (width == width_ && height == height_) return true;
    if (!supportsFalconSurfaceDimensions(width, height)) return false;
    // CanvasView allocates its own backing Bitmap on the first post. Surface
    // size changes must therefore use the normal host hand-off (new Canvas +
    // new token) so the internal byte count remains exact.
    return false;
}

bool FalconVideoSurfaceHost::detach(uint32_t generation, const std::string& hostToken) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (generation != generation_ || hostToken != hostToken_) return false;
    if (firstFrame_ && falconPixels_) captureHandoffFrameLocked(generation);
    armed_ = false; attached_ = false; visible_ = false; view_ = nullptr; candidates_.clear();
    generation_ = 0; hostToken_.clear(); state_ = hooksInstalled_ ? "ready" : "unchecked";
    errorCategory_.clear();
    destroyBitmapLocked();
    return true;
}

void FalconVideoSurfaceHost::releaseAll() {
    std::lock_guard<std::mutex> lock(mutex_);
    armed_ = false; attached_ = false; visible_ = false; view_ = nullptr; candidates_.clear();
    generation_ = 0; hostToken_.clear();
    nextInlineFrameNs_ = 0;
    destroyBitmapLocked();
    clearHandoffFrameLocked();
    state_ = hooksInstalled_ ? "ready" : "unchecked";
    errorCategory_.clear();
}

bool FalconVideoSurfaceHost::active() const { std::lock_guard<std::mutex> lock(mutex_); return attached_ && visible_; }
bool FalconVideoSurfaceHost::accepts(uint32_t generation) const { std::lock_guard<std::mutex> lock(mutex_); return attached_ && generation_ == generation; }
int FalconVideoSurfaceHost::width() const { std::lock_guard<std::mutex> lock(mutex_); return width_; }
int FalconVideoSurfaceHost::height() const { std::lock_guard<std::mutex> lock(mutex_); return height_; }
uint32_t FalconVideoSurfaceHost::generation() const { std::lock_guard<std::mutex> lock(mutex_); return generation_; }

FalconVideoSurfaceHost::Status FalconVideoSurfaceHost::status() const {
    std::lock_guard<std::mutex> lock(mutex_);
    Status result;
    result.supported = hooksInstalled_ && errorCategory_.empty();
    result.attached = attached_; result.firstFrame = firstFrame_;
    result.generation = generation_; result.hostToken = hostToken_;
    result.state = state_; result.backend = attached_ ? "falcon-canvas" : (result.supported ? "falcon-canvas" : "none");
    result.errorCategory = errorCategory_;
    result.width = width_; result.height = height_; result.sourceWidth = sourceWidth_; result.sourceHeight = sourceHeight_;
    if (view_) {
        if (gViewGetWidth) result.viewWidth = gViewGetWidth(view_);
        if (gViewGetHeight) result.viewHeight = gViewGetHeight(view_);
        if (result.viewWidth <= 0 && gViewGetMeasuredWidth) result.viewWidth = gViewGetMeasuredWidth(view_);
        if (result.viewHeight <= 0 && gViewGetMeasuredHeight) result.viewHeight = gViewGetMeasuredHeight(view_);
        // Confirm the exact firmware state transition observed in the
        // disassembly: postFrame stores its private Bitmap at +408 and
        // CanvasView::onDraw marks byte +416 after a compositor draw.
        result.viewHasBitmap = *reinterpret_cast<void* const*>(static_cast<const uint8_t*>(view_) + 408U) != nullptr;
        result.viewDrawn = *(static_cast<const uint8_t*>(view_) + 416U) != 0;
    }
    if (!candidates_.empty()) {
        const size_t count = std::min<size_t>(candidates_.size(), 8U);
        for (size_t i = 0; i < count; ++i) {
            void* candidate = candidates_[i];
            if (i) result.candidateDimensions += ",";
            const int frameWidth = candidate && gViewGetWidth ? gViewGetWidth(candidate) : -1;
            const int frameHeight = candidate && gViewGetHeight ? gViewGetHeight(candidate) : -1;
            const int measuredWidth = candidate && gViewGetMeasuredWidth ? gViewGetMeasuredWidth(candidate) : -1;
            const int measuredHeight = candidate && gViewGetMeasuredHeight ? gViewGetMeasuredHeight(candidate) : -1;
            result.candidateDimensions += std::to_string(frameWidth) + "x" + std::to_string(frameHeight) +
                                          "/" + std::to_string(measuredWidth) + "x" + std::to_string(measuredHeight);
        }
        if (candidates_.size() > count) result.candidateDimensions += ",more";
    }
    result.sampledNonBlack = sampledNonBlack_;
    result.sampledOpaque = sampledOpaque_;
    result.convertedFrames = convertedFrames_; result.presentedFrames = presentedFrames_; result.droppedFrames = droppedFrames_;
    result.rga = RgaRuntime::instance().ready();
    return result;
}

bool FalconVideoSurfaceHost::rgaAvailable() const { return RgaRuntime::instance().ready(); }

bool FalconVideoSurfaceHost::allocateBitmapLocked() {
    if (!gBitmapCtor || !gBitmapGetPixels || !gOperatorNew || width_ <= 0 || height_ <= 0) return false;
    const size_t bytes = static_cast<size_t>(width_) * height_ * 4U;
    falconBitmap_ = gOperatorNew(kBitmapStorageBytes);
    if (!falconBitmap_) {
        failLocked("bitmap_allocation_failed");
        return false;
    }
    std::memset(falconBitmap_, 0, kBitmapStorageBytes);
    gBitmapCtor(falconBitmap_, 1, width_, height_, true);
    falconPixels_ = static_cast<uint8_t*>(gBitmapGetPixels(falconBitmap_));
    if (!falconPixels_) {
        failLocked("bitmap_self_test_failed");
        destroyBitmapLocked();
        return false;
    }
    std::memset(falconPixels_, 0, bytes);
    return true;
}

void FalconVideoSurfaceHost::destroyBitmapLocked() {
    if (falconBitmap_) {
        if (gBitmapDtor) gBitmapDtor(falconBitmap_);
        if (gOperatorDelete) gOperatorDelete(falconBitmap_);
    }
    falconBitmap_ = nullptr;
    falconPixels_ = nullptr;
    frameReady_ = false;
}

void FalconVideoSurfaceHost::captureHandoffFrameLocked(uint32_t generation) {
    if (!generation || !falconPixels_ || width_ < 2 || height_ < 2) return;
    const size_t bytes = static_cast<size_t>(width_) * height_ * 4U;
    try {
        handoffFrame_.assign(falconPixels_, falconPixels_ + bytes);
        handoffGeneration_ = generation;
        handoffWidth_ = width_;
        handoffHeight_ = height_;
    } catch (...) {
        clearHandoffFrameLocked();
    }
}

void FalconVideoSurfaceHost::clearHandoffFrameLocked() {
    handoffFrame_.clear();
    handoffFrame_.shrink_to_fit();
    handoffGeneration_ = 0;
    handoffWidth_ = 0;
    handoffHeight_ = 0;
}

bool FalconVideoSurfaceHost::restoreHandoffFrameLocked() {
    if (!falconPixels_ || handoffGeneration_ != generation_ || handoffWidth_ < 2 || handoffHeight_ < 2) return false;
    const size_t expected = static_cast<size_t>(handoffWidth_) * handoffHeight_ * 4U;
    if (handoffFrame_.size() != expected) {
        clearHandoffFrameLocked();
        return false;
    }
    std::memset(falconPixels_, 0, static_cast<size_t>(width_) * height_ * 4U);
    const double scale = std::min(static_cast<double>(width_) / handoffWidth_,
                                  static_cast<double>(height_) / handoffHeight_);
    const int fittedWidth = std::max(1, std::min(width_, static_cast<int>(handoffWidth_ * scale + 0.5)));
    const int fittedHeight = std::max(1, std::min(height_, static_cast<int>(handoffHeight_ * scale + 0.5)));
    const int offsetX = (width_ - fittedWidth) / 2;
    const int offsetY = (height_ - fittedHeight) / 2;
    for (int y = 0; y < fittedHeight; ++y) {
        const int sy = std::min(handoffHeight_ - 1,
                                static_cast<int>((static_cast<int64_t>(y) * handoffHeight_) / fittedHeight));
        uint32_t* dst = reinterpret_cast<uint32_t*>(falconPixels_ + static_cast<size_t>(y + offsetY) * width_ * 4U) + offsetX;
        const uint32_t* src = reinterpret_cast<const uint32_t*>(handoffFrame_.data() + static_cast<size_t>(sy) * handoffWidth_ * 4U);
        for (int x = 0; x < fittedWidth; ++x) {
            dst[x] = src[std::min(handoffWidth_ - 1,
                                  static_cast<int>((static_cast<int64_t>(x) * handoffWidth_) / fittedWidth))] | 0xff000000U;
        }
    }
    clearHandoffFrameLocked();
    samplePixelsLocked();
    ++sequence_;
    ++convertedFrames_;
    frameReady_ = true;
    return true;
}

void FalconVideoSurfaceHost::samplePixelsLocked() {
    sampledNonBlack_ = sampledOpaque_ = 0;
    if (!falconPixels_ || width_ <= 0 || height_ <= 0) return;
    const size_t count = static_cast<size_t>(width_) * height_;
    constexpr uint32_t samples = 64;
    for (uint32_t sample = 0; sample < samples; ++sample) {
        const size_t pixel = count > 1 ? (static_cast<size_t>(sample) * (count - 1U)) / (samples - 1U) : 0U;
        const uint8_t* value = falconPixels_ + pixel * 4U;
        if (static_cast<unsigned>(value[0]) + value[1] + value[2] >= 24U) ++sampledNonBlack_;
        if (value[3] >= 200U) ++sampledOpaque_;
    }
}

bool FalconVideoSurfaceHost::acceptFrameTimingLocked() {
    // Do not impose a synthetic presentation frame rate. Decoder timestamps
    // remain authoritative. Decoder threads only publish the latest prepared
    // frame; the JS/Falcon bridge pump provides bounded backpressure when UI
    // composition is slower than the media source.
    nextInlineFrameNs_ = 0;
    return true;
}

bool FalconVideoSurfaceHost::submitBgra(const uint8_t* pixels, int width, int height, int stride) {
    if (!pixels || width <= 0 || height <= 0 || stride < width * 4) return false;
    // The Falcon/UI pump holds this mutex while postFrame synchronously copies
    // the current bitmap. A decoder thread must never wait behind that UI
    // operation: blocking here propagates through the frame pipe into CVI
    // VDEC and eventually makes SendStream fail. Dropping this display frame
    // is safe because the next decoded frame remains authoritative.
    std::unique_lock<std::mutex> lock(mutex_, std::try_to_lock);
    if (!lock.owns_lock()) return true;
    if (!attached_ || !visible_ || !view_ || width_ <= 0 || height_ <= 0) return false;
    if (!acceptFrameTimingLocked()) { ++droppedFrames_; return true; }
    if (!falconBitmap_ && !allocateBitmapLocked()) return false;
    if (frameReady_) ++droppedFrames_;
    // The decode pipelines normally negotiate the active host size.  Keep a
    // bounded nearest-neighbour fallback for a transition frame so changing
    // inline/fullscreen hosts never requires an unsafe out-of-bounds copy.
    if (width == width_ && height == height_) {
        for (int y = 0; y < height_; ++y) std::memcpy(falconPixels_ + static_cast<size_t>(y) * width_ * 4U, pixels + static_cast<size_t>(y) * stride, static_cast<size_t>(width_) * 4U);
    } else {
        // Preserve the decoded frame aspect ratio when an inline-size stream
        // is handed to a fullscreen host.  The unused area stays opaque black
        // and Falcon composites controls above this single Canvas normally.
        std::memset(falconPixels_, 0, static_cast<size_t>(width_) * height_ * 4U);
        const double scale = std::min(static_cast<double>(width_) / width,
                                      static_cast<double>(height_) / height);
        const int fittedWidth = std::max(1, std::min(width_, static_cast<int>(width * scale + 0.5)));
        const int fittedHeight = std::max(1, std::min(height_, static_cast<int>(height * scale + 0.5)));
        const int offsetX = (width_ - fittedWidth) / 2;
        const int offsetY = (height_ - fittedHeight) / 2;
        for (int y = 0; y < fittedHeight; ++y) {
            const int sy = std::min(height - 1, static_cast<int>((static_cast<int64_t>(y) * height) / fittedHeight));
            uint32_t* dst = reinterpret_cast<uint32_t*>(falconPixels_ + static_cast<size_t>(y + offsetY) * width_ * 4U) + offsetX;
            const uint32_t* src = reinterpret_cast<const uint32_t*>(pixels + static_cast<size_t>(sy) * stride);
            for (int x = 0; x < fittedWidth; ++x) dst[x] = src[std::min(width - 1, static_cast<int>((static_cast<int64_t>(x) * width) / fittedWidth))];
        }
    }
    // BGRA buffers produced by firmware codecs are not consistent about the
    // unused X byte. greenui treats it as alpha, so normalize every displayed
    // pixel to opaque after either direct copy or the bounded scale fallback.
    for (size_t pixel = 0, count = static_cast<size_t>(width_) * height_; pixel < count; ++pixel) {
        falconPixels_[pixel * 4U + 3U] = 0xff;
    }
    samplePixelsLocked();
    sourceWidth_ = width; sourceHeight_ = height;
    ++sequence_;
    frameReady_ = true;
    ++convertedFrames_;
    // CanvasView invalidation is reliable only when postFrame runs inside the
    // JS bridge call context used by the device-proven probe. The decoder is
    // therefore publication-only and must not consume frameReady_ itself.
    return true;
}

bool FalconVideoSurfaceHost::submitNv12(const uint8_t* pixels, int width, int height, int stride) {
    if (!pixels || width < 2 || height < 2 || (width & 1) || (height & 1) || stride < width) return false;
    std::lock_guard<std::mutex> lock(mutex_);
    if (!attached_ || !visible_ || !view_ || width_ <= 0 || height_ <= 0) return false;
    if (!acceptFrameTimingLocked()) { ++droppedFrames_; return true; }
    if (!falconBitmap_ && !allocateBitmapLocked()) return false;
    if (frameReady_) ++droppedFrames_;
    std::memset(falconPixels_, 0, static_cast<size_t>(width_) * height_ * 4U);
    if (!RgaRuntime::instance().convert(pixels, width, height, stride,
                                        falconPixels_, width_, height_)) {
        ++droppedFrames_;
        return false;
    }
    samplePixelsLocked();
    sourceWidth_ = width;
    sourceHeight_ = height;
    ++sequence_;
    frameReady_ = true;
    ++convertedFrames_;
    // The JS display pump consumes this newest frame. This prevents an
    // ineffective decoder-triggered Handler task from clearing frameReady_
    // before Falcon repaints the Canvas in the real UI tree.
    return true;
}

bool FalconVideoSurfaceHost::submitNv12Planes(const uint8_t* yPlane, int yStride,
                                               const uint8_t* uvPlane, int uvStride,
                                               int width, int height) {
    if (!yPlane || !uvPlane || width < 2 || height < 2 || (width & 1) || (height & 1) ||
        yStride < width || uvStride < width) return false;
    std::unique_lock<std::mutex> lock(mutex_, std::try_to_lock);
    if (!lock.owns_lock()) return true;
    if (!attached_ || !visible_ || !view_ || width_ <= 0 || height_ <= 0) return false;
    if (!acceptFrameTimingLocked()) { ++droppedFrames_; return true; }
    if (!falconBitmap_ && !allocateBitmapLocked()) return false;
    if (frameReady_) ++droppedFrames_;

    std::memset(falconPixels_, 0, static_cast<size_t>(width_) * height_ * 4U);
    for (size_t i = 0, count = static_cast<size_t>(width_) * height_; i < count; ++i)
        falconPixels_[i * 4U + 3U] = 0xff;
    const double scale = std::min(static_cast<double>(width_) / width,
                                  static_cast<double>(height_) / height);
    int fittedWidth = std::max(2, std::min(width_, static_cast<int>(width * scale + 0.5)));
    int fittedHeight = std::max(2, std::min(height_, static_cast<int>(height * scale + 0.5)));
    const int offsetX = (width_ - fittedWidth) / 2;
    const int offsetY = (height_ - fittedHeight) / 2;
    for (int dy = 0; dy < fittedHeight; ++dy) {
        const int sy = std::min(height - 1, static_cast<int>(static_cast<int64_t>(dy) * height / fittedHeight));
        uint8_t* dst = falconPixels_ + (static_cast<size_t>(dy + offsetY) * width_ + offsetX) * 4U;
        const uint8_t* yRow = yPlane + static_cast<size_t>(sy) * yStride;
        const uint8_t* uvRow = uvPlane + static_cast<size_t>(sy / 2) * uvStride;
        for (int dx = 0; dx < fittedWidth; ++dx) {
            const int sx = std::min(width - 1, static_cast<int>(static_cast<int64_t>(dx) * width / fittedWidth));
            const int yy = static_cast<int>(yRow[sx]) - 16;
            const int uu = static_cast<int>(uvRow[sx & ~1]) - 128;
            const int vv = static_cast<int>(uvRow[(sx & ~1) + 1]) - 128;
            const int c = std::max(0, yy);
            const int r = (298 * c + 409 * vv + 128) >> 8;
            const int g = (298 * c - 100 * uu - 208 * vv + 128) >> 8;
            const int b = (298 * c + 516 * uu + 128) >> 8;
            dst[dx * 4 + 0] = static_cast<uint8_t>(std::max(0, std::min(255, b)));
            dst[dx * 4 + 1] = static_cast<uint8_t>(std::max(0, std::min(255, g)));
            dst[dx * 4 + 2] = static_cast<uint8_t>(std::max(0, std::min(255, r)));
            dst[dx * 4 + 3] = 0xff;
        }
    }
    samplePixelsLocked();
    sourceWidth_ = width;
    sourceHeight_ = height;
    ++sequence_;
    frameReady_ = true;
    ++convertedFrames_;
    return true;
}

bool FalconVideoSurfaceHost::pump(uint32_t generation, const std::string& hostToken) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (generation != generation_ || hostToken != hostToken_ || !visible_ || !gCanvasPostFrame) return false;
    if (!attached_ && !selectMatchingCandidateLocked()) return false;
    if (!view_) return false;
    // The JS display pump runs at display cadence so a 50/60 fps source is not
    // artificially capped.  postFrame(), however, synchronously copies the
    // whole Bitmap inside Falcon. Reposting an unchanged 300x169 frame every
    // 16 ms consumed the UI thread and could reset CanvasView's drawn flag
    // before the compositor had consumed the previous invalidate. Submit the
    // initial self-test once, then only submit genuinely new decoder frames.
    // Decoder-side latest-frame-wins backpressure remains authoritative.
    if (!falconBitmap_ && !allocateBitmapLocked()) return false;
    if (presentedFrames_ == 0 && !frameReady_) {
        if (!restoreHandoffFrameLocked()) {
            // Opaque black is the production self-test when there is no prior
            // frame to hand over (a genuinely new playback session).
            uint32_t* pixels = reinterpret_cast<uint32_t*>(falconPixels_);
            std::fill(pixels, pixels + static_cast<size_t>(width_) * height_, 0xff000000U);
        }
    }
    if (presentedFrames_ > 0 && !frameReady_) return false;
    // postFrame synchronously copies this Bitmap into CanvasView's private
    // backing Bitmap. This method is invoked synchronously from the JS bridge,
    // exactly like the device-proven probe; holding mutex_ prevents a decoder
    // thread from changing the hand-off pixels until the copy has completed.
    const bool presentedVideoFrame = frameReady_;
    frameReady_ = false;
    gCanvasPostFrame(view_, falconBitmap_);
    ++presentedFrames_;
    if (presentedVideoFrame && sequence_ > 0) firstFrame_ = true;
    state_ = firstFrame_ ? "first_frame" : "ready";
    return true;
}

bool FalconVideoSurfaceHost::selectMatchingCandidateLocked() {
    if (attached_ && view_) return true;
    if (!armed_) return false;
    // Backing pixels and Falcon layout pixels are different coordinate
    // spaces.  On the shipping X7 a 300x168 Canvas backing store is laid out
    // as a 308x173 View because the page viewport is scaled.  The constructor
    // arm is opened immediately before this component mounts and selection is
    // deferred until a later JS turn; if that window produced exactly one
    // still-live CanvasView, it is the unambiguous target regardless of its
    // layout scale.
    if (candidates_.size() == 1U && candidates_.front()) {
        view_ = candidates_.front();
        // S6 lays out the 936px Falcon design canvas at 640 physical pixels.
        // Converting every software-decoded frame to the design size and then
        // asking CanvasView to shrink it again wastes more than half of the
        // pixel work, which is especially visible in fullscreen.  Use the
        // actual CanvasView backing size when the layout scale is substantial;
        // X7's small 300->308 rounding stays on the requested dimensions.
        const int viewWidth = gViewGetWidth ? gViewGetWidth(view_) : 0;
        const int viewHeight = gViewGetHeight ? gViewGetHeight(view_) : 0;
        if (viewWidth >= 2 && viewHeight >= 2 &&
            (width_ > viewWidth * 6 / 5 || height_ > viewHeight * 6 / 5)) {
            width_ = viewWidth;
            height_ = viewHeight;
        }
        attached_ = true;
        armed_ = false;
        state_ = "canvas_captured";
        errorCategory_.clear();
        candidates_.clear();
        return true;
    }
    // The two shipping Falcon builds do not export View::getWidth/getHeight.
    // In that case a dimension match can never succeed even though the ctor
    // hook captured the video Canvas correctly.  Do not fall back to the old
    // "first constructor wins" behaviour: wait until Vue's next tick, then
    // accept the candidate only when this armed mount produced exactly one
    // still-live CanvasView.  The arm window is scoped to this component and
    // is cleared on detach/timeout, so an ambiguous render remains an error.
    if ((!gViewGetWidth || !gViewGetHeight) &&
        (!gViewGetMeasuredWidth || !gViewGetMeasuredHeight)) {
        return false;
    }
    for (void* candidate : candidates_) {
        if (!candidate) continue;
        const int candidateWidth = gViewGetWidth ? gViewGetWidth(candidate) : 0;
        const int candidateHeight = gViewGetHeight ? gViewGetHeight(candidate) : 0;
        const int measuredWidth = gViewGetMeasuredWidth ? gViewGetMeasuredWidth(candidate) : 0;
        const int measuredHeight = gViewGetMeasuredHeight ? gViewGetMeasuredHeight(candidate) : 0;
        const bool frameMatches = std::abs(candidateWidth - width_) <= 1 &&
                                  std::abs(candidateHeight - height_) <= 1;
        const bool measuredMatches = std::abs(measuredWidth - width_) <= 1 &&
                                     std::abs(measuredHeight - height_) <= 1;
        if (frameMatches || measuredMatches) {
            view_ = candidate;
            attached_ = true;
            armed_ = false;
            state_ = "canvas_captured";
            errorCategory_.clear();
            candidates_.clear();
            return true;
        }
    }
    return false;
}

void FalconVideoSurfaceHost::captureConstructedView(void* view) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!armed_ || attached_ || !view) return;
    if (std::find(candidates_.begin(), candidates_.end(), view) == candidates_.end() && candidates_.size() < 16U) {
        candidates_.push_back(view);
    }
    state_ = "canvas_candidates";
    errorCategory_.clear();
    // Selection is deliberately deferred. CanvasView has no final frame while
    // its constructor is on the stack, and another Canvas created during the
    // same Vue turn may be the actual requested video host.
}

void FalconVideoSurfaceHost::captureDestroyedView(void* view) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!view) return;
    candidates_.erase(std::remove(candidates_.begin(), candidates_.end(), view), candidates_.end());
    if (view != view_) return;
    // A queued looper task may still run, but it will see attached_=false and
    // return without dereferencing the destroyed CanvasView.
    view_ = nullptr;
    candidates_.clear();
    attached_ = false;
    visible_ = false;
    armed_ = false;
    frameReady_ = false;
    state_ = "error";
    errorCategory_ = "canvas_destroyed";
}

void FalconVideoSurfaceHost::expirePendingAttach(uint32_t generation, const std::string& hostToken) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!armed_ || attached_ || generation != generation_ || hostToken != hostToken_) return;
    failLocked("canvas_capture_timeout");
}

void FalconVideoSurfaceHost::failLocked(const char* category) {
    state_ = "error"; errorCategory_ = category ? category : "unknown";
    armed_ = false; attached_ = false; candidates_.clear();
}

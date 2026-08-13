#include "FalconSurfaceProbe.h"

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <cstdio>
#include <cstring>
#include <dlfcn.h>
#include <elf.h>
#include <link.h>
#include <mutex>
#include <sys/mman.h>
#include <unistd.h>

namespace {

using CanvasCtor = void* (*)(void*);
using CanvasPostFrame = void (*)(void*, void*);
using BitmapCtor = void* (*)(void*, int, int, int, bool);
using BitmapDtor = void (*)(void*);
using BitmapGetPixels = void* (*)(void*);
using OperatorNew = void* (*)(size_t);
using OperatorDelete = void (*)(void*);

constexpr const char* kCanvasCtorSymbol = "_ZN6JQuick10CanvasViewC1Ev";
constexpr const char* kCanvasPostFrameSymbol = "_ZN6JQuick10CanvasView9postFrameEPN7greenui6BitmapE";
constexpr const char* kBitmapCtorSymbol = "_ZN7greenui6BitmapC1ENS_11PixelFormatEiib";
constexpr const char* kBitmapDtorSymbol = "_ZN7greenui6BitmapD1Ev";
constexpr const char* kBitmapGetPixelsSymbol = "_ZN7greenui6Bitmap9getPixelsEv";

std::mutex gMutex;
CanvasCtor gOriginalCanvasCtor = nullptr;
CanvasPostFrame gCanvasPostFrame = nullptr;
BitmapCtor gBitmapCtor = nullptr;
BitmapDtor gBitmapDtor = nullptr;
BitmapGetPixels gBitmapGetPixels = nullptr;
OperatorNew gOperatorNew = nullptr;
OperatorDelete gOperatorDelete = nullptr;

void* gCapturedView = nullptr;
void* gBitmap = nullptr;
uint32_t* gPixels = nullptr;
int gWidth = 0;
int gHeight = 0;
uint64_t gFrameCount = 0;
bool gHookInstalled = false;
bool gArmed = false;
bool gFramePosted = false;
std::string gStage = "idle";
std::string gErrorCategory;

uintptr_t dynamicAddress(uintptr_t base, uintptr_t value) {
    return value >= base ? value : base + value;
}

struct HookSearch {
    const char* symbol = nullptr;
    void** slot = nullptr;
};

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
        switch (item->d_tag) {
            case DT_SYMTAB:
                symbols = reinterpret_cast<const ElfW(Sym)*>(dynamicAddress(base, item->d_un.d_ptr));
                break;
            case DT_STRTAB:
                strings = reinterpret_cast<const char*>(dynamicAddress(base, item->d_un.d_ptr));
                break;
            case DT_JMPREL:
                relocs = reinterpret_cast<const void*>(dynamicAddress(base, item->d_un.d_ptr));
                break;
            case DT_PLTRELSZ:
                relocBytes = static_cast<size_t>(item->d_un.d_val);
                break;
            case DT_PLTREL:
                relocType = static_cast<int>(item->d_un.d_val);
                break;
            default:
                break;
        }
    }
    if (!symbols || !strings || !relocs || !relocBytes) return 0;

    if (relocType == DT_RELA) {
        const auto* entries = static_cast<const ElfW(Rela)*>(relocs);
        const size_t count = relocBytes / sizeof(ElfW(Rela));
        for (size_t i = 0; i < count; ++i) {
#if __SIZEOF_POINTER__ == 4
            const size_t resolvedIndex = ELF32_R_SYM(entries[i].r_info);
#else
            const size_t resolvedIndex = ELF64_R_SYM(entries[i].r_info);
#endif
            if (std::strcmp(strings + symbols[resolvedIndex].st_name, search->symbol) == 0) {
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
            unsigned long start = 0;
            unsigned long end = 0;
            char permissions[5] = {};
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
    // RELRO pages are normally read-only. Restoring read-only keeps the hook
    // local and prevents an accidental writable GOT from surviving the probe.
    mprotect(reinterpret_cast<void*>(page), static_cast<size_t>(pageSize), originalProtection);
    return true;
}

extern "C" void* loliCanvasViewConstructorHook(void* self) {
    CanvasCtor original = gOriginalCanvasCtor;
    void* result = original ? original(self) : self;
    FalconSurfaceProbe::instance().captureConstructedView(self);
    return result;
}

uint32_t makeColor(uint8_t red, uint8_t green, uint8_t blue) {
    // Skia ARGB8888 on these little-endian Falcon builds is stored as BGRA.
    return 0xff000000U | (static_cast<uint32_t>(red) << 16U) |
           (static_cast<uint32_t>(green) << 8U) | static_cast<uint32_t>(blue);
}

} // namespace

FalconSurfaceProbe& FalconSurfaceProbe::instance() {
    static FalconSurfaceProbe probe;
    return probe;
}

FalconSurfaceProbe::~FalconSurfaceProbe() {
    stop();
}

bool FalconSurfaceProbe::installHookLocked() {
    if (gHookInstalled) return true;

    CanvasCtor resolvedCanvasCtor = reinterpret_cast<CanvasCtor>(dlsym(RTLD_DEFAULT, kCanvasCtorSymbol));
    gCanvasPostFrame = reinterpret_cast<CanvasPostFrame>(dlsym(RTLD_DEFAULT, kCanvasPostFrameSymbol));
    gBitmapCtor = reinterpret_cast<BitmapCtor>(dlsym(RTLD_DEFAULT, kBitmapCtorSymbol));
    gBitmapDtor = reinterpret_cast<BitmapDtor>(dlsym(RTLD_DEFAULT, kBitmapDtorSymbol));
    gBitmapGetPixels = reinterpret_cast<BitmapGetPixels>(dlsym(RTLD_DEFAULT, kBitmapGetPixelsSymbol));
    gOperatorNew = reinterpret_cast<OperatorNew>(dlsym(RTLD_DEFAULT, "_Znwj"));
    if (!gOperatorNew) gOperatorNew = reinterpret_cast<OperatorNew>(dlsym(RTLD_DEFAULT, "_Znwm"));
    gOperatorDelete = reinterpret_cast<OperatorDelete>(dlsym(RTLD_DEFAULT, "_ZdlPv"));
    if (!resolvedCanvasCtor || !gCanvasPostFrame || !gBitmapCtor || !gBitmapDtor || !gBitmapGetPixels || !gOperatorNew || !gOperatorDelete) {
        gErrorCategory = "falcon_symbols_missing";
        gStage = "error";
        return false;
    }

    HookSearch search{kCanvasCtorSymbol, nullptr};
    dl_iterate_phdr(&findFalconPltSlot, &search);
    if (!search.slot) {
        gErrorCategory = "canvas_ctor_relocation_missing";
        gStage = "error";
        return false;
    }

    void* original = nullptr;
    if (!writePointer(search.slot, reinterpret_cast<void*>(&loliCanvasViewConstructorHook), &original) || !original) {
        gErrorCategory = "canvas_ctor_hook_failed";
        gStage = "error";
        return false;
    }
    // The GOT value can still be a lazy resolver trampoline. dlsym returns the
    // actual constructor and is safe to invoke from our wrapper.
    gOriginalCanvasCtor = resolvedCanvasCtor;
    gHookInstalled = true;
    gStage = "hook_ready";
    return true;
}

bool FalconSurfaceProbe::arm(int width, int height) {
    std::lock_guard<std::mutex> lock(gMutex);
    if (width < 32 || height < 32 || width > 640 || height > 360) {
        gErrorCategory = "invalid_dimensions";
        gStage = "error";
        return false;
    }
    if (!installHookLocked()) return false;
    destroyBitmapLocked();
    gCapturedView = nullptr;
    gWidth = width;
    gHeight = height;
    gFrameCount = 0;
    gFramePosted = false;
    gArmed = true;
    gErrorCategory.clear();
    gStage = "waiting_for_canvas";
    return true;
}

void FalconSurfaceProbe::captureConstructedView(void* view) {
    std::lock_guard<std::mutex> lock(gMutex);
    if (!gArmed || gCapturedView || !view) return;
    gCapturedView = view;
    gArmed = false;
    gStage = "canvas_captured";
}

bool FalconSurfaceProbe::ensureBitmapLocked() {
    if (gBitmap && gPixels) return true;
    if (!gBitmapCtor || !gBitmapGetPixels || !gOperatorNew) return false;
    // Falcon allocates 48 bytes for greenui::Bitmap on S6. Reserve extra room
    // so the same probe remains safe on the 64-bit X7 ABI.
    gBitmap = gOperatorNew(128);
    if (!gBitmap) return false;
    std::memset(gBitmap, 0, 128);
    // PixelFormat 1 maps to Skia ARGB8888 in the inspected Falcon build.
    gBitmapCtor(gBitmap, 1, gWidth, gHeight, true);
    gPixels = static_cast<uint32_t*>(gBitmapGetPixels(gBitmap));
    if (!gPixels) {
        destroyBitmapLocked();
        return false;
    }
    return true;
}

bool FalconSurfaceProbe::postPatternFrame(uint64_t tick) {
    std::lock_guard<std::mutex> lock(gMutex);
    if (!gCapturedView) {
        gErrorCategory = "canvas_not_captured";
        return false;
    }
    if (!ensureBitmapLocked()) {
        gErrorCategory = "bitmap_allocation_failed";
        gStage = "error";
        return false;
    }

    const int stripe = static_cast<int>((tick / 2U) % static_cast<uint64_t>(std::max(1, gWidth)));
    const int cell = 20;
    for (int y = 0; y < gHeight; ++y) {
        for (int x = 0; x < gWidth; ++x) {
            const bool checker = ((x / cell) + (y / cell)) % 2 == 0;
            uint8_t r = checker ? 22 : 8;
            uint8_t g = checker ? 86 : 34;
            uint8_t b = checker ? 148 : 76;
            if (std::abs(x - stripe) < 5) {
                r = 255;
                g = 68;
                b = 132;
            }
            if (x < 4 || y < 4 || x >= gWidth - 4 || y >= gHeight - 4) {
                r = 255;
                g = 255;
                b = 255;
            }
            gPixels[y * gWidth + x] = makeColor(r, g, b);
        }
    }
    gCanvasPostFrame(gCapturedView, gBitmap);
    ++gFrameCount;
    gFramePosted = true;
    gStage = "frame_posted";
    return true;
}

void FalconSurfaceProbe::destroyBitmapLocked() {
    if (gBitmap) {
        if (gBitmapDtor) gBitmapDtor(gBitmap);
        if (gOperatorDelete) gOperatorDelete(gBitmap);
    }
    gBitmap = nullptr;
    gPixels = nullptr;
}

void FalconSurfaceProbe::stop() {
    std::lock_guard<std::mutex> lock(gMutex);
    destroyBitmapLocked();
    gCapturedView = nullptr;
    gArmed = false;
    gFramePosted = false;
    gWidth = 0;
    gHeight = 0;
    gFrameCount = 0;
    gStage = gHookInstalled ? "hook_ready" : "idle";
    gErrorCategory.clear();
}

FalconSurfaceProbe::Status FalconSurfaceProbe::status() const {
    std::lock_guard<std::mutex> lock(gMutex);
    Status result;
    result.supported = gCanvasPostFrame && gBitmapCtor && gBitmapGetPixels;
    result.hookInstalled = gHookInstalled;
    result.armed = gArmed;
    result.viewCaptured = gCapturedView != nullptr;
    result.framePosted = gFramePosted;
    result.width = gWidth;
    result.height = gHeight;
    result.frameCount = gFrameCount;
    result.stage = gStage;
    result.errorCategory = gErrorCategory;
    return result;
}

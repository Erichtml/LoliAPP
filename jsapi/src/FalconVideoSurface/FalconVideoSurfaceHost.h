#pragma once

#include "looper/Handler.h"
#include "utils/StrongPtr.h"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace JQuick { class Handler; }
struct JSContext;

class FalconVideoSurfaceHost {
public:
    struct Status {
        bool supported = false;
        bool attached = false;
        bool firstFrame = false;
        bool rga = false;
        uint32_t generation = 0;
        std::string hostToken;
        std::string state = "unchecked";
        std::string backend = "none";
        std::string errorCategory;
        int width = 0;
        int height = 0;
        int sourceWidth = 0;
        int sourceHeight = 0;
        int viewWidth = 0;
        int viewHeight = 0;
        std::string candidateDimensions;
        bool viewHasBitmap = false;
        bool viewDrawn = false;
        uint32_t sampledNonBlack = 0;
        uint32_t sampledOpaque = 0;
        uint64_t convertedFrames = 0;
        uint64_t presentedFrames = 0;
        uint64_t droppedFrames = 0;
    };

    static FalconVideoSurfaceHost& instance();

    void setJsHandler(const JQuick::sp<JQuick::Handler>& handler);
    // Some firmware builds construct the Video module before JQModuleEnv has
    // published its handler.  Attach always runs on the owning JS thread, so
    // it can safely rebuild the handler from that context when necessary.
    void ensureJsHandler(JSContext* ctx);
    bool attach(uint32_t generation, const std::string& hostToken, int width, int height);
    bool update(uint32_t generation, const std::string& hostToken, int width, int height, bool visible);
    bool detach(uint32_t generation, const std::string& hostToken);
    void releaseAll();

    bool active() const;
    bool accepts(uint32_t generation) const;
    int width() const;
    int height() const;
    uint32_t generation() const;
    Status status() const;

    // The caller supplies tightly packed or explicitly-strided BGRA8888.
    // Frames never cross JS. CanvasView::postFrame() synchronously copies the
    // supplied Bitmap into CanvasView's own backing Bitmap on both shipping
    // Falcon ABIs, so one stable hand-off Bitmap is sufficient. The host mutex
    // serializes decoder writes with postFrame and pending frames use
    // latest-frame-wins backpressure.
    bool submitBgra(const uint8_t* pixels, int width, int height, int stride);
    // X7 fast path. The system librga is loaded at runtime so the same bridge
    // remains ABI-compatible on S6. NV12 is converted, scaled and letterboxed
    // directly into the Falcon-owned BGRA bitmap without crossing JS.
    bool submitNv12(const uint8_t* pixels, int width, int height, int stride);
    // S6 VDEC frames expose separate NV12 planes and strides. Convert and
    // contain-scale directly into Falcon's Bitmap; no pixels cross QuickJS.
    bool submitNv12Planes(const uint8_t* yPlane, int yStride,
                          const uint8_t* uvPlane, int uvStride,
                          int width, int height);
    bool rgaAvailable() const;
    // Must be called by a JS-facing bridge method.  The shipping Falcon
    // CanvasView only invalidates reliably when postFrame() runs in the same
    // QuickJS/Falcon call context as the proven standalone probe. Decoder
    // threads merely publish the latest frame; this method performs the
    // synchronous hand-off without moving pixels through JavaScript.
    bool pump(uint32_t generation, const std::string& hostToken);

    // Called only by the process-wide pass-through CanvasView hooks.
    void captureConstructedView(void* view);
    void captureDestroyedView(void* view);

private:
    FalconVideoSurfaceHost() = default;
    ~FalconVideoSurfaceHost();
    FalconVideoSurfaceHost(const FalconVideoSurfaceHost&) = delete;
    FalconVideoSurfaceHost& operator=(const FalconVideoSurfaceHost&) = delete;

    bool installHooksLocked();
    bool allocateBitmapLocked();
    void destroyBitmapLocked();
    void captureHandoffFrameLocked(uint32_t generation);
    bool restoreHandoffFrameLocked();
    void clearHandoffFrameLocked();
    void samplePixelsLocked();
    bool acceptFrameTimingLocked();
    void expirePendingAttach(uint32_t generation, const std::string& hostToken);
    bool selectMatchingCandidateLocked();
    void failLocked(const char* category);

    mutable std::mutex mutex_;
    JQuick::sp<JQuick::Handler> jsHandler_;
    void* falconBitmap_ = nullptr;
    uint8_t* falconPixels_ = nullptr;
    // A mode switch replaces the CanvasView even when the decoder is paused.
    // Keep one bounded copy of the last composited frame so the new host can
    // paint immediately without briefly resuming playback or showing the
    // opaque-black self-test forever.
    std::vector<uint8_t> handoffFrame_;
    uint32_t handoffGeneration_ = 0;
    int handoffWidth_ = 0;
    int handoffHeight_ = 0;
    void* view_ = nullptr;
    std::vector<void*> candidates_;
    uint32_t generation_ = 0;
    std::string hostToken_;
    int width_ = 0;
    int height_ = 0;
    int sourceWidth_ = 0;
    int sourceHeight_ = 0;
    uint64_t sequence_ = 0;
    uint64_t convertedFrames_ = 0;
    uint64_t presentedFrames_ = 0;
    uint64_t droppedFrames_ = 0;
    int64_t nextInlineFrameNs_ = 0;
    uint32_t sampledNonBlack_ = 0;
    uint32_t sampledOpaque_ = 0;
    bool hooksInstalled_ = false;
    bool armed_ = false;
    bool attached_ = false;
    bool visible_ = true;
    bool firstFrame_ = false;
    bool frameReady_ = false;
    std::string state_ = "unchecked";
    std::string errorCategory_;
};

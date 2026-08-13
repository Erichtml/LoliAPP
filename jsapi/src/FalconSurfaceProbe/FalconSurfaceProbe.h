#ifndef LOLI_FALCON_SURFACE_PROBE_H
#define LOLI_FALCON_SURFACE_PROBE_H

#include <cstdint>
#include <string>

class FalconSurfaceProbe {
public:
    struct Status {
        bool supported = false;
        bool hookInstalled = false;
        bool armed = false;
        bool viewCaptured = false;
        bool framePosted = false;
        int width = 0;
        int height = 0;
        uint64_t frameCount = 0;
        std::string stage;
        std::string errorCategory;
    };

    static FalconSurfaceProbe& instance();

    bool arm(int width, int height);
    bool postPatternFrame(uint64_t tick);
    void stop();
    Status status() const;

    // Called by the patched Falcon CanvasView constructor PLT entry.
    void captureConstructedView(void* view);

private:
    FalconSurfaceProbe() = default;
    ~FalconSurfaceProbe();
    FalconSurfaceProbe(const FalconSurfaceProbe&) = delete;
    FalconSurfaceProbe& operator=(const FalconSurfaceProbe&) = delete;

    bool installHookLocked();
    bool ensureBitmapLocked();
    void destroyBitmapLocked();
};

#endif

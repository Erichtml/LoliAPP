#include "cvi_sys_guard.h"

#include <atomic>
#include <cstdio>
#include <dlfcn.h>

namespace {
std::atomic<unsigned int> gV4l2OpenCalls{0};
std::atomic<unsigned int> gV4l2CloseCalls{0};
std::atomic<unsigned int> gVpssInitCalls{0};
std::atomic<unsigned int> gDisplayInitCalls{0};
std::atomic<unsigned int> gDwaInitCalls{0};
std::atomic<unsigned int> gIspInitCalls{0};
}

/*
 * The S6 firmware libsys.so implements CVI_SYS_Init() as a process-wide media
 * bootstrap. In addition to the base memory services needed by VDEC it opens
 * VPSS, display, DWA and ISP devices. CaptureFrame already owns and polls the
 * ISP devices, and this firmware's ISP driver is not safe when a second process
 * opens and closes that stack. libsys calls these exported functions through
 * PLT relocations, so the worker executable preempts only the unrelated device
 * initialisers while retaining the base/devm setup.
 */
extern "C" int v4l2_dev_open(int, int, int) {
    gV4l2OpenCalls.fetch_add(1, std::memory_order_relaxed);
    return 0;
}

extern "C" int v4l2_dev_close(int, int, int) {
    gV4l2CloseCalls.fetch_add(1, std::memory_order_relaxed);
    return 0;
}

extern "C" int init_vpss_device(void) {
    gVpssInitCalls.fetch_add(1, std::memory_order_relaxed);
    return 0;
}

extern "C" int init_disp_device(void) {
    gDisplayInitCalls.fetch_add(1, std::memory_order_relaxed);
    return 0;
}

extern "C" int init_dwa_device(void) {
    gDwaInitCalls.fetch_add(1, std::memory_order_relaxed);
    return 0;
}

extern "C" int init_isp_device(void) {
    gIspInitCalls.fetch_add(1, std::memory_order_relaxed);
    return 0;
}

/* These setters run immediately after the skipped media-device initialisers. */
extern "C" int CVI_SYS_SetVIVPSSMode(const void *) {
    return 0;
}

extern "C" int CVI_SYS_SetVPSSModeEx(const void *) {
    return 0;
}

extern "C" void loli_cvi_sys_guard_reset(void) {
    gV4l2OpenCalls.store(0, std::memory_order_relaxed);
    gV4l2CloseCalls.store(0, std::memory_order_relaxed);
    gVpssInitCalls.store(0, std::memory_order_relaxed);
    gDisplayInitCalls.store(0, std::memory_order_relaxed);
    gDwaInitCalls.store(0, std::memory_order_relaxed);
    gIspInitCalls.store(0, std::memory_order_relaxed);
}

extern "C" struct LoliCviSysGuardStatus loli_cvi_sys_guard_status(void) {
    return {
        gV4l2OpenCalls.load(std::memory_order_relaxed),
        gV4l2CloseCalls.load(std::memory_order_relaxed),
        gVpssInitCalls.load(std::memory_order_relaxed),
        gDisplayInitCalls.load(std::memory_order_relaxed),
        gDwaInitCalls.load(std::memory_order_relaxed),
        gIspInitCalls.load(std::memory_order_relaxed),
    };
}

extern "C" int loli_cvi_sys_guard_is_preempting(void) {
    return dlsym(RTLD_DEFAULT, "v4l2_dev_open") ==
               reinterpret_cast<void *>(&v4l2_dev_open) &&
           dlsym(RTLD_DEFAULT, "v4l2_dev_close") ==
               reinterpret_cast<void *>(&v4l2_dev_close) &&
           dlsym(RTLD_DEFAULT, "init_isp_device") ==
               reinterpret_cast<void *>(&init_isp_device) &&
           dlsym(RTLD_DEFAULT, "CVI_SYS_SetVIVPSSMode") ==
               reinterpret_cast<void *>(&CVI_SYS_SetVIVPSSMode) &&
           dlsym(RTLD_DEFAULT, "CVI_SYS_SetVPSSModeEx") ==
               reinterpret_cast<void *>(&CVI_SYS_SetVPSSModeEx);
}

#pragma once

#ifdef __cplusplus
extern "C" {
#endif

struct LoliCviSysGuardStatus {
    unsigned int v4l2OpenCalls;
    unsigned int v4l2CloseCalls;
    unsigned int vpssInitCalls;
    unsigned int displayInitCalls;
    unsigned int dwaInitCalls;
    unsigned int ispInitCalls;
};

void loli_cvi_sys_guard_reset(void);
struct LoliCviSysGuardStatus loli_cvi_sys_guard_status(void);
int loli_cvi_sys_guard_is_preempting(void);

#ifdef __cplusplus
}
#endif

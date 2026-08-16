// SPDX-License-Identifier: MIT
#include <algorithm>
#include <atomic>
#include <cerrno>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <dlfcn.h>
#include <fcntl.h>
#include <linux/limits.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <string>
#include <sys/file.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <sys/utsname.h>
#include <time.h>
#include <unistd.h>
#include <vector>

#include "cvi_vdec_minimal.h"
#include "cvi_sys_guard.h"
#include "../../vcodec/s6/source/cv182x_vcodec_abi.h"

namespace {

constexpr const char* kExpectedKernel = "4.19.164-tag--g98c5e35349c5";
constexpr const char* kExpectedBoard = "Cvitek Cv1826 for Youdao Plum V0 version";
constexpr const char* kExpectedModuleSha = "96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b";
constexpr int kChannel = 0;
constexpr uint32_t kFrameMagic = 0x4c565046U; // LVPF
constexpr uint32_t kFrameVersion = 1;
constexpr size_t kMaxAccessUnit = 8U * 1024U * 1024U;
constexpr const char* kOwnerMarker = "/tmp/loli-s6-vdec.owner";
constexpr const char* kManagedMarker = "/tmp/loli-s6-vdec.managed";
constexpr const char* kManagedValue = "0.6.0 96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b";

std::atomic<bool> gStop{false};

struct FrameHeader {
    uint32_t magic;
    uint32_t version;
    uint32_t width;
    uint32_t height;
    uint32_t y_stride;
    uint32_t uv_stride;
    uint32_t y_bytes;
    uint32_t uv_bytes;
    uint64_t pts;
    uint64_t sequence;
};

struct Api {
    cvi_s32 (*sys_init)(void) = nullptr;
    cvi_s32 (*sys_exit)(void) = nullptr;
    void* (*sys_mmap)(cvi_u64, cvi_u32) = nullptr;
    void* (*sys_mmap_cache)(cvi_u64, cvi_u32) = nullptr;
    cvi_s32 (*sys_munmap)(void*, cvi_u32) = nullptr;
    cvi_s32 (*sys_invalidate_cache)(cvi_u64, void*, cvi_u32) = nullptr;
    cvi_s32 (*create)(cvi_s32, const struct cvi_vdec_chn_attr*) = nullptr;
    cvi_s32 (*destroy)(cvi_s32) = nullptr;
    cvi_s32 (*get_param)(cvi_s32, struct cvi_vdec_chn_param*) = nullptr;
    cvi_s32 (*set_param)(cvi_s32, const struct cvi_vdec_chn_param*) = nullptr;
    cvi_s32 (*start)(cvi_s32) = nullptr;
    cvi_s32 (*stop)(cvi_s32) = nullptr;
    cvi_s32 (*reset)(cvi_s32) = nullptr;
    cvi_s32 (*send)(cvi_s32, const struct cvi_vdec_stream*, cvi_s32) = nullptr;
    cvi_s32 (*get_frame)(cvi_s32, struct cvi_video_frame_info*, cvi_s32) = nullptr;
    cvi_s32 (*release_frame)(cvi_s32, const struct cvi_video_frame_info*) = nullptr;
    cvi_s32 (*query)(cvi_s32, struct cvi_vdec_chn_status*) = nullptr;
    cvi_s32 (*get_mod_param)(void*) = nullptr;
    cvi_s32 (*set_mod_param)(const void*) = nullptr;
    cvi_s32 (*get_sram_memory)(cvi_s32, struct cv182x_vpudrv_buffer*) = nullptr;
    std::vector<void*> handles;
};

struct FramePacket {
    FrameHeader header = {};
    std::vector<uint8_t> y;
    std::vector<uint8_t> uv;
};

struct OutputState {
    pthread_mutex_t mutex = PTHREAD_MUTEX_INITIALIZER;
    pthread_cond_t condition = PTHREAD_COND_INITIALIZER;
    bool stopping = false;
    std::deque<FramePacket> pending;
    std::atomic<bool> failed{false};
    // Keep counters lock-free on the ARMv7 worker; 64-bit atomics would add a
    // libatomic runtime dependency which the target firmware does not carry.
    std::atomic<uint32_t> delivered{0};
    std::atomic<uint32_t> dropped{0};
};

enum SenderEndReason {
    SENDER_RUNNING = 0,
    SENDER_CLEAN_EOF = 1,
    SENDER_STOPPED = 2,
    SENDER_INPUT_ERROR = 3,
    SENDER_PARSE_ERROR = 4,
    SENDER_SEND_ERROR = 5,
    SENDER_EOS_ERROR = 6,
};

enum PictureKind : uint8_t {
    PICTURE_TRUSTED = 0,
    PICTURE_B = 1,
    PICTURE_UNKNOWN = 2,
};

struct PictureOrderState {
    pthread_mutex_t mutex = PTHREAD_MUTEX_INITIALIZER;
    struct Stamp {
        uint64_t pts;
        PictureKind kind;
    };
    std::deque<Stamp> submitted;
    uint32_t parsed = 0;
    uint32_t unknown = 0;
    uint32_t matched = 0;
    uint32_t missing = 0;
};

struct SenderState {
    Api* api = nullptr;
    std::atomic<bool> done{false};
    std::atomic<bool> failed{false};
    std::atomic<int> endReason{SENDER_RUNNING};
    std::atomic<uint32_t> submitted{0};
    std::atomic<uint32_t> consumed{0};
    std::deque<std::vector<uint8_t>> retained;
    size_t retainedBytes = 0;
    // The CV1826 CODA9 firmware drops pictures when the input queue is kept
    // twelve access units ahead of displayed output. Six preserves decoder
    // utilisation while staying within the observed DPB/reorder headroom.
    uint32_t maxSubmittedAhead = 6;
    // Optional diagnostic pacing after a successful VDEC_SendStream().  The
    // vendor sample sleeps after every access unit; keep this configurable so
    // we can verify whether this firmware requires producer-side pacing
    // independently from the existing decoded-frame backpressure.
    uint32_t sendIntervalUs = 0;
    bool frameMode = true;
    uint64_t pts = 0;
    PictureOrderState pictures;
};

uint32_t submissionAheadLimit(const SenderState& sender) {
    // Start with the same bounded window used in steady state. If a stream
    // genuinely needs more reorder depth, waitForSubmissionRoom() grows this
    // one AU at a time after a measured 100 ms stall. A fixed 24-AU startup
    // burst overfilled the CV1826 display queue before its first picture and
    // deterministically discarded early B pictures.
    return sender.maxSubmittedAhead;
}

bool waitForSubmissionRoom(SenderState& sender) {
    uint32_t limit = submissionAheadLimit(sender);
    uint32_t lastConsumed = sender.consumed.load();
    uint32_t stagnantPolls = 0;
    while (!gStop.load() && sender.submitted.load() - sender.consumed.load() >= limit) {
        usleep(1000);
        const uint32_t consumed = sender.consumed.load();
        if (consumed != lastConsumed) {
            lastConsumed = consumed;
            stagnantPolls = 0;
            limit = submissionAheadLimit(sender);
        } else if (++stagnantPolls >= 100U) {
            // Feed one additional AU after a genuine 100 ms decoder stall.
            // This crosses deep reference/GOP boundaries without maintaining
            // the permanently deep queue that made the firmware drop frames.
            limit = std::min<uint32_t>(64U, limit + 1U);
            stagnantPolls = 0;
        }
    }
    return !gStop.load();
}

void onSignal(int) { gStop.store(true); }

void reportSram(Api& api, const char* phase) {
    if (!api.get_sram_memory) {
        dprintf(STDERR_FILENO, "vdec_sram=phase:%s query:-1 symbol_missing:1\n", phase);
        return;
    }
    struct cv182x_vpudrv_buffer sram = {};
    const cvi_s32 result = api.get_sram_memory(1, &sram);
    dprintf(STDERR_FILENO,
            "vdec_sram=phase:%s query:%d size:%u phys_nonzero:%u base_nonzero:%u virt_nonzero:%u\n",
            phase, result, sram.size, sram.phys_addr != 0, sram.base != 0,
            sram.virt_addr != 0);
}

bool writeAll(int fd, const void* data, size_t size) {
    const uint8_t* cursor = static_cast<const uint8_t*>(data);
    uint32_t blockedPolls = 0;
    while (size) {
        const ssize_t amount = write(fd, cursor, size);
        if (amount > 0) {
            cursor += amount;
            size -= static_cast<size_t>(amount);
            continue;
        }
        if (amount < 0 && errno == EINTR) continue;
        if (amount < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
            pollfd output = { fd, POLLOUT, 0 };
            const int ready = poll(&output, 1, 50);
            if (ready > 0) { blockedPolls = 0; continue; }
            if (ready == 0 && (!gStop.load() || ++blockedPolls < 10)) continue;
            if (errno == EINTR) continue;
        }
        return false;
    }
    return size == 0;
}

void* outputMain(void* opaque) {
    OutputState& output = *static_cast<OutputState*>(opaque);
    for (;;) {
        FramePacket packet;
        pthread_mutex_lock(&output.mutex);
        while (!output.stopping && output.pending.empty()) pthread_cond_wait(&output.condition, &output.mutex);
        if (output.stopping && output.pending.empty()) {
            pthread_mutex_unlock(&output.mutex);
            break;
        }
        packet = std::move(output.pending.front());
        output.pending.pop_front();
        pthread_mutex_unlock(&output.mutex);
        if (!writeAll(STDOUT_FILENO, &packet.header, sizeof(packet.header)) ||
            !writeAll(STDOUT_FILENO, packet.y.data(), packet.y.size()) ||
            !writeAll(STDOUT_FILENO, packet.uv.data(), packet.uv.size())) {
            output.failed.store(true);
            gStop.store(true);
            break;
        }
        ++output.delivered;
    }
    return nullptr;
}

bool enqueueLatest(OutputState& output, FramePacket&& packet) {
    pthread_mutex_lock(&output.mutex);
    if (output.stopping) {
        pthread_mutex_unlock(&output.mutex);
        return false;
    }
    // A short queue is required for H.264 display reordering and for the
    // chroma repair stage below.  It is deliberately bounded: if Falcon stops
    // consuming, keep recent video instead of blocking VDEC and its audio
    // clock behind an unbounded pipe backlog.
    constexpr size_t kMaxPendingFrames = 12;
    if (output.pending.size() >= kMaxPendingFrames) {
        output.pending.pop_front();
        ++output.dropped;
    }
    output.pending.emplace_back(std::move(packet));
    pthread_cond_signal(&output.condition);
    pthread_mutex_unlock(&output.mutex);
    return true;
}

std::string readSmallFile(const char* path) {
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return {};
    char buffer[512] = {};
    ssize_t got = read(fd, buffer, sizeof(buffer) - 1);
    close(fd);
    if (got <= 0) return {};
    std::string value(buffer, static_cast<size_t>(got));
    while (!value.empty() && (value.back() == '\0' || value.back() == '\n' || value.back() == '\r')) value.pop_back();
    return value;
}

bool moduleLoaded() {
    const std::string modules = readSmallFile("/proc/modules");
    if (modules.find("cv182x_vcodec_compat ") != std::string::npos) return true;
    FILE* file = fopen("/proc/modules", "r");
    if (!file) return false;
    char line[512];
    bool found = false;
    while (fgets(line, sizeof(line), file)) {
        if (strncmp(line, "cv182x_vcodec_compat ", 24) == 0) { found = true; break; }
    }
    fclose(file);
    return found;
}

long readOwnerPid() {
    int fd = open(kOwnerMarker, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return -1;
    char value[32] = {};
    const ssize_t got = read(fd, value, sizeof(value) - 1);
    close(fd);
    if (got <= 0) return -1;
    char* end = nullptr;
    const long pid = strtol(value, &end, 10);
    return end != value && pid > 0 ? pid : -1;
}

bool managedMarkerValid() {
    return readSmallFile(kManagedMarker) == kManagedValue;
}

bool resetCoordinationIfIdle() {
    const std::string status = readSmallFile("/sys/kernel/debug/cv182x_vcodec_compat/status");
    if (status.empty() || status.find("open_count=0\n") == std::string::npos ||
        status.find("coord_open_count=0\n") == std::string::npos ||
        status.find("instance_count=0\n") == std::string::npos ||
        status.find("clocks_enabled=000000000\n") == std::string::npos) return false;
    // The vendor library has two process-shared regions: the VDI instance
    // pool and the higher-level coordination page. A killed process can leave
    // locks in either one, so reset both while the exclusive worker lock and
    // zero-user status prove there is no live decoder.
    const int vcodecFd = open(CV182X_VCODEC_DEVICE, O_RDWR | O_CLOEXEC);
    if (vcodecFd < 0) return false;
    struct cv182x_vpudrv_buffer pool = {};
    pool.size = CV182X_VDI_INSTANCE_POOL_SIZE;
    if (ioctl(vcodecFd, VDI_IOCTL_GET_INSTANCE_POOL, &pool) != 0 ||
        pool.phys_addr != CV182X_MMAP_TOKEN_INSTANCE_POOL) {
        close(vcodecFd);
        return false;
    }
    const long pageSizeValue = sysconf(_SC_PAGESIZE);
    if (pageSizeValue <= 0) { close(vcodecFd); return false; }
    const size_t pageSize = static_cast<size_t>(pageSizeValue);
    const size_t poolMapSize = (CV182X_VDI_INSTANCE_POOL_SIZE + pageSize - 1U) & ~(pageSize - 1U);
    void* poolMap = mmap(nullptr, poolMapSize, PROT_READ | PROT_WRITE,
                         MAP_SHARED, vcodecFd, 0);
    if (poolMap == MAP_FAILED) { close(vcodecFd); return false; }
    memset(poolMap, 0, poolMapSize);
    __sync_synchronize();
    const bool poolOk = static_cast<volatile uint8_t*>(poolMap)[0] == 0 &&
                        static_cast<volatile uint8_t*>(poolMap)[poolMapSize - 1] == 0;
    munmap(poolMap, poolMapSize);
    close(vcodecFd);
    if (!poolOk) return false;

    const int fd = open(CV182X_VCODEC_SHM_DEVICE, O_RDWR | O_CLOEXEC);
    if (fd < 0) return false;
    constexpr size_t kCoordSize = 229376;
    void* mapped = mmap(nullptr, kCoordSize, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    if (mapped == MAP_FAILED) { close(fd); return false; }
    memset(mapped, 0, kCoordSize);
    // This is a shared vmalloc mapping, not a file-backed page cache. Writes
    // are immediately visible to the kernel allocation; old kernels may
    // reject msync() with EINVAL even though the reset itself succeeded.
    __sync_synchronize();
    const bool ok = static_cast<volatile uint8_t*>(mapped)[0] == 0 &&
                    static_cast<volatile uint8_t*>(mapped)[kCoordSize - 1] == 0;
    munmap(mapped, kCoordSize);
    close(fd);
    dprintf(STDERR_FILENO, "coord_preflight_reset=%d\n", ok ? 1 : 0);
    return ok;
}

bool writeMarker(const char* path, const char* value) {
    int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
    if (fd < 0) return false;
    const size_t length = strlen(value);
    const bool ok = write(fd, value, length) == static_cast<ssize_t>(length) &&
                    write(fd, "\n", 1) == 1 && fsync(fd) == 0;
    close(fd);
    if (!ok) unlink(path);
    return ok;
}

bool verifySha256(const std::string& path) {
    int pipefd[2];
    if (pipe(pipefd) != 0) return false;
    pid_t pid = fork();
    if (pid == 0) {
        dup2(pipefd[1], STDOUT_FILENO);
        close(pipefd[0]); close(pipefd[1]);
        execlp("sha256sum", "sha256sum", path.c_str(), static_cast<char*>(nullptr));
        _exit(127);
    }
    close(pipefd[1]);
    char output[160] = {};
    const ssize_t got = read(pipefd[0], output, sizeof(output) - 1);
    close(pipefd[0]);
    int status = 0;
    if (pid > 0) waitpid(pid, &status, 0);
    return got >= 64 && WIFEXITED(status) && WEXITSTATUS(status) == 0 &&
           std::string(output, 64) == kExpectedModuleSha;
}

bool loadKernelModule(const std::string& path, bool* owned) {
    *owned = false;
    if (moduleLoaded()) {
        const std::string version = readSmallFile("/sys/module/cv182x_vcodec_compat/version");
        if (version != "0.6.0" || access("/dev/vcodec", R_OK | W_OK) != 0 ||
            access("/dev/cvi-vcodec", R_OK | W_OK) != 0) return false;
        // A compatible-looking module without our managed marker may have
        // been loaded by another process. Never borrow or unload it. A live
        // owner likewise belongs to another active session.
        if (!managedMarkerValid()) return false;
        const long owner = readOwnerPid();
        if (owner > 0 && owner != static_cast<long>(getpid()) && kill(static_cast<pid_t>(owner), 0) == 0) {
            return false;
        }
        // A dead owner is an interrupted LoliAPP worker. We hold the exclusive
        // lock, so claim the already verified resident module without an
        // unload/reload cycle. The module remains non-persistent across reboot.
        if (owner > 0) unlink(kOwnerMarker);
        *owned = true;
        return true;
    }
    if (!verifySha256(path)) return false;
    int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
#if defined(SYS_finit_module)
    int rc = static_cast<int>(syscall(SYS_finit_module, fd, "allow_hw=1 debug=0", 0));
#else
    int rc = -1;
    errno = ENOSYS;
#endif
    if (rc != 0 && errno == ENOSYS) {
        struct stat st = {};
        if (fstat(fd, &st) != 0 || st.st_size <= 0 || st.st_size > 4 * 1024 * 1024) {
            close(fd); return false;
        }
        std::vector<uint8_t> image(static_cast<size_t>(st.st_size));
        size_t offset = 0;
        while (offset < image.size()) {
            const ssize_t got = pread(fd, image.data() + offset, image.size() - offset, static_cast<off_t>(offset));
            if (got <= 0) { close(fd); return false; }
            offset += static_cast<size_t>(got);
        }
#if defined(SYS_init_module)
        rc = static_cast<int>(syscall(SYS_init_module, image.data(), image.size(), "allow_hw=1 debug=0"));
#else
        rc = -1;
        errno = ENOSYS;
#endif
    }
    close(fd);
    if (rc != 0) return false;
    *owned = true;
    for (int attempt = 0; attempt < 50; ++attempt) {
        if (access("/dev/vcodec", R_OK | W_OK) == 0 && access("/dev/cvi-vcodec", R_OK | W_OK) == 0) return true;
        usleep(10000);
    }
    *owned = false;
    return false;
}

void* loadGlobal(Api& api, const char* name) {
    // The factory middleware has optional cross-library references which are
    // resolved only after all CVI libraries are in the global namespace.
    // This matches the proven smoke tool and avoids rejecting a usable stack
    // during eager relocation.
    void* handle = dlopen(name, RTLD_LAZY | RTLD_GLOBAL);
    if (handle) api.handles.push_back(handle);
    return handle;
}

template <typename T>
bool loadSymbol(void* handle, const char* name, T* value) {
    *value = reinterpret_cast<T>(dlsym(handle, name));
    return *value != nullptr;
}

bool loadApi(Api& api) {
    loadGlobal(api, "libpthread.so.0");
    void* sys = loadGlobal(api, "libsys.so");
    loadGlobal(api, "libvpu.so");
    loadGlobal(api, "libcvitracer.so");
    void* codec = loadGlobal(api, "libcvi_vcodec.so");
    loadGlobal(api, "libcvi_jpeg.so");
    void* vdec = loadGlobal(api, "libvdec.so");
    if (sys) {
        // Cached mappings plus an explicit invalidate are required before the
        // CPU reads frames written by CV1826's VDEC.  Keep CVI_SYS_Mmap as a
        // compatibility fallback for older middleware which lacks either
        // optional symbol.
        loadSymbol(sys, "CVI_SYS_MmapCache", &api.sys_mmap_cache);
        loadSymbol(sys, "CVI_SYS_IonInvalidateCache", &api.sys_invalidate_cache);
    }
    if (codec) loadSymbol(codec, "vdi_get_sram_memory", &api.get_sram_memory);
    return sys && codec && vdec && loli_cvi_sys_guard_is_preempting() &&
        loadSymbol(sys, "CVI_SYS_Init", &api.sys_init) &&
        loadSymbol(sys, "CVI_SYS_Exit", &api.sys_exit) &&
        loadSymbol(sys, "CVI_SYS_Mmap", &api.sys_mmap) &&
        loadSymbol(sys, "CVI_SYS_Munmap", &api.sys_munmap) &&
        loadSymbol(vdec, "CVI_VDEC_CreateChn", &api.create) &&
        loadSymbol(vdec, "CVI_VDEC_DestroyChn", &api.destroy) &&
        loadSymbol(vdec, "CVI_VDEC_GetChnParam", &api.get_param) &&
        loadSymbol(vdec, "CVI_VDEC_SetChnParam", &api.set_param) &&
        loadSymbol(vdec, "CVI_VDEC_StartRecvStream", &api.start) &&
        loadSymbol(vdec, "CVI_VDEC_StopRecvStream", &api.stop) &&
        loadSymbol(vdec, "CVI_VDEC_ResetChn", &api.reset) &&
        loadSymbol(vdec, "CVI_VDEC_SendStream", &api.send) &&
        loadSymbol(vdec, "CVI_VDEC_GetFrame", &api.get_frame) &&
        loadSymbol(vdec, "CVI_VDEC_ReleaseFrame", &api.release_frame) &&
        loadSymbol(vdec, "CVI_VDEC_QueryStatus", &api.query) &&
        loadSymbol(vdec, "CVI_VDEC_GetModParam", &api.get_mod_param) &&
        loadSymbol(vdec, "CVI_VDEC_SetModParam", &api.set_mod_param);
}

size_t findAud(const std::vector<uint8_t>& data, size_t from) {
    for (size_t i = from; i + 4 < data.size(); ++i) {
        size_t nal = 0;
        if (data[i] || data[i + 1]) continue;
        if (data[i + 2] == 1) nal = i + 3;
        else if (!data[i + 2] && data[i + 3] == 1) nal = i + 4;
        else continue;
        if ((data[nal] & 0x1fU) == 9U) return i;
    }
    return SIZE_MAX;
}

struct RbspReader {
    const std::vector<uint8_t>& bytes;
    size_t bit = 0;

    bool readBit(uint32_t* value) {
        if (!value || bit >= bytes.size() * 8U) return false;
        *value = (bytes[bit / 8U] >> (7U - bit % 8U)) & 1U;
        ++bit;
        return true;
    }

    bool readUe(uint32_t* value) {
        if (!value) return false;
        uint32_t leading = 0, current = 0;
        while (leading < 31U) {
            if (!readBit(&current)) return false;
            if (current) break;
            ++leading;
        }
        if (!current) return false;
        uint32_t suffix = 0;
        for (uint32_t i = 0; i < leading; ++i) {
            if (!readBit(&current)) return false;
            suffix = (suffix << 1U) | current;
        }
        *value = ((1U << leading) - 1U) + suffix;
        return true;
    }
};

PictureKind parseAccessUnitPictureKind(const std::vector<uint8_t>& data) {
    for (size_t i = 0; i + 4U < data.size(); ++i) {
        size_t nal = SIZE_MAX;
        if (data[i] == 0 && data[i + 1U] == 0 && data[i + 2U] == 1) nal = i + 3U;
        else if (i + 4U < data.size() && data[i] == 0 && data[i + 1U] == 0 &&
                 data[i + 2U] == 0 && data[i + 3U] == 1) nal = i + 4U;
        if (nal == SIZE_MAX || nal >= data.size()) continue;
        const uint8_t type = data[nal] & 0x1fU;
        if (type != 1U && type != 5U) continue;
        size_t end = data.size();
        for (size_t j = nal + 1U; j + 3U < data.size(); ++j) {
            if (data[j] == 0 && data[j + 1U] == 0 &&
                (data[j + 2U] == 1 || (j + 3U < data.size() && data[j + 2U] == 0 && data[j + 3U] == 1))) {
                end = j;
                break;
            }
        }
        std::vector<uint8_t> rbsp;
        rbsp.reserve(end - nal);
        uint32_t zeroes = 0;
        for (size_t j = nal + 1U; j < end; ++j) {
            const uint8_t value = data[j];
            if (zeroes >= 2U && value == 3U) { zeroes = 0; continue; }
            rbsp.push_back(value);
            zeroes = value == 0 ? zeroes + 1U : 0U;
        }
        RbspReader reader{rbsp};
        uint32_t firstMb = 0, sliceType = 0;
        if (!reader.readUe(&firstMb) || !reader.readUe(&sliceType)) return PICTURE_UNKNOWN;
        (void)firstMb;
        return sliceType % 5U == 1U ? PICTURE_B : PICTURE_TRUSTED;
    }
    return PICTURE_UNKNOWN;
}

void recordAccessUnitPicture(SenderState& sender, const std::vector<uint8_t>& data,
                             uint64_t pts) {
    const PictureKind kind = parseAccessUnitPictureKind(data);
    pthread_mutex_lock(&sender.pictures.mutex);
    ++sender.pictures.parsed;
    if (kind == PICTURE_UNKNOWN) ++sender.pictures.unknown;
    sender.pictures.submitted.push_back({pts, kind});
    // The middleware can drop display pictures while retaining their input
    // timestamps. Keep several GOPs so a delayed/reordered output can still be
    // classified, but never let malformed input grow this diagnostic state.
    while (sender.pictures.submitted.size() > 256U)
        sender.pictures.submitted.pop_front();
    pthread_mutex_unlock(&sender.pictures.mutex);
}

PictureKind takeDisplayPictureKind(SenderState& sender, uint64_t pts) {
    pthread_mutex_lock(&sender.pictures.mutex);
    PictureKind kind = PICTURE_UNKNOWN;
    auto match = std::find_if(sender.pictures.submitted.begin(),
                              sender.pictures.submitted.end(),
                              [pts](const PictureOrderState::Stamp& stamp) {
                                  return stamp.pts == pts;
                              });
    if (match != sender.pictures.submitted.end()) {
        kind = match->kind;
        sender.pictures.submitted.erase(match);
        ++sender.pictures.matched;
    } else {
        ++sender.pictures.missing;
    }
    pthread_mutex_unlock(&sender.pictures.mutex);
    return kind;
}

bool sendAccessUnit(SenderState& sender, const std::vector<uint8_t>& data) {
    if (data.empty() || data.size() > kMaxAccessUnit) return false;
    struct cvi_vdec_stream stream = {};
    const uint64_t pts = sender.pts;
    stream.length = static_cast<cvi_u32>(data.size());
    stream.pts = pts;
    stream.end_of_frame = sender.frameMode ? 1 : 0;
    stream.display = 1;
    stream.address = const_cast<cvi_u8*>(data.data());
    for (int retry = 0; retry < 20 && !gStop.load(); ++retry) {
        if (sender.api->send(kChannel, &stream, 1000) == CVI_SUCCESS) {
            recordAccessUnitPicture(sender, data, pts);
            ++sender.submitted;
            ++sender.pts;
            if (sender.sendIntervalUs)
                usleep(std::min<uint32_t>(sender.sendIntervalUs, 1000000U));
            return true;
        }
        usleep(10000);
    }
    return false;
}

void* senderMain(void* opaque) {
    SenderState& sender = *static_cast<SenderState*>(opaque);
    std::vector<uint8_t> pending;
    // The CV18xx middleware accepts SendStream before its worker has consumed
    // the caller's bytes. Keep a small, bounded set of AU allocations stable
    // and apply explicit backpressure instead of immediately memmoving the
    // source vector underneath the decoder.
    // CVI_VDEC_SendStream() returns before the CODA9 firmware has necessarily
    // copied the supplied access-unit bytes. The original hardware smoke test
    // kept its whole input allocation alive; retaining only 16 old AUs here
    // allowed their vectors to be freed and reused while delayed B-frame GOPs
    // still referenced them. Keep a bounded multi-GOP lifetime instead.
    constexpr uint32_t kRetainSafetyFrames = 256;
    constexpr size_t kMaxRetainedBytes = 64U * 1024U * 1024U;
    auto trimRetained = [&]() {
        const uint32_t submitted = sender.submitted.load();
        const uint32_t consumed = sender.consumed.load();
        const size_t required = static_cast<size_t>(submitted - std::min(submitted, consumed)) +
                                kRetainSafetyFrames;
        while (sender.retained.size() > required && !sender.retained.empty()) {
            sender.retainedBytes -= sender.retained.front().size();
            sender.retained.pop_front();
        }
    };
    pending.reserve(1024 * 1024);
    bool sawAud = false;
    uint8_t input[64 * 1024];
    while (!gStop.load()) {
        const ssize_t got = read(STDIN_FILENO, input, sizeof(input));
        if (got > 0) {
            pending.insert(pending.end(), input, input + got);
            if (pending.size() > kMaxAccessUnit * 2U) {
                sender.failed.store(true);
                sender.endReason.store(SENDER_PARSE_ERROR);
                break;
            }
            for (;;) {
                const size_t first = findAud(pending, 0);
                if (first == SIZE_MAX) break;
                const size_t next = findAud(pending, first + 4);
                if (next == SIZE_MAX) { sawAud = true; break; }
                // Keep leading SPS/PPS with the first AU, matching the proven smoke path.
                const size_t amount = next;
                if (!waitForSubmissionRoom(sender)) goto done;
                trimRetained();
                if (sender.retainedBytes + amount > kMaxRetainedBytes) {
                    sender.failed.store(true);
                    sender.endReason.store(SENDER_PARSE_ERROR);
                    goto done;
                }
                sender.retained.emplace_back(pending.begin(), pending.begin() + static_cast<ptrdiff_t>(amount));
                sender.retainedBytes += sender.retained.back().size();
                if (!sendAccessUnit(sender, sender.retained.back())) {
                    sender.retainedBytes -= sender.retained.back().size();
                    sender.retained.pop_back();
                    if (gStop.load()) sender.endReason.store(SENDER_STOPPED);
                    else {
                        sender.failed.store(true);
                        sender.endReason.store(SENDER_SEND_ERROR);
                    }
                    goto done;
                }
                pending.erase(pending.begin(), pending.begin() + static_cast<ptrdiff_t>(amount));
                sawAud = true;
            }
            continue;
        }
        if (got < 0 && errno == EINTR) continue;
        if (got < 0) {
            sender.failed.store(true);
            sender.endReason.store(SENDER_INPUT_ERROR);
        } else if (gStop.load()) {
            sender.endReason.store(SENDER_STOPPED);
        } else {
            sender.endReason.store(SENDER_CLEAN_EOF);
        }
        break;
    }
    if (!gStop.load() && sawAud && !pending.empty()) {
        if (!waitForSubmissionRoom(sender)) goto done;
        trimRetained();
        if (sender.retainedBytes + pending.size() > kMaxRetainedBytes) {
            sender.failed.store(true);
            sender.endReason.store(SENDER_PARSE_ERROR);
            goto done;
        }
        sender.retained.emplace_back(pending.begin(), pending.end());
        sender.retainedBytes += sender.retained.back().size();
        if (!sendAccessUnit(sender, sender.retained.back())) {
            if (gStop.load()) sender.endReason.store(SENDER_STOPPED);
            else {
                sender.failed.store(true);
                sender.endReason.store(SENDER_SEND_ERROR);
            }
        }
    }
    if (!gStop.load() && !sawAud) {
        sender.failed.store(true);
        sender.endReason.store(SENDER_PARSE_ERROR);
    }
    if (!gStop.load()) {
        // Do not place EOS immediately behind a burst of queued access units.
        // This firmware accepts SendStream before the picture is consumed;
        // an early EOS discards the tail of B-frame streams. Leave only the
        // documented display/reorder depth outstanding, then flush.
        timespec drainStart = {};
        clock_gettime(CLOCK_MONOTONIC, &drainStart);
        const uint64_t drainStartNs = static_cast<uint64_t>(drainStart.tv_sec) * 1000000000ULL + drainStart.tv_nsec;
        while (!gStop.load() && sender.submitted.load() - sender.consumed.load() > 3U) {
            timespec now = {};
            clock_gettime(CLOCK_MONOTONIC, &now);
            const uint64_t nowNs = static_cast<uint64_t>(now.tv_sec) * 1000000000ULL + now.tv_nsec;
            if (nowNs - drainStartNs >= 3000000000ULL) break;
            usleep(2000);
        }
        struct cvi_vdec_stream eos = {};
        eos.end_of_frame = 1;
        eos.end_of_stream = 1;
        eos.display = 1;
        if (sender.api->send(kChannel, &eos, 1000) != CVI_SUCCESS) {
            sender.failed.store(true);
            sender.endReason.store(SENDER_EOS_ERROR);
        }
    }
done:
    if (sender.endReason.load() == SENDER_RUNNING)
        sender.endReason.store(gStop.load() ? SENDER_STOPPED : SENDER_CLEAN_EOF);
    sender.done.store(true);
    return nullptr;
}

uint32_t alignUp(uint32_t value, uint32_t alignment) {
    return (value + alignment - 1U) & ~(alignment - 1U);
}

bool copyFrame(Api& api, const struct cvi_video_frame_info& info, uint64_t sequence,
               bool useMiddlewareMapping, FramePacket* packet) {
    if (!packet) return false;
    const struct cvi_video_frame& frame = info.frame;
    if (!frame.width || !frame.height ||
        (frame.pixel_format != PIXEL_FORMAT_NV12 &&
         frame.pixel_format != PIXEL_FORMAT_NV21 &&
         frame.pixel_format != PIXEL_FORMAT_YUV_PLANAR_420) ||
        frame.width > 4096 || frame.height > 4096 || frame.stride[0] < frame.width) {
        dprintf(STDERR_FILENO,
                "frame_copy_error=metadata sequence=%llu size=%ux%u format=%d stride=%u/%u/%u length=%u/%u/%u\n",
                static_cast<unsigned long long>(sequence), frame.width, frame.height,
                frame.pixel_format, frame.stride[0], frame.stride[1], frame.stride[2],
                frame.length[0], frame.length[1], frame.length[2]);
        return false;
    }
    const uint32_t yStride = frame.stride[0];
    const bool planar420 = frame.pixel_format == PIXEL_FORMAT_YUV_PLANAR_420;
    const uint32_t chromaWidth = planar420 ? (frame.width + 1U) / 2U : frame.width;
    const uint32_t uvStride = frame.stride[1] ? frame.stride[1] : chromaWidth;
    const uint32_t yBytes = yStride * frame.height;
    const uint32_t yMapBytes = std::max(frame.length[0], yBytes);
    const uint32_t chromaHeight = (frame.height + 1U) / 2U;
    const uint32_t uvBytes = uvStride * chromaHeight;
    // On the CV1826 firmware a missing second physical address means the
    // chroma plane follows the complete (possibly height-aligned) Y allocation,
    // not necessarily visibleHeight * stride.
    const cvi_u64 uvPhys = frame.phys_addr[1] ? frame.phys_addr[1] : frame.phys_addr[0] + yMapBytes;
    const uint32_t uvMapBytes = std::max(frame.length[1], uvBytes);
    const uint32_t vStride = planar420 ? (frame.stride[2] ? frame.stride[2] : chromaWidth) : 0;
    const uint32_t vBytes = planar420 ? vStride * chromaHeight : 0;
    const cvi_u64 vPhys = planar420 ? frame.phys_addr[2] : 0;
    const uint32_t vMapBytes = planar420 ? std::max(frame.length[2], vBytes) : 0;
    if (sequence == 1) {
        dprintf(STDERR_FILENO,
                "frame_layout=%ux%u stride=%u/%u/%u length=%u/%u/%u format=%d video=%d compress=%d offsets=%d/%d/%d/%d chroma=%s delta=%llu cache_api=%s\n",
                frame.width, frame.height, yStride, uvStride, vStride,
                frame.length[0], frame.length[1], frame.length[2],
                frame.pixel_format, frame.video_format, frame.compress_mode,
                frame.offset_top, frame.offset_bottom, frame.offset_left, frame.offset_right,
                frame.phys_addr[1] ? "separate" : "contiguous",
                frame.phys_addr[1] && frame.phys_addr[1] >= frame.phys_addr[0]
                    ? static_cast<unsigned long long>(frame.phys_addr[1] - frame.phys_addr[0]) : 0ULL,
                api.sys_mmap_cache && api.sys_invalidate_cache ? "available" : "missing");
    }
    // CVI_VDEC_GetFrame() already maps every returned physical plane through
    // the middleware's uncached devmem fd. Prefer those mappings: creating a
    // second alias for a VDEC output buffer is unnecessary and, on this 4.19
    // firmware, can expose stale cache lines when B-frame display buffers are
    // recycled. ReleaseFrame() owns and unmaps the middleware mappings.
    bool ownMappings = !useMiddlewareMapping || !frame.virt_addr[0] || !frame.virt_addr[1] ||
                       (planar420 && !frame.virt_addr[2]);
    uint8_t* y = ownMappings ? nullptr : frame.virt_addr[0];
    uint8_t* uv = ownMappings ? nullptr : frame.virt_addr[1];
    uint8_t* v = planar420 ? (ownMappings ? nullptr : frame.virt_addr[2]) : nullptr;
    if (ownMappings) {
        ownMappings = true;
        y = static_cast<uint8_t*>(api.sys_mmap(frame.phys_addr[0], yMapBytes));
        uv = static_cast<uint8_t*>(api.sys_mmap(uvPhys, uvMapBytes));
        if (planar420) v = static_cast<uint8_t*>(api.sys_mmap(vPhys, vMapBytes));
    }
    if (!y || y == reinterpret_cast<void*>(-1) || !uv || uv == reinterpret_cast<void*>(-1) ||
        (planar420 && (!v || v == reinterpret_cast<void*>(-1)))) {
        if (ownMappings && y && y != reinterpret_cast<void*>(-1)) api.sys_munmap(y, yMapBytes);
        if (ownMappings && uv && uv != reinterpret_cast<void*>(-1)) api.sys_munmap(uv, uvMapBytes);
        if (ownMappings && v && v != reinterpret_cast<void*>(-1)) api.sys_munmap(v, vMapBytes);
        dprintf(STDERR_FILENO,
                "frame_copy_error=mapping sequence=%llu format=%d phys=%u/%u/%u virt=%u/%u/%u\n",
                static_cast<unsigned long long>(sequence), frame.pixel_format,
                frame.phys_addr[0] != 0, uvPhys != 0, vPhys != 0,
                frame.virt_addr[0] != nullptr, frame.virt_addr[1] != nullptr,
                frame.virt_addr[2] != nullptr);
        return false;
    }
    cvi_s32 invalidateY = CVI_SUCCESS;
    cvi_s32 invalidateUv = CVI_SUCCESS;
    cvi_s32 invalidateV = CVI_SUCCESS;
    if (!ownMappings && api.sys_invalidate_cache) {
        // Match SAMPLE_COMM_VDEC_GetPic(): the middleware owns these virtual
        // aliases, and its cache helper must run after GetFrame and before the
        // CPU reads pixels written by VDEC.
        invalidateY = api.sys_invalidate_cache(frame.phys_addr[0], y,
                                               yStride * frame.height);
        invalidateUv = api.sys_invalidate_cache(uvPhys, uv,
                                                uvStride * frame.height);
        if (planar420)
            invalidateV = api.sys_invalidate_cache(vPhys, v,
                                                   vStride * frame.height);
    }
    if (sequence == 1) dprintf(STDERR_FILENO, "frame_mapping=%s\n",
                               ownMappings ? "worker_uncached" : "middleware_uncached");
    if (sequence == 1 && !ownMappings)
        dprintf(STDERR_FILENO, "frame_cache_invalidate=%d/%d/%d\n",
                invalidateY, invalidateUv, invalidateV);
    packet->header = { kFrameMagic, kFrameVersion, frame.width, frame.height,
                       frame.width, frame.width, frame.width * frame.height,
                       frame.width * ((frame.height + 1U) / 2U), frame.pts, sequence };
    packet->y.resize(packet->header.y_bytes);
    packet->uv.resize(packet->header.uv_bytes);
    for (uint32_t row = 0; row < frame.height; ++row)
        memcpy(packet->y.data() + static_cast<size_t>(row) * frame.width,
               y + static_cast<size_t>(row) * yStride, frame.width);
    for (uint32_t row = 0; row < chromaHeight; ++row) {
        uint8_t* destination = packet->uv.data() + static_cast<size_t>(row) * frame.width;
        if (planar420) {
            const uint8_t* uRow = uv + static_cast<size_t>(row) * uvStride;
            const uint8_t* vRow = v + static_cast<size_t>(row) * vStride;
            for (uint32_t column = 0; column < chromaWidth; ++column) {
                destination[column * 2U] = uRow[column];
                destination[column * 2U + 1U] = vRow[column];
            }
        } else if (frame.pixel_format == PIXEL_FORMAT_NV21) {
            const uint8_t* source = uv + static_cast<size_t>(row) * uvStride;
            for (uint32_t column = 0; column + 1U < frame.width; column += 2U) {
                destination[column] = source[column + 1U];
                destination[column + 1U] = source[column];
            }
        } else {
            memcpy(destination, uv + static_cast<size_t>(row) * uvStride, frame.width);
        }
    }
    if (ownMappings) {
        if (planar420) api.sys_munmap(v, vMapBytes);
        api.sys_munmap(uv, uvMapBytes);
        api.sys_munmap(y, yMapBytes);
    }
    return true;
}

struct ChromaRepairState {
    std::vector<uint8_t> previousTrustedUv;
    std::vector<uint8_t> candidateReferenceUv;
    bool candidateReferenceGrid = false;
    std::deque<FramePacket> pending;
    uint32_t repaired = 0;
    uint32_t trusted = 0;
    uint32_t forced = 0;
    uint32_t bSuspect = 0;
    uint32_t heuristicSuspect = 0;
    uint32_t temporalOutliers = 0;
    uint32_t sceneChanges = 0;
    uint32_t gridArtifacts = 0;
    uint32_t localizedBlockArtifacts = 0;
    uint32_t localizedPairs = 0;
};

bool chromaLooksCorrupt(const FramePacket& packet) {
    if (packet.uv.size() < 1024) return false;
    uint64_t sumU = 0;
    uint64_t sumV = 0;
    uint32_t samples = 0;
    uint32_t saturatedU = 0;
    uint32_t saturatedV = 0;
    // Sample both components of every fourth UV pair.  The fault can bias U,
    // V, or both depending on the stream; sampling only the even byte misses
    // the V-only form that renders as magenta checkerboard stripes.
    for (size_t offset = 0; offset + 1 < packet.uv.size(); offset += 8) {
        const uint8_t u = packet.uv[offset];
        const uint8_t v = packet.uv[offset + 1U];
        sumU += u;
        sumV += v;
        saturatedU += u >= 250 ? 1U : 0U;
        saturatedV += v >= 250 ? 1U : 0U;
        ++samples;
    }
    if (!samples) return false;
    const uint32_t meanUTimes100 = static_cast<uint32_t>((sumU * 100U) / samples);
    const uint32_t meanVTimes100 = static_cast<uint32_t>((sumV * 100U) / samples);
    const uint32_t highUPermille = saturatedU * 1000U / samples;
    const uint32_t highVPermille = saturatedV * 1000U / samples;
    // Normal limited-range H.264 chroma virtually never contains a material
    // number of samples at 250..255.  The CV1826 fault writes exact saturated
    // blocks, sometimes in only one local region, so a small global ratio is a
    // stronger signal than the old whole-frame mean threshold.
    const uint32_t meanDifference = meanUTimes100 > meanVTimes100
                                        ? meanUTimes100 - meanVTimes100
                                        : meanVTimes100 - meanUTimes100;
    const bool globalMagentaBias = meanUTimes100 >= 15000U && meanVTimes100 >= 15000U &&
                                   meanDifference <= 1200U;
    return globalMagentaBias || highUPermille >= 4U || highVPermille >= 4U ||
           (meanUTimes100 >= 14000U && highUPermille >= 28U) ||
           (meanVTimes100 >= 14000U && highVPermille >= 28U);
}

uint32_t repairReferenceChroma(FramePacket& packet, const std::vector<uint8_t>& previous) {
    if (packet.uv.size() != previous.size()) return 0;
    uint32_t repairedPairs = 0;
    for (size_t i = 0; i + 1U < packet.uv.size(); i += 2U) {
        const int u = packet.uv[i];
        const int v = packet.uv[i + 1U];
        const int previousU = previous[i];
        const int previousV = previous[i + 1U];
        const int deltaU = u - previousU;
        const int deltaV = v - previousV;
        const bool commonPositiveJump = deltaU >= 28 && deltaV >= 28 &&
                                        std::abs(deltaU - deltaV) <= 20;
        // A small damaged rectangle can be far below the whole-frame/grid
        // thresholds while still being glaring on the 286 px inline surface.
        // Only treat a magenta-looking pair as damage when it also changed
        // sharply from the preceding trusted frame; this avoids bleaching a
        // legitimate purple object that remains stable across frames.
        const bool pairedMagentaBlock = u >= 160 && v >= 160 && std::abs(u - v) <= 12 &&
                                        std::abs(deltaU) + std::abs(deltaV) >= 48;
        const bool saturatedBlock = (u >= 250 || v >= 250) && deltaU > 12 && deltaV > 12;
        if (!commonPositiveJump && !pairedMagentaBlock && !saturatedBlock) continue;
        packet.uv[i] = previous[i];
        packet.uv[i + 1U] = previous[i + 1U];
        ++repairedPairs;
    }
    return repairedPairs;
}

uint32_t chromaMeanAbsDistance(const std::vector<uint8_t>& left,
                               const std::vector<uint8_t>& right) {
    if (left.size() != right.size() || left.size() < 2U) return UINT32_MAX;
    uint64_t difference = 0;
    uint32_t samples = 0;
    for (size_t i = 0; i + 1U < left.size(); i += 8U) {
        difference += static_cast<uint64_t>(std::abs(static_cast<int>(left[i]) - right[i]));
        difference += static_cast<uint64_t>(std::abs(static_cast<int>(left[i + 1U]) - right[i + 1U]));
        samples += 2U;
    }
    return samples ? static_cast<uint32_t>(difference / samples) : UINT32_MAX;
}

bool chromaHasGridArtifact(const FramePacket& packet) {
    const uint32_t width = packet.header.width;
    const uint32_t rows = (packet.header.height + 1U) / 2U;
    if (width < 16U || rows < 8U || packet.uv.size() < static_cast<size_t>(width) * rows)
        return false;
    const uint32_t pairs = width / 2U;
    uint32_t strongColumns = 0;
    for (uint32_t column = 1U; column < pairs; ++column) {
        uint32_t hits = 0, samples = 0;
        for (uint32_t row = 0; row < rows; row += 4U) {
            const size_t current = static_cast<size_t>(row) * width + column * 2U;
            const size_t previous = current - 2U;
            const uint32_t edge = static_cast<uint32_t>(std::abs(
                                      static_cast<int>(packet.uv[current]) - packet.uv[previous])) +
                                  static_cast<uint32_t>(std::abs(
                                      static_cast<int>(packet.uv[current + 1U]) - packet.uv[previous + 1U]));
            if (edge >= 64U) ++hits;
            ++samples;
        }
        if (samples && hits * 100U >= samples * 55U && ++strongColumns >= 10U) return true;
    }
    uint32_t strongRows = 0;
    for (uint32_t row = 1U; row < rows; ++row) {
        uint32_t hits = 0, samples = 0;
        for (uint32_t column = 0; column < pairs; column += 4U) {
            const size_t current = static_cast<size_t>(row) * width + column * 2U;
            const size_t previous = current - width;
            const uint32_t edge = static_cast<uint32_t>(std::abs(
                                      static_cast<int>(packet.uv[current]) - packet.uv[previous])) +
                                  static_cast<uint32_t>(std::abs(
                                      static_cast<int>(packet.uv[current + 1U]) - packet.uv[previous + 1U]));
            if (edge >= 64U) ++hits;
            ++samples;
        }
        if (samples && hits * 100U >= samples * 55U && ++strongRows >= 2U) return true;
    }
    return false;
}

bool chromaHasLocalizedCommonModeArtifact(const FramePacket& packet) {
    const uint32_t width = packet.header.width;
    const uint32_t rows = (packet.header.height + 1U) / 2U;
    if (width < 32U || rows < 8U || packet.uv.size() < static_cast<size_t>(width) * rows)
        return false;

    // The CV1826 B-frame fault is often a narrow magenta bar rather than a
    // whole-frame bias or a grid spanning most rows.  In the broken blocks U
    // and V rise together to nearly the same value.  Real limited-range
    // chroma (including genuinely purple artwork) does not form dense 16x8
    // blocks with both components >=150 and |U-V|<=20.  Use a local occupancy
    // test so a small but visually glaring bar cannot be diluted by the rest
    // of the frame.
    constexpr uint32_t kBlockPairs = 16U;
    constexpr uint32_t kBlockRows = 8U;
    const uint32_t pairs = width / 2U;
    for (uint32_t top = 0; top < rows; top += kBlockRows) {
        const uint32_t bottom = std::min(rows, top + kBlockRows);
        for (uint32_t left = 0; left < pairs; left += kBlockPairs) {
            const uint32_t right = std::min(pairs, left + kBlockPairs);
            uint32_t hits = 0;
            uint32_t samples = 0;
            for (uint32_t row = top; row < bottom; ++row) {
                const uint8_t* source = packet.uv.data() + static_cast<size_t>(row) * width;
                for (uint32_t column = left; column < right; ++column) {
                    const int u = source[column * 2U];
                    const int v = source[column * 2U + 1U];
                    if (u >= 150 && v >= 150 && std::abs(u - v) <= 20) ++hits;
                    ++samples;
                }
            }
            if (samples && hits * 100U >= samples * 30U) return true;
        }
    }
    return false;
}

void interpolateChroma(FramePacket& packet, const std::vector<uint8_t>& before,
                       const std::vector<uint8_t>& after, uint32_t numerator,
                       uint32_t denominator) {
    if (packet.uv.size() != before.size() || packet.uv.size() != after.size() || !denominator) return;
    const uint32_t inverse = denominator - numerator;
    for (size_t i = 0; i < packet.uv.size(); ++i) {
        packet.uv[i] = static_cast<uint8_t>((static_cast<uint32_t>(before[i]) * inverse +
                                             static_cast<uint32_t>(after[i]) * numerator +
                                             denominator / 2U) / denominator);
    }
}

bool emitChromaFrame(OutputState& output, ChromaRepairState& repair, PictureKind kind,
                     FramePacket&& packet) {
    const bool sameGeometry = repair.previousTrustedUv.empty() ||
                              repair.previousTrustedUv.size() == packet.uv.size();
    const bool bSuspect = kind == PICTURE_B;
    // Repair isolated reference-picture corruption before running the global
    // detectors. Previously this helper only ran after a frame had already
    // crossed a whole-frame threshold, so narrow purple blocks at an edge
    // escaped detection and were promoted into the next trusted anchor.
    const bool rawGridArtifact = chromaHasGridArtifact(packet);
    const bool rawPixelArtifact = chromaLooksCorrupt(packet);
    const bool rawLocalizedBlockArtifact = chromaHasLocalizedCommonModeArtifact(packet);
    uint32_t localizedRepairs = 0;
    if (!bSuspect && repair.previousTrustedUv.size() == packet.uv.size()) {
        localizedRepairs = repairReferenceChroma(packet, repair.previousTrustedUv);
        repair.localizedPairs += localizedRepairs;
    }
    const bool gridArtifact = rawGridArtifact || chromaHasGridArtifact(packet);
    const bool strongLocalizedArtifact = localizedRepairs >= 16U;
    // Never promote a reference picture that arrived with a whole-frame/grid
    // signature, or needed a material number of local UV repairs.  On this
    // CV1826 firmware such a picture can have perfect luma while its chroma
    // still contains small saturated blocks; using it as the next anchor
    // propagates magenta noise through the following B pictures.
    const bool hardArtifact = rawPixelArtifact || rawGridArtifact ||
                              rawLocalizedBlockArtifact || strongLocalizedArtifact;
    bool heuristicSuspect = hardArtifact;
    bool temporalOutlier = false;
    if (bSuspect) ++repair.bSuspect;
    if (heuristicSuspect) ++repair.heuristicSuspect;
    if (gridArtifact) ++repair.gridArtifacts;
    if (rawLocalizedBlockArtifact) ++repair.localizedBlockArtifacts;
    if (repair.previousTrustedUv.size() == packet.uv.size()) {
        const uint32_t trustedDistance = chromaMeanAbsDistance(packet.uv, repair.previousTrustedUv);
        if (trustedDistance > 18U) {
            const uint32_t candidateDistance = chromaMeanAbsDistance(
                packet.uv, repair.candidateReferenceUv);
            if (!hardArtifact && candidateDistance <= 10U && !gridArtifact &&
                !repair.candidateReferenceGrid) {
                // Two consecutive reference pictures agree with each other,
                // so this is a real scene transition rather than random VPU
                // chroma. The second picture becomes the new anchor.
                repair.candidateReferenceUv.clear();
                repair.candidateReferenceGrid = false;
                ++repair.sceneChanges;
                heuristicSuspect = false;
            } else if (!hardArtifact) {
                // Only a pixel-clean frame may become a scene-transition
                // candidate.  Replacing it with each intervening corrupt
                // B-frame prevents the next clean anchor from ever confirming
                // the new scene and promotes visible purple bars instead.
                repair.candidateReferenceUv = packet.uv;
                repair.candidateReferenceGrid = gridArtifact;
                temporalOutlier = true;
                heuristicSuspect = true;
                ++repair.temporalOutliers;
            } else {
                temporalOutlier = true;
                heuristicSuspect = true;
                ++repair.temporalOutliers;
            }
        } else {
            repair.candidateReferenceUv.clear();
            repair.candidateReferenceGrid = false;
        }
    }
    if (!bSuspect && heuristicSuspect && !hardArtifact && !temporalOutlier &&
        repair.previousTrustedUv.size() == packet.uv.size()) {
        // Reference pictures occasionally carry only a set of common-mode
        // magenta blocks. Repair those blocks in place, then keep the rest of
        // the new reference's chroma so scene changes are not frozen.
        repair.localizedPairs += repairReferenceChroma(packet, repair.previousTrustedUv);
        heuristicSuspect = false;
    }
    // Some high-reference AVC streams return damaged chroma on reference
    // pictures as well as on reordered B pictures.  A damaged reference must
    // never become the interpolation anchor, otherwise the purple grid is
    // propagated through an entire GOP.  The bitstream classification and the
    // conservative pixel-domain detector therefore form a union.
    // B pictures are more likely to expose the firmware's recycled-chroma
    // fault, but the hardware also returns many B pictures with completely
    // clean UV.  Rejecting every B picture discards those useful temporal
    // anchors and can freeze chroma across a scene transition.  Promotion is
    // therefore decided by the pixel-domain integrity checks; picture kind is
    // retained as a diagnostic/risk signal only.
    const bool suspect = sameGeometry && heuristicSuspect;
    if (suspect) {
        // CV1826 returns correct luma for these reordered pictures but damaged
        // chroma.  Hold only the suspect pictures until the following trusted
        // reference picture is available; video decoding remains entirely on
        // VPU and only the small UV plane is blended on CPU.
        if (repair.pending.size() < 8) {
            repair.pending.emplace_back(std::move(packet));
            return true;
        }
        // Preserve display order when a long B run exceeds the bounded repair
        // window.  Repair and release the oldest held picture, then append the
        // newly decoded one; never let the newest picture leapfrog the queue.
        FramePacket oldest = std::move(repair.pending.front());
        repair.pending.pop_front();
        if (repair.previousTrustedUv.size() == oldest.uv.size()) {
            oldest.uv = repair.previousTrustedUv;
        } else {
            // Do not promote a corrupt first decoded picture to the reference
            // anchor.  If a stream begins with more suspect pictures than the
            // bounded reorder window can hold, neutral chroma is preferable to
            // propagating the device's saturated magenta grid.
            std::fill(oldest.uv.begin(), oldest.uv.end(), 128U);
        }
        ++repair.forced;
        if (!enqueueLatest(output, std::move(oldest))) return false;
        repair.pending.emplace_back(std::move(packet));
        return true;
    }

    if (!repair.pending.empty()) {
        if (!repair.previousTrustedUv.empty() &&
            repair.previousTrustedUv.size() == packet.uv.size()) {
            const uint32_t denominator = static_cast<uint32_t>(repair.pending.size() + 1U);
            uint32_t numerator = 1;
            while (!repair.pending.empty()) {
                FramePacket repaired = std::move(repair.pending.front());
                repair.pending.pop_front();
                interpolateChroma(repaired, repair.previousTrustedUv, packet.uv,
                                  numerator++, denominator);
                if (!enqueueLatest(output, std::move(repaired))) return false;
                ++repair.repaired;
            }
        } else if (!packet.uv.empty()) {
            // The first trustworthy reference arrived after one or more
            // damaged pictures.  Backfill those pictures from the future
            // reference instead of using the damaged first picture as an
            // interpolation anchor.
            while (!repair.pending.empty()) {
                FramePacket repaired = std::move(repair.pending.front());
                repair.pending.pop_front();
                if (repaired.uv.size() == packet.uv.size()) repaired.uv = packet.uv;
                if (!enqueueLatest(output, std::move(repaired))) return false;
                ++repair.repaired;
            }
        } else {
            while (!repair.pending.empty()) {
                if (!enqueueLatest(output, std::move(repair.pending.front()))) return false;
                repair.pending.pop_front();
            }
        }
    }
    repair.previousTrustedUv = packet.uv;
    ++repair.trusted;
    return enqueueLatest(output, std::move(packet));
}

bool flushChromaFrames(OutputState& output, ChromaRepairState& repair) {
    while (!repair.pending.empty()) {
        FramePacket packet = std::move(repair.pending.front());
        repair.pending.pop_front();
        if (repair.previousTrustedUv.size() == packet.uv.size()) {
            packet.uv = repair.previousTrustedUv;
            ++repair.forced;
        } else if (!packet.uv.empty()) {
            std::fill(packet.uv.begin(), packet.uv.end(), 128U);
            ++repair.forced;
        }
        if (!enqueueLatest(output, std::move(packet))) return false;
    }
    return true;
}

} // namespace

int main(int argc, char** argv) {
    std::string modulePath;
    uint32_t width = 0, height = 0;
    uint32_t fpsNumerator = 25, fpsDenominator = 1;
    uint32_t frameBufferCount = 4, referenceFrameCount = 2, displayFrameCount = 2;
    uint32_t outputOrder = 0;
    uint32_t decodeMode = 0;
    uint32_t pixelFormat = PIXEL_FORMAT_NV12;
    bool useMiddlewareMapping = false;
    bool temporalMvp = false;
    bool automaticFrameBufferSize = false;
    int vbSource = -1;
    bool modParamOnly = false;
    uint32_t copyDelayMs = 0;
    uint32_t maxSubmittedAhead = 6;
    uint32_t sendIntervalUs = 0;
    uint32_t streamMode = VIDEO_MODE_FRAME;
    bool bypassChromaRepair = false;
    bool holdCoreClock = false;
    double playbackRate = 1.0;
    for (int i = 1; i < argc; ++i) {
        if (!strcmp(argv[i], "--module") && i + 1 < argc) modulePath = argv[++i];
        else if (!strcmp(argv[i], "--width") && i + 1 < argc) width = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--height") && i + 1 < argc) height = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--fps-num") && i + 1 < argc) fpsNumerator = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--fps-den") && i + 1 < argc) fpsDenominator = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--speed") && i + 1 < argc) playbackRate = strtod(argv[++i], nullptr);
        else if (!strcmp(argv[i], "--frame-buffers") && i + 1 < argc) frameBufferCount = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--reference-frames") && i + 1 < argc) referenceFrameCount = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--display-frames") && i + 1 < argc) displayFrameCount = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--output-order") && i + 1 < argc) outputOrder = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--decode-mode") && i + 1 < argc) decodeMode = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--pixel-format") && i + 1 < argc) {
            const char* format = argv[++i];
            if (!strcmp(format, "nv12")) pixelFormat = PIXEL_FORMAT_NV12;
            else if (!strcmp(format, "nv21")) pixelFormat = PIXEL_FORMAT_NV21;
            else if (!strcmp(format, "i420")) pixelFormat = PIXEL_FORMAT_YUV_PLANAR_420;
            else return 2;
        }
        else if (!strcmp(argv[i], "--frame-mapping") && i + 1 < argc) {
            const char* mode = argv[++i];
            if (!strcmp(mode, "middleware")) useMiddlewareMapping = true;
            else if (strcmp(mode, "uncached")) return 2;
        }
        else if (!strcmp(argv[i], "--temporal-mvp") && i + 1 < argc)
            temporalMvp = strtoul(argv[++i], nullptr, 10) != 0;
        else if (!strcmp(argv[i], "--frame-buffer-size") && i + 1 < argc) {
            const char* mode = argv[++i];
            if (!strcmp(mode, "auto")) automaticFrameBufferSize = true;
            else if (strcmp(mode, "computed")) return 2;
        }
        else if (!strcmp(argv[i], "--vb-source") && i + 1 < argc) {
            const char* mode = argv[++i];
            if (!strcmp(mode, "common")) vbSource = 0;
            else if (!strcmp(mode, "module")) vbSource = 1;
            else if (!strcmp(mode, "private")) vbSource = 2;
            else if (strcmp(mode, "existing")) return 2;
        }
        else if (!strcmp(argv[i], "--mod-param-only")) modParamOnly = true;
        else if (!strcmp(argv[i], "--copy-delay-ms") && i + 1 < argc)
            copyDelayMs = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--max-ahead") && i + 1 < argc)
            maxSubmittedAhead = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--send-interval-us") && i + 1 < argc)
            sendIntervalUs = static_cast<uint32_t>(strtoul(argv[++i], nullptr, 10));
        else if (!strcmp(argv[i], "--stream-mode")) streamMode = VIDEO_MODE_STREAM;
        else if (!strcmp(argv[i], "--no-chroma-repair")) bypassChromaRepair = true;
        else if (!strcmp(argv[i], "--hold-core-clock")) holdCoreClock = true;
    }
    if (modulePath.empty() || width < 16 || height < 16 || width > 4096 || height > 4096 ||
        !fpsNumerator || !fpsDenominator || fpsNumerator > 240000 || fpsDenominator > 10000 ||
        playbackRate < 0.25 || playbackRate > 5.0 ||
        maxSubmittedAhead < 3 || maxSubmittedAhead > 64 ||
        sendIntervalUs > 1000000U ||
        frameBufferCount < 4 || frameBufferCount > 20 ||
        referenceFrameCount < 1 || referenceFrameCount > 16 ||
        displayFrameCount > 16 || outputOrder > 1 || decodeMode > 2) return 2;

    utsname uts = {};
    if (uname(&uts) != 0 || strcmp(uts.release, kExpectedKernel) != 0) return 20;
    const std::string board = readSmallFile("/proc/device-tree/model");
    if (board != kExpectedBoard) return 21;

    int lockFd = open("/tmp/loli-s6-vdec.lock", O_CREAT | O_RDWR | O_CLOEXEC, 0600);
    if (lockFd < 0 || flock(lockFd, LOCK_EX | LOCK_NB) != 0) return 22;
    signal(SIGTERM, onSignal);
    signal(SIGINT, onSignal);
    signal(SIGPIPE, onSignal);
    prctl(PR_SET_PDEATHSIG, SIGTERM);

    bool ownModule = false;
    int clockHoldFd = -1;
    Api api;
    bool sysReady = false, created = false, started = false;
    pthread_t senderThread = {};
    bool senderStarted = false;
    pthread_t outputThread = {};
    bool outputStarted = false;
    SenderState sender;
    OutputState output;
    ChromaRepairState chromaRepair;
    uint64_t sequence = 0;

    auto finish = [&](int result) {
        dprintf(STDERR_FILENO, "cleanup_stage=begin result=%d\n", result);
        gStop.store(true);
        if (outputStarted) {
            pthread_mutex_lock(&output.mutex);
            output.stopping = true;
            pthread_cond_broadcast(&output.condition);
            pthread_mutex_unlock(&output.mutex);
            pthread_join(outputThread, nullptr);
            dprintf(STDERR_FILENO, "cleanup_stage=output_joined delivered=%llu dropped=%llu failed=%d\n",
                    static_cast<unsigned long long>(output.delivered.load()),
                    static_cast<unsigned long long>(output.dropped.load()), output.failed.load() ? 1 : 0);
        }
        if (senderStarted) { pthread_join(senderThread, nullptr); dprintf(STDERR_FILENO, "cleanup_stage=sender_joined\n"); }
        if (started) {
            api.stop(kChannel);
            dprintf(STDERR_FILENO, "cleanup_stage=recv_stopped\n");
            api.reset(kChannel);
            dprintf(STDERR_FILENO, "cleanup_stage=channel_reset\n");
        }
        if (created) { api.destroy(kChannel); dprintf(STDERR_FILENO, "cleanup_stage=channel_destroyed\n"); }
        if (sysReady) {
            api.sys_exit();
            const LoliCviSysGuardStatus guard = loli_cvi_sys_guard_status();
            dprintf(STDERR_FILENO,
                    "cleanup_stage=sys_exited media_guard=%u/%u/%u/%u/%u/%u\n",
                    guard.v4l2OpenCalls, guard.v4l2CloseCalls,
                    guard.vpssInitCalls, guard.displayInitCalls,
                    guard.dwaInitCalls, guard.ispInitCalls);
        }
        if (clockHoldFd >= 0) {
            struct cv182x_vpudrv_clock_gate gate = { 1U, 0U };
            const int clockRelease = ioctl(clockHoldFd, VDI_IOCTL_SET_CLOCK_GATE, &gate);
            dprintf(STDERR_FILENO, "clock_hold=release:%d errno:%d\n",
                    clockRelease, clockRelease == 0 ? 0 : errno);
            close(clockHoldFd);
            clockHoldFd = -1;
        }
        // Do not dlclose the factory middleware in this short-lived isolated
        // worker. Some firmware builds leave internal pthread TLS destructors
        // active briefly after CVI_SYS_Exit(); unloading their DSOs here can
        // crash in pthread_getspecific. Process exit releases the mappings
        // safely after the VDEC channel/SYS lifecycle has already completed.
        // The parent bridge also releases ownership after waitpid() as a
        // crash-safe fallback. The module itself remains resident for this
        // boot because pstore captured a delayed ISP wait-list panic after an
        // unload; only the per-session owner marker is released here.
        if (readOwnerPid() == static_cast<long>(getpid())) unlink(kOwnerMarker);
        if (lockFd >= 0) { flock(lockFd, LOCK_UN); close(lockFd); }
        fprintf(stderr,
                "worker_result=%d submitted_frames=%u decoded_frames=%llu sender_failed=%d sender_end=%d chroma=%u/%u/%u suspects=%u/%u temporal=%u/%u grid=%u localized_blocks=%u localized_pairs=%u pictures=%u/%u/%u/%u pending:%u\n",
                result, sender.submitted.load(), static_cast<unsigned long long>(sequence),
                sender.failed.load() ? 1 : 0, sender.endReason.load(), chromaRepair.repaired,
                chromaRepair.trusted, chromaRepair.forced, chromaRepair.bSuspect,
                chromaRepair.heuristicSuspect, chromaRepair.temporalOutliers,
                chromaRepair.sceneChanges, chromaRepair.gridArtifacts,
                chromaRepair.localizedBlockArtifacts, chromaRepair.localizedPairs, sender.pictures.parsed,
                sender.pictures.matched, sender.pictures.missing,
                sender.pictures.unknown,
                static_cast<unsigned>(sender.pictures.submitted.size()));
        fflush(stderr);
        // Avoid firmware TLS/destructor callbacks after the isolated worker's
        // native lifecycle is already complete. The parent observes the same
        // exit status, while _exit prevents a post-main crash from turning a
        // successful decode into a false runtime failure.
        _exit(result);
        return result;
    };

    const bool moduleWasPresent = moduleLoaded();
    if (!loadKernelModule(modulePath, &ownModule)) return finish(23);
    if (ownModule) {
        char marker[32] = {};
        const int markerLength = snprintf(marker, sizeof(marker), "%ld\n", static_cast<long>(getpid()));
        const std::string ownerValue = markerLength > 1
            ? std::string(marker, static_cast<size_t>(markerLength - 1)) : std::string();
        if ((!moduleWasPresent && !writeMarker(kManagedMarker, kManagedValue)) ||
            ownerValue.empty() || !writeMarker(kOwnerMarker, ownerValue.c_str())) {
            if (!moduleWasPresent) unlink(kManagedMarker);
            return finish(23);
        }
    }
    // Recover the vendor process-shared coordination page left behind when a
    // previous isolated worker was killed. The exclusive worker lock plus the
    // kernel status checks make this safe for the resident diagnostic driver.
    if (!resetCoordinationIfIdle()) return finish(23);
    loli_cvi_sys_guard_reset();
    if (!loadApi(api)) return finish(24);
    if (api.sys_init() != CVI_SUCCESS) return finish(25);
    sysReady = true;
    reportSram(api, "sys_ready");
    {
        const LoliCviSysGuardStatus guard = loli_cvi_sys_guard_status();
        if (guard.v4l2OpenCalls != 1 || guard.vpssInitCalls != 1 ||
            guard.displayInitCalls != 1 || guard.dwaInitCalls != 1 ||
            guard.ispInitCalls != 1) {
            dprintf(STDERR_FILENO,
                    "media_guard_failed=%u/%u/%u/%u/%u/%u\n",
                    guard.v4l2OpenCalls, guard.v4l2CloseCalls,
                    guard.vpssInitCalls, guard.displayInitCalls,
                    guard.dwaInitCalls, guard.ispInitCalls);
            return finish(25);
        }
        dprintf(STDERR_FILENO, "media_guard_active=1\n");
    }
    if (holdCoreClock) {
        clockHoldFd = open(CV182X_VCODEC_DEVICE, O_RDWR | O_CLOEXEC);
        struct cv182x_vpudrv_clock_gate gate = { 1U, 1U };
        const int clockResult = clockHoldFd >= 0
            ? ioctl(clockHoldFd, VDI_IOCTL_SET_CLOCK_GATE, &gate) : -1;
        dprintf(STDERR_FILENO, "clock_hold=acquire:%d errno:%d\n",
                clockResult, clockResult == 0 ? 0 : errno);
        if (clockResult != 0) return finish(25);
    }

    // VDEC_MOD_PARAM_S is 52 bytes on the target ARM ABI. Keep a generously
    // sized, zeroed word buffer so older compatible middleware revisions can
    // append fields without allowing a stack overwrite. Word zero is the
    // documented VB_SOURCE_E selector.
    uint32_t modParam[32] = {};
    const cvi_s32 getModResult = api.get_mod_param(modParam);
    if (getModResult != CVI_SUCCESS) return finish(25);
    const uint32_t originalVbSource = modParam[0];
    if (vbSource >= 0) {
        modParam[0] = static_cast<uint32_t>(vbSource);
        if (api.set_mod_param(modParam) != CVI_SUCCESS) return finish(25);
    }
    dprintf(STDERR_FILENO, "vdec_module=vb_source:%u requested:%d\n",
            originalVbSource, vbSource);
    if (modParamOnly) return finish(0);

    struct cvi_vdec_chn_attr attr = {};
    attr.type = PT_H264;
    attr.mode = static_cast<cvi_s32>(streamMode);
    attr.pic_width = width;
    attr.pic_height = height;
    const uint64_t alignedFrame = static_cast<uint64_t>(alignUp(width, 64)) * alignUp(height, 64) * 3U / 2U;
    if (alignedFrame > UINT32_MAX) return finish(26);
    const uint64_t streamEstimate = static_cast<uint64_t>(width) * std::min<uint32_t>(height, 1080U);
    if (streamEstimate > UINT32_MAX - 4095U) return finish(26);
    attr.stream_buf_size = std::max<uint32_t>(0x40000U, alignUp(static_cast<uint32_t>(streamEstimate), 4096));
    attr.frame_buf_size = automaticFrameBufferSize ? 0U : static_cast<uint32_t>(alignedFrame);
    attr.frame_buf_count = frameBufferCount;
    attr.video.ref_frame_num = referenceFrameCount;
    attr.video.temporal_mvp_enable = temporalMvp ? 1 : 0;
    if (api.create(kChannel, &attr) != CVI_SUCCESS) return finish(27);
    created = true;
    struct cvi_vdec_chn_param param = {};
    if (api.get_param(kChannel, &param) != CVI_SUCCESS) return finish(28);
    dprintf(STDERR_FILENO,
            "vdec_config=frame_buffers:%u frame_buffer_size:%u reference_frames:%u display_frames:%u output_order:%u temporal_mvp:%u defaults:%d/%d/%u\n",
            frameBufferCount, attr.frame_buf_size, referenceFrameCount, displayFrameCount, outputOrder, temporalMvp ? 1U : 0U,
            param.video.decode_mode, param.video.output_order, param.display_frame_num);
    param.pixel_format = static_cast<cvi_s32>(pixelFormat);
    param.display_frame_num = displayFrameCount;
    param.video.decode_mode = static_cast<cvi_s32>(decodeMode);
    param.video.output_order = static_cast<cvi_s32>(outputOrder);
    // Falcon consumes ordinary linear NV12.  Never accept the firmware's
    // tiled/compressed VDEC surface layout as if it were row-major pixels.
    param.video.video_format = 0;  // VIDEO_FORMAT_LINEAR
    param.video.compress_mode = 0; // COMPRESS_MODE_NONE
    if (api.set_param(kChannel, &param) != CVI_SUCCESS || api.start(kChannel) != CVI_SUCCESS) return finish(29);
    started = true;
    reportSram(api, "channel_started");

    sender.api = &api;
    sender.frameMode = streamMode == VIDEO_MODE_FRAME;
    sender.maxSubmittedAhead = maxSubmittedAhead;
    sender.sendIntervalUs = sendIntervalUs;
    const int outputFlags = fcntl(STDOUT_FILENO, F_GETFL, 0);
    if (outputFlags >= 0) fcntl(STDOUT_FILENO, F_SETFL, outputFlags | O_NONBLOCK);
    if (pthread_create(&outputThread, nullptr, outputMain, &output) != 0) return finish(30);
    outputStarted = true;
    if (pthread_create(&senderThread, nullptr, senderMain, &sender) != 0) return finish(30);
    senderStarted = true;

    uint64_t lastFrameNs = 0;
    timespec clockBase = {};
    clock_gettime(CLOCK_MONOTONIC, &clockBase);
    const uint64_t baseNs = static_cast<uint64_t>(clockBase.tv_sec) * 1000000000ULL + clockBase.tv_nsec;
    lastFrameNs = baseNs;
    const double frameNs = 1000000000.0 * fpsDenominator / fpsNumerator / playbackRate;
    uint32_t consecutiveCopyFailures = 0;
    while (!gStop.load()) {
        struct cvi_video_frame_info info = {};
        const cvi_s32 rc = api.get_frame(kChannel, &info, 200);
        if (rc == CVI_SUCCESS) {
            timespec frameNow = {};
            clock_gettime(CLOCK_MONOTONIC, &frameNow);
            lastFrameNs = static_cast<uint64_t>(frameNow.tv_sec) * 1000000000ULL + frameNow.tv_nsec;
            FramePacket packet;
            if (sequence == 0) reportSram(api, "first_frame");
            if (copyDelayMs) usleep(std::min<uint32_t>(copyDelayMs, 1000U) * 1000U);
            const bool ok = copyFrame(api, info, ++sequence, useMiddlewareMapping, &packet);
            api.release_frame(kChannel, &info);
            ++sender.consumed;
            if (!ok) {
                // A recycled display slot can be transiently unavailable while
                // the firmware changes DPB ownership.  Dropping one malformed
                // output is safer than tearing down a healthy VPU session; a
                // sustained run still terminates with an explicit copy error.
                if (++consecutiveCopyFailures >= 8U) return finish(31);
                continue;
            }
            consecutiveCopyFailures = 0;
            // Pace only the copied output packet. Holding a VDEC frame while
            // sleeping starves the hardware's reference/display pool.
            const uint64_t targetNs = baseNs + static_cast<uint64_t>(sequence * frameNs);
            for (;;) {
                timespec now = {};
                clock_gettime(CLOCK_MONOTONIC, &now);
                const uint64_t nowNs = static_cast<uint64_t>(now.tv_sec) * 1000000000ULL + now.tv_nsec;
                if (nowNs >= targetNs || gStop.load()) break;
                const uint64_t waitNs = std::min<uint64_t>(targetNs - nowNs, 20000000ULL);
                timespec delay = { static_cast<time_t>(waitNs / 1000000000ULL), static_cast<long>(waitNs % 1000000000ULL) };
                nanosleep(&delay, nullptr);
            }
            const PictureKind pictureKind = takeDisplayPictureKind(sender,
                                                                    packet.header.pts);
            const bool emitted = bypassChromaRepair
                ? enqueueLatest(output, std::move(packet))
                : emitChromaFrame(output, chromaRepair, pictureKind, std::move(packet));
            if (!emitted) {
                return finish(gStop.load() ? 0 : 31);
            }
            continue;
        }
        timespec idleNow = {};
        clock_gettime(CLOCK_MONOTONIC, &idleNow);
        const uint64_t idleNowNs = static_cast<uint64_t>(idleNow.tv_sec) * 1000000000ULL + idleNow.tv_nsec;
        if (sender.done.load() && idleNowNs - lastFrameNs >= 5000000000ULL) {
            struct cvi_vdec_chn_status status = {};
            const cvi_s32 queryResult = api.query(kChannel, &status);
            dprintf(STDERR_FILENO,
                    "vdec_status=query:%d started:%u received:%u decoded:%u left_bytes:%d left_frames:%d left_pictures:%d errors:%d/%d/%d/%d/%d/%d/%d/%d/%d\n",
                    queryResult, status.started, status.received_frames, status.decoded_frames,
                    status.left_stream_bytes, status.left_stream_frames, status.left_pictures,
                    status.errors.values[0], status.errors.values[1], status.errors.values[2],
                    status.errors.values[3], status.errors.values[4], status.errors.values[5],
                    status.errors.values[6], status.errors.values[7], status.errors.values[8]);
            if (!bypassChromaRepair) flushChromaFrames(output, chromaRepair);
            const int endReason = sender.endReason.load();
            const bool stopped = endReason == SENDER_STOPPED || gStop.load();
            const bool inputFailed = endReason == SENDER_INPUT_ERROR ||
                                     endReason == SENDER_PARSE_ERROR ||
                                     endReason == SENDER_SEND_ERROR ||
                                     endReason == SENDER_EOS_ERROR;
            return finish(stopped ? 0 : ((inputFailed || sequence == 0) ? 32 : 0));
        }
    }
    return finish(gStop.load() ? 0 : 1);
}

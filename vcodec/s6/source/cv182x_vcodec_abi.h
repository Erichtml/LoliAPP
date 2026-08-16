/* SPDX-License-Identifier: MIT */
#ifndef CV182X_VCODEC_ABI_H
#define CV182X_VCODEC_ABI_H

/*
 * Fixed-layout userspace ABI reconstructed from the Youdao S6
 * libcvi_vcodec.so.  The vendor commands are raw 16-bit values rather than
 * Linux _IO*()-encoded requests, so the structure sizes are not in cmd.
 */
#ifdef __KERNEL__
#include <linux/types.h>
#else
#include <stdint.h>
typedef uint8_t __u8;
typedef uint32_t __u32;
typedef int32_t __s32;
typedef uint64_t __u64;
#endif

#define CV182X_VCODEC_DEVICE             "/dev/vcodec"
#define CV182X_VCODEC_SHM_DEVICE         "/dev/cvi-vcodec"
#define CV182X_VCODEC_SHM_SIZE           0x038000U
#define CV182X_VDI_MAX_CORES             2U
#define CV182X_VDI_MAX_INSTANCES         32U
#define CV182X_VDI_INSTANCE_POOL_SIZE    0x41f0U
#define CV182X_VDI_COMMON_SMALL_SIZE     0x0c0000U
#define CV182X_VDI_COMMON_LARGE_SIZE     0x180000U
#define CV182X_VDI_REGISTER_SIZE         0x010000U
#define CV182X_VDI_MAX_TIMEOUT_MS        10000U

/* mmap byte-offset tokens returned in phys_addr.  Pool is ABI-fixed at 0. */
#define CV182X_MMAP_TOKEN_INSTANCE_POOL  0x00000000ULL
#define CV182X_MMAP_TOKEN_H265_REGS      0x10000000ULL
#define CV182X_MMAP_TOKEN_H264_REGS      0x10010000ULL
/* Common memory uses its registered physical address as the mmap token. */

/* Exact raw requests observed in libcvi_vcodec.so. */
#define VDI_IOCTL_WAIT_INTERRUPT         0x5602U
#define VDI_IOCTL_GET_INSTANCE_POOL      0x5605U
#define VDI_IOCTL_GET_COMMON_MEMORY      0x5606U
#define VDI_IOCTL_OPEN_INSTANCE          0x5609U
#define VDI_IOCTL_CLOSE_INSTANCE         0x560aU
#define VDI_IOCTL_GET_REGISTER_INFO      0x560cU
#define VDI_IOCTL_SET_CLOCK_GATE         0x560dU
#define VDI_IOCTL_GET_CHIP_VERSION       0x560eU
#define VDI_IOCTL_GET_CLOCK_FREQUENCY    0x560fU

/*
 * The three address fields remain 64-bit in the vendor ARMv7 ABI.  base and
 * virt_addr are returned as zero by the driver and populated by userspace.
 */
struct cv182x_vpudrv_buffer {
	__u32 size;
	__u32 cached;
	__u64 phys_addr;
	__u64 base;
	__u64 virt_addr;
};

struct cv182x_vpudrv_inst_info {
	__u32 core_idx;
	__u32 inst_idx;
	__s32 inst_open_count;
};

struct cv182x_vpudrv_intr_info {
	__u32 timeout_ms;
	__s32 intr_reason;
	__u32 core_idx;
};

struct cv182x_vpudrv_clock_gate {
	__u32 core_idx;
	__u32 enable;
};

/* Exact 1040-byte payload written by vdi_set_bit_firmware_to_pm(). */
struct cv182x_vpu_bit_firmware_info {
	__u32 size;
	__u32 core_idx;
	__u64 reg_base_offset;
	__u8 bit_code[1024];
};

#ifndef __KERNEL__
#include <stddef.h>
#ifdef __cplusplus
#define CV182X_STATIC_ASSERT static_assert
#else
#define CV182X_STATIC_ASSERT _Static_assert
#endif
CV182X_STATIC_ASSERT(sizeof(struct cv182x_vpudrv_buffer) == 32,
	       "vendor buffer ABI must be 32 bytes");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_buffer, size) == 0,
	       "buffer.size offset");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_buffer, cached) == 4,
	       "buffer.cached offset");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_buffer, phys_addr) == 8,
	       "buffer.phys_addr offset");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_buffer, base) == 16,
	       "buffer.base offset");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_buffer, virt_addr) == 24,
	       "buffer.virt_addr offset");
CV182X_STATIC_ASSERT(sizeof(struct cv182x_vpudrv_inst_info) == 12,
	       "instance ABI must be 12 bytes");
CV182X_STATIC_ASSERT(sizeof(struct cv182x_vpudrv_intr_info) == 12,
	       "interrupt ABI must be 12 bytes");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_intr_info, intr_reason) == 4,
	       "interrupt reason offset");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpudrv_intr_info, core_idx) == 8,
	       "interrupt core offset");
CV182X_STATIC_ASSERT(sizeof(struct cv182x_vpudrv_clock_gate) == 8,
	       "clock-gate ABI must be 8 bytes");
CV182X_STATIC_ASSERT(sizeof(struct cv182x_vpu_bit_firmware_info) == 1040,
	       "firmware write ABI must be 1040 bytes");
CV182X_STATIC_ASSERT(offsetof(struct cv182x_vpu_bit_firmware_info, bit_code) == 16,
	       "firmware bit_code offset");
#undef CV182X_STATIC_ASSERT
#endif

#endif /* CV182X_VCODEC_ABI_H */

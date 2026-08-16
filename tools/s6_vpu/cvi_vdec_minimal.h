/* SPDX-License-Identifier: MIT */
#ifndef CVI_VDEC_MINIMAL_H
#define CVI_VDEC_MINIMAL_H

/*
 * Minimal fixed-layout subset of Sophgo/Cvitek's public CV18xx VDEC ABI.
 * It intentionally contains only fields used by vdec_smoke.c.  Values and
 * layouts are cross-checked against middleware cv18xx-v4.1.x/v2 headers.
 */
#include <stddef.h>
#include <stdint.h>

typedef int32_t cvi_s32;
typedef int16_t cvi_s16;
typedef uint8_t cvi_u8;
typedef uint32_t cvi_u32;
typedef uint64_t cvi_u64;
typedef uint8_t cvi_bool;

enum {
	CVI_SUCCESS = 0,
	PT_H264 = 96,
	VIDEO_MODE_STREAM = 0,
	VIDEO_MODE_FRAME = 1,
	PIXEL_FORMAT_YUV_PLANAR_420 = 13,
	PIXEL_FORMAT_NV12 = 18,
	PIXEL_FORMAT_NV21 = 19,
};

struct cvi_vdec_attr_video {
	cvi_u32 ref_frame_num;
	cvi_bool temporal_mvp_enable;
	cvi_u8 reserved[3];
	cvi_u32 tmv_buf_size;
};

struct cvi_vdec_chn_attr {
	cvi_s32 type;
	cvi_s32 mode;
	cvi_u32 pic_width;
	cvi_u32 pic_height;
	cvi_u32 stream_buf_size;
	cvi_u32 frame_buf_size;
	cvi_u32 frame_buf_count;
	struct cvi_vdec_attr_video video;
};

struct cvi_vdec_stream {
	cvi_u32 length;
	cvi_u32 align_for_pts;
	cvi_u64 pts;
	cvi_bool end_of_frame;
	cvi_bool end_of_stream;
	cvi_bool display;
	cvi_u8 reserved;
	cvi_u8 *address;
};

struct cvi_vdec_param_video {
	cvi_s32 error_threshold;
	cvi_s32 decode_mode;
	cvi_s32 output_order;
	cvi_s32 compress_mode;
	cvi_s32 video_format;
};

struct cvi_vdec_chn_param {
	cvi_s32 type;
	cvi_s32 pixel_format;
	cvi_u32 display_frame_num;
	struct cvi_vdec_param_video video;
};

struct cvi_video_frame {
	cvi_u32 width;
	cvi_u32 height;
	cvi_s32 pixel_format;
	cvi_s32 bayer_format;
	cvi_s32 video_format;
	cvi_s32 compress_mode;
	cvi_s32 dynamic_range;
	cvi_s32 color_gamut;
	cvi_u32 stride[3];
	cvi_u32 align_for_phys;
	cvi_u64 phys_addr[3];
	cvi_u8 *virt_addr[3];
	cvi_u32 virt_addr_padding[3];
	cvi_u32 length[3];
	cvi_s16 offset_top;
	cvi_s16 offset_bottom;
	cvi_s16 offset_left;
	cvi_s16 offset_right;
	cvi_u32 time_ref;
	cvi_u64 pts;
	void *private_data;
	cvi_u32 private_data_padding;
	cvi_u32 frame_flag;
};

struct cvi_video_frame_info {
	struct cvi_video_frame frame;
	cvi_u32 pool_id;
	cvi_u32 align_tail;
};

struct cvi_vdec_decode_error {
	cvi_s32 values[9];
};

struct cvi_vdec_chn_status {
	cvi_s32 type;
	cvi_s32 left_stream_bytes;
	cvi_s32 left_stream_frames;
	cvi_s32 left_pictures;
	cvi_bool started;
	cvi_u8 reserved[3];
	cvi_u32 received_frames;
	cvi_u32 decoded_frames;
	struct cvi_vdec_decode_error errors;
	cvi_u32 width;
	cvi_u32 height;
};

#ifdef __cplusplus
#define LOLI_CVI_STATIC_ASSERT static_assert
#else
#define LOLI_CVI_STATIC_ASSERT _Static_assert
#endif

LOLI_CVI_STATIC_ASSERT(sizeof(struct cvi_vdec_chn_attr) == 40, "VDEC_CHN_ATTR_S");
LOLI_CVI_STATIC_ASSERT(sizeof(struct cvi_vdec_stream) == 24, "VDEC_STREAM_S");
LOLI_CVI_STATIC_ASSERT(sizeof(struct cvi_vdec_chn_param) == 32, "VDEC_CHN_PARAM_S");
LOLI_CVI_STATIC_ASSERT(offsetof(struct cvi_video_frame, phys_addr) == 48,
	       "VIDEO_FRAME_S phys offset");
LOLI_CVI_STATIC_ASSERT(offsetof(struct cvi_video_frame, stride) == 32,
	       "VIDEO_FRAME_S stride offset");
LOLI_CVI_STATIC_ASSERT(sizeof(struct cvi_video_frame) == 144, "VIDEO_FRAME_S");
LOLI_CVI_STATIC_ASSERT(sizeof(struct cvi_video_frame_info) == 152,
	       "VIDEO_FRAME_INFO_S");
LOLI_CVI_STATIC_ASSERT(sizeof(struct cvi_vdec_chn_status) == 72,
	       "VDEC_CHN_STATUS_S");

#undef LOLI_CVI_STATIC_ASSERT

#endif /* CVI_VDEC_MINIMAL_H */

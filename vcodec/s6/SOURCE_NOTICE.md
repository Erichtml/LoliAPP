# Youdao S6 CV1826 VCodec compatibility resources

The S6 package contains the clean-room `cv182x_vcodec_compat` Linux module
version 0.6.0. It is restricted to the Youdao Plum V0 CV1826 board running
`4.19.164-tag--g98c5e35349c5`. It is loaded on the first H.264 hardware-decoding
session and remains resident until the next reboot. This is intentionally
non-persistent: LoliAPP does not modify boot scripts, `/lib/modules`, the DTB,
or the system partition. The module and its bounded VDI common, instance and
coordination allocations remain resident until reboot; VDEC channels, worker
processes and userspace mappings are still released after every session. This
prevents delayed codec DMA from targeting pages which the kernel has already
reused.

The isolated worker also preempts the unrelated VPSS, display, DWA and ISP
initialisers called by this firmware's broad `CVI_SYS_Init()` implementation.
It retains only the base memory services required by VDEC. This avoids a
second process opening and closing the ISP devices while the system
`CaptureFrame` service is polling them.

- Kernel module source: GPL-2.0
- Fixed-width UAPI and `loli_s6_vdec_worker`: MIT
- Original project: `ydp-s6/vcodec-compat`
- Module SHA-256: `96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b`

The package does not redistribute Cvitek user-space codec libraries.  On the
supported device the worker dynamically uses the firmware-provided
`libsys.so`, `libvdec.so`, `libcvi_vcodec.so`, `libvpu.so`, `libcvitracer.so`
and `libcvi_jpeg.so`.

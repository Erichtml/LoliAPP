// SPDX-License-Identifier: GPL-2.0
/*
 * Narrow compatibility driver for the Youdao S6 CV1826 vendor VDI ABI.
 *
 * This is intentionally board- and firmware-specific.  It does not probe as a
 * generic CVITEK driver and it never writes reset/syscon registers.
 */
#include <linux/atomic.h>
#include <linux/bitops.h>
#include <linux/clk.h>
#include <linux/debugfs.h>
#include <linux/dma-direction.h>
#include <linux/fs.h>
#include <linux/interrupt.h>
#include <linux/io.h>
#include <linux/ioport.h>
#include <linux/irqdomain.h>
#include <linux/jiffies.h>
#include <linux/kernel.h>
#include <linux/list.h>
#include <linux/miscdevice.h>
#include <linux/mm.h>
#include <linux/module.h>
#include <linux/mutex.h>
#include <linux/namei.h>
#include <linux/of.h>
#include <linux/of_irq.h>
#include <linux/seq_file.h>
#include <linux/slab.h>
#include <linux/uaccess.h>
#include <linux/vmalloc.h>
#include <linux/wait.h>

#include "../include/uapi/cv182x_vcodec_abi.h"

#define DRV_NAME "cv182x_vcodec_compat"
#define EXPECTED_MODEL "Cvitek Cv1826 for Youdao Plum V0"
#define EXPECTED_MODEL_LIVE EXPECTED_MODEL " version"
/* Original S6 VDI's CV182x path; unrelated to cvi-base's revision value 2. */
#define EXPECTED_CHIP_VERSION 0x00001822U

#define H265_REG_BASE 0x0b020000UL
#define H264_REG_BASE 0x0b010000UL
#define VCFG_REG_BASE 0x0b030000UL
#define REG_WINDOW_SIZE 0x00010000UL

/*
 * The CV180x and CV181x Sophgo ASIC VCodec modules both program vc_ctrl+0x24
 * after enabling the shared config/source/AXI clocks and before enabling the
 * selected core clocks.  Its caller passes BIT(core): core 0/H.265 therefore
 * selects value 2, while core 1/H.264 selects value 1.
 */
#define VCFG_SRAM_SHARE_OFFSET 0x0024
#define VCFG_SRAM_SHARE_H265   0x00000002U
#define VCFG_SRAM_SHARE_H264   0x00000001U

#define H264_GIC_SPI 76U
#define H265_GIC_SPI 77U

/* Wave4 interrupt registers, confirmed in the Sophgo CV181x module. */
#define W4_VPU_INT_REASON_CLEAR 0x0034
#define W4_VPU_VINT_CLEAR       0x003c
#define W4_VPU_VPU_INT_STS      0x0044
#define W4_VPU_INT_REASON       0x004c

/* CODA9 interrupt registers, confirmed in the same module. */
#define BIT_INT_CLEAR           0x000c
#define BIT_INT_STS             0x0010
#define BIT_INT_REASON          0x0174

enum cv182x_core {
	CORE_H265 = 0,
	CORE_H264 = 1,
};

enum cv182x_clk_id {
	CLK_CFG,
	CLK_SRC0,
	CLK_SRC1,
	CLK_SRC2,
	CLK_AXI,
	CLK_APB_H264,
	CLK_APB_H265,
	CLK_H264,
	CLK_H265,
	CLK_COUNT,
};

static const char * const cv182x_clk_names[CLK_COUNT] = {
	[CLK_CFG] = "clk_cfg_reg_vc",
	[CLK_SRC0] = "clk_vc_src0",
	[CLK_SRC1] = "clk_vc_src1",
	[CLK_SRC2] = "clk_vc_src2",
	[CLK_AXI] = "clk_axi_video_codec",
	[CLK_APB_H264] = "clk_apb_h264c",
	[CLK_APB_H265] = "clk_apb_h265c",
	[CLK_H264] = "clk_h264c",
	[CLK_H265] = "clk_h265c",
};

/*
 * CV182X provider indices from Cvitek's cv182x-clock.h.  The live Plum DT
 * confirms provider compatible "cvitek,cv182x-clk" and its TPU consumers
 * use the same numbering (136/137), even though it has no VCodec consumer
 * node from which clk_get() could obtain these handles.
 */
static const u32 cv182x_clk_provider_ids[CLK_COUNT] = {
	[CLK_CFG] = 94,
	[CLK_SRC0] = 152,
	[CLK_SRC1] = 153,
	[CLK_SRC2] = 177,
	[CLK_AXI] = 151,
	[CLK_APB_H264] = 50,
	[CLK_APB_H265] = 51,
	[CLK_H264] = 46,
	[CLK_H265] = 47,
};

static bool allow_hw;
module_param(allow_hw, bool, 0444);
MODULE_PARM_DESC(allow_hw,
	"permit register mappings, clock enable and IRQ handling (default false)");

static bool debug = true;
module_param(debug, bool, 0644);
MODULE_PARM_DESC(debug, "emit bounded stage logging (default true)");

struct cv182x_file_ctx {
	u32 instances[CV182X_VDI_MAX_CORES];
	bool map_pool;
	bool map_common;
	bool map_regs[CV182X_VDI_MAX_CORES];
	bool clock_on[CV182X_VDI_MAX_CORES];
};

struct cv182x_dev {
	struct miscdevice misc;
	struct miscdevice shm_misc;
	struct mutex lock;
	atomic_t open_count;
	atomic_t shm_open_count;
	u32 instance_count[CV182X_VDI_MAX_CORES];
	u32 instance_bitmap[CV182X_VDI_MAX_CORES];

	void *instance_pool;
	size_t instance_pool_alloc;
	void *common_mem;
	size_t common_size;
	phys_addr_t common_phys;
	void *coord_shm;

	struct clk *clks[CLK_COUNT];
	bool clk_prepared[CLK_COUNT];
	bool clk_enabled[CLK_COUNT];
	u32 clock_users[CV182X_VDI_MAX_CORES];
	u32 sram_selector;
	u32 sram_selector_readback;

	struct resource *regions[3];
	void __iomem *regs[3];
	unsigned int irqs[CV182X_VDI_MAX_CORES];
	bool irq_requested[CV182X_VDI_MAX_CORES];
	wait_queue_head_t irq_wait[CV182X_VDI_MAX_CORES];
	atomic_t irq_pending[CV182X_VDI_MAX_CORES];
	spinlock_t irq_reason_lock[CV182X_VDI_MAX_CORES];
	u32 irq_reason_accum[CV182X_VDI_MAX_CORES];
	u64 irq_count[CV182X_VDI_MAX_CORES];
	u64 irq_merge_count[CV182X_VDI_MAX_CORES];
	u64 irq_dequeue_count[CV182X_VDI_MAX_CORES];
	u32 irq_reason_seen[CV182X_VDI_MAX_CORES];
	u32 last_reason[CV182X_VDI_MAX_CORES];
	struct cv182x_vpu_bit_firmware_info firmware[CV182X_VDI_MAX_CORES];
	bool firmware_valid[CV182X_VDI_MAX_CORES];

	struct dentry *debugfs_dir;
};

static struct cv182x_dev vdev;

static void enqueue_irq_reason(unsigned int core, u32 reason)
{
	unsigned long flags;

	spin_lock_irqsave(&vdev.irq_reason_lock[core], flags);
	if (vdev.irq_reason_accum[core])
		++vdev.irq_merge_count[core];
	vdev.irq_reason_accum[core] |= reason;
	vdev.irq_reason_seen[core] |= reason;
	atomic_set(&vdev.irq_pending[core], 1);
	spin_unlock_irqrestore(&vdev.irq_reason_lock[core], flags);
	wake_up_interruptible(&vdev.irq_wait[core]);
}

static bool dequeue_irq_reason(unsigned int core, u32 *reason)
{
	unsigned long flags;
	bool available;

	spin_lock_irqsave(&vdev.irq_reason_lock[core], flags);
	*reason = vdev.irq_reason_accum[core];
	available = *reason != 0;
	if (available) {
		++vdev.irq_dequeue_count[core];
		vdev.irq_reason_accum[core] = 0;
		atomic_set(&vdev.irq_pending[core], 0);
	}
	spin_unlock_irqrestore(&vdev.irq_reason_lock[core], flags);
	return available;
}

/* Exported by this exact CV1826 ARMv7 kernel and used by cv182x_vip.ko. */
extern void v7_dma_map_area(const void *start, size_t size, int direction);

#define stage_log(fmt, ...) \
	do { if (debug) pr_info(DRV_NAME ": " fmt, ##__VA_ARGS__); } while (0)

static int validate_model(void)
{
	const char *model;
	int ret;

	if (!of_root)
		return -ENODEV;
	ret = of_property_read_string(of_root, "model", &model);
	if (ret)
		return ret;
	if (strcmp(model, EXPECTED_MODEL) && strcmp(model, EXPECTED_MODEL_LIVE)) {
		pr_err(DRV_NAME ": refusing model '%s'\n", model);
		return -ENODEV;
	}
	return 0;
}

static int reject_existing_path(const char *device)
{
	struct path path;
	int ret;

	ret = kern_path(device, LOOKUP_FOLLOW, &path);
	if (!ret) {
		path_put(&path);
		pr_err(DRV_NAME ": %s already exists\n", device);
		return -EEXIST;
	}
	return ret == -ENOENT ? 0 : ret;
}

static struct device_node *find_compatible_node_raw(struct device_node *node,
						    const char *wanted)
{
	struct device_node *found;
	const char *compatible;

	for (; node; node = node->sibling) {
		if (!of_property_read_string(node, "compatible", &compatible) &&
		    !strcmp(compatible, wanted))
			return node;
		found = find_compatible_node_raw(node->child, wanted);
		if (found)
			return found;
	}
	return NULL;
}

static int lookup_clocks(void)
{
	struct device_node *provider;
	struct of_phandle_args spec;
	int i;

	provider = find_compatible_node_raw(of_root, "cvitek,cv182x-clk");
	if (!provider) {
		pr_err(DRV_NAME ": CV182X clock provider not found\n");
		return -ENODEV;
	}
	memset(&spec, 0, sizeof(spec));
	spec.np = provider;
	spec.args_count = 1;
	for (i = 0; i < CLK_COUNT; ++i) {
		spec.args[0] = cv182x_clk_provider_ids[i];
		vdev.clks[i] = of_clk_get_from_provider(&spec);
		if (IS_ERR(vdev.clks[i])) {
			int ret = PTR_ERR(vdev.clks[i]);

			vdev.clks[i] = NULL;
			pr_err(DRV_NAME ": clock '%s' (provider id %u) not found: %d\n",
			       cv182x_clk_names[i], cv182x_clk_provider_ids[i], ret);
			while (--i >= 0) {
				clk_put(vdev.clks[i]);
				vdev.clks[i] = NULL;
			}
			return ret;
		}
	}
	return 0;
}

static void release_clocks(void)
{
	int i;

	for (i = 0; i < CLK_COUNT; ++i) {
		if (vdev.clks[i]) {
			clk_put(vdev.clks[i]);
			vdev.clks[i] = NULL;
		}
	}
}

static int enable_one_clock(enum cv182x_clk_id id)
{
	int ret;

	if (vdev.clk_enabled[id])
		return 0;
	ret = clk_prepare(vdev.clks[id]);
	if (ret)
		return ret;
	vdev.clk_prepared[id] = true;
	ret = clk_enable(vdev.clks[id]);
	if (ret) {
		clk_unprepare(vdev.clks[id]);
		vdev.clk_prepared[id] = false;
		return ret;
	}
	vdev.clk_enabled[id] = true;
	return 0;
}

static void disable_one_clock(enum cv182x_clk_id id)
{
	if (vdev.clk_enabled[id]) {
		clk_disable(vdev.clks[id]);
		vdev.clk_enabled[id] = false;
	}
	if (vdev.clk_prepared[id]) {
		clk_unprepare(vdev.clks[id]);
		vdev.clk_prepared[id] = false;
	}
}

static bool any_clock_users(void)
{
	return vdev.clock_users[CORE_H264] || vdev.clock_users[CORE_H265];
}

static int select_core_sram(unsigned int core)
{
	u32 selector;
	u32 readback;

	if (core >= CV182X_VDI_MAX_CORES || !vdev.regs[2] ||
	    !vdev.clk_enabled[CLK_CFG])
		return -EIO;
	selector = core == CORE_H264 ? VCFG_SRAM_SHARE_H264 :
					       VCFG_SRAM_SHARE_H265;
	/* Match the vendor driver's write-to-I/O ordering before the MMIO store. */
	wmb();
	writel(selector, vdev.regs[2] + VCFG_SRAM_SHARE_OFFSET);
	readback = readl(vdev.regs[2] + VCFG_SRAM_SHARE_OFFSET);
	vdev.sram_selector = selector;
	vdev.sram_selector_readback = readback;
	stage_log("SRAM selector core=%u requested=0x%x readback=0x%x\n",
		  core, selector, readback);
	return readback == selector ? 0 : -EIO;
}

static int enable_core_clocks(unsigned int core)
{
	static const enum cv182x_clk_id shared[] = {
		CLK_CFG, CLK_SRC0, CLK_SRC1, CLK_SRC2, CLK_AXI,
	};
	enum cv182x_clk_id apb;
	enum cv182x_clk_id core_clk;
	unsigned int i;
	int j;
	int ret;

	apb = core == CORE_H264 ? CLK_APB_H264 : CLK_APB_H265;
	core_clk = core == CORE_H264 ? CLK_H264 : CLK_H265;
	/* vc_ctrl+0x24 is a single shared selector; do not corrupt another core. */
	if (vdev.clock_users[core == CORE_H264 ? CORE_H265 : CORE_H264])
		return -EBUSY;
	for (i = 0; i < ARRAY_SIZE(shared); ++i) {
		ret = enable_one_clock(shared[i]);
		if (ret)
			goto rollback;
	}
	ret = select_core_sram(core);
	if (ret)
		goto rollback;
	ret = enable_one_clock(apb);
	if (ret)
		goto rollback;
	ret = enable_one_clock(core_clk);
	if (ret) {
		disable_one_clock(apb);
		goto rollback;
	}
	++vdev.clock_users[core];
	return 0;

rollback:
	if (!any_clock_users())
		for (j = ARRAY_SIZE(shared) - 1; j >= 0; --j)
			disable_one_clock(shared[j]);
	return ret;
}

static void disable_core_clocks(unsigned int core)
{
	enum cv182x_clk_id apb;
	enum cv182x_clk_id core_clk;
	int i;

	if (!vdev.clock_users[core])
		return;
	if (--vdev.clock_users[core])
		return;
	apb = core == CORE_H264 ? CLK_APB_H264 : CLK_APB_H265;
	core_clk = core == CORE_H264 ? CLK_H264 : CLK_H265;
	disable_one_clock(core_clk);
	disable_one_clock(apb);
	if (!any_clock_users())
		for (i = CLK_AXI; i >= CLK_CFG; --i)
			disable_one_clock(i);
}

static irqreturn_t h265_irq_handler(int irq, void *opaque)
{
	u32 status;
	u32 reason;

	(void)irq;
	(void)opaque;
	if (!READ_ONCE(vdev.clk_enabled[CLK_H265]))
		return IRQ_NONE;
	status = readl(vdev.regs[CORE_H265] + W4_VPU_VPU_INT_STS);
	if (!status)
		return IRQ_NONE;
	reason = readl(vdev.regs[CORE_H265] + W4_VPU_INT_REASON);
	writel(reason, vdev.regs[CORE_H265] + W4_VPU_INT_REASON_CLEAR);
	writel(1, vdev.regs[CORE_H265] + W4_VPU_VINT_CLEAR);
	WRITE_ONCE(vdev.last_reason[CORE_H265], reason);
	++vdev.irq_count[CORE_H265];
	enqueue_irq_reason(CORE_H265, reason);
	return IRQ_HANDLED;
}

static irqreturn_t h264_irq_handler(int irq, void *opaque)
{
	u32 status;
	u32 reason;

	(void)irq;
	(void)opaque;
	if (!READ_ONCE(vdev.clk_enabled[CLK_H264]))
		return IRQ_NONE;
	status = readl(vdev.regs[CORE_H264] + BIT_INT_STS);
	if (!status)
		return IRQ_NONE;
	reason = readl(vdev.regs[CORE_H264] + BIT_INT_REASON);
	writel(1, vdev.regs[CORE_H264] + BIT_INT_CLEAR);
	WRITE_ONCE(vdev.last_reason[CORE_H264], reason);
	++vdev.irq_count[CORE_H264];
	enqueue_irq_reason(CORE_H264, reason);
	return IRQ_HANDLED;
}

static int map_gic_spi(unsigned int spi)
{
	struct device_node *gic;
	struct irq_fwspec fwspec;
	int irq;

	/* The live DT is immutable; walk raw nodes to avoid unexported of_node_put. */
	gic = find_compatible_node_raw(of_root, "arm,cortex-a15-gic");
	if (!gic)
		return -ENODEV;
	memset(&fwspec, 0, sizeof(fwspec));
	fwspec.fwnode = of_node_to_fwnode(gic);
	fwspec.param_count = 3;
	fwspec.param[0] = 0; /* GIC_SPI */
	fwspec.param[1] = spi;
	fwspec.param[2] = IRQ_TYPE_LEVEL_HIGH;
	irq = irq_create_fwspec_mapping(&fwspec);
	return irq > 0 ? irq : -EINVAL;
}

static void release_hw(void)
{
	unsigned int i;
	int clk_id;

	for (i = 0; i < CV182X_VDI_MAX_CORES; ++i) {
		if (vdev.irq_requested[i]) {
			free_irq(vdev.irqs[i], &vdev);
			vdev.irq_requested[i] = false;
		}
		if (vdev.irqs[i]) {
			irq_dispose_mapping(vdev.irqs[i]);
			vdev.irqs[i] = 0;
		}
	}
	for (clk_id = CLK_COUNT - 1; clk_id >= 0; --clk_id)
		disable_one_clock(clk_id);
	vdev.clock_users[0] = 0;
	vdev.clock_users[1] = 0;
	for (i = 0; i < ARRAY_SIZE(vdev.regs); ++i) {
		if (vdev.regs[i]) {
			iounmap(vdev.regs[i]);
			vdev.regs[i] = NULL;
		}
		if (vdev.regions[i]) {
			release_mem_region(vdev.regions[i]->start,
					   resource_size(vdev.regions[i]));
			vdev.regions[i] = NULL;
		}
	}
}

static int acquire_hw(void)
{
	static const resource_size_t bases[] = {
		H265_REG_BASE, H264_REG_BASE, VCFG_REG_BASE,
	};
	static const char * const names[] = {
		DRV_NAME "-h265", DRV_NAME "-h264", DRV_NAME "-config",
	};
	int ret;
	unsigned int i;

	for (i = 0; i < ARRAY_SIZE(bases); ++i) {
		vdev.regions[i] = request_mem_region(bases[i], REG_WINDOW_SIZE,
						       names[i]);
		if (!vdev.regions[i]) {
			ret = -EBUSY;
			goto fail;
		}
		vdev.regs[i] = ioremap(bases[i], REG_WINDOW_SIZE);
		if (!vdev.regs[i]) {
			ret = -ENOMEM;
			goto fail;
		}
	}
	vdev.irqs[CORE_H264] = map_gic_spi(H264_GIC_SPI);
	if ((int)vdev.irqs[CORE_H264] < 0) {
		ret = (int)vdev.irqs[CORE_H264];
		vdev.irqs[CORE_H264] = 0;
		goto fail;
	}
	vdev.irqs[CORE_H265] = map_gic_spi(H265_GIC_SPI);
	if ((int)vdev.irqs[CORE_H265] < 0) {
		ret = (int)vdev.irqs[CORE_H265];
		vdev.irqs[CORE_H265] = 0;
		goto fail;
	}
	ret = request_irq(vdev.irqs[CORE_H264], h264_irq_handler, 0,
			  DRV_NAME "-h264", &vdev);
	if (ret)
		goto fail;
	vdev.irq_requested[CORE_H264] = true;
	ret = request_irq(vdev.irqs[CORE_H265], h265_irq_handler, 0,
			  DRV_NAME "-h265", &vdev);
	if (ret)
		goto fail;
	vdev.irq_requested[CORE_H265] = true;
	stage_log("hardware resources claimed; clocks remain disabled\n");
	return 0;

fail:
	release_hw();
	return ret;
}

static int cv182x_open(struct inode *inode, struct file *file)
{
	struct cv182x_file_ctx *ctx;

	(void)inode;
	ctx = kzalloc(sizeof(*ctx), GFP_KERNEL);
	if (!ctx)
		return -ENOMEM;
	file->private_data = ctx;
	mutex_lock(&vdev.lock);
	atomic_inc(&vdev.open_count);
	mutex_unlock(&vdev.lock);
	return 0;
}

/*
 * The vendor VPU programs common_mem's physical address into the codec core.
 * A clean userspace channel teardown is not proof that every delayed DMA has
 * stopped on this firmware. Returning these pages from release() allowed an
 * unrelated ISP allocation to reuse them, after which delayed corruption was
 * observed in cvi_isp_poll's wait queue. Keep every VDI shared allocation
 * pinned until the module itself is unloaded, after IRQs and MMIO are gone.
 */
static void free_shared_memory_for_module_exit(void)
{
	if (vdev.instance_pool) {
		vfree(vdev.instance_pool);
		vdev.instance_pool = NULL;
		vdev.instance_pool_alloc = 0;
	}
	if (vdev.common_mem) {
		free_pages_exact(vdev.common_mem, vdev.common_size);
		vdev.common_mem = NULL;
		vdev.common_size = 0;
		vdev.common_phys = 0;
	}
}

static int cv182x_release(struct inode *inode, struct file *file)
{
	struct cv182x_file_ctx *ctx = file->private_data;
	unsigned int core;

	(void)inode;
	mutex_lock(&vdev.lock);
	if (ctx) {
		for (core = 0; core < CV182X_VDI_MAX_CORES; ++core) {
			if (ctx->clock_on[core])
				disable_core_clocks(core);
			vdev.instance_bitmap[core] &= ~ctx->instances[core];
			vdev.instance_count[core] -=
				min_t(u32, vdev.instance_count[core],
				      hweight32(ctx->instances[core]));
		}
	}
	atomic_dec(&vdev.open_count);
	mutex_unlock(&vdev.lock);
	kfree(ctx);
	return 0;
}

static long ioctl_get_pool(struct cv182x_file_ctx *ctx, unsigned long arg)
{
	struct cv182x_vpudrv_buffer buffer;

	if (copy_from_user(&buffer, (void __user *)arg, sizeof(buffer)))
		return -EFAULT;
	if (buffer.size != CV182X_VDI_INSTANCE_POOL_SIZE)
		return -EINVAL;
	mutex_lock(&vdev.lock);
	if (!vdev.instance_pool) {
		vdev.instance_pool_alloc = PAGE_ALIGN(buffer.size);
		/* remap_vmalloc_range() requires a VM_USERMAP allocation. */
		vdev.instance_pool = vmalloc_user(vdev.instance_pool_alloc);
		if (!vdev.instance_pool) {
			mutex_unlock(&vdev.lock);
			return -ENOMEM;
		}
	}
	ctx->map_pool = true;
	memset(&buffer, 0, sizeof(buffer));
	buffer.size = CV182X_VDI_INSTANCE_POOL_SIZE;
	buffer.phys_addr = CV182X_MMAP_TOKEN_INSTANCE_POOL;
	mutex_unlock(&vdev.lock);
	return copy_to_user((void __user *)arg, &buffer, sizeof(buffer)) ?
		- EFAULT : 0;
}

static long ioctl_get_common(struct cv182x_file_ctx *ctx, unsigned long arg)
{
	struct cv182x_vpudrv_buffer buffer;
	void *mem;
	size_t offset;

	if (copy_from_user(&buffer, (void __user *)arg, sizeof(buffer)))
		return -EFAULT;
	if (buffer.size != CV182X_VDI_COMMON_SMALL_SIZE &&
	    buffer.size != CV182X_VDI_COMMON_LARGE_SIZE)
		return -EINVAL;
	mutex_lock(&vdev.lock);
	if (vdev.common_mem && vdev.common_size != buffer.size) {
		mutex_unlock(&vdev.lock);
		return -EBUSY;
	}
	if (!vdev.common_mem) {
		/* All target RAM is 32-bit low memory; permit bounded reclaim/compaction. */
		mem = alloc_pages_exact(buffer.size, GFP_KERNEL | __GFP_ZERO |
					__GFP_RETRY_MAYFAIL | __GFP_NOWARN);
		if (!mem) {
			mutex_unlock(&vdev.lock);
			return -ENOMEM;
		}
		vdev.common_mem = mem;
		vdev.common_size = buffer.size;
		vdev.common_phys = virt_to_phys(mem);
		/*
		 * __GFP_ZERO populated the cached linear alias.  Clean each page
		 * before exposing a write-combine userspace mapping to the VPU.
		 */
		for (offset = 0; offset < buffer.size; offset += PAGE_SIZE)
			v7_dma_map_area(mem + offset,
					min_t(size_t, PAGE_SIZE, buffer.size - offset),
					DMA_TO_DEVICE);
	}
	ctx->map_common = true;
	memset(&buffer, 0, sizeof(buffer));
	buffer.size = vdev.common_size;
	/* The vendor library also programs this address into VPU registers. */
	buffer.phys_addr = vdev.common_phys;
	mutex_unlock(&vdev.lock);
	return copy_to_user((void __user *)arg, &buffer, sizeof(buffer)) ?
		- EFAULT : 0;
}

static long ioctl_get_registers(struct cv182x_file_ctx *ctx,
				unsigned long arg)
{
	struct cv182x_vpudrv_buffer buffer;
	u32 core;

	if (!allow_hw)
		return -EACCES;
	if (copy_from_user(&buffer, (void __user *)arg, sizeof(buffer)))
		return -EFAULT;
	core = buffer.size; /* vendor ABI uses size as the input core index */
	if (core >= CV182X_VDI_MAX_CORES)
		return -EINVAL;
	memset(&buffer, 0, sizeof(buffer));
	buffer.size = CV182X_VDI_REGISTER_SIZE;
	buffer.phys_addr = core == CORE_H265 ? CV182X_MMAP_TOKEN_H265_REGS :
						 CV182X_MMAP_TOKEN_H264_REGS;
	ctx->map_regs[core] = true;
	return copy_to_user((void __user *)arg, &buffer, sizeof(buffer)) ?
		- EFAULT : 0;
}

static long ioctl_instance(struct cv182x_file_ctx *ctx, unsigned long arg,
			   bool open)
{
	struct cv182x_vpudrv_inst_info info;
	u32 bit;

	if (copy_from_user(&info, (void __user *)arg, sizeof(info)))
		return -EFAULT;
	if (info.core_idx >= CV182X_VDI_MAX_CORES ||
	    info.inst_idx >= CV182X_VDI_MAX_INSTANCES)
		return -EINVAL;
	bit = BIT(info.inst_idx);
	mutex_lock(&vdev.lock);
	if (open) {
		if (ctx->instances[info.core_idx] & bit) {
			mutex_unlock(&vdev.lock);
			return -EALREADY;
		}
		if (vdev.instance_bitmap[info.core_idx] & bit) {
			mutex_unlock(&vdev.lock);
			return -EBUSY;
		}
		ctx->instances[info.core_idx] |= bit;
		vdev.instance_bitmap[info.core_idx] |= bit;
		++vdev.instance_count[info.core_idx];
	} else {
		if (!(ctx->instances[info.core_idx] & bit)) {
			mutex_unlock(&vdev.lock);
			return -EPERM;
		}
		ctx->instances[info.core_idx] &= ~bit;
		vdev.instance_bitmap[info.core_idx] &= ~bit;
		if (vdev.instance_count[info.core_idx])
			--vdev.instance_count[info.core_idx];
	}
	info.inst_open_count = vdev.instance_count[info.core_idx];
	mutex_unlock(&vdev.lock);
	return copy_to_user((void __user *)arg, &info, sizeof(info)) ?
		- EFAULT : 0;
}

static long ioctl_clock_gate(struct cv182x_file_ctx *ctx, unsigned long arg)
{
	struct cv182x_vpudrv_clock_gate gate;
	int ret = 0;

	if (copy_from_user(&gate, (void __user *)arg, sizeof(gate)))
		return -EFAULT;
	if (gate.core_idx >= CV182X_VDI_MAX_CORES || gate.enable > 1)
		return -EINVAL;
	if (gate.enable && !allow_hw)
		return -EACCES;
	mutex_lock(&vdev.lock);
	if (gate.enable && !ctx->clock_on[gate.core_idx]) {
		ret = enable_core_clocks(gate.core_idx);
		if (!ret)
			ctx->clock_on[gate.core_idx] = true;
	} else if (!gate.enable && ctx->clock_on[gate.core_idx]) {
		disable_core_clocks(gate.core_idx);
		ctx->clock_on[gate.core_idx] = false;
	}
	mutex_unlock(&vdev.lock);
	return ret;
}

static long ioctl_wait_interrupt(unsigned long arg)
{
	struct cv182x_vpudrv_intr_info intr;
	long waited;

	if (!allow_hw)
		return -EACCES;
	if (copy_from_user(&intr, (void __user *)arg, sizeof(intr)))
		return -EFAULT;
	if (intr.core_idx >= CV182X_VDI_MAX_CORES ||
	    intr.timeout_ms > CV182X_VDI_MAX_TIMEOUT_MS)
		return -EINVAL;
	waited = wait_event_interruptible_timeout(
		vdev.irq_wait[intr.core_idx],
		atomic_read(&vdev.irq_pending[intr.core_idx]) > 0,
		msecs_to_jiffies(intr.timeout_ms));
	if (waited < 0)
		return waited;
	if (!waited)
		return -ETIME;
	if (!dequeue_irq_reason(intr.core_idx, &intr.intr_reason))
		return -EAGAIN;
	return copy_to_user((void __user *)arg, &intr, sizeof(intr)) ?
		- EFAULT : 0;
}

static long cv182x_ioctl(struct file *file, unsigned int cmd,
			 unsigned long arg)
{
	struct cv182x_file_ctx *ctx = file->private_data;
	u32 value;

	switch (cmd) {
	case VDI_IOCTL_WAIT_INTERRUPT:
		return ioctl_wait_interrupt(arg);
	case VDI_IOCTL_GET_INSTANCE_POOL:
		return ioctl_get_pool(ctx, arg);
	case VDI_IOCTL_GET_COMMON_MEMORY:
		return ioctl_get_common(ctx, arg);
	case VDI_IOCTL_OPEN_INSTANCE:
		return ioctl_instance(ctx, arg, true);
	case VDI_IOCTL_CLOSE_INSTANCE:
		return ioctl_instance(ctx, arg, false);
	case VDI_IOCTL_GET_REGISTER_INFO:
		return ioctl_get_registers(ctx, arg);
	case VDI_IOCTL_SET_CLOCK_GATE:
		return ioctl_clock_gate(ctx, arg);
	case VDI_IOCTL_GET_CHIP_VERSION:
		value = EXPECTED_CHIP_VERSION;
		return copy_to_user((void __user *)arg, &value, sizeof(value)) ?
			- EFAULT : 0;
	case VDI_IOCTL_GET_CLOCK_FREQUENCY:
		value = (u32)clk_get_rate(vdev.clks[CLK_AXI]);
		return copy_to_user((void __user *)arg, &value, sizeof(value)) ?
			- EFAULT : 0;
	default:
		return -ENOTTY;
	}
}

static ssize_t cv182x_write(struct file *file, const char __user *buffer,
			    size_t count, loff_t *position)
{
	struct cv182x_vpu_bit_firmware_info *info;
	ssize_t ret = count;

	(void)file;
	(void)position;
	if (!buffer || count != sizeof(*info))
		return -EINVAL;
	info = kmalloc(sizeof(*info), GFP_KERNEL);
	if (!info)
		return -ENOMEM;
	if (copy_from_user(info, buffer, sizeof(*info))) {
		ret = -EFAULT;
		goto out;
	}
	if (info->size != sizeof(*info) ||
	    info->core_idx >= CV182X_VDI_MAX_CORES ||
	    info->reg_base_offset != 0) {
		ret = -EINVAL;
		goto out;
	}
	mutex_lock(&vdev.lock);
	memcpy(&vdev.firmware[info->core_idx], info, sizeof(*info));
	vdev.firmware_valid[info->core_idx] = true;
	mutex_unlock(&vdev.lock);
	stage_log("cached firmware metadata for core %u (payload suppressed)\n",
		  info->core_idx);
out:
	kfree(info);
	return ret;
}

static int cv182x_mmap(struct file *file, struct vm_area_struct *vma)
{
	struct cv182x_file_ctx *ctx = file->private_data;
	u64 token = (u64)vma->vm_pgoff << PAGE_SHIFT;
	unsigned long len = vma->vm_end - vma->vm_start;
	phys_addr_t phys;
	int ret;

	stage_log("mmap token=0x%llx len=0x%lx\n", token, len);

	if (token == CV182X_MMAP_TOKEN_INSTANCE_POOL) {
		if (!ctx->map_pool || !vdev.instance_pool ||
		    len != PAGE_ALIGN(CV182X_VDI_INSTANCE_POOL_SIZE)) {
			stage_log("reject pool mmap owner=%u present=%u len=0x%lx expected=0x%lx\n",
				  ctx->map_pool, !!vdev.instance_pool, len,
				  (unsigned long)PAGE_ALIGN(CV182X_VDI_INSTANCE_POOL_SIZE));
			return -EINVAL;
		}
		ret = remap_vmalloc_range(vma, vdev.instance_pool, 0);
		stage_log("pool mmap result=%d\n", ret);
		return ret;
	}
	if (vdev.common_mem && token == vdev.common_phys) {
		if (!ctx->map_common || !vdev.common_mem || len != vdev.common_size) {
			stage_log("reject common mmap owner=%u present=%u len=0x%lx expected=0x%zx\n",
				  ctx->map_common, !!vdev.common_mem, len,
				  vdev.common_size);
			return -EINVAL;
		}
		phys = vdev.common_phys;
	} else if (token == CV182X_MMAP_TOKEN_H265_REGS) {
		if (!allow_hw || !ctx->map_regs[CORE_H265] ||
		    len != CV182X_VDI_REGISTER_SIZE)
			return -EINVAL;
		phys = H265_REG_BASE;
	} else if (token == CV182X_MMAP_TOKEN_H264_REGS) {
		if (!allow_hw || !ctx->map_regs[CORE_H264] ||
		    len != CV182X_VDI_REGISTER_SIZE)
			return -EINVAL;
		phys = H264_REG_BASE;
	} else {
		return -EINVAL;
	}
	if (phys & ~PAGE_MASK)
		return -EINVAL;
	vma->vm_flags |= VM_IO | VM_DONTEXPAND | VM_DONTDUMP;
	/*
	 * The vendor CODA9 userspace loader writes firmware through the VPU
	 * register aperture and immediately polls status from the same aperture.
	 * A write-combining mapping may merge or reorder those MMIO stores.  The
	 * Chips&Media VDI reference driver also maps both its register aperture
	 * and common memory noncached, so keep the physical mappings ordered here.
	 */
	vma->vm_page_prot = pgprot_noncached(vma->vm_page_prot);
	ret = remap_pfn_range(vma, vma->vm_start, phys >> PAGE_SHIFT, len,
			      vma->vm_page_prot);
	stage_log("physical mmap token=0x%llx result=%d\n", token, ret);
	return ret;
}

static const struct file_operations cv182x_fops = {
	.owner = THIS_MODULE,
	.open = cv182x_open,
	.release = cv182x_release,
	.write = cv182x_write,
	.unlocked_ioctl = cv182x_ioctl,
#ifdef CONFIG_COMPAT
	.compat_ioctl = cv182x_ioctl,
#endif
	.mmap = cv182x_mmap,
	.llseek = no_llseek,
};

static int cv182x_shm_open(struct inode *inode, struct file *file)
{
	(void)inode;
	(void)file;
	mutex_lock(&vdev.lock);
	atomic_inc(&vdev.shm_open_count);
	mutex_unlock(&vdev.lock);
	return 0;
}

static int cv182x_shm_release(struct inode *inode, struct file *file)
{
	(void)inode;
	(void)file;
	mutex_lock(&vdev.lock);
	atomic_dec(&vdev.shm_open_count);
	mutex_unlock(&vdev.lock);
	return 0;
}

static int cv182x_shm_mmap(struct file *file, struct vm_area_struct *vma)
{
	unsigned long len = vma->vm_end - vma->vm_start;
	unsigned long required = VM_READ | VM_WRITE | VM_SHARED;
	int ret;

	(void)file;
	if (vma->vm_pgoff || len != CV182X_VCODEC_SHM_SIZE)
		return -EINVAL;
	if ((vma->vm_flags & required) != required)
		return -EACCES;

	mutex_lock(&vdev.lock);
	if (!vdev.coord_shm) {
		vdev.coord_shm = vmalloc_user(CV182X_VCODEC_SHM_SIZE);
		if (!vdev.coord_shm) {
			mutex_unlock(&vdev.lock);
			return -ENOMEM;
		}
	}
	vma->vm_flags |= VM_DONTEXPAND | VM_DONTDUMP;
	ret = remap_vmalloc_range(vma, vdev.coord_shm, 0);
	mutex_unlock(&vdev.lock);
	stage_log("coord mmap len=0x%lx result=%d\n", len, ret);
	return ret;
}

static const struct file_operations cv182x_shm_fops = {
	.owner = THIS_MODULE,
	.open = cv182x_shm_open,
	.release = cv182x_shm_release,
	.mmap = cv182x_shm_mmap,
	.llseek = no_llseek,
};

static int status_show(struct seq_file *s, void *unused)
{
	unsigned int i;

	(void)unused;
	mutex_lock(&vdev.lock);
	seq_printf(s, "mode=%s\n", allow_hw ? "hardware" : "safe");
	seq_printf(s, "open_count=%d\n", atomic_read(&vdev.open_count));
	seq_printf(s, "coord_open_count=%d\n",
		   atomic_read(&vdev.shm_open_count));
	seq_printf(s, "coord_memory_size=%u\n",
		   vdev.coord_shm ? CV182X_VCODEC_SHM_SIZE : 0);
	seq_printf(s, "instance_count=%u\n",
		   vdev.instance_count[0] + vdev.instance_count[1]);
	seq_printf(s, "clocks_prepared=");
	for (i = 0; i < CLK_COUNT; ++i)
		seq_putc(s, vdev.clk_prepared[i] ? '1' : '0');
	seq_putc(s, '\n');
	seq_printf(s, "clocks_enabled=");
	for (i = 0; i < CLK_COUNT; ++i)
		seq_putc(s, vdev.clk_enabled[i] ? '1' : '0');
	seq_putc(s, '\n');
	seq_printf(s, "sram_selector=0x%08x\n", vdev.sram_selector);
	seq_printf(s, "sram_selector_readback=0x%08x\n",
		   vdev.sram_selector_readback);
	seq_printf(s, "h264_irq=%llu\n", vdev.irq_count[CORE_H264]);
	seq_printf(s, "h265_irq=%llu\n", vdev.irq_count[CORE_H265]);
	seq_printf(s, "last_h264_reason=0x%08x\n",
		   vdev.last_reason[CORE_H264]);
	seq_printf(s, "last_h265_reason=0x%08x\n",
		   vdev.last_reason[CORE_H265]);
	seq_printf(s, "irq_reason_pending=%d/%d\n",
		   atomic_read(&vdev.irq_pending[CORE_H264]),
		   atomic_read(&vdev.irq_pending[CORE_H265]));
	seq_printf(s, "irq_merge_count=%llu/%llu\n",
		   vdev.irq_merge_count[CORE_H264],
		   vdev.irq_merge_count[CORE_H265]);
	seq_printf(s, "irq_dequeue_count=%llu/%llu\n",
		   vdev.irq_dequeue_count[CORE_H264],
		   vdev.irq_dequeue_count[CORE_H265]);
	seq_printf(s, "irq_reason_seen=0x%08x/0x%08x\n",
		   vdev.irq_reason_seen[CORE_H264],
		   vdev.irq_reason_seen[CORE_H265]);
	seq_printf(s, "common_memory_size=%zu\n", vdev.common_size);
	seq_printf(s, "common_memory_phys=%pa\n", &vdev.common_phys);
	seq_puts(s, "shared_memory_lifetime=module\n");
	seq_puts(s, "register_mapping=noncached\n");
	seq_puts(s, "common_mapping=noncached\n");
	mutex_unlock(&vdev.lock);
	return 0;
}

static int status_open(struct inode *inode, struct file *file)
{
	return single_open(file, status_show, inode->i_private);
}

static const struct file_operations status_fops = {
	.owner = THIS_MODULE,
	.open = status_open,
	.read = seq_read,
	.llseek = seq_lseek,
	.release = single_release,
};

static int __init cv182x_init(void)
{
	int ret;
	unsigned int i;

	BUILD_BUG_ON(sizeof(struct cv182x_vpudrv_buffer) != 32);
	BUILD_BUG_ON(sizeof(struct cv182x_vpudrv_inst_info) != 12);
	BUILD_BUG_ON(sizeof(struct cv182x_vpudrv_intr_info) != 12);
	BUILD_BUG_ON(sizeof(struct cv182x_vpudrv_clock_gate) != 8);
	BUILD_BUG_ON(sizeof(struct cv182x_vpu_bit_firmware_info) != 1040);
	memset(&vdev, 0, sizeof(vdev));
	mutex_init(&vdev.lock);
	atomic_set(&vdev.open_count, 0);
	atomic_set(&vdev.shm_open_count, 0);
	for (i = 0; i < CV182X_VDI_MAX_CORES; ++i) {
		init_waitqueue_head(&vdev.irq_wait[i]);
		atomic_set(&vdev.irq_pending[i], 0);
		spin_lock_init(&vdev.irq_reason_lock[i]);
	}
	ret = validate_model();
	if (ret)
		return ret;
	ret = reject_existing_path(CV182X_VCODEC_DEVICE);
	if (ret)
		return ret;
	ret = reject_existing_path(CV182X_VCODEC_SHM_DEVICE);
	if (ret)
		return ret;
	ret = lookup_clocks();
	if (ret)
		return ret;
	if (allow_hw) {
		ret = acquire_hw();
		if (ret) {
			release_clocks();
			return ret;
		}
	}
	vdev.misc.minor = MISC_DYNAMIC_MINOR;
	vdev.misc.name = "vcodec";
	vdev.misc.fops = &cv182x_fops;
	vdev.misc.mode = 0600;
	ret = misc_register(&vdev.misc);
	if (ret) {
		release_hw();
		release_clocks();
		return ret;
	}
	vdev.shm_misc.minor = MISC_DYNAMIC_MINOR;
	vdev.shm_misc.name = "cvi-vcodec";
	vdev.shm_misc.fops = &cv182x_shm_fops;
	vdev.shm_misc.mode = 0600;
	ret = misc_register(&vdev.shm_misc);
	if (ret) {
		misc_deregister(&vdev.misc);
		release_hw();
		release_clocks();
		return ret;
	}
	vdev.debugfs_dir = debugfs_create_dir(DRV_NAME, NULL);
	if (!IS_ERR_OR_NULL(vdev.debugfs_dir))
		debugfs_create_file("status", 0400, vdev.debugfs_dir, NULL,
				    &status_fops);
	stage_log("loaded in %s mode for %s\n",
		  allow_hw ? "hardware" : "safe", EXPECTED_MODEL);
	return 0;
}

static void __exit cv182x_exit(void)
{
	misc_deregister(&vdev.shm_misc);
	misc_deregister(&vdev.misc);
	debugfs_remove_recursive(vdev.debugfs_dir);
	/* Quiesce the hardware before any physical VDI allocation is returned. */
	release_hw();
	mutex_lock(&vdev.lock);
	free_shared_memory_for_module_exit();
	vfree(vdev.coord_shm);
	vdev.coord_shm = NULL;
	mutex_unlock(&vdev.lock);
	release_clocks();
	stage_log("unloaded; resources released\n");
}

module_init(cv182x_init);
module_exit(cv182x_exit);

MODULE_DESCRIPTION("Youdao S6 CV1826 vendor VDI ABI compatibility driver");
MODULE_AUTHOR("OpenAI Codex, device-specific clean-room compatibility work");
MODULE_LICENSE("GPL");
MODULE_VERSION("0.6.0");
MODULE_ALIAS("platform:youdao-s6-cv1826-vcodec-compat");

#ifndef MC_3D_H
#define MC_3D_H

#include "jqutil_v2/jqutil.h"
#include <JQuickContext.h>
#include <cstdint>
#include <map>
#include <string>
#include <vector>

// ============================================================
// Mc3d：3D 我的世界 真 3D 体素软件渲染器（独立新应用）。
//
// 笔端无 WebGL/OpenGL，canvas 仅 2D；真 3D 只能软件渲染。
// 沿用 McFast 的零拷贝模式：JS 每帧把 world/out 的 ArrayBuffer
// 指针传进来（JS_GetArrayBuffer 只取指针不拷贝），C 侧整帧渲完，
// JS 只剩 renderFrame ×1 + putImageData ×1。
//
// 渲染管线（全部 C 侧完成）：
//   1) 天空整幅填充（JS 传 skyR/G/B，日夜由 JS 调色）；
//   2) 相机基向量：yaw/pitch（毫弧度），fwd/right/up；
//   3) 视距 rd 方块盒内遍历：实心块对每个空气邻居生成一个面，
//      背面剔除（dot(center-cam, normal) >= 0 跳过）；
//   4) 面四角变换到相机系，z<NEAR 近平面 Sutherland-Hodgman 裁剪；
//   5) 透视投影，按面心深度远→近排序（画家算法，体素面不互穿，
//      网格对齐下实践正确）；
//   6) 凸多边形扫描线填充：仿射纹理映射（小四边形视觉误差可接受），
//      面方向恒明暗（MC 风格：顶1.0/底0.5/X面0.6/Z面0.8）+
//      按面深度向天空色距离雾化 + 全局亮度（昼夜）。
//
// 世界布局：Uint8Array，idx = (y * worldD + z) * worldW + x，
//   x∈[0,worldW) 东西，z∈[0,worldD) 南北，y∈[0,worldH) 高度（向上）。
// 坐标单位：相机 cx/cy/cz 为 1/256 方块定点。
//
// JS API：
//   Mc3d.setTexture(id, face, arrayBuffer, ts)
//       face: 0=侧面(±X/±Z) 1=顶面(+Y) 2=底面(-Y)；ts×ts×4 RGBA
//   Mc3d.setColor(id, face, r, g, b)      无纹理兜底纯色
//   Mc3d.clearTextures()
//   Mc3d.renderFrame({world, worldW, worldH, worldD,
//                     cx, cy, cz, yaw, pitch,   // cx..cz: 1/256 块; yaw/pitch: 毫弧度
//                     out, outW, outH,
//                     skyR, skyG, skyB,          // 天空色（=雾色）
//                     fogS, fogE,                // 雾起/雾止（毫方块）
//                     bright,                    // 全局亮度 0-100（昼夜）
//                     rd})                       // 视距（方块，缺省 20）
//       → 返回本帧绘制的面数（调试用）
//   Mc3d.setSkin(SKIN, bgra)           Steve 皮肤紧凑色板/面数据（一次性）
//       bgra=1 表示 canvas ImageData 原始字节为 BGRA；须与地形 setTexture 输入一致
//   Mc3d.setCracks(CRACKS)              10 级 16×16 裂纹墨量串（一次性）
//   renderFrame 附加 entities/namePos/playerCount/dropCount/crackCount/uiDig：
//       实体浮点流：玩家 x/y/z/yaw/swing ×5，掉落物 x/y/z/t/id ×5，裂纹 x/y/z/p ×4；
//       坐标与相机同为滑窗局部坐标；uiDig 为挖掘进度千分比 0..1000。
//       人物、掉落物、裂纹、准星与挖掘条全部在同一 C 帧内光栅化并共用 z-buffer。
//   Mc3d.getVersion() → 3
// ============================================================

// 紧凑色板纹理：皮肤（玩家）与生物材质共用。px 按 overlayBgra_ 的字节序存。
struct Mc3dSkinTex { int w = 0, h = 0; std::vector<uint8_t> px; };

struct Mc3dOverlayEnv {
    uint32_t* color;
    float* depth;
    float* names;             // 每个玩家 3 浮点：名牌 x/y/visible
    int w, h;
    int outW, outH;
    float camX, camY, camZ;
    float fx, fy, fz, rx, ry, rz, ux, uy, uz;
    float focal, cxh, cyh;
    int bright, fogS, fogE;
    uint8_t skyR, skyG, skyB;
    const std::map<std::string, Mc3dSkinTex>* mobSkins = nullptr; // 生物逐面材质
    // 目标 canvas 字节序（=overlayBgra_）。纹理在 setSkin/setMobSkins/setTexture
    // 里已按 canvas 顺序存，采样→写出会抵消；纯色没有人替它做第一次交换，
    // 必须按此标志翻转写出，否则笔端 BGRA 上橙色的鸡嘴/米色的牛角变蓝。
    bool bgra = false;
};

class Mc3dBridge : public JQUTIL_NS::JQBaseObject {
public:
    Mc3dBridge() = default;

    void setTexture(JQUTIL_NS::JQFunctionInfo &info);
    void setColor(JQUTIL_NS::JQFunctionInfo &info);
    void clearTextures(JQUTIL_NS::JQFunctionInfo &info);
    void setSkin(JQUTIL_NS::JQFunctionInfo &info);
    void setMobSkins(JQUTIL_NS::JQFunctionInfo &info);
    void setCracks(JQUTIL_NS::JQFunctionInfo &info);
    void renderFrame(JQUTIL_NS::JQFunctionInfo &info);
    void markDirty(JQUTIL_NS::JQFunctionInfo &info);
    void getVersion(JQUTIL_NS::JQFunctionInfo &info);
    void stats(JQUTIL_NS::JQFunctionInfo &info);   // 0.5.46：分段耗时探针（setup/build/cull/raster/overlay/up）

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll() {}

private:
    std::map<uint32_t, std::vector<uint8_t>> tex_;  // key=id*4+face → ts*ts*4 RGBA
    // LOD mip：key=(id*4+face)*8+lvl → (ts>>lvl)² RGBA。远处小面用低清图，
    // 半分辨率缓冲上 1-2px 细节纹素=高频闪烁「烂」的根源，按面距分级降采样
    std::map<uint32_t, std::vector<uint8_t>> texMip_;
    // 每帧展开的纹理查找表：key=id*4+face → 直接指针，避免逐面 std::map 红黑树查找
    // （7734 面/帧 × 最多 4 次树查 = 3 万次/帧，是稳态渲染的主要 CPU 开销之一）。
    // 在 renderFrame 开头按 tex_/texMip_/col_ 重建，跨帧复用（只有 setTile 变化才重建）。
    struct TexSlot {
        const uint8_t* tex;      // nullptr → 用 col
        const uint8_t* mips[5];  // 各级 mip 指针（level 0..4），nullptr=无该级
        int tss[5];              // 各级纹理边长
        uint32_t col;
    };
    std::vector<TexSlot> texLut_;   // 下标 = id*4+face，0..255*4+3
    bool texLutDirty_ = true;
    std::map<uint32_t, uint32_t> col_;              // key=id*4+face → 0xRRGGBB
    int texTs_ = 0;

    std::map<std::string, Mc3dSkinTex> skin_;
    std::vector<uint32_t> skinPal_;
    std::map<std::string, Mc3dSkinTex> mobSkins_; // 键=<类型>_<部位>_<面>，见 tools/bake_mobskin.py
    bool overlayBgra_ = false; // canvas 原始字节序：皮肤/程序化物品须与 setTexture 同源
    std::vector<std::vector<uint8_t>> cracks_; // 10 × 16×16 RGBA，黑+逐级 alpha
    std::map<int, std::vector<uint8_t>> items_; // 91 煤 / 92 苹果等程序化物品纹理

    void renderOverlay(const float* entities, int np, int nd, int nc, int nm,
                       float uiDig, Mc3dOverlayEnv& env);

    // 区块面缓存：16×16 全高列。挖/放才失效（markDirty），
    // 每帧限量重建——替代每帧 (2rd+1)³ 全扫，视距才能拉远
    struct CFace { int32_t bx, by, bz; uint8_t d, blk; };
    struct Chunk { bool built; std::vector<CFace> faces; };
    std::map<uint64_t, Chunk> chunks_;   // key = (cx<<32)|cz
    const uint8_t* cachedWorld_ = nullptr;
    int32_t cwW_ = 0, cwH_ = 0, cwD_ = 0;
    int32_t wx0_ = 0, wz0_ = 0;   // 窗口原点（绝对块坐标）——无限世界 JS 侧只送滑窗
    bool buildChunk(const uint8_t* world, int32_t cx, int32_t cz);

    // 0.5.46 分段耗时探针：renderFrame 各阶段毫秒数与计数，stats() 读出给 JS 记日志。
    // 动机：0.5.42 笔端日志 face=276 时 C 仍 24ms——有面数无关的固定开销，必须分段定位。
    int stSetup_ = 0, stBuild_ = 0, stCull_ = 0, stRaster_ = 0, stOverlay_ = 0, stUp_ = 0;
    long stFaceTests_ = 0;   // 本帧逐面剔除遍历次数（cull 阶段）
    int stChunksSeen_ = 0;   // 本帧进入逐面遍历的区块数
    int stChunksBuilt_ = 0;  // 本帧 buildChunk 成功的区块数
    int stVis_ = 0;          // cull 后可见面列表长度（faces）
    int stWVis_ = 0;         // cull 后水面列表长度（wfaces）
};

#endif // MC_3D_H

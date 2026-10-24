#include "Mc3d.h"

#include <string.h>
#include <stdlib.h>
#include <math.h>
#include <algorithm>
#include <chrono>

namespace {

// 负数向下取整除法（世界坐标为负时区块号才不会错一格）
inline int floordiv(int a, int b) { return a >= 0 ? a / b : -(((-a) + b - 1) / b); }

int32_t OptInt(JSContext* ctx, JSValueConst o, const char* key, int32_t d) {
    JSValue v = JS_GetPropertyStr(ctx, o, key);
    int32_t x = d;
    if (JS_IsNumber(v)) JS_ToInt32(ctx, &x, v);
    JS_FreeValue(ctx, v);
    return x;
}

uint8_t* OptBuf(JSContext* ctx, JSValueConst o, const char* key, size_t& len) {
    len = 0;
    JSValue v = JS_GetPropertyStr(ctx, o, key);
    uint8_t* p = nullptr;
    if (JS_IsObject(v)) p = JS_GetArrayBuffer(ctx, &len, v);
    JS_FreeValue(ctx, v);
    return p;
}

// 相机系顶点 + 纹理坐标（纹理像素单位 0..ts）
struct Vt {
    float x, y, z;   // 相机系（方块单位）
    float u, v;
    float sx, sy;    // 投影后屏幕坐标
    float iz, uz, vz; // 1/z、u/z、v/z（屏幕空间线性，透视校正用）
};

struct Face {
    float depth;         // 排序键（面心相机 z）
    int n;               // 顶点数（近平面裁剪后 3..5）
    Vt vt[5];
    const uint8_t* tex;  // nullptr → 用 col
    int tss;             // 该面纹理边长（LOD mip 后 16/8/4/2/1）；uv 仍按 16 记，采样右移 fl 位
    uint8_t fl;          // log2(16/tss)
    uint8_t bil;         // 1=双线性采样（屏幕上纹素<2px 的面：最近邻出纹素锯齿）
    uint32_t col;        // 0xRRGGBB
    int shade;           // 0..100 面方向明暗
    int fog;             // 0..256 雾化系数（8.8 定点）
    int bright;          // 0..100 全局亮度
    uint8_t water;       // 1=水面（半透明，后画不写 zbuf）
};

const float NEAR = 0.08f;
const int MAX_FACES = 60000;

// 面法线/明暗：方向 0:+X 1:-X 2:+Y 3:-Y 4:+Z 5:-Z
const float FACE_N[6][3] = {
    {1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}
};
const int FACE_SHADE[6] = { 60, 60, 100, 50, 80, 80 };
// 面→纹理槽位：0=side 1=top 2=bottom
const int FACE_SLOT[6] = { 0, 0, 1, 2, 0, 0 };

// 每个方向面的 4 个角（相对块原点）与 uv（v=0 在顶部）。逆时针从外侧看。
// 格式：dx,dy,dz, u(ts比例0/1), v
const float FACE_CORNER[6][4][5] = {
    // +X：x=1 面，u 沿 z，v 沿 y（顶 v=0）
    { {1, 0, 0, 1, 1}, {1, 0, 1, 0, 1}, {1, 1, 1, 0, 0}, {1, 1, 0, 1, 0} },
    // -X：x=0 面，u 沿 z 反
    { {0, 0, 1, 1, 1}, {0, 0, 0, 0, 1}, {0, 1, 0, 0, 0}, {0, 1, 1, 1, 0} },
    // +Y：顶面，u 沿 x，v 沿 z
    { {0, 1, 0, 0, 0}, {0, 1, 1, 0, 1}, {1, 1, 1, 1, 1}, {1, 1, 0, 1, 0} },
    // -Y：底面
    { {0, 0, 1, 0, 1}, {0, 0, 0, 0, 0}, {1, 0, 0, 1, 0}, {1, 0, 1, 1, 1} },
    // +Z：z=1 面，u 沿 x 反
    { {1, 0, 1, 1, 1}, {0, 0, 1, 0, 1}, {0, 1, 1, 0, 0}, {1, 1, 1, 1, 0} },
    // -Z：z=0 面，u 沿 x
    { {0, 0, 0, 1, 1}, {1, 0, 0, 0, 1}, {1, 1, 0, 0, 0}, {0, 1, 0, 1, 0} },
};

// 近平面裁剪（相机系，z>=NEAR），输入 4 顶点多边形，输出 0..5 顶点
int clipNear(const Vt* in, int nin, Vt* outv) {
    int n = 0;
    for (int i = 0; i < nin; i++) {
        const Vt& a = in[i];
        const Vt& b = in[(i + 1) % nin];
        const bool ain = a.z >= NEAR, bin = b.z >= NEAR;
        if (ain) outv[n++] = a;
        if (ain != bin) {
            const float t = (NEAR - a.z) / (b.z - a.z);
            Vt m;
            m.x = a.x + (b.x - a.x) * t;
            m.y = a.y + (b.y - a.y) * t;
            m.z = NEAR;
            m.u = a.u + (b.u - a.u) * t;
            m.v = a.v + (b.v - a.v) * t;
            outv[n++] = m;
        }
    }
    return n;
}

// 仿射系数：attr(x,y) = a0 + A*(x-x0) + B*(y-y0)
float triDen(const Vt& p0, const Vt& p1, const Vt& p2) {
    return (p1.sx - p0.sx) * (p2.sy - p0.sy) - (p2.sx - p0.sx) * (p1.sy - p0.sy);
}
bool affineCoeff(const Vt& p0, const Vt& p1, const Vt& p2,
                 float a0, float a1, float a2, float& A, float& B) {
    const float den = triDen(p0, p1, p2);
    if (fabsf(den) < 1e-6f) return false;
    A = ((a1 - a0) * (p2.sy - p0.sy) - (a2 - a0) * (p1.sy - p0.sy)) / den;
    B = ((a2 - a0) * (p1.sx - p0.sx) - (a1 - a0) * (p2.sx - p0.sx)) / den;
    return true;
}
// 贴墙斜视时前 3 顶点可能近共线（den→0）→ 面被整个丢弃=透视洞。
// 在候选三角组里挑 |den| 最大的解算三张属性平面（uz/vz/iz）。
bool solveAttrs(const Vt* vt, int n, const Vt*& o0,
                float& Auz, float& Buz, float& Avz, float& Bvz, float& Aiz, float& Biz) {
    static const int c4[4][3] = { {0, 1, 2}, {0, 1, -1}, {0, -2, -1}, {1, 2, -2} };
    int best[3] = {0, 1, 2};
    float bestAbs = -1.0f;
    for (int c = 0; c < 4; c++) {
        // 负数下标=从尾部数（n-1/n-2），三个索引都要换算——0.2.13 只换算了 i2，
        // i1=-2 原样越界读垃圾内存=毒化 zbuf/纹理拉花根源
        const int raw0 = c4[c][0], raw1 = c4[c][1], raw2 = c4[c][2];
        const int i0 = raw0 < 0 ? n + raw0 : raw0;
        const int i1 = raw1 < 0 ? n + raw1 : raw1;
        const int i2 = raw2 < 0 ? n + raw2 : raw2;
        if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= n || i1 >= n || i2 >= n) continue;
        if (i0 == i1 || i1 == i2 || i0 == i2) continue;
        const float d = fabsf(triDen(vt[i0], vt[i1], vt[i2]));
        if (d > bestAbs) { bestAbs = d; best[0] = i0; best[1] = i1; best[2] = i2; }
    }
    if (bestAbs < 1e-6f) return false;
    o0 = vt + best[0];
    const Vt& p0 = vt[best[0]];
    const Vt& p1 = vt[best[1]];
    const Vt& p2 = vt[best[2]];
    if (!affineCoeff(p0, p1, p2, p0.uz, p1.uz, p2.uz, Auz, Buz)) return false;
    if (!affineCoeff(p0, p1, p2, p0.vz, p1.vz, p2.vz, Avz, Bvz)) return false;
    if (!affineCoeff(p0, p1, p2, p0.iz, p1.iz, p2.iz, Aiz, Biz)) return false;
    return true;
}

} // namespace

void Mc3dBridge::setTexture(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_FALSE);
    if (info.Length() < 4) return;
    int32_t id = 0, face = 0, ts = 0;
    JS_ToInt32(ctx, &id, info[0]);
    JS_ToInt32(ctx, &face, info[1]);
    JS_ToInt32(ctx, &ts, info[3]);
    size_t len = 0;
    uint8_t* buf = JS_GetArrayBuffer(ctx, &len, info[2]);
    if (!buf || face < 0 || face > 2 || ts <= 0 || len < (size_t)ts * ts * 4) return;
    std::vector<uint8_t> t((size_t)ts * ts * 4);
    memcpy(t.data(), buf, t.size());
    const uint32_t base = (uint32_t)(id * 4 + face);
    tex_[base] = std::move(t);
    texTs_ = ts;
    texLutDirty_ = true;
    // mip 链：2x2 盒式滤波逐级降采样（8/4/2/1；非 2 幂 ts 跳过）
    texMip_.erase(base * 8 + 1); texMip_.erase(base * 8 + 2);
    texMip_.erase(base * 8 + 3); texMip_.erase(base * 8 + 4);
    if ((ts & (ts - 1)) == 0 && ts >= 2) {
        const uint8_t* src = tex_[base].data();
        int cur = ts;
        for (int lvl = 1; cur > 1; lvl++) {
            const int nx = cur / 2;
            std::vector<uint8_t> m((size_t)nx * nx * 4);
            for (int y = 0; y < nx; y++) {
                for (int x = 0; x < nx; x++) {
                    const uint8_t* s0 = src + (((size_t)y * 2) * cur + x * 2) * 4;
                    const uint8_t* s1 = s0 + 4;
                    const uint8_t* s2 = src + (((size_t)y * 2 + 1) * cur + x * 2) * 4;
                    const uint8_t* s3 = s2 + 4;
                    uint8_t* d = &m[((size_t)y * nx + x) * 4];
                    d[0] = (uint8_t)((s0[0] + s1[0] + s2[0] + s3[0]) >> 2);
                    d[1] = (uint8_t)((s0[1] + s1[1] + s2[1] + s3[1]) >> 2);
                    d[2] = (uint8_t)((s0[2] + s1[2] + s2[2] + s3[2]) >> 2);
                    d[3] = (uint8_t)((s0[3] + s1[3] + s2[3] + s3[3]) >> 2);
                }
            }
            texMip_[base * 8 + lvl] = std::move(m);
            src = texMip_[base * 8 + lvl].data();
            cur = nx;
        }
    }
    info.GetReturnValue().Set(JS_TRUE);
}

void Mc3dBridge::setColor(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 5) return;
    int32_t id = 0, face = 0, r = 0, g = 0, b = 0;
    JS_ToInt32(ctx, &id, info[0]);
    JS_ToInt32(ctx, &face, info[1]);
    JS_ToInt32(ctx, &r, info[2]);
    JS_ToInt32(ctx, &g, info[3]);
    JS_ToInt32(ctx, &b, info[4]);
    col_[(uint32_t)(id * 4 + face)] =
        ((uint32_t)(r & 0xff) << 16) | ((uint32_t)(g & 0xff) << 8) | (uint32_t)(b & 0xff);
    texLutDirty_ = true;
}

void Mc3dBridge::clearTextures(JQUTIL_NS::JQFunctionInfo &info) {
    tex_.clear();
    texMip_.clear();
    col_.clear();
    texTs_ = 0;
    texLutDirty_ = true;
}

void Mc3dBridge::getVersion(JQUTIL_NS::JQFunctionInfo &info) {
    info.GetReturnValue().Set(JS_NewInt32(info.GetContext(), 4));
}

// 0.5.46 分段耗时探针：返回上一帧 renderFrame 各阶段毫秒数与计数（JS 侧记进 mc3d_stall）
void Mc3dBridge::stats(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue o = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, o, "setup", JS_NewInt32(ctx, stSetup_));
    JS_SetPropertyStr(ctx, o, "build", JS_NewInt32(ctx, stBuild_));
    JS_SetPropertyStr(ctx, o, "cull", JS_NewInt32(ctx, stCull_));
    JS_SetPropertyStr(ctx, o, "raster", JS_NewInt32(ctx, stRaster_));
    JS_SetPropertyStr(ctx, o, "overlay", JS_NewInt32(ctx, stOverlay_));
    JS_SetPropertyStr(ctx, o, "up", JS_NewInt32(ctx, stUp_));
    JS_SetPropertyStr(ctx, o, "ft", JS_NewInt64(ctx, stFaceTests_));
    JS_SetPropertyStr(ctx, o, "cs", JS_NewInt32(ctx, stChunksSeen_));
    JS_SetPropertyStr(ctx, o, "cb", JS_NewInt32(ctx, stChunksBuilt_));
    JS_SetPropertyStr(ctx, o, "vis", JS_NewInt32(ctx, stVis_));
    JS_SetPropertyStr(ctx, o, "wvis", JS_NewInt32(ctx, stWVis_));
    info.GetReturnValue().Set(o);
}

// 区块重建：16×16 全高列，扫一次世界数据收集露出面（邻居=空气）
// 界外语义：水平界外当实心（不画世界边缘裙边），顶上界外当空气（山顶可见），底部当实心
// key/面坐标一律绝对世界坐标：JS 滑窗搬家不再作废缓存（0.5.32）
bool Mc3dBridge::buildChunk(const uint8_t* world, int32_t ccx, int32_t ccz) {
    const int CH = 16;
    const uint64_t key = ((uint64_t)(uint32_t)ccx << 32) | (uint32_t)ccz;
    Chunk& ch = chunks_[key];
    ch.faces.clear();
    const int bx0 = ccx * CH, bz0 = ccz * CH;
    // 区块须完整落在窗口内（JS 保证窗口 ≥ 视距+2 区块）；窗外标记未建、不进预算
    if (bx0 < wx0_ || bz0 < wz0_ || bx0 + CH > wx0_ + cwW_ || bz0 + CH > wz0_ + cwD_) {
        ch.built = false;
        return false;
    }
    ch.built = true;
    // 只扫到本列（16×16）实际最高非空块：世界高 96 层但绝大多数区块上半是空气，
    // 逐层全扫白跑 6 倍循环。先找列内最高非空 y，作为循环上界。
    int topY = -1;
    for (int bz = bz0; bz < bz0 + CH; bz++) {
        const int gz = bz - wz0_;
        const size_t rowBase = (size_t)gz * cwW_ - wx0_;
        for (int bx = bx0; bx < bx0 + CH; bx++) {
            for (int by = cwH_ - 1; by > topY; by--) {
                if (world[(size_t)by * cwD_ * cwW_ + rowBase + bx]) { topY = by; break; }
            }
        }
    }
    if (topY < 0) return true;   // 整列空区块
    for (int by = 0; by <= topY; by++) {
        for (int bz = bz0; bz < bz0 + CH; bz++) {
            const int gz = bz - wz0_;
            const size_t rowBase = (size_t)by * cwD_ * cwW_ + (size_t)gz * cwW_ - wx0_;
            for (int bx = bx0; bx < bx0 + CH; bx++) {
                if (world[rowBase + bx] == 0) continue;
                const bool selfWater = (world[rowBase + bx] == 8);
                for (int d = 0; d < 6; d++) {
                    const int nx = bx + (int)FACE_N[d][0];
                    const int ny = by + (int)FACE_N[d][1];
                    const int nz = bz + (int)FACE_N[d][2];
                    uint8_t nb = 0;
                    if (ny >= cwH_) { /* 顶上=空气 */ }
                    else if (ny < 0) continue;
                    else if (nx < wx0_ || nx >= wx0_ + cwW_ || nz < wz0_ || nz >= wz0_ + cwD_) continue; // 窗外当实心
                    else nb = world[((size_t)ny * cwD_ + (nz - wz0_)) * cwW_ + (nx - wx0_)];
                    // 露面规则：水面对空气才画；固体面对空气或水都画（水下地形透过水面可见）
                    if (nb != 0 && !( !selfWater && nb == 8 )) continue;
                    CFace f;
                    f.bx = bx; f.by = by; f.bz = bz; f.d = (uint8_t)d; f.blk = world[rowBase + bx];
                    ch.faces.push_back(f);
                }
            }
        }
    }
    return true;
}

// 挖/放后失效所在区块（含边界相邻区块）
void Mc3dBridge::markDirty(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 2) return;
    int32_t x = 0, z = 0;
    JS_ToInt32(ctx, &x, info[0]);
    JS_ToInt32(ctx, &z, info[1]);
    if (!cwW_ || !cwD_) return;
    const int CH = 16;
    // 绝对块坐标 → 区块号必须向下取整（负坐标不能截断）
    const int c0x = floordiv(x - 1, CH), c1x = floordiv(x + 1, CH);
    const int c0z = floordiv(z - 1, CH), c1z = floordiv(z + 1, CH);
    // 不按窗口裁剪：JS 搬窗后先补写条带区块再渲染，此刻 wx0_ 还是上一帧的原点；
    // 裁剪会漏掉新进窗的区块，导致那片地形一直用旧缓存。窗外区块标脏无副作用
    // （buildChunk 在窗外直接返回 false，进窗时自然重建）。
    for (int cz = c0z; cz <= c1z; cz++) {
        for (int cx = c0x; cx <= c1x; cx++) {
            const uint64_t key = ((uint64_t)(uint32_t)cx << 32) | (uint32_t)cz;
            auto it = chunks_.find(key);
            if (it != chunks_.end()) it->second.built = false;
        }
    }
    info.GetReturnValue().Set(JS_TRUE);
}

void Mc3dBridge::renderFrame(JQUTIL_NS::JQFunctionInfo &info) {
    // 0.5.46 分段耗时探针：7 个 steady_clock 采样点，帧尾换算成毫秒存成员供 stats() 读
    const auto _t0 = std::chrono::steady_clock::now();
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) return;
    JSValueConst o = info[0];

    size_t worldLen = 0, outLen = 0, entityLen = 0, nameLen = 0;
    const uint8_t* world = OptBuf(ctx, o, "world", worldLen);
    uint8_t* out = OptBuf(ctx, o, "out", outLen);
    const float* entities = reinterpret_cast<const float*>(OptBuf(ctx, o, "entities", entityLen));
    float* namePos = reinterpret_cast<float*>(OptBuf(ctx, o, "namePos", nameLen));
    int np = OptInt(ctx, o, "playerCount", 0);
    int nd = OptInt(ctx, o, "dropCount", 0);
    int nc = OptInt(ctx, o, "crackCount", 0);
    int nm = OptInt(ctx, o, "mobCount", 0);
    const int uiDig = OptInt(ctx, o, "uiDig", 0); // 千分比，避免跨界浮点参数转换
    const int32_t WW = OptInt(ctx, o, "worldW", 0);
    const int32_t WH = OptInt(ctx, o, "worldH", 0);
    const int32_t WD = OptInt(ctx, o, "worldD", 0);
    const int32_t cx256 = OptInt(ctx, o, "cx", 0);
    const int32_t cy256 = OptInt(ctx, o, "cy", 0);
    const int32_t cz256 = OptInt(ctx, o, "cz", 0);
    const int32_t yawMr = OptInt(ctx, o, "yaw", 0);
    const int32_t pitchMr = OptInt(ctx, o, "pitch", 0);
    const int32_t W = OptInt(ctx, o, "outW", 0);
    const int32_t H = OptInt(ctx, o, "outH", 0);
    const int32_t skyR = OptInt(ctx, o, "skyR", 126);
    const int32_t skyG = OptInt(ctx, o, "skyG", 192);
    const int32_t skyB = OptInt(ctx, o, "skyB", 238);
    const int32_t fogS = OptInt(ctx, o, "fogS", 12000);   // 12 块
    const int32_t fogE = OptInt(ctx, o, "fogE", 20000);   // 20 块
    const int32_t bright = OptInt(ctx, o, "bright", 100); // 0..100
    const int32_t rdIn = OptInt(ctx, o, "rd", 20);
    const int32_t halfIn = OptInt(ctx, o, "half", 1); // 1=半分辨率渲染+2x放大（填充量/4）
    const int32_t fovIn = OptInt(ctx, o, "fov", 95);  // 水平 FOV（度）
    const int32_t aaIn = OptInt(ctx, o, "aa", 1);     // 轮廓抗锯齿开关
    const int32_t wx0In = OptInt(ctx, o, "wx0", 0);   // 窗口原点（无限世界滑窗）
    const int32_t wz0In = OptInt(ctx, o, "wz0", 0);

    // 内部渲染分辨率
    const int rw = halfIn ? (W + 1) / 2 : W;
    const int rh = halfIn ? (H + 1) / 2 : H;

    if (!world || !out || WW <= 0 || WH <= 0 || WD <= 0 || W <= 0 || H <= 0) return;
    if (worldLen < (size_t)WW * WH * WD) return;
    if (outLen < (size_t)W * H * 4) return;
    if (np < 0 || nd < 0 || nc < 0 || nm < 0 || np > 64 || nd > 128 || nc > 128 || nm > 64 ||
        !entities || entityLen < ((size_t)(np + nd) * 5 + (size_t)nc * 4 + (size_t)nm * 7) * sizeof(float)) {
        np = nd = nc = nm = 0; entities = nullptr;
    }
    if (namePos && nameLen < (size_t)np * 3 * sizeof(float)) namePos = nullptr;

    // 1) 天空填充 + 深度缓存清空（z-buffer：近=iz 大者赢，排序错误也不会互相覆盖=根治闪烁）
    //    渲染进内部半分辨率缓冲 cbuf，最后统一 2x 放大写 out
    // 与 Mc3dOverlay::rasterFace 同一约定：RGBA 画布写 0xAABBGGRR，
    // BGRA 画布写 0xAARRGGBB（否则笔端天空会以红蓝互换的暖橙色出现）。
    const uint32_t sky = overlayBgra_
        ? (0xff000000u | ((uint32_t)(skyR & 0xff) << 16) |
           ((uint32_t)(skyG & 0xff) << 8) | (uint32_t)(skyB & 0xff))
        : ((uint32_t)(skyR & 0xff) | ((uint32_t)(skyG & 0xff) << 8) |
           ((uint32_t)(skyB & 0xff) << 16) | 0xff000000u);
    static thread_local std::vector<float> zbuf;
    static thread_local std::vector<uint32_t> cbuf;
    // 几何轮廓掩码：面扫描线首尾像素=面与面/天空的接缝（锯齿只在这里产生）。
    // 纹理纹素之间的边界在面内部、永远不标记——AA 只碰轮廓，纹理像素角不糊
    static thread_local std::vector<uint8_t> mbuf;
    if ((int)zbuf.size() < rw * rh) zbuf.resize((size_t)rw * rh);
    if ((int)cbuf.size() < rw * rh) cbuf.resize((size_t)rw * rh);
    if ((int)mbuf.size() < rw * rh) mbuf.resize((size_t)rw * rh);
    {
        float* z = zbuf.data();
        uint32_t* c = cbuf.data();
        uint8_t* m = mbuf.data();
        const size_t n = (size_t)rw * rh;
        memset(m, 0, n);
        // 深度清零：float 0.0 的位模式全 0，memset 走 libc 向量化（原标量循环 11 万次/帧）
        memset(z, 0, n * sizeof(float));
        // 天空铺底：先填一个 uint32 再 memcpy，触发 SIMD 填充（原逐元素写 11 万次/帧）
        {
            const size_t CHN = 8192;   // 8K 像素块，留在 L1
            uint32_t blk[CHN];
            const size_t fill = n < CHN ? n : CHN;
            for (size_t i = 0; i < fill; i++) blk[i] = sky;
            size_t off = 0;
            while (off < n) {
                const size_t k = (n - off) < CHN ? (n - off) : CHN;
                memcpy(c + off, blk, k * sizeof(uint32_t));
                off += k;
            }
        }
    }

    // 2) 相机基向量
    const float camX = cx256 / 256.0f, camY = cy256 / 256.0f, camZ = cz256 / 256.0f;
    const float yaw = yawMr / 1000.0f, pitch = pitchMr / 1000.0f;
    const float syw = sinf(yaw), cyw = cosf(yaw);
    const float spt = sinf(pitch), cpt = cosf(pitch);
    const float fx = syw * cpt, fy = spt, fz = cyw * cpt;
    const float rx = cyw,  ry = 0,   rz = -syw;
    const float ux = -syw * spt, uy = cpt, uz = -cyw * spt;
    const float fovDeg = fovIn > 50 && fovIn < 130 ? (float)fovIn : 95.0f;
    const float focal = (rw * 0.5f) / tanf(fovDeg * 3.14159265f / 360.0f);
    const float cxh = rw * 0.5f, cyh = rh * 0.5f;
    // 面级视锥球预剔用的平面斜率：右/上平面 x=tanH*z、y=tanV*z，
    // 平面法线归一化系数 kH/kV（球-平面距离 = (|x|-tanH*z)/kH）
    const float tanH = cxh / focal, tanV = cyh / focal;
    const float kH = sqrtf(1.0f + tanH * tanH), kV = sqrtf(1.0f + tanV * tanV);

    // 3) 收集可见面：区块面缓存（16×16 全高列，挖/放才失效，每帧限量重建）
    //    水面单独一条：alpha 混合不写深度，必须远→近；不透明面 z-buffer 天然
    //    无序正确，不再整面排序（省掉每帧数千个 248B 面的排序搬运）。
    static thread_local std::vector<Face> faces;
    static thread_local std::vector<Face> wfaces;
    faces.clear();
    wfaces.clear();
    faces.reserve(8192);
    wfaces.reserve(512);

    const int rd = rdIn > 0 && rdIn < 96 ? rdIn : 20;
    int pcx = (int)floorf(camX), pcz = (int)floorf(camZ);

    const float fogDen = (float)(fogE - fogS);
    const int ts = texTs_ > 0 ? texTs_ : 16;

    // 纹理查找表（脏了才重建）：把 std::map 查找从事先逐面搬到每帧一次展开
    if (texLutDirty_) {
        texLut_.assign(256 * 4, TexSlot());
        for (auto& kv : tex_) {
            if (kv.first >= texLut_.size()) continue;
            texLut_[kv.first].tex = kv.second.data();
            texLut_[kv.first].tss[0] = ts;
        }
        for (int lv = 1; lv <= 4; lv++) {
            for (auto& kv : texMip_) {
                const uint32_t base = kv.first >> 3;      // key*8+lv → 原 key
                if ((kv.first & 7) != (uint32_t)lv) continue;
                if (base >= texLut_.size()) continue;
                texLut_[base].mips[lv] = kv.second.data();
                texLut_[base].tss[lv] = ts >> lv;
            }
        }
        for (auto& kv : col_) {
            if (kv.first < texLut_.size()) texLut_[kv.first].col = kv.second;
        }
        texLutDirty_ = false;
    }

    // world 指针变了（新游戏）→ 缓存整体作废
    if (world != cachedWorld_ || WW != cwW_ || WH != cwH_ || WD != cwD_) {
        chunks_.clear();
        cachedWorld_ = world; cwW_ = WW; cwH_ = WH; cwD_ = WD;
    }
    wx0_ = wx0In; wz0_ = wz0In;

    const auto _t1 = std::chrono::steady_clock::now();
    stFaceTests_ = 0; stChunksSeen_ = 0; stChunksBuilt_ = 0;

    // 重建预算：每帧最多 8 个区块、且最多花 5ms（首个画面远处地形逐帧长出，避免一帧卡死）
    // 绝对坐标缓存：滑窗搬家不再让全窗作废，这里只消化真正变脏/新进窗的区块
    const int CH = 16;
    const int c0x = floordiv(pcx - rd, CH), c1x = floordiv(pcx + rd, CH);
    const int c0z = floordiv(pcz - rd, CH), c1z = floordiv(pcz + rd, CH);
    const int wx0c = floordiv(wx0_, CH), wz0c = floordiv(wz0_, CH);
    const int wx1c = floordiv(wx0_ + cwW_, CH), wz1c = floordiv(wz0_ + cwD_, CH);
    int budget = 8;
    const auto bt0 = std::chrono::steady_clock::now();
    for (int cz = c0z; cz <= c1z && budget > 0; cz++) {
        for (int cx = c0x; cx <= c1x && budget > 0; cx++) {
            if (cx < wx0c || cx >= wx1c || cz < wz0c || cz >= wz1c) continue;
            // 圆形视距预筛（区块中心）
            const float dcx = (cx * CH + CH / 2) - camX, dcz = (cz * CH + CH / 2) - camZ;
            if (dcx * dcx + dcz * dcz > (float)((rd + CH) * (rd + CH))) continue;
            const uint64_t key = ((uint64_t)(uint32_t)cx << 32) | (uint32_t)cz;
            Chunk& ch = chunks_[key];
            if (!ch.built && buildChunk(world, cx, cz)) {
                budget--;
                stChunksBuilt_++;
                if (std::chrono::duration_cast<std::chrono::milliseconds>(
                        std::chrono::steady_clock::now() - bt0).count() >= 5) break;
            }
        }
    }
    // 绝对坐标缓存会随走动一直增长：超过阈值就丢掉远处区块（走回来再重建）
    if (chunks_.size() > 400) {
        const float keep = (float)(rd * 2 + 32);
        for (auto it = chunks_.begin(); it != chunks_.end();) {
            const int ccx = (int)(int32_t)(it->first >> 32), ccz = (int)(int32_t)(it->first & 0xffffffffu);
            const float dcx = (ccx * CH + CH / 2) - camX, dcz = (ccz * CH + CH / 2) - camZ;
            if (dcx * dcx + dcz * dcz > keep * keep) it = chunks_.erase(it);
            else ++it;
        }
    }

    // 水平视锥预筛阈值（FOV 95° 半角+边距；近距离直通）
    const auto _t2 = std::chrono::steady_clock::now();
    const float fLen = sqrtf(fx * fx + fz * fz);
    const float fnx = fx / (fLen > 1e-6f ? fLen : 1.0f), fnz = fz / (fLen > 1e-6f ? fLen : 1.0f);

    for (auto& kv : chunks_) {
        const Chunk& ch = kv.second;
        if (!ch.built || ch.faces.empty()) continue;
        const int cx = (int)(kv.first >> 32), cz = (int)(kv.first & 0xffffffffu);
        const float dcx = (cx * CH + CH / 2) - camX, dcz = (cz * CH + CH / 2) - camZ;
        const float dist2 = dcx * dcx + dcz * dcz;
        if (dist2 > (float)((rd + CH) * (rd + CH))) continue;
        if (dist2 > 24.0f * 24.0f) {
            const float inv = 1.0f / sqrtf(dist2);
            if (dcx * inv * fnx + dcz * inv * fnz < 0.25f) continue; // 视锥外（cos 门限）
        }
        // 该区块内逐面：背面剔除→变换→近平面裁剪→投影
        stChunksSeen_++;
        for (size_t fi2 = 0; fi2 < ch.faces.size(); fi2++) {
            stFaceTests_++;
            const CFace& cf = ch.faces[fi2];
            const int bx = cf.bx, by = cf.by, bz = cf.bz, d = cf.d;
            const uint8_t blk = cf.blk;
            // 背面剔除：面心指向相机才画
            const float ccx = bx + 0.5f + FACE_N[d][0] * 0.5f - camX;
            const float ccy = by + 0.5f + FACE_N[d][1] * 0.5f - camY;
            const float ccz = bz + 0.5f + FACE_N[d][2] * 0.5f - camZ;
            if (ccx * FACE_N[d][0] + ccy * FACE_N[d][1] + ccz * FACE_N[d][2] >= 0) continue;
            // 视锥球预剔：面心+半径 0.75（面半对角线 0.707+余量）对近平面及左右上下
            // 四平面做保守测试，球整个在外才丢（球-平面距离 > R 才剔除，不会误伤）。
            // 每面 ~9 次乘加，换掉 4 角变换+近裁剪+投影；实测常规视角少 75%，
            // 正对山坡（垂直 FOV 只有 36°）少 99%。
            {
                const float zc = ccx * fx + ccy * fy + ccz * fz;
                if (zc < NEAR - 0.75f) continue;
                const float xc = ccx * rx + ccy * ry + ccz * rz;
                const float yc = ccx * ux + ccy * uy + ccz * uz;
                if (fabsf(xc) - tanH * zc > 0.75f * kH) continue;
                if (fabsf(yc) - tanV * zc > 0.75f * kV) continue;
            }

                    // 4 角 → 相机系（水面下沉：水块上沿 1.0→0.85，岸边露滩线，不再是满块方水）
                    Vt cv[4];
                    bool allBehind = true;
                    const bool wtr = (blk == 8); // 8=水
                    for (int k = 0; k < 4; k++) {
                        float cy = FACE_CORNER[d][k][1];
                        if (wtr && cy > 0.5f) cy = 0.85f;
                        const float wx = bx + FACE_CORNER[d][k][0] - camX;
                        const float wy = by + cy - camY;
                        const float wz = bz + FACE_CORNER[d][k][2] - camZ;
                        Vt& q = cv[k];
                        q.x = wx * rx + wy * ry + wz * rz;
                        q.y = wx * ux + wy * uy + wz * uz;
                        q.z = wx * fx + wy * fy + wz * fz;
                        // UV 全幅 0..ts：旧 *(ts-1)=0..15 → 整面只铺 15 纹素，
                        // 水平剖面看块面 15×15 缺一行一列；采样端 (int)uu clamp 到 ts-1
                        q.u = FACE_CORNER[d][k][3] * ts;
                        q.v = FACE_CORNER[d][k][4] * ts;
                        if (q.z >= NEAR) allBehind = false;
                    }
                    if (allBehind) continue;

                    Face f;
                    f.bil = 0;
                    f.n = clipNear(cv, 4, f.vt);
                    if (f.n < 3) continue;
                    // 排序键=最远角深度（面心深度在相邻大面上会随视角翻转=闪烁；
                    // 最远角保证「完全在前」的面必后画，序稳定）
                    float dmax = f.vt[0].z;
                    for (int k = 1; k < f.n; k++) { if (f.vt[k].z > dmax) dmax = f.vt[k].z; }
                    f.depth = dmax;
                    f.shade = FACE_SHADE[d];
                    f.water = wtr ? 1 : 0;
                    f.bright = bright;
                    // 雾化（面心深度）
                    float fg = (f.depth * 1000.0f - fogS) / (fogDen > 1 ? fogDen : 1);
                    if (fg < 0) fg = 0; if (fg > 1) fg = 1;
                    f.fog = (int)(fg * 256.0f);
                    // 纹理/颜色 + LOD：按面距选 mip（近 16 → 22+ 块 8 → 34+ 块 4 →
                    // 44+ 块 1×1=整块一色；uv 仍按 16 记，采样时右移 fl 位）
                    const uint32_t key = (uint32_t)(blk * 4 + FACE_SLOT[d]);
                    f.fl = 0; f.tss = ts;
                    int wantLvl = 0;
                    if (f.depth > 44.0f) wantLvl = 4;
                    else if (f.depth > 34.0f) wantLvl = 2;
                    else if (f.depth > 22.0f) wantLvl = 1;
                    // 查预展开表（原为 std::map 红黑树，逐面 1~3 次查找）
                    const TexSlot* slot = key < texLut_.size() ? &texLut_[key] : nullptr;
                    if (slot && slot->tex) {
                        f.tex = slot->tex; f.col = 0;
                        if (wantLvl > 0 && slot->mips[wantLvl]) {
                            f.tex = slot->mips[wantLvl];
                            f.tss = slot->tss[wantLvl]; f.fl = (uint8_t)wantLvl;
                        }
                    } else {
                        f.tex = nullptr;
                        f.col = (slot && slot->col) ? slot->col : 0x888888u;
                    }
                    // 投影
                    // 可见性=面包围盒∩屏幕矩形（近平面裁剪已完成，投影顶点 z>=NEAR，
                    // 凸多边形四角都在同侧屏外就不可能盖住屏幕，无需 ±64px 余量——
                    // 那余量在半分辨率 140 高时等于 46% 屏高，普通视角也会放行大量空面）
                    float sminx = 1e30f, smaxx = -1e30f, sminy = 1e30f, smaxy = -1e30f;
                    for (int k = 0; k < f.n; k++) {
                        Vt& q = f.vt[k];
                        const float invz = 1.0f / q.z;
                        q.sx = cxh + focal * q.x * invz;
                        q.sy = cyh - focal * q.y * invz;
                        q.iz = invz;
                        q.uz = q.u * invz;
                        q.vz = q.v * invz;
                        if (q.sx < sminx) sminx = q.sx;
                        if (q.sx > smaxx) smaxx = q.sx;
                        if (q.sy < sminy) sminy = q.sy;
                        if (q.sy > smaxy) smaxy = q.sy;
                    }
                    if (smaxx < 0 || sminx > rw || smaxy < 0 || sminy > rh) continue;
                    // 双线性判定：屏幕上每纹素 <2px 时最近邻采样出纹素锯齿（放大态
                    // ≥2px/纹素仍走最近邻，保近处像素风锐利）
                    if (f.tex) {
                        const float foot = ((smaxx - sminx) + (smaxy - sminy)) / (2.0f * (float)f.tss);
                        if (foot < 2.0f) f.bil = 1;
                    }
                    if (wtr) {
                        if ((int)wfaces.size() < MAX_FACES) wfaces.push_back(f);
                    } else {
                        if ((int)faces.size() >= MAX_FACES) continue;
                        faces.push_back(f);
                    }
        }
    }

    // 4) 只对水面远→近排序（alpha 混合、不写深度）；不透明面靠 z-buffer
    const auto _t3 = std::chrono::steady_clock::now();
    stVis_ = (int)faces.size(); stWVis_ = (int)wfaces.size();
    std::sort(wfaces.begin(), wfaces.end(),
              [](const Face& a, const Face& b) { return a.depth > b.depth; });

    // 5) 扫描线填充：两遍——先不透明（写 zbuf），后水面（alpha 混合、只测不写）
    const uint8_t skr = (uint8_t)skyR, skg = (uint8_t)skyG, skb = (uint8_t)skyB;
    int drawn = 0;
    // 明暗+雾 LUT 缓存：明暗 6 档（FACE_SHADE 的 4 个值 + 兜底）×雾 33 桶。
    // 旧实现每面重建 3×256 表（2.6k 面 ≈ 2M 次乘除）；现每帧最多建几十张。
    struct Lut3 { uint8_t r[256], g[256], b[256]; };
    static thread_local Lut3 lutCache[6][33];
    static thread_local uint8_t lutBuilt[6][33];
    memset(lutBuilt, 0, sizeof(lutBuilt));
    for (int pass = 0; pass < 2; pass++) {
    const std::vector<Face>& list = pass ? wfaces : faces;
    for (size_t fi = 0; fi < list.size(); fi++) {
        const Face& f = list[fi];
        if ((f.water != 0) != (pass != 0)) continue;
        // y 范围
        float fymin = f.vt[0].sy, fymax = f.vt[0].sy;
        for (int k = 1; k < f.n; k++) {
            if (f.vt[k].sy < fymin) fymin = f.vt[k].sy;
            if (f.vt[k].sy > fymax) fymax = f.vt[k].sy;
        }
        int ymin = (int)ceilf(fymin - 0.5f); if (ymin < 0) ymin = 0;
        int ymax = (int)floorf(fymax - 0.5f); if (ymax >= rh) ymax = rh - 1;
        if (ymin > ymax) continue;

        // 透视校正：u/z、v/z、1/z 在屏幕空间线性，逐像素除回
        float Auz = 0, Buz = 0, Avz = 0, Bvz = 0, Aiz = 0, Biz = 0;
        const Vt* p0p = &f.vt[0];
        const bool hasTex = f.tex != nullptr;
        // iz 平面恒解（纯色面也要逐像素 z 测试）；解不动（近共线）整面跳过
        if (!solveAttrs(f.vt, f.n, p0p, Auz, Buz, Avz, Bvz, Aiz, Biz)) continue;
        const Vt& p0 = *p0p;
        const int shadeB = f.shade * f.bright / 100;   // 0..100
        const int fog = f.fog;                          // 0..256
        const int invFog = 256 - fog;
        const uint8_t cr = (f.col >> 16) & 0xff, cg = (f.col >> 8) & 0xff, cb = f.col & 0xff;
        // 明暗+雾 LUT：tex 路径每纹素 3 乘 3 除+雾混合 → 一次查表（纯色路径仍用预合成 pr/pg/pb）
        // 按「明暗档 × 雾桶」缓存：同一帧里同档面共用一张表；雾量化到 8/256
        // （±1.6% 混雾，暗角/水下都看不出）。旧实现每面重建 768 项 → 每帧约 2M 次
        // 乘除，是半分辨率填充之外最大的一块稳态开销。
        const uint8_t* lutR = nullptr;
        const uint8_t* lutG = nullptr;
        const uint8_t* lutB = nullptr;
        if (hasTex) {
            int si = (100 - f.shade) / 10;
            if (si < 0) si = 0; else if (si > 5) si = 5;
            int fq = (fog + 4) >> 3;
            if (fq > 32) fq = 32;
            Lut3& L = lutCache[si][fq];
            if (!lutBuilt[si][fq]) {
                lutBuilt[si][fq] = 1;
                const int fogQ = fq << 3;   // 0..256
                const int invQ = 256 - fogQ;
                for (int c = 0; c < 256; c++) {
                    int t = c * shadeB / 100;
                    if (fogQ) {
                        L.r[c] = (uint8_t)((t * invQ + skr * fogQ) >> 8);
                        L.g[c] = (uint8_t)((t * invQ + skg * fogQ) >> 8);
                        L.b[c] = (uint8_t)((t * invQ + skb * fogQ) >> 8);
                    } else {
                        L.r[c] = L.g[c] = L.b[c] = (uint8_t)t;
                    }
                }
            }
            lutR = L.r; lutG = L.g; lutB = L.b;
        }

        for (int y = ymin; y <= ymax; y++) {
            const float yc = y + 0.5f;
            // 求该扫描线与多边形各边交点的 x 最小/最大
            float xl = 1e30f, xr = -1e30f;
            for (int e = 0; e < f.n; e++) {
                const Vt& a = f.vt[e];
                const Vt& b = f.vt[(e + 1) % f.n];
                if ((a.sy <= yc && b.sy > yc) || (b.sy <= yc && a.sy > yc)) {
                    const float t = (yc - a.sy) / (b.sy - a.sy);
                    const float x = a.sx + (b.sx - a.sx) * t;
                    if (x < xl) xl = x;
                    if (x > xr) xr = x;
                }
            }
            if (xl > xr) continue;
            int ixl = (int)ceilf(xl - 0.5f); if (ixl < 0) ixl = 0;
            int ixr = (int)floorf(xr - 0.5f); if (ixr >= rw) ixr = rw - 1;
            if (ixl > ixr) continue;

            // 轮廓掩码：扫描线首尾各 2px（斜边台阶、竖直接缝都在这）
            {
                uint8_t* mrow = &mbuf[(size_t)y * rw];
                mrow[ixl] = 1; mrow[ixr] = 1;
                if (ixl + 1 < ixr) mrow[ixl + 1] = 1;
                if (ixr - 1 > ixl) mrow[ixr - 1] = 1;
            }
            uint32_t* dst = &cbuf[(size_t)y * rw + ixl];
            float* zrow = &zbuf[(size_t)y * rw + ixl];
            const float dx0 = ixl - p0.sx, dy0 = yc - p0.sy;
            float uz = p0.uz + Auz * dx0 + Buz * dy0;
            float vz = p0.vz + Avz * dx0 + Bvz * dy0;
            float iz = p0.iz + Aiz * dx0 + Biz * dy0;
            const float duz = Auz, dvz = Avz, diz = Aiz;
            // 纯色面雾色预合成
            int pr = cr * shadeB / 100, pg = cg * shadeB / 100, pb = cb * shadeB / 100;
            if (fog) {
                pr = (pr * invFog + skr * fog) >> 8;
                pg = (pg * invFog + skg * fog) >> 8;
                pb = (pb * invFog + skb * fog) >> 8;
            }
            // 纯色面同样按目标字节序写（col_ 是语义 RGB；纹理路径靠“存/取各翻一次”
            // 抵消，纯色没有那次交换）。
            const uint32_t pcol = overlayBgra_
                ? (0xff000000u | ((uint32_t)pr << 16) | ((uint32_t)pg << 8) | (uint32_t)pb)
                : (0xff000000u | ((uint32_t)pb << 16) | ((uint32_t)pg << 8) | (uint32_t)pr);
            // 透视校正 8px 分段：段端点各除一次 1/iz，段内 u/v 线性插值（Quake 式），
            // 每像素除法 → 每 8 像素 2 次
            int x = ixl;
            while (x <= ixr) {
                int seg = ixr - x + 1; if (seg > 8) seg = 8;
                const float u0f = uz / iz, v0f = vz / iz;
                const float uz1 = uz + duz * seg, vz1 = vz + dvz * seg, iz1 = iz + diz * seg;
                float u1f, v1f;
                if (iz1 > 1e-9f) { u1f = uz1 / iz1; v1f = vz1 / iz1; }
                else { u1f = u0f; v1f = v0f; }
                const float du = (u1f - u0f) / seg, dv = (v1f - v0f) / seg;
                float uu = u0f, vv = v0f;
                for (int i = 0; i < seg; i++) {
                    // z-buffer：近（iz 大）者赢；水面只测不写（半透明叠画）
                    if (iz > 1e-9f && iz > *zrow) {
                        // 深度在 alpha 测试之后再写：树叶等透明纹素不能占深度，
                        // 否则不透明面不再排序后，透明处会挖出天空洞。
                        if (hasTex) {
                            const int tss = f.tss;
                            int r0, g0, b0;
                            if (f.bil && tss >= 2) {
                                // 双线性：纹素重心对齐（-0.5），4 邻纹素两级插值
                                const float inv = (float)(1 << f.fl);
                                const float su = uu / inv - 0.5f, sv = vv / inv - 0.5f;
                                int iu = (int)su; float wu = su - iu;
                                int iv = (int)sv; float wv = sv - iv;
                                if (iu < 0) { iu = 0; wu = 0; } else if (iu > tss - 2) { iu = tss - 2; wu = 1; }
                                if (iv < 0) { iv = 0; wv = 0; } else if (iv > tss - 2) { iv = tss - 2; wv = 1; }
                                const int aw = (int)(wu * 256.0f), ah = (int)(wv * 256.0f);
                                const int bw = 256 - aw, bh = 256 - ah;
                                const uint8_t* s00 = f.tex + ((size_t)iv * tss + iu) * 4;
                                const uint8_t* s01 = s00 + 4;
                                const uint8_t* s10 = s00 + (size_t)tss * 4;
                                const uint8_t* s11 = s10 + 4;
                                #define MC3D_BL(ch) \
                                    ((((s00[ch] * bw + s01[ch] * aw) >> 8) * bh + \
                                      ((s10[ch] * bw + s11[ch] * aw) >> 8) * ah) >> 8)
                                r0 = MC3D_BL(0); g0 = MC3D_BL(1); b0 = MC3D_BL(2);
                                #undef MC3D_BL
                            } else {
                                int tu = ((int)uu) >> f.fl; if (tu < 0) tu = 0; else if (tu >= tss) tu = tss - 1;
                                int tv = ((int)vv) >> f.fl; if (tv < 0) tv = 0; else if (tv >= tss) tv = tss - 1;
                                const uint8_t* src = f.tex + ((size_t)tv * tss + tu) * 4;
                                r0 = src[0]; g0 = src[1]; b0 = src[2];
                                if (src[3] <= 128) goto nextPix;
                            }
                            if (!f.water) *zrow = iz;
                            {
                                // 纹理字节按 canvas 序：BGRA 时 r0=蓝字节、b0=红字节，
                                // 雾/明暗表按语义通道选（否则远处雾色红蓝互换）。
                                const uint32_t sc = overlayBgra_
                                    ? (0xff000000u | ((uint32_t)lutR[b0] << 16) |
                                       ((uint32_t)lutG[g0] << 8) | (uint32_t)lutB[r0])
                                    : (0xff000000u | ((uint32_t)lutB[b0] << 16) |
                                       ((uint32_t)lutG[g0] << 8) | (uint32_t)lutR[r0]);
                                if (f.water) {
                                    // alpha 混合 0.68（174/256）
                                    const uint32_t dc = *dst;
                                    *dst = 0xff000000u |
                                        ((((sc >> 16) & 0xff) * 174 + ((dc >> 16) & 0xff) * 82) >> 8 << 16) |
                                        ((((sc >> 8) & 0xff) * 174 + ((dc >> 8) & 0xff) * 82) >> 8 << 8) |
                                        (((sc & 0xff) * 174 + (dc & 0xff) * 82) >> 8);
                                } else *dst = sc;
                            }
                        } else {
                            if (!f.water) *zrow = iz;
                            if (f.water) {
                                const uint32_t dc = *dst;
                                *dst = 0xff000000u |
                                    ((((pcol >> 16) & 0xff) * 174 + ((dc >> 16) & 0xff) * 82) >> 8 << 16) |
                                    ((((pcol >> 8) & 0xff) * 174 + ((dc >> 8) & 0xff) * 82) >> 8 << 8) |
                                    (((pcol & 0xff) * 174 + (dc & 0xff) * 82) >> 8);
                            } else *dst = pcol;
                        }
                    }
                    nextPix:
                    dst++; zrow++;
                    uz += duz; vz += dvz; iz += diz;
                    uu += du; vv += dv;
                }
                x += seg;
            }
        }
        drawn++;
    }
    } // pass

    const auto _t4 = std::chrono::steady_clock::now();

    // 5b) 人物/掉落物/裂纹与地形共用同一 z-buffer；准星也在原生帧内完成。
    //     JS 不再逐面投影、DDA 遮挡或数百次 fillRect。
    {
        Mc3dOverlayEnv env;
        env.color = cbuf.data(); env.depth = zbuf.data(); env.names = namePos;
        env.w = rw; env.h = rh; env.outW = W; env.outH = H;
        env.camX = camX; env.camY = camY; env.camZ = camZ;
        env.fx = fx; env.fy = fy; env.fz = fz;
        env.rx = rx; env.ry = ry; env.rz = rz;
        env.ux = ux; env.uy = uy; env.uz = uz;
        env.focal = focal; env.cxh = cxh; env.cyh = cyh;
        env.bright = bright; env.fogS = fogS; env.fogE = fogE;
        env.skyR = skr; env.skyG = skg; env.skyB = skb;
        env.bgra = overlayBgra_;
        renderOverlay(entities, np, nd, nc, nm, uiDig / 1000.0f, env);
    }

    const auto _t5 = std::chrono::steady_clock::now();

    // 6) 内部缓冲 → out：half=2x 放大 + 轮廓 AA。只有掩码像素（面接缝/斜边
    //    台阶）按子像素方位 25% 混向邻面色——斜线得到中间色阶=平滑，直角棱
    //    只软 1/4 子像素，纹理内部零触碰（两次实测教训：邻域平均 FXAA 把
    //    棱角和纹理一起抹圆；Scale2X 对角规则误命中纹理纹素角）
    {
        const uint32_t* cb = cbuf.data();
        const uint8_t* mb = mbuf.data();
        uint32_t* op = reinterpret_cast<uint32_t*>(out);
        #define MC3D_MIX3(c, a, b) (0xff000000u | \
            (((((c >> 16) & 0xff) * 2 + ((a >> 16) & 0xff) + ((b >> 16) & 0xff)) >> 2) << 16) | \
            (((((c >> 8) & 0xff) * 2 + ((a >> 8) & 0xff) + ((b >> 8) & 0xff)) >> 2) << 8) | \
            ((((c & 0xff) * 2 + (a & 0xff) + (b & 0xff)) >> 2)))
        if (halfIn) {
            for (int y = 0; y < rh; y++) {
                const uint32_t* srow = cb + (size_t)y * rw;
                const uint8_t* mrow = mb + (size_t)y * rw;
                const uint32_t* up = y > 0 ? srow - rw : nullptr;
                const uint32_t* dn = y < rh - 1 ? srow + rw : nullptr;
                uint32_t* o0 = op + (size_t)(y * 2) * W;
                uint32_t* o1 = o0 + W;
                for (int x = 0; x < rw; x++) {
                    const uint32_t c = srow[x];
                    uint32_t tl = c, tr = c, bl = c, br = c;
                    if (mrow[x] && aaIn) {
                        const uint32_t L = x > 0 ? srow[x - 1] : c;
                        const uint32_t R = x < rw - 1 ? srow[x + 1] : c;
                        const uint32_t U = up ? up[x] : c;
                        const uint32_t D = dn ? dn[x] : c;
                        tl = MC3D_MIX3(c, U, L);
                        tr = MC3D_MIX3(c, U, R);
                        bl = MC3D_MIX3(c, D, L);
                        br = MC3D_MIX3(c, D, R);
                    }
                    o0[x * 2] = tl;     o0[x * 2 + 1] = tr;
                    o1[x * 2] = bl;     o1[x * 2 + 1] = br;
                }
            }
        } else {
            memcpy(op, cb, (size_t)W * H * 4);
        }
        #undef MC3D_MIX3
    }

    info.GetReturnValue().Set(JS_NewInt32(ctx, drawn));

    const auto _t6 = std::chrono::steady_clock::now();
    const auto _ms = [](std::chrono::steady_clock::time_point a,
                        std::chrono::steady_clock::time_point b) {
        return (int)std::chrono::duration_cast<std::chrono::milliseconds>(b - a).count();
    };
    stSetup_ = _ms(_t0, _t1); stBuild_ = _ms(_t1, _t2); stCull_ = _ms(_t2, _t3);
    stRaster_ = _ms(_t3, _t4); stOverlay_ = _ms(_t4, _t5); stUp_ = _ms(_t5, _t6);
}

#include "Mc3dOverlay.inc"

JSValue Mc3dBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Mc3d");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new Mc3dBridge();
    });
    tpl->SetProtoMethod("setTexture", &Mc3dBridge::setTexture);
    tpl->SetProtoMethod("setColor", &Mc3dBridge::setColor);
    tpl->SetProtoMethod("clearTextures", &Mc3dBridge::clearTextures);
    tpl->SetProtoMethod("setSkin", &Mc3dBridge::setSkin);
    tpl->SetProtoMethod("setMobSkins", &Mc3dBridge::setMobSkins);
    tpl->SetProtoMethod("setCracks", &Mc3dBridge::setCracks);
    tpl->SetProtoMethod("renderFrame", &Mc3dBridge::renderFrame);
    tpl->SetProtoMethod("markDirty", &Mc3dBridge::markDirty);
    tpl->SetProtoMethod("getVersion", &Mc3dBridge::getVersion);
    tpl->SetProtoMethod("stats", &Mc3dBridge::stats);   // 0.5.46 分段耗时探针
    return tpl->CallConstructor();
}

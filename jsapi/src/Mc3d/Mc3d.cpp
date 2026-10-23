#include "Mc3d.h"

#include <string.h>
#include <stdlib.h>
#include <math.h>
#include <algorithm>

namespace {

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
    uint32_t col;        // 0xRRGGBB
    int shade;           // 0..100 面方向明暗
    int fog;             // 0..256 雾化系数（8.8 定点）
    int bright;          // 0..100 全局亮度
};

const float NEAR = 0.08f;
const int MAX_FACES = 8192;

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
    tex_[(uint32_t)(id * 4 + face)] = std::move(t);
    texTs_ = ts;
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
}

void Mc3dBridge::clearTextures(JQUTIL_NS::JQFunctionInfo &info) {
    tex_.clear();
    col_.clear();
    texTs_ = 0;
}

void Mc3dBridge::getVersion(JQUTIL_NS::JQFunctionInfo &info) {
    info.GetReturnValue().Set(JS_NewInt32(info.GetContext(), 1));
}

void Mc3dBridge::renderFrame(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) return;
    JSValueConst o = info[0];

    size_t worldLen = 0, outLen = 0;
    const uint8_t* world = OptBuf(ctx, o, "world", worldLen);
    uint8_t* out = OptBuf(ctx, o, "out", outLen);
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

    if (!world || !out || WW <= 0 || WH <= 0 || WD <= 0 || W <= 0 || H <= 0) return;
    if (worldLen < (size_t)WW * WH * WD) return;
    if (outLen < (size_t)W * H * 4) return;

    // 1) 天空填充 + 深度缓存清空（z-buffer：近=iz 大者赢，排序错误也不会互相覆盖=根治闪烁）
    const uint32_t sky = (uint32_t)(skyR & 0xff) | ((uint32_t)(skyG & 0xff) << 8) |
                         ((uint32_t)(skyB & 0xff) << 16) | 0xff000000u;
    static thread_local std::vector<float> zbuf;
    if ((int)zbuf.size() < W * H) zbuf.resize((size_t)W * H);
    std::fill(zbuf.begin(), zbuf.begin() + (size_t)W * H, 0.0f);
    {
        uint32_t* p = reinterpret_cast<uint32_t*>(out);
        const size_t n = (size_t)W * H;
        for (size_t i = 0; i < n; i++) p[i] = sky;
    }

    // 2) 相机基向量
    const float camX = cx256 / 256.0f, camY = cy256 / 256.0f, camZ = cz256 / 256.0f;
    const float yaw = yawMr / 1000.0f, pitch = pitchMr / 1000.0f;
    const float syw = sinf(yaw), cyw = cosf(yaw);
    const float spt = sinf(pitch), cpt = cosf(pitch);
    const float fx = syw * cpt, fy = spt, fz = cyw * cpt;
    const float rx = cyw,  ry = 0,   rz = -syw;
    const float ux = -syw * spt, uy = cpt, uz = -cyw * spt;
    const float focal = (W * 0.5f) / tanf(75.0f * 3.14159265f / 360.0f);
    const float cxh = W * 0.5f, cyh = H * 0.5f;

    // 3) 收集可见面
    static thread_local std::vector<Face> faces;
    faces.clear();
    faces.reserve(4096);

    const int rd = rdIn > 0 && rdIn < 64 ? rdIn : 20;
    int pcx = (int)floorf(camX), pcy = (int)floorf(camY), pcz = (int)floorf(camZ);
    int x0 = pcx - rd; if (x0 < 0) x0 = 0;
    int x1 = pcx + rd; if (x1 >= WW) x1 = WW - 1;
    int y0 = pcy - rd; if (y0 < 0) y0 = 0;
    int y1 = pcy + rd; if (y1 >= WH) y1 = WH - 1;
    int z0 = pcz - rd; if (z0 < 0) z0 = 0;
    int z1 = pcz + rd; if (z1 >= WD) z1 = WD - 1;

    const float fogDen = (float)(fogE - fogS);
    const int ts = texTs_ > 0 ? texTs_ : 16;

    for (int by = y0; by <= y1; by++) {
        for (int bz = z0; bz <= z1; bz++) {
            const size_t rowBase = ((size_t)by * WD + bz) * WW;
            for (int bx = x0; bx <= x1; bx++) {
                const uint8_t blk = world[rowBase + bx];
                if (blk == 0) continue;

                for (int d = 0; d < 6; d++) {
                    // 邻居必须空（露出面）
                    const int nx = bx + (int)FACE_N[d][0];
                    const int ny = by + (int)FACE_N[d][1];
                    const int nz = bz + (int)FACE_N[d][2];
                    if (nx >= 0 && nx < WW && ny >= 0 && ny < WH && nz >= 0 && nz < WD) {
                        if (world[((size_t)ny * WD + nz) * WW + nx] != 0) continue;
                    }
                    // 背面剔除：面心指向相机才画
                    const float ccx = bx + 0.5f + FACE_N[d][0] * 0.5f - camX;
                    const float ccy = by + 0.5f + FACE_N[d][1] * 0.5f - camY;
                    const float ccz = bz + 0.5f + FACE_N[d][2] * 0.5f - camZ;
                    if (ccx * FACE_N[d][0] + ccy * FACE_N[d][1] + ccz * FACE_N[d][2] >= 0) continue;

                    // 4 角 → 相机系
                    Vt cv[4];
                    bool allBehind = true;
                    for (int k = 0; k < 4; k++) {
                        const float wx = bx + FACE_CORNER[d][k][0] - camX;
                        const float wy = by + FACE_CORNER[d][k][1] - camY;
                        const float wz = bz + FACE_CORNER[d][k][2] - camZ;
                        Vt& q = cv[k];
                        q.x = wx * rx + wy * ry + wz * rz;
                        q.y = wx * ux + wy * uy + wz * uz;
                        q.z = wx * fx + wy * fy + wz * fz;
                        q.u = FACE_CORNER[d][k][3] * (ts - 1);
                        q.v = FACE_CORNER[d][k][4] * (ts - 1);
                        if (q.z >= NEAR) allBehind = false;
                    }
                    if (allBehind) continue;

                    Face f;
                    f.n = clipNear(cv, 4, f.vt);
                    if (f.n < 3) continue;
                    // 排序键=最远角深度（面心深度在相邻大面上会随视角翻转=闪烁；
                    // 最远角保证「完全在前」的面必后画，序稳定）
                    float dmax = f.vt[0].z;
                    for (int k = 1; k < f.n; k++) { if (f.vt[k].z > dmax) dmax = f.vt[k].z; }
                    f.depth = dmax;
                    f.shade = FACE_SHADE[d];
                    f.bright = bright;
                    // 雾化（面心深度）
                    float fg = (f.depth * 1000.0f - fogS) / (fogDen > 1 ? fogDen : 1);
                    if (fg < 0) fg = 0; if (fg > 1) fg = 1;
                    f.fog = (int)(fg * 256.0f);
                    // 纹理/颜色
                    const uint32_t key = (uint32_t)(blk * 4 + FACE_SLOT[d]);
                    auto tit = tex_.find(key);
                    if (tit != tex_.end()) { f.tex = tit->second.data(); f.col = 0; }
                    else {
                        f.tex = nullptr;
                        auto cit = col_.find(key);
                        f.col = cit != col_.end() ? cit->second : 0x888888u;
                    }
                    // 投影
                    // 可见性=面包围盒∩屏幕矩形（旧逻辑只看顶点是否入±64px窗口：
                    // 正对方块占满整屏时四角全在屏外→整面被误丢，转侧才"突然"出现）
                    float sminx = 1e30f, smaxx = -1e30f, sminy = 1e30f, smaxy = -1e30f;
                    for (int k = 0; k < f.n; k++) {
                        Vt& q = f.vt[k];
                        q.sx = cxh + focal * q.x / q.z;
                        q.sy = cyh - focal * q.y / q.z;
                        const float invz = 1.0f / q.z;
                        q.iz = invz;
                        q.uz = q.u * invz;
                        q.vz = q.v * invz;
                        if (q.sx < sminx) sminx = q.sx;
                        if (q.sx > smaxx) smaxx = q.sx;
                        if (q.sy < sminy) sminy = q.sy;
                        if (q.sy > smaxy) smaxy = q.sy;
                    }
                    if (smaxx < -64 || sminx > W + 64 || smaxy < -64 || sminy > H + 64) continue;
                    if ((int)faces.size() >= MAX_FACES) continue;
                    faces.push_back(f);
                }
            }
        }
    }

    // 4) 远→近排序（画家算法）
    std::sort(faces.begin(), faces.end(),
              [](const Face& a, const Face& b) { return a.depth > b.depth; });

    // 5) 扫描线填充
    const uint8_t skr = (uint8_t)skyR, skg = (uint8_t)skyG, skb = (uint8_t)skyB;
    int drawn = 0;
    for (size_t fi = 0; fi < faces.size(); fi++) {
        const Face& f = faces[fi];
        // y 范围
        float fymin = f.vt[0].sy, fymax = f.vt[0].sy;
        for (int k = 1; k < f.n; k++) {
            if (f.vt[k].sy < fymin) fymin = f.vt[k].sy;
            if (f.vt[k].sy > fymax) fymax = f.vt[k].sy;
        }
        int ymin = (int)ceilf(fymin - 0.5f); if (ymin < 0) ymin = 0;
        int ymax = (int)floorf(fymax - 0.5f); if (ymax >= H) ymax = H - 1;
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
            int ixr = (int)floorf(xr - 0.5f); if (ixr >= W) ixr = W - 1;
            if (ixl > ixr) continue;

            uint8_t* dst = out + ((size_t)y * W + ixl) * 4;
            float* zrow = &zbuf[(size_t)y * W + ixl];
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
            for (int x = ixl; x <= ixr; x++) {
                // z-buffer：近（iz 大）者赢，先测后写
                if (iz > 1e-9f && iz > *zrow) {
                    *zrow = iz;
                    if (hasTex) {
                        const float z = 1.0f / iz;
                        int tu = (int)(uz * z); if (tu < 0) tu = 0; else if (tu >= ts) tu = ts - 1;
                        int tv = (int)(vz * z); if (tv < 0) tv = 0; else if (tv >= ts) tv = ts - 1;
                        const uint8_t* src = f.tex + ((size_t)tv * ts + tu) * 4;
                        if (src[3] > 128) {
                            int tr = src[0] * shadeB / 100;
                            int tg = src[1] * shadeB / 100;
                            int tb = src[2] * shadeB / 100;
                            if (fog) {
                                tr = (tr * invFog + skr * fog) >> 8;
                                tg = (tg * invFog + skg * fog) >> 8;
                                tb = (tb * invFog + skb * fog) >> 8;
                            }
                            dst[0] = (uint8_t)tr; dst[1] = (uint8_t)tg; dst[2] = (uint8_t)tb; dst[3] = 255;
                        }
                    } else {
                        dst[0] = (uint8_t)pr; dst[1] = (uint8_t)pg; dst[2] = (uint8_t)pb; dst[3] = 255;
                    }
                }
                dst += 4; zrow++;
                uz += duz; vz += dvz; iz += diz;
            }
        }
        drawn++;
    }

    info.GetReturnValue().Set(JS_NewInt32(ctx, drawn));
}

JSValue Mc3dBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Mc3d");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new Mc3dBridge();
    });
    tpl->SetProtoMethod("setTexture", &Mc3dBridge::setTexture);
    tpl->SetProtoMethod("setColor", &Mc3dBridge::setColor);
    tpl->SetProtoMethod("clearTextures", &Mc3dBridge::clearTextures);
    tpl->SetProtoMethod("renderFrame", &Mc3dBridge::renderFrame);
    tpl->SetProtoMethod("getVersion", &Mc3dBridge::getVersion);
    return tpl->CallConstructor();
}

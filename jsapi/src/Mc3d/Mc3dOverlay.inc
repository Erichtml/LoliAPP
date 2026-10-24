// Mc3d 3D 覆盖层：人物/掉落物/裂纹/屏幕准星。
// 由 Mc3d.cpp 末尾包含，复用同文件的 Vt/clipNear/solveAttrs；不是独立编译单元。
// JS 每帧只送实体浮点流，投影、遮挡、纹理采样、光栅化全部在这里完成。
#include <cmath>
#include <cstdio>

namespace mc3d_overlay {

// 与旧 JS 覆盖层相同的六面顺序：+Y -Y +Z -Z +X -X。
const float Q[6][4][3] = {
    {{0,1,0},{1,1,0},{1,1,1},{0,1,1}},
    {{0,0,0},{1,0,0},{1,0,1},{0,0,1}},
    {{0,0,1},{1,0,1},{1,1,1},{0,1,1}},
    {{0,0,0},{1,0,0},{1,1,0},{0,1,0}},
    {{1,0,0},{1,0,1},{1,1,1},{1,1,0}},
    {{0,0,0},{0,0,1},{0,1,1},{0,1,0}}
};
const float N[6][3] = {{0,1,0},{0,-1,0},{0,0,1},{0,0,-1},{1,0,0},{-1,0,0}};
const int DROP_SHADE[6] = {100,55,86,78,72,66};
const int PLAYER_SHADE[6] = {100,45,80,80,62,62};
const char* ROLE[6] = {"top","bottom","front","back","px","nx"};

// 生物材质查找：键="<type>_<part>_<role>"，由 JS setMobSkins 一次性上传。
// 查不到返回 nullptr，调用方退回纯色（旧宿主/漏传时不至于隐形）。
const Mc3dSkinTex* mobTex(const Mc3dOverlayEnv& e, int type, const char* part, int fi) {
    if (!e.mobSkins) return nullptr;
    char key[40];
    snprintf(key, sizeof(key), "%d_%s_%s", type, part, ROLE[fi]);
    auto it = e.mobSkins->find(key);
    return it == e.mobSkins->end() ? nullptr : &it->second;
}

struct Transform {
    float ox, oy, oz, sy, cy;
    const float* pivot; // nullptr=不摆动
    float angle;        // 绕 X（前后摆腿）
    float roll;         // 绕 Z（左右张开，蜘蛛腿下斜用）
};

Vt cameraPoint(float wx, float wy, float wz, float u, float v, const Mc3dOverlayEnv& e) {
    const float x = wx - e.camX, y = wy - e.camY, z = wz - e.camZ;
    Vt q;
    q.x = x * e.rx + y * e.ry + z * e.rz;
    q.y = x * e.ux + y * e.uy + z * e.uz;
    q.z = x * e.fx + y * e.fy + z * e.fz;
    q.u = u; q.v = v;
    q.sx = q.sy = q.iz = q.uz = q.vz = 0;
    return q;
}

// 单个凸面：近平面裁剪→透视校正纹理→逐像素 z-test。透明像素不写深度。
void rasterFace(const Vt* input, const uint8_t* tex, int tw, int th,
                uint32_t col, int shade, int alpha, bool writeDepth,
                Mc3dOverlayEnv& e, float hurt = 0) {
    Vt vt[5];
    const int n = clipNear(input, 4, vt);
    if (n < 3) return;
    float depth = 0;
    float minx = 1e30f, maxx = -1e30f, miny = 1e30f, maxy = -1e30f;
    for (int i = 0; i < n; i++) {
        Vt& q = vt[i];
        q.sx = e.cxh + e.focal * q.x / q.z;
        q.sy = e.cyh - e.focal * q.y / q.z;
        q.iz = 1.0f / q.z; q.uz = q.u * q.iz; q.vz = q.v * q.iz;
        depth += q.z;
        if (q.sx < minx) minx = q.sx;
        if (q.sx > maxx) maxx = q.sx;
        if (q.sy < miny) miny = q.sy;
        if (q.sy > maxy) maxy = q.sy;
    }
    if (maxx < 0 || minx >= e.w || maxy < 0 || miny >= e.h) return;
    depth /= n;
    float Auz, Buz, Avz, Bvz, Aiz, Biz;
    const Vt* p0p;
    if (!solveAttrs(vt, n, p0p, Auz, Buz, Avz, Bvz, Aiz, Biz)) return;
    const Vt& p0 = *p0p;
    int fog = (int)((depth * 1000.0f - e.fogS) / (float)(e.fogE - e.fogS > 1 ? e.fogE - e.fogS : 1) * 256.0f);
    if (fog < 0) fog = 0;
    if (fog > 256) fog = 256;
    const int invFog = 256 - fog;
    const int shadeB = shade * e.bright / 100;
    int ymin = (int)ceilf(miny - 0.5f); if (ymin < 0) ymin = 0;
    int ymax = (int)floorf(maxy - 0.5f); if (ymax >= e.h) ymax = e.h - 1;
    for (int y = ymin; y <= ymax; y++) {
        const float yc = y + 0.5f;
        float xl = 1e30f, xr = -1e30f;
        for (int k = 0; k < n; k++) {
            const Vt& a = vt[k]; const Vt& b = vt[(k + 1) % n];
            if ((a.sy <= yc && b.sy > yc) || (b.sy <= yc && a.sy > yc)) {
                const float t = (yc - a.sy) / (b.sy - a.sy);
                const float x = a.sx + (b.sx - a.sx) * t;
                if (x < xl) xl = x;
                if (x > xr) xr = x;
            }
        }
        if (xl > xr) continue;
        int x0 = (int)ceilf(xl - 0.5f); if (x0 < 0) x0 = 0;
        int x1 = (int)floorf(xr - 0.5f); if (x1 >= e.w) x1 = e.w - 1;
        float uz = p0.uz + Auz * (x0 - p0.sx) + Buz * (yc - p0.sy);
        float vz = p0.vz + Avz * (x0 - p0.sx) + Bvz * (yc - p0.sy);
        float iz = p0.iz + Aiz * (x0 - p0.sx) + Biz * (yc - p0.sy);
        for (int x = x0; x <= x1; x++) {
            const size_t pi = (size_t)y * e.w + x;
            if (iz > 1e-9f && iz > e.depth[pi]) {
                int r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255, a = alpha;
                if (tex) {
                    const float uu = uz / iz, vv = vz / iz;
                    int tu = (int)uu, tv = (int)vv;
                    if (tu < 0) tu = 0; else if (tu >= tw) tu = tw - 1;
                    if (tv < 0) tv = 0; else if (tv >= th) tv = th - 1;
                    const uint8_t* s = tex + ((size_t)tv * tw + tu) * 4;
                    r = s[0]; g = s[1]; b = s[2]; a = a * s[3] / 255;
                    // 纹理由 setTexture/setSkin/setMobSkins 按 canvas 字节序存；
                    // 先还原成语义 R/G/B，让受击闪红、雾色按正确通道混合，
                    // 写出时再按目标字节序翻回（见下方 pack）。
                    if (e.bgra) { const int t = r; r = b; b = t; }
                }
                if (a > 0) {
                    // 生物受击闪红：在明暗/雾之前按比例向 (255,70,70) 插值。
                    if (hurt > 0.01f) {
                        const float k = hurt > 1 ? 1.0f : hurt;
                        r = (int)(r + (255 - r) * k);
                        g = (int)(g + (70 - g) * k);
                        b = (int)(b + (70 - b) * k);
                    }
                    r = r * shadeB / 100; g = g * shadeB / 100; b = b * shadeB / 100;
                    if (fog) {
                        r = (r * invFog + e.skyR * fog) >> 8;
                        g = (g * invFog + e.skyG * fog) >> 8;
                        b = (b * invFog + e.skyB * fog) >> 8;
                    }
                    uint32_t& dst = e.color[pi];
                    // 写出按 canvas 字节序：BGRA 画布的内存字是 0xAARRGGBB，
                    // RGBA 画布是 0xAABBGGRR。纯色也没有上游交换，必须在这里翻。
                    if (a >= 255) {
                        dst = e.bgra
                            ? (0xff000000u | ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b)
                            : (0xff000000u | ((uint32_t)b << 16) | ((uint32_t)g << 8) | (uint32_t)r);
                    } else {
                        const uint32_t dc = dst;
                        const int dr = e.bgra ? (int)((dc >> 16) & 255) : (int)(dc & 255);
                        const int dg = (int)((dc >> 8) & 255);
                        const int db = e.bgra ? (int)(dc & 255) : (int)((dc >> 16) & 255);
                        const uint32_t nr = ((uint32_t)r * a + (uint32_t)dr * (255 - a)) / 255;
                        const uint32_t ng = ((uint32_t)g * a + (uint32_t)dg * (255 - a)) / 255;
                        const uint32_t nb = ((uint32_t)b * a + (uint32_t)db * (255 - a)) / 255;
                        dst = e.bgra
                            ? (0xff000000u | (nr << 16) | (ng << 8) | nb)
                            : (0xff000000u | (nb << 16) | (ng << 8) | nr);
                    }
                    if (writeDepth && a >= 128) e.depth[pi] = iz;
                }
            }
            uz += Auz; vz += Avz; iz += Aiz;
        }
    }
}

void boxFace(const float b[6], int fi, const Transform& tr,
             const uint8_t* tex, int tw, int th, uint32_t col,
             int shade, int alpha, bool writeDepth, bool flipV, float outset,
             Mc3dOverlayEnv& e, float hurt = 0, bool noCull = false) {
    const float sx = b[3] - b[0], sy = b[4] - b[1], sz = b[5] - b[2];
    Vt cv[4];
    float cx = 0, cy = 0, cz = 0;
    float n[3] = {N[fi][0], N[fi][1], N[fi][2]};
    if (tr.pivot && tr.roll != 0) {
        const float cr = cosf(tr.roll), sr = sinf(tr.roll);
        const float nx0 = n[0], ny0 = n[1];
        n[0] = nx0 * cr - ny0 * sr; n[1] = nx0 * sr + ny0 * cr;
    }
    if (tr.pivot && tr.angle != 0) {
        const float ca = cosf(tr.angle), sa = sinf(tr.angle);
        const float ny = n[1], nz = n[2];
        n[1] = ny * ca - nz * sa; n[2] = ny * sa + nz * ca;
    }
    const float nx = n[0] * tr.cy + n[2] * tr.sy;
    const float nz = -n[0] * tr.sy + n[2] * tr.cy;
    for (int k = 0; k < 4; k++) {
        float p[3] = {
            b[0] + Q[fi][k][0] * sx,
            b[1] + Q[fi][k][1] * sy,
            b[2] + Q[fi][k][2] * sz
        };
        // UV 约定：顶/底 u=x,v=z；侧面 v 向下（v=0 顶边、v=th 底边）。
        // flipV 只作用于侧面，用于把「第 0 行=底部」的烘焙皮肤翻正；
        // canvas 来源的掉落物/裂纹保持不翻（第 0 行=顶部）。
        float u, v;
        if (fi < 2) { u = Q[fi][k][0] * tw; v = Q[fi][k][2] * th; }
        else if (fi < 4) { u = Q[fi][k][0] * tw; v = (1.0f - Q[fi][k][1]) * th; }
        else { u = Q[fi][k][2] * tw; v = (1.0f - Q[fi][k][1]) * th; }
        if (flipV && fi >= 2) v = th - v;
        if (tr.pivot && tr.roll != 0) {
            const float dx = p[0] - tr.pivot[0], dy = p[1] - tr.pivot[1];
            const float cr = cosf(tr.roll), sr = sinf(tr.roll);
            p[0] = tr.pivot[0] + dx * cr - dy * sr;
            p[1] = tr.pivot[1] + dx * sr + dy * cr;
        }
        if (tr.pivot && tr.angle != 0) {
            const float dy = p[1] - tr.pivot[1], dz = p[2] - tr.pivot[2];
            const float ca = cosf(tr.angle), sa = sinf(tr.angle);
            p[1] = tr.pivot[1] + dy * ca - dz * sa;
            p[2] = tr.pivot[2] + dy * sa + dz * ca;
        }
        const float wx = tr.ox + p[0] * tr.cy + p[2] * tr.sy;
        const float wy = tr.oy + p[1] + n[1] * outset;
        const float wz = tr.oz - p[0] * tr.sy + p[2] * tr.cy + nz * outset;
        cv[k] = cameraPoint(wx + nx * outset, wy, wz, u, v, e);
        cx += wx + nx * outset; cy += wy; cz += wz;
    }
    cx *= 0.25f; cy *= 0.25f; cz *= 0.25f;
    // 原版生物用 entityCutoutNoCull（双面）：鸡腿只有 1px 侧面纹理，
    // 背面被剔掉就整条腿消失，必须允许背面透出（noCull）。
    if (!noCull && nx * (cx - e.camX) + n[1] * (cy - e.camY) + nz * (cz - e.camZ) >= 0) return;
    rasterFace(cv, tex, tw, th, col, shade, alpha, writeDepth, e, hurt);
}

void rect(Mc3dOverlayEnv& e, float x, float y, float w, float h, uint32_t rgb, int alpha = 255) {
    const float sx = (float)e.w / e.outW, sy = (float)e.h / e.outH;
    int x0 = (int)floorf(x * sx), x1 = (int)ceilf((x + w) * sx);
    int y0 = (int)floorf(y * sy), y1 = (int)ceilf((y + h) * sy);
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > e.w) x1 = e.w;
    if (y1 > e.h) y1 = e.h;
    const int r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    for (int yy = y0; yy < y1; yy++) for (int xx = x0; xx < x1; xx++) {
        uint32_t& d = e.color[(size_t)yy * e.w + xx];
        if (alpha >= 255) d = 0xff000000u | rgb;
        else d = 0xff000000u |
            (((uint32_t)r * alpha + ((d >> 16) & 255) * (255 - alpha)) / 255 << 16) |
            (((uint32_t)g * alpha + ((d >> 8) & 255) * (255 - alpha)) / 255 << 8) |
            (((uint32_t)b * alpha + (d & 255) * (255 - alpha)) / 255);
    }
}

std::vector<uint8_t> itemTexture(int id, uint32_t fallback, bool bgra) {
    std::vector<uint8_t> t(16 * 16 * 4);
    for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) {
        uint32_t c = fallback; int a = 255;
        if (id == 91) {
            const float dx = (x - 7.5f) / 6.6f, dy = (y - 8.5f) / 5.6f, d = dx * dx + dy * dy;
            if (d > 1) a = 0;
            else if (d > 0.74f) c = 0x141414;
            else if (x + y < 11) c = 0x555555;
            else c = (x > 8 && y > 8) ? 0x1c1c1c : 0x2b2b2b;
        } else if (id == 92) {
            if (x >= 7 && x <= 8 && y <= 3) c = 0x5c4326;
            else if (x >= 9 && x <= 12 && y >= 1 && y <= 3) c = 0x3f8a2b;
            else {
                const float dx = (x - 7.5f) / 6.2f, dy = (y - 9) / 5.6f;
                if (dx * dx + dy * dy > 1) a = 0;
                else if (x < 6 && y < 8) c = 0xef6a6a;
                else c = (x > 9 || y > 11) ? 0xa32020 : 0xd43a3a;
            }
        }
        uint8_t* p = &t[((size_t)y * 16 + x) * 4];
        p[0] = bgra ? (c & 255) : ((c >> 16) & 255);
        p[1] = (c >> 8) & 255;
        p[2] = bgra ? ((c >> 16) & 255) : (c & 255);
        p[3] = (uint8_t)a;
    }
    return t;
}

// 生物：纯色方块模型（无贴图，走 col 填充）。type 编号必须与 JS MOB_LIST 顺序一致：
// 0 猪 1 牛 2 羊 3 鸡 4 僵尸 5 骷髅 6 蜘蛛 7 苦力怕。
uint32_t mobTint(uint32_t c, float hurt) {
    if (hurt <= 0.01f) return c;
    const float k = hurt > 1 ? 1 : hurt;
    int r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    r = (int)(r + (255 - r) * k);
    g = (int)(g + (70 - g) * k);
    b = (int)(b + (70 - b) * k);
    return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
}

void mobBox(const float b[6], Transform tr, const float* piv, float ang,
            int type, const char* part, uint32_t col, int shade, float hurt,
            Mc3dOverlayEnv& e, float roll = 0, bool noCull = false) {
    tr.pivot = piv; tr.angle = ang; tr.roll = roll;
    for (int fi = 0; fi < 6; fi++) {
        const Mc3dSkinTex* t = mobTex(e, type, part, fi);
        boxFace(b, fi, tr, t ? t->px.data() : nullptr, t ? t->w : 1, t ? t->h : 1,
                t ? 0 : col, shade, 255, true, false, 0, e, hurt, noCull);
    }
}

// 四足：body/head + 4 条腿（对角步态：0 后左 / 1 后右 / 2 前左 / 3 前右，
// 后左+前右同相、后右+前左反相——同侧同相是跳跃步态，看着像兔子）
void quadruped(const Transform& tr, float swing, const float body[6], uint32_t bodyCol,
               const float head[6], uint32_t headCol, const float legs[4][6],
               uint32_t legCol, int type, int shade, float hurt, Mc3dOverlayEnv& e) {
    mobBox(body, tr, nullptr, 0, type, "body", bodyCol, shade, hurt, e);
    mobBox(head, tr, nullptr, 0, type, "head", headCol, shade, hurt, e);
    for (int i = 0; i < 4; i++) {
        float piv[3] = {(legs[i][0] + legs[i][3]) * 0.5f, legs[i][4], (legs[i][2] + legs[i][5]) * 0.5f};
        const float a = ((i == 0 || i == 3) ? swing : -swing) * 0.7f;
        mobBox(legs[i], tr, piv, a, type, "leg", legCol, shade, hurt, e);
    }
}

// 人型：躯干/头固定原版 8×12×4 / 8×8×8；四肢宽度按生物给（僵尸 4px、骷髅 2px），
// 腿间可留 gap（骷髅两腿中间空 2px），手臂外沿贴躯干。
void humanoid(const Transform& tr, float swing, uint32_t skinCol, uint32_t shirtCol,
              uint32_t pantsCol, int type, int shade, float hurt, Mc3dOverlayEnv& e,
              float armW, float legW, float legGap, float limbD) {
    const float legR[6] = {-(legGap + legW), 0.0f, -limbD * 0.5f, -legGap, 0.75f, limbD * 0.5f};
    const float legL[6] = {legGap, 0.0f, -limbD * 0.5f, legGap + legW, 0.75f, limbD * 0.5f};
    const float torso[6] = {-0.25f, 0.75f, -0.125f, 0.25f, 1.50f, 0.125f};
    const float armR[6] = {-0.25f - armW, 0.75f, -limbD * 0.5f, -0.25f, 1.50f, limbD * 0.5f};
    const float armL[6] = {0.25f, 0.75f, -limbD * 0.5f, 0.25f + armW, 1.50f, limbD * 0.5f};
    const float head[6] = {-0.25f, 1.50f, -0.25f, 0.25f, 2.00f, 0.25f};
    const float pivLegR[3] = {-(legGap + legW * 0.5f), 0.75f, 0};
    const float pivLegL[3] = {legGap + legW * 0.5f, 0.75f, 0};
    const float pivArmR[3] = {-0.25f - armW * 0.5f, 1.375f, 0};
    const float pivArmL[3] = {0.25f + armW * 0.5f, 1.375f, 0};
    mobBox(legR, tr, pivLegR, swing * 0.7f, type, "leg", pantsCol, shade, hurt, e);
    mobBox(legL, tr, pivLegL, -swing * 0.7f, type, "leg", pantsCol, shade, hurt, e);
    mobBox(torso, tr, nullptr, 0, type, "torso", shirtCol, shade, hurt, e);
    mobBox(armR, tr, pivArmR, -swing * 0.5f, type, "arm", skinCol, shade, hurt, e);
    mobBox(armL, tr, pivArmL, swing * 0.5f, type, "arm", skinCol, shade, hurt, e);
    mobBox(head, tr, nullptr, 0, type, "head", skinCol, shade, hurt, e);
}

void drawMob(int type, const float* m, Mc3dOverlayEnv& e) {
    const float yw = m[3];
    Transform tr = {m[0], m[1], m[2], sinf(yw), cosf(yw), nullptr, 0};
    const float swing = m[5];
    const float hurt = m[6];
    const int shade = 100;
    switch (type) {
    case 0: { // 猪（原版几何：躯干 10×8×16px，腿 4×6×4，外沿贴躯干 ±5px）
        const float body[6] = {-0.3125f, 0.375f, -0.50f, 0.3125f, 0.875f, 0.50f};
        const float head[6] = {-0.25f, 0.50f, 0.375f, 0.25f, 1.00f, 0.875f};
        const float legs[4][6] = {
            {-0.3125f, 0, -0.5625f, -0.0625f, 0.375f, -0.3125f},
            {0.0625f, 0, -0.5625f, 0.3125f, 0.375f, -0.3125f},
            {-0.3125f, 0, 0.1875f, -0.0625f, 0.375f, 0.4375f},
            {0.0625f, 0, 0.1875f, 0.3125f, 0.375f, 0.4375f}};
        quadruped(tr, swing, body, 0xe0a0a0, head, 0xe0a0a0, legs, 0xd08c8c, 0, shade, hurt, e);
        const float snout[6] = {-0.125f, 0.5625f, 0.875f, 0.125f, 0.75f, 0.9375f};
        mobBox(snout, tr, nullptr, 0, 0, "snout", 0xd08080, shade, hurt, e);
        break;
    }
    case 1: { // 牛（躯干 12×10×18px，腿 4×12×4，外沿贴躯干 ±6px）
        const float body[6] = {-0.375f, 0.75f, -0.625f, 0.375f, 1.375f, 0.50f};
        const float head[6] = {-0.25f, 1.00f, 0.50f, 0.25f, 1.50f, 0.875f};
        const float legs[4][6] = {
            {-0.375f, 0, -0.5625f, -0.125f, 0.75f, -0.3125f},
            {0.125f, 0, -0.5625f, 0.375f, 0.75f, -0.3125f},
            {-0.375f, 0, 0.1875f, -0.125f, 0.75f, 0.4375f},
            {0.125f, 0, 0.1875f, 0.375f, 0.75f, 0.4375f}};
        quadruped(tr, swing, body, 0x5a4030, head, 0x45301f, legs, 0x3f2d1f, 1, shade, hurt, e);
        const float h1[6] = {-0.3125f, 1.375f, 0.6875f, -0.25f, 1.5625f, 0.75f};
        const float h2[6] = {0.25f, 1.375f, 0.6875f, 0.3125f, 1.5625f, 0.75f};
        mobBox(h1, tr, nullptr, 0, 1, "horn", 0xe8e0c8, shade, hurt, e);
        mobBox(h2, tr, nullptr, 0, 1, "horn", 0xe8e0c8, shade, hurt, e);
        break;
    }
    case 2: { // 羊（羊毛躯干 8×16×6px + inflate 1.75，腿 4×12×4）
        const float body[6] = {-0.359375f, 0.640625f, -0.609375f,
                               0.359375f, 1.234375f, 0.609375f};
        const float head[6] = {-0.1875f, 1.00f, 0.375f, 0.1875f, 1.375f, 0.875f};
        const float legs[4][6] = {
            {-0.3125f, 0, -0.5625f, -0.0625f, 0.75f, -0.3125f},
            {0.0625f, 0, -0.5625f, 0.3125f, 0.75f, -0.3125f},
            {-0.3125f, 0, 0.1875f, -0.0625f, 0.75f, 0.4375f},
            {0.0625f, 0, 0.1875f, 0.3125f, 0.75f, 0.4375f}};
        quadruped(tr, swing, body, 0xececea, head, 0xd8b8a8, legs, 0xc8a898, 2, shade, hurt, e);
        break;
    }
    case 3: { // 鸡（躯干旋转后 6×8×6px，腿 3×5×3，两腿并排贴躯干两侧）
        const float body[6] = {-0.1875f, 0.3125f, -0.25f, 0.1875f, 0.6875f, 0.25f};
        const float head[6] = {-0.125f, 0.5625f, 0.1875f, 0.125f, 0.9375f, 0.375f};
        mobBox(body, tr, nullptr, 0, 3, "body", 0xf2f2ee, shade, hurt, e);
        mobBox(head, tr, nullptr, 0, 3, "head", 0xf2f2ee, shade, hurt, e);
        const float legs[2][6] = {
            {-0.1875f, 0, -0.0625f, 0.0f, 0.3125f, 0.125f},
            {0.0f, 0, -0.0625f, 0.1875f, 0.3125f, 0.125f}};
        for (int i = 0; i < 2; i++) {
            const float piv[3] = {i == 0 ? -0.09375f : 0.09375f, 0.3125f, 0.03125f};
            // 原版鸡腿侧面只有 1px 宽的纹理，其余透明：必须双面渲染，
            // 否则背面一剔整条腿就看不见了。
            mobBox(legs[i], tr, piv, (i == 0 ? swing : -swing) * 0.7f, 3, "leg", 0xd09020,
                   shade, hurt, e, 0, true);
        }
        const float beak[6] = {-0.125f, 0.6875f, 0.375f, 0.125f, 0.8125f, 0.50f};
        mobBox(beak, tr, nullptr, 0, 3, "beak", 0xe8b020, shade, hurt, e);
        const float wattle[6] = {-0.0625f, 0.5625f, 0.3125f, 0.0625f, 0.6875f, 0.4375f};
        mobBox(wattle, tr, nullptr, 0, 3, "wattle", 0xcc2222, shade, hurt, e);
        const float w1[6] = {-0.25f, 0.4375f, -0.1875f, -0.1875f, 0.6875f, 0.1875f};
        const float w2[6] = {0.1875f, 0.4375f, -0.1875f, 0.25f, 0.6875f, 0.1875f};
        mobBox(w1, tr, nullptr, 0, 3, "wing", 0xe0e0dc, shade, hurt, e);
        mobBox(w2, tr, nullptr, 0, 3, "wing", 0xe0e0dc, shade, hurt, e);
        break;
    }
    case 4: // 僵尸（四肢 4px 宽）
        humanoid(tr, swing, 0x4a8a4a, 0x2f6f62, 0x3a4a7a, 4, shade, hurt, e,
                 0.25f, 0.25f, 0.0f, 0.25f);
        break;
    case 5: // 骷髅（四肢 2px 宽，两腿中间留 2px）
        humanoid(tr, swing, 0xd8d8c8, 0xc8c8b8, 0xb8b8a8, 5, shade, hurt, e,
                 0.125f, 0.125f, 0.0625f, 0.125f);
        break;
    case 6: { // 蜘蛛（原版：头 8³、腹 10×8×12、腿 16×2×2；腿绕躯干侧向下斜 30°）
        const float thorax[6] = {-0.1875f, 0.375f, -0.1875f, 0.1875f, 0.75f, 0.1875f};
        const float head[6] = {-0.25f, 0.3125f, 0.1875f, 0.25f, 0.8125f, 0.6875f};
        const float abdomen[6] = {-0.3125f, 0.3125f, -0.9375f, 0.3125f, 0.8125f, -0.1875f};
        mobBox(thorax, tr, nullptr, 0, 6, "thorax", 0x2a2a2a, shade, hurt, e);
        mobBox(head, tr, nullptr, 0, 6, "head", 0x222222, shade, hurt, e);
        mobBox(abdomen, tr, nullptr, 0, 6, "body", 0x2a2a2a, shade, hurt, e);
        const float zs[4] = {-0.125f, -0.0625f, 0.0f, 0.0625f};
        for (int i = 0; i < 4; i++) {
            const float z = zs[i];
            const float l1[6] = {-1.1875f, 0.50f, z - 0.0625f, -0.1875f, 0.625f, z + 0.0625f};
            const float l2[6] = {0.1875f, 0.50f, z - 0.0625f, 1.1875f, 0.625f, z + 0.0625f};
            const float piv1[3] = {-0.1875f, 0.5625f, z}, piv2[3] = {0.1875f, 0.5625f, z};
            const float sw = sinf(m[5] * 2.0f + i) * 0.15f;
            mobBox(l1, tr, piv1, sw, 6, "leg", 0x1e1e1e, shade, hurt, e, 0.55f);
            mobBox(l2, tr, piv2, -sw, 6, "leg", 0x1e1e1e, shade, hurt, e, -0.55f);
        }
        break;
    }
    case 7: { // 苦力怕（躯干 8×12×4px，腿 4×6×4）
        const float legs[4][6] = {
            {-0.25f, 0, 0.125f, 0.0f, 0.375f, 0.375f},
            {0.0f, 0, 0.125f, 0.25f, 0.375f, 0.375f},
            {-0.25f, 0, -0.375f, 0.0f, 0.375f, -0.125f},
            {0.0f, 0, -0.375f, 0.25f, 0.375f, -0.125f}};
        for (int i = 0; i < 4; i++) {
            float piv[3] = {(legs[i][0] + legs[i][3]) * 0.5f, 0.375f, (legs[i][2] + legs[i][5]) * 0.5f};
            mobBox(legs[i], tr, piv, ((i == 0 || i == 3) ? swing : -swing) * 0.5f, 7, "leg", 0x3a7a2a, shade, hurt, e);
        }
        const float body[6] = {-0.25f, 0.375f, -0.125f, 0.25f, 1.125f, 0.125f};
        const float head[6] = {-0.25f, 1.125f, -0.25f, 0.25f, 1.625f, 0.25f};
        mobBox(body, tr, nullptr, 0, 7, "body", 0x4a9a3a, shade, hurt, e);
        mobBox(head, tr, nullptr, 0, 7, "head", 0x4a9a3a, shade, hurt, e);
        break;
    }
    default: break;
    }
}

} // namespace mc3d_overlay

void Mc3dBridge::setSkin(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_FALSE);
    if (info.Length() < 1 || !JS_IsObject(info[0])) return;
    JSValueConst o = info[0];
    int32_t bgra = 0;
    if (info.Length() > 1) JS_ToInt32(ctx, &bgra, info[1]);
    overlayBgra_ = bgra != 0;
    items_.clear(); // 程序化物品也按此字节序缓存
    JSValue pal = JS_GetPropertyStr(ctx, o, "PAL");
    JSValue faces = JS_GetPropertyStr(ctx, o, "F");
    skinPal_.clear(); skin_.clear();
    for (uint32_t i = 0; i < 64; i++) {
        JSValue v = JS_GetPropertyUint32(ctx, pal, i);
        if (JS_IsUndefined(v)) { JS_FreeValue(ctx, v); break; }
        const char* s = JS_ToCString(ctx, v);
        if (s && s[0] == '#' && strlen(s) >= 7) {
            skinPal_.push_back((uint32_t)strtoul(s + 1, nullptr, 16));
        } else skinPal_.push_back(0xff00ff);
        if (s) JS_FreeCString(ctx, s);
        JS_FreeValue(ctx, v);
    }
    static const char* parts[] = {"head","torso","armL","armR","legL","legR"};
    static const char* roles[] = {"top","bottom","front","back","px","nx"};
    for (const char* part : parts) for (const char* role : roles) {
        const std::string key = std::string(part) + "_" + role;
        JSValue v = JS_GetPropertyStr(ctx, faces, key.c_str());
        const char* s = JS_ToCString(ctx, v);
        if (s) {
            const char* colon = strchr(s, ':');
            if (colon && colon - s >= 3) {
                Mc3dSkinTex t;
                t.w = atoi(s); t.h = atoi(strchr(s, ',') + 1);
                const char* d = colon + 1;
                if (t.w > 0 && t.h > 0 && t.w <= 16 && t.h <= 16 && strlen(d) >= (size_t)t.w * t.h) {
                    t.px.resize((size_t)t.w * t.h * 4);
                    for (int i = 0; i < t.w * t.h; i++) {
                        const unsigned char c = (unsigned char)d[i];
                        int pi = c <= '9' ? c - '0' : c <= 'Z' ? c - 'A' + 10 : c <= 'z' ? c - 'a' + 36 : c == '@' ? 62 : 63;
                        const uint32_t rgb = pi >= 0 && pi < (int)skinPal_.size() ? skinPal_[pi] : 0xff00ff;
                        uint8_t* p = &t.px[(size_t)i * 4];
                        // setTexture 直接保留 canvas 原始字节；这里也必须按同一顺序上传，
                        // 否则笔端 BGRA canvas 上只有 C 解码的皮肤/苹果被红蓝互换。
                        const uint8_t rr = (rgb >> 16) & 255, bb = rgb & 255;
                        p[0] = overlayBgra_ ? bb : rr;
                        p[1] = (rgb >> 8) & 255;
                        p[2] = overlayBgra_ ? rr : bb;
                        p[3] = 255;
                    }
                    skin_[key] = std::move(t);
                }
            }
            JS_FreeCString(ctx, s);
        }
        JS_FreeValue(ctx, v);
    }
    JS_FreeValue(ctx, pal); JS_FreeValue(ctx, faces);
    info.GetReturnValue().Set(skin_.size() == 36 ? JS_TRUE : JS_FALSE);
}

// 生物材质：{ PAL:[...], M:{"<type>_<part>_<role>":"w,h:chars"} }。
// 与 setSkin 的区别：键不固定（按类型/部位/面），'~' 表示 alpha=0。
void Mc3dBridge::setMobSkins(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_FALSE);
    if (info.Length() < 1 || !JS_IsObject(info[0])) return;
    JSValueConst o = info[0];
    int32_t bgra = 0;
    if (info.Length() > 1) JS_ToInt32(ctx, &bgra, info[1]);
    const bool bgraMode = bgra != 0;
    JSValue pal = JS_GetPropertyStr(ctx, o, "PAL");
    JSValue ms = JS_GetPropertyStr(ctx, o, "M");
    std::vector<uint32_t> pal62;
    pal62.reserve(62);
    for (uint32_t i = 0; i < 62; i++) {
        JSValue v = JS_GetPropertyUint32(ctx, pal, i);
        if (JS_IsUndefined(v)) { JS_FreeValue(ctx, v); break; }
        const char* s = JS_ToCString(ctx, v);
        if (s && s[0] == '#' && strlen(s) >= 7) pal62.push_back((uint32_t)strtoul(s + 1, nullptr, 16));
        else pal62.push_back(0xff00ff);
        if (s) JS_FreeCString(ctx, s);
        JS_FreeValue(ctx, v);
    }
    mobSkins_.clear();
    JSPropertyEnum* props = nullptr;
    uint32_t count = 0;
    if (JS_GetOwnPropertyNames(ctx, &props, &count, ms,
                               JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) == 0) {
        for (uint32_t i = 0; i < count; i++) {
            const char* key = JS_AtomToCString(ctx, props[i].atom);
            JSValue v = JS_GetProperty(ctx, ms, props[i].atom);
            const char* s = JS_ToCString(ctx, v);
            const char* colon = s ? strchr(s, ':') : nullptr;
            const char* comma = s ? strchr(s, ',') : nullptr;
            if (key && s && colon && comma && colon - s >= 3) {
                Mc3dSkinTex t;
                t.w = atoi(s);
                t.h = atoi(comma + 1);
                const char* d = colon + 1;
                if (t.w > 0 && t.h > 0 && t.w <= 16 && t.h <= 16 &&
                    strlen(d) >= (size_t)t.w * t.h) {
                    t.px.resize((size_t)t.w * t.h * 4);
                    for (int p = 0; p < t.w * t.h; p++) {
                        const unsigned char c = (unsigned char)d[p];
                        uint8_t* px = &t.px[(size_t)p * 4];
                        if (c == '~') { px[0] = px[1] = px[2] = 0; px[3] = 0; continue; }
                        int pi = c <= '9' ? c - '0' : c <= 'Z' ? c - 'A' + 10
                               : c <= 'z' ? c - 'a' + 36 : 63;
                        const uint32_t rgb = pi >= 0 && pi < (int)pal62.size() ? pal62[pi] : 0xff00ff;
                        const uint8_t rr = (rgb >> 16) & 255, bb = rgb & 255;
                        px[0] = bgraMode ? bb : rr;
                        px[1] = (rgb >> 8) & 255;
                        px[2] = bgraMode ? rr : bb;
                        px[3] = 255;
                    }
                    mobSkins_[key] = std::move(t);
                }
            }
            if (s) JS_FreeCString(ctx, s);
            JS_FreeValue(ctx, v);
            if (key) JS_FreeCString(ctx, key);
        }
        for (uint32_t i = 0; i < count; i++) JS_FreeAtom(ctx, props[i].atom);
        js_free(ctx, props);
    }
    JS_FreeValue(ctx, pal);
    JS_FreeValue(ctx, ms);
    info.GetReturnValue().Set(mobSkins_.empty() ? JS_FALSE : JS_TRUE);
}

void Mc3dBridge::setCracks(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_FALSE);
    if (info.Length() < 1 || !JS_IsObject(info[0])) return;
    cracks_.clear();
    for (uint32_t stage = 0; stage < 10; stage++) {
        JSValue v = JS_GetPropertyUint32(ctx, info[0], stage);
        const char* s = JS_ToCString(ctx, v);
        if (!s || strlen(s) < 256) {
            if (s) JS_FreeCString(ctx, s);
            JS_FreeValue(ctx, v); cracks_.clear(); return;
        }
        std::vector<uint8_t> t(16 * 16 * 4, 0);
        for (int i = 0; i < 256; i++) {
            int lv = s[i] - '0'; if (lv < 0) lv = 0; if (lv > 9) lv = 9;
            t[(size_t)i * 4 + 3] = (uint8_t)(lv * 204 / 9); // 0.8 透明度上限
        }
        cracks_.push_back(std::move(t));
        JS_FreeCString(ctx, s); JS_FreeValue(ctx, v);
    }
    info.GetReturnValue().Set(JS_TRUE);
}

void Mc3dBridge::renderOverlay(const float* entities, int np, int nd, int nc, int nm,
                               float uiDig, Mc3dOverlayEnv& env) {
    using namespace mc3d_overlay;
    env.mobSkins = &mobSkins_;
    if (np < 0) np = 0;
    if (np > 64) np = 64;
    if (nd < 0) nd = 0;
    if (nd > 128) nd = 128;
    if (nc < 0) nc = 0;
    if (nc > 128) nc = 128;
    if (nm < 0) nm = 0;
    if (nm > 64) nm = 64;
    if (env.names) for (int i = 0; i < np * 3; i++) env.names[i] = 0;
    if (!entities) entities = nullptr;
    const float* players = entities;
    const float* drops = entities ? entities + np * 5 : nullptr;
    const float* cracks = entities ? entities + (np + nd) * 5 : nullptr;
    const float* mobs = entities ? entities + (np + nd) * 5 + nc * 4 : nullptr;

    // 1) 裂纹：沿法线外移 3mm 防 z-fight；只测地形深度，不改写深度。
    if (cracks && cracks_.size() == 10) for (int i = 0; i < nc; i++) {
        const float* c = cracks + i * 4;
        if (!std::isfinite(c[0]) || !std::isfinite(c[1]) || !std::isfinite(c[2]) || !std::isfinite(c[3])) continue;
        const float dx = c[0] + 0.5f - env.camX, dy = c[1] + 0.5f - env.camY, dz = c[2] + 0.5f - env.camZ;
        if (dx * dx + dy * dy + dz * dz > 48.0f * 48.0f) continue;
        int stage = (int)floorf(c[3] * 10.0f); if (stage < 0) stage = 0; if (stage > 9) stage = 9;
        const float b[6] = {c[0],c[1],c[2],c[0]+1,c[1]+1,c[2]+1};
        Transform tr = {0,0,0,0,1,nullptr,0};
        for (int fi = 0; fi < 6; fi++) {
            const std::vector<uint8_t>& t = cracks_[stage];
            boxFace(b, fi, tr, t.data(), 16, 16, 0, 100, 255, false, false, 0.003f, env);
        }
    }

    // 2) 掉落物：方块=0.3 格旋转立方体；物品=带 alpha 的旋转薄片。
    if (drops) for (int i = 0; i < nd; i++) {
        const float* d = drops + i * 5;
        if (!std::isfinite(d[0]) || !std::isfinite(d[1]) || !std::isfinite(d[2]) || !std::isfinite(d[3]) || !std::isfinite(d[4])) continue;
        const int id = (int)d[4];
        const float cy = d[1] + sinf(d[3] * 3.0f) * 0.06f + 0.16f;
        const float dx = d[0] - env.camX, dy = cy - env.camY, dz = d[2] - env.camZ;
        if (dx * dx + dy * dy + dz * dz > 48.0f * 48.0f) continue;
        // 方块 id 都在 1..89；物品从 91 起（0.5.23 新增矿物块 18..28 也走立方体）
        const bool block = id > 0 && id < 90;
        const float S = block ? 0.15f : 0.17f, D = block ? 0.15f : 0.014f;
        const float b[6] = {-S,-S,-D,S,S,D};
        const float yw = d[3] * 1.7f;
        Transform tr = {d[0],cy,d[2],sinf(yw),cosf(yw),nullptr,0};
        for (int fi = 0; fi < 6; fi++) {
            if (!block && fi != 2 && fi != 3) continue;
            const int slot = fi == 0 ? 1 : fi == 1 ? 2 : 0;
            const uint8_t* tex = nullptr; int tw = 16, th = 16; uint32_t col = 0x888888;
            if (block) {
                auto it = tex_.find((uint32_t)(id * 4 + slot));
                if (it != tex_.end()) { tex = it->second.data(); tw = th = texTs_ > 0 ? texTs_ : 16; }
                auto ci = col_.find((uint32_t)(id * 4 + slot));
                if (ci != col_.end()) col = ci->second;
            } else {
                // 0.5.22：物品掉落物优先用 JS 上传的原版 16×16 物品材质（face=0），
                // 只有没上传的旧 id（91/92 等）才落到 C 里的程序化纹理。
                auto ti = tex_.find((uint32_t)(id * 4));
                if (ti != tex_.end()) { tex = ti->second.data(); tw = th = texTs_ > 0 ? texTs_ : 16; }
                else {
                    auto it = items_.find(id);
                    if (it == items_.end()) it = items_.emplace(id, itemTexture(id, col, overlayBgra_)).first;
                    tex = it->second.data();
                }
            }
            boxFace(b, fi, tr, tex, tw, th, col, DROP_SHADE[fi], 255, true, false, 0, env);
        }
    }

    // 3) Steve：6 部件、摆动四肢；z-buffer 同时解决地形遮挡与部件互挡。
    if (players) for (int i = 0; i < np; i++) {
        const float* p = players + i * 5;
        if (!std::isfinite(p[0]) || !std::isfinite(p[1]) || !std::isfinite(p[2]) || !std::isfinite(p[3]) || !std::isfinite(p[4])) continue;
        const float dx = p[0] - env.camX, dy = p[1] + 1.0f - env.camY, dz = p[2] - env.camZ;
        if (dx * dx + dy * dy + dz * dz > 96.0f * 96.0f) continue;
        const float yw = p[3], swing = p[4];
        Transform tr = {p[0],p[1],p[2],sinf(yw),cosf(yw),nullptr,0};
        const float legR[6] = {-0.25f,0,-0.125f,0,0.75f,0.125f};
        const float legL[6] = {0,0,-0.125f,0.25f,0.75f,0.125f};
        const float torso[6] = {-0.25f,0.75f,-0.125f,0.25f,1.5f,0.125f};
        const float armR[6] = {-0.5f,0.75f,-0.125f,-0.25f,1.5f,0.125f};
        const float armL[6] = {0.25f,0.75f,-0.125f,0.5f,1.5f,0.125f};
        const float head[6] = {-0.25f,1.5f,-0.25f,0.25f,2.0f,0.25f};
        const float* boxes[6] = {legR,legL,torso,armR,armL,head};
        const char* names[6] = {"legR","legL","torso","armR","armL","head"};
        const float pivLegR[3] = {-0.125f,0.75f,0}, pivLegL[3] = {0.125f,0.75f,0};
        const float pivArmR[3] = {-0.375f,1.45f,0}, pivArmL[3] = {0.375f,1.45f,0};
        const float* pivots[6] = {pivLegR,pivLegL,nullptr,pivArmR,pivArmL,nullptr};
        const float angles[6] = {swing,-swing,0,-swing,swing,0};
        for (int part = 0; part < 6; part++) {
            tr.pivot = pivots[part]; tr.angle = angles[part];
            for (int fi = 0; fi < 6; fi++) {
                const std::string key = std::string(names[part]) + "_" + ROLE[fi];
                auto it = skin_.find(key);
                const uint8_t* tex = it != skin_.end() ? it->second.px.data() : nullptr;
                const int tw = it != skin_.end() ? it->second.w : 1;
                const int th = it != skin_.end() ? it->second.h : 1;
                // 皮肤由 skin.js 烘焙：第 0 行=部件底部（旧 JS 以 v=0 采底边），
                // 与 canvas 纹理（第 0 行=顶部）相反，故侧面必须翻 V。
                boxFace(boxes[part], fi, tr, tex, tw, th, 0x888888, PLAYER_SHADE[fi], 255, true, true, 0, env);
            }
        }
        // 名牌仍由宿主字体绘制；C 只回传投影位置（full-res），不再让 JS 算投影。
        if (env.names) {
            Vt q = cameraPoint(p[0], p[1] + 2.25f, p[2], 0, 0, env);
            if (q.z > 0.4f) {
                const float sx = (env.cxh + env.focal * q.x / q.z) * env.outW / env.w;
                const float sy = (env.cyh - env.focal * q.y / q.z) * env.outH / env.h;
                if (sx > -100 && sx < env.outW + 100 && sy > -30 && sy < env.outH + 30) {
                    env.names[i * 3] = sx; env.names[i * 3 + 1] = sy; env.names[i * 3 + 2] = 1;
                }
            }
        }
    }

    // 3.5) 生物：纯色方块模型。实体流顺序在裂纹之后，每只 7 浮点：
    //      x,y,z,yaw,type,swing,hurt
    if (mobs) for (int i = 0; i < nm; i++) {
        const float* m = mobs + i * 7;
        bool ok = true;
        for (int k = 0; k < 6; k++) if (!std::isfinite(m[k])) ok = false;
        if (!ok) continue;
        const int type = (int)m[4];
        if (type < 0 || type > 7) continue;
        const float dx = m[0] - env.camX, dy = m[1] + 0.9f - env.camY, dz = m[2] - env.camZ;
        if (dx * dx + dy * dy + dz * dz > 64.0f * 64.0f) continue;
        drawMob(type, m, env);
    }

    // 4) 准星与挖掘条：同一 C 帧内画，putImageData 后 JS 不再 fillRect。
    const float W = (float)env.outW, H = (float)env.outH;
    rect(env, W / 2 - 5, H / 2, 11, 1, 0xffffff, 217);
    rect(env, W / 2, H / 2 - 5, 1, 11, 0xffffff, 217);
    if (uiDig > 0) {
        float p = uiDig; if (p > 1) p = 1;
        rect(env, W / 2 - 22, H / 2 + 10, 44, 5, 0x000000, 140);
        rect(env, W / 2 - 20, H / 2 + 11, floorf(40 * p), 3, 0xe8e8e8, 255);
    }
}

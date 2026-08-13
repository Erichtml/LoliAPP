#ifndef LOLI_DANMAKU_OVERLAY_H
#define LOLI_DANMAKU_OVERLAY_H

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

class DanmakuOverlay {
public:
    struct Config {
        uint32_t generation = 0;
        int screenWidth = 0;
        int screenHeight = 0;
        int rotation = 0;
        int visibleLeft = 0;
        int visibleTop = 0;
        int visibleWidth = 0;
        int visibleHeight = 0;
    };
    struct Item {
        uint32_t id = 0;
        std::string text;
        uint32_t color = 0xffffffffu;
        int fontSize = 16;
        float opacity = 1.0f;
        float left = 0.0f;
        float top = 0.0f;
    };

    DanmakuOverlay();
    ~DanmakuOverlay();
    bool configure(int drmFd, const Config& config, std::string& error);
    bool render(uint32_t generation, const std::vector<Item>& items, std::string& error);
    void clear();
    void release();
    bool ready() const;
    uint32_t generation() const;
    int maxItems() const { return 48; }

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

#endif

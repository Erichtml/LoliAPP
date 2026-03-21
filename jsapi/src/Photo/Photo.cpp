#include "Photo/Photo.h"
#include "loli_log.h"
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <unistd.h>
#include <fcntl.h>
#include <sys/ioctl.h>
#include <sys/shm.h>
#include <sys/select.h>
#include <linux/videodev2.h>
#include <time.h>

#define MAX_FRAME_SIZE (2592 * 1944 * 3 / 2)  // NV12 最大

// 简单的 NV12 转 RGB 函数
static void nv12_to_rgb(const uint8_t* y, const uint8_t* uv, int width, int height, uint8_t* rgb) {
    for (int j = 0; j < height; j++) {
        for (int i = 0; i < width; i++) {
            int yIndex = j * width + i;
            int uvIndex = (j / 2) * (width / 2) * 2 + (i / 2) * 2;
            
            int Y = y[yIndex];
            int U = uv[uvIndex] - 128;
            int V = uv[uvIndex + 1] - 128;
            
            int R = Y + ((359 * V) >> 8);
            int G = Y - ((88 * U + 183 * V) >> 8);
            int B = Y + ((454 * U) >> 8);
            
            if (R < 0) R = 0;
            if (R > 255) R = 255;
            if (G < 0) G = 0;
            if (G > 255) G = 255;
            if (B < 0) B = 0;
            if (B > 255) B = 255;
            
            int rgbIndex = (j * width + i) * 3;
            rgb[rgbIndex] = R;
            rgb[rgbIndex + 1] = G;
            rgb[rgbIndex + 2] = B;
        }
    }
}

Photo::Photo() 
    : running(false)
    , frameReady(false)
    , device("/dev/video29")
    , width(960)
    , height(540)
    , rotation(270)
    , fd(-1)
    , shmKey(-1)
    , shmPtr(nullptr)
    , shmSize(0) {
    
    nv12Frame.resize(MAX_FRAME_SIZE);
    rgbFrame.resize(960 * 540 * 3);
    for (int i = 0; i < 4; i++) {
        bufferMappings[i].start = nullptr;
        bufferMappings[i].length = 0;
    }
}

Photo::~Photo() {
    running = false;
    if (captureThread.joinable()) {
        captureThread.join();
    }
    closeV4L2();
    
    if (shmPtr && shmPtr != (void*)-1) {
        shmdt(shmPtr);
    }
    if (shmKey >= 0) {
        shmctl(shmKey, IPC_RMID, NULL);
    }
}

bool Photo::initV4L2() {
    fd = open(device.c_str(), O_RDWR);
    if (fd < 0) {
        fprintf(stderr, "[Photo] Cannot open %s\n", device.c_str());
        return false;
    }
    
    // 查询设备能力
    struct v4l2_capability cap;
    if (ioctl(fd, VIDIOC_QUERYCAP, &cap) < 0) {
        loli_log("[Photo] VIDIOC_QUERYCAP: %s", strerror(errno));
        close(fd);
        fd = -1;
        return false;
    }
    
    // 设置格式
    struct v4l2_format fmt = {0};
    fmt.type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
    fmt.fmt.pix.width = width;
    fmt.fmt.pix.height = height;
    fmt.fmt.pix.pixelformat = V4L2_PIX_FMT_NV12;
    fmt.fmt.pix.field = V4L2_FIELD_NONE;
    
    if (ioctl(fd, VIDIOC_S_FMT, &fmt) < 0) {
        loli_log("[Photo] VIDIOC_S_FMT: %s", strerror(errno));
        close(fd);
        fd = -1;
        return false;
    }
    
    // 裁剪（仿官方）
    struct v4l2_crop crop = {0};
    crop.type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
    crop.c.left = 0;
    crop.c.top = 243;
    crop.c.width = 2592;
    crop.c.height = 1458;
    ioctl(fd, VIDIOC_S_CROP, &crop);  // 可能失败，忽略
    
    // 请求缓冲区
    struct v4l2_requestbuffers req = {0};
    req.count = 4;
    req.type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
    req.memory = V4L2_MEMORY_MMAP;
    
    if (ioctl(fd, VIDIOC_REQBUFS, &req) < 0) {
        loli_log("[Photo] VIDIOC_REQBUFS: %s", strerror(errno));
        close(fd);
        fd = -1;
        return false;
    }
    
    // 查询并映射缓冲区
    for (int i = 0; i < 4; i++) {
        struct v4l2_buffer buf = {0};
        buf.type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
        buf.memory = V4L2_MEMORY_MMAP;
        buf.index = i;
        
        if (ioctl(fd, VIDIOC_QUERYBUF, &buf) < 0) {
            loli_log("[Photo] VIDIOC_QUERYBUF: %s", strerror(errno));
            close(fd);
            fd = -1;
            return false;
        }
        
        bufferMappings[i].length = buf.length;
        bufferMappings[i].start = mmap(NULL, buf.length, PROT_READ | PROT_WRITE, 
                                        MAP_SHARED, fd, buf.m.offset);
        if (bufferMappings[i].start == MAP_FAILED) {
            loli_log("[Photo] mmap: %s", strerror(errno));
            close(fd);
            fd = -1;
            return false;
        }
        
        // 入队
        if (ioctl(fd, VIDIOC_QBUF, &buf) < 0) {
            loli_log("[Photo] VIDIOC_QBUF: %s", strerror(errno));
            close(fd);
            fd = -1;
            return false;
        }
    }
    
    // 开始流
    int type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
    if (ioctl(fd, VIDIOC_STREAMON, &type) < 0) {
        loli_log("[Photo] VIDIOC_STREAMON: %s", strerror(errno));
        close(fd);
        fd = -1;
        return false;
    }
    
    return true;
}

void Photo::closeV4L2() {
    if (fd >= 0) {
        // 停止流
        int type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
        ioctl(fd, VIDIOC_STREAMOFF, &type);
        
        // 取消映射
        for (int i = 0; i < 4; i++) {
            if (bufferMappings[i].start && bufferMappings[i].start != MAP_FAILED) {
                munmap(bufferMappings[i].start, bufferMappings[i].length);
                bufferMappings[i].start = nullptr;
            }
        }
        
        close(fd);
        fd = -1;
    }
}

void Photo::captureLoop() {
    if (!initV4L2()) {
        loli_log("[Photo] V4L2 init failed");
        return;
    }
    
    fd_set fds;
    struct timeval tv;
    
    while (running) {
        FD_ZERO(&fds);
        FD_SET(fd, &fds);
        tv.tv_sec = 1;
        tv.tv_usec = 0;
        
        int r = select(fd + 1, &fds, NULL, NULL, &tv);
        if (r == -1) {
            loli_log("[Photo] select: %s", strerror(errno));
            break;
        }
        if (r == 0) {
            // timeout
            continue;
        }
        
        struct v4l2_buffer buf = {0};
        buf.type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
        buf.memory = V4L2_MEMORY_MMAP;
        
        if (ioctl(fd, VIDIOC_DQBUF, &buf) < 0) {
            loli_log("[Photo] VIDIOC_DQBUF: %s", strerror(errno));
            continue;
        }
        
        if (buf.index < 4 && bufferMappings[buf.index].start) {
            uint8_t* data = (uint8_t*)bufferMappings[buf.index].start;
            
            // NV12 转 RGB
            nv12_to_rgb(data, data + width * height, width, height, rgbFrame.data());
            
            // 写入共享内存
            if (shmPtr && shmPtr != (void*)-1 && shmSize >= rgbFrame.size()) {
                memcpy(shmPtr, rgbFrame.data(), rgbFrame.size());
                frameReady = true;
            }
        }
        
        // 重新入队
        if (ioctl(fd, VIDIOC_QBUF, &buf) < 0) {
            loli_log("[Photo] VIDIOC_QBUF: %s", strerror(errno));
            break;
        }
    }
    
    closeV4L2();
}

void Photo::start(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    
    if (running) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    
    // 解析参数: device, width, height, rotation (忽略)
    if (info.Length() >= 4) {
        const char* dev = JS_ToCString(ctx, info[0]);
        if (dev) {
            device = dev;
            JS_FreeCString(ctx, dev);
        }
        JS_ToInt32(ctx, &width, info[1]);
        JS_ToInt32(ctx, &height, info[2]);
        // 忽略 rotation
    }
    
    // 调整 RGB 帧大小
    rgbFrame.resize(width * height * 3);
    
    // 创建共享内存
    shmKey = shmget(IPC_PRIVATE, width * height * 3, IPC_CREAT | 0666);
    if (shmKey < 0) {
        loli_log("[Photo] shmget: %s", strerror(errno));
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    
    shmPtr = shmat(shmKey, NULL, 0);
    if (shmPtr == (void*)-1) {
        loli_log("[Photo] shmat: %s", strerror(errno));
        shmctl(shmKey, IPC_RMID, NULL);
        shmKey = -1;
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    shmSize = width * height * 3;
    
    running = true;
    captureThread = std::thread(&Photo::captureLoop, this);
    
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void Photo::stop(JQUTIL_NS::JQFunctionInfo &info) {
    running = false;
    if (captureThread.joinable()) {
        captureThread.join();
    }
    
    if (shmPtr && shmPtr != (void*)-1) {
        shmdt(shmPtr);
        shmPtr = nullptr;
    }
    if (shmKey >= 0) {
        shmctl(shmKey, IPC_RMID, NULL);
        shmKey = -1;
    }
    
    closeV4L2();
    
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

void Photo::capture(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    
    if (!frameReady) {
        info.GetReturnValue().Set(JS_NULL);
        return;
    }
    
    // 保存当前帧为文件
    char path[256];
    time_t now = time(NULL);
    struct tm* tm = localtime(&now);
    snprintf(path, sizeof(path), "/userdisk/Favorite/pics/IMG_%04d%02d%02d_%02d%02d%02d.rgb",
             tm->tm_year + 1900, tm->tm_mon + 1, tm->tm_mday,
             tm->tm_hour, tm->tm_min, tm->tm_sec);
    
    FILE* fp = fopen(path, "wb");
    if (fp) {
        fwrite(rgbFrame.data(), 1, rgbFrame.size(), fp);
        fclose(fp);
        info.GetReturnValue().Set(JS_NewString(ctx, path));
    } else {
        info.GetReturnValue().Set(JS_NULL);
    }
}

void Photo::getShmInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    
    JS_SetPropertyStr(ctx, obj, "key", JS_NewInt32(ctx, shmKey));
    JS_SetPropertyStr(ctx, obj, "size", JS_NewInt64(ctx, shmSize));
    JS_SetPropertyStr(ctx, obj, "width", JS_NewInt32(ctx, width));
    JS_SetPropertyStr(ctx, obj, "height", JS_NewInt32(ctx, height));
    
    info.GetReturnValue().Set(obj);
}

JSValue Photo::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Photo");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new Photo();
    });

    tpl->SetProtoMethod("start", &Photo::start);
    tpl->SetProtoMethod("stop", &Photo::stop);
    tpl->SetProtoMethod("capture", &Photo::capture);
    tpl->SetProtoMethod("getShmInfo", &Photo::getShmInfo);

    return tpl->CallConstructor();
}
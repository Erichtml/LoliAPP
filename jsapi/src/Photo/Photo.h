#ifndef PHOTO_H
#define PHOTO_H

#include "jqutil_v2/jqutil.h"
#include <thread>
#include <atomic>
#include <string>
#include <vector>
#include <cstdint>
#include <sys/mman.h>

struct BufferMapping {
    void* start;
    size_t length;
    BufferMapping() : start(nullptr), length(0) {}
};

class Photo : public JQUTIL_NS::JQBaseObject {
private:
    std::thread captureThread;
    std::atomic<bool> running;
    std::atomic<bool> frameReady;
    
    // V4L2 参数
    std::string device;
    int width, height;
    int rotation;  // 保留但不再使用
    
    // V4L2 文件描述符和缓冲区
    int fd;
    BufferMapping bufferMappings[4];
    
    // 帧数据
    std::vector<uint8_t> nv12Frame;
    std::vector<uint8_t> rgbFrame;
    
    // 共享内存
    int shmKey;
    void* shmPtr;
    size_t shmSize;
    
    void captureLoop();
    bool initV4L2();
    void closeV4L2();
    
public:
    Photo();
    ~Photo();
    
    // JS API
    void start(JQUTIL_NS::JQFunctionInfo &info);   // (device, width, height, rotation)
    void stop(JQUTIL_NS::JQFunctionInfo &info);
    void capture(JQUTIL_NS::JQFunctionInfo &info); // 拍照，返回路径
    void getShmInfo(JQUTIL_NS::JQFunctionInfo &info); // 返回 {key, size, width, height}
    
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif
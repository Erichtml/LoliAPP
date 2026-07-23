#include "Files/Files.h"
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <sys/sysinfo.h>
#include <sys/wait.h>
#include <dirent.h>
#include <unistd.h>
#include <fstream>
#include <sstream>
#include <iomanip>
#include <algorithm>
#include <cstdio>
#include <cstring>

// 不经过 shell 解析参数，避免 path/newPath 中的元字符导致命令注入
static int runCommandNoShell(const std::vector<std::string>& args) {
    if (args.empty()) return -1;

    std::vector<char*> argv;
    argv.reserve(args.size() + 1);
    for (const std::string& a : args) {
        argv.push_back(const_cast<char*>(a.c_str()));
    }
    argv.push_back(nullptr);

    pid_t pid = fork();
    if (pid < 0) return -1;
    if (pid == 0) {
        execvp(argv[0], argv.data());
        _exit(127);
    }

    int status = 0;
    if (waitpid(pid, &status, 0) < 0) return -1;
    if (WIFEXITED(status)) return WEXITSTATUS(status);
    return -1;
}

// --- 辅助结构体：用于排序 ---
struct FileEntry {
    std::string name;
    std::string type;
    std::string sizeStr;
    bool isDir;
    
    // 排序规则：目录在前，文件在后；同类按名称升序
    bool operator<(const FileEntry& other) const {
        if (isDir != other.isDir) return isDir > other.isDir;
        return name < other.name;
    }
};

// --- 辅助函数实现 ---

// 格式化大小：B -> KB -> MB -> GB
std::string FilesBridge::formatSize(uint64_t bytes) {
    if (bytes == 0) return "0 B";
    const char* suffixes[] = {"B", "KB", "MB", "GB", "TB"};
    int i = 0;
    double dblBytes = bytes;
    while (dblBytes >= 1024 && i < 4) {
        dblBytes /= 1024.0;
        i++;
    }
    std::stringstream ss;
    ss << std::fixed << std::setprecision(i == 0 ? 0 : 1) << dblBytes << " " << suffixes[i];
    return ss.str();
}

// 根据后缀名判断类型
std::string FilesBridge::getFileType(bool isDir, const std::string& name) {
    if (isDir) return "folder";
    
    size_t dotPos = name.rfind('.');
    if (dotPos == std::string::npos) return "file";
    
    std::string ext = name.substr(dotPos);
    // 简单转小写
    std::transform(ext.begin(), ext.end(), ext.begin(), ::tolower);

    if (ext == ".txt" || ext == ".json" || ext == ".xml" || ext == ".log" || ext == ".sh" || ext == ".js") return "text";
    if (ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".bmp" || ext == ".gif") return "img";
    if (ext == ".mp4" || ext == ".avi" || ext == ".mkv" || ext == ".mov") return "video";
    if (ext == ".apk" || ext == ".ipk" || ext == ".bin" || ext == ".ko") return "arm";
    
    return "file";
}

// 获取运行时间 HH:MM:SS
std::string FilesBridge::getUptimeStr() {
    struct sysinfo info;
    if (sysinfo(&info) != 0) return "00:00:00";
    
    long up = info.uptime;
    long h = up / 3600;
    long m = (up % 3600) / 60;
    long s = up % 60;
    
    std::stringstream ss;
    ss << std::setfill('0') << std::setw(2) << h << ":"
       << std::setw(2) << m << ":"
       << std::setw(2) << s;
    return ss.str();
}

// 检查挂载点是否为 RW
bool FilesBridge::isPathRW(const std::string& mountPoint) {
    std::ifstream mounts("/proc/mounts");
    std::string line;
    // 默认只读，防止误判
    bool isRW = false; 
    
    while (std::getline(mounts, line)) {
        // line format: /dev/block/.. /userdisk ext4 rw,relatime...
        if (line.find(" " + mountPoint + " ") != std::string::npos) {
            if (line.find("rw,") != std::string::npos || line.find("rw ") != std::string::npos) {
                isRW = true;
            } else {
                isRW = false;
            }
            // 找到即停止，假设 mountPoint 唯一
            break; 
        }
    }
    // 如果没找到指定挂载点，尝试检查根目录
    if (mountPoint != "/" && mounts.eof() && !isRW) {
        return isPathRW("/");
    }
    return isRW;
}

// --- 核心方法实现 ---

void FilesBridge::getSystemInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue rootObj = JS_NewObject(ctx);

    // 1. Storage (优先检查 /userdisk，不存在则检查 /)
    struct statvfs stat;
    const char* path = "/userdisk";
    if (statvfs(path, &stat) != 0) {
        path = "/";
        statvfs(path, &stat);
    }
    
    uint64_t totalBytes = (uint64_t)stat.f_blocks * stat.f_frsize;
    uint64_t freeBytes = (uint64_t)stat.f_bfree * stat.f_frsize;
    uint64_t usedBytes = totalBytes - freeBytes;
    int percent = (totalBytes > 0) ? (int)((usedBytes * 100) / totalBytes) : 0;

    JSValue storageObj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, storageObj, "total", JS_NewString(ctx, formatSize(totalBytes).c_str()));
    JS_SetPropertyStr(ctx, storageObj, "used", JS_NewString(ctx, formatSize(usedBytes).c_str()));
    JS_SetPropertyStr(ctx, storageObj, "percent", JS_NewInt32(ctx, percent));
    JS_SetPropertyStr(ctx, rootObj, "storage", storageObj);

    // 2. RAM
    struct sysinfo si;
    sysinfo(&si);
    // sysinfo 单位可能是 mem_unit，通常是 1
    uint64_t ramTotal = (uint64_t)si.totalram * si.mem_unit;
    uint64_t ramFree = (uint64_t)si.freeram * si.mem_unit; 
    // 注意：linux下 freeram 很小，available 包含 buffer/cache。
    // 这里简单用 total - free，如果要更精确需要读 /proc/meminfo
    uint64_t ramUsed = ramTotal - ramFree; 
    int ramPercent = (ramTotal > 0) ? (int)((ramUsed * 100) / ramTotal) : 0;

    JSValue ramObj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, ramObj, "total", JS_NewString(ctx, formatSize(ramTotal).c_str()));
    JS_SetPropertyStr(ctx, ramObj, "used", JS_NewString(ctx, formatSize(ramUsed).c_str()));
    JS_SetPropertyStr(ctx, ramObj, "percent", JS_NewInt32(ctx, ramPercent));
    JS_SetPropertyStr(ctx, rootObj, "ram", ramObj);

    // 3. System (Mount & Uptime)
    JSValue sysObj = JS_NewObject(ctx);
    bool rw = isPathRW(path); // 检查刚才那个路径
    JS_SetPropertyStr(ctx, sysObj, "isRW", JS_NewBool(ctx, rw));
    JS_SetPropertyStr(ctx, sysObj, "fsType", JS_NewString(ctx, "EXT4")); // 假定 EXT4，也可解析 mounts
    JS_SetPropertyStr(ctx, sysObj, "uptime", JS_NewString(ctx, getUptimeStr().c_str()));
    JS_SetPropertyStr(ctx, rootObj, "system", sysObj);

    info.GetReturnValue().Set(rootObj);
}

void FilesBridge::listFiles(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewArray(ctx)); // 返回空数组
        return;
    }

    const char* pathC = JS_ToCString(ctx, info[0]);
    std::string path = pathC;
    JS_FreeCString(ctx, pathC);

    std::vector<FileEntry> entries;
    DIR* dir = opendir(path.c_str());
    
    if (dir) {
        struct dirent* ent;
        while ((ent = readdir(dir)) != NULL) {
            std::string name = ent->d_name;
            if (name == "." || name == "..") continue;

            std::string fullPath = path + "/" + name;
            struct stat st;
            
            FileEntry entry;
            entry.name = name;
            
            if (stat(fullPath.c_str(), &st) == 0) {
                entry.isDir = S_ISDIR(st.st_mode);
                entry.sizeStr = entry.isDir ? "-" : formatSize(st.st_size);
                entry.type = getFileType(entry.isDir, name);
            } else {
                // stat 失败兜底
                entry.isDir = false;
                entry.sizeStr = "?";
                entry.type = "file";
            }
            entries.push_back(entry);
        }
        closedir(dir);
    }

    // 排序
    std::sort(entries.begin(), entries.end());

    // 转换为 JS 数组
    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < entries.size(); ++i) {
        JSValue item = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, item, "name", JS_NewString(ctx, entries[i].name.c_str()));
        JS_SetPropertyStr(ctx, item, "type", JS_NewString(ctx, entries[i].type.c_str()));
        JS_SetPropertyStr(ctx, item, "size", JS_NewString(ctx, entries[i].sizeStr.c_str()));
        JS_SetPropertyUint32(ctx, arr, i, item);
    }

    info.GetReturnValue().Set(arr);
}

void FilesBridge::fsAction(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    // 默认返回值
    JSValue ret = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, -1));
    JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Invalid arguments"));

    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        info.GetReturnValue().Set(ret);
        return;
    }

    JSValue params = info[0];
    
    // 获取 cmd
    JSValue cmdVal = JS_GetPropertyStr(ctx, params, "cmd");
    const char* cmdC = JS_ToCString(ctx, cmdVal);
    std::string cmd = cmdC ? cmdC : "";
    JS_FreeCString(ctx, cmdC);
    JS_FreeValue(ctx, cmdVal);

    // 获取 path
    JSValue pathVal = JS_GetPropertyStr(ctx, params, "path");
    const char* pathC = JS_ToCString(ctx, pathVal);
    std::string path = pathC ? pathC : "";
    JS_FreeCString(ctx, pathC);
    JS_FreeValue(ctx, pathVal);

    int code = 0;
    std::string msg = "Success";

    if (cmd == "touch") {
        std::ofstream outfile(path);
        if (outfile.good()) {
            outfile.close();
        } else {
            code = 1; msg = "Create file failed";
        }
    } 
    else if (cmd == "mkdir") {
        if (mkdir(path.c_str(), 0755) != 0) {
            code = 1; msg = "Create dir failed";
        }
    }
    else if (cmd == "rm") {
        // 尝试删除文件
        if (remove(path.c_str()) != 0) {
            // 如果失败，可能是非空目录，递归删除；不经过 shell，避免参数注入
            int res = runCommandNoShell({"rm", "-rf", "--", path});
            if (res != 0) {
                code = 1; msg = "Delete failed";
            }
        }
    }
    else if (cmd == "mv" || cmd == "rename") {
        JSValue newPathVal = JS_GetPropertyStr(ctx, params, "newPath");
        if (JS_IsUndefined(newPathVal)) {
            JS_FreeValue(ctx, newPathVal);
            newPathVal = JS_GetPropertyStr(ctx, params, "to");
        }
        const char* newPathC = JS_ToCString(ctx, newPathVal);
        std::string newPath = newPathC ? newPathC : "";
        JS_FreeCString(ctx, newPathC);
        JS_FreeValue(ctx, newPathVal);

        if (newPath.empty()) {
            code = 1; msg = "Missing newPath";
        } else if (rename(path.c_str(), newPath.c_str()) != 0) {
            int res = runCommandNoShell({"mv", "-f", "--", path, newPath});
            if (res != 0) { code = 1; msg = "Move failed"; }
        }
    }
    else if (cmd == "cp") {
        JSValue newPathVal = JS_GetPropertyStr(ctx, params, "newPath");
        const char* newPathC = JS_ToCString(ctx, newPathVal);
        std::string newPath = newPathC ? newPathC : "";
        JS_FreeCString(ctx, newPathC);
        JS_FreeValue(ctx, newPathVal);

        if (newPath.empty()) {
            code = 1; msg = "Missing newPath";
        } else {
            int res = runCommandNoShell({"cp", "-rf", "--", path, newPath});
            if (res != 0) { code = 1; msg = "Copy failed"; }
        }
    }
    else if (cmd == "write") {
        JSValue dataVal = JS_GetPropertyStr(ctx, params, "data");
        size_t bufLen = 0;
        uint8_t* buf = JS_GetArrayBuffer(ctx, &bufLen, dataVal);
        bool ok = false;

        std::ofstream out(path, std::ios::binary);
        if (out.good()) {
            if (buf) {
                out.write(reinterpret_cast<const char*>(buf), static_cast<std::streamsize>(bufLen));
                ok = out.good();
            } else {
                size_t strLen = 0;
                const char* str = JS_ToCStringLen(ctx, &strLen, dataVal);
                if (str) {
                    out.write(str, static_cast<std::streamsize>(strLen));
                    ok = out.good();
                    JS_FreeCString(ctx, str);
                }
            }
            out.close();
        }

        JS_FreeValue(ctx, dataVal);

        if (!ok) { code = 1; msg = "Write failed"; }
    }
    else {
        code = 2; msg = "Unknown command";
    }

    JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, code));
    JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, msg.c_str()));
    
    info.GetReturnValue().Set(ret);
}

// 在 txt阅读器 中实现
void FilesBridge::readFile(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue ret = JS_NewObject(ctx);
    
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Invalid path"));
        JS_SetPropertyStr(ctx, ret, "content", JS_NewString(ctx, ""));
        info.GetReturnValue().Set(ret);
        return;
    }

    const char* pathC = JS_ToCString(ctx, info[0]);
    std::string path = pathC;
    JS_FreeCString(ctx, pathC);

    std::ifstream file(path, std::ios::binary);
    if (!file.is_open()) {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 1));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Cannot open file"));
        JS_SetPropertyStr(ctx, ret, "content", JS_NewString(ctx, ""));
        info.GetReturnValue().Set(ret);
        return;
    }

    std::stringstream buffer;
    buffer << file.rdbuf();
    std::string content = buffer.str();
    file.close();

    JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Success"));
    JS_SetPropertyStr(ctx, ret, "content", JS_NewString(ctx, content.c_str()));
    
    info.GetReturnValue().Set(ret);
}

// 一键替换蓝牙音频服务为最高音质
void FilesBridge::patchBluetoothAudio(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue ret = JS_NewObject(ctx);

    // 组合 Shell 命令
    // 1. 确保目录存在
    // 2. 将 /usr/bin 挂载到 /data/bin (如果已挂载则忽略报错)
    // 3. 写入伪装脚本，指向真正的 /data/bin/bluealsa 并加上 quality=2
    // 4. 赋予执行权限
    // 5. 卸载可能已经存在的挂载 (防止多次点击叠加)
    // 6. 挂载伪装脚本到 /usr/bin/bluealsa
    // 7. 杀掉进程让守护进程重启
    const char* script = 
        "mkdir -p /data/bin && "
        "mount --bind /usr/bin /data/bin 2>/dev/null; " 
        "echo '#!/bin/sh\nexec /data/bin/bluealsa --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=2' > /data/my_bluealsa && "
        "chmod +x /data/my_bluealsa && "
        "umount /usr/bin/bluealsa 2>/dev/null; " 
        "mount --bind /data/my_bluealsa /usr/bin/bluealsa && "
        "killall -9 bluealsa";

    // 执行系统命令
    int res = system(script);

    // 检查执行结果
    if (res == -1 || WEXITSTATUS(res) != 0) {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 1));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Failed to patch Bluetooth audio"));
    } else {
        JS_SetPropertyStr(ctx, ret, "code", JS_NewInt32(ctx, 0));
        JS_SetPropertyStr(ctx, ret, "msg", JS_NewString(ctx, "Success"));
    }

    info.GetReturnValue().Set(ret);
}

// 注册类
JSValue FilesBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Files");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new FilesBridge();
    });

    // 绑定 JS 方法名到 C++ 实现
    tpl->SetProtoMethod("getSystemInfo", &FilesBridge::getSystemInfo);
    tpl->SetProtoMethod("listFiles", &FilesBridge::listFiles);
    tpl->SetProtoMethod("fsAction", &FilesBridge::fsAction);
    tpl->SetProtoMethod("readFile", &FilesBridge::readFile);
    
    // 注册我们新增的蓝牙音质破解方法
    tpl->SetProtoMethod("patchBluetoothAudio", &FilesBridge::patchBluetoothAudio);

    return tpl->CallConstructor();
}

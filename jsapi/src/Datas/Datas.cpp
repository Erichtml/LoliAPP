#include "Datas/Datas.h"
#include "loli_log.h"
#include "jqutil_v2/jqmisc.h"
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>
#include <fstream>
#include <sstream>
#include <cstdio>
#include <dirent.h>
#include <cstring>
#include <algorithm>
#include <cerrno>

// Helper to ensure directory exists (recursive)
static bool ensure_directory(const std::string& path) {
    if (path.empty()) return false;
    
    std::string tmp = path;
    if (tmp.back() == '/') tmp.pop_back(); // Remove trailing slash
    
    for (size_t i = 1; i < tmp.length(); ++i) {
        if (tmp[i] == '/') {
            tmp[i] = 0;
            if (access(tmp.c_str(), F_OK) != 0) {
                if (mkdir(tmp.c_str(), 0755) != 0 && errno != EEXIST) {
                    printf("[Datas] Failed to create dir: %s, err: %s\n", tmp.c_str(), strerror(errno));
                    return false;
                }
            }
            tmp[i] = '/';
        }
    }
    
    if (access(tmp.c_str(), F_OK) != 0) {
        if (mkdir(tmp.c_str(), 0755) != 0 && errno != EEXIST) {
            printf("[Datas] Failed to create dir: %s, err: %s\n", tmp.c_str(), strerror(errno));
            return false;
        }
    }
    return true;
}

std::string DatasBridge::getFilePath(const std::string& tableName) {
    return baseDir + tableName + ".db";
}

void DatasBridge::write(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 2 || !JS_IsString(info[0])) {
        return;
    }

    const char* tableNameC = JS_ToCString(ctx, info[0]);
    std::string tableName = tableNameC;
    JS_FreeCString(ctx, tableNameC);

    JSValue data = info[1];
    
    // Convert JSValue to Bson (JSON)
    JQUTIL_NS::Bson bson = JQUTIL_NS::JSValueToBson(ctx, data);
    std::string jsonStr = bson.dump();

    // Ensure directory exists
    if (!ensure_directory(baseDir)) {
        printf("[Datas] Failed to ensure base directory: %s\n", baseDir.c_str());
        return;
    }

    std::string filePath = getFilePath(tableName);
    
    // Debug log
    /*
    FILE* logFp = fopen("/userdisk/loli_datas_debug.txt", "a");
    if (logFp) {
        fprintf(logFp, "[%s] Writing to %s, content len: %lu\n", 
            tableName.c_str(), filePath.c_str(), (unsigned long)jsonStr.length());
        fclose(logFp);
    }
    */

    FILE* fp = fopen(filePath.c_str(), "w");
    if (fp) {
        fwrite(jsonStr.c_str(), 1, jsonStr.length(), fp);
        fflush(fp);
        fsync(fileno(fp)); // Ensure data is on disk
        fclose(fp);
        
        /*
        logFp = fopen("/userdisk/loli_datas_debug.txt", "a");
        if (logFp) {
            fprintf(logFp, "[%s] Write success\n", tableName.c_str());
            fclose(logFp);
        }
        */
        printf("[Datas] Wrote to %s (%lu bytes)\n", filePath.c_str(), jsonStr.length());
    } else {
        int err = errno;
        /*
        logFp = fopen("/userdisk/loli_datas_debug.txt", "a");
        if (logFp) {
            fprintf(logFp, "[%s] Write failed: %s\n", tableName.c_str(), strerror(err));
            fclose(logFp);
        }
        */
        printf("[Datas] Failed to open file for writing: %s, err: %s\n", filePath.c_str(), strerror(err));
    }
}

void DatasBridge::read(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_UNDEFINED);
        return;
    }

    const char* tableNameC = JS_ToCString(ctx, info[0]);
    std::string tableName = tableNameC;
    JS_FreeCString(ctx, tableNameC);

    std::string filePath = getFilePath(tableName);
    std::ifstream ifs(filePath);
    if (!ifs.is_open()) {
        info.GetReturnValue().Set(JS_UNDEFINED);
        return;
    }

    std::stringstream buffer;
    buffer << ifs.rdbuf();
    std::string content = buffer.str();

    std::string err;
    JQUTIL_NS::Bson bson = JQUTIL_NS::Bson::parse(content, err);
    
    if (!err.empty()) {
        info.GetReturnValue().Set(JS_UNDEFINED);
        return;
    }

    JSValue result = JQUTIL_NS::bsonToJSValue(ctx, bson);
    info.GetReturnValue().Set(result);
}

void DatasBridge::remove(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        return;
    }

    const char* tableNameC = JS_ToCString(ctx, info[0]);
    std::string tableName = tableNameC;
    JS_FreeCString(ctx, tableNameC);

    std::string filePath = getFilePath(tableName);
    ::remove(filePath.c_str());
}

void DatasBridge::list(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    
    // Ensure directory exists
    ensure_directory(baseDir);

    JSValue arr = JS_NewArray(ctx);
    
    DIR* dir = opendir(baseDir.c_str());
    if (dir) {
        struct dirent* ent;
        int i = 0;
        while ((ent = readdir(dir)) != NULL) {
            std::string name = ent->d_name;
            if (name == "." || name == "..") continue;
            
            // Check if ends with .db
            if (name.length() > 3 && name.substr(name.length() - 3) == ".db") {
                std::string tableName = name.substr(0, name.length() - 3);
                JS_SetPropertyUint32(ctx, arr, i++, JS_NewString(ctx, tableName.c_str()));
            }
        }
        closedir(dir);
    }
    
    info.GetReturnValue().Set(arr);
}

JSValue DatasBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Dbase");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new DatasBridge();
    });

    tpl->SetProtoMethod("write", &DatasBridge::write);
    tpl->SetProtoMethod("read", &DatasBridge::read);
    tpl->SetProtoMethod("remove", &DatasBridge::remove);
    tpl->SetProtoMethod("list", &DatasBridge::list);

    return tpl->CallConstructor();
}

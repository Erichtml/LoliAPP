#include "Datas/Datas.h"
#include "SharedClipboardFile.h"
#include "qq_cleanup_posix.h"
// QQ_NATIVE_CLEANUP_V2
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
#include <chrono>
#include <condition_variable>
#include <ctime>
#include <mutex>
#include <set>
#include <thread>
#include <unordered_map>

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

namespace {

using Clock = std::chrono::steady_clock;

static const int kFlushDelayMs = 500;
static const int kWorkerTickMs = 200;

struct CacheEntry {
    std::string json;
    bool loaded = false;
    bool dirty = false;
    bool deleted = false;
    uint64_t version = 0;
    Clock::time_point lastUpdate = Clock::now();
};

struct FlushTask {
    std::string tableName;
    std::string json;
    bool deleted = false;
    uint64_t version = 0;
};

static bool read_file_to_string(const std::string& filePath, std::string& out) {
    std::ifstream ifs(filePath.c_str(), std::ios::in | std::ios::binary);
    if (!ifs.is_open()) {
        return false;
    }

    std::stringstream buffer;
    buffer << ifs.rdbuf();
    out = buffer.str();
    return true;
}

static bool write_string_to_file(const std::string& filePath, const std::string& content) {
    FILE* fp = fopen(filePath.c_str(), "w");
    if (!fp) {
        return false;
    }

    size_t written = fwrite(content.c_str(), 1, content.length(), fp);
    bool ok = (written == content.length());
    if (fclose(fp) != 0) {
        ok = false;
    }
    return ok;
}

static bool append_string_to_file(const std::string& filePath, const std::string& content) {
    FILE* fp = fopen(filePath.c_str(), "a");
    if (!fp) {
        return false;
    }

    size_t written = fwrite(content.c_str(), 1, content.length(), fp);
    bool ok = (written == content.length());
    if (fclose(fp) != 0) {
        ok = false;
    }
    return ok;
}

static std::string sanitize_log_channel(const std::string& channel) {
    std::string out;
    out.reserve(channel.size());
    for (size_t i = 0; i < channel.size(); ++i) {
        unsigned char ch = static_cast<unsigned char>(channel[i]);
        if ((ch >= 'a' && ch <= 'z') ||
            (ch >= 'A' && ch <= 'Z') ||
            (ch >= '0' && ch <= '9') ||
            ch == '_' || ch == '-') {
            out.push_back(static_cast<char>(ch));
        } else {
            out.push_back('_');
        }
    }
    if (out.empty()) {
        out = "general";
    }
    return out;
}

static std::tm get_local_tm(std::time_t ts) {
    std::tm tmValue;
    memset(&tmValue, 0, sizeof(tmValue));
    localtime_r(&ts, &tmValue);
    return tmValue;
}

static std::string build_log_file_date() {
    std::time_t now = std::time(NULL);
    std::tm tmValue = get_local_tm(now);
    char buf[32] = {0};
    snprintf(buf, sizeof(buf), "%04d-%02d-%02d",
             tmValue.tm_year + 1900,
             tmValue.tm_mon + 1,
             tmValue.tm_mday);
    return std::string(buf);
}

static std::string build_log_timestamp() {
    using SystemClock = std::chrono::system_clock;

    SystemClock::time_point now = SystemClock::now();
    std::time_t nowTime = SystemClock::to_time_t(now);
    std::tm tmValue = get_local_tm(nowTime);
    long long ms = std::chrono::duration_cast<std::chrono::milliseconds>(
        now.time_since_epoch()).count() % 1000;

    char buf[64] = {0};
    snprintf(buf, sizeof(buf), "%04d-%02d-%02d %02d:%02d:%02d.%03lld",
             tmValue.tm_year + 1900,
             tmValue.tm_mon + 1,
             tmValue.tm_mday,
             tmValue.tm_hour,
             tmValue.tm_min,
             tmValue.tm_sec,
             ms);
    return std::string(buf);
}

static std::mutex& log_file_mutex() {
    static std::mutex logMutex;
    return logMutex;
}

class DatasCacheManager {
public:
    static DatasCacheManager& instance(const std::string& baseDir) {
        static DatasCacheManager manager(baseDir);
        return manager;
    }

    void cacheWrite(const std::string& tableName, const std::string& json) {
        std::lock_guard<std::mutex> lock(mutex_);
        CacheEntry& entry = cache_[tableName];
        entry.json = json;
        entry.loaded = true;
        entry.dirty = true;
        entry.deleted = false;
        entry.version += 1;
        entry.lastUpdate = Clock::now();
        cv_.notify_one();
    }

    bool readCachedOrDisk(const std::string& tableName, std::string& outJson) {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            std::unordered_map<std::string, CacheEntry>::const_iterator it = cache_.find(tableName);
            if (it != cache_.end() && it->second.loaded) {
                if (it->second.deleted) {
                    return false;
                }
                outJson = it->second.json;
                return true;
            }
        }

        std::string content;
        if (!read_file_to_string(getFilePath(tableName), content)) {
            return false;
        }

        std::lock_guard<std::mutex> lock(mutex_);
        CacheEntry& entry = cache_[tableName];
        if (entry.loaded) {
            if (entry.deleted) {
                return false;
            }
            outJson = entry.json;
            return true;
        }

        entry.json = content;
        entry.loaded = true;
        entry.dirty = false;
        entry.deleted = false;
        entry.lastUpdate = Clock::now();
        outJson = entry.json;
        return true;
    }

    void cacheRemove(const std::string& tableName) {
        std::lock_guard<std::mutex> lock(mutex_);
        CacheEntry& entry = cache_[tableName];
        entry.json.clear();
        entry.loaded = true;
        entry.dirty = true;
        entry.deleted = true;
        entry.version += 1;
        entry.lastUpdate = Clock::now();
        cv_.notify_one();
    }

    std::vector<std::string> listTables() {
        ensure_directory(baseDir_);

        std::vector<std::string> diskTables;
        DIR* dir = opendir(baseDir_.c_str());
        if (dir) {
            struct dirent* ent;
            while ((ent = readdir(dir)) != NULL) {
                std::string name = ent->d_name;
                if (name == "." || name == "..") continue;
                if (name.length() > 3 && name.substr(name.length() - 3) == ".db") {
                    diskTables.push_back(name.substr(0, name.length() - 3));
                }
            }
            closedir(dir);
        }

        std::vector<std::pair<std::string, CacheEntry> > cacheSnapshot;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            cacheSnapshot.reserve(cache_.size());
            for (std::unordered_map<std::string, CacheEntry>::const_iterator it = cache_.begin(); it != cache_.end(); ++it) {
                cacheSnapshot.push_back(*it);
            }
        }

        std::set<std::string> result(diskTables.begin(), diskTables.end());
        for (size_t i = 0; i < cacheSnapshot.size(); ++i) {
            const std::string& tableName = cacheSnapshot[i].first;
            const CacheEntry& entry = cacheSnapshot[i].second;
            if (!entry.loaded) {
                continue;
            }
            if (entry.deleted) {
                result.erase(tableName);
            } else {
                result.insert(tableName);
            }
        }

        return std::vector<std::string>(result.begin(), result.end());
    }

    ~DatasCacheManager() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            stop_ = true;
        }
        cv_.notify_one();
        if (worker_.joinable()) {
            worker_.join();
        }
    }

    // 立即同步落盘所有脏数据，不停止后台线程；用于 App 生命周期结束时的即时 flush
    bool flushAllNow() {
        std::lock_guard<std::mutex> fence(flushMutex_);
        std::lock_guard<std::mutex> lock(mutex_);
        std::vector<FlushTask> tasks;
        collectFlushTasks(tasks, true);
        return executeFlushTasksLocked(tasks);
    }
    qq_cleanup::ReadStatus readFresh(const std::string& key, std::string& json) {
        std::lock_guard<std::mutex> fence(flushMutex_);
        std::lock_guard<std::mutex> lock(mutex_);
        return qq_cleanup::readDurableStatus(getFilePath(key), json);
    }
    bool removeDurable(const std::string& key) {
        std::lock_guard<std::mutex> fence(flushMutex_);
        std::lock_guard<std::mutex> lock(mutex_);
        CacheEntry& entry=cache_[key];
        entry.json.clear(); entry.loaded=true; entry.dirty=true; entry.deleted=true; ++entry.version;
        if(!qq_cleanup::removeDurableFile(getFilePath(key)))return false;
        // Tombstone retained: any previously collected background task fails its version check.
        entry.dirty=false;
        return true;
    }
    bool listFresh(std::vector<std::string>& keys) {
        std::lock_guard<std::mutex> fence(flushMutex_);
        return qq_cleanup::listKeys(baseDir_, keys);
    }



private:
    explicit DatasCacheManager(const std::string& baseDir)
        : baseDir_(baseDir), worker_(&DatasCacheManager::workerLoop, this) {
    }

    std::string getFilePath(const std::string& tableName) const {
        return baseDir_ + sanitize_log_channel(tableName) + ".db";
    }

    bool collectFlushTasks(std::vector<FlushTask>& tasks, bool forceAll) {
        Clock::time_point now = Clock::now();
        const std::chrono::milliseconds flushDelay(kFlushDelayMs);

        for (std::unordered_map<std::string, CacheEntry>::const_iterator it = cache_.begin(); it != cache_.end(); ++it) {
            const CacheEntry& entry = it->second;
            if (!entry.loaded || !entry.dirty) {
                continue;
            }
            if (!forceAll && (now - entry.lastUpdate) < flushDelay) {
                continue;
            }

            FlushTask task;
            task.tableName = it->first;
            task.json = entry.json;
            task.deleted = entry.deleted;
            task.version = entry.version;
            tasks.push_back(task);
        }

        return !tasks.empty();
    }

    void executeFlushTasks(const std::vector<FlushTask>& tasks) {
        std::lock_guard<std::mutex> fence(flushMutex_);
        std::lock_guard<std::mutex> lock(mutex_);
        executeFlushTasksLocked(tasks);
    }
    bool executeFlushTasksLocked(const std::vector<FlushTask>& tasks) {
        if(tasks.empty())return true;
        if(!ensure_directory(baseDir_))return false;
        bool all=true;
        for(const FlushTask& task: tasks) {
            auto it=cache_.find(task.tableName);
            if(it==cache_.end() || it->second.version!=task.version || !it->second.dirty)continue;
            bool ok=task.deleted ? qq_cleanup::removeDurableFile(getFilePath(task.tableName)) : qq_cleanup::writeDurable(getFilePath(task.tableName),task.json);
            if(ok)it->second.dirty=false;
            else {it->second.lastUpdate=Clock::now();all=false;}
        }
        return all;
    }


    void workerLoop() {
        while (true) {
            std::vector<FlushTask> tasks;
            bool shouldStop = false;

            {
                std::unique_lock<std::mutex> lock(mutex_);
                // 事件驱动 + 短兜底：cacheWrite/erase/delete 均已 notify_one，
                // 唤醒后若距上次写入不足 kFlushDelayMs 则本轮跳过，此时只能靠
                // 超时再醒——所以兜底间隔取 kFlushDelayMs+100ms，保证最坏落盘
                // 延迟（≈600ms）不劣于旧 200ms 轮询（最坏 ≈700ms），空闲时
                // 唤醒频率反而从 5 次/秒降到 1.7 次/秒。
                cv_.wait_for(lock, std::chrono::milliseconds(kFlushDelayMs + 100), [this]() {
                    return stop_;
                });

                shouldStop = stop_;
                collectFlushTasks(tasks, shouldStop);
            }

            executeFlushTasks(tasks);

            if (shouldStop) {
                break;
            }
        }
    }

    std::string baseDir_;
    std::unordered_map<std::string, CacheEntry> cache_;
    std::mutex mutex_;
    std::mutex flushMutex_;
    std::condition_variable cv_;
    bool stop_ = false;
    std::thread worker_;
};

} // namespace

std::string DatasBridge::getFilePath(const std::string& tableName) {
    return baseDir + sanitize_log_channel(tableName) + ".db";
}

// App 生命周期结束时调用，立即落盘所有 App 共享的脏缓存数据
// （DatasCacheManager 是进程级单例，这里只 flush，不销毁，避免影响其它仍在运行的 App）
void DatasBridge::ForceReleaseAll() {
    DatasCacheManager::instance("/userdisk/loli/datas/").flushAllNow();
}

std::string DatasBridge::getLogFilePath(const std::string& channel) {
    std::string safeChannel = sanitize_log_channel(channel);
    return logBaseDir + safeChannel + "/" + build_log_file_date() + ".log";
}


namespace {
static JSValue clipboardOperation(JSContext* ctx,const std::string& directory,const std::string& operation,const std::string& text) {
    if(operation!="read" && operation!="add" && operation!="remove" && operation!="clear")throw std::runtime_error("CLIPBOARD_OPERATION_INVALID");
    if(text.size()>16384)throw std::runtime_error("CLIPBOARD_TEXT_TOO_LARGE");
    if(!ensure_directory(directory))throw std::runtime_error("CLIPBOARD_DIRECTORY_UNAVAILABLE");
    SharedClipboardFile file(directory);
    std::string raw;
    bool exists=file.read(raw),legacy=false;
    if(!exists)legacy=file.readLegacy(raw);
    if(!exists && !legacy)raw="[]";
    std::string error;
    JQUTIL_NS::Bson parsed=JQUTIL_NS::Bson::parse(raw,error);
    if(!error.empty() || !parsed.is_array())throw std::runtime_error("CLIPBOARD_JSON_INVALID");
    std::vector<std::string> entries;
    const JQUTIL_NS::Bson::array& items=parsed.array_items();
    for(size_t i=0;i<items.size();++i) {
        if(!items[i].is_string())throw std::runtime_error("CLIPBOARD_ENTRY_INVALID");
        const std::string value=items[i].string_value();
        if(value.size()>16384)throw std::runtime_error("CLIPBOARD_TEXT_TOO_LARGE");
        if(entries.size()<50 && !value.empty() && std::find(entries.begin(),entries.end(),value)==entries.end())entries.push_back(value);
    }
    if(operation=="clear")entries.clear();
    if(operation=="add" || operation=="remove")entries.erase(std::remove(entries.begin(),entries.end(),text),entries.end());
    if(operation=="add" && !text.empty())entries.insert(entries.begin(),text);
    if(entries.size()>50)entries.resize(50);
    JQUTIL_NS::Bson::array array;
    for(size_t i=0;i<entries.size();++i)array.push_back(JQUTIL_NS::Bson(entries[i]));
    JQUTIL_NS::Bson result(array);
    JSValue js=JQUTIL_NS::bsonToJSValue(ctx,result);
    if(JS_IsException(js))return js;
    try {
        if(legacy)file.backupLegacy(raw);
        if(!exists || operation!="read")file.write(result.dump());
    } catch(...) { JS_FreeValue(ctx,js);throw; }
    return js;
}
}
void DatasBridge::clipboard(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx=info.GetContext();
    try {
        if(info.Length()<1 || !JS_IsString(info[0]) || (info.Length()>1 && !JS_IsString(info[1])))throw std::runtime_error("CLIPBOARD_ARGUMENT_INVALID");
        const std::string operation=JQUTIL_NS::JSValueToBson(ctx,info[0]).string_value();
        const std::string text=info.Length()>1?JQUTIL_NS::JSValueToBson(ctx,info[1]).string_value():"";
        info.GetReturnValue().Set(clipboardOperation(ctx,baseDir,operation,text));
    } catch(const std::exception& error) { info.GetReturnValue().ThrowInternalError(error.what()); }
}

void DatasBridge::write(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 2 || !JS_IsString(info[0])) {
        return;
    }

    const char* tableNameC = JS_ToCString(ctx, info[0]);
    std::string tableName = sanitize_log_channel(tableNameC ? tableNameC : "");
    JS_FreeCString(ctx, tableNameC);
    if(tableName == "tools_clipboard_history") { info.GetReturnValue().ThrowInternalError("Use Datas.clipboard for atomic TXT updates"); return; }


    JSValue data = info[1];
    
    // Convert JSValue to Bson (JSON)
    JQUTIL_NS::Bson bson = JQUTIL_NS::JSValueToBson(ctx, data);
    std::string jsonStr = bson.dump();

    DatasCacheManager::instance(baseDir).cacheWrite(tableName, jsonStr);
}

void DatasBridge::read(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_UNDEFINED);
        return;
    }

    const char* tableNameC = JS_ToCString(ctx, info[0]);
    std::string tableName = sanitize_log_channel(tableNameC ? tableNameC : "");
    JS_FreeCString(ctx, tableNameC);
    if(tableName == "tools_clipboard_history") {
        try { info.GetReturnValue().Set(clipboardOperation(ctx,baseDir,"read","")); }
        catch(const std::exception& error) { info.GetReturnValue().ThrowInternalError(error.what()); }
        return;
    }


    std::string content;
    if (!DatasCacheManager::instance(baseDir).readCachedOrDisk(tableName, content)) {
        info.GetReturnValue().Set(JS_UNDEFINED);
        return;
    }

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
    std::string tableName = sanitize_log_channel(tableNameC ? tableNameC : "");
    JS_FreeCString(ctx, tableNameC);
    if(tableName == "tools_clipboard_history") {
        try { info.GetReturnValue().Set(clipboardOperation(ctx,baseDir,"clear","")); }
        catch(const std::exception& error) { info.GetReturnValue().ThrowInternalError(error.what()); }
        return;
    }


    DatasCacheManager::instance(baseDir).cacheRemove(tableName);
}

void DatasBridge::list(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);

    std::vector<std::string> tables = DatasCacheManager::instance(baseDir).listTables();
    for (size_t i = 0; i < tables.size(); ++i) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, JS_NewString(ctx, tables[i].c_str()));
    }
    
    info.GetReturnValue().Set(arr);
}

void DatasBridge::appendLog(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 2 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_UNDEFINED);
        return;
    }

    const char* channelC = JS_ToCString(ctx, info[0]);
    std::string channel = channelC ? channelC : "";
    if (channelC) JS_FreeCString(ctx, channelC);

    std::string message;
    if (JS_IsString(info[1])) {
        const char* msgC = JS_ToCString(ctx, info[1]);
        message = msgC ? msgC : "";
        if (msgC) JS_FreeCString(ctx, msgC);
    } else if (JS_IsUndefined(info[1])) {
        message = "undefined";
    } else if (JS_IsNull(info[1])) {
        message = "null";
    } else {
        JQUTIL_NS::Bson bson = JQUTIL_NS::JSValueToBson(ctx, info[1]);
        message = bson.dump();
    }

    std::string filePath = getLogFilePath(channel);
    size_t slashPos = filePath.find_last_of('/');
    if (slashPos != std::string::npos) {
        ensure_directory(filePath.substr(0, slashPos));
    }

    std::string line = build_log_timestamp() + " [" + sanitize_log_channel(channel) + "] " + message + "\n";
    {
        std::lock_guard<std::mutex> lock(log_file_mutex());
        append_string_to_file(filePath, line);
    }

    info.GetReturnValue().Set(JS_NewString(ctx, filePath.c_str()));
}

namespace {
const char* qqMediaRoot="/userdisk/loli/qqbot-media";
static JSValue qqError(JSContext* ctx){return JS_ThrowInternalError(ctx,"QQ_NATIVE_CLEANUP_FAILED");}
static bool qqArgument(JQUTIL_NS::JQFunctionInfo& info,std::string& s){JSContext*c=info.GetContext();if(info.Length()!=1||!JS_IsString(info[0]))return false;size_t len=0;const char*p=JS_ToCStringLen(c,&len,info[0]);if(!p)return false;s.assign(p,len);JS_FreeCString(c,p);return s.find('\0')==std::string::npos;}
static bool qqKey(JQUTIL_NS::JQFunctionInfo& info,std::string& s){if(!qqArgument(info,s))return false;s=qq_cleanup::sanitizeKey(s);return !s.empty();}
static JSValue qqMediaObject(JSContext*c,const qq_cleanup::MediaEntry&e){JSValue o=JS_NewObject(c);JS_SetPropertyStr(c,o,"path",JS_NewString(c,e.path.c_str()));JS_SetPropertyStr(c,o,"size",JS_NewInt64(c,e.size));JS_SetPropertyStr(c,o,"nlink",JS_NewInt64(c,e.nlink));JS_SetPropertyStr(c,o,"exists",JS_NewBool(c,e.exists));JS_SetPropertyStr(c,o,"isFile",JS_NewBool(c,e.isFile));JS_SetPropertyStr(c,o,"isSymbolicLink",JS_NewBool(c,e.isSymbolicLink));return o;}
}
void DatasBridge::qqCleanupCapabilities(JQUTIL_NS::JQFunctionInfo &info){JSContext*c=info.GetContext();JSValue o=JS_NewObject(c);JS_SetPropertyStr(c,o,"version",JS_NewInt32(c,1));for(const char*k:{"durableStore","enumerate","noFollow"})JS_SetPropertyStr(c,o,k,JS_NewBool(c,1));JS_SetPropertyStr(c,o,"mediaRoot",JS_NewString(c,qqMediaRoot));info.GetReturnValue().Set(o);}
void DatasBridge::flush(JQUTIL_NS::JQFunctionInfo &info){info.GetReturnValue().Set(JS_NewBool(info.GetContext(),DatasCacheManager::instance(baseDir).flushAllNow()));}
void DatasBridge::readFresh(JQUTIL_NS::JQFunctionInfo &info){JSContext*c=info.GetContext();std::string key,json;if(!qqKey(info,key)){info.GetReturnValue().Set(qqError(c));return;}auto status=DatasCacheManager::instance(baseDir).readFresh(key,json);if(status==qq_cleanup::ReadStatus::Missing){info.GetReturnValue().Set(JS_UNDEFINED);return;}if(status==qq_cleanup::ReadStatus::Error){info.GetReturnValue().Set(qqError(c));return;}std::string err;auto b=JQUTIL_NS::Bson::parse(json,err);info.GetReturnValue().Set(err.empty()?JQUTIL_NS::bsonToJSValue(c,b):qqError(c));}
void DatasBridge::removeDurable(JQUTIL_NS::JQFunctionInfo &info){std::string key;bool ok=qqKey(info,key)&&DatasCacheManager::instance(baseDir).removeDurable(key);info.GetReturnValue().Set(JS_NewBool(info.GetContext(),ok));}
void DatasBridge::listFresh(JQUTIL_NS::JQFunctionInfo &info){JSContext*c=info.GetContext();std::vector<std::string>keys;if(!DatasCacheManager::instance(baseDir).listFresh(keys)){info.GetReturnValue().Set(qqError(c));return;}JSValue a=JS_NewArray(c);for(size_t i=0;i<keys.size();i++)JS_SetPropertyUint32(c,a,i,JS_NewString(c,keys[i].c_str()));info.GetReturnValue().Set(a);}
void DatasBridge::mediaList(JQUTIL_NS::JQFunctionInfo &info){JSContext*c=info.GetContext();int raw=-1;auto status=qq_cleanup::openRootChecked(qqMediaRoot,raw);qq_cleanup::Fd fd(raw);std::vector<qq_cleanup::MediaEntry>entries;if(info.Length()!=0||status==qq_cleanup::RootStatus::Error||(status!=qq_cleanup::RootStatus::Missing&&!qq_cleanup::listAt(fd.value,entries))){info.GetReturnValue().Set(qqError(c));return;}JSValue a=JS_NewArray(c);for(size_t i=0;i<entries.size();i++){entries[i].path=std::string(qqMediaRoot)+"/"+entries[i].path;JS_SetPropertyUint32(c,a,i,qqMediaObject(c,entries[i]));}info.GetReturnValue().Set(a);}
void DatasBridge::mediaInspect(JQUTIL_NS::JQFunctionInfo &info){JSContext*c=info.GetContext();std::string p,n;qq_cleanup::MediaEntry e;int raw=-1;auto status=qq_cleanup::openRootChecked(qqMediaRoot,raw);qq_cleanup::Fd fd(raw);if(!qqArgument(info,p)||!qq_cleanup::flatName(qqMediaRoot,p,n)||status==qq_cleanup::RootStatus::Error||(status!=qq_cleanup::RootStatus::Missing&&!qq_cleanup::inspectAt(fd.value,n,e))){info.GetReturnValue().Set(qqError(c));return;}e.path=p;info.GetReturnValue().Set(qqMediaObject(c,e));}
void DatasBridge::mediaRemove(JQUTIL_NS::JQFunctionInfo &info){std::string p,n;qq_cleanup::Fd fd(qq_cleanup::openRoot(qqMediaRoot));bool ok=qqArgument(info,p)&&qq_cleanup::flatName(qqMediaRoot,p,n)&&fd.value>=0&&qq_cleanup::removeAt(fd.value,n);info.GetReturnValue().Set(JS_NewBool(info.GetContext(),ok));}

JSValue DatasBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Dbase");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new DatasBridge();
    });

    tpl->SetProtoMethod("write", &DatasBridge::write);
    tpl->SetProtoMethod("read", &DatasBridge::read);
    tpl->SetProtoMethod("remove", &DatasBridge::remove);
    tpl->SetProtoMethod("list", &DatasBridge::list);
    tpl->SetProtoMethod("appendLog", &DatasBridge::appendLog);
    tpl->SetProtoMethod("clipboard", &DatasBridge::clipboard);
    tpl->SetProtoMethod("qqCleanupCapabilities", &DatasBridge::qqCleanupCapabilities);
    tpl->SetProtoMethod("flush", &DatasBridge::flush);
    tpl->SetProtoMethod("readFresh", &DatasBridge::readFresh);
    tpl->SetProtoMethod("removeDurable", &DatasBridge::removeDurable);
    tpl->SetProtoMethod("listFresh", &DatasBridge::listFresh);
    tpl->SetProtoMethod("mediaList", &DatasBridge::mediaList);
    tpl->SetProtoMethod("mediaInspect", &DatasBridge::mediaInspect);
    tpl->SetProtoMethod("mediaRemove", &DatasBridge::mediaRemove);

    return tpl->CallConstructor();
}

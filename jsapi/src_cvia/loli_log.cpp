#include "loli_log.h"
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cerrno>
#include <cstring>
#include <ctime>
#include <mutex>
#include <fcntl.h>

static FILE*      g_logFp    = nullptr;
static std::mutex g_logMtx;
static int        g_logLevel = LOG_FATAL;

// 单个日志文件大小上限：超过后自动轮转（重命名 .1），防止日志无限增长写满磁盘
static const long LOG_FILE_MAX_BYTES = 2 * 1024 * 1024;  // 2MB

static const char* levelStr(int lv) {
    switch (lv) {
        case LOG_ALL:   return "A";
        case LOG_ERR:   return "E";
        case LOG_FATAL: return "F";
        default:        return "?";
    }
}

void loli_log_init() {
    std::lock_guard<std::mutex> lk(g_logMtx);
    if (g_logFp) return;
    ::system("mkdir -p /userdata/applog 2>/dev/null");
    g_logFp = fopen(LOLI_LOG_PATH, "a");
    if (!g_logFp) {
        fprintf(stderr, "[loli] 无法打开日志文件: %s\n", strerror(errno));
    } else {
        // 启动时若日志文件已超限则轮转（重命名保留一份旧档，再开新文件）
        long sz = 0;
        if (fseek(g_logFp, 0, SEEK_END) == 0) {
            sz = ftell(g_logFp);
        }
        if (sz > LOG_FILE_MAX_BYTES) {
            fclose(g_logFp);
            g_logFp = nullptr;
            ::rename(LOLI_LOG_PATH, (std::string(LOLI_LOG_PATH) + ".1").c_str());
            g_logFp = fopen(LOLI_LOG_PATH, "a");
        }
    }
    FILE *lf = fopen("/userdata/applog/loglevel", "r");
    if (lf) {
        int saved = LOG_FATAL;
        if (fscanf(lf, "%d", &saved) == 1 && saved >= 0 && saved <= 2)
            g_logLevel = saved;
        fclose(lf);
        fprintf(stderr, "[loli] 日志等级从文件读取: %d (%s)\n", g_logLevel, levelStr(g_logLevel));
    } else {
        fprintf(stderr, "[loli] /userdata/applog/loglevel 不存在，使用默认等级: %d (%s)\n",
                g_logLevel, levelStr(g_logLevel));
    }
    if (g_logFp) {
        time_t t = time(nullptr);
        char tb[64];
        strftime(tb, sizeof(tb), "%Y-%m-%d %H:%M:%S", localtime(&t));
        fprintf(g_logFp, "\n=== LoliAPP S6 启动 %s  日志等级=%d (%s) ===\n",
                tb, g_logLevel, levelStr(g_logLevel));
        fflush(g_logFp);
    }
}

void loli_log_l(int level, const char *fmt, ...) {
    if (level < g_logLevel) return;
    char buf[2048];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    std::lock_guard<std::mutex> lk(g_logMtx);
    fprintf(stderr, "[%s] %s\n", levelStr(level), buf);
    if (g_logFp) {
        // 写入前检查大小：超限则轮转（重命名旧档，开新文件），避免日志文件无限增长
        long sz = 0;
        if (fseek(g_logFp, 0, SEEK_END) == 0) sz = ftell(g_logFp);
        if (sz > LOG_FILE_MAX_BYTES) {
            fclose(g_logFp);
            g_logFp = nullptr;
            ::rename(LOLI_LOG_PATH, (std::string(LOLI_LOG_PATH) + ".1").c_str());
            g_logFp = fopen(LOLI_LOG_PATH, "a");
        }
        if (g_logFp) {
            fprintf(g_logFp, "[%s] %s\n", levelStr(level), buf);
            fflush(g_logFp);
        }
    }
}

void loli_set_log_level(int level) {
    if (level < 0) level = 0;
    if (level > 2) level = 2;
    {
        std::lock_guard<std::mutex> lk(g_logMtx);
        g_logLevel = level;
    }
    FILE *lf = fopen("/userdata/applog/loglevel", "w");
    if (lf) {
        fprintf(lf, "%d\n", level);
        fclose(lf);
    }
    LOG_E("[Log] 日志等级已设置为 %d (%s)", level, levelStr(level));
}

int loli_get_log_level() {
    return g_logLevel;
}

int loli_log_open_child_stderr() {
    // 与 loli_log_init 相同的日志文件，O_APPEND 保证并发追加安全
    return open(LOLI_LOG_PATH,
                O_WRONLY | O_CREAT | O_APPEND, 0644);
}
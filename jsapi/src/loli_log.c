/**
 * loli_log.c — LoliAPP 统一日志系统实现
 *
 * 日志写入 /userdata/applog/loli_s6_dev.txt
 * 日志等级从 /userdata/applog/loglevel 读取
 */
#include "loli_log.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <sys/time.h>
#include <pthread.h>
#include <sys/stat.h>
#include <errno.h>

#define LOG_FILE    "/userdata/applog/loli_s6_dev.txt"
#define LEVEL_FILE  "/userdata/applog/loglevel"
#define LOG_DIR     "/userdata/applog"
#define MAX_LOG_LINE 2048

static int g_log_level = LOG_ERROR;  // 默认只记录ERROR，调试时改为LOG_DEBUG
static FILE* g_log_fp = NULL;
static pthread_mutex_t g_log_mutex = PTHREAD_MUTEX_INITIALIZER;
static int g_initialized = 0;

// 确保目录存在
static void ensure_dir(const char* path) {
    struct stat st;
    if (stat(path, &st) != 0) {
        mkdir(path, 0755);
    }
}

// 从文件读取日志等级
static void load_log_level(void) {
    FILE* f = fopen(LEVEL_FILE, "r");
    if (f) {
        int level = LOG_DEBUG;
        if (fscanf(f, "%d", &level) == 1) {
            if (level >= LOG_NET && level <= LOG_ERROR) {
                g_log_level = level;
            }
        }
        fclose(f);
    }
}

void loli_log_init(void) {
    if (g_initialized) return;

    pthread_mutex_lock(&g_log_mutex);
    if (g_initialized) {
        pthread_mutex_unlock(&g_log_mutex);
        return;
    }

    ensure_dir(LOG_DIR);
    load_log_level();

    g_log_fp = fopen(LOG_FILE, "a");
    if (!g_log_fp) {
        fprintf(stderr, "[loli_log] 打开日志文件失败: %s\n", strerror(errno));
    }

    g_initialized = 1;
    pthread_mutex_unlock(&g_log_mutex);

    // 记录启动信息
    loli_log_l(LOG_INFO, "system", "===== 日志系统初始化完成 (level=%d) =====", g_log_level);
}

void loli_set_log_level(int level) {
    if (level < LOG_NET) level = LOG_NET;
    if (level > LOG_ERROR) level = LOG_ERROR;
    g_log_level = level;

    // 持久化
    FILE* f = fopen(LEVEL_FILE, "w");
    if (f) {
        fprintf(f, "%d\n", level);
        fclose(f);
    }
}

int loli_get_log_level(void) {
    return g_log_level;
}

void loli_log_l(int level, const char* module, const char* fmt, ...) {
    if (level < g_log_level) return;
    if (!g_initialized) loli_log_init();

    // 获取时间戳
    struct timeval tv;
    gettimeofday(&tv, NULL);
    struct tm tm_info;
    localtime_r(&tv.tv_sec, &tm_info);

    // 等级标签
    const char* level_str;
    switch (level) {
        case LOG_NET:   level_str = "N"; break;
        case LOG_DEBUG: level_str = "D"; break;
        case LOG_INFO:  level_str = "I"; break;
        case LOG_WARN:  level_str = "W"; break;
        case LOG_ERROR: level_str = "E"; break;
        default:        level_str = "?"; break;
    }

    // 格式化日志行
    char line[MAX_LOG_LINE];
    int prefix_len = snprintf(line, sizeof(line), "[%04d-%02d-%02d %02d:%02d:%02d.%03d][%s][%s] ",
        tm_info.tm_year + 1900, tm_info.tm_mon + 1, tm_info.tm_mday,
        tm_info.tm_hour, tm_info.tm_min, tm_info.tm_sec,
        (int)(tv.tv_usec / 1000),
        level_str,
        module ? module : "?");

    if (prefix_len < 0 || prefix_len >= (int)sizeof(line)) return;

    // 格式化用户消息
    va_list args;
    va_start(args, fmt);
    int msg_len = vsnprintf(line + prefix_len, sizeof(line) - prefix_len, fmt, args);
    va_end(args);

    if (msg_len < 0) return;

    // 添加换行
    int total = prefix_len + msg_len;
    if (total < (int)sizeof(line) - 1) {
        line[total] = '\n';
        line[total + 1] = '\0';
        total++;
    } else {
        line[sizeof(line) - 2] = '\n';
        line[sizeof(line) - 1] = '\0';
        total = sizeof(line) - 1;
    }

    // 写入文件
    pthread_mutex_lock(&g_log_mutex);
    if (g_log_fp) {
        fwrite(line, 1, total, g_log_fp);
        fflush(g_log_fp);
    }
    pthread_mutex_unlock(&g_log_mutex);

    // ERROR 同时输出到 stderr
    if (level >= LOG_ERROR) {
        fwrite(line, 1, total, stderr);
    }
}

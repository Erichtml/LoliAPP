/**
 * loli_log.h — LoliAPP S6 运行时日志工具
 *
 * 日志等级（默认 ERROR，只记录最严重的）：
 *   LOG_DEBUG = 0  所有调试信息
 *   LOG_INFO  = 1  普通运行信息
 *   LOG_WARN  = 2  警告信息
 *   LOG_ERROR = 3  仅错误（默认）
 *
 * 持久化：等级保存在 /userdata/applog/loglevel
 */
#pragma once
#include <cstdarg>

#define LOG_DEBUG 0
#define LOG_INFO  1
#define LOG_WARN  2
#define LOG_ERROR 3

void loli_log_init();
void loli_log_l(int level, const char* fmt, ...) __attribute__((format(printf, 2, 3)));
void loli_set_log_level(int level);  // 同时写入持久化文件
int  loli_get_log_level();

// 便捷宏
#define LOG_D(fmt,...) loli_log_l(LOG_DEBUG, fmt, ##__VA_ARGS__)
#define LOG_I(fmt,...) loli_log_l(LOG_INFO,  fmt, ##__VA_ARGS__)
#define LOG_W(fmt,...) loli_log_l(LOG_WARN,  fmt, ##__VA_ARGS__)
#define LOG_E(fmt,...) loli_log_l(LOG_ERROR, fmt, ##__VA_ARGS__)

// Video 模块专用宏（INFO 级别，带前缀）
#define VLOG(fmt,...)   loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_D(fmt,...) loli_log_l(LOG_DEBUG, "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_W(fmt,...) loli_log_l(LOG_WARN,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_E(fmt,...) loli_log_l(LOG_ERROR, "[Video] " fmt, ##__VA_ARGS__)

// 兼容旧代码
#define loli_log(fmt,...) loli_log_l(LOG_INFO, fmt, ##__VA_ARGS__)
#define LOLI_LOG(fmt,...) loli_log_l(LOG_INFO, fmt, ##__VA_ARGS__)

// Video 模块带前缀的日志宏（方便日志过滤）
#define VLOG_D(fmt,...) loli_log_l(LOG_DEBUG, "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_I(fmt,...) loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_W(fmt,...) loli_log_l(LOG_WARN,  "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_E(fmt,...) loli_log_l(LOG_ERROR, "[Video] " fmt, ##__VA_ARGS__)
// 兼容旧代码的 VLOG（INFO级别）
#define VLOG(fmt,...)   loli_log_l(LOG_INFO,  "[Video] " fmt, ##__VA_ARGS__)

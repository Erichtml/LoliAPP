/**
 * loli_log.h — LoliAPP 统一日志系统
 *
 * 日志等级（level >= current_log_level 时才写入文件）：
 *   LOG_NET   = 0  网络请求/响应
 *   LOG_DEBUG = 1  调试信息（详细）
 *   LOG_INFO  = 2  普通运行信息
 *   LOG_WARN  = 3  警告
 *   LOG_ERROR = 4  错误（默认等级）
 *
 * 使用方式：
 *   1. 在源文件顶部定义模块名：#define LOG_MODULE "ModuleName"
 *   2. 直接使用宏：LOG_D("detail: %s", value);  // 输出: [D][ModuleName] detail: xxx
 *
 * 示例：current=0 → 0~4 全记录；current=1 → 1~4；current=4 → 仅 ERROR。
 * 持久化：等级保存在 /userdata/applog/loglevel
 */
#pragma once
#ifdef __cplusplus
#include <cstdarg>
#else
#include <stdarg.h>
#endif

#define LOG_NET    0
#define LOG_DEBUG  1
#define LOG_INFO   2
#define LOG_WARN   3
#define LOG_ERROR  4

#ifdef __cplusplus
extern "C" {
#endif

void loli_log_init(void);
void loli_log_l(int level, const char* module, const char* fmt, ...) __attribute__((format(printf, 3, 4)));
void loli_set_log_level(int level);
int  loli_get_log_level(void);

#ifdef __cplusplus
}
#endif

// 模块名默认值（源文件可 #define LOG_MODULE "XXX" 覆盖）
#ifndef LOG_MODULE
#define LOG_MODULE "?"
#endif

// 统一日志宏（自动带模块标识）
#define LOG_N(fmt,...) loli_log_l(LOG_NET,   LOG_MODULE, fmt, ##__VA_ARGS__)
#define LOG_D(fmt,...) loli_log_l(LOG_DEBUG, LOG_MODULE, fmt, ##__VA_ARGS__)
#define LOG_I(fmt,...) loli_log_l(LOG_INFO,  LOG_MODULE, fmt, ##__VA_ARGS__)
#define LOG_W(fmt,...) loli_log_l(LOG_WARN,  LOG_MODULE, fmt, ##__VA_ARGS__)
#define LOG_E(fmt,...) loli_log_l(LOG_ERROR, LOG_MODULE, fmt, ##__VA_ARGS__)

// 兼容旧代码（VLOG 映射到 Video 模块）
#define VLOG(fmt,...)   loli_log_l(LOG_INFO,  "Video", fmt, ##__VA_ARGS__)
#define VLOG_D(fmt,...) loli_log_l(LOG_DEBUG, "Video", fmt, ##__VA_ARGS__)
#define VLOG_I(fmt,...) loli_log_l(LOG_INFO,  "Video", fmt, ##__VA_ARGS__)
#define VLOG_W(fmt,...) loli_log_l(LOG_WARN,  "Video", fmt, ##__VA_ARGS__)
#define VLOG_E(fmt,...) loli_log_l(LOG_ERROR, "Video", fmt, ##__VA_ARGS__)

// 兼容旧代码
#define loli_log(fmt,...) loli_log_l(LOG_DEBUG, LOG_MODULE, fmt, ##__VA_ARGS__)
#define LOLI_LOG(fmt,...) loli_log_l(LOG_DEBUG, LOG_MODULE, fmt, ##__VA_ARGS__)

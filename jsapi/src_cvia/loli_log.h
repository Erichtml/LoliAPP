/**
 * loli_log.h — LoliAPP S6 运行时日志工具（3 级日志体系）
 *
 * 日志等级（level >= current_log_level 时才写入文件）：
 *   LOG_ALL   = 0  全部日志（网络/调试/信息/警告全记录）
 *   LOG_ERR   = 1  错误日志，但不影响运行（可恢复错误/警告）
 *   LOG_FATAL = 2  致命错误：无法运行或工作（默认等级，仅记致命）
 *
 * 示例：current=0 → 全记录；current=1 → 只记错误与致命；current=2 → 仅致命。
 * 持久化：等级保存在 /userdata/applog/loglevel（0~2）
 *
 * 数据库（Datas）操作约定：任何等级下正常工作不汇报，只记错误（LOG_ERR/LOG_FATAL）。
 * 日志文件：统一输出到 /userdata/applog/loli_cvia_dev.txt（全部模块共用，见 LOLI_LOG_PATH），
 *           单文件超 2MB 自动轮转（重命名 .1），防止写满磁盘。
 */
#pragma once
#include <cstdarg>

// 平台统一日志文件（全部模块/子进程 stderr 都合并写入此文件）
#define LOLI_LOG_PATH "/userdata/applog/loli_cvia_dev.txt"

#define LOG_ALL    0
#define LOG_ERR    1
#define LOG_FATAL  2

void loli_log_init();
void loli_log_l(int level, const char* fmt, ...) __attribute__((format(printf, 2, 3)));
void loli_set_log_level(int level);
int  loli_get_log_level();

// 子进程 stderr 重定向到日志文件（Audio 模块用）
int  loli_log_open_child_stderr();

// 便捷宏（按 3 级体系重映射）
#define LOG_N(fmt,...) loli_log_l(LOG_ALL,   fmt, ##__VA_ARGS__)  // 网络细节 → 全部级
#define LOG_D(fmt,...) loli_log_l(LOG_ALL,   fmt, ##__VA_ARGS__)  // 调试细节 → 全部级
#define LOG_I(fmt,...) loli_log_l(LOG_ALL,   fmt, ##__VA_ARGS__)  // 信息     → 全部级
#define LOG_W(fmt,...) loli_log_l(LOG_ERR,   fmt, ##__VA_ARGS__)  // 警告     → 错误级
#define LOG_E(fmt,...) loli_log_l(LOG_ERR,   fmt, ##__VA_ARGS__)  // 错误     → 错误级
#define LOG_F(fmt,...) loli_log_l(LOG_FATAL, fmt, ##__VA_ARGS__)  // 致命     → 致命级

// Video 模块专用宏
#define VLOG(fmt,...)   loli_log_l(LOG_ALL,   "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_D(fmt,...) loli_log_l(LOG_ALL,   "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_I(fmt,...) loli_log_l(LOG_ALL,   "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_W(fmt,...) loli_log_l(LOG_ERR,   "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_E(fmt,...) loli_log_l(LOG_ERR,   "[Video] " fmt, ##__VA_ARGS__)
#define VLOG_F(fmt,...) loli_log_l(LOG_FATAL, "[Video] " fmt, ##__VA_ARGS__)

// 兼容旧代码（映射到全部级）
#define loli_log(fmt,...) loli_log_l(LOG_ALL, fmt, ##__VA_ARGS__)
#define LOLI_LOG(fmt,...) loli_log_l(LOG_ALL, fmt, ##__VA_ARGS__)

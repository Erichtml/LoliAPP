# Debug Session: chaty-send-fail [OPEN]

## 症状
- 前端连接后发送消息失败。
- 连接建立后十多秒被服务端踢下线。
- 用户怀疑后端已炸。

## 初始假设
- H1: `ui/src/pages/apps/chaty.py` 在启动或处理连接时抛异常，导致服务端根本不可用或连接中途崩溃。
- H2: 新增的可靠投递 `message_batch/msg_ack` 机制与客户端协议不一致，客户端没有正确回 ACK，5 秒重试 3 次后被服务端主动断开。
- H3: 服务端把 `notice/meta_event/reply` 也错误地走了“等待 ACK 的消息队列”，造成连接建立阶段就进入超时重试和踢线。
- H4: `online_status_loop`、离线消息补发或会话清理逻辑有异常，导致连接建立后后台任务报错并触发断连。
- H5: 前端 `chaty.js` 对新包型 `message_batch`、`online_status`、`msg_ack` 的处理存在运行时错误，表现为“发送失败”和随后掉线。

## 计划
- 收集服务端启动日志和运行日志。
- 收集前端相关代码路径与协议处理路径。
- 先确认是“服务端崩溃”还是“协议超时踢线”。
- 基于证据做最小修复，再二次验证。

## 证据与结论
- 本地 `ui/src/pages/apps/chaty.py` 可正常启动，排除“启动即炸”。
- 远程服务器运行，调试埋点无法回传到本机 `127.0.0.1:7777`，未收集到远程 NDJSON 日志。
- 代码链路检查发现：前台 `chatyMixin` 已处理 `message_batch` 并发送 `msg_ack`，但后台 `chatyBgMixin` 未处理 `message_batch`/`online_status`。
- 页面默认走后台 WebSocket，因后台引擎未回 ACK，服务端会按 `RETRY_TIMEOUT=5`、`MAX_RETRIES=3` 触发重试并在约 15 秒后断开。

## 当前判断
- H1: 否，未见启动崩溃。
- H2: 是，后台协议未跟上可靠投递改造。
- H3: 暂无证据支持是 notice/meta_event 被错误纳入 ACK 队列。
- H4: 次要，非主因。
- H5: 是，后台引擎运行时缺失 `message_batch` 处理。

## 二次证据
- 用户提供服务端日志：`[DEBUG] 收到 [60:7d:09:cb:2f:a9] 的请求: action=send_private_msg`
- 紧接着报错：`[DEBUG] [60:7d:09:cb:2f:a9] 处理消息失败: local variable 'state' referenced before assignment`
- 代码定位：`handle_client_message()` 的 `msg_ack` 分支把 `delivery_states.get(token)` 赋给了局部变量 `state`，导致该函数内后续访问全局 `state["next_seq"]` 时触发 Python 局部变量遮蔽错误。

## 最终根因
- 主根因：服务端 `ui/src/pages/apps/chaty.py` 中 `handle_client_message()` 的局部变量遮蔽全局 `state`，发送私聊/群聊时直接异常，前端因收不到发送回执而一直停在“发送中”。
- 次根因：后台引擎之前缺少 `message_batch/msg_ack`，已在 `chaty.js` 修复。

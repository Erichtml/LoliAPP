[OPEN] Chaty disconnect after auth

## Session
- id: `chaty-disconnect`
- started_at: `2026-06-06`
- symptom: `auth_password` 成功后客户端很快断开，服务端打印离线

## Hypotheses
- H1: 服务端在密码认证成功后发送了某个客户端无法解码/处理的包，客户端主动断开。
- H2: 同一连接上的发送时序仍有竞态，导致底层 websocket 在连续回包后异常关闭。
- H3: 客户端在收到某个回包后把内部状态置坏，随后心跳或后续请求触发主动断开。
- H4: 服务端 `finally` 路径被某个异常提前触发，但异常未在当前日志里充分暴露。

## Plan
- 启动 Debug Server
- 给服务端关键发送/关闭路径加埋点
- 给客户端后台引擎关键收包/断开路径加埋点
- 复现一次并对照证据确认根因

## Notes
- 由于服务端部署在远程环境，服务端埋点改为直接写 `.dbg/trace-chaty-disconnect.ndjson`
- 客户端埋点暂时保留 HTTP 上报路径，优先先用服务端文件日志判断是谁先关闭连接

# LoliAPP 统一 API 网关

这是独立服务器程序，不放进AMR，不承载QQ/NapCat。运行源由维护工程 `scripts/export-loliapp-gateway.mjs --target loli` 按白名单导出，生成文件禁止在这里手改；source-index记录源文件、版本、commit、未提交状态和SHA256。生成器仍由维护工程负责。

## 管理与范围

- `https://luoli.tesbin.top:10003/admin/`：统一网关管理网页。
- `https://luoli.tesbin.top:10002/admin/`：反馈管理；`qq.tesbin.top:10002`保持原控制面。
- 网易云、QQ音乐、番茄、B站、Chaty、第三方账号认证六项；漫画默认停用且没有兼容上游，不计作完成。
- 网页修改上游后保存成功才生效，新请求立即用新地址，在途请求保持原地址，WS重连切换。新地址须路径、参数和响应协议兼容，不能仅改地址解决不兼容。
- 客户端版本低于kashic最新稳定版返回426 / CLIENT_VERSION_TOO_LOW；最新来源超过允许缓存时间不可达时返回503，不静默放行。
- 管理员凭据和会话独立，不复用QQ设备Token或发布Key。不得开放成任意URL代理；公网地址/DNS与业务路径均校验。

## 新服务器部署（Linux / Node20+）

1. 安装依赖：在本目录运行 `npm install --omit=dev`。ws版本固定在package.json；其余为Node标准库。
2. 在服务器私有目录创建真实gateway.env，根据 `deploy/gateway.env.example` 替换全部占位符。用户名、至少12位密码、至少32位随机session secret必须配置。设置权限0600，数据目录0700并归服务账号；不要把真实配置复制到仓库。
3. 服务只监听127.0.0.1:10005。按 `deploy/calculator-api-gateway.service` 创建专用低权限账号、安装服务并调整真实release/current路径。源码755/644，父目录需允许该账号必要的穿越；run/backup和数据仍保持受限。
4. `deploy/calculator-support.gateway.conf` 是本项目已有反馈服务（回环10004）和已有luoli证书的路由模板，不是无条件覆盖所有站点的配置。先备份并核验现站点。`nginx -t`通过后才能reload，不能动独立qq虚拟主机。
5. `compat/support/` 是反馈服务的两个管理Origin兼容文件，仅能放回既有反馈工程的对应路径，不能单独运行。部署前核对原版本与依赖，不覆盖状态数据库。给反馈独立env添加精确 `CALCULATOR_SUPPORT_ADMIN_ORIGINS=https://luoli.tesbin.top:10002`，支付PUBLIC_ORIGIN仍10003。
6. 检查systemd active、本地10005健康、公网10003管理/业务、10002反馈管理和原10003反馈设备/支付路由。真实账号登录/扫码与真机播放阅读需另外验收。

## 验证边界

2026-10-11生产样例通过搜索/榜单、三类播放地址、番茄目录和正文、B站二维码、ChatyWSS握手、双后台登录保存读回和旧版426。认证空凭据返回失败，仅说明协议到达，不等于真实登录成功。第三方会话续期、Chaty消息/恢复、真机弹窗和播放阅读仍未验证；漫画暂缓。不得用这些样例声称永久可用。

初始若干沿用上游为HTTP/WS明文；客户端到本服务器HTTPS/WSS。网页明确提示，不宣称全链路加密。仓库不含线上环境、密钥、会话、反馈数据、QQ数据或node_modules。

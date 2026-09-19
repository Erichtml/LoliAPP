# 笔上 QQ：Falcon 落地说明

> 资料类型：本项目实现整理
>
> 事实来源：当前仓库代码、测试和交接文档；官方 Falcon API 仅作为接口背景

## 项目定位

笔上 QQ 是运行在词典笔上的独立 Falcon AMR（应用包）。设备端只负责界面、设备通信和用户操作；QQNT/NapCat 运行在 Worker 所在的电脑或 Linux 节点，控制面负责设备、授权、更新、媒体和 OneBot 路由。

```text
词典笔 AMR
  ├─ Vue/Falcon 页面
  ├─ Native Bridge
  └─ HTTP + WebSocket
        ↓
Node.js 控制面
        ↓
NapCat Worker
        ↓
NapCat / QQNT / QQ 网络
```

## 包身份

| 项目 | 当前值 |
|---|---|
| 名称 | `笔上QQ` |
| AppID | `device/package.json` 中的值 |
| 版本 | `device/package.json` 中的值 |
| 页面配置 | `device/src/app.json` |
| 应用入口 | `device/src/app.js` |
| 构建产物 | `device/dist/*.amr` |

## 设备端页面

| 页面名 | 文件 | 作用 |
|---|---|---|
| `index` | `device/src/pages/index/index.vue` | 读取设备身份、检查更新、授权并决定后续入口 |
| `login` | `device/src/pages/login.vue` | 第三方账号登录、NapCat 部署、二维码和登录状态 |
| `service` | `device/src/pages/service.vue` | 控制面地址与服务状态 |
| `shop` | `device/src/pages/shop.vue` | 套餐、订阅和订单 |
| `apps_qqbot` | `device/src/pages/apps/qqbot.vue` | QQ 会话、消息和 OneBot 能力 |
| `tools_advanced_api` | `device/src/pages/tools/advanced-api.vue` | 结构化调用高级 Action |
| `tools_camera` | `device/src/pages/tools/camera.vue` | 相机探测、预览、拍照和录像 |
| `tools_keyboard` | `device/src/pages/tools/keyboard.vue` | 内置键盘和输入编辑 |
| `tools_gallery` | `device/src/pages/tools/gallery.vue` | 图片、视频浏览 |
| `tools_video` | `device/src/pages/tools/video.vue` | 视频播放 |
| `tools_diagnostics` | `device/src/pages/tools/diagnostics.vue` | 脱敏诊断 |
| `tools_media_confirm` | `device/src/pages/tools/media-confirm.vue` | 媒体发送前确认 |
| `tools_file_picker` | `device/src/pages/tools/file-picker.vue` | 文件选择与路径边界 |
| `tools_capabilities` | `device/src/pages/tools/capabilities.vue` | 能力探测和结果展示 |

## 推荐阅读顺序

1. [设备端架构](设备端架构.md)
2. [Falcon 生命周期与路由](Falcon生命周期与路由.md)
3. [授权、账号与更新](授权账号与更新.md)
4. [QQ 与 NapCat Worker](<QQ与NapCat Worker.md>)
5. [媒体、键盘与设备能力](媒体键盘与设备能力.md)
6. [验证边界与未完成项](验证边界与未完成项.md)

## 与官方文档的对应关系

- Falcon 生命周期：`official/app/life.md`
- 全局、应用和页面对象：`official/app/global.md`
- 页面导航：`official/app/event/jump.md`、`official/jsapi/system/falcon/nav.md`
- 全局事件：`official/app/event/global.md`
- 模拟器与调试：`official/app/simulator/intro.md`、`official/debug/chrome/chrome.md`
- 更新与包管理：`official/jsapi/system/falcon/updater.md`、`official/jsapi/system/falcon/pm.md`

## 状态约定

- `代码存在`：当前源码中可以定位到实现。
- `自动化验证`：有单元、契约、构建或桌面预览证据。
- `真机待验证`：需要对应词典笔、Native Bridge 或实际设备节点。
- `扫码后待验证`：需要手机 QQ 或真实 NapCat 登录态。

本目录不把“源码存在”写成“真机已通过”。

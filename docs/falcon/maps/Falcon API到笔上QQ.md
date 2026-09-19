# Falcon API 到笔上 QQ

| Falcon 能力 | 笔上 QQ 代码 | 用途 | 状态 |
|---|---|---|---|
| App 生命周期 | `device/src/app.js` | Bridge、视口、前后台事件 | 代码存在；验证按矩阵 |
| Page 基类 | `device/src/base-page.js` | 页面生命周期和监听清理 | 自动化覆盖部分路径 |
| `$falcon.navTo` | 各页面 `open*` 方法、`login.vue`、`qqbot.vue` | 页面/应用跳转 | 代码存在 |
| `$falcon.on/off/trigger` | 键盘、登录、QQ 后台运行时 | 全局事件和结果回传 | 自动化/真机分开记录 |
| `$falcon.$app` / `page.finish` | 页面返回和应用退出封装 | 资源释放 | 代码存在 |
| `global` JSAPI | `device/src/res/falcon-global.js`、`device/src/res/device-runtime.js` | 访问 Native 全局模块 | 桌面缺失时降级 |
| `fs/storage/sqlite` | 设备运行时和本地数据模块 | 配置、缓存和状态 | 取决于目标 Bridge |
| `http` / WebSocket | `cloud-api.js`、`cloud-session.js` | 控制面与 Worker 通信 | 协议测试覆盖 |
| `updater` | `app-update-controller.js` | 更新检查和安装 | 真机安装需单独验证 |
| UI 组件 | `device/src/pages/**/*.vue` | 设备端界面 | 桌面/真机分开验证 |

## 解释

这张表是导航索引，不是第二份 API 实现。具体参数以 `official/` 页面和当前代码为准；状态以测试与真机矩阵为准。

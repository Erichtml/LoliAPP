# Falcon 生命周期与路由在笔上 QQ 中的落地

> 资料类型：官方 API 与本项目代码的映射

## 生命周期映射

| Falcon 概念 | 笔上 QQ 实现 | 说明 |
|---|---|---|
| `App.onLaunch` | `device/src/app.js` | 初始化 Bridge、设备 profile 和页面基类 |
| `App.onShow` | `device/src/app.js` | 发出 `bixia_app_show`，恢复前台相关逻辑 |
| `App.onHide` | `device/src/app.js` | 发出 `bixia_app_hide`，暂停或清理前台逻辑 |
| 页面 `onLoad` | 各页面组件/`BasePage` | 首次创建时设置数据和根组件 |
| 页面 `onShow` | 登录页、QQ 页等 | 恢复轮询、连接和可见状态 |
| 页面 `onHide` | 登录页、QQ 页等 | 停止轮询、释放监听或保存状态 |
| `onUnload` | 页面自身清理逻辑 | 解除事件、定时器和临时资源 |

## 路由调用

官方 `$falcon.navTo(target, options)` 在项目中主要用于：

- `index → login/service/shop/apps_qqbot`；
- 登录页与键盘页之间传递文本；
- 媒体确认页返回图库、QQ 会话或播放器；
- 桌面预览和隐藏页面之间的状态跳转。

页面关闭使用 `$page.finish()` 或 `$falcon.closePageBy*` 的封装，具体权限由页面和运行时决定。

## 入口状态机

```text
首次使用
  ↓
用户名与设备身份
  ↓
更新检查
  ├─ 可延迟错误 → 继续授权
  └─ 平台/签名/安装错误 → 阻断并显示原因
  ↓
设备授权
  ├─ pending/expired/frozen/disabled/revoked → 停止并清理会话
  └─ allowed → 查询账号、订阅和实例
  ↓
账号/订阅/实例分流
  ├─ 缺账号或需登录 → login
  ├─ 会员无效 → shop
  └─ 其余 → 登录页继续推进或进入 QQ
```

该状态机的设备端入口位于 `device/src/pages/index/index.vue`，分流判断位于 `device/src/res/account-runtime.js`。

## 事件使用约定

全局事件必须成对执行 `on/off`。后台 QQ 消息、键盘返回值和媒体结果都通过事件或短生命周期回调传递；页面离开时必须解除监听，避免重复触发和内存泄漏。

## 计算器入口关系

当前计算器源码位于 `ui`，桌面卡片通过 `$falcon.navTo('index', ...)` 打开计算器页。它与当前 `device/src/app.json` 的笔上 QQ 路由不是同一份页面配置，集成状态见 [计算器源码映射](../calculator/源码映射.md)。

## 官方参考

- [应用生命周期](../official/app/life.md)
- [页面导航](../official/app/event/jump.md)
- [全局事件](../official/app/event/global.md)
- [应用和页面管理](../official/jsapi/system/falcon/pages.md)

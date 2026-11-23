# LoliFrameLab 四层结构

| 源码目录 | 职责 | 入口 |
| --- | --- | --- |
| `ui/src/compat/` | 对接设备和宿主。X7 实现负责显示、设备状态、系统设置、文件操作、安装和资源校验。 | `device.js` 选择设备实现，`falcon/native-frame.js` 定义显示接口。 |
| `ui/src/system/` | 管理应用注册、生命周期、账户、会员、多任务、手势和共享服务。 | `app-registry.js` 定义应用描述，`plugin-context.js` 提供应用服务，`plugin-runtime.js` 调用生命周期。 |
| `ui/src/components/` | 提供 `Scene`、通用按钮、卡片、主题、文字排版、聊天布局和桌面组件。 | `scene.js`、`chrome.js`、`shell/`。 |
| `ui/src/applications/` | 保存应用自己的业务和页面。桌面、搜索和最近任务共用应用注册表。 | `catalog.js` 声明内置应用，`plugins.js` 汇总其他开发者的应用，`legacy/definitions.js` 适配旧应用控制器与视图。 |

`ui/src/pages/` 按 Falcon 清单装配四层。显示把根画面尺寸、场景提交、截图和字体测量交给兼容层，屏幕尺寸仍由设备配置提供。原生实现位于 `amr-native/`、`native-bridge/` 和 `src/`。这些目录连同 `compat/` 共同构成设备端实现。

## 移植到新设备

在 `compat/` 实现同名接口，在目标构建里选择它。优先保持以下行为一致。

| 接口 | 约定 |
| --- | --- |
| 显示 | `config()` 给出实际像素尺寸。`draw(scene, portrait)` 接受序列化的场景。截图、快照、文字测量沿用同样的坐标协议。 |
| 设备状态 | `read()` 返回 `{battery, charging, wifi, bluetooth}`，无法读取电量或网络时使用 `null`。`pause()` 取消待处理任务。 |
| 文件和安装 | 文件操作保留同名冲突检查、回收记录和异步结果。包安装保留包身份检查、安装器应答和注册表确认。 |
| 共享资源 | 字体、词库、更新包下载后先检查完整性再替换缓存，取消或失败时清理临时文件。 |
| 宿主和原生 ABI | 旧 QQ、Chaty、媒体、AI 和 CC 通过旧应用适配器使用既有 Bridge 对象。目标设备需要提供等价的文件、存储、网络、视频、相机和计时器能力。 |

## 注册一个应用

在 `applications/<id>/index.js` 用 `defineApp` 声明 `apiVersion`、`id`、`name`、`icon` 和 `create(context)`，在 `applications/plugins.js` 导入并加入 `plugins`。`id` 是持久标识，升级时应保持稳定。`aliases` 提供桌面搜索关键字。备忘录是已经走这条路径的内置应用。

`create(context)` 同步返回页面对象。页面实现 `render(scene, layout)`，可实现 `onAction(name, value, long)`、`onResume()`、`onPause()`、`onTick(now)` 和 `onClose()`。`layout` 提供宽高、横竖屏和构建动作载荷的 `action(name, value)`。例如 `scene.button('保存', 20, 20, 100, 40, 'portAction', layout.action('save'))` 会触发 `onAction('save')`。页面渲染保持同步，把读取、写入和设备操作放在生命周期或操作回调中。

`context` 提供键盘、文件和图片选择、拍照、剪贴板、通知、视频、页面刷新和回到桌面。键盘取消时返回 `null`，选择与拍照返回带 `status` 的结果。`context.storage.read/write` 自动加应用 ID 前缀。暂停时应释放应用自己启动的计时器和订阅，关闭时释放其余资源。框架加载的是随包构建的可信代码，插件接口按版本管理。

运行 `python3 tools/test-all-js.py` 可执行 JS 回归。`tools/test-plugin-app.mjs` 从桌面入口验证插件注册、动作、任务恢复和旧笔记迁移，`tools/test-storage.mjs` 用临时文件系统验证真实文件操作。

## 注册后台服务

声明 `background` 后，系统独立于页面创建来启动服务。需要后台收消息的应用可使用以下结构。

```js
background: {
  version: 1,
  start(context) {
    const unsubscribe = subscribeToMessages(message => {
      if (!context.isActive()) return;
      context.notify({
        id: message.id,
        chatType: message.chatType,
        chatId: message.chatId,
        title: message.conversationName,
        desc: message.preview
      });
    });
    context.onStop(unsubscribe);
  }
}
```

每次启动获得独立的上下文。先登记连接、监听器和计时器的清理，再启动可能延迟返回的工作。异步回调使用本轮 `isActive()` 检查生命周期。应用应在接收新消息并完成协议去重后发布通知，离线补收可设置 `historyOnly: true`。详情见 [根目录架构文档](../ARCHITECTURE.md#应用层后台协议-v1)。

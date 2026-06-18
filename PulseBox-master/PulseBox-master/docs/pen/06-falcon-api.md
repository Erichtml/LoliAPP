# Falcon 框架 API

全局对象 `$falcon` 提供页面导航、事件、音频播放、存储等框架能力。

## 页面导航

### `$falcon.navTo(target, options?, config?)`

导航到指定页面。`target` 为 `app.json` 中注册的页面名，或外部 Falcon 应用 URI。

```ts
// 内部页面
$falcon.navTo('onlineMusic', {});
$falcon.navTo('bilibiliVideoDetail', { aid: 12345, bvid: 'BV1xx...', title: '视频标题' });
$falcon.navTo('fullscreenPlayer', { sourcePage: 'localPlayer' });
$falcon.navTo('aiChat', { conversationId: 'abc123' });
$falcon.navTo('textEditor', { path: '/root/file.txt', title: '编辑文件' });
$falcon.navTo('imageViewer', { url: 'http://...', title: '图片' });
$falcon.navTo('settingsPage', {});
$falcon.navTo('fileManager', {});
$falcon.navTo('deviceInfo', {});

// 外部应用
$falcon.navTo('falcon://8001661999525016/index', { url: videoUrl, title: '播放' });

// 软键盘
$falcon.navTo('softKeyboard', { data: text, config: JSON.stringify(config) });
```

### `$falcon.back()`

返回上一页。

```ts
$falcon.back();
```

**调用方**：`fullscreenPlayer.ts`、`fileManager.ts`、`neteaseSongDetail.ts`、`textEditor.ts`、`imageViewer.ts`、`neteaseLogin.ts`

### `$falcon.closeApp()`

关闭整个应用。

```ts
$falcon.closeApp();
```

**调用方**：`index/index.ts`（授权检查失败时）

### `$falcon.closePageByName(pageName)` / `$falcon.closePageById(pageId)`

按名称或 ID 关闭指定页面。类型声明中有但实际代码未直接使用。

---

## 事件系统

### `$falcon.on(event, callback): void`

注册全局事件监听。

### `$falcon.off(event, callback?): void`

移除监听。

### `$falcon.trigger(event, data): void`

触发事件。

```ts
$falcon.on('someEvent', (data) => { /* ... */ });
$falcon.trigger('someEvent', { key: 'value' });
$falcon.off('someEvent');
```

**用途**：`base-page.js` 中封装为生命周期感知的 `$on()` 方法。

---

## 应用生命周期

### `$falcon.App`（基类）

```ts
class App extends $falcon.App {
    onLaunch(options) { }   // 应用启动
    onShow() { }            // 应用前台
    onHide() { }            // 应用后台
    onDestroy() { }         // 应用销毁
}
```

### `$falcon.useDefaultBasePageClass(basePage)`

设置所有页面的默认基类，注入生命周期管理。

```ts
$falcon.useDefaultBasePageClass(BasePage);
```

### `$falcon.Page`（页面基类）

```ts
class BasePage extends $falcon.Page {
    onLoad(options) { }       // 页面加载
    onNewOptions(options) { } // 页面收到新参数
    onShow() { }              // 页面可见
    onHide() { }              // 页面隐藏
    onUnload() { }            // 页面销毁
}
```

---

## 音频播放

### `$falcon.soundPlayer`

内置音频播放器（优先于 AudioBridge 使用）。

```ts
interface SoundPlayer {
    play(url: string): Promise<void>;
    pause(): void;
    resume(): void;
    stop(): void;
    seek(position: number): void;      // 秒
    getPosition(): number;              // 秒
    getDuration(): number;              // 秒
    setVolume(volume: number): void;
    on(event: string, callback: (data: any) => void): void;
    off(event: string, callback?: (data: any) => void): void;
}
```

```ts
const player = $falcon.soundPlayer;
await player.play('http://example.com/song.mp3');
player.pause();
player.resume();
player.seek(30.5);            // 跳转到 30.5 秒
const pos = player.getPosition();  // 当前位置（秒）
const dur = player.getDuration();  // 总时长（秒）
```

**调用方**：`musicPlayer.ts`（首选播放器，AudioBridge 作为后备）

---

## 环境信息

### `$falcon.env`

```ts
$falcon.env.screenWidth    // 屏幕物理宽度
$falcon.env.screenHeight   // 屏幕物理高度
```

**调用方**：`deviceInfo/deviceInfo.ts`

---

## 存储

### `$falcon.jsapi.storage`

```ts
await $falcon.jsapi.storage.setStorage({ key: 'config', data: JSON.stringify(value) });
const res = await $falcon.jsapi.storage.getStorage({ key: 'config' });
const info = await $falcon.jsapi.storage.getStorageInfo({});
// info.keys, info.currentSize, info.limitSize
```

类型声明中有，但实际项目使用文件系统 `db.ts` 代替。

---

## HTTP

### `$falcon.jsapi.http.request(params)`

```ts
const res = await $falcon.jsapi.http.request({
    url: 'https://...',
    method: 'GET',
    headers: { ... },
    timeout: 10
});
```

类型声明中有，但实际项目使用 `Shell.httpRequest` 代替。

---

## 全局模块

### `$falcon.globalModule`

键值存储。

```ts
$falcon.globalModule.get(key);
$falcon.globalModule.set(key, value);
$falcon.globalModule.delete(key);
$falcon.globalModule.clear();
```

类型声明中有，但实际项目使用原生 `Global` 模块代替。

---

## Store

### `$falcon.store`

Vuex 风格状态管理。

```ts
$falcon.store.state.playerInfo;
$falcon.store.commit('mutationName', { key, value });
await $falcon.store.dispatch('actionName', params);
```

类型声明中有，但实际项目未直接使用。

---

## 页面实例 API

在页面方法中可通过 `this` 访问：

```ts
this.$pageName    // 页面名称
this.$pageId      // 页面 ID
this.options      // 导航传入的参数
this.loadOptions  // 首次加载参数
this.newOptions   // 新参数（onNewOptions）
this.finish()     // 关闭当前页面
this.$npage.setSupportBack(true)  // 启用返回键
this.$npage.exec(type, params, callback)  // 执行原生命令
```

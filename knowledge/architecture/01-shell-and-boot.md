# 01 壳与启动

> 静态阅读日期：2026-10-26。范围是应用壳、启动、页面挂载、桥接和构建边界；未运行构建、设备程序或 Git，未修改源码。`[observed]` 表示有下列源码证据；`[inferred]` 表示由证据推导；`[unknown]` 表示本次无法确认。链接文字采用相对 loli 根的“路径:行号”，链接目标相对此文档。
>
> 已排除（密钥）：不读取 .env、Token、密钥、密码数据文件；本次未打开此类文件。只记录存储键与字段契约，不抄录入口口令值或账户凭据。

## 一句话职责

[observed] 这层通过 `$falcon.App` 设置全局页面基类与启动服务，以路由表把 Vue 单文件组件挂到容器页面，再通过 `require('bridge')` 接入设备原生能力；计算器与桌面是两个独立路由，不是同一个根组件切换视图。证据：[ui/src/app.js:117](<../../ui/src/app.js#L117>)、[ui/src/app.js:129-155](<../../ui/src/app.js#L129-L155>)、[ui/src/app.json:2-4](<../../ui/src/app.json#L2-L4>)。

[unknown] 任务背景称 Vue 2，但当前依赖声明为 `vue`、`@vue/compiler-sfc` `^3.5.17`，工具链还把旧 `parseComponent` 改为 `parse(...).descriptor`；这只能确认构建依赖/补丁，不能据此断言设备容器的 Vue 运行时版本。证据：[ui/package.json:40-49](<../../ui/package.json#L40-L49>)、[tools/patch_aiot_toolchain.js:13-26](<../../tools/patch_aiot_toolchain.js#L13-L26>)。

## 入口与启动链（从 app.js/app.json 到首屏渲染，逐步列出，带行号）

1. **应用元信息与路由输入。** [observed] 应用包声明名称“计算器”、版本 `1.17.10`、QuickJS `20200705`、`single-js-bundle: false`；路由表首项是 `index`，窗口声明横屏，Less 搜索路径为 `styles`。证据：[ui/package.json:2-9](<../../ui/package.json#L2-L9>)、[ui/package.json:26-30](<../../ui/package.json#L26-L30>)、[ui/src/app.json:2-4](<../../ui/src/app.json#L2-L4>)、[ui/src/app.json:43-52](<../../ui/src/app.json#L43-L52>)。
2. **应用模块求值。** [observed] 应用入口导入 `BasePage`、外部键盘服务和更新策略查询，默认导出 `App extends $falcon.App`；文件尾给 `globalThis.window` 设置动画帧接口，并给 `globalThis.process.env.NODE_ENV` 设置 `production`。这些赋值位于模块顶层，不在 `onLaunch` 内。证据：[ui/src/app.js:1-3](<../../ui/src/app.js#L1-L3>)、[ui/src/app.js:117](<../../ui/src/app.js#L117>)、[ui/src/app.js:183-200](<../../ui/src/app.js#L183-L200>)。
3. **应用启动回调。** [observed] `onLaunch(options)` 先调用父类，再执行 `setViewPort(936)` 和 `$falcon.useDefaultBasePageClass(BasePage)`；源注释说直指 `.vue` 的页面会默认创建该基类实例。注意注释另写“960px 设计稿”，实际代码值是 **936**。证据：[ui/src/app.js:129-141](<../../ui/src/app.js#L129-L141>)。
4. **非阻塞启动任务。** [observed] 更新策略查询成功写 `globalThis.calculatorUpdatePolicy`，失败被捕获；旧拼音词库更新延迟 3 秒启动；随后尝试启动外部键盘服务。`onLaunch` 没有等待这些任务完成。旧词库下载先落 `.tmp`，检查最小 1024 字节、比较内容、替换后调用 `Spell.reload()`；它和 Rime 压缩词库不是同一资源。证据：[ui/src/app.js:9-12](<../../ui/src/app.js#L9-L12>)、[ui/src/app.js:36-55](<../../ui/src/app.js#L36-L55>)、[ui/src/app.js:88-99](<../../ui/src/app.js#L88-L99>)、[ui/src/app.js:142-156](<../../ui/src/app.js#L142-L156>)。
5. **容器创建页面与组件。** [observed] `BasePage.onLoad` 保存 `options`；`beforeVueInstantiate(Vue)` 把宿主提供的 `$workspace`、`$appid` 放到 Vue 原型；`onShow/onHide/onUnload` 转发给 `$root` 的同名方法，重新进入参数通过 `onNewOptions` 转发。证据：[ui/src/base-page.js:159-187](<../../ui/src/base-page.js#L159-L187>)、[ui/src/base-page.js:192-223](<../../ui/src/base-page.js#L192-L223>)。
6. **计算器首屏。** [observed] `data()` 初始 `loading: true` 并创建 `CalculatorCore`，模板先显示准备提示；`mounted()` 调 `onShow()`，重新读取适配设置、清空表达式，首次延迟 100ms 调 `core.warmUp()`，再令 `loading = false` 展示按键。`warmUp()` 实际尝试计算 `1+1` 并吞掉异常。证据：[ui/src/pages/index/index.vue:1-25](<../../ui/src/pages/index/index.vue#L1-L25>)、[ui/src/pages/index/index.vue:48-76](<../../ui/src/pages/index/index.vue#L48-L76>)、[ui/src/pages/index/index.vue:159-175](<../../ui/src/pages/index/index.vue#L159-L175>)、[ui/src/pages/index/calculator/core.js:17-19](<../../ui/src/pages/index/calculator/core.js#L17-L19>)。
7. **桌面是后续入口。** [observed] 计算器成功求值后调用 `checkSecret()`，匹配配置的入口值后导航到 `desktop`。桌面 `mounted` 在 `$nextTick` 里解析桥并绑定外部键盘宿主，完成启动遮罩序列后，间隔 30ms 调 `initDesktop(M)`、再间隔 30ms 调 `runStartupVersionFlow()`。初始化包括音乐桥、登录态恢复、事件订阅、QQ/Chaty/远程控制后台初始化入口和状态监视器；本次只确认这些调用，不展开各业务后台实现。证据：[ui/src/pages/index/index.vue:105-109](<../../ui/src/pages/index/index.vue#L105-L109>)、[ui/src/pages/index/index.vue:150-155](<../../ui/src/pages/index/index.vue#L150-L155>)、[ui/src/pages/index/desktop.vue:610-638](<../../ui/src/pages/index/desktop.vue#L610-L638>)、[ui/src/pages/index/desktop.vue:1350-1414](<../../ui/src/pages/index/desktop.vue#L1350-L1414>)。
8. **退出清理。** [observed] 应用销毁先释放外部键盘服务，再尝试释放 Fetch、Video 及 Shell 本地文件 HTTP 服务，最后调用父类；原生入口另注册应用销毁监听。页面卸载在 `finally` 中释放通过 `PageRes` 登记的事件和定时器。证据：[ui/src/app.js:102-115](<../../ui/src/app.js#L102-L115>)、[ui/src/app.js:176-179](<../../ui/src/app.js#L176-L179>)、[ui/src/base-page.js:73-89](<../../ui/src/base-page.js#L73-L89>)、[ui/src/base-page.js:202-213](<../../ui/src/base-page.js#L202-L213>)、[jsapi/src/bridge.cpp:34-65](<../../jsapi/src/bridge.cpp#L34-L65>)。

[inferred] `index` 是预期默认首屏：它是路由首项，且承担计算器到桌面的入口。但**容器如何选首路由、何时实例化 `App`、实际如何挂载 Vue**没有在本次读到的应用代码里实现，不能把上述预期当设备实测结果。[unknown] `ui/src/main.js` 与 `ui/src/App.vue` 在本次目录检查中不存在，无可引用行号；未发现应用自己的 `new Vue(...).$mount(...)` 入口，宿主实现未深读。

## 页面与路由（页面清单从哪来、怎么注册、怎么跳转）

### 注册来源

[observed] 唯一在本次入口链中直接读到的页面注册表是 [ui/src/app.json:2-41](<../../ui/src/app.json#L2-L41>)：**39 个 route key → `.vue` 相对路径映射**。不能把源码目录中每个 `.vue` 都算成可导航页面，文件存在与被注册是两件事。

| 类别 | 当前 route key | 证据 |
|---|---|---|
| 壳 | `index`、`desktop`、`safemod` | [observed] [ui/src/app.json:3-4](<../../ui/src/app.json#L3-L4>)、[ui/src/app.json:37](<../../ui/src/app.json#L37>) |
| 工具 | `tools_files`、`tools_video`、`tools_fmpeg`、`tools_camera`、`tools_keyboard`、`tools_settings`、`tools_reader`、`tools_gallery`、`tools_shell`、`tools_support` | [observed] [ui/src/app.json:5-13](<../../ui/src/app.json#L5-L13>)、[ui/src/app.json:40](<../../ui/src/app.json#L40>) |
| QQ 相关 | `apps_qqbot`、`apps_qqbot_panel`、`apps_qqbot_entry`、`apps_qqbot_shop`、`apps_qqbot_deploy`、`apps_qqbot_mode`、`apps_qqbot_custom`、`apps_qqbot_signup`、`apps_qqbot_switch` | [observed] [ui/src/app.json:21-27](<../../ui/src/app.json#L21-L27>)、[ui/src/app.json:38-39](<../../ui/src/app.json#L38-L39>) |
| 其他应用 | `apps_webui`、`apps_novel`、`apps_assis`、`apps_chaty`、`apps_music`、`apps_chats`、`apps_bilis`、`apps_rccws`、`apps_comic`、`apps_shop`、`apps_tools`、`apps_wyyyy`、`apps_onion`、`apps_widthtest`、`apps_foods`、`apps_timetable`、`apps_douyins` | [observed] [ui/src/app.json:14-20](<../../ui/src/app.json#L14-L20>)、[ui/src/app.json:28-36](<../../ui/src/app.json#L28-L36>)、[ui/src/app.json:41](<../../ui/src/app.json#L41>) |

### 导航与参数契约

- [observed] 应用内导航调用 `$falcon.navTo(routeKey, options)`，不是 Vue Router URL。桌面维护第二层 `type → routeKey` 映射，例如 `qq → apps_qqbot_entry`、`files → tools_files`，统一传 `{ from: 'desktop' }`，可附 `chatId`。证据：[ui/src/pages/index/desktop.vue:1068-1091](<../../ui/src/pages/index/desktop.vue#L1068-L1091>)。
- [observed] 文件页打开视频时传 `{ path: videoPath }`。页面首次参数存到 `BasePage.options`，重入时更新并转发到根组件。证据：[ui/src/pages/tools/files.vue:753](<../../ui/src/pages/tools/files.vue#L753>)、[ui/src/base-page.js:159-174](<../../ui/src/base-page.js#L159-L174>)。
- [observed] 应用内键盘 `openKeyboard(defaultText, options)` 默认路由 `tools_keyboard`，传 `data` 和递增事件名 `tools_keyboard_result_*`；先注册事件再跳转，收到结果后注销监听。新的会话会把旧会话结算成 `null`。证据：[ui/src/res/base.js:10-14](<../../ui/src/res/base.js#L10-L14>)、[ui/src/res/base.js:203-258](<../../ui/src/res/base.js#L203-L258>)。
- [observed] 计算器仍有到 `tools_voice` 的导航，但 39 项注册表中没有该 key。[inferred] 此入口是静态悬空引用；具体设备上的失败表现未验证。证据：[ui/src/pages/index/index.vue:138-139](<../../ui/src/pages/index/index.vue#L138-L139>)、[ui/src/app.json:2-41](<../../ui/src/app.json#L2-L41>)。

## 原生桥 jsapi（怎么调用、有哪些能力域、几个真实调用例子带行号）

### 目录和加载边界

[observed] 目录观察：`jsapi/src/` 下有 `Chaty`、`Datas`、`Fetch`、`Files`、`HttpServer`、`Shell`、`Spell`、`Video`；`jsapi/src_s6/` 有 Fetch/Video 和桥入口覆盖；另有 `iot-miniapp-sdk/{include,src}`、`produce/`、三个 `build_*` 目录。目录存在性无源码行号，职责由以下代码佐证：

- [observed] 原生入口 `custom_init_jsapis()` 注册名称为 `bridge` 的 C 模块加载器，`module_init()` 为各模块创建对象并设置导出。证据：[jsapi/src/bridge.cpp:70-91](<../../jsapi/src/bridge.cpp#L70-L91>)。
- [observed] CMake 对 aarch64 使用 `src/`；其他目标使用 `src/` 打底再由 `src_s6/` 同名覆盖/追加，并排除基础 Spell 实现。目标动态库名 `jsapi_bridge`，SDK 源码先编成静态中间库。证据：[jsapi/CMakeLists.txt:96-114](<../../jsapi/CMakeLists.txt#L96-L114>)、[jsapi/CMakeLists.txt:160-189](<../../jsapi/CMakeLists.txt#L160-L189>)。
- [observed] 打包前按 `LOLIAPP_NATIVE_TARGET`，或 `ISCVI` 推导 `x7/s6`，从 `produce/` 复制目标库到 `ui/libs/libjsapi_bridge.so`；因此修改 C++ 源码不会自动改变已存在的二进制。证据：[tools/patch_aiot_toolchain.js:68-86](<../../tools/patch_aiot_toolchain.js#L68-L86>)。[unknown] 本次未核对这些 `.so` 的来源、ABI 或是否对应当前源码。

### 调用形式及能力域

[observed] 已读调用点使用 `require('bridge')`，兼容顶层导出和 `default` 包装，有些页面再回退全局 `bridge`；当前原生存储导出名称为 **`Dbase`**，前端保留 `Datas` 别名兼容。Files/Shell/Dbase 的工厂都返回 `tpl->CallConstructor()`，即当前实现导出的是构造后的对象；文件页“先尝试 `new` 再回退对象”是兼容逻辑，不能要求所有模块必须 `new`。证据：[ui/src/app.js:14-18](<../../ui/src/app.js#L14-L18>)、[ui/src/pages/tools/files.vue:394-408](<../../ui/src/pages/tools/files.vue#L394-L408>)、[jsapi/src/Files/Files.cpp:953-973](<../../jsapi/src/Files/Files.cpp#L953-L973>)、[jsapi/src/Shell/Shell.cpp:1819-1864](<../../jsapi/src/Shell/Shell.cpp#L1819-L1864>)、[jsapi/src/Datas/Datas.cpp:630-652](<../../jsapi/src/Datas/Datas.cpp#L630-L652>)。

| 能力域 | 已确认边界 | 证据 |
|---|---|---|
| `Files` | 目录、系统信息、读文件、文件操作；索引状态/构建/搜索为 Promise 方法 | [observed] [jsapi/src/Files/Files.cpp:960-967](<../../jsapi/src/Files/Files.cpp#L960-L967>) |
| `Shell` | 同步/异步命令、系统状态、终端、Wi-Fi、本地媒体文件 HTTP 服务；安装器由前端经 Shell 调设备命令，不是独立 Installer 模块 | [observed] [jsapi/src/Shell/Shell.h:34-71](<../../jsapi/src/Shell/Shell.h#L34-L71>)、[ui/src/pages/index/desktop.vue:1871-1877](<../../ui/src/pages/index/desktop.vue#L1871-L1877>) |
| `Fetch` | HTTP、流式请求、WebSocket、下载句柄及释放边界 | [observed] [jsapi/src/Fetch/Fetch.hpp:328-353](<../../jsapi/src/Fetch/Fetch.hpp#L328-L353>)、[ui/src/app.js:58-78](<../../ui/src/app.js#L58-L78>) |
| `Dbase` | JSON 值读写、缓存、刷新、新鲜读取、日志等；不是浏览器 localStorage | [observed] [jsapi/src/Datas/Datas.cpp:487-537](<../../jsapi/src/Datas/Datas.cpp#L487-L537>)、[jsapi/src/Datas/Datas.cpp:637-647](<../../jsapi/src/Datas/Datas.cpp#L637-L647>) |
| `Spell` | 启动词库热加载；键盘组件把它作为 Rime 引擎接口 | [observed] [ui/src/app.js:49-51](<../../ui/src/app.js#L49-L51>)、[ui/src/pages/tools/keyboard.vue:1591](<../../ui/src/pages/tools/keyboard.vue#L1591>) |
| `Video` / `Chaty` | 原生模块已注册；本次只跟踪壳的引用与销毁，不展开音视频/聊天协议 | [observed] [jsapi/src/bridge.cpp:74-80](<../../jsapi/src/bridge.cpp#L74-L80>) |
| `HttpServer` | 外部键盘服务依赖动态 HTTP 接口，绑定本机回环地址、端口 18090；不是 Shell 的文件 HTTP 服务 | [observed] [ui/src/res/keyboard-external-service.js:115-143](<../../ui/src/res/keyboard-external-service.js#L115-L143>) |

### 真实调用例子（记录既有代码，不执行）

1. [observed] 文件页 `this.filesBridge.listFiles(this.currentPath)` 同步取得列表；原生返回 `name/type/size/sizeBytes/mtime/isDir/is_dir`。修改字段名要同时核对文件页。证据：[ui/src/pages/tools/files.vue:551-558](<../../ui/src/pages/tools/files.vue#L551-L558>)、[jsapi/src/Files/Files.cpp:416-430](<../../jsapi/src/Files/Files.cpp#L416-L430>)。
2. [observed] 更新策略 `await Fetch.fetch(url, { method: 'GET', timeout: 5000 })` 后检查 `response.ok`，兼容 `body/data/text()`，校验策略 `appid`、`force`、版本格式。它使用原始桥模块；桌面音乐 mixin 初始化的 `$Fetch` 则会经过网关包装。证据：[ui/src/res/calculator-update.js:6-14](<../../ui/src/res/calculator-update.js#L6-L14>)、[ui/src/res/music.js:84-101](<../../ui/src/res/music.js#L84-L101>)。
3. [observed] 启动旧词库下载 `Fetch.downloadFile(...)` 返回句柄，由 500ms 定时器调 `poll()`，读取 `done/error` 事件；不是直接等待文件内容 Promise。证据：[ui/src/app.js:58-78](<../../ui/src/app.js#L58-L78>)。
4. [observed] 桌面安装更新通过 Shell 调设备的 `miniapp_cli install`，优先 `execAsync`，否则 `exec`。原生同步和异步两种方法结果均含 `{code, output}`；桌面这处调用没有等待安装结果，因此“触发安装”不等于“安装成功”。证据：[ui/src/pages/index/desktop.vue:1871-1878](<../../ui/src/pages/index/desktop.vue#L1871-L1878>)、[jsapi/src/Shell/Shell.cpp:1041-1059](<../../jsapi/src/Shell/Shell.cpp#L1041-L1059>)、[jsapi/src/Shell/Shell.cpp:1270-1281](<../../jsapi/src/Shell/Shell.cpp#L1270-L1281>)。

## 关键模块表（路径 → 职责 → 关键导出/函数，带行号）

| 模块 | 职责与关键接口 |
|---|---|
| [ui/src/app.js:117-200](<../../ui/src/app.js#L117-L200>) | [observed] 应用生命周期：默认导出 `App`，`onLaunch/onDestroy`，应用级资源管理 |
| [ui/src/app.json:2-52](<../../ui/src/app.json#L2-L52>) | [observed] 39 项页面注册、Less 路径、横屏配置 |
| [ui/src/base-page.js:20-224](<../../ui/src/base-page.js#L20-L224>) | [observed] `PageRes` 跟踪事件/定时器；导出 `BasePage`，转发生命周期、注入 Vue 原型、提供 `doAutoLogin` |
| [ui/src/pages/index/index.vue:43-177](<../../ui/src/pages/index/index.vue#L43-L177>) | [observed] 计算器根组件，`onShow/evaluate/checkSecret`，预热及进入桌面 |
| [ui/src/pages/index/desktop.vue:409-436](<../../ui/src/pages/index/desktop.vue#L409-L436>)、[ui/src/pages/index/desktop.vue:1350-1414](<../../ui/src/pages/index/desktop.vue#L1350-L1414>) | [observed] 桌面聚合多个 mixin，`initDesktop` 串联后台服务、账户和状态 |
| [ui/src/res/music.js:84-106](<../../ui/src/res/music.js#L84-L106>) | [observed] 桌面 `initBridge` 的实际提供者，设置 `$bridge/$Fetch/$Dbase/$videoPlayer` |
| [ui/src/res/base.js:56-188](<../../ui/src/res/base.js#L56-L188>) | [observed] 网络线路/分发站/认证 URL 契约；`setActiveNetworkRoute` 与模块求值时初始化 |
| [ui/src/res/keyboard-external-service.js:129-158](<../../ui/src/res/keyboard-external-service.js#L129-L158>) | [observed] 应用级单例键盘服务，`ensureExternalKeyboardService/attachExternalKeyboardHost/disposeExternalKeyboardService` |
| [ui/src/res/calculator-update.js:1-15](<../../ui/src/res/calculator-update.js#L1-L15>) | [observed] `automaticUpdatesEnabled/queryCalculatorUpdatePolicy`，版本来自版本模块 |
| [jsapi/src/bridge.cpp:70-91](<../../jsapi/src/bridge.cpp#L70-L91>) | [observed] C 模块注册、导出对象组装 |
| [tools/patch_aiot_toolchain.js:6-86](<../../tools/patch_aiot_toolchain.js#L6-L86>) | [observed] 修改已安装的构建工具链、注入 Rime 清单/许可打包、选择并复制原生库；不是设备应用启动脚本 |
| [tools/with_generated_version.js:15-27](<../../tools/with_generated_version.js#L15-L27>)、[tools/generate_ui_version.js:17-32](<../../tools/generate_ui_version.js#L17-L32>) | [observed] 构建前临时生成版本模块，执行命令后 `finally` 恢复原字节；生成内容来自包版本、应用 ID、时间及构建环境 |
| [rime/package.json:1-12](<../../rime/package.json#L1-L12>)、[tools/rime/README.md:3-24](<../../tools/rime/README.md#L3-L24>) | [observed] 前者是资源清单，不是 npm 脚本包；后者描述宿主预编译、目标依赖构建流程 |

### tools / rime 的构建与运行时分工

- [observed] 目录观察：`tools/` 包含工具链补丁、版本生成/包装、键盘客户端和本地测试，以及 `tools/rime/` 下的构建、预编译、打包、校验脚本；`rime/` 包含 `source/`、`licenses/`、依赖锁和资源描述。仅列目录、抽查角色，没有执行任何脚本。构建接入证据：[ui/package.json:28-38](<../../ui/package.json#L28-L38>)。
- [observed] 当前补丁只复制 Rime 资源描述、许可和第三方声明，没有复制大词库压缩包；键盘里的 `checkRimeDict` 检查持久分区资源，不足时启动下载。证据：[tools/patch_aiot_toolchain.js:28-65](<../../tools/patch_aiot_toolchain.js#L28-L65>)、[ui/src/pages/tools/keyboard.vue:398-404](<../../ui/src/pages/tools/keyboard.vue#L398-L404>)、[ui/src/pages/tools/keyboard.vue:514-525](<../../ui/src/pages/tools/keyboard.vue#L514-L525>)、[ui/src/pages/tools/keyboard.vue:1644](<../../ui/src/pages/tools/keyboard.vue#L1644>)。
- [observed] 文档有漂移：Rime README 仍称压缩包随 AMR 打包，补丁注释仍说下载由应用入口执行；当前补丁代码不复制压缩包，应用入口注释明确已移到键盘页。[inferred] 维护资源流程时应以这组实际代码为准，不能直接照旧说明判断包体。证据：[tools/rime/README.md:25-30](<../../tools/rime/README.md#L25-L30>)、[tools/patch_aiot_toolchain.js:35-45](<../../tools/patch_aiot_toolchain.js#L35-L45>)、[ui/src/app.js:156](<../../ui/src/app.js#L156>)。

## 全局状态与存储（storage key、全局变量、初始化时机）

### 全局与模块级状态

| 名称 | 初始化、用途与证据 |
|---|---|
| `$falcon` | [observed] 应用/页面继承、路由、事件都直接引用；[unknown] 宿主注入实现未读。证据：[ui/src/app.js:117](<../../ui/src/app.js#L117>)、[ui/src/base-page.js:28-50](<../../ui/src/base-page.js#L28-L50>) |
| `globalThis.window/process` | [observed] 应用模块顶层赋值；不是完整浏览器 window/Node process。证据：[ui/src/app.js:183-198](<../../ui/src/app.js#L183-L198>) |
| `globalThis.$workspace/$appid` | [observed] 在 `beforeVueInstantiate` 复制到 Vue 原型；[unknown] 上游设置位置。证据：[ui/src/base-page.js:216-223](<../../ui/src/base-page.js#L216-L223>) |
| `globalThis.calculatorUpdatePolicy` | [observed] 启动异步查询及桌面重查后更新，不保证首屏已就绪。证据：[ui/src/app.js:142-146](<../../ui/src/app.js#L142-L146>)、[ui/src/pages/index/desktop.vue:807-824](<../../ui/src/pages/index/desktop.vue#L807-L824>) |
| `ACTIVE_NETWORK_ROUTE_MODE` 与 URL 导出 | [observed] 模块求值时 `applyNetworkRouteConfig(...)`；当前归一化和读取均固定 `chongqing`，即使有三组选项也不是三线路自由切换；B站/小说/音乐/Chaty/认证又使用独立网关构造。证据：[ui/src/res/base.js:77-99](<../../ui/src/res/base.js#L77-L99>)、[ui/src/res/base.js:163-188](<../../ui/src/res/base.js#L163-L188>)、[ui/src/res/api-gateway-client.js:1-20](<../../ui/src/res/api-gateway-client.js#L1-L20>) |
| 键盘单例与会话 | [observed] 外部键盘有 `singleton/host/pendingOpen/expiryTimer`，应用启动创建，每秒过期检查，销毁清空；内部 `openKeyboard` 另有单一 `activeKeyboardSession`，两者不可混为一套。证据：[ui/src/res/keyboard-external-service.js:129-158](<../../ui/src/res/keyboard-external-service.js#L129-L158>)、[ui/src/res/base.js:13-14](<../../ui/src/res/base.js#L13-L14>)、[ui/src/res/base.js:221-250](<../../ui/src/res/base.js#L221-L250>) |

### 与壳有关的持久化键

[observed] `Dbase` 数据根是 `/userdisk/loli/datas/`，日志根是 `/userdisk/loli/logs/`；写值转换为 JSON 后调用 `cacheWrite`，读值走 `readCachedOrDisk`，不是每次 `write` 都可视为已经同步落盘。证据：[jsapi/src/Datas/Datas.h:54-58](<../../jsapi/src/Datas/Datas.h#L54-L58>)、[jsapi/src/Datas/Datas.cpp:487-537](<../../jsapi/src/Datas/Datas.cpp#L487-L537>)。

| 键 / 文件路径 | 时机与用途 |
|---|---|
| `sys_adaptation_configs` | [observed] 计算器每次 `onShow` 读取入口配置 `desktopEntrySecret/pageTestSecretEnabled`。仅记录字段名，不记录值。证据：[ui/src/pages/index/index.vue:79-103](<../../ui/src/pages/index/index.vue#L79-L103>)、[ui/src/pages/index/index.vue:159-160](<../../ui/src/pages/index/index.vue#L159-L160>) |
| `sys_login_session` | [observed] BasePage 自动重登读取账户字段并更新 cookie；桌面也读取相同键。这里记录契约，不访问真实数据。证据：[ui/src/base-page.js:113-147](<../../ui/src/base-page.js#L113-L147>)、[ui/src/pages/index/desktop.vue:1104-1109](<../../ui/src/pages/index/desktop.vue#L1104-L1109>) |
| `auto_update_enabled` | [observed] 只有严格等于 `false` 才禁用自动更新偏好，读取异常默认启用；强制策略流程先于普通更新流程。证据：[ui/src/res/calculator-update.js:3-5](<../../ui/src/res/calculator-update.js#L3-L5>)、[ui/src/pages/index/desktop.vue:823-831](<../../ui/src/pages/index/desktop.vue#L823-L831>) |
| `ob_boot_trace` / `ob_desktop_messages` | [observed] 桌面初始化及点击入口写启动阶段；消息列表由桌面恢复。证据：[ui/src/pages/index/desktop.vue:1067](<../../ui/src/pages/index/desktop.vue#L1067>)、[ui/src/pages/index/desktop.vue:1355](<../../ui/src/pages/index/desktop.vue#L1355>)、[ui/src/pages/index/desktop.vue:1880-1888](<../../ui/src/pages/index/desktop.vue#L1880-L1888>) |
| `desktop_play_queue` / `system_current_song` | [observed] 桥初始化后由音乐 mixin 恢复播放状态。证据：[ui/src/res/music.js:100-117](<../../ui/src/res/music.js#L100-L117>) |
| `files_last_path` | [observed] 文件页桥初始化时恢复上次目录，刷新列表后再次保存。证据：[ui/src/pages/tools/files.vue:410-432](<../../ui/src/pages/tools/files.vue#L410-L432>)、[ui/src/pages/tools/files.vue:551-558](<../../ui/src/pages/tools/files.vue#L551-L558>) |
| `kbexternal` + 请求 ID 十六进制编码 | [observed] 外部键盘非密码结果的短期持久化，TTL 60000ms、最多 32 条；密码输入模式不走该持久化。证据：[ui/src/res/keyboard-external-service.js:3-21](<../../ui/src/res/keyboard-external-service.js#L3-L21>) |
| `/userdisk/loli/spell_dict.txt` | [observed] 应用启动后的旧拼音词库更新，临时文件加 `.tmp`。证据：[ui/src/app.js:9-12](<../../ui/src/app.js#L9-L12>) |
| `/userdisk/loliapp/rime/packages/…zip` | [observed] 键盘按需下载 Rime 资源，注意目录为 `loliapp` 而非旧词库的 `loli`。证据：[ui/src/pages/tools/keyboard.vue:400-403](<../../ui/src/pages/tools/keyboard.vue#L400-L403>) |

## 修改风险点（改这里会连带炸哪里，逐条给理由）

1. **页面基类和生命周期不能按浏览器 SPA 重写。** [inferred] 全部纯 `.vue` 路由依赖默认 `BasePage`，修改注册/转发可能影响首屏和所有页面的参数、前后台回调。`PageRes.release()` 仅清理通过它的包装方法登记的资源；组件直接调用全局定时器并不自动登记。计算器预热用的就是全局 `setTimeout`，桌面则自己在 `beforeDestroy` 清理。证据：[ui/src/app.js:138-141](<../../ui/src/app.js#L138-L141>)、[ui/src/base-page.js:23-88](<../../ui/src/base-page.js#L23-L88>)、[ui/src/pages/index/index.vue:171-175](<../../ui/src/pages/index/index.vue#L171-L175>)、[ui/src/pages/index/desktop.vue:641-654](<../../ui/src/pages/index/desktop.vue#L641-L654>)。
2. **路由重命名必须同步调用方。** [inferred] 路由表、计算器入口、桌面映射和键盘服务分别保存字符串；只改其中之一会留下导航目标不一致。当前 `tools_voice` 已展示这种静态不一致。证据：[ui/src/app.json:2-41](<../../ui/src/app.json#L2-L41>)、[ui/src/pages/index/index.vue:105-144](<../../ui/src/pages/index/index.vue#L105-L144>)、[ui/src/pages/index/desktop.vue:1068-1091](<../../ui/src/pages/index/desktop.vue#L1068-L1091>)、[ui/src/res/keyboard-external-service.js:138](<../../ui/src/res/keyboard-external-service.js#L138>)。
3. **不要把 onLaunch 查询改成等待所有网络成功才显示计算器。** [inferred] 当前代码刻意让策略查询失败可继续，旧词库延后 3 秒，强制更新留给桌面；改变时序会把联网或资源下载延迟带到首屏。证据：[ui/src/app.js:98-99](<../../ui/src/app.js#L98-L99>)、[ui/src/app.js:142-156](<../../ui/src/app.js#L142-L156>)、[ui/src/pages/index/desktop.vue:807-831](<../../ui/src/pages/index/desktop.vue#L807-L831>)。
4. **桥导出与机型分支必须成对检查。** [observed] 主入口 `exportList` 没有 `HttpServer`，但 `module_init` 设置了它；S6 入口的列表包含它。主入口销毁会释放 Datas/Spell，S6 销毁列表未调用这两项。[inferred] 对外可见性及清理语义可能跨机型不同；[unknown] SDK 对未列出的导出如何处理、S6 的完整链接与落盘行为未验证，不能写成已确定运行故障。证据：[jsapi/src/bridge.cpp:18-41](<../../jsapi/src/bridge.cpp#L18-L41>)、[jsapi/src/bridge.cpp:81-83](<../../jsapi/src/bridge.cpp#L81-L83>)、[jsapi/src_s6/bridge.cpp:18-41](<../../jsapi/src_s6/bridge.cpp#L18-L41>)。
5. **更新地址有两个基址和多条入口。** [observed] 服务端生成的版本契约位于 `APP_UPDATE_BASE_URL`，静态文件位于其 `/files` 基址；下载 URL 构造也使用后者。旧拼音词库仍使用另一站点，更新策略又有独立地址。[inferred] 只替换一个“总域名”不能保证更新链一致。证据：[ui/src/res/base.js:99-108](<../../ui/src/res/base.js#L99-L108>)、[ui/src/res/base.js:157-161](<../../ui/src/res/base.js#L157-L161>)、[ui/src/res/base.js:190-196](<../../ui/src/res/base.js#L190-L196>)、[ui/src/app.js:9](<../../ui/src/app.js#L9>)、[ui/src/res/calculator-update.js:2](<../../ui/src/res/calculator-update.js#L2>)。
6. **视口、横屏、设备尺寸不可只信注释。** [observed] 实际视口 936，注释为 960；配置同时有横屏和特定 SKU 的旋转值，Shell 默认尺寸为 280×936。[inferred] 改视口可能连带影响页面尺寸和原生媒体坐标，具体设备效果需单独验收。证据：[ui/src/app.js:131-136](<../../ui/src/app.js#L131-L136>)、[ui/src/app.json:50-52](<../../ui/src/app.json#L50-L52>)、[ui/package.json:10-24](<../../ui/package.json#L10-L24>)、[jsapi/src/Shell/Shell.h:83-87](<../../jsapi/src/Shell/Shell.h#L83-L87>)。
7. **版本生成和原生库同步会写文件。** [observed] `npm run check` 也会先执行工具链补丁和版本包装，不是纯静态只读检查；补丁会改已安装的 CLI 并复制 `.so`，版本包装会临时写源码再恢复。[inferred] 只读调查期间不能把它当成无副作用验证命令。证据：[ui/package.json:29-31](<../../ui/package.json#L29-L31>)、[tools/patch_aiot_toolchain.js:6-10](<../../tools/patch_aiot_toolchain.js#L6-L10>)、[tools/patch_aiot_toolchain.js:81-86](<../../tools/patch_aiot_toolchain.js#L81-L86>)、[tools/with_generated_version.js:15-27](<../../tools/with_generated_version.js#L15-L27>)。
8. **持久化键是跨页契约，不是页面私有变量。** [inferred] 改适配配置或登录会话键会同时影响计算器、桌面及自动重登；修改存储写入策略还需核对应用销毁时刷新语义。证据：[ui/src/pages/index/index.vue:91-99](<../../ui/src/pages/index/index.vue#L91-L99>)、[ui/src/base-page.js:124-147](<../../ui/src/base-page.js#L124-L147>)、[jsapi/src/Datas/Datas.h:51-58](<../../jsapi/src/Datas/Datas.h#L51-L58>)、[jsapi/src/bridge.cpp:34-41](<../../jsapi/src/bridge.cpp#L34-L41>)。

## 未确认的问题

- [unknown] 设备容器的实际 Vue 运行时版本，以及 `$falcon` 对默认入口、Vue 实例创建、首次 `onShow` 与 `mounted` 顺序的实现；应用代码只给出注册和回调消费端。
- [unknown] 主桥 `HttpServer` 导出表不一致的实际后果；S6 排除基础 Spell 实现却仍注册 Spell 的完整链接来源；目标 `.so` 是否与当前源码对应。没有编译、加载或复现测试。
- [unknown] 更新策略请求中的 `timeout: 5000` 与当前 Fetch 各实现的单位一致性；本次仅阅读声明和调用，不推定其等于 5 秒。
- [unknown] 原生安装命令是否存在、成功状态如何由系统回报、安装完成后如何重启应用；本次只确认 Shell 调用点，没有操作设备。
- [unknown] 线上地址是否可达、策略是否强制更新、Rime 下载和资源校验在具体设备上的完成情况；没有联网探测，也没有读取账户数据。
- [unknown] 本文是静态架构说明，不是启动验收报告；尚需父代理或未参与撰写的上下文独立复核。

### 本次阅读覆盖

[observed] 阅读/抽查 **31 个项目文件**，其余只列目录；下面列表是覆盖范围，不表示逐文件读完所有行：

- 入口与页面（8）：[app.js](<../../ui/src/app.js>)、[app.json](<../../ui/src/app.json>)、[base-page.js](<../../ui/src/base-page.js>)、[index.vue](<../../ui/src/pages/index/index.vue>)、[desktop.vue](<../../ui/src/pages/index/desktop.vue>)、[calculator/core.js](<../../ui/src/pages/index/calculator/core.js>)、[files.vue](<../../ui/src/pages/tools/files.vue>)、[keyboard.vue](<../../ui/src/pages/tools/keyboard.vue>)。
- 公共模块（6）：[base.js](<../../ui/src/res/base.js>)、[calculator-update.js](<../../ui/src/res/calculator-update.js>)、[keyboard-external-service.js](<../../ui/src/res/keyboard-external-service.js>)、[api-gateway-client.js](<../../ui/src/res/api-gateway-client.js>)、[version.js](<../../ui/src/res/version.js>)、[music.js](<../../ui/src/res/music.js>)。
- 桥与构建（9）：[主桥入口](<../../jsapi/src/bridge.cpp>)、[S6 桥入口](<../../jsapi/src_s6/bridge.cpp>)、[Files.h](<../../jsapi/src/Files/Files.h>)、[Files.cpp](<../../jsapi/src/Files/Files.cpp>)、[Shell.h](<../../jsapi/src/Shell/Shell.h>)、[Shell.cpp](<../../jsapi/src/Shell/Shell.cpp>)、[Datas.h](<../../jsapi/src/Datas/Datas.h>)、[Datas.cpp](<../../jsapi/src/Datas/Datas.cpp>)、[Fetch.hpp](<../../jsapi/src/Fetch/Fetch.hpp>)。
- 元数据与工具（7）：[ui/package.json](<../../ui/package.json>)、[CMakeLists.txt](<../../jsapi/CMakeLists.txt>)、[tools/package.json](<../../tools/package.json>)、[patch_aiot_toolchain.js](<../../tools/patch_aiot_toolchain.js>)、[with_generated_version.js](<../../tools/with_generated_version.js>)、[generate_ui_version.js](<../../tools/generate_ui_version.js>)、[Rime 构建说明](<../../tools/rime/README.md>)。
- 资源清单（1）：[rime/package.json](<../../rime/package.json>)。

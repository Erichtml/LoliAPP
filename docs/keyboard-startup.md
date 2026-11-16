# 拼音启动修复 0.5.61

独立实验 App 的槽位缺少 `rime/package.json`。原生 Spell 按当前槽位定位这份小描述文件，之后才会检查共享持久目录 `/userdisk/loliapp/rime/packages` 中已下载的词库归档；描述文件缺失导致即使用户已有词库也报 `package_manifest` 等错误。

恢复原版按需下载架构：安装包仅附带几 KB 的资源描述文件与许可文本，完整词库不打包。Native 按原有路径优先复用已有解包资源，缺失时才使用持久目录归档；不依赖每次安装重新下载词库。

键盘区分 ready、starting、error，展示实际错误码/进度；会话创建成功清空提示，失败保留原因；每 500ms 检查，60s 超时后允许点击提示重试，关闭后停止轮询，英文模式独立可用。中文引擎未就绪不再悄悄输入英文字母。新增 test-keyboard-startup.mjs 覆盖启动转就绪、失败原因、重试、超时、英文回退、会话失败。

全部 tools/test-*.mjs 通过，0.5.61 安装包构建成功并通过 Chaty 安装/启动，设备 manifest 确认版本。

安装包继续减重：Noto Sans SC 改为静态 450 字重，保留 28,435 个 Latin、CJK、假名、韩文与标点字形；少见字符仍走原 Droid Sans CJK 回退。全量可变字体的 17.7 MB 缩为 9.8 MB，AMR 压缩体积以构建结果为准。

Noto Sans SC 字体改为首次下载缓存：原始完整可变字体从固定资源 URL 下载到 `/userdisk/loli-frame-lab/fonts/` 临时文件，SHA256 校验后原子改名并写版本标记。后续启动仅检查标记并直接读持久缓存，应用升级不重复下载。下载期间使用现有 CJK 回退字体；下载成功后重启一次 native renderer 切换完整字体。AMR 不再包含 Noto 字体文件。设备首次联网下载后，字体缓存跨版本保留。0.5.60 首次下载 17 MB 完整变量字体，SHA256 为 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`；落盘路径 `/userdisk/loli-frame-lab/fonts/NotoSansSC-UI-a3041811.ttf`。0.5.61 不含字体且已安装/启动。

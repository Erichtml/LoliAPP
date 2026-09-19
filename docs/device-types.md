# 设备型号与版本发布

运行时型号只使用 `rk`（X 系列）、`cvi`（S 系列）、`rka`（A 系列）。`cva` 是 A 系列原生工具链和旧发布文件名，不再用作运行时设备类型；Chaty 的 `_a` 后缀仍表示 Android，不能当作 A 系列。

| 型号 | 打包参数 | 原生库 | 版本清单字段 | 发布包名 |
| --- | --- | --- | --- | --- |
| X | `rk` | `libjsapi_bridge_x7.so` | `version` | `loli_v<版本>.amr`（也生成 `rk_v`） |
| S | `cvi` | `libjsapi_bridge_cvi.so` | `version_cvi` | `cvi_v<版本>.amr` |
| A | `rka` | `libjsapi_bridge_cva.so` | `version_rka` | `rka_v<版本>.amr` |

线上已有的 A 系列 `version_cva` / `cva_v<版本>.amr` 仍可读取；新打包也生成 `cva_v` 兼容文件。每个型号只读取自己的版本字段，缺失时不回退到 X 包。

使用 `bash tools/build.sh all` 重新编译三套原生库，再分别运行 `bash tools/updata.sh -n -t rk --no-install`、`bash tools/updata.sh -n -t cvi --no-install`、`bash tools/updata.sh -n -t rka --no-install` 打包。发布时先上传对应 AMR，再更新 `version4.json` 中该型号的版本字段；不要只更新版本字段而漏传包。`tools/updata.sh -t cva` 暂时兼容旧命令并按 `rka` 构建。

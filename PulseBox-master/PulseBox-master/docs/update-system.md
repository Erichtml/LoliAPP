# PulseBox 更新系统

## 运行方式

服务端提供公开接口：

```text
GET /api/update/check?version=1.6.31&device=p5
GET /api/update/download?asset=updates/PulseBox-p5.amr
```

返回字段：

- `available`: 当前版本低于对应设备包的 `latest_version` 且有下载地址时为 `true`
- `force`: 当前版本低于 `min_version` 时为 `true`
- `device`: 服务端识别的设备型号，例如 `p5`、`a6p`、`s6p`、`x5`、`x7`
- `version`: 最新版本
- `download_url`: AMR 下载地址
- `sha256`: 可选校验值
- `notes`: 更新说明

设备端“关于应用”页面会自动带上 `DEVICE_MODEL` 检查更新。发现新版本后点击“下载并安装”，会下载到 `/userdisk/Favorite/pulsebox-update-<device>.amr` 并执行：

```bash
miniapp_cli install /userdisk/Favorite/pulsebox-update-p5.amr
```

## 私有仓库怎么办

不要让设备端直接下载 GitHub 私有 Release，因为设备端会暴露 Token。正确做法是：

1. GitHub Actions 构建 AMR。
2. 用 GitHub Token 在 Actions 内把 AMR 上传到你的服务器，例如 `/path/to/server/data/updates/PulseBox-p5.amr`。
3. 设备端只访问你的服务器 `/api/update/download`。
4. GitHub 仓库保持私有，Token 只放在 GitHub Secrets，不下发到设备。

## 服务端配置

编辑 `server/config.json`：

```json
"update": {
  "enabled": true,
  "latest_version": "1.6.31",
  "min_version": "",
  "release_url": "https://github.com/jwbb903/PulseBox/releases/latest",
  "github_owner": "jwbb903",
  "github_repo": "PulseBox",
  "github_tag": "latest",
  "github_proxy": "https://proxy.sixi.cc",
  "github_token": "",
  "sync_all": true,
  "notes": "",
  "packages": {
    "p5": {
      "asset_path": "updates/PulseBox-p5.amr",
      "sha256": ""
    },
    "a6p": {
      "asset_path": "updates/PulseBox-a6p.amr"
    },
    "s6p": {
      "asset_path": "updates/PulseBox-s6p.amr"
    },
    "x5": {
      "asset_path": "updates/PulseBox-x5.amr"
    },
    "x7": {
      "asset_path": "updates/PulseBox-x7.amr"
    }
  }
}
```

`asset_path` 是相对 `data_dir` 的路径。当前 `data_dir` 默认是 `./data`，所以实际文件路径是：

```text
server/data/updates/PulseBox-p5.amr
```

服务端会通过 `github_proxy` 访问 GitHub Release，自动读取 `tag_name` 作为最新版本、`body` 作为更新日志，并按 `asset_path` 的文件名匹配 Release 附件下载到本地。`sync_all: true` 时服务端启动或发现更新会默认同步全部设备包，而不是只同步当前请求设备。`github_token` 可以留空并使用代码里的内置 token；环境变量 `GITHUB_TOKEN` 优先级最高。

改完后重启服务：

```bash
cd server && go build -o pulsebox-server .
systemctl restart pulsebox-server
```

## 多设备不同包

设备端型号来自 `ui/src/pages/update/update.ts`：

```ts
export const DEVICE_MODEL = 'p5';
```

现有 per-device workflow 已经会在构建时改这个值，例如 p5 workflow：

```bash
sed -i "s/const DEVICE_MODEL = 'a6p'/const DEVICE_MODEL = 'p5'/" ./ui/src/pages/update/update.ts || true
```

如果默认值不是 `a6p`，建议把 workflow 改成更稳的正则替换：

```bash
sed -i "s/export const DEVICE_MODEL = '[^']*'/export const DEVICE_MODEL = 'p5'/" ./ui/src/pages/update/update.ts
```

每个设备 workflow 分别替换为 `a6p`、`p5`、`s6p`、`x5`、`x7`，构建出的 AMR 就会自动请求对应设备包。

## 自动发布流程

推送到 `main` 或 `master` 后，`.github/workflows/release.yml` 会自动：

1. 读取 `ui/package.json` 的版本号，例如 `1.6.31`。
2. 读取 `ui/src/pages/update/update.ts` 当前 `UPDATE_LOG` 作为 Release 更新日志。
3. 创建或更新 tag `v1.6.31`。
4. 创建或更新 GitHub Release，并设为 latest。
5. 分别构建 `p5`、`a6p`、`s6p`、`x5`、`x7`。
6. 上传 `PulseBox-p5.amr`、`PulseBox-a6p.amr` 等 Release assets。

服务端配置 `github_tag: "latest"` 后，会自动读取最新 Release 的版本、更新日志和对应设备资产；设备检查更新时触发服务端下载缺失 AMR 到 `data/updates/`。

## GitHub Release 公开仓库模式

如果仓库是公开的，也可以不走服务器中转，直接配置：

```json
"packages": {
  "p5": {
    "download_url": "https://github.com/jwbb903/PulseBox/releases/latest/download/PulseBox-p5.amr"
  }
}
```

私有仓库不要这么做，因为 GitHub 下载私有 Release 需要 Token，设备端保存 Token 不安全。

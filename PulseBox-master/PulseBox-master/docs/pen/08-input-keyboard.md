# 原生键盘 / 文本输入 API

Falcon 无 `<input>` 元素，文本输入通过原生 `Global` 模块的键盘 API 实现。

## 访问方式

```ts
import * as globalModule from 'global';
const gm = new (globalModule as any).Global();
```

## API

### `gm.startTextEdit(configJson): string`

打开原生文本编辑器，返回任务 UUID。

```ts
const uuid = gm.startTextEdit(JSON.stringify({
    text: '初始文本',                    // 预填内容
    placeholder: '请输入...',            // 占位文字
    placeholderColor: '#878A99',         // 占位文字颜色
    autofocus: true,                     // 自动聚焦
    maxlength: 100,                      // 最大长度
    showCursor: true,                    // 显示光标
    cursorColor: '#3EA6FF',             // 光标颜色
    cursorSize: 3,                       // 光标大小
    confirmButtonDisabledOnTextEmpty: false,  // 空文本时禁用确认
    inputType: 'text',                   // 输入类型
    multiLinesEditVisible: false,        // 多行编辑
    capsLockSwitchOn: false,             // 大写锁定
    enterButtonText: '确认'              // 确认按钮文字
}));
```

### `gm.textEditFinished.on(callback)`

监听编辑完成事件。

```ts
this.editFinished = (uuid: string, jsonData: string) => {
    if (uuid !== this.inputTaskUuid) return;
    const result = JSON.parse(jsonData);
    // result.editConfirmed  — 是否点击确认
    // result.text           — 最终文本
    // result.cursorIndex    — 光标位置
    if (result.editConfirmed) {
        // 用户确认了输入
    }
};
gm.textEditFinished.on(this.editFinished);
```

### `gm.textEditFinished.off(callback)`

移除监听。

```ts
gm.textEditFinished.off(this.editFinished);
```

### `gm.closeTextEdit(uuid)`

关闭指定任务的键盘。

```ts
gm.closeTextEdit(this.inputTaskUuid);
```

## 使用模式

### Promise 包装（`keyboard.ts`）

```ts
import { openSystemKeyboard } from './keyboard';

const text = await openSystemKeyboard({
    text: currentText,
    placeholder: '输入搜索关键词',
    maxlength: 200
});
// text 为用户输入的文本，null 表示取消
```

### 直接事件驱动（`settingsPage.ts`、`fileManager.ts` 等）

```ts
data() {
    return {
        inputTaskUuid: '',
        editFinished: null as any
    };
},
methods: {
    openInput(text: string) {
        const gm = new (globalModule as any).Global();
        this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
            text, placeholder: '请输入', autofocus: true,
            placeholderColor: '#878A99', showCursor: true,
            cursorColor: '#3EA6FF', cursorSize: 3
        }));
        this.editFinished = (uuid: string, jsonData: string) => {
            if (uuid !== this.inputTaskUuid) return;
            const result = JSON.parse(jsonData);
            if (result.editConfirmed) {
                // 处理 result.text
            }
        };
        gm.textEditFinished.on(this.editFinished);
    }
},
beforeDestroy() {
    // 必须清理！
    if (this.editFinished) {
        const gm = new (globalModule as any).Global();
        gm.textEditFinished.off(this.editFinished);
        gm.closeTextEdit(this.inputTaskUuid);
    }
}
```

## 调用方

| 文件 | 模式 |
|------|------|
| `keyboard.ts` | Promise 包装 |
| `settingsPage.ts` | 直接事件驱动 |
| `fileManager.ts` | 直接事件驱动 |
| `textEditor.ts` | 直接事件驱动 |
| `bilibiliSearch.ts` | 直接事件驱动 |
| `bilibiliComments.ts` | 直接事件驱动 |
| `aiChat/aiChat.ts` | 直接事件驱动 |
| `neteaseSearch.ts` | 直接事件驱动 |
| `onlineMusic.ts` | 直接事件驱动 |
| `neteaseLogin.ts` | 直接事件驱动 |

## 注意事项

- **必须在 `beforeDestroy()` 中清理**：移除 `textEditFinished` 监听并调用 `closeTextEdit`
- 两种模式不能混用：Promise 包装内部管理生命周期，直接事件驱动由页面管理
- `inputTaskUuid` 用于区分多个并发编辑任务（实际项目中通常只有一个）

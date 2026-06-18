# PulseBox AI 对话模块整理

## 结论

- `pulsebox` 的 AI 功能不是走项目自带后端中转，而是前端根据配置直连 OpenAI 兼容接口。
- AI 主页面是 `ui/src/pages/aiChat/aiChat.vue` 和 `ui/src/pages/aiChat/aiChat.ts`。
- 配置入口在 `ui/src/pages/settingsPage.vue` / `ui/src/pages/settingsPage.ts`。
- 首页入口在 `ui/src/pages/index/index.vue` / `ui/src/pages/index/index.ts`。
- 文本编辑器 `ui/src/pages/textEditor.vue` / `ui/src/pages/textEditor.ts` 复用了 AI 能力做摘要。
- 最核心的实现文件是 `ui/src/utils/aiService.ts`、`ui/src/utils/aiConfig.ts`、`ui/src/utils/db.ts`。

## 参考项目位置

- `PulseBox-master/PulseBox-master`

## AI 相关页面

### 1. 首页入口

- 文件：
  - `ui/src/pages/index/index.vue`
  - `ui/src/pages/index/index.ts`
- 作用：
  - 首页菜单中展示 “AI 助手” 卡片。
  - 点击后执行授权校验。
  - 校验通过后通过 `$falcon.navTo('aiChat', {})` 进入 AI 聊天页。
- 关键方法：
  - `openAiChat()`

### 2. AI 对话主页面

- 文件：
  - `ui/src/pages/aiChat/aiChat.vue`
  - `ui/src/pages/aiChat/aiChat.ts`
- 作用：
  - AI 聊天主界面。
  - 聊天记录查看与切换。
  - 模型选择。
  - 消息发送。
  - 流式输出展示。
  - 思维链展示。
  - 会话删除、清空。
  - 消息复制、编辑重发、重新生成、删除。

#### 页面功能拆解

1. 聊天视图
   - 显示当前会话标题。
   - 显示用户消息和 AI 回复。
   - 用户消息直接显示文本。
   - AI 回复通过 `md-renderer` 渲染。
   - 如果返回了 `reasoningContent`，会显示“思维链”区域。

2. 历史视图
   - 显示全部会话列表。
   - 支持打开某个会话。
   - 支持删除单个会话。
   - 支持清空全部聊天记录。

3. 模型选择
   - 打开模型弹窗。
   - 从 `aiService.getModels()` 获取模型列表。
   - 选择后保存到 `aiConfig.save({ defaultModel: modelId })`。

4. 输入与发送
   - 输入不是普通输入框。
   - 使用系统键盘能力，通过全局模块 `startTextEdit()` 打开输入。
   - 点击发送后走 `sendMessage()`。

5. 消息操作
   - 复制消息。
   - 编辑用户消息后重发。
   - 对 AI 回复重新生成。
   - 删除单条消息。

### 3. 设置页中的 AI 配置区

- 文件：
  - `ui/src/pages/settingsPage.vue`
  - `ui/src/pages/settingsPage.ts`
- 作用：
  - 维护 AI 相关配置。

#### 可配置项

- 接口地址 `aiBaseUrl`
- API Key `aiApiKey`
- 默认模型 `aiDefaultModel`
- 流式输出开关 `enableAIStream`
- 最大 Token `aiMaxTokens`
- 温度 `aiTemperature`

#### 页面行为

- `loadAISettings()`：加载 AI 配置
- `toggleAIStream()`：切换流式输出
- `editAIBaseUrl()`：编辑接口地址
- `editAIApiKey()`：编辑 API Key
- `editAIDefaultModel()`：编辑默认模型
- `editAIMaxTokens()`：编辑最大 Token
- `editAITemperature()`：编辑温度

#### 页面文案透露的信息

- 明确要求填写“自己的 OpenAI 兼容服务地址”。
- 仓库不再内置默认密钥。

### 4. 文本编辑器中的 AI 摘要入口

- 文件：
  - `ui/src/pages/textEditor.vue`
  - `ui/src/pages/textEditor.ts`
- 作用：
  - 对当前文本内容调用 AI 做摘要。
  - 摘要成功后自动新建会话并跳回 AI 聊天页查看结果。

#### 关键流程

- `aiSummarize()`
  - 读取当前文件内容。
  - 拼装提示词：`请帮我总结以下文件内容的主旨摘要...`
  - 调用 `aiService.chat(...)`
  - 成功后 `createConversation(...)`
  - `saveConversation(...)`
  - `$falcon.navTo('aiChat', { conversationId: conv.id })`

## AI 相关 TS 文件

### 1. `ui/src/utils/aiService.ts`

这是最核心的文件，负责：

- 模型列表获取
- 普通聊天请求
- 流式聊天请求
- 会话标题生成
- 聊天记录本地持久化
- 会话读取、删除、索引维护

#### 主要类型

- `Message`
- `Conversation`
- `Model`
- `ChatResponse`

#### 主要方法

- `init()`
- `getModels()`
- `chat(messages, model?)`
- `chatStream(messages, model, onChunk)`
- `getConversations()`
- `getConversation(id)`
- `saveConversation(conversation)`
- `deleteConversation(id)`
- `createConversation(model)`
- `ensureConversationTitle(conversation, messages, model?)`
- `generateTitle(content)`

### 2. `ui/src/utils/aiConfig.ts`

负责 AI 配置管理。

#### 配置结构 `AIConfig`

- `baseUrl`
- `apiKey`
- `defaultModel`
- `maxTokens`
- `temperature`
- `systemPrompt`
- `enableStream`

#### 默认值特点

- `baseUrl: ''`
- `apiKey: ''`
- `defaultModel: ''`
- `enableStream: true`

说明：

- 默认不提供模型服务地址。
- 默认不提供 API Key。
- 默认不提供模型名。
- 用户需要自己在设置页填写。

#### 默认系统提示词

要求模型：

- 输出自然的纯文本中文
- 不要 emoji
- 不要 Markdown
- 不要标题、列表、代码块、加粗、反引号等格式

### 3. `ui/src/utils/db.ts`

负责基础 KV 存储。

#### 用途

- `aiConfig.ts` 用它保存 AI 配置。
- 底层通过文件读写方式，把数据放到 `/userdisk/Favorite`。

### 4. `ui/src/utils/keyboard.ts`

负责系统键盘封装。

#### 用途

- AI 聊天页通过全局模块打开文本输入。
- 文本编辑器也有类似输入交互。

### 5. `ui/src/@types/sixi.d.ts`

这是原生能力声明文件，定义了 AI 模块依赖的底层接口签名。

#### AI 相关声明重点

- `Shell.httpRequest(options)`
- `Shell.httpStream(options)`
- `Shell.readFile(path)`
- `Shell.writeFile(options)`
- `Shell.fileExists(path)`
- `Shell.removeFile(path)`
- `Shell.makeDirs(path)`
- `Shell.readConversationIndex(path)`
- `Shell.on('httpStreamData', callback)`
- `Shell.on('httpStreamError', callback)`
- `Shell.off(...)`

### 6. `ui/src/components/mdRenderer.ts`

不是 AI 专属，但会影响 AI 回复展示。

#### 作用

- 调用 `parseMarkdown()` 渲染回复内容。
- 即使默认提示词要求纯文本，页面层仍然支持 Markdown 展示。

## 接口汇总

## 一、外部 HTTP 接口

### 1. 获取模型列表

- 接口：
  - `{baseUrl}/models`
- 方法：
  - `GET`
- 调用位置：
  - `aiService.getModels()`
- 请求头：
  - `Authorization: Bearer {apiKey}`
- 作用：
  - 获取可选模型列表。

### 2. 聊天接口

- 接口：
  - `{baseUrl}/chat/completions`
- 方法：
  - `POST`
- 调用位置：
  - `aiService.chat()`
  - `aiService.chatStream()`
- 请求体核心字段：
  - `model`
  - `messages`
  - `max_tokens`
  - `temperature`
  - `stream: true`（流式时）
- 作用：
  - 获取 AI 回复。
  - 支持非流式和流式两种模式。

## 二、本地原生接口

这些不是网络接口，而是 AI 模块依赖的本地能力接口。

### 1. 网络请求相关

- `Shell.httpRequest(options)`
  - 普通 HTTP 请求
- `Shell.httpStream(options)`
  - 流式 HTTP 请求
- `Shell.on('httpStreamData', callback)`
  - 接收流式数据块
- `Shell.on('httpStreamError', callback)`
  - 接收流式错误
- `Shell.off(...)`
  - 解除监听

### 2. 文件与持久化相关

- `Shell.makeDirs(path)`
  - 创建数据目录
- `Shell.readFile(path)`
  - 读取会话文件
- `Shell.writeFile({ path, content })`
  - 保存会话文件
- `Shell.fileExists(path)`
  - 判断会话文件是否存在
- `Shell.removeFile(path)`
  - 删除会话文件
- `Shell.readConversationIndex(path)`
  - 读取会话索引

## 三、前端内部方法接口

### `aiService.ts`

- `getModels()`
- `chat()`
- `chatStream()`
- `getConversations()`
- `getConversation()`
- `saveConversation()`
- `deleteConversation()`
- `createConversation()`
- `ensureConversationTitle()`

### `aiChat.ts`

- `loadModels()`
- `loadConversations()`
- `loadConversation(id)`
- `createNewConversation()`
- `sendMessage()`
- `regenerateResponse()`
- `deleteMessage()`
- `newChat()`
- `switchView(view)`

### `settingsPage.ts`

- `loadAISettings()`
- `toggleAIStream()`
- `editAIBaseUrl()`
- `editAIApiKey()`
- `editAIDefaultModel()`
- `editAIMaxTokens()`
- `editAITemperature()`

### `textEditor.ts`

- `aiSummarize()`

## 页面功能与接口对应关系

| 页面/模块 | 使用的主要接口/方法 | 功能 |
| --- | --- | --- |
| `index.ts` | `openAiChat()` | 首页进入 AI 助手 |
| `aiChat.ts` | `getModels()` | 加载模型列表 |
| `aiChat.ts` | `getConversations()` | 加载历史会话列表 |
| `aiChat.ts` | `getConversation(id)` | 打开某个历史会话 |
| `aiChat.ts` | `chat()` / `chatStream()` | 发送聊天请求 |
| `aiChat.ts` | `saveConversation()` | 保存聊天记录 |
| `aiChat.ts` | `deleteConversation()` | 删除会话 |
| `aiChat.ts` | `ensureConversationTitle()` | 首轮消息后生成标题 |
| `settingsPage.ts` | `aiConfig.load()` / `aiConfig.save()` | 加载与保存 AI 参数 |
| `textEditor.ts` | `chat()` + `createConversation()` + `saveConversation()` | 基于文本生成摘要并进入聊天页 |

## 数据存储位置

### 1. AI 配置

- 存储根目录：
  - `/userdisk/Favorite`
- 配置键：
  - `ai_config`

### 2. 会话记录

- 会话目录：
  - `/userdisk/Favorite/conversations`
- 索引文件：
  - `/userdisk/Favorite/conversations/index.json`
- 单会话文件：
  - `/userdisk/Favorite/conversations/{id}.json`

## 完整调用链

### 1. 首页进入 AI

- `index.ts`
- `openAiChat()`
- `$falcon.navTo('aiChat', {})`

### 2. AI 页面初始化

- `aiChat.ts mounted()`
- `aiConfig.load()`
- `loadModels()`
- `aiService.getModels()`
- 请求 `{baseUrl}/models`
- `loadConversations()`
- `aiService.getConversations()`
- 如果有 `conversationId`，则 `loadConversation(id)`
- 否则优先打开最近会话，没有就新建会话

### 3. 发送消息

- `sendMessage()`
- 先把用户消息 push 到 `messages`
- 调用 `ensureConversationTitle()`
- 首轮用户消息会额外触发一次标题生成
- 根据开关决定调用：
  - `aiService.chatStream()`
  - 或 `aiService.chat()`
- 请求 `{baseUrl}/chat/completions`
- 收到回复后追加 assistant message
- `saveConversation()`

### 4. 流式输出

- `chatStream()` 内部生成 `requestId`
- 注册：
  - `Shell.on('httpStreamData', onData)`
  - `Shell.on('httpStreamError', onError)`
- 调用 `Shell.httpStream(...)`
- 实时拼接：
  - `delta.content`
  - `delta.reasoning_content`
- 在 `finally` 中移除监听，避免串流污染

### 5. 文本摘要接入

- `textEditor.ts`
- `aiSummarize()`
- 用文件内容构造 prompt
- 调 `aiService.chat(...)`
- 成功后创建一条新会话
- 保存会话
- 跳转到 `aiChat` 打开这条摘要会话

## 值得当前项目参考的点

### 1. 服务层拆分清楚

- 页面不直接写 HTTP 逻辑。
- 页面统一调 `aiService.ts`。
- 这一点很适合复用。

### 2. 会话索引设计合理

- 用 `index.json` 存列表。
- 用单独 JSON 文件存每个完整会话。
- 历史列表加载更快。

### 3. 流式处理比较完整

- 有 `requestId`
- 有事件监听
- 有错误处理
- 有 `finally` 清理监听

### 4. AI 功能可复用到其他页面

- `textEditor.ts` 已经证明 AI 不是独立页面能力，而是可以作为公共服务接入别的场景。

## 最后判断

如果你只是想抓 `pulsebox` 里 AI 对话实现的核心，优先看这几个文件：

1. `ui/src/pages/aiChat/aiChat.ts`
2. `ui/src/utils/aiService.ts`
3. `ui/src/utils/aiConfig.ts`
4. `ui/src/pages/settingsPage.ts`
5. `ui/src/pages/textEditor.ts`

如果你愿意，我下一步可以继续直接帮你做一版：

- “把 pulsebox 这套 AI 对话结构映射到当前项目里”

我可以按你当前项目的目录结构，直接给你整理成：

- 页面应该放哪里
- service 应该放哪里
- store / 类型定义怎么拆
- 哪些接口可以直接照搬，哪些需要改

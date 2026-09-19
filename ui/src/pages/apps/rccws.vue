<template>
  <div class="app">
    <!-- ===== 左侧导航栏 ===== -->
    <div class="nav-rail">
      <div class="rail-item-wrap" @click="toggleSessionList">
        <div class="rail-item" :class="sessionListOpen ? 'rail-active' : ''">
          <text class="rail-txt">CC</text>
        </div>
        <!-- 全局活动角标（chaty 同款结构：方形 wrap 不裁剪，圆角视觉在内层）：
             任一会话有轮在跑 = 绿点；有跑完未看的 = 红点带完成数（打开即清零） -->
        <div v-if="railUnread > 0" class="rail-badge">
          <text class="rail-badge-txt">{{ railUnread > 99 ? '99+' : railUnread }}</text>
        </div>
        <div v-else-if="railRunning" class="rail-dot"></div>
      </div>
      <div class="rail-item" @click="toggleSettings">
        <text class="rail-txt">设</text>
      </div>
      <div class="rail-spacer"></div>
      <!-- 发送/停止：左下角，chaty 同款纸飞机图标 -->
      <div class="rail-fab" :class="turnRunning ? 'rail-fab-stop' : ''" @click="onFabClick">
        <image v-if="!turnRunning" class="rail-fab-img" :src="require('../../res/svg/telegram.png')"></image>
        <text v-else class="rail-fab-stop-txt">■</text>
      </div>
    </div>

    <!-- ===== 聊天区容器（抽屉悬浮在其上）===== -->
    <div class="chat-wrap">
    <!-- ===== 聊天区 ===== -->
    <div class="chat-zone">
      <scroller class="msg-scroll" ref="msgScroller" :style="msgPadStyle">
        <div v-if="msgHasOlder" class="load-more-wrap" @click="onLoadOlderMessages">
          <div class="load-more-btn">
            <text class="load-more-txt">加载更早消息</text>
          </div>
        </div>

        <div v-for="(m, i) in msgs" :key="m.id">
          <!-- 我方消息：右侧暖灰气泡；点击弹出复制选项框 -->
          <div v-if="m.role === 'user'" class="row-user">
            <div class="user-bubble" @click="openMsgMenu(m.text, $event)">
              <text class="user-text">{{ m.text }}</text>
            </div>
          </div>

          <!-- 工作过程分割线：折叠一轮的工具/中间分析，点击展开（元素在分割线上方） -->
          <div v-else-if="m.role === 'workdiv'" class="work-div" @click="toggleWorkdiv(m)">
            <div class="work-div-line"></div>
            <text class="work-div-txt">{{ workDivLabel(m) }}</text>
            <div class="work-div-line"></div>
          </div>

          <!-- Claude 回复：全宽会话块（CC 终端风格，无气泡）；被折叠的中间块不渲染 -->
          <div v-else-if="m.role === 'cc' && !m._collapsed" class="cc-block">
            <div class="cc-head">
              <text class="cc-glyph">●</text>
              <text class="cc-name">{{ ccNameOf(m) }}</text>
              <text class="cc-state" v-if="m.state === 'streaming'">生成中</text>
              <text class="cc-state cc-state-err" v-else-if="m.state === 'error'">出错</text>
            </div>
            <div class="cc-body">
              <div v-if="m.text" class="md-wrap">
                <template v-for="(blk, bi) in mdBlocksOf(m)">
                  <div v-if="blk.type === 'line'" :key="'b' + bi"
                       :class="['md-line', blk.variant === 'quote' ? 'md-line-quote' : '']"
                       :style="blk.indent ? 'padding-left: ' + (blk.indent * 16) + 'px;' : ''">
                    <text v-if="blk.prefix" :class="['md-' + blk.variant, 'md-prefix']">{{ blk.prefix }}</text>
                    <template v-for="(seg, si) in blk.segments">
                      <!-- 行内图片（![alt](url) / 裸图片链接）：加载失败降级为可复制的文本 -->
                      <image v-if="seg.type === 'image' && !isBadImg(seg.url)" :key="'s' + si"
                             class="md-img" :src="seg.url" resize="contain"
                             @click="openImageViewer(seg.url, $event)" @error="onMdImageError(seg)"></image>
                      <text v-else :key="'s' + si"
                            :class="['md-' + blk.variant, segCls(seg)]"
                            @click="onMdSegClick(seg, $event)">{{ segTextOf(seg) }}</text>
                    </template>
                  </div>
                  <div v-else-if="blk.type === 'code'" :key="'c' + bi" class="md-codeblock"
                       @click="openMsgMenu(blk.text, $event)">
                    <text class="md-codeblock-txt">{{ blk.text }}</text>
                  </div>
                  <!-- 整行图片块：行内只有一张图时独占一行展示，点击全屏预览 -->
                  <div v-else-if="blk.type === 'image'" :key="'i' + bi" class="md-img-wrap">
                    <image v-if="!isBadImg(blk.url)" class="md-img md-img-block" :src="blk.url" resize="contain"
                           @click="openImageViewer(blk.url, $event)" @error="onMdImageError(blk)"></image>
                    <text v-else class="md-paragraph md-img-err" @click="openMsgMenu(blk.url, $event)">[图片加载失败] {{ blk.alt || blk.url }}</text>
                    <text v-if="blk.alt && !isBadImg(blk.url)" class="md-img-alt">{{ blk.alt }}</text>
                  </div>
                  <div v-else-if="blk.type === 'hr'" :key="'h' + bi" class="md-hr"></div>
                  <div v-else-if="blk.type === 'spacer'" :key="'sp' + bi" class="md-spacer"></div>
                </template>
              </div>
              <!-- 思考态：● 思考中 · N tokens -->
              <div v-else-if="m.state === 'thinking'" class="think-row">
                <text class="think-glyph">●</text>
                <text class="think-txt">思考中{{ m.thinkTokens ? ' · ' + fmtTokens(m.thinkTokens) + ' tokens' : '' }}…</text>
              </div>
              <text v-else-if="m.state === 'loading'" class="cc-text cc-text-dim">…</text>
            </div>
            <text class="cc-meta" v-if="m.meta">{{ m.meta }}</text>
          </div>

          <!-- 工具调用：左对齐工具条（名称 · 摘要，单行截断）；折叠时不渲染；
               UI 设置可关掉边框底色，只留灰色文本（图标一并隐藏） -->
          <div v-else-if="m.role === 'tool' && !m._collapsed" :class="rcUiToolFrame ? 'tool-block' : 'tool-block tool-block-plain'">
            <text v-if="rcUiToolFrame" class="tool-glyph">{{ toolGlyphOf(m.text) }}</text>
            <text class="tool-line">{{ m.text }}</text>
          </div>

          <!-- 系统事件：左对齐弱化行 -->
          <div v-else-if="m.role === 'sys'" class="sys-row">
            <text class="sys-dot">·</text>
            <text class="sys-txt">{{ m.text }}</text>
          </div>

          <!-- 提问卡片（ask） -->
          <div v-else-if="m.role === 'ask'" class="ask-card">
            <div class="ask-head">
              <text class="ask-title">{{ m.kind === 'question' ? '? ' + ccNameOf(m) + ' 提问' : '⚠ 权限请求' }}</text>
              <div class="ask-tool-chip" v-if="m.toolName">
                <text class="ask-tool-txt">{{ m.toolName }}</text>
              </div>
            </div>
            <text class="ask-input" v-if="m.inputSummary">{{ m.inputSummary }}</text>

            <!-- permission：允许/拒绝 -->
            <div v-if="m.kind === 'permission' && !m.answered" class="ask-btns">
              <div class="ask-btn ask-allow" @click="onAskReply(m, 'allow')">
                <text class="ask-btn-txt">允许</text>
              </div>
              <div class="ask-btn ask-deny" @click="onAskReply(m, 'deny')">
                <text class="ask-btn-txt">拒绝</text>
              </div>
            </div>

            <!-- question：逐题选项 -->
            <div v-if="m.kind === 'question' && !m.answered">
              <div v-for="(q, qi) in m.questions" :key="'q'+qi" class="ask-q-block">
                <text class="ask-q-text">{{ q.header ? q.header + '：' : '' }}{{ q.question }}</text>
                <div v-for="(opt, oi) in q.options" :key="'o'+oi" class="ask-opt" @click="onPickOption(m, qi, opt.label)">
                  <text class="ask-opt-txt">{{ opt.label }}</text>
                  <text class="ask-opt-desc" v-if="opt.description">{{ opt.description }}</text>
                </div>
              </div>
            </div>

            <text class="ask-answered" v-if="m.answered">✓ 已答复：{{ m.answeredLabel }}</text>
          </div>
        </div>

        <div v-if="msgs.length === 0 && rcLoadingSession" class="empty-hint">
          <text class="empty-glyph empty-glyph-spin">◇</text>
          <text class="empty-t">正在加载会话记录…</text>
        </div>
        <div v-else-if="msgs.length === 0" class="empty-hint">
          <text class="empty-glyph">●</text>
          <text class="empty-t">{{ emptyHintText }}</text>
        </div>
        <text class="anchor" ref="msgBottomAnchor"></text>
      </scroller>
      <!-- 云端补拉提示：浮层而非滚动流内元素——流内出现/消失会顶动底部，
           切换会话时肉眼可见的滚动跳动就来自这里 -->
      <div v-if="rcLoadingSession && msgs.length > 0" class="sync-float">
        <text class="sync-txt">◇ 正在同步云端记录…</text>
      </div>
    </div>

    <!-- ===== 会话抽屉（悬浮展开，点遮罩收起）===== -->
    <div v-if="sessionListOpen" class="drawer-mask" @click="closeSessionDrawer()"></div>
    <div class="side-drawer" v-if="sessionListOpen">
      <div class="side-top">
        <div class="side-btn side-btn-primary" @click="onNewSessionClick">
          <text class="side-btn-txt">＋ 新会话</text>
        </div>
        <div class="side-btn side-btn-ghost" style="margin-right: 6px;" @click="onRemarkClick">
          <text class="side-btn-txt">备注</text>
        </div>
        <div class="side-btn side-btn-ghost" @click="onRefreshSessions">
          <text class="side-btn-txt">{{ rcSessionsLoading ? '拉取…' : '刷新' }}</text>
        </div>
      </div>
      <scroller class="session-scroller">
        <div v-for="(h, i) in rcSessionHistory" :key="'s'+i"
             :class="['c-item', h === rcSessionId ? 'c-active' : '']">
          <!-- 主区与销毁按钮为兄弟节点（行本身无 click）：
               嵌套可点 + .stop 在笔端派发不可靠，点 × 会落成切会话 -->
          <div class="c-main" @click="onPickSession(h)">
            <div class="c-body">
              <div class="c-name-row">
                <div v-if="sessBackendLabel(h)" :class="sessBackendClass(h)">
                  <text class="c-be-txt">{{ sessBackendLabel(h) }}</text>
                </div>
                <text class="c-name">{{ sessTitle(h) }}</text>
                <div v-if="sessUnread(h) > 0" class="c-badge">
                  <text class="c-badge-txt">{{ sessUnread(h) > 99 ? '99+' : sessUnread(h) }}</text>
                </div>
                <text v-else-if="sessTime(h)" class="c-time">{{ sessTime(h) }}</text>
              </div>
              <div class="c-sum-row">
                <text class="c-summary">{{ sessSummary(h) }}</text>
                <text v-if="sessRunning(h)" class="c-run">● 运行中</text>
              </div>
            </div>
          </div>
          <!-- 3 秒内再点=销毁；armed 态直接变红显示「确认」（toast 抽屉里易被忽略） -->
          <div class="c-row-del" @click="onRowDeleteClick(h)">
            <text :class="[isRowDelArmed(h) ? 'c-row-del-txt-armed' : 'c-row-del-txt']">{{ isRowDelArmed(h) ? '确认' : '×' }}</text>
          </div>
        </div>
        <div v-if="rcSessionHistory.length === 0" class="sess-empty">
          <text class="sess-empty-txt">暂无历史会话</text>
        </div>
      </scroller>

      <!-- 新会话后端选择：抽屉内 absolute 覆盖层（悬浮视图名额不新增 fixed 层） -->
      <div v-if="sessNewSheet" class="new-sheet">
        <text class="new-sheet-title">新建会话类型</text>
        <div class="new-sheet-row" @click="onPickNewBackend('claude', '')">
          <text class="new-sheet-name">Claude</text>
          <text class="new-sheet-sub">本机 CLI · 走渠道/模型设置</text>
        </div>
        <div v-for="(g, gi) in rcGateways" :key="'gw' + gi"
             class="new-sheet-row" @click="onPickNewBackend('openclaw', g.name)">
          <text class="new-sheet-name">OpenClaw · {{ g.name }}</text>
          <text class="new-sheet-sub">{{ g.agent }} · {{ g.url }}</text>
        </div>
        <div v-if="rcGateways.length === 0" class="new-sheet-row new-sheet-off">
          <text class="new-sheet-name">OpenClaw</text>
          <text class="new-sheet-sub">未配置网关（网页端·后端设置里添加）</text>
        </div>
        <div class="new-sheet-row new-sheet-cancel" @click="sessNewSheet = false">
          <text class="new-sheet-name">取消</text>
        </div>
      </div>
    </div>
    </div><!-- /chat-wrap -->

    <!-- ===== 设置弹窗（左侧分栏：连接 / UI 设置 / 渠道设置；全高直角面板）===== -->
    <div v-if="showSettings" class="modal-overlay" @click="showSettings = false">
      <div class="modal-box" @click.stop="">
        <div class="set-nav">
          <div :class="['set-nav-item', setTab === 'conn' ? 'set-nav-active' : '']" @click="setTab = 'conn'">
            <text :class="['set-nav-txt', setTab === 'conn' ? 'set-nav-txt-on' : '']">连接</text>
          </div>
          <div :class="['set-nav-item', setTab === 'env' ? 'set-nav-active' : '']" @click="setTab = 'env'; refreshBackends()">
            <text :class="['set-nav-txt', setTab === 'env' ? 'set-nav-txt-on' : '']">环境设置</text>
          </div>
          <div :class="['set-nav-item', setTab === 'ui' ? 'set-nav-active' : '']" @click="setTab = 'ui'">
            <text :class="['set-nav-txt', setTab === 'ui' ? 'set-nav-txt-on' : '']">UI 设置</text>
          </div>
          <div :class="['set-nav-item', setTab === 'channel' ? 'set-nav-active' : '']" @click="setTab = 'channel'; refreshChannels()">
            <text :class="['set-nav-txt', setTab === 'channel' ? 'set-nav-txt-on' : '']">渠道设置</text>
          </div>
        </div>

        <div class="set-body">
          <scroller v-if="setTab === 'conn'" class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">连接</text>

              <div class="modal-field">
                <text class="field-label">服务器地址</text>
                <div class="field-input" @click="editField('rcWsUrl')">
                  <text class="field-input-txt">{{ rcWsUrl || 'wss://…' }}</text>
                </div>
              </div>

              <div class="modal-field">
                <text class="field-label">Token</text>
                <div class="field-input" @click="editField('rcToken')">
                  <text class="field-input-txt">{{ rcToken ? '••••••••' : '未填写' }}</text>
                </div>
              </div>

              <div class="modal-field">
                <text class="field-label">权限</text>
                <div class="field-input field-input-row" @click="toggleAutoAllow">
                  <text class="field-input-txt">{{ autoAllowPermissions ? '完全允许（CLI 直接放行，零延迟）' : '每次询问' }}</text>
                  <text class="field-input-switch">{{ autoAllowPermissions ? '开' : '关' }}</text>
                </div>
              </div>

              <div class="modal-field">
                <text class="field-label">后台运行</text>
                <div class="field-input field-input-row" @click="toggleBackgroundMode">
                  <text class="field-input-txt">{{ backgroundMode ? '保持后台（退出页面任务继续跑）' : '关闭（退出即断开）' }}</text>
                  <text class="field-input-switch">{{ backgroundMode ? '开' : '关' }}</text>
                </div>
              </div>

              <text class="set-hint" v-if="rcStatusMessage">{{ rcStatusMessage }}</text>

              <div class="modal-btns">
                <div class="modal-btn modal-btn-primary" @click="onConnectClick">
                  <text class="modal-btn-txt">{{ rcWsConnected ? '重连' : '连接' }}</text>
                </div>
                <div class="modal-btn modal-btn-danger" @click="onDisconnectClick">
                  <text class="modal-btn-txt">断开</text>
                </div>
                <div class="modal-btn modal-btn-secondary" @click="showSettings = false">
                  <text class="modal-btn-txt">关闭</text>
                </div>
              </div>

              <div class="modal-danger-line" @click="onDropSessionClick">
                <text class="modal-danger-txt">销毁当前会话</text>
              </div>
              <div class="modal-danger-line" @click="onRebuildLocalClick">
                <text class="modal-danger-txt">重建本地记录（清污染后全量重拉）</text>
              </div>
            </div>
          </scroller>

          <scroller v-else-if="setTab === 'env'" class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">环境设置</text>

              <!-- 本机 CLI 路径：改完对新拉起的会话生效（运行中的进程不受影响） -->
              <div class="modal-field">
                <text class="field-label">Claude Code 路径</text>
                <div class="field-input" @click="editClaudeBin">
                  <text class="field-input-txt">{{ rcClaudeBin || '/usr/local/bin/claude' }}</text>
                </div>
              </div>
              <div class="modal-field">
                <text class="field-label">Codex 路径</text>
                <div class="field-input" @click="editCodexBin">
                  <text class="field-input-txt">{{ rcCodexBin || 'codex' }}</text>
                </div>
              </div>

              <!-- 默认后端：不带 backend 参数新建会话时的兜底（网页端/其它客户端） -->
              <text class="field-label">默认后端（未指定时新建）</text>
              <div v-for="b in backendOptList" :key="'be-' + b.k" class="chan-item" @click="applyDefaultBackend(b.k)">
                <text class="chan-name">{{ b.label }}</text>
                <text v-if="rcDefaultBackend === b.k" class="chan-mark">● 当前</text>
              </div>

              <!-- OpenClaw 网关：主区点行 = 连通测试；「编辑 / ×」为兄弟节点（嵌套派发不可靠） -->
              <text class="field-label">OpenClaw 网关（点击行测试连通）</text>
              <div v-for="g in rcGateways" :key="'gwe-' + g.name" class="chan-item">
                <div class="chan-main" @click="testBackend('openclaw:' + g.name)">
                  <text class="chan-name">{{ g.name }}{{ g.token_tail ? ' ····' + g.token_tail : '' }}</text>
                </div>
                <div class="chan-edit" @click="editGateway(g.name)"><text class="chan-edit-txt">编辑</text></div>
                <div class="chan-del" @click="armDeleteGateway(g.name)">
                  <text :class="[isGwDelArmed(g.name) ? 'chan-del-txt-armed' : 'chan-del-txt']">{{ isGwDelArmed(g.name) ? '确认' : '×' }}</text>
                </div>
              </div>
              <div v-if="!rcGateways.length" class="chan-refresh" @click="refreshBackends">
                <text class="chan-refresh-txt">{{ rcWsConnected ? '拉取网关列表' : '未连接，连上后可配置' }}</text>
              </div>
              <div class="chan-refresh" @click="addGateway">
                <text class="chan-refresh-txt">＋ 新增网关（地址 + Token）</text>
              </div>

              <!-- 本机后端连通测试：服务端代测 --version，结果就地展示 -->
              <div class="modal-field">
                <text class="field-label">本机后端连通测试</text>
                <div class="field-input field-input-row" @click="testBackend('claude')">
                  <text class="field-input-txt">Claude Code（--version）</text>
                  <text class="field-input-switch">测试</text>
                </div>
                <div class="field-input field-input-row" style="margin-top: 6px;" @click="testBackend('codex')">
                  <text class="field-input-txt">Codex（--version）</text>
                  <text class="field-input-switch">测试</text>
                </div>
                <text v-if="backendTestResult" :class="['test-result', backendTestOk ? 'test-ok' : 'test-err']">{{ backendTestResult }}</text>
              </div>

              <text class="set-hint">本页配置存于服务端，对新会话生效；网关 Token 不回显，编辑时留空即保留原值</text>
            </div>
          </scroller>

          <scroller v-else-if="setTab === 'channel'" class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">渠道设置</text>

              <!-- 渠道列表：机器默认 + 服务端配置的上游。主区点行切换，
                   「编辑」为兄弟节点（嵌套派发不可靠）；下面可新增/删除渠道 -->
              <text class="field-label">模型渠道（点击切换）</text>
              <div class="chan-item" @click="applyChannel('')">
                <text class="chan-name">机器默认（继承服务端）</text>
                <text v-if="!rcChannel" class="chan-mark">● 当前</text>
              </div>
              <div v-for="ch in rcChannels" :key="'ch-' + ch.name" class="chan-item">
                <div class="chan-main" @click="applyChannel(ch.name)">
                  <text class="chan-name">{{ ch.label }}{{ ch.key_tail ? ' ····' + ch.key_tail : '' }}</text>
                  <text v-if="rcChannel === ch.name" class="chan-mark">● 当前</text>
                </div>
                <div class="chan-edit" @click="editChannel(ch.name)"><text class="chan-edit-txt">编辑</text></div>
              </div>
              <div v-if="!rcChannels.length" class="chan-refresh" @click="refreshChannels">
                <text class="chan-refresh-txt">{{ rcWsConnected ? '拉取渠道列表' : '未连接，连上后可拉取' }}</text>
              </div>
              <div class="chan-refresh" @click="addChannel">
                <text class="chan-refresh-txt">＋ 新增渠道（上游端点 + API Key）</text>
              </div>
              <div class="chan-refresh" @click="deleteCurrentChannel">
                <text class="chan-refresh-txt">{{ rcChannel ? '删除当前渠道（' + rcChannel + '）' : '删除渠道：先选中一个' }}</text>
              </div>

              <!-- 拉取模型：服务端代访问上游 GET /v1/models（密钥不出服务器） -->
              <div class="modal-field">
                <text class="field-label">上游模型（先选渠道，再拉取）</text>
                <div class="field-input field-input-row" @click="pullModels">
                  <text class="field-input-txt">{{ modelsStatusLabel }}</text>
                  <text class="field-input-switch">{{ rcModelsLoading ? '…' : '拉取' }}</text>
                </div>
              </div>

              <!-- 模型列表：点行 = 绑定到 CC 并立即切换（空闲时重启 CLI，--resume 保历史） -->
              <div v-for="m in currentModelList" :key="'md-' + m" class="chan-item" @click="applyBoundModel(m)">
                <text class="chan-name">{{ m }}</text>
                <text v-if="channelBoundModel(rcChannel) === m" class="chan-mark">● 绑定</text>
              </div>

              <!-- 手动输入：上游列表之外的自定义模型名 -->
              <div class="chan-refresh" @click="bindModel">
                <text class="chan-refresh-txt">手动输入模型名…</text>
              </div>

              <!-- 测试模型：服务端代发最小请求，不占会话不重启 CLI -->
              <div class="modal-field">
                <text class="field-label">测试模型</text>
                <div class="field-input field-input-row" @click="testModel">
                  <text class="field-input-txt">{{ channelTesting ? '测试中…' : '最小请求验证渠道端点与模型可用性' }}</text>
                  <text class="field-input-switch">{{ channelTesting ? '…' : '测试' }}</text>
                </div>
                <text v-if="channelTestResult" :class="['test-result', channelTestOk ? 'test-ok' : 'test-err']">{{ channelTestResult }}</text>
              </div>

              <text class="set-hint">显式渠道经 --settings 下发端点与模型，切换空闲时即时重启 CLI 生效（--resume 保留历史）；「机器默认」= 继承服务端现状</text>
            </div>
          </scroller>

          <scroller v-else class="modal-scroll" show-scrollbar="false">
            <div class="set-pane">
              <text class="modal-title">UI 设置</text>

              <!-- 消息区左右内边距：键盘输入，16–120px 夹紧，立即生效 -->
              <div class="modal-field">
                <text class="field-label">消息区左右边距</text>
                <div class="field-input field-input-row" @click="editMsgPad">
                  <text class="field-input-txt">{{ rcUiPadX }}px（可输 16–120）</text>
                  <text class="field-input-switch">调整</text>
                </div>
              </div>

              <!-- 工具行样式：开 = 边框+底色（现有样式）；关 = 仅灰色文本 -->
              <div class="modal-field">
                <text class="field-label">工具行边框</text>
                <div class="field-input field-input-row" @click="toggleToolFrame">
                  <text class="field-input-txt">{{ rcUiToolFrame ? '边框 + 底色' : '仅灰色文本（无边框无底色）' }}</text>
                  <text class="field-input-switch">{{ rcUiToolFrame ? '开' : '关' }}</text>
                </div>
              </div>

              <text class="set-hint">改动立即生效并保存</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <!-- ===== 启动画面（参考哔哩：最短展示 + 连接状态确认后过渡进主界面，
         盖住初始化期间设置弹窗/空界面的闪现）===== -->
    <div v-if="splashShow" class="splash">
      <div class="splash-logo">
        <image class="splash-logo-img" :src="require('../../res/svg/telegram.png')"></image>
      </div>
      <text class="splash-title">Claude Bridge</text>
      <text v-if="splashStatus === 'checking'" class="splash-spin">{{ splashSpin }}</text>
      <text class="splash-status" :class="['splash-st-' + splashStatus]">{{ splashStatusText }}</text>
    </div>

    <!-- ===== 消息复制菜单（参考 chaty.vue：点击消息/代码块/行内代码弹出，点遮罩关闭）===== -->
    <div v-if="msgMenu.visible" class="msg-menu-layer" @click="closeMsgMenu">
      <div class="msg-menu-box" :style="{ left: msgMenu.left + 'px', top: msgMenu.top + 'px' }" @click.stop="">
        <div class="msg-menu-item" @click="doMsgMenuCopy">
          <image class="msg-menu-icon" :src="require('./chaty/copy.png')"></image>
          <text class="msg-menu-txt">复制</text>
        </div>
      </div>
    </div>

    <!-- ===== 图片全屏预览（splash/msg-menu 同款 absolute 满屏拓扑：点击任意处关闭）===== -->
    <div v-if="imgViewerUrl" class="img-viewer" @click="closeImageViewer">
      <image v-if="!imgViewerError" class="img-viewer-img" :src="imgViewerUrl" resize="contain"
             @error="onImgViewerError" @click="closeImageViewer"></image>
      <text v-else class="img-viewer-err">图片加载失败</text>
    </div>
  </div>
</template>

<script>
import {
  rccwsMixin,
  rcString,
  rcShortId,
  rcSummarizeInput,
  rcNormalizeQuestions,
  rcBuildQuestionAnswers,
  rcNormalizeMsgForStore,
  rcMsgReadWindow,
  rcMsgNormalizeMeta,
  rcMsgMetaKey,
  rcMsgAppend,
  rcMsgClear,
  rcLiveNew,
  rcLiveSeen,
  rcLiveRecordFrame,
  rcLiveRecordAux,
  rcLiveFlush,
  rcLiveFlushAll,
  rcWriteLocalMid,
  rcReadAskAns,
  rcWriteAskAns,
  rcWriteTextFix,
  rcApplyTextFix,
  RCCWS_DB_KEY,
  RCCWS_SESS_STATE_KEY
} from '../../rccws.js';
import { openKeyboard } from '../../res/base.js';

let msgSeq = 0;

export default {
  name: 'rccws',
  mixins: [rccwsMixin],
    data() {
    return {
      // 启动画面：盖住初始化（bridge 就绪/读取配置/建连）期间的界面闪现
      splashShow: true,
      splashStatus: 'checking', // checking | ok | fail
      splashSpin: '◐',
      showSettings: true,
      sessionListOpen: false,
      rcChannels: [],
      // 新会话后端选择浮层（抽屉内 absolute 层）：openclaw 网关列表来自 backends.list
      sessNewSheet: false,
      rowDelArm: null, // 会话行 × 的待确认状态 {sid, ts}（进 data 驱动按钮态渲染）
      gwDelArm: null, // 网关行 × 的待确认状态 {name, ts}
      rcGateways: [],
      // 环境设置（backends.list / backends.save）：本机 CLI 路径 + 默认后端
      rcClaudeBin: '',
      rcCodexBin: '',
      rcDefaultBackend: 'claude',
      backendOptList: [
        { k: 'claude', label: 'Claude（本机 CLI）' },
        { k: 'codex', label: 'Codex（本机 CLI）' },
        { k: 'openclaw', label: 'OpenClaw（网关）' }
      ],
      // backends.test：进行中标记 + 结果展示（test-result 样式与渠道测试共用）
      backendTesting: false,
      backendTestOk: null,
      backendTestResult: '',
      // 消息复制菜单（参考 chaty.vue）：text = 待复制内容，left/top = 弹出位置
      msgMenu: { visible: false, text: '', left: 240, top: 120 },
      // 图片解析展示：全屏预览态 + 加载失败黑名单（失败降级为可复制文本行）
      imgViewerUrl: '',
      imgViewerError: false,
      imgErrors: [],
      // 上游模型拉取（channel.models）进行中标记
      rcModelsLoading: false,
      // 渠道/模型测试（channel.test）：进行中标记 + 结果展示
      channelTesting: false,
      channelTestOk: null,
      channelTestResult: '',
      // 会话状态（后台引擎持久化 + 本页维护）：{ [sid]: { running, unread, lastText, lastTime } }
      rcSessState: {},
      msgs: [],
      turnRunning: false,
      streamingMsg: null,
      rcLoadingSession: false, // 切会话/重连后云端补拉中：给显式等待提示
      rcSessionsLoading: false,
      rcModal: null,
      setTab: 'conn', // 设置面板左侧分栏：conn 连接 | env 环境设置 | ui UI 设置 | channel 渠道设置
      askMap: {},
      selChoices: [],
      // 本地历史翻页状态：当前会话已加载的 shard 游标
      msgHasOlder: false,
      msgStartShard: 0,
      msgEndShard: -1,
      _msgSaveTimer: null
    };
  },
  computed: {
    // CC 图标全局活动状态（数据源 rcSessState：本页帧同步 + 抽屉轮询都会更新，
    // 抽屉关着时后台会话的 final/delta 广播帧也走 syncSessStateFromFrame 实时进状态）
    railRunning: function () {
      var st = this.rcSessState || {};
      for (var k in st) {
        if (st[k] && st[k].running) return true;
      }
      return false;
    },
    railUnread: function () {
      var st = this.rcSessState || {};
      var n = 0;
      for (var k in st) {
        n += (parseInt(st[k] && st[k].unread, 10) || 0);
      }
      return n;
    },
    emptyHintText: function () {
      if (!this.rcToken) return '先点「设置」填写 Token';
      if (!this.rcWsConnected) return '未连接服务器';
      return '新建会话后开始对话';
    },
    // 当前渠道显示名：机器默认 / 服务端渠道 label（model）
    channelLabel: function () {
      var ch = this.channelOf(this.rcChannel);
      if (ch) return rcString(ch.label) + (ch.model ? '（' + rcString(ch.model) + '）' : '');
      return this.rcChannel || '机器默认（不指定）';
    },
    // 当前渠道的模型候选：绑定 > 上游拉取 > 渠道静态配置（去重）
    currentModelList: function () {
      return this.channelModelList(this.rcChannel);
    },
    // 拉取行状态文案
    modelsStatusLabel: function () {
      if (!this.rcChannel) return '机器默认无上游端点，先选具体渠道';
      if (this.rcModelsLoading) return '正在拉取…';
      var pulled = this.rcModelLists ? this.rcModelLists[this.rcChannel] : null;
      if (pulled && pulled.length) return '已拉取 ' + pulled.length + ' 个（再点刷新）';
      return '从上游拉取可用模型列表';
    },
    splashStatusText: function () {
      if (this.splashStatus === 'ok') return '✓ 连接正常';
      if (this.splashStatus === 'fail') return '⚠ 未连接';
      return '正在确认连接…';
    },
    // 消息区左右内边距（UI 设置可调，覆盖 .msg-scroll 的类默认值）
    msgPadStyle: function () {
      return 'padding: 14px ' + (parseInt(this.rcUiPadX, 10) || 50) + 'px;';
    }
  },
  mounted: function () {
    try { this.rcModal = weex.requireModule('modal'); } catch (e) {}
    var self = this;
    var initialize = function (attempt) {
      if (self._rccwsBridgeReady) return;
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      var actualM = M && M.default ? M.default : M;
      if ((!actualM || !actualM.Fetch || !actualM.Fetch.WebSocket) && attempt < 8) {
        self._rccwsBridgeInitTimer = setTimeout(function () { initialize(attempt + 1); }, 250);
        return;
      }
      self._rccwsBridgeInitTimer = null;
      self._rccwsBridgeReady = !!actualM;
      self.initRccwsBridge(actualM);
      self.loadRccwsSettings();
      self._rcLiveInit(); // 实时记录器（含盘上水位表读入）
      // 会话状态：后台引擎独守时写盘，这里读入展示（运行中/未读角标）
      try {
        var st = self.$rccwsDbase && self.$rccwsDbase.read(RCCWS_SESS_STATE_KEY);
        if (st && typeof st === 'object' && !Array.isArray(st)) self.rcSessState = st;
      } catch (e) {}
      // 页面重开：先把本地历史上屏（服务端 resume 的补推由 onHistory 去重合并）
      if (self.rcSessionId) {
        if (self.loadLocalMessages(self.rcSessionId)) self.scrollBottom();
        // 恢复即进入该会话：关页期间引擎攒的未读在这里清掉，
        // 否则 rail 角标一直挂着"没有新消息却显示 1"
        self.markSessRead(self.rcSessionId);
      }
      if (self.rcToken && self.rcWsUrl) {
        self.showSettings = false;
        setTimeout(function () { self.rcConnect(); }, 300);
      }
      self._startSplashWatch();
    };
    setTimeout(function () { initialize(0); }, 300);
  },
  beforeDestroy: function () {
    if (this._splashTimer) { clearInterval(this._splashTimer); this._splashTimer = null; }
    if (this._rccwsBridgeInitTimer) { clearTimeout(this._rccwsBridgeInitTimer); this._rccwsBridgeInitTimer = null; }
    this.stopSessPoll(); // 抽屉轮询定时器不带走
    if (this._rcStaleTimer) { clearTimeout(this._rcStaleTimer); this._rcStaleTimer = null; }
    // 退出页面前把未落盘的新消息立刻冲进本地（防抖定时器可能来不及触发）；
    // 正文先于水位——核验式水位落盘要求它引用的正文确凿在盘
    if (this._msgSaveTimer) { clearTimeout(this._msgSaveTimer); this._msgSaveTimer = null; }
    try { this.saveLocalMessages(); } catch (e) {}
    // 实时仓冲盘（未答缓冲 + 水位核验收敛），后台引擎接手记账前不丢条目
    try { rcLiveFlushAll(this._rcLive, this.$rccwsDbase); } catch (e) {}
    // 后台模式下连接归桌面引擎持有，页面退出只需交还控制权
    this._stopBgSync();
    if (!this.backgroundMode) this.rcDisconnect();
  },
  methods: {
    // ===== 启动画面：确认连接状态后过渡进主界面 =====
    // 最短展示 600ms（动画完整性）→ 已连接：亮「✓ 连接正常」350ms 后收起；
    // 未配置令牌/鉴权失败/超时 6s：亮「⚠ 未连接」900ms 后收起（鉴权失败顺带弹设置）
    _startSplashWatch: function () {
      var self = this;
      if (this._splashTimer) return;
      var t0 = Date.now();
      var done = false;
      var finish = function (status, hold) {
        if (done) return;
        done = true;
        self.splashStatus = status;
        clearInterval(self._splashTimer);
        self._splashTimer = null;
        setTimeout(function () {
          self.splashShow = false;
          if (status === 'fail' && self.rcWsState === 'auth_error') self.showSettings = true;
        }, hold);
      };
      this._splashTimer = setInterval(function () {
        var el = Date.now() - t0;
        // checking 期间转圈（◐◑ 交替，设备字体实测可渲染）
        if (self.splashStatus === 'checking') self.splashSpin = (el / 300) % 2 < 1 ? '◐' : '◑';
        if (el < 600) return;
        if (self.rcWsConnected) { finish('ok', 350); return; }
        if (!self.rcToken || !self.rcWsUrl) { finish('fail', 900); return; } // 没配置：不用等
        if (self.rcWsState === 'auth_error') { finish('fail', 900); return; }
        if (el > 6000) { finish('fail', 900); } // 网络差：进主界面，状态栏会继续显示重连
      }, 150);
    },

    // ===== 软键盘（笔端 openKeyboard，替代原生 input）=====
    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },
    editField: function (field) {
      var self = this;
      self.callKeyboard(rcString(self[field]), function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },
    onFabClick: function () {
      if (this.turnRunning) { this.onStopClick(); return; }
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      var self = this;
      self.callKeyboard('', function (val) {
        var text = rcString(val).trim();
        if (text.length > 0) self.onSendText(text);
      });
    },
    onSendText: function (text) {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      // 上一轮是异常截断（底部开放分割线）：发新消息时把它折叠掉
      this.collapseOpenDivAtBottom();
      this._rcResendText = ''; // 用户主动发了新的，旧暂存作废
      this.pushMsg('user', { text: text });
      this.turnRunning = true;
      // 标题 = 最后一轮对话（本条消息首行截 24 字）：每次发送都刷新，
      // forceTitle 覆盖旧标题并标记 titleLocal（本地标题优先于服务端回填）
      var firstLine = rcString(text).split('\n')[0].trim();
      this.setSessState(this.rcSessionId, { running: true, title: firstLine.slice(0, 24), forceTitle: true });
      // 与直接使用 cc 一致：消息发出立刻出 Claude 状态块（思考/生成中），
      // 不用等第一条 delta；thinking 事件会把 meta 更新为 token 数。
      this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '', thinkTokens: 0 });
      var echo = this.rcSend('send', { session_id: this.rcSessionId, text: text, stream: true,
        permission_mode: this.permModeParam() }); // 全局开关随帧上报：revive/旧会话自愈
      if (!echo) {
        this.turnRunning = false;
        this.streamingMsg = null;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onStopClick: function () {
      if (!this.rcSessionId) return;
      this.rcSend('stop', { session_id: this.rcSessionId });
    },

    // ===== 渲染辅助 =====
    // 工具条图标：从 "ToolName：brief" 里取工具名映射符号
    // 只用设备字体确定能渲染的字符：ASCII + 几何图形块（U+25A0-U+25FF）+ 基础箭头/数学符
    toolGlyphOf: function (text) {
      var name = rcString(text).split('：')[0].split(':')[0].trim();
      var map = {
        Bash: '$', Read: '▤', Grep: '◎', Glob: '▦',
        Edit: '◆', Write: '◆', NotebookEdit: '◆',
        WebFetch: '↓', WebSearch: '◎', Task: '▶',
        TodoWrite: '✓', AskUserQuestion: '?'
      };
      return map[name] || '◆';
    },

    // ===== Markdown 解析（参考 assis.vue，裁剪版）=====
    // 块级：``` 代码块 / # 标题1-6 / > 引用 / - * 有序无序列表 / --- 分割线 / 整行图片
    // 行内：**加粗** *斜体* `行内代码` [链接](url) ![图](url) 裸图片URL；流式时正文尾部带 ▌ 光标
    // 桥媒体代理相对路径（/oc-media/…，openclaw 图片块）按桥地址补全成绝对 URL：
    // rcWsUrl wss://host[:port][/前缀]/ws → http(s)://host[:port][/前缀]
    rcMediaUrl: function (url) {
      var u = rcString(url).trim();
      if (u.indexOf('/oc-media/') !== 0) return u;
      var base = rcString(this.rcWsUrl).trim().replace(/^ws/i, 'http').replace(/\/ws[/?]?.*$/, '');
      return base + u;
    },
    rcMdSegments: function (text) {
      var source = String(text || '');
      var parts = [];
      // ★ 图片规则必须排在链接前面：否则 ![alt](url) 的 [alt](url) 会先被链接吃掉、留下孤 "!"
      var regex = /!\[([^\]]*)\]\(([^)\s]+)\)|\*\*([^\n]+?)\*\*|\*([^\n]+?)\*|`([^`\n]+?)`|\[([^\]]+)\]\(([^)]+)\)|(https?:\/\/[^\s"'<>()\[\]（），。；：！？]+\.(?:png|jpe?g|gif|webp|bmp)(?:[?#][^\s"'<>()\[\]（），。；：！？]*)?)/gi;
      var last = 0, m;
      while ((m = regex.exec(source))) {
        if (m.index > last) parts.push({ type: 'text', text: source.slice(last, m.index) });
        if (m[1] !== undefined && m[2]) parts.push({ type: 'image', text: m[1] || '[图片]', alt: m[1] || '', url: this.rcMediaUrl(m[2]) });
        else if (m[3]) parts.push({ type: 'bold', text: m[3] });
        else if (m[4]) parts.push({ type: 'italic', text: m[4] });
        else if (m[5]) parts.push({ type: 'code', text: m[5] });
        else if (m[6]) parts.push({ type: 'link', text: m[6], url: m[7] });
        else if (m[8]) parts.push({ type: 'image', text: '[图片]', alt: '', url: m[8] });
        last = regex.lastIndex;
      }
      if (last < source.length) parts.push({ type: 'text', text: source.slice(last) });
      if (!parts.length) parts.push({ type: 'text', text: source });
      return parts;
    },
    rcMdLine: function (variant, text, prefix, indent) {
      return { type: 'line', variant: variant, prefix: prefix || '', indent: indent || 0, segments: this.rcMdSegments(text) };
    },
    rcMdBlocks: function (text, streaming) {
      var source = String(text || '');
      if (streaming) source += ' ▌';
      source = source.replace(/\r\n/g, '\n');
      var blocks = [];
      var lines = source.split('\n');
      var inCode = false, codeBuf = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var fence = line.match(/^\s*```(.*)$/);
        if (fence) {
          if (!inCode) { inCode = true; codeBuf = []; }
          else { blocks.push({ type: 'code', text: codeBuf.join('\n') }); inCode = false; }
          continue;
        }
        if (inCode) { codeBuf.push(line); continue; }
        var trimmed = line.trim();
        if (!trimmed) {
          if (blocks.length && blocks[blocks.length - 1].type !== 'spacer') blocks.push({ type: 'spacer' });
          continue;
        }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) { blocks.push({ type: 'hr' }); continue; }
        // ★ 整行图片独占一块展示（markdown 图 / 裸图片链接），不与文字混排
        var imgMd = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
        if (imgMd) { blocks.push({ type: 'image', url: this.rcMediaUrl(imgMd[2]), alt: imgMd[1] || '' }); continue; }
        var imgBare = trimmed.match(/^(https?:\/\/[^\s"'<>()\[\]（），。；：！？]+\.(?:png|jpe?g|gif|webp|bmp)(?:[?#][^\s"'<>()\[\]（），。；：！？]*)?)$/i);
        if (imgBare) { blocks.push({ type: 'image', url: imgBare[1], alt: '' }); continue; }
        var h = trimmed.match(/^(#{1,6})\s+(.+)$/);
        if (h) { var lv = h[1].length > 3 ? 3 : h[1].length; blocks.push(this.rcMdLine('heading' + lv, h[2], '', 0)); continue; }
        var q = line.match(/^\s*>\s?(.*)$/);
        if (q) { blocks.push(this.rcMdLine('quote', q[1], '', Math.floor((line.length - line.replace(/^\s+/, '').length) / 2))); continue; }
        var ul = line.match(/^(\s*)[-*+]\s+(.+)$/);
        if (ul) { blocks.push(this.rcMdLine('list', ul[2], '• ', Math.floor(ul[1].length / 2))); continue; }
        var ol = line.match(/^(\s*)(\d+)[.、]\s+(.+)$/);
        if (ol) { blocks.push(this.rcMdLine('list', ol[3], ol[2] + '. ', Math.floor(ol[1].length / 2))); continue; }
        blocks.push(this.rcMdLine('paragraph', line, '', 0));
      }
      if (inCode && codeBuf.length) blocks.push({ type: 'code', text: codeBuf.join('\n') });
      return blocks;
    },
    mdBlocksOf: function (m) {
      var ref = rcString(m.text) + '|' + (m.state === 'streaming' ? 's' : 'd');
      if (m.__mdRef === ref && m.__mdBlocks) return m.__mdBlocks;
      var blocks = this.rcMdBlocks(m.text, m.state === 'streaming');
      m.__mdRef = ref;
      m.__mdBlocks = blocks;
      return blocks;
    },
    segCls: function (seg) {
      if (!seg) return '';
      if (seg.type === 'bold') return 'md-bold';
      if (seg.type === 'italic') return 'md-italic';
      if (seg.type === 'code') return 'md-code';
      if (seg.type === 'link') return 'md-link';
      if (seg.type === 'image') return this.isBadImg(seg.url) ? 'md-img-err' : '';
      return '';
    },

    // ===== 图片解析展示 =====
    // seg 文本取值：图片段降级时显示 "[图片] url"（可点复制），正常段原样
    segTextOf: function (seg) {
      if (!seg) return '';
      if (seg.type === 'image') return '[图片] ' + (seg.alt || seg.url || '');
      return seg.text;
    },
    isBadImg: function (url) {
      return !!url && this.imgErrors.indexOf(url) >= 0;
    },
    onMdImageError: function (seg) {
      var url = seg && seg.url;
      if (url && this.imgErrors.indexOf(url) < 0) this.imgErrors.push(url);
    },
    openImageViewer: function (url) {
      url = rcString(url);
      if (!url) return;
      this.imgViewerUrl = url;
      this.imgViewerError = false;
    },
    closeImageViewer: function () {
      this.imgViewerUrl = '';
      this.imgViewerError = false;
    },
    onImgViewerError: function () {
      this.imgViewerError = true;
    },

    // ===== 消息复制（参考 chaty.vue：点击弹出选项框 → 写入剪贴板历史）=====
    // 行内片段点击：行内代码（`code`）弹复制；加载失败的图片段同样弹复制（复制原链接）
    onMdSegClick: function (seg, event) {
      if (!seg) return;
      if (seg.type === 'image') {
        if (this.isBadImg(seg.url)) this.openMsgMenu(seg.url, event);
        return;
      }
      if (seg.type !== 'code' || !seg.text) return;
      this.openMsgMenu(seg.text, event);
    },
    // 从事件里取触点坐标（chaty 同款兼容链：changedTouches/touches/data/detail）
    getMsgPoint: function (e) {
      var candidates = [e, e && e.changedTouches && e.changedTouches[0],
                        e && e.touches && e.touches[0], e && e.data, e && e.detail];
      for (var i = 0; i < candidates.length; i++) {
        var item = candidates[i] || {};
        var x = item.pageX, y = item.pageY;
        if (x === undefined || y === undefined) { x = item.screenX; y = item.screenY; }
        if (x === undefined || y === undefined) { x = item.x; y = item.y; }
        x = parseFloat(x); y = parseFloat(y);
        if (!isNaN(x) && !isNaN(y)) return { x: x, y: y };
      }
      return null;
    },
    // 菜单弹在触点左上侧；本机是横屏短屏（weex 约 750x415），夹紧防出界
    openMsgMenu: function (text, event) {
      var t = rcString(text); // 保留原文（代码首尾空白不动），只拦全空
      if (!t.trim()) return;
      var point = this.getMsgPoint(event);
      var left = point ? point.x - 70 : 280;
      var top = point ? point.y - 54 : 140;
      this.msgMenu = { visible: true, text: t,
                       left: Math.max(84, Math.min(560, left)),
                       top: Math.max(16, Math.min(320, top)) };
    },
    closeMsgMenu: function () {
      this.msgMenu.visible = false;
      this.msgMenu.text = '';
    },
    doMsgMenuCopy: function () {
      var text = this.msgMenu.text;
      this.closeMsgMenu();
      if (!text) return;
      this.rcToast(this.rcCopyText(text) ? '已复制' : '复制失败');
    },
    // 与 chaty/键盘工具同约定：写入 tools_clipboard_history（键盘可粘贴）
    rcCopyText: function (text) {
      var value = String(text || '');
      if (!value) return false;
      try {
        var arr = [];
        if (this.$rccwsDbase) {
          var r = this.$rccwsDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(value);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(value);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$rccwsDbase) this.$rccwsDbase.write('tools_clipboard_history', arr);
        return true;
      } catch (e) {
        return false;
      }
    },

    // ===== 顶栏/设置 =====
    toggleSettings: function () { this.showSettings = !this.showSettings; },
    // UI 设置：消息区左右边距（键盘输入数字，夹紧 16–120）
    editMsgPad: function () {
      var self = this;
      self.callKeyboard(String(self.rcUiPadX), function (val) {
        if (val === undefined || val === null) return;
        var px = parseInt(rcString(val).replace(/[^0-9]/g, ''), 10);
        if (isNaN(px)) { self.rcToast('请输入数字'); return; }
        px = Math.min(120, Math.max(16, px));
        self.rcUiPadX = px;
        self.saveRccwsSettings();
        self.rcToast('消息区左右边距：' + px + 'px');
      });
    },
    // UI 设置：工具行边框开关（关 = 仅灰色文本）
    toggleToolFrame: function () {
      this.rcUiToolFrame = !this.rcUiToolFrame;
      this.saveRccwsSettings();
    },
    toggleSessionList: function () {
      this.sessionListOpen = !this.sessionListOpen;
      // 抽屉打开：自动静默拉一次会话列表 + 15s 轮询——其它客户端的会话
      // 帧不会发到本连接，运行中/未读标记只能靠 sessions.list 同步
      if (this.sessionListOpen) {
        this.refreshSessionsSilent();
        this.startSessPoll();
      } else {
        this.stopSessPoll();
      }
    },
    refreshSessionsSilent: function () {
      if (!this.rcWsConnected) return;
      this._sessListSilent = true; // onSessionsList 消费后复位：自动拉取不弹 toast
      this.rcSend('sessions.list', {});
    },
    startSessPoll: function () {
      this.stopSessPoll();
      var self = this;
      this._sessPollTimer = setInterval(function () { self.refreshSessionsSilent(); }, 15000);
    },
    stopSessPoll: function () {
      if (this._sessPollTimer) { clearInterval(this._sessPollTimer); this._sessPollTimer = null; }
    },
    onConnectClick: function () {
      if (!rcString(this.rcToken).trim()) { this.rcToast('请先填写 Token'); return; }
      this.rcConnect();
    },
    onDisconnectClick: function () { this.rcDisconnect(); },

    // ===== 连接生命周期回调（mixin 调用）=====
    onRccwsConnected: function () {
      this._rcLiveInit();
      this._rcDrainRemarkQ(); // 断线期间改过的备注先补传（要赶在对表之前）
      if (this.rcSessionId) {
        // 连接/重连不动本地消息区；万一当前是空的（页面重建后还没载入），
        // 先把本地历史补上屏，再等服务端增量同步 —— 不会清掉已有内容
        if (!this.msgs.length && this.loadLocalMessages(this.rcSessionId)) {
          this.scrollBottom();
        }
        // 断线前正在生成（流式块冻结中）：静默接管，不插「已连接」行——
        // 它会卡在续写正文中间，把消息视觉上截开
        if (!this.streamingMsg) this.pushSys('已连接，正在认领会话 ' + this.rcSessionId);
        // 连接时一次性对表（增量）：各会话只补本地水位之后的消息，attach
        // 接管当前会话（未答 ask 重发 + turn 状态）；之后全程广播实时记账，
        // 切换会话零网络往返、零补推
        this.rcSend('sessions.sync', { marks: this._rcMidMap(), attach: this.rcSessionId,
          permission_mode: this.permModeParam() }); // 旧会话无 sess.json 时的等级兜底
      } else {
        this.pushSys('已连接，点击「＋ 新会话」开始');
      }
      // 连接即静默拉一次会话列表：未读数更新 + 各会话水位实时对表
      // （落后的在 onSessionsList 里自动排后台增量补齐）
      this.refreshSessionsSilent();
    },
    onRccwsDisconnected: function () {
      // 断线不立即封口/插中断线：CLI 常驻，轮大概率还在服务端继续跑，
      // 重连接管后同一流式块可无缝续写（streamingMsg 冻结待判）。
      // 真死掉的轮（服务端也结束了）由重连后 session_ready(turn_active=false)
      // 判定后再封口补中断线
      this.turnRunning = false;
      this.rcLoadingSession = false;
    },
    onRccwsRequestTimeout: function (action) {
      // 渠道测试/模型拉取有自己的结果展示位，不走消息区的系统行
      if (action === 'channel.test') {
        this.channelTesting = false;
        this.channelTestOk = false;
        this.channelTestResult = '✗ 测试超时（20s 无响应）';
        return;
      }
      if (action === 'channel.models') {
        this.rcModelsLoading = false;
        this.rcToast('拉取超时（15s 无响应）');
        return;
      }
      if (action === 'backends.test') {
        // 服务端自带 15s 超时必回帧，这里是链路级兜底
        this.backendTesting = false;
        this.backendTestOk = false;
        this.backendTestResult = '✗ 测试超时（无响应）';
        return;
      }
      this.pushSys(action + ' 请求超时');
      if (action === 'send') {
        this.insertOpenWorkdiv();
        this.turnRunning = false;
        this.streamingMsg = null;
      }
      this.rcLoadingSession = false;
    },

    // ===== 会话管理 =====
    closeSessionDrawer: function () {
      this.sessionListOpen = false;
      this.sessNewSheet = false; // 浮层随抽屉一起收，防止下次开抽屉残留在上面
    },
    onNewSessionClick: function () {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      this.sessNewSheet = true; // 抽屉内浮层选后端（claude / openclaw 网关）
      this.rcSend('backends.list', {}); // 网关清单由 onBackends 回填
    },
    onPickNewBackend: function (kind, gateway) {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      if (kind === 'openclaw' && !gateway) return;
      this.sessNewSheet = false;
      this.sessionListOpen = false; // 抽屉收起，回到对话
      var sid = rcShortId(Date.now());
      this.streamingMsg = null; // 同 onPickSession：旧会话的流式块不能带进新会话
      this.turnRunning = false;
      this.rcLoadingSession = false; // 新会话没有拉数据过程
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this.setSessState(sid, { backend: kind }); // 徽标立即可见，不等 ready 帧
      this._notifyBgEngine('set_active', { sid: sid }); // 后台引擎据此判断「别的会话」事件要不要推通知
      this.rcSend('new_session', this.buildNewSessionParams(sid, false, kind, gateway));
      this.msgs = [];
      this.askMap = {};
      this.selChoices = [];
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      this.scheduleMsgSave();
      this.pushSys(kind === 'openclaw'
        ? '正在创建 OpenClaw 会话 ' + sid + '（网关 ' + gateway + '）'
        : '正在创建会话 ' + sid);
    },
    // new_session 参数统一构造：后端决定带不带渠道/模型。
    // openclaw 用网关自己的模型（不传 channel/model）；codex 机器默认；
    // claude 沿用渠道选择。resume 时后端取自本地会话状态（服务端 sess.json 也会兜底）。
    buildNewSessionParams: function (sid, resume, backend, gateway) {
      var be = backend || this.sessBackend(sid) || '';
      var p = { session_id: sid, permission_mode: this.permModeForBackend(be) };
      if (resume) p.resume = true;
      if (be === 'openclaw') {
        p.backend = 'openclaw';
        if (gateway) p.gateway = gateway;
      } else if (be === 'codex') {
        p.backend = 'codex';
      } else {
        if (this.rcChannel) p.channel = this.rcChannel;
        var m = this.channelBoundModel(this.rcChannel);
        if (m) p.model = m;
      }
      return p;
    },
    // 权限等级按后端方言翻译：openclaw 是 read-only/guarded/workspace/full 四级
    // （default/guarded 询问、full 放行）；codex 服务端自己认 claude 风格名，不用翻。
    permModeForBackend: function (be) {
      if (be === 'openclaw') return this.autoAllowPermissions ? 'full' : 'guarded';
      return this.autoAllowPermissions ? 'bypassPermissions' : 'default';
    },
    onPickSession: function (sid) {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      if (sid === this.rcSessionId) { this.sessionListOpen = false; return; }
      this.sessionListOpen = false; // 选中即收抽屉
      this._rcResendText = ''; // 补发暂存属于旧会话，切走即弃
      this.saveLocalMessages();
      // 关键：流式块/轮次状态是「当前会话」的，切走必须一起清——
      // 否则新会话的 delta 会追加进旧会话的游离消息对象，两轮正文串页
      this.streamingMsg = null;
      // 切走清的是视图状态；切回的目标若上一轮还在跑，停止按钮要立即回来。
      // 真相源 = 按会话的 running 标记（非当前帧 syncSessStateFromFrame /
      // 服务端清单 onSessionsList 实时维护）。旧注释「由广播帧置回」从未
      // 成立：内容帧不写 turnRunning，本地秒开路径也收不到 ready.turn_active
      this.turnRunning = this.sessRunning(sid);
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this._notifyBgEngine('set_active', { sid: sid }); // 同上：前台正看这个会话
      this.markSessRead(sid); // 打开会话 = 未读清零
      this.msgs = [];
      this.askMap = {};
      this.selChoices = [];
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      // QQ 式切换 = 纯本地秒开：连接期间所有会话的内容帧已实时落仓
      // （页面看别的会话时 / 后台引擎独守时都在记），零网络往返零补推；
      // 挂起的提问卡片也在仓里，切过去立即能答，不会再被补推淹没。
      // 只有本地从没有过记录（远端新建还没同步到/重建过）才拉一次兜底
      var hasLocal = this.loadLocalMessages(sid);
      if (hasLocal) {
        this.rcLoadingSession = false;
        this.scrollBottom();
        return;
      }
      this.rcLoadingSession = true;
      this.rcSend('new_session', this.buildNewSessionParams(sid, true));
      this.scrollBottom();
    },
    // 修复被污染的本地记录：清空该会话本地分片 + 水位，重新 resume 全量拉取
    // （服务端 turnlog 是干净的权威源；本地旧轮如有窗口外更早内容会一并丢弃）
    onRebuildLocalClick: function () {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('无活动会话'); return; }
      if (this.turnRunning) { this.rcToast('生成中不能重建，等本轮结束'); return; }
      var sid = this.rcSessionId;
      try { rcMsgClear(this.$rccwsDbase, sid); } catch (e) {}
      if (this._rcHistWm && this._rcHistWm[sid] !== undefined) {
        delete this._rcHistWm[sid];
        this._persistHistWm();
      }
      this.msgs = [];
      this.askMap = {};
      this.selChoices = [];
      this.streamingMsg = null;
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      this.pushSys('本地记录已清空，正在全量重拉');
      this.rcLoadingSession = true;
      this.rcSend('new_session', this.buildNewSessionParams(sid, true));
    },
    onDropSessionClick: function () {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('无活动会话'); return; }
      this.rcSend('drop_session', { session_id: this.rcSessionId });
      // 本地清理由 session_closed(dropped) 回帧统一做（forgetSession）
      this.streamingMsg = null;
      this.turnRunning = false;
    },
    // 抽屉行内 ×：3 秒内连点两次才真正销毁（armed 态按钮自身变红显示「确认」，
    // toast 在抽屉场景易被忽略；rowDelArm 进 data 才能驱动重渲染）
    isRowDelArmed: function (sid) {
      var arm = this.rowDelArm;
      return !!(arm && arm.sid === sid);
    },
    onRowDeleteClick: function (sid) {
      if (!sid) return;
      if (!this.rcWsConnected) { this.rcToast('销毁需要先连接服务器'); return; }
      var arm = this.rowDelArm;
      var t = Date.now();
      if (arm && arm.sid === sid && t - arm.ts < 3000) {
        this.rowDelArm = null;
        if (this._rowDelArmTimer) { clearTimeout(this._rowDelArmTimer); this._rowDelArmTimer = null; }
        this.rcSend('drop_session', { session_id: sid }); // 服务端删 turnlog/sess.json，回帧触发清理
      } else {
        this.rowDelArm = { sid: sid, ts: t };
        if (this._rowDelArmTimer) clearTimeout(this._rowDelArmTimer);
        this._rowDelArmTimer = setTimeout(() => {
          this.rowDelArm = null;
          this._rowDelArmTimer = null;
        }, 3000);
      }
    },
    // 销毁后的本地清理：出列表、删状态、清本地分片仓；销毁的是当前会话则清空视图
    forgetSession: function (sid) {
      if (!sid) return;
      if (this._rcRemarkQ) delete this._rcRemarkQ[sid]; // 会话没了，待传备注作废
      try { rcMsgClear(this.$rccwsDbase, sid); } catch (e) {}
      // 水位表同步清理：会话已销毁，标记留着只会让每次 sync 白带一个 sid
      try {
        this._rcLiveInit();
        if (this._rcLive.wm && this._rcLive.wm[sid] !== undefined) {
          delete this._rcLive.wm[sid];
          if (this._rcLive.wmAligned) delete this._rcLive.wmAligned[sid];
          if (this._rcLive.wmDirty) delete this._rcLive.wmDirty[sid];
          rcWriteLocalMid(this.$rccwsDbase, this._rcLive.wm);
        }
      } catch (e) {}
      try { delete this.rcSessState[sid]; } catch (e) {}
      try { this.$rccwsDbase.write(RCCWS_SESS_STATE_KEY, this.rcSessState); } catch (e) {}
      var arr = (this.rcSessionHistory || []).slice();
      var idx = arr.indexOf(sid);
      if (idx >= 0) arr.splice(idx, 1);
      this.rcSessionHistory = arr;
      this.saveRccwsSettings();
      if (sid === this.rcSessionId) {
        this.rcSessionId = '';
        this.msgs = [];
        this.askMap = {};
        this.selChoices = [];
        this.streamingMsg = null;
        this.turnRunning = false;
        this.rcLoadingSession = false;
        this.msgHasOlder = false;
        this.msgStartShard = 0;
        this.msgEndShard = -1;
      }
    },
    onRefreshSessions: function () {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      this.rcSessionsLoading = true;
      this.rcSend('sessions.list', {});
    },
    rememberSession: function (sid) {
      var arr = this.rcSessionHistory || [];
      // 只在首次出现（新建）时置顶；切换会话不重排，列表保持创建顺序稳定
      if (arr.indexOf(sid) >= 0) return;
      arr.unshift(sid);
      this.rcSessionHistory = arr.slice(0, 30);
      this.saveRccwsSettings();
    },

    // ===== 会话状态（列表的标题/运行中/未读标记）=====
    // Vue2 新增 key 不响应：每次整体替换对象触发重渲染
    sessUnread: function (sid) {
      var e = this.rcSessState[sid];
      return e ? (parseInt(e.unread, 10) || 0) : 0;
    },
    sessRunning: function (sid) {
      return !!(this.rcSessState[sid] && this.rcSessState[sid].running);
    },
    // 列表标题：手动备注 > 第一条用户消息（服务端/本地都记）> 短 ID
    sessTitle: function (sid) {
      var e = this.rcSessState[sid];
      if (e && e.remark) return e.remark;
      if (e && e.title) return e.title;
      var s = rcString(sid);
      return s.length > 10 ? s.slice(0, 10) + '…' : (s || '未命名');
    },
    // 给会话设备注：空输入 = 清除备注，恢复自动标题
    editSessRemark: function (sid) {
      if (!sid) return;
      var self = this;
      var cur = (this.rcSessState[sid] || {}).remark || '';
      this.rcToast(cur ? ('改备注：' + cur) : '输入备注，留空清除');
      this.callKeyboard(cur, function (val) {
        if (val === undefined || val === null) return;
        var text = rcString(val).trim().slice(0, 30);
        self.setSessState(sid, { remark: text });
        self._rcSyncRemark(sid, text); // 上云（跨设备）；断线进待发队列
        self.rcToast(text ? '已设置备注' : '已清除备注');
      });
    },
    // 备注上云：本地已先改好，这里只管送达。发不出去（断线/引擎未连）
    // 记待发队列，重连时冲——否则服务端旧值会在下次对表时把本地新值冲掉
    _rcSyncRemark: function (sid, text) {
      if (!sid) return;
      if (!this.rcSend('session.remark', { session_id: sid, remark: text })) {
        if (!this._rcRemarkQ) this._rcRemarkQ = {};
        this._rcRemarkQ[sid] = text;
      }
    },
    // 冲待发队列（发失败会自动回队列，可安全重入）
    _rcDrainRemarkQ: function () {
      if (!this._rcRemarkQ) return;
      var rq = this._rcRemarkQ;
      this._rcRemarkQ = {};
      for (var rsid in rq) this._rcSyncRemark(rsid, rq[rsid]);
    },
    // 抽屉头部「备注」按钮：作用于当前会话
    onRemarkClick: function () {
      if (!this.rcSessionId) { this.rcToast('无活动会话'); return; }
      this.editSessRemark(this.rcSessionId);
    },
    // 后端类型徽标：sessions.list / session_ready 帧带 backend 字段，
    // 本地 rcSessState 持久化；未知/缺省（claude 兼容旧数据）不显示
    sessBackend: function (sid) {
      var e = this.rcSessState[sid];
      return e ? rcString(e.backend || '') : '';
    },
    // 对话区名字：按会话后端显示（旧会话/未知仍显示 Claude）
    ccNameOf: function () {
      var b = this.sessBackend(this.rcSessionId);
      if (b === 'codex') return 'Codex';
      if (b === 'openclaw') return 'OpenClaw';
      return 'Claude';
    },
    sessBackendLabel: function (sid) {
      var b = this.sessBackend(sid);
      if (b === 'codex') return 'CDX';
      if (b === 'openclaw') return '龙虾';
      if (b === 'claude') return 'CC';
      return '';
    },
    sessBackendClass: function (sid) {
      var b = this.sessBackend(sid);
      var cls = ['c-be'];
      if (b === 'codex') cls.push('c-be-cdx');
      else if (b === 'openclaw') cls.push('c-be-ocw');
      else cls.push('c-be-cc');
      return cls;
    },
    // 摘要行：最近一条回复（后台 lastText）；空则显示会话身份
    sessSummary: function (sid) {
      var e = this.rcSessState[sid];
      if (e && e.lastText) return e.lastText;
      return sid === this.rcSessionId ? '当前会话' : '历史会话';
    },
    // 右上角时间：今天 HH:MM，更早 M月d日
    sessTime: function (sid) {
      var e = this.rcSessState[sid];
      var t = e && e.lastTime ? Number(e.lastTime) : 0;
      if (!t) return '';
      var d = new Date(t);
      var now = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
        return pad(d.getHours()) + ':' + pad(d.getMinutes());
      }
      return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    },
    saveSessState: function () {
      if (!this.$rccwsDbase) return;
      try { this.$rccwsDbase.write(RCCWS_SESS_STATE_KEY, this.rcSessState); } catch (e) {}
    },
    setSessState: function (sid, patch, clearUnread, bumpUnread) {
      if (!sid) return;
      var cur = this.rcSessState[sid] || { running: false, unread: 0, lastText: '', lastTime: 0, title: '' };
      var e = Object.assign({}, cur);
      if (patch && patch.running !== undefined) e.running = patch.running === true;
      // 标题三级：forceTitle（本地最后一轮）覆盖并标记本地来源；
      // 无标题时回填；已有标题但非本地来源（服务端兜底的）允许随刷新更新；
      // 本地标题（titleLocal）只认 forceTitle，不被服务端回填冲掉
      if (patch && patch.title !== undefined && patch.title &&
          (patch.forceTitle || !e.title || e.titleLocal !== true)) {
        e.title = patch.title;
        if (patch.forceTitle) e.titleLocal = true;
      }
      // 手动备注：空串也写入（= 清除），优先级高于自动标题
      if (patch && patch.remark !== undefined) e.remark = patch.remark;
      // 后端类型：只认非空值（桥端缺省=claude 兼容旧数据，不冲掉已记的）
      if (patch && patch.backend) e.backend = patch.backend;
      if (patch && patch.lastText !== undefined) { e.lastText = patch.lastText; e.lastTime = Date.now(); }
      if (patch && patch.lastTurn !== undefined) e.lastTurn = patch.lastTurn; // 服务端 last_turn_at（秒），跨客户端未读判据
      if (clearUnread) e.unread = 0;
      else if (bumpUnread) e.unread = (parseInt(e.unread, 10) || 0) + 1; // 非当前会话跑完/提问：涨未读
      var st = Object.assign({}, this.rcSessState);
      st[sid] = e;
      this.rcSessState = st;
      this.saveSessState();
    },
    markSessRead: function (sid) {
      // 读过的同时抬升 lastTurn 水位：这轮已经看过，后续 sessions.list 不再补未读
      this.setSessState(sid, { lastTurn: Math.floor(Date.now() / 1000) }, this.sessUnread(sid) > 0);
    },

    // ===== 消息渲染辅助 =====
    pushMsg: function (role, fields) {
      msgSeq += 1;
      // _collapsed/_expanded 预置（Vue2 后加 key 不响应）：折叠状态切换要用
      var m = Object.assign({ id: 'm' + msgSeq, role: role, time: Date.now(), _collapsed: false, _expanded: false }, fields || {});
      this.msgs.push(m);
      this.scrollBottom();
      this.scheduleMsgSave();
      return m;
    },
    pushSys: function (text) { this.pushMsg('sys', { text: text }); },
    scrollBottom: function () {
      var self = this;
      if (!this.$page || !this.$page.$dom || !this.$page.$dom.scrollToElement) return;
      // 合并：一个窗口内多次调用只滚最后一次（切换会话时多条路径都触发滚动，
      // 反复 scrollToElement 在长列表上是可见的跳动；流式输出时天然节流）
      if (this._scrollTimer) { clearTimeout(this._scrollTimer); this._scrollTimer = null; }
      this.$nextTick(function () {
        if (self._scrollTimer) { clearTimeout(self._scrollTimer); self._scrollTimer = null; }
        // 50ms：等 Weex 完成 200 条级别的首帧布局再滚，否则滚到中间位置又回跳
        self._scrollTimer = setTimeout(function () {
          self._scrollTimer = null;
          try {
            var el = self.$refs.msgBottomAnchor;
            if (el) self.$page.$dom.scrollToElement(el, { offset: -12 });
          } catch (e) {}
        }, 50);
      });
    },

    // ===== 本地消息持久化（按 session 分片，参考 chaty 模式）=====
    scheduleMsgSave: function () {
      var self = this;
      if (this._msgSaveTimer) clearTimeout(this._msgSaveTimer);
      this._msgSaveTimer = setTimeout(function () {
        self._msgSaveTimer = null;
        self.saveLocalMessages();
      }, 400);
    },
    saveLocalMessages: function () {
      if (!this.$rccwsDbase || !this.rcSessionId || !this.msgs) return;
      // 本地为主力：只把「未落盘」的新消息追加进尾部分片，绝不重写已有内容。
      // 已落盘的条目带 _saved 标记（载入/翻页时打上），常规保存是 O(新增) 而非 O(窗口)
      var fresh = [];
      var refs = [];
      for (var i = 0; i < this.msgs.length; i++) {
        var m = this.msgs[i];
        if (!m || m._saved) continue;
        // sys 行（已连接/会话就绪/补推 N 条…）是连接过程的瞬时提示，不落盘；
        // workdiv 是本地派生的折叠分割线，重开时重新推导，也不落盘
        if (m.role === 'sys' || m.role === 'workdiv') { m._saved = true; continue; }
        var s = rcNormalizeMsgForStore(m);
        if (s) {
          fresh.push(s);
          refs.push(m);
        }
      }
      if (fresh.length === 0) return; // 没有新内容：零写入（也天然防止空列表清库）
      try {
        // 追加位置以盘上 meta 为准，不信内存缓存：实时记录器（非当前期间）
        // /后台引擎可能在同一会话上并行追加过，缓存的尾片号会落后——按旧尾
        // 追加 = 末条总结插进旧分片乱序甚至覆盖（与 rcLiveFlush 同款防线）
        var tailShard = this.msgEndShard;
        try {
          tailShard = rcMsgNormalizeMeta(this.$rccwsDbase.read(rcMsgMetaKey(this.rcSessionId))).latestShard;
        } catch (e2) {}
        var res = rcMsgAppend(this.$rccwsDbase, this.rcSessionId,
          tailShard < 0 ? 0 : tailShard, fresh);
        this.msgEndShard = res.shard;
        for (var r = 0; r < refs.length; r++) refs[r]._saved = true;
        this._rcWmConverge(); // 正文确凿在盘：note 过的脏水位此刻核验必过
      } catch (e) {}
    },
    // 打开/切换会话时从本地读最近窗口；返回是否读到了历史。
    // 本地为主力：首屏只读 1 个分片（最近 200 条）保证秒开，更早的走「加载更早」
    loadLocalMessages: function (sid) {
      if (!this.$rccwsDbase || !sid) return false;
      // 实时仓的防抖缓冲先冲盘：非当前会话期间记的条目要一并进窗口
      this._rcLiveInit();
      try { rcLiveFlush(this._rcLive, this.$rccwsDbase, sid); } catch (e) {}
      var win;
      try { win = rcMsgReadWindow(this.$rccwsDbase, sid, 1); } catch (e) { win = null; }
      if (!win || !win.messages || win.messages.length === 0) return false;
      this.msgStartShard = win.startShard;
      this.msgEndShard = win.endShard;
      this.msgHasOlder = win.hasOlder;
      var list = win.messages;
      // 旧版本可能存进过重复条目（同 id 两条）：按 id 去重后上屏
      var seenIds = {};
      var uniq = [];
      for (var k = 0; k < list.length; k++) {
        var mm = list[k] || {};
        var mid = mm.id || 'x' + k;
        if (seenIds[mid]) continue;
        seenIds[mid] = true;
        uniq.push(mm);
      }
      list = uniq;
      // 历史版本存进过 sys 提示行：载入时一并滤掉，把存量垃圾清干净
      var nonSys = [];
      for (var w = 0; w < list.length; w++) {
        if ((list[w] || {}).role === 'sys') continue;
        nonSys.push(list[w]);
      }
      list = nonSys;
      msgSeq += list.length;
      // 整体一次性替换而非逐条 push：切换会话时逐条进响应式数组会触发
      // 中间态渲染（长列表下肉眼可见的跳动/闪烁）
      var arr = [];
      // 提问答复映射：卡片可能是非当前时实时落仓的（落仓时未答），答复/超时
      // 状态由映射回放；卡片绑上所属会话 id（答复请求要用，不依赖当前会话）
      var ansMap = rcReadAskAns(this.$rccwsDbase);
      for (var i = 0; i < list.length; i++) {
        var m = list[i] || {};
        // _saved：这些条目本就来自本地存储，保存时跳过（追加式只写新增）
        var x = Object.assign({ id: 'm' + (msgSeq - list.length + i + 1), role: 'sys', _saved: true, _collapsed: false, _expanded: false }, m);
        if (x.role === 'ask') {
          x.sid = sid;
          var ans = rcString(ansMap[x.askId]);
          if (ans && !x.answered) {
            x.answered = true;
            x.answeredLabel = ans === 'allow' ? '允许' : (ans === 'deny' ? '拒绝' : '超时自动拒绝');
          }
        }
        arr.push(x);
      }
      // 修正层套用：盘上曾落过的残缺条目（漏 delta 的末条总结等）按
      // mid 换权威全文——分片只追加不重写，修正靠这层映射生效
      rcApplyTextFix(this.$rccwsDbase, arr);
      this.msgs = arr;
      this.applyCollapseOnLoad();
      return true;
    },
    onLoadOlderMessages: function () {
      if (!this.$rccwsDbase || !this.rcSessionId) return;
      var win;
      try { win = rcMsgReadWindow(this.$rccwsDbase, this.rcSessionId, 2, this.msgStartShard - 1); } catch (e) { win = null; }
      if (!win || !win.messages || win.messages.length === 0) {
        this.msgHasOlder = false;
        return;
      }
      var older = win.messages;
      rcApplyTextFix(this.$rccwsDbase, older); // 翻页窗口同样套用修正层
      var injected = [];
      for (var i = 0; i < older.length; i++) {
        var m = Object.assign({ id: 'h' + Date.now() + '_' + i, role: 'sys', _saved: true, _collapsed: false, _expanded: false }, older[i]);
        injected.push(m);
      }
      this.msgs = injected.concat(this.msgs);
      msgSeq += older.length;
      this.applyCollapseOnLoad();
      this.msgStartShard = win.startShard;
      // 注意：msgEndShard（追加尾部）不动——翻页窗口的 endShard 比尾部旧，
      // 回写会把追加位置倒退到老分片，造成覆盖写
      this.msgHasOlder = win.hasOlder;
      this.scrollBottom();
    },
    toggleAutoAllow: function () {
      this.autoAllowPermissions = !this.autoAllowPermissions;
      this.saveRccwsSettings();
      // 不再前端逐条自动审批（省一次往返延迟）：直接切 CLI 的权限等级，
      // bypassPermissions 下工具权限由 Claude Code 本地放行，permission ask 根本不来
      var mode = this.autoAllowPermissions ? 'bypassPermissions' : 'default';
      if (this.rcWsConnected && this.rcSessionId) {
        this.rcSend('set_permission', { session_id: this.rcSessionId, mode: mode });
      }
      this.rcToast(this.autoAllowPermissions ? '已切换：工具权限由 CLI 直接放行' : '已切换：恢复逐条询问');
    },
    // new_session 期望的权限等级：新会话直接按此等级拉起 CLI，省一次 set_permission。
    // send/sync/set_permission 也走这里：权限方言按当前会话后端翻译
    // （openclaw 收到 claude 风格名会被服务端压成 read-only，必须翻）。
    permModeParam: function () {
      return this.permModeForBackend(this.sessBackend(this.rcSessionId));
    },
    // ===== 模型渠道 =====
    channelOf: function (name) {
      for (var i = 0; i < this.rcChannels.length; i++) {
        if (this.rcChannels[i] && this.rcChannels[i].name === name) return this.rcChannels[i];
      }
      return null;
    },
    // 渠道列表拉取（进渠道分栏时触发；静默，无 toast）
    refreshChannels: function () {
      if (this.rcWsConnected) this.rcSend('channels.list', {});
    },
    // backends.list 回帧：网关清单 + 本机路径 + 默认后端
    // （新会话浮层与环境设置页共用一份数据源）
    onBackends: function (frame) {
      var gws = frame && frame.gateways;
      this.rcGateways = Array.isArray(gws) ? gws : [];
      this.rcClaudeBin = rcString((frame && frame.claude_bin) || '');
      this.rcCodexBin = rcString((frame && frame.codex_bin) || '');
      var db = rcString((frame && frame.default_backend) || '');
      this.rcDefaultBackend = db || 'claude';
    },
    refreshBackends: function () {
      if (this.rcWsConnected) this.rcSend('backends.list', {});
    },
    // backends_saved 回帧（保存动作的确认；随后服务端会再推一帧 backends 刷新本地）
    onBackendsSaved: function () {
      this.rcToast('环境配置已保存');
    },
    editClaudeBin: function () {
      var self = this;
      this.callKeyboard(this.rcClaudeBin, function (val) {
        if (val === null || val === undefined) return;
        var v = rcString(val).trim() || '/usr/local/bin/claude';
        self.rcSend('backends.save', { claude_bin: v });
      });
    },
    editCodexBin: function () {
      var self = this;
      this.callKeyboard(this.rcCodexBin, function (val) {
        if (val === null || val === undefined) return;
        var v = rcString(val).trim() || 'codex';
        self.rcSend('backends.save', { codex_bin: v });
      });
    },
    applyDefaultBackend: function (k) {
      if (k !== 'claude' && k !== 'codex' && k !== 'openclaw') return;
      if (k === this.rcDefaultBackend) return;
      this.rcSend('backends.save', { default_backend: k });
    },
    // 连通测试：claude/codex 跑 --version；openclaw:<name> 走网关握手
    testBackend: function (target) {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      if (this.backendTesting) return;
      this.backendTesting = true;
      this.backendTestOk = null;
      this.backendTestResult = '';
      var ok = this.rcSend('backends.test', { target: target });
      if (!ok) {
        this.backendTesting = false;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onBackendTest: function (frame) {
      this.backendTesting = false;
      var ok = frame.ok === true;
      this.backendTestOk = ok;
      var d = rcString(frame.detail).replace(/\s+/g, ' ').slice(0, 70);
      var ms = parseInt(frame.latency_ms, 10) || 0;
      this.backendTestResult = (ok ? '✓ ' : '✗ ') + rcString(frame.target)
        + (ms ? '（' + ms + 'ms）' : '') + (d ? ' ' + d : '');
    },
    gatewayOf: function (name) {
      var list = this.rcGateways || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].name === name) return list[i];
      }
      return null;
    },
    // 保存网关时的载荷：不带 token（服务端按名保留原值），新网关单独带
    gatewayListPayload: function () {
      return (this.rcGateways || []).map(function (g) {
        return { name: g.name, url: g.url, agent: g.agent };
      });
    },
    editGateway: function (name) {
      var g = this.gatewayOf(name) || {};
      var self = this;
      this.promptSeries([
        { key: 'url', label: '网关地址（ws:// 或 wss://）', init: g.url || '' },
        { key: 'token', label: 'Token（留空保留原值）', init: '' },
        { key: 'agent', label: 'Agent（默认 main）', init: g.agent || 'main' }
      ], {}, function (out) {
        var url = rcString(out.url).trim();
        if (!/^wss?:\/\//i.test(url)) { self.rcToast('地址须以 ws:// 或 wss:// 开头'); return; }
        var agent = rcString(out.agent).trim() || 'main';
        var token = rcString(out.token).trim();
        var list = self.gatewayListPayload().map(function (x) {
          if (x.name !== name) return x;
          var e = { name: name, url: url, agent: agent };
          if (token) e.token = token;
          return e;
        });
        self.rcSend('backends.save', { gateways: list });
      });
    },
    addGateway: function () {
      var self = this;
      this.promptSeries([
        { key: 'name', label: '网关名（字母数字-_，≤32）', init: '' },
        { key: 'url', label: '网关地址（ws:// 或 wss://）', init: '' },
        { key: 'token', label: 'Token', init: '' }
      ], {}, function (out) {
        var name = rcString(out.name).trim();
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) { self.rcToast('网关名仅限字母数字-_'); return; }
        if (self.gatewayOf(name)) { self.rcToast('网关「' + name + '」已存在'); return; }
        var url = rcString(out.url).trim();
        if (!/^wss?:\/\//i.test(url)) { self.rcToast('地址须以 ws:// 或 wss:// 开头'); return; }
        var token = rcString(out.token).trim();
        if (!token) { self.rcToast('新增网关需要 Token'); return; }
        var list = self.gatewayListPayload();
        list.push({ name: name, url: url, agent: 'main', token: token });
        self.rcSend('backends.save', { gateways: list });
      });
    },
    // 行内 ×：3 秒内连点两次确认（同会话列表删除的防误触策略）
    armDeleteGateway: function (name) {
      var arm = this.gwDelArm;
      var t = Date.now();
      if (arm && arm.name === name && t - arm.ts < 3000) {
        this.gwDelArm = null;
        if (this._gwDelArmTimer) { clearTimeout(this._gwDelArmTimer); this._gwDelArmTimer = null; }
        var list = this.gatewayListPayload().filter(function (x) { return x.name !== name; });
        this.rcSend('backends.save', { gateways: list });
      } else {
        this.gwDelArm = { name: name, ts: t };
        if (this._gwDelArmTimer) clearTimeout(this._gwDelArmTimer);
        this._gwDelArmTimer = setTimeout(() => {
          this.gwDelArm = null;
          this._gwDelArmTimer = null;
        }, 3000);
      }
    },
    isGwDelArmed: function (name) {
      var arm = this.gwDelArm;
      return !!(arm && arm.name === name);
    },
    // ===== 渠道管理（上游端点 + API Key，服务端持久化到 config.json）=====
    // 键盘逐项输入一串字段；任一步取消（键盘返回 null）即整体放弃
    promptSeries: function (fields, acc, done) {
      var self = this;
      if (!fields.length) { done(acc); return; }
      var f = fields[0];
      // 键盘没有标题栏，toast 报当前在编辑哪个字段（渠道/网关编辑共用）
      if (f.label) self.rcToast(f.label);
      self.callKeyboard(rcString(f.init), function (val) {
        if (val === null || val === undefined) return;
        acc[f.key] = rcString(val);
        self.promptSeries(fields.slice(1), acc, done);
      });
    },
    // 端点归一化：先剥尾部中文标点（输入法顺手带出的句号等），再把全角
    // 冒号/斜杠/句点转半角、去内部空白；缺协议自动补 https://
    // （与服务端 channels.save 同款容错，双端一致）
    rcNormalizeBaseUrl: function (u) {
      var s = rcString(u).trim().replace(/[．。.,;；，?？!！）) ]+$/, '');
      s = s.replace(/：/g, ':').replace(/／/g, '/').replace(/．/g, '.').replace(/。/g, '.');
      s = s.replace(/\s+/g, '');
      if (s && !/^https?:\/\//i.test(s)) s = 'https://' + s;
      return s;
    },
    // 新增渠道：名称/显示名/端点/Key/默认模型
    addChannel: function () {
      var self = this;
      self.promptSeries([
        { key: 'name', label: '渠道名（英文数字，如 kimi）', init: '' },
        { key: 'label', label: '显示名（如 Kimi）', init: '' },
        { key: 'base_url', label: '上游 API 端点（https://…）', init: '' },
        { key: 'api_key', label: 'API Key', init: '' },
        { key: 'model', label: '默认模型（可空）', init: '' }
      ], {}, function (out) {
        var name = rcString(out.name).trim();
        var baseUrl = self.rcNormalizeBaseUrl(out.base_url);
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) { self.rcToast('渠道名限英文/数字/连字符（≤32 位）'); return; }
        if (!baseUrl) { self.rcToast('渠道名和端点必填'); return; }
        self.rcSend('channels.save', { name: name,
          label: rcString(out.label).trim() || name,
          base_url: baseUrl,
          api_key: rcString(out.api_key).trim(),
          model: rcString(out.model).trim() });
      });
    },
    // 编辑渠道：名称固定，依次 显示名/端点/Key/模型；Key 留空 = 保留原值
    editChannel: function (name) {
      var ch = this.channelOf(name) || {};
      var self = this;
      self.promptSeries([
        { key: 'label', label: '显示名', init: ch.label || '' },
        { key: 'base_url', label: '上游 API 端点', init: ch.base_url || '' },
        { key: 'api_key', label: 'API Key（留空保留原值）', init: '' },
        { key: 'model', label: '默认模型（可空）', init: ch.model || '' }
      ], {}, function (out) {
        var baseUrl = self.rcNormalizeBaseUrl(out.base_url);
        if (!baseUrl) { self.rcToast('端点必填'); return; }
        self.rcSend('channels.save', { name: name,
          label: rcString(out.label).trim() || name,
          base_url: baseUrl,
          api_key: rcString(out.api_key).trim(),
          model: rcString(out.model).trim() });
      });
    },
    // 删除当前选中渠道：再点一次确认（词典笔无长按）
    deleteCurrentChannel: function () {
      if (!this.rcChannel) { this.rcToast('先选中要删除的渠道'); return; }
      if (this._delArm !== this.rcChannel) {
        this._delArm = this.rcChannel;
        this.rcToast('再点一次确认删除「' + this.rcChannel + '」');
        return;
      }
      this._delArm = null;
      this.rcSend('channels.delete', { channel: this.rcChannel });
    },
    onChannels: function (frame) {
      var list = frame.channels || [];
      this.rcChannels = Array.isArray(list) ? list : [];
    },
    // 渠道当前生效的模型：本地绑定优先于渠道配置值
    channelBoundModel: function (name) {
      var bound = this.rcChannelModels ? this.rcChannelModels[name || ''] : '';
      if (bound) return rcString(bound);
      var ch = this.channelOf(name);
      return ch && ch.model ? rcString(ch.model) : '';
    },
    // 渠道可选模型列表：本地绑定在前 + 上游拉取 + 服务端静态配置（去重）
    channelModelList: function (name) {
      var list = [];
      var bound = this.channelBoundModel(name);
      if (bound) list.push(bound);
      var pulled = this.rcModelLists ? this.rcModelLists[name || ''] : null;
      var ch = this.channelOf(name);
      var sources = [pulled, ch && Array.isArray(ch.models) ? ch.models : []];
      for (var s = 0; s < sources.length; s++) {
        var ms = Array.isArray(sources[s]) ? sources[s] : [];
        for (var i = 0; i < ms.length; i++) {
          var m = rcString(ms[i]);
          if (m && list.indexOf(m) < 0) list.push(m);
        }
      }
      return list;
    },
    // 切换渠道：自动带上该渠道绑定的模型；空闲时服务端重启 CLI 生效（--resume 保历史）
    applyChannel: function (name) {
      var same = (name || '') === (this.rcChannel || '');
      this.rcChannel = name || '';
      this.saveRccwsSettings();
      var model = this.channelBoundModel(this.rcChannel);
      if (this.rcWsConnected && this.rcSessionId && !same) {
        // 渠道名原样传：空串 = 显式切回机器默认（服务端清除绑定）；
        // undefined 会被 JSON 丢键，服务端就分不清「清渠道」和「只改模型」
        this.rcSend('set_model', {
          session_id: this.rcSessionId,
          channel: this.rcChannel,
          model: model || undefined
        });
      }
      var ch = this.channelOf(this.rcChannel);
      this.rcToast('模型渠道：' + (ch ? rcString(ch.label) : '机器默认') + (model ? '（' + model + '）' : ''));
    },
    // 拉取模型：服务端代访问上游 GET /v1/models，密钥不出服务器
    pullModels: function () {
      if (!this.rcChannel) { this.rcToast('机器默认无上游端点，先选具体渠道'); return; }
      if (this.rcModelsLoading) return;
      this.rcModelsLoading = true;
      var ok = this.rcSend('channel.models', { channel: this.rcChannel });
      if (!ok) {
        this.rcModelsLoading = false;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onChannelModels: function (frame) {
      this.rcModelsLoading = false;
      var ch = rcString(frame.channel);
      var models = Array.isArray(frame.models) ? frame.models : [];
      var err = rcString(frame.error);
      if (err && !models.length) { this.rcToast('拉取失败：' + err); return; }
      var lists = Object.assign({}, this.rcModelLists);
      lists[ch] = models;
      this.rcModelLists = lists;
      this.saveRccwsSettings();
      this.rcToast('拉取到 ' + models.length + ' 个模型，点列表行绑定');
    },
    // 绑定模型：键盘输入自定义模型名，绑定到当前渠道并立即对当前会话生效
    bindModel: function () {
      var self = this;
      self.callKeyboard(self.channelBoundModel(self.rcChannel), function (val) {
        if (val === undefined || val === null) return;
        self.applyBoundModel(rcString(val).trim());
      });
    },
    // 应用绑定：写本地映射（空 = 解绑，回落渠道配置值）+ 立即切当前会话模型
    applyBoundModel: function (model) {
      var name = this.rcChannel || '';
      if (model && model === this.channelBoundModel(name)) { this.rcToast('已绑定：' + model); return; }
      var models = Object.assign({}, this.rcChannelModels);
      if (model) models[name] = model; else delete models[name];
      this.rcChannelModels = models;
      this.saveRccwsSettings();
      if (model && this.rcWsConnected && this.rcSessionId) {
        // 只给 model 不带 channel：服务端在当前渠道之上覆盖模型
        this.rcSend('set_model', { session_id: this.rcSessionId, model: model });
      }
      this.rcToast(model ? '模型已切换：' + model : '已解除绑定（回落渠道默认）');
    },
    // 测试模型：服务端代发最小 /v1/messages 请求，不占会话、不重启 CLI
    testModel: function () {
      if (this.channelTesting) return;
      this.channelTesting = true;
      this.channelTestOk = null;
      this.channelTestResult = '';
      var ok = this.rcSend('channel.test', {
        channel: this.rcChannel || undefined,
        model: this.channelBoundModel(this.rcChannel) || undefined
      });
      if (!ok) {
        this.channelTesting = false;
        this.channelTestOk = false;
        this.channelTestResult = '发送失败：连接已断开';
      }
    },
    onChannelTest: function (frame) {
      this.channelTesting = false;
      this.channelTestOk = frame.ok === true;
      var ch = rcString(frame.channel);
      this.channelTestResult = this.channelTestOk
        ? '✓ ' + ch + ' · ' + (frame.latency_ms || 0) + 'ms · ' + (rcString(frame.model) || '(默认模型)')
        : '✗ ' + (ch ? ch + ' · ' : '') + (rcString(frame.error) || '测试失败');
    },
    toggleBackgroundMode: function () {
      if (!this.backgroundMode) {
        if (!rcString(this.rcWsUrl).trim() || !rcString(this.rcToken).trim()) {
          this.rcToast('先填写服务器地址和 Token 再开后台模式');
          return;
        }
      }
      this.backgroundMode = !this.backgroundMode;
      this.saveBackgroundMode();
      if (!this.backgroundMode) this._notifyBgEngine('disable_bg', {});
      // rcConnect 会按 backgroundMode 自动路由：开 → 引擎接管连接；关 → 前台直连
      this.rcConnect();
      this.rcToast(this.backgroundMode
        ? '后台模式已开启：离开页面任务继续跑，完成会推送通知'
        : '后台模式已关闭');
    },

    // ===== 帧处理（协议分发）=====
    handleRccwsFrame: function (frame) {
      var type = rcString(frame.post_type);
      var sid = rcString(frame.session_id);
      if (sid && this.rcSessionId && sid !== this.rcSessionId) {
        // 非当前会话事件：内容帧实时落该会话本地仓（QQ 模型——切换时
        // 零补推全靠这里），再同步列表标记；一律不进当前消息区
        // （含带 echo 的 final/ask_replied——桥端广播模型下别的连接触发的
        // 帧也会到达，穿透了就会两轮正文串页）
        this._rcLiveInit();
        rcLiveRecordFrame(this.$rccwsDbase, this._rcLive, sid, type, frame);
        rcLiveRecordAux(this.$rccwsDbase, type, frame);
        this.syncSessStateFromFrame(sid, type, frame);
        return;
      }
      switch (type) {
        case 'session_ready': this.onSessionReady(frame); break;
        case 'sync_done': this.rcLoadingSession = false; break; // 一次性同步完成
        case 'user_msg': this.onUserMsg(frame); break;
        case 'cc_msg': this.onCcMsg(frame); break;
        case 'session_queued':
          this.rcLoadingSession = false; // 排队等待（系统行已明示）
          this.pushSys('排队中，前方 ' + rcString(frame.position) + ' 人');
          break;
        case 'sessions': this.onSessionsList(frame); break;
        case 'channels': this.onChannels(frame); break;
        case 'backends': this.onBackends(frame); break;
        case 'backends_saved': this.onBackendsSaved(); break;
        case 'backend_test': this.onBackendTest(frame); break;
        case 'channel_test': this.onChannelTest(frame); break;
        case 'channel_models': this.onChannelModels(frame); break;
        case 'channels_saved':
          this.rcToast('渠道已保存：' + rcString(frame.channel));
          this.refreshChannels();
          break;
        case 'channels_deleted':
          this._delArm = null;
          this.rcToast(frame.removed ? '渠道已删除：' + rcString(frame.channel) : '渠道不存在');
          if (this.rcChannel === rcString(frame.channel)) {
            this.rcChannel = '';
            this.saveRccwsSettings();
          }
          this.refreshChannels();
          break;
        case 'model_ack':  // set_model 回执：applied=false 表示进程未起/网关管理
          if (this.sessBackend(this.rcSessionId) === 'openclaw') {
            this.rcToast('OpenClaw 会话模型由网关侧配置管理');
            break;
          }
          this.rcToast(frame.applied === false
            ? '模型已保存（' + rcString(frame.channel) + ' ' + rcString(frame.model) + '），下次会话生效'
            : '模型已切换：' + rcString(frame.channel) + '（' + rcString(frame.model) + '）');
          break;
        case 'history': this.onHistory(frame); break;
        case 'delta': this.onDelta(frame); break;
        case 'thinking': this.onThinking(frame); break;
        case 'tool_activity': this.onToolActivity(frame); break;
        case 'final': this.onFinal(frame); break;
        case 'turn_aborted':
          this.turnRunning = false;
          this.sealStreaming();
          this.setSessState(sid || this.rcSessionId, { running: false });
          this.insertOpenWorkdiv(); // 截断没有总结：底部开放分割线，默认不折叠
          this.pushSys('已中断（' + rcString(frame.reason) + '）');
          break;
        case 'ask': this.onAsk(frame); break;
        case 'ask_replied':
          // ask 回执：清 echo 定时器；广播模型下别的端/别的连接答过了，
          // 本地 ask 卡片同步标记，否则永远挂着「等待确认」。
          // 答复写映射：卡片可能是实时仓落盘的（非当前时记的），载入时凭映射回放状态
          var am = this.askMap[rcString(frame.ask_id)];
          if (am && !am.answered) {
            am.answered = true;
            am.answeredLabel = rcString(frame.behavior) === 'allow' ? '允许' : '拒绝';
          }
          rcWriteAskAns(this.$rccwsDbase, rcString(frame.ask_id),
            rcString(frame.behavior) === 'allow' ? 'allow' : 'deny');
          break;
        case 'send_ack': break; // send 已受理（echo 立即清定时器；final 另行到达）
        case 'stop_ack': break;    // stop 回执：同上
        case 'session_remark': break; // 备注上云回执（echo 已清，无额外动作）
        case 'permission_ack':     // set_permission 回执：按 CLI 实际值同步开关
          this.autoAllowPermissions = frame.mode === 'bypassPermissions';
          this.saveRccwsSettings();
          this.pushSys(frame.applied === false
            ? '权限等级已保存（' + frame.mode + '），下次会话生效'
            : '权限等级已切换：' + frame.mode);
          break;
        case 'error': this.onError(frame); break;
        case 'session_closed':
          // 主动销毁（dropped）：服务端已删 turnlog/sess.json，本地出列表+清分片仓
          if (rcString(frame.reason) === 'dropped') {
            var dropSid = sid || this.rcSessionId;
            this.forgetSession(dropSid);
            this.rcToast(dropSid === this.rcSessionId ? '当前会话已销毁' : '会话已销毁');
            break;
          }
          this.pushSys('会话已关闭（' + rcString(frame.reason) + '）');
          this.setSessState(sid || this.rcSessionId, { running: false });
          if (sid === this.rcSessionId) {
            this.turnRunning = false;
            this.sealStreaming();
            this.insertOpenWorkdiv();
          }
          break;
        case 'pong': break;
        default:
          console.log('[rccws] unknown post_type: ' + type);
          if (frame.echo) this.rcClearPendingEcho(frame.echo);
      }
      if (frame.echo) this.rcClearPendingEcho(frame.echo);
    },

    // 非当前会话的帧：内容已实时落仓（handleRccwsFrame 入口），这里只更新
    // 抽屉列表的运行中/未读标记（与后台引擎 _markRccwsSess 对齐）。
    // 这些会话没被看着：final/ask 要「涨未读」，不是清零——清零只在 markSessRead（点开时）
    syncSessStateFromFrame: function (sid, type, frame) {
      if (!sid) return;
      // 广播模型：别的端建的新会话第一次来帧时列表里还没有它，先入列
      if ((this.rcSessionHistory || []).indexOf(sid) < 0) this.rememberSession(sid);
      if (type === 'final') {
        this.setSessState(sid, {
          running: false,
          lastText: rcString(frame.text).replace(/\s+/g, ' ').slice(0, 60) || '本轮已结束',
          lastTurn: Math.floor(Date.now() / 1000)
        }, false, true);
      } else if (type === 'session_closed' && rcString(frame.reason) === 'dropped') {
        this.forgetSession(sid); // 别的端销毁了它：本地同步出列表
      } else if (type === 'turn_aborted' || type === 'session_closed') {
        this.setSessState(sid, { running: false });
      } else if (type === 'delta' || type === 'tool_activity' || type === 'thinking' || type === 'cc_msg') {
        this.setSessState(sid, { running: true });
      } else if (type === 'ask') {
        // ask = 轮还堵在等待确认：标记 running + 涨未读；卡片本体已实时落仓，
        // 切过去就能答（不再依赖桥端重发）
        this.setSessState(sid, { running: true }, false, true);
      }
    },

    onSessionsList: function (frame, silent) {
      if (silent !== true && silent !== false) silent = this._sessListSilent === true; // 自动拉取静默
      this._sessListSilent = false;
      this.rcSessionsLoading = false;
      var list = frame.sessions || frame.list || [];
      if (!Array.isArray(list)) list = [];
      var ids = [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var sid = typeof item === 'string' ? item : rcString(item && item.session_id);
        if (sid) ids.push(sid);
      }
      // 服务端活跃会话并入本地历史列表（本地记忆在前，去重）
      var merged = (this.rcSessionHistory || []).slice(0);
      for (var j = 0; j < ids.length; j++) {
        if (merged.indexOf(ids[j]) < 0) merged.push(ids[j]);
      }
      this.rcSessionHistory = merged.slice(0, 30);
      this.saveRccwsSettings();
      // 服务端清单是权威：rcSessState 里不在清单上的孤儿条目（远端已 drop 的
      // 会话/测试探针——后台引擎给它们的 final 记过未读）没有任何路径能清，
      // rail 未读角标会永远挂着「1」。剪掉：超过 10 分钟没动静且不在清单 =
      // 真孤儿（刚本地新建还没上清单的会话有 lastTime 保护，不误杀）
      var liveIds = {};
      for (var q = 0; q < ids.length; q++) liveIds[ids[q]] = 1;
      var staleCut = Date.now() - 10 * 60 * 1000;
      var stPrune = Object.assign({}, this.rcSessState);
      var pruned = false;
      Object.keys(stPrune).forEach(function (k) {
        var ent = stPrune[k] || {};
        if (!liveIds[k] && k !== this.rcSessionId
            && (Number(ent.lastTime) || 0) < staleCut) {
          delete stPrune[k];
          pruned = true;
        }
      }, this);
      if (pruned) { this.rcSessState = stPrune; this.saveSessState(); }
      // 用服务端 turn_active 同步「运行中」、turn_log 首条用户消息补标题、
      // last_turn_at 跨客户端推导「跑完未读」（其它客户端的会话帧不发到本连接，
      // 只有 sessions.list 能感知它们）
      // 存量备注迁移（一次性）：备注上云之前本地已有一批备注、服务端全空，
      // 直接按服务端权威回填会把它们全清掉。首次对表：本地有而服务端空的
      // 逐个上传；全部发出（队列清空）才落迁移标记，之后 last-write-wins
      var remarkMig = false;
      try { remarkMig = this.$rccwsDbase.read('rccws_remark_migrated') === true; } catch (e) {}
      for (var k = 0; k < list.length; k++) {
        var it = list[k];
        if (typeof it === 'string' || !it || it.queued) continue;
        var isRun = it.turn_active === true;
        var sidK = rcString(it.session_id);
        if (!sidK) continue;
        // 水位实时对表（后台完成，不再等切换）：服务端末条消息 id 领先本地
        // 水位 = 断线窗口漏了帧，立刻排一次增量同步补齐该会话；补齐后
        // 切换就是纯本地秒开，不会再有「切过去加载半天」
        var srvMid = rcString(it.last_mid);
        if (srvMid && srvMid !== rcString(this._rcMidMap()[sidK])) {
          this._rcQueueStaleSync(sidK);
        }
        var cur = this.rcSessState[sidK] || {};
        var patch = {};
        // 备注跨设备回填：服务端 sess.json 是权威（别的端改的）。有待传
        // 本地版（断线窗口改的）的会话跳过——先传再对表，顺序在重连冲队列
        var srvRemark = rcString(it.remark);
        if (!remarkMig && it.remark !== undefined && srvRemark === '' && rcString(cur.remark || '')) {
          this._rcSyncRemark(sidK, rcString(cur.remark));
        } else if (it.remark !== undefined
            && !(this._rcRemarkQ && this._rcRemarkQ[sidK] !== undefined)
            && rcString(cur.remark || '') !== srvRemark) {
          patch.remark = srvRemark;
        }
        if (this.sessRunning(sidK) !== isRun) {
          patch.running = isRun;
          // 当前会话对账回写视图：切回时本地恢复的 running 若已失真（重连
          // 窗口里轮已结束），停止按钮/流式块不能挂着。真还在跑的轮随后
          // 内容帧会经 _rcAssertTurnLive 自愈，不惧快照时序造成的误降
          if (sidK === this.rcSessionId) {
            if (isRun) this.turnRunning = true;
            else if (this.turnRunning) {
              this.turnRunning = false;
              this.sealStreaming();
              this.insertOpenWorkdiv();
            }
          }
        }
        var srvBackend = rcString(it.backend || '');
        if (srvBackend && srvBackend !== rcString(cur.backend || '')) patch.backend = srvBackend;
        var srvTitle = rcString(it.title);
        // 标题回填：本地没记过（或非本地来源）的会话才用服务端的「最后一轮」标题，
        // 本地发起过对话的会话以客户端标题为准
        if (srvTitle && (!cur.title || cur.titleLocal !== true)) patch.title = srvTitle;
        var srvTurn = Math.floor(Number(it.last_turn_at) || 0); // 秒
        var knownTurn = Math.floor(Number(cur.lastTurn) || 0);
        var bump = false;
        if (srvTurn > 0) {
          if (knownTurn > 0 && srvTurn > knownTurn + 1 && sidK !== this.rcSessionId) {
            bump = true; // 别的端（或本端后台）跑完了新的一轮，还没看过
            if (!cur.lastText) patch.lastText = srvTitle || '新一轮已完成';
          }
          if (srvTurn !== knownTurn) patch.lastTurn = srvTurn;
        }
        if (patch.running !== undefined || patch.title !== undefined || patch.lastTurn !== undefined
            || patch.backend !== undefined || patch.remark !== undefined) {
          this.setSessState(sidK, patch, false, bump);
        }
      }
      // 迁移完成判定：所有存量都已发出（队列空）才落标记；还有压在队列里的
      // 说明连接不可用，下次对表重来
      if (!remarkMig && !(this._rcRemarkQ && Object.keys(this._rcRemarkQ).length)) {
        try { this.$rccwsDbase.write('rccws_remark_migrated', true); } catch (e) {}
      }
      if (!silent) this.rcToast('拉取到 ' + ids.length + ' 个活跃会话');
    },

    // 水位落后的会话：800ms 内合并成一次增量同步（多会话同时落后也只发一帧）。
    // 不带 attach——接管只在连接/开页时做，这里纯补内容
    _rcQueueStaleSync: function (sid) {
      if (!sid) return;
      if (!this._rcStaleSet) this._rcStaleSet = {};
      this._rcStaleSet[sid] = rcString(this._rcMidMap()[sid]);
      if (this._rcStaleTimer) return;
      var self = this;
      this._rcStaleTimer = setTimeout(function () {
        self._rcStaleTimer = null;
        if (!self.rcWsConnected) { self._rcStaleSet = {}; return; }
        self.rcSend('sessions.sync', { marks: self._rcStaleSet });
        self._rcStaleSet = {};
      }, 800);
    },

    onSessionReady: function (frame) {
      var midTurn = frame.turn_active === true;
      var histGap = this._histGapPending === true; // 断线期间补推过缺条
      this._histGapPending = false;
      // 无缝重连接管：轮还在跑、断线窗口也没漏条目 → 流式块原样保留，
      // 后续 delta 直接续写同一条消息。清掉 streamingMsg 会把正文拦腰封口，
      // 续写开新块，一条消息截成两段还夹着 sys 行。
      // 漏过条目的必须封口重开：续写文本会插到补推条目之前，顺序错乱。
      var seamless = midTurn && !histGap && !!this.streamingMsg;
      if (!seamless) {
        this.turnRunning = false;
        this.streamingMsg = null;
      }
      this.rcLoadingSession = false; // 历史/补推帧在 ready 之前已到齐
      // 以 CLI 实际权限等级为准同步开关（接管别的客户端开过的会话）。
      // 后端方言不同：openclaw full=放行 / guarded=询问；codex 是沙箱级
      // （read-only 等），与开关无对应，不同步（否则每次开 codex 会话都被压成询问）
      if (frame.permission_mode) {
        var rdyBackend = this.sessBackend(rcString(frame.session_id) || this.rcSessionId);
        if (rdyBackend === 'codex') {
          // codex 等级与开关无映射，跳过
        } else {
          var bypass = rdyBackend === 'openclaw'
            ? frame.permission_mode === 'full'
            : frame.permission_mode === 'bypassPermissions';
          if (this.autoAllowPermissions !== bypass) {
            this.autoAllowPermissions = bypass;
            this.saveRccwsSettings();
          }
        }
      }
      // 同步会话实际渠道（接管了别的客户端建的会话时以服务端为准）
      if (frame.channel !== undefined && frame.channel !== null) {
        var chName = rcString(frame.channel);
        if (this.rcChannel !== chName) {
          this.rcChannel = chName;
          this.saveRccwsSettings();
        }
      }
      // 后端类型徽标数据源：ready 帧带 backend（新建/接管都会发）
      if (frame.session_id && frame.backend) {
        this.setSessState(frame.session_id, { backend: rcString(frame.backend) });
      }
      // 接管/恢复时同步 turn 状态：上一轮还在跑则保持停止按钮可用
      if (midTurn) {
        this.turnRunning = true;
        this.setSessState(rcString(frame.session_id) || this.rcSessionId, { running: true });
        // 无缝接管不加提示行（用户正看着生成，插入 sys 行只会把消息视觉截开）
        if (!seamless) this.pushSys('上一轮还在跑，等它结束或点停止');
      } else {
        // 无活动轮：盘上/补推留下的无总结尾巴是真正的截断，补开放分割线
        this.insertOpenWorkdiv();
      }
      // 会话就绪行只在不影响阅读时给：生成中的接管（无缝/漏条）一概不加，
      // 否则 sys 行会卡在被封口的半截消息和续写块之间
      if (!midTurn) this.pushSys('会话就绪' + (frame.model ? '（' + rcString(frame.model) + '）' : ''));
      // 重建完成：把 unknown_session 时没送出去的那条补发。气泡已在屏上，
      // 桥端受理后 user_msg 广播回来会自动给它补 mid。发送新消息/切会话
      // 都会清掉暂存，不会重复补
      var resend = this._rcResendText || '';
      this._rcResendText = '';
      if (resend && !this.turnRunning) {
        if (!this.streamingMsg) {
          this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '', thinkTokens: 0 });
        }
        this.turnRunning = true;
        this.rcSend('send', { session_id: this.rcSessionId, text: resend, stream: true,
          permission_mode: this.permModeParam() });
      }
      this.saveRccwsSettings();
    },

    // 服务端离线累计消息：断线期间 turn 产物，重连 resume 后补推；合并进本地消息。
    // turn_log 与本地渲染同序同源（服务端按同样的边界记正文/工具），用双指针按序
    // 对齐：能对上的跳过，对不上的才是本地缺的，只补缺的。不按时间戳比对——
    // 手机与服务端时钟有偏差，按时间判「已有/新增」会误判成重复。
    onHistory: function (frame) {
      var list = frame.messages || [];
      if (!Array.isArray(list) || list.length === 0) {
        this.saveLocalMessages();
        return;
      }
      var local = [];
      for (var j0 = 0; j0 < this.msgs.length; j0++) {
        var m0 = this.msgs[j0];
        if (m0 && m0.role !== 'sys' && m0.role !== 'workdiv') local.push(m0);
      }
      // 水位快路径：本地非空、且上次同步成功时的水位 == 服务端最后一条的 ts
      // → 期间没有任何新增（后台没跑东西），整段对齐直接跳过——百条级 replay
      // 的逐条处理在设备上也是可感知的卡顿
      var sid = rcString(frame.session_id);
      var wmap = this._rcHistWm || (this._rcHistWm = {});
      var lastTs = Number(frame.last_ts) || 0;
      if (local.length && lastTs && Number(wmap[sid]) === lastTs) {
        this._histGapPending = false;
        if (frame.last_mid) {
          // 快路径 = 上次同 last_ts 的整段对齐成功过：先冲盘再确认水位
          // （对齐确认的水位必须有正文背书）
          this.saveLocalMessages();
          this._rcAlignMid(sid, rcString(frame.last_mid));
        }
        return;
      }
      var roleOf = function (r) { return r === 'tool' ? 'tool' : (r === 'user' ? 'user' : 'cc'); };
      // 工具条目：服务端记原始 brief、客户端渲染的是摘要，正文可能不同，只比工具名；
      // 正文/用户条目整段精确比对
      var keyOf = function (role, text) {
        return role === 'tool'
          ? rcString(text).split('：')[0].split(':')[0].trim()
          : rcString(text);
      };
      var p = 0, newCount = 0;
      // 匹配只扫既有快照（baseLen）：本次补推进 local 的条目不参与后续匹配，
      // 否则连发的同名工具/同文条目会互相吃掉——本地为空或缺尾时，服务端
      // 第二条匹配到「刚补的第一条」被当成已有，凭空少补（实测 194 只补 142）
      var baseLen = local.length;
      // 尾部哨兵（防污染硬闸）：服务端最后一条已在本地尾部窗口内 = 服务端没有
      // 比本地更新的内容，本轮必然零补推。中间条目对齐失败（文本巧合/分块
      // 差异）绝不能据此把已有内容重复追加到尾部——实测会把完整一轮的
      // 分割线+总结埋在重复条目下面，还随落盘污染本地记录
      var srvLast = null;
      for (var si0 = list.length - 1; si0 >= 0; si0--) {
        var sl = list[si0] || {};
        if (sl.role !== 'sys' && rcString(sl.text)) { srvLast = sl; break; }
      }
      if (srvLast && local.length && roleOf(srvLast.role) !== 'tool') {
        // 注意：哨兵只认 user/cc——全文本比对是强判据；tool 的 keyOf 只有
        // 工具名（尾部窗口内遍地同名），按名命中纯属误报，缺条会被误拦
        var slRole = roleOf(srvLast.role);
        var slText = rcString(srvLast.text);
        var slKey = keyOf(slRole, slText);
        var slMid = rcString(srvLast.id);
        var sentHit = -1;
        for (var t0 = baseLen - 1; t0 >= 0 && t0 >= baseLen - 40; t0--) {
          var mt = local[t0];
          if (!mt || mt.role !== slRole) continue;
          // mid 同一性：同 id 异文先纠正再判命中（哨兵命中=整段跳过，
          // 不纠的话残缺的末条总结永远停在本地版本上）
          if (slMid && mt.id === slMid) {
            sentHit = t0;
            if (rcString(mt.text) !== slText) {
              mt.text = slText;
              rcWriteTextFix(this.$rccwsDbase, slMid, slText);
            }
            break;
          }
          var mtKey = keyOf(mt.role, mt.text);
          if (mtKey === slKey) { sentHit = t0; break; }
          // 生成中断线重连：本地冻结的流式块是服务端边界文本的超集（前缀）
          if (slRole === 'cc' && slKey.length >= 8 && rcString(mt.text).length >= 8 &&
              rcString(mt.text).slice(0, slKey.length) === slKey) { sentHit = t0; break; }
        }
        if (sentHit >= 0) {
          if (lastTs) { wmap[sid] = lastTs; this._persistHistWm(); }
          if (frame.last_mid) {
            // 哨兵命中的条目可能还压在 400ms 保存防抖里：先冲盘再确认水位
            this.saveLocalMessages();
            this._rcAlignMid(sid, rcString(frame.last_mid));
          }
          this._histGapPending = false;
          return; // 本地已覆盖服务端全部内容：抬水位、零处理
        }
      }
      // 批量上屏：补推条目先攒起来，循环结束后一次 concat 替换整个数组 +
      // 一次滚动/落盘/折叠。逐条 pushMsg 会触发 N 次响应式渲染，百条级补推
      // 把设备渲染队列堵住约 10 秒——切换会话「正在同步」卡死的根源
      var batch = [];
      var appendNew = function (role, text, ts, mid) {
        var m = { role: role, text: text,
                  time: ts ? Number(ts) * 1000 : Date.now(),
                  _collapsed: false, _expanded: false };
        if (mid) m.id = String(mid); // 服务端 mid 落成 id：水位核验/对齐去重认得出
        if (role === 'tool') { m.role = 'tool'; }
        else { m.state = 'done'; m.meta = ''; }
        local.push(m);
        batch.push(m);
        newCount += 1;
      };
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        if (item.role === 'sys') continue; // 桥端不落 sys，保险起见不参与对齐
        var text = rcString(item.text);
        if (!text) continue;
        var role = roleOf(item.role);
        var want = keyOf(role, text);
        // 从上次对齐位置向后找一小窗：找到 = 本地已有，消费掉；找不到 = 本地缺
        var found = -1;
        var smid = rcString(item.id);
        for (var k = p; k < baseLen && k < p + 200; k++) {
          var mk = local[k];
          if (!mk || mk.role !== role) continue;
          // mid 同一性优先：同 mid = 同一条消息，异文即本地残缺/服务端
          // result 分歧——权威文本就地替换并落修正层（前缀容差会把残缺
          // 前缀判成"已有"，永远不纠，必须走 id 判）
          if (smid && mk.id === smid) {
            found = k;
            if (role !== 'tool' && rcString(mk.text) !== text) {
              mk.text = text;
              rcWriteTextFix(this.$rccwsDbase, smid, text);
            }
            break;
          }
          if (keyOf(role, mk.text) === want) { found = k; break; }
          // 前缀容差（生成中断线重连）：本地冻结的流式块包含 flush 之后继续
          // 收到的 delta，是服务端边界文本的超集；反向是漏了尾段 delta。
          // 双向前缀都算同一块——当缺条补推会把半截正文重复上屏
          if (role === 'cc' && want.length >= 8) {
            var lt = rcString(mk.text);
            if (lt.length >= 8 &&
                (lt.slice(0, want.length) === want || want.slice(0, lt.length) === lt)) {
              found = k; break;
            }
          }
        }
        if (found >= 0) { p = found + 1; continue; }
        if (role === 'cc') {
          // 分块粒度容差：历史数据里 ask/收尾边界两侧封口时机不同，
          // 同一段正文可能一边记一条、另一边记多条。先试「本地多条拼接=服务端一条」，
          // 再试「服务端多条拼接=本地一条」，都对上才算已有，避免整段重复补推。
          var acc = '', lastIdx = -1, cnt = 0, joined = -1;
          for (var k2 = p; k2 < baseLen && k2 < p + 200 && cnt < 6; k2++) {
            var mk2 = local[k2];
            if (!mk2 || mk2.role !== 'cc') continue;
            acc += rcString(mk2.text); cnt += 1; lastIdx = k2;
            if (acc === text) { joined = lastIdx; break; }
            if (acc.length >= text.length) break;
          }
          if (joined >= 0) { p = joined + 1; continue; }
          var accS = '', used = 0, hitLocal = -1;
          for (var i2 = i; i2 < list.length && used < 6; i2++, used++) {
            var it2 = list[i2] || {};
            if (roleOf(it2.role) !== 'cc') break;
            accS += rcString(it2.text);
            var mk3 = local[p];
            if (mk3 && mk3.role === 'cc' && rcString(mk3.text) === accS) { hitLocal = p; break; }
            if (accS.length >= rcString(mk3 ? mk3.text : '').length) break;
          }
          if (hitLocal >= 0) { p = hitLocal + 1; i += used; continue; }
        }
        appendNew(role, text, item.ts, smid);
      }
      if (batch.length) {
        var stamp = Date.now();
        for (var b = 0; b < batch.length; b++) {
          if (!batch[b].id) batch[b].id = 'bh' + stamp + '_' + b; // 有 mid 的保留服务端身份
        }
        this.msgs = this.msgs.concat(batch); // 一次性替换：单次渲染
      }
      if (newCount > 0) {
        this.pushSys('补推 ' + newCount + ' 条离线消息');
      }
      // 同步成功即抬水位：下次切换若服务端 last_ts 没变，走快路径零处理
      if (lastTs && (newCount === 0 || local.length)) {
        wmap[sid] = lastTs;
        this._persistHistWm();
      }
      // 断线重连场景：补推过缺条 = 工具边界跨过了断线窗口，
      // onSessionReady 要据此封口冻结的流式块（否则续写会插到补推条目前面）
      this._histGapPending = newCount > 0;
      // 补推条目先落盘（对齐确认的水位必须有正文背书），再确认水位
      this.saveLocalMessages();
      if (frame.last_mid) this._rcAlignMid(sid, rcString(frame.last_mid));
      this.applyCollapseOnLoad(); // 补推的整轮同样按轮折叠
    },

    _persistHistWm: function () {
      if (!this.$rccwsDbase || !this._rcHistWm) return;
      try { this.$rccwsDbase.write('rccws_hist_wm', this._rcHistWm); } catch (e) {}
    },

    onDelta: function (frame) {
      var text = rcString(frame.text);
      if (!text) return;
      this._rcAssertTurnLive();
      if (!this.streamingMsg || this.streamingMsg.state === 'done' || this.streamingMsg.state === 'error') {
        this.streamingMsg = this.pushMsg('cc', { text: text, state: 'streaming', meta: '' });
      } else {
        // 思考态 -> 正文输出：停掉思考展示，直接追加文本
        if (this.streamingMsg.state === 'thinking') {
          this.streamingMsg.state = 'streaming';
          this.streamingMsg.meta = '';
        }
        this.streamingMsg.text += text;
      }
    },

    // 用户消息广播（带 mid）：本地乐观气泡在 send 瞬间已 push，这里只补 id；
    // 没对上（别的端发的/重启后）才入列。水位同步抬
    onUserMsg: function (frame) {
      var mid = rcString(frame.mid);
      var text = rcString(frame.text);
      if (!text) return;
      var sid = rcString(frame.session_id) || this.rcSessionId;
      if (mid) {
        if (rcLiveSeen(this._rcLive, mid)) return;
        for (var i = this.msgs.length - 1; i >= 0 && i >= this.msgs.length - 30; i--) {
          var m = this.msgs[i];
          if (!m || m.role !== 'user') continue;
          if (m.mid) break; // 往前找最近一条未确认的用户气泡
          if (m.text === text) {
            m.mid = mid;
            this._rcNoteMid(sid, mid);
            return;
          }
        }
      }
      this.pushMsg('user', { text: text, mid: mid });
      this._rcNoteMid(sid, mid);
    },

    // 封口正文段广播（带 mid，工具/提问/中断/收尾边界）：正在流式的块就是
    // 这条——补 id 并以服务端文本为准（漏 delta 自愈）；没有流式块
    // （中途接管/别的端触发）按成品块入列
    onCcMsg: function (frame) {
      var mid = rcString(frame.mid);
      var text = rcString(frame.text);
      if (!mid || !text) return;
      this._rcAssertTurnLive();
      if (rcLiveSeen(this._rcLive, mid)) return;
      var sm = this.streamingMsg;
      if (sm && !sm.mid && (sm.state === 'streaming' || sm.state === 'thinking')) {
        sm.mid = mid;
        sm.text = text;
        if (sm.state === 'thinking') { sm.state = 'streaming'; sm.meta = ''; }
        this._rcNoteMid(rcString(frame.session_id) || this.rcSessionId, mid);
        return;
      }
      this.pushMsg('cc', { text: text, state: 'done', meta: '', mid: mid });
      this._rcNoteMid(rcString(frame.session_id) || this.rcSessionId, mid);
    },

    onThinking: function (frame) {
      // 思考帧是静默期的存活心跳（长思考无 delta 可数分钟）：轮活性判定放最前
      this._rcAssertTurnLive();
      // 服务端已去重累计，直接显示（不再累加，修"无限增长"）
      var tokens = Number(frame.tokens) || 0;
      if (!this.streamingMsg || this.streamingMsg.state === 'done' || this.streamingMsg.state === 'error') {
        this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '', thinkTokens: 0 });
      }
      this.streamingMsg.thinkTokens = tokens;
      this.streamingMsg.state = 'thinking';
      this.streamingMsg.meta = '';
    },

    fmtTokens: function (n) {
      n = Number(n) || 0;
      if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
      return String(n);
    },

    // 封口当前输出块：工具/提问之后的新正文要落到新块里（还原"正文↔工具"交替节奏）
    // ===== 工作过程折叠（CC 风格：一轮 = 工具/中间分析 + 最终总结）=====
    // 轮的边界 = user 消息；一轮内除最后总结块外的 tool/cc 折进分割线，
    // ask/sys 卡片保持可见。折叠 = v-if 卸载元素，展开 = 重新渲染。
    processTurnAt: function (summary, endMs) {
      if (!summary || summary.role !== 'cc') return;
      var msgs = this.msgs;
      var si = msgs.indexOf(summary);
      if (si < 0) return;
      var i = si - 1, count = 0, first = null, hasDiv = false;
      while (i >= 0) {
        var p = msgs[i];
        if (!p) { i--; continue; }
        if (p.role === 'workdiv' || p.role === 'user' || p.role === 'ask') break;
        if (p.role === 'tool' || p.role === 'cc') {
          hasDiv = hasDiv || !!p._collapsed; // 已折叠过（重入不重复插线）
          if (!first) first = p;
          count += 1;
        }
        i--;
      }
      if (count === 0 || hasDiv) return;
      for (var j = i + 1; j < si; j++) {
        var mm = msgs[j];
        if (mm && (mm.role === 'tool' || mm.role === 'cc')) mm._collapsed = true;
      }
      var ms = (endMs && first && first.time) ? Math.max(0, endMs - first.time) : 0;
      this.msgs.splice(si, 0, {
        id: 'w' + Date.now() + '_' + si, role: 'workdiv',
        count: count, ms: ms, time: summary.time || Date.now(),
        _expanded: false, _collapsed: false, _saved: false
      });
    },
    // 异常截断（中断/断线/超时，没有总结）：底部插开放分割线，默认不折叠；
    // 用户发下一条消息时 collapseOpenDivAtBottom 把它收起来
    insertOpenWorkdiv: function () {
      var msgs = this.msgs;
      var k = msgs.length - 1;
      while (k >= 0 && (!msgs[k] || msgs[k].role === 'sys')) k--; // 跳过尾部系统行
      if (k < 0) return;
      var last = msgs[k];
      // 正常完结的轮尾部是 done 总结块（已被 processTurnAt 折叠）或 user：不用插
      if (last.role === 'cc' && last.state === 'done') return;
      if (last.role === 'user' || last.role === 'ask' || last.role === 'workdiv') return;
      var i = k, count = 0, first = null;
      while (i >= 0) {
        var p = msgs[i];
        if (!p) { i--; continue; }
        if (p.role === 'user' || p.role === 'ask' || p.role === 'workdiv') break;
        if (p.role === 'tool' || p.role === 'cc') { if (!first) first = p; count += 1; }
        i--;
      }
      if (count === 0) return;
      var ms = first && first.time ? Date.now() - first.time : 0;
      this.msgs.splice(k + 1, 0, {
        id: 'w' + Date.now(), role: 'workdiv',
        count: count, ms: ms, time: Date.now(),
        _expanded: true, _collapsed: false, _saved: false
      });
    },
    // 折叠底部的开放分割线（发新消息时调用）
    collapseOpenDivAtBottom: function () {
      var msgs = this.msgs;
      for (var i = msgs.length - 1; i >= 0; i--) {
        var m = msgs[i];
        if (!m || m.role === 'sys') continue;
        if (m.role === 'workdiv' && m._expanded) {
          for (var j = i - 1; j >= 0; j--) {
            var p = msgs[j];
            if (!p) continue;
            if (p.role === 'user' || p.role === 'workdiv' || p.role === 'ask') break;
            if (p.role === 'tool' || p.role === 'cc') p._collapsed = true;
          }
          m._expanded = false;
        }
        break; // 只处理最底部的非系统元素
      }
    },
    // 打开/翻页加载后：每轮尾块是已完结 cc 的，统一折叠中间过程。
    // 注意不在这里插开放分割线——resume 时 turn 是否还在跑要等 session_ready
    // 才知道，活轮中途插线会把它截成两段
    applyCollapseOnLoad: function () {
      var msgs = this.msgs;
      for (var i = 0; i < msgs.length; i++) {
        var m = msgs[i];
        if (!m || m.role !== 'cc' || m.state !== 'done') continue;
        var next = msgs[i + 1];
        // 轮尾判定：后面是 user/workdiv/ask 或已到数组末尾
        if (!next || next.role === 'user' || next.role === 'workdiv' || next.role === 'ask') {
          this.processTurnAt(m, m.time);
          continue;
        }
        // 总结后还挂着零星工具行（被中断/提问收尾的轮次：turnlog 把提问记成
        // 工具条目，且被杀的轮没有 final）——往后扫到轮边界没有别的 cc，
        // 本块仍是轮尾总结，照折：否则切换补推后几十条工具平铺淹没总结
        if (next.role === 'tool') {
          var tail = true;
          for (var j = i + 1; j < msgs.length; j++) {
            var r = msgs[j] && msgs[j].role;
            if (r === 'cc') { tail = false; break; }
            if (r === 'user' || r === 'workdiv' || r === 'ask') break;
          }
          if (tail) this.processTurnAt(m, m.time);
        }
      }
    },
    toggleWorkdiv: function (d) {
      var msgs = this.msgs;
      var di = msgs.indexOf(d);
      if (di < 0) return;
      var expand = !d._expanded;
      for (var i = di - 1; i >= 0; i--) {
        var p = msgs[i];
        if (!p) continue;
        if (p.role === 'user' || p.role === 'workdiv') break;
        if (p.role === 'tool' || p.role === 'cc') p._collapsed = !expand;
      }
      d._expanded = expand;
      this.scrollBottom();
    },
    workDivLabel: function (m) {
      var parts = ['工作过程'];
      if (m.count > 0) parts.push(m.count + ' 步');
      if (m.ms >= 1000) {
        var s = Math.round(m.ms / 1000);
        parts.push(s >= 60 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒');
      }
      return parts.join(' · ') + (m._expanded ? ' ▼' : ' ►');
    },

    sealStreaming: function () {
      var m = this.streamingMsg;
      if (!m) return;
      if (m.state === 'streaming' || m.state === 'thinking') m.state = 'done';
      this.streamingMsg = null;
    },

    // 当前会话收到内容帧 = 轮确认还活着：自愈 turnRunning（切回后首帧、
    // 对账误降后的复原）。只在跳变时写会话状态，不随帧逐次落盘
    _rcAssertTurnLive: function () {
      if (this.turnRunning) return;
      this.turnRunning = true;
      this.setSessState(this.rcSessionId, { running: true });
    },

    onToolActivity: function (frame) {
      this._rcAssertTurnLive();
      this.sealStreaming();
      var brief = rcSummarizeInput(frame.brief);
      var mid = rcString(frame.mid);
      this.pushMsg('tool', { text: rcString(frame.tool) + (brief ? '：' + brief : ''), mid: mid });
      if (mid) this._rcNoteMid(rcString(frame.session_id) || this.rcSessionId, mid);
    },

    onFinal: function (frame) {
      this.turnRunning = false;
      var text = rcString(frame.text);
      // 会话状态：本轮结束（页面前台看完，未读同帧清零；lastTurn 抬水位防列表路径重复计）
      var fsid = rcString(frame.session_id) || this.rcSessionId;
      this.setSessState(fsid, { running: false,
        lastText: text.replace(/\s+/g, ' ').slice(0, 60),
        lastTurn: Math.floor(Date.now() / 1000) }, true);
      var fmid = rcString(frame.mid);
      if (fmid) this._rcNoteMid(fsid, fmid);
      if (this.streamingMsg) {
        // 权威收口：final.text 与 turnlog 同 mid 条目同源，是服务端权威全文；
        // 纯文本轮没有 cc_msg 兜底，final 是末条总结唯一的权威载体。delta
        // 拼接若在断线窗口漏过帧就是残缺前缀——本地是权威文本前缀时采信
        // 服务端全文（非前缀的分歧无法安全裁决，保留本地，交给对齐层按
        // mid 同一性纠正）；已落过盘的残缺版由修正层在载入时纠正
        var smText = rcString(this.streamingMsg.text);
        if (text && text !== smText && text.slice(0, smText.length) === smText) {
          if (fmid) rcWriteTextFix(this.$rccwsDbase, fmid, text);
          this.streamingMsg.text = text;
        }
        this.streamingMsg.state = frame.is_error ? 'error' : 'done';
        this.streamingMsg.meta = this.fmtUsage(frame);
        if (!this.streamingMsg.mid && fmid) this.streamingMsg.mid = fmid;
        var summary = this.streamingMsg;
        this.streamingMsg = null;
        this.processTurnAt(summary, Date.now()); // 本轮正常结束：折叠中间过程，只留总结
      } else if (text) {
        // 全程无 delta 的轮次：整块补显
        var blk = this.pushMsg('cc', { text: text, state: frame.is_error ? 'error' : 'done', meta: this.fmtUsage(frame), mid: fmid });
        this.processTurnAt(blk, Date.now());
      }
      this.saveLocalMessages();
    },

    fmtUsage: function (frame) {
      var usage = frame && frame.usage && typeof frame.usage === 'object' ? frame.usage : null;
      var parts = [];
      if (usage && usage.output_tokens) parts.push('↑' + usage.output_tokens);
      if (usage && usage.reasoning_tokens) parts.push('●' + usage.reasoning_tokens);
      if (usage && usage.input_tokens) parts.push('↓' + usage.input_tokens);
      if (frame && frame.cost_usd) parts.push('$' + Number(frame.cost_usd).toFixed(4));
      return parts.join('  ');
    },

    onAsk: function (frame) {
      // ask 到来时思考已结束：空思考块直接清掉；已有正文的块封口，
      // 答复后的新正文落到新块（避免堆进提问前的旧块）
      if (this.streamingMsg && !this.streamingMsg.text && this.streamingMsg.state === 'thinking') {
        var idx = this.msgs.indexOf(this.streamingMsg);
        if (idx >= 0) this.msgs.splice(idx, 1);
        this.streamingMsg = null;
      } else {
        this.sealStreaming();
      }
      var askId = rcString(frame.ask_id);
      if (!askId) return;
      // 接管/重连重发去重：同一 ask 只渲染一张卡片。askMap 随切换清空，
      // 卡片本体可能还在消息区（实时仓落盘载入的）——按 askId 扫一遍
      var old = this.askMap[askId];
      if ((!old || this.msgs.indexOf(old) < 0)) {
        for (var i = this.msgs.length - 1; i >= 0; i--) {
          var q = this.msgs[i];
          if (q && q.role === 'ask' && q.askId === askId) { old = q; break; }
        }
      }
      if (old && !old.answered) { this.askMap[askId] = old; return; }
      var kind = rcString(frame.kind) || 'permission';

      // 完全允许由 CLI 侧 bypassPermissions 承担（set_permission），
      // permission ask 不会到达这里；question 仍必须人工选
      var m = this.pushMsg('ask', {
        askId: askId,
        kind: kind,
        toolName: rcString(frame.tool_name),
        inputSummary: rcSummarizeInput(frame.input),
        questions: kind === 'question' ? rcNormalizeQuestions(frame.input && frame.input.questions) : [],
        answered: false,
        answeredLabel: '',
        sid: rcString(frame.session_id) || this.rcSessionId
      });
      this.askMap[askId] = m;
      this.turnRunning = true; // ask 期间轮未结束，保持停止按钮可点
    },

    onAskReply: function (m, behavior) {
      if (m.answered) return;
      m.answered = true;
      m.answeredLabel = behavior === 'allow' ? '允许' : '拒绝';
      // 答复写映射（实时仓里的静态卡片靠它回放状态）；目标会话用卡片自己的
      rcWriteAskAns(this.$rccwsDbase, m.askId, behavior === 'allow' ? 'allow' : 'deny');
      this.rcSend('ask_reply', {
        session_id: m.sid || this.rcSessionId,
        ask_id: m.askId,
        behavior: behavior
      });
    },

    onPickOption: function (m, qi, label) {
      if (m.answered) return;
      var sel = this.selChoices.slice(0, m.questions.length);
      sel[qi] = label;
      this.selChoices = sel;
      // 多题场景：最后一题选定即提交（词典笔逐题点击）
      var complete = true;
      for (var i = 0; i < m.questions.length; i++) {
        if (!sel[i]) { complete = false; break; }
      }
      if (!complete) return;
      var answers = rcBuildQuestionAnswers(m.questions, sel);
      m.answered = true;
      m.answeredLabel = sel.filter(Boolean).join(' / ');
      this.selChoices = [];
      rcWriteAskAns(this.$rccwsDbase, m.askId, 'allow');
      this.rcSend('ask_reply', {
        session_id: m.sid || this.rcSessionId,
        ask_id: m.askId,
        behavior: 'allow',
        updatedInput: { answers: answers }
      });
    },

    onError: function (frame) {
      var code = rcString(frame.code);
      var message = rcString(frame.message);
      // 渠道操作的校验错误：直接 toast——消息区 sys 行在设置弹窗后面，
      // 用户只会看到「点了没反应」（bad_channel 实测事故：端点被服务端
      // 拒绝却毫无提示）
      if (code === 'bad_channel' || code === 'bad_channel_name') {
        this.rcToast(message || '渠道参数不合法（渠道名限英文/数字/连字符）');
        return;
      }
      // 设置面板开着时其余错误也顺带 toast（权限切换失败等同理不可见）；
      // 不 return，后续特定 code 的处理照常。已有专门分支的 code 跳过，
      // 避免双重提示
      var handledCodes = { busy: 1, bg_disconnected: 1, unknown_session: 1, ask_timeout: 1 };
      // 旧版桥不认识备注上云（升级窗口）：纯本地备注照常用，不必弹错
      if (code === 'unknown_action' && rcString(frame.action) === 'session.remark') return;
      if (this.showSettings && !handledCodes[code]) this.rcToast('[' + (code || 'unknown') + '] ' + message);
      // ask 相关错误：把对应卡片标记为失效，避免按钮还挂着
      var askId = rcString(frame.ask_id);
      if (askId && this.askMap[askId] && !this.askMap[askId].answered) {
        this.askMap[askId].answered = true;
        this.askMap[askId].answeredLabel = code === 'ask_timeout' ? '超时自动拒绝' : '已失效';
      }
      if (code === 'busy') { this.rcToast('Claude 忙碌中，稍后再试'); return; }
      if (code === 'bg_disconnected') {
        // 后台引擎没把帧发出去（连接未就绪）：发送失败要当轮清干净，
        // 不能留着假 streaming 态等 6 分钟伪超时
        this.turnRunning = false;
        this.streamingMsg = null;
        this.rcToast(message || '发送失败：连接已断开');
        return;
      }
      if (code === 'unknown_session') {
        // 重建后自动补发：取最后一条没补到 mid 的乐观气泡。mid 只在桥端
        // 真正受理后随 user_msg 广播回来——没 mid = 这条从没送出去过，
        // 重建分支光重建不补发，消息就丢在半路（事故 #11）
        var resend = '';
        for (var ri = this.msgs.length - 1; ri >= 0; ri--) {
          var rm = this.msgs[ri];
          if (rm && rm.role === 'user' && !rm.mid) { resend = rcString(rm.text); break; }
        }
        this._rcResendText = resend;
        this.pushSys(resend ? '会话在服务端已释放，重建后自动补发…' : '会话不存在，已重建');
        this.rcSend('new_session', this.buildNewSessionParams(this.rcSessionId, true));
        return;
      }
      if (code === 'ask_timeout') {
        this.pushMsg('sys', { text: '权限请求超时未答，已自动拒绝（模型可能重试）' });
        rcWriteAskAns(this.$rccwsDbase, askId, 'timeout');
        this.turnRunning = false;
        this.streamingMsg = null;
        return;
      }
      this.pushMsg('sys', { text: '错误 [' + (code || 'unknown') + ']：' + message });
    }
  }
};
</script>

<style scoped>
/* ========== Claude Code 风格：暖炭黑 + 珊瑚橙 ========== */
.app { flex: 1; flex-direction: row; background-color: #1f1e1d; }

/* ===== 启动画面（盖在最上层；Weex 后声明元素在上，与抽屉同理）===== */
.splash { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #1f1e1d;
          flex-direction: column; justify-content: center; align-items: center; }
.splash-logo { width: 96px; height: 96px; border-radius: 24px; background-color: #d97757;
               justify-content: center; align-items: center; }
.splash-logo-img { width: 54px; height: 54px; }
.splash-title { color: #e8e4dd; font-size: 26px; font-weight: bold; margin-top: 28px; }
.splash-spin { color: #d97757; font-size: 22px; margin-top: 20px; }
.splash-status { color: #87837b; font-size: 14px; margin-top: 12px; }
.splash-st-ok { color: #7fae6f; }
.splash-st-fail { color: #d97757; }

/* ===== 左侧导航栏 ===== */
.nav-rail { width: 64px; height: 100%; background-color: #262524; flex-direction: column; align-items: center; padding-top: 14px; padding-bottom: 14px; flex-shrink: 0; }
.rail-item-wrap { width: 44px; height: 44px; margin-bottom: 10px; position: relative; }
.rail-item { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; background-color: #2c2a27; }
.rail-item:active { background-color: #383530; }
.rail-active { background-color: #d97757; }
/* 角标挂在方形 wrap 上（圆角元素自身会裁剪越界子元素），负偏移跨立图标
   边缘，描边用导航栏底色做分隔环——chaty.vue online-dot-c / fab-badge 同款 */
.rail-dot { position: absolute; bottom: -1px; right: -1px; width: 12px; height: 12px; border-radius: 6px; background-color: #7bc96f; border-width: 2px; border-color: #262524; }
.rail-badge { position: absolute; bottom: -2px; right: -2px; min-width: 18px; height: 18px; border-radius: 9px; background-color: #e0554d; justify-content: center; align-items: center; padding-left: 4px; padding-right: 4px; border-width: 1px; border-color: #262524; }
.rail-badge-txt { color: #ffffff; font-size: 9px; }
.rail-txt { color: #f0eee8; font-size: 13px; font-weight: 600; }
.rail-spacer { flex: 1; }
/* 左下角发送/停止按钮（chaty 同款纸飞机） */
.rail-fab { width: 50px; height: 50px; border-radius: 25px; justify-content: center; align-items: center; background-color: #d97757; margin-top: 10px; }
.rail-fab:active { opacity: 0.85; }
.rail-fab-img { width: 22px; height: 22px; margin-right: 2px; margin-top: 2px; }
.rail-fab-stop { background-color: #d6544d; }
.rail-fab-stop-txt { color: #ffffff; font-size: 16px; margin-top: 2px; }

/* ===== 会话抽屉（悬浮在聊天区上）===== */
.chat-wrap { flex: 1; min-width: 0; min-height: 0; position: relative; flex-direction: column; }
.drawer-mask { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.45); }
.side-drawer { position: absolute; left: 0; top: 0; bottom: 0; width: 220px; background-color: #232220; border-right-width: 1px; border-right-color: #32302c; flex-direction: column; }
.side-top { flex-direction: row; padding: 8px; border-bottom-width: 1px; border-bottom-color: #32302c; }
.side-btn { height: 32px; border-radius: 8px; justify-content: center; align-items: center; }
.side-btn:active { opacity: 0.85; }
.side-btn-primary { flex: 1; background-color: #d97757; margin-right: 6px; }
.side-btn-ghost { width: 56px; background-color: #2c2a27; }
.side-btn-txt { color: #f0eee8; font-size: 12px; font-weight: 600; }
.session-scroller { flex: 1; min-height: 0; }
.c-item { flex-direction: row; align-items: center; height: 54px; border-bottom-width: 1px; border-bottom-color: #2b2926; }
.c-main { flex: 1; flex-direction: row; align-items: center; padding-left: 10px; min-width: 0; }
.c-row-del { width: 44px; height: 54px; align-items: center; justify-content: center; }
.c-row-del:active { opacity: 0.5; }
.c-row-del-txt { color: #6b675f; font-size: 15px; }
.c-row-del-txt-armed { color: #e5484d; font-size: 12px; }
.new-sheet { position: absolute; left: 0; top: 0; right: 0; bottom: 0; background-color: #232220; flex-direction: column; padding: 10px; }
.new-sheet-title { color: #a8a29a; font-size: 12px; padding: 4px 2px 10px 2px; }
.new-sheet-row { height: 58px; justify-content: center; padding-left: 10px; padding-right: 10px; border-bottom-width: 1px; border-bottom-color: #2b2926; }
.new-sheet-row:active { background-color: #2c2a27; }
.new-sheet-off { opacity: 0.45; }
.new-sheet-name { color: #f0eee8; font-size: 15px; font-weight: 600; }
.new-sheet-sub { color: #78716c; font-size: 11px; margin-top: 3px; lines: 1; text-overflow: ellipsis; }
.new-sheet-cancel { align-items: center; border-bottom-width: 0; }
.new-sheet-cancel .new-sheet-name { color: #a8a29a; font-weight: 400; }
.c-main:active { background-color: #2c2a27; }
.c-active { background-color: #2c2a27; border-left-width: 3px; border-left-color: #d97757; }
.c-body { flex: 1; min-width: 0; }
.c-name { color: #e8e6e0; font-size: 13px; lines: 1; text-overflow: ellipsis; flex: 1; }
.c-be { height: 15px; border-radius: 6px; margin-right: 5px; padding-left: 4px; padding-right: 4px; justify-content: center; align-items: center; }
.c-be-txt { color: #d8d4cc; font-size: 9px; }
.c-be-cc { background-color: #5a3a26; }
.c-be-cdx { background-color: #26405a; }
.c-be-ocw { background-color: #46265a; }
.c-summary { color: #87837b; font-size: 11px; margin-top: 2px; lines: 1; text-overflow: ellipsis; flex: 1; }
.c-name-row { flex-direction: row; align-items: center; justify-content: space-between; }
.c-sum-row { flex-direction: row; align-items: center; justify-content: space-between; margin-top: 2px; }
.c-badge { min-width: 16px; height: 16px; border-radius: 8px; background-color: #e0554d; align-items: center; justify-content: center; padding-left: 4px; padding-right: 4px; }
.c-badge-txt { color: #ffffff; font-size: 9px; }
.c-run { color: #7bc96f; font-size: 10px; margin-left: 8px; }
.c-time { color: #6e6a62; font-size: 9px; margin-left: 8px; }
.sess-empty { padding: 16px 10px; align-items: center; }
.sess-empty-txt { color: #87837b; font-size: 11px; }

/* ===== 聊天区 ===== */
.chat-zone { flex: 1; flex-direction: column; min-height: 0; background-color: #1f1e1d; position: relative; }

.msg-scroll { flex: 1; min-height: 0; padding: 14px 50px; }
.anchor { height: 1px; font-size: 1px; }

/* 加载/同步提示 */
.sync-float { position: absolute; left: 0; right: 0; bottom: 10px; flex-direction: row; justify-content: center; }
.sync-txt { color: #87837b; font-size: 11px; }
.empty-glyph-spin { color: #87837b; }

/* 工作过程分割线（折叠一轮的工具/中间分析） */
.work-div { flex-direction: row; align-items: center; margin-top: 4px; margin-bottom: 12px; padding: 6px 0; }
.work-div:active { opacity: 0.65; }
.work-div-line { flex: 1; height: 1px; background-color: #3a3833; }
.work-div-txt { color: #87837b; font-size: 11px; margin-left: 10px; margin-right: 10px; }

/* 加载更早历史 */
.load-more-wrap { flex-direction: row; justify-content: center; margin-top: 4px; margin-bottom: 12px; }
.load-more-btn { border-width: 1px; border-color: #3a3833; border-radius: 14px; padding: 5px 14px; background-color: #262524; }
.load-more-btn:active { background-color: #2c2a27; }
.load-more-txt { color: #87837b; font-size: 11px; }

/* ===== 用户消息：右侧暖灰气泡 ===== */
.row-user { flex-direction: row; justify-content: flex-end; margin-top: 4px; margin-bottom: 12px; }
.user-bubble { max-width: 78%; background-color: #3a3833; border-radius: 12px; border-bottom-right-radius: 4px; padding: 9px 13px; }
.user-text { color: #f0eee8; font-size: 14px; line-height: 21px; }

/* ===== Claude 回复：全宽会话块 ===== */
.cc-block { margin-bottom: 14px; }
.cc-head { flex-direction: row; align-items: center; margin-bottom: 6px; }
.cc-glyph { color: #d97757; font-size: 15px; font-weight: 700; margin-right: 6px; }
.cc-name { color: #b6b2a9; font-size: 12px; font-weight: 700; }
.cc-state { color: #d97757; font-size: 10px; margin-left: 8px; }
.cc-state-err { color: #d6544d; }
.cc-body { padding-left: 2px; }
.cc-text { color: #e8e6e0; font-size: 14px; line-height: 22px; }
.cc-text-dim { color: #87837b; }

/* ===== Markdown 渲染（参考 assis.vue）===== */
.md-wrap { flex-direction: column; }
.md-line { flex-direction: row; flex-wrap: wrap; align-items: center; margin-bottom: 4px; }
.md-prefix { margin-right: 4px; }
.md-paragraph { color: #e8e6e0; font-size: 14px; line-height: 22px; }
.md-list { color: #e8e6e0; font-size: 14px; line-height: 22px; }
.md-quote { color: #a09c93; font-size: 13px; line-height: 20px; }
.md-heading1 { color: #f0eee8; font-size: 20px; line-height: 28px; font-weight: 700; }
.md-heading2 { color: #f0eee8; font-size: 18px; line-height: 26px; font-weight: 700; }
.md-heading3 { color: #e8e6e0; font-size: 16px; line-height: 24px; font-weight: 700; }
.md-line-quote { padding-left: 8px; border-left-width: 2px; border-left-color: #b85c3f; background-color: rgba(217, 119, 87, 0.08); border-radius: 4px; }
.md-bold { color: #f0eee8; font-weight: 700; }
.md-italic { font-style: italic; }
.md-link { color: #82b8c9; text-decoration: underline; }
.md-code { color: #9ec3a8; font-size: 13px; line-height: 20px; background-color: #262524; padding-left: 6px; padding-right: 6px; padding-top: 1px; padding-bottom: 1px; border-radius: 4px; }
.md-codeblock { background-color: #191817; border-left-width: 2px; border-left-color: #b85c3f; border-radius: 6px; padding: 10px; margin-top: 4px; margin-bottom: 8px; }
.md-codeblock-txt { color: #b6b2a9; font-size: 12px; line-height: 18px; }
/* 消息复制菜单（chaty 同款结构，暖灰配色贴合本页主题） */
.msg-menu-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; background-color: rgba(6, 7, 10, 0.14); }
.msg-menu-box { position: absolute; background-color: #2e2c29; border-radius: 12px; padding: 6px; border-width: 1px; border-color: rgba(255, 255, 255, 0.08); }
.msg-menu-item { flex-direction: row; height: 40px; padding-left: 16px; padding-right: 16px; border-radius: 8px; justify-content: center; align-items: center; background-color: rgba(255, 255, 255, 0.045); margin: 4px; }
.msg-menu-icon { width: 16px; height: 16px; margin-right: 6px; }
.msg-menu-txt { color: #f0eee8; font-size: 14px; font-weight: 600; }
.md-hr { height: 1px; background-color: #3a3833; margin-top: 8px; margin-bottom: 8px; }
.md-spacer { height: 6px; }
/* ===== 消息内图片（解析自 ![alt](url) / 裸图片链接）===== */
.md-img-wrap { flex-direction: column; margin-top: 4px; margin-bottom: 8px; }
.md-img { width: 260px; height: 150px; border-radius: 8px; background-color: #191817; }
.md-img-block { width: 320px; height: 180px; }
.md-img-alt { color: #87837b; font-size: 11px; margin-top: 4px; }
.md-img-err { color: #d97757; }
.img-viewer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1000; background-color: rgba(6, 7, 10, 0.92); justify-content: center; align-items: center; }
.img-viewer-img { width: 700px; height: 360px; }
.img-viewer-err { color: #d97757; font-size: 14px; }
.think-row { flex-direction: row; align-items: center; padding-top: 2px; padding-bottom: 2px; }
.think-glyph { color: #d97757; font-size: 13px; margin-right: 6px; }
.think-txt { color: #a09c93; font-size: 12px; }
.cc-meta { color: #6e6a62; font-size: 10px; margin-top: 6px; margin-left: 2px; }

/* ===== 工具调用条 ===== */
.tool-block { flex-direction: row; align-items: center; background-color: #292725; border-left-width: 2px; border-left-color: #b85c3f; border-radius: 6px; padding: 6px 10px; margin-top: 2px; margin-bottom: 8px; }
.tool-glyph { color: #d97757; font-size: 12px; font-weight: 700; margin-right: 8px; }
.tool-line { flex: 1; color: #a09c93; font-size: 12px; lines: 1; text-overflow: ellipsis; }
/* 工具行极简态（UI 设置关掉边框）：去底色边框圆角缩进，只留灰色文本 */
.tool-block-plain { background-color: transparent; border-left-width: 0; border-left-color: transparent; border-radius: 0; padding-left: 0; padding-right: 0; padding-top: 2px; padding-bottom: 2px; }

/* ===== 系统事件行 ===== */
.sys-row { flex-direction: row; align-items: center; margin-top: 2px; margin-bottom: 8px; }
.sys-dot { color: #6e6a62; font-size: 12px; margin-right: 6px; }
.sys-txt { flex: 1; color: #87837b; font-size: 11px; lines: 2; text-overflow: ellipsis; }

/* ===== ask 卡片：左侧黄条 ===== */
.ask-card { background-color: #292725; border-radius: 10px; border-left-width: 3px; border-left-color: #e0b04b; padding: 12px; margin-top: 4px; margin-bottom: 12px; }
.ask-head { flex-direction: row; align-items: center; margin-bottom: 6px; }
.ask-title { flex: 1; color: #e0b04b; font-size: 13px; font-weight: 700; }
.ask-tool-chip { background-color: #1f1e1d; border-radius: 5px; padding: 3px 8px; }
.ask-tool-txt { color: #82b8c9; font-size: 11px; font-weight: 600; }
.ask-input { color: #b6b2a9; font-size: 12px; line-height: 17px; margin-bottom: 6px; }
.ask-btns { flex-direction: row; margin-top: 8px; }
.ask-btn { border-radius: 8px; height: 32px; justify-content: center; align-items: center; padding-left: 20px; padding-right: 20px; margin-right: 10px; }
.ask-btn:active { opacity: 0.85; }
.ask-allow { background-color: #3d7a52; }
.ask-deny { background-color: #a8443f; }
.ask-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.ask-answered { color: #5bab6e; font-size: 11px; margin-top: 8px; }
.ask-q-block { margin-top: 10px; }
.ask-q-text { color: #f0eee8; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.ask-opt { background-color: #242220; border-width: 1px; border-color: #3a3833; border-radius: 8px; padding: 9px 11px; margin-bottom: 7px; }
.ask-opt:active { background-color: #332f2a; border-color: #b85c3f; }
.ask-opt-txt { color: #f0eee8; font-size: 13px; font-weight: 500; }
.ask-opt-desc { color: #87837b; font-size: 11px; margin-top: 3px; }

/* ===== 空态 ===== */
.empty-hint { justify-content: center; align-items: center; padding-top: 80px; }
.empty-glyph { color: #d97757; font-size: 28px; font-weight: 700; margin-bottom: 12px; }
.empty-t { color: #87837b; font-size: 14px; }

/* ===== 设置弹窗（全高直角分栏面板：左导航 + 右内容）===== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.6); justify-content: center; align-items: center; }
/* 去圆角去内边距、加宽为 86% 屏宽；卡片上下不再留边，内容分栏自己控制留白 */
.modal-box { width: 86%; height: 100%; background-color: #292725; flex-direction: row; }
.set-nav { width: 108px; background-color: #232220; border-right-width: 1px; border-right-color: #32302c; padding-top: 10px; flex-direction: column; }
.set-nav-item { padding: 12px 10px; border-left-width: 3px; border-left-color: transparent; }
.set-nav-item:active { background-color: #2c2a27; }
.set-nav-active { background-color: #2c2a27; border-left-color: #d97757; }
.set-nav-txt { color: #b6b2a9; font-size: 13px; }
.set-nav-txt-on { color: #f0eee8; font-weight: 700; }
.set-body { flex: 1; flex-direction: column; }
.set-pane { padding: 14px; }
.set-empty { color: #87837b; font-size: 12px; margin-top: 10px; }
/* 渠道列表行（渠道设置分栏） */
.chan-item { flex-direction: row; align-items: center; justify-content: space-between; height: 40px; background-color: #242220; border-radius: 8px; padding-left: 10px; padding-right: 10px; margin-bottom: 8px; }
.chan-item:active { background-color: #332f2a; }
.chan-name { color: #e8e6e0; font-size: 13px; lines: 1; text-overflow: ellipsis; flex: 1; margin-right: 8px; }
.chan-mark { color: #7bc96f; font-size: 11px; font-weight: 600; }
.chan-main { flex: 1; flex-direction: row; align-items: center; min-width: 0; }
.chan-main:active { background-color: #2c2a27; }
.chan-edit { margin-left: 8px; padding-left: 10px; padding-top: 6px; padding-bottom: 6px; padding-right: 4px; align-items: center; }
.chan-edit:active { opacity: 0.5; }
.chan-edit-txt { color: #82b8c9; font-size: 11px; }
.chan-del { margin-left: 4px; padding: 6px 2px 6px 8px; align-items: center; }
.chan-del:active { opacity: 0.5; }
.chan-del-txt { color: #6b675f; font-size: 14px; }
.chan-del-txt-armed { color: #e5484d; font-size: 11px; }
.chan-refresh { height: 36px; border-width: 1px; border-color: #3a3833; border-radius: 8px; justify-content: center; align-items: center; margin-bottom: 8px; }
.chan-refresh-txt { color: #87837b; font-size: 12px; }
/* 测试结果（独立于 set-hint 的着色行） */
.test-result { font-size: 11px; margin-top: 6px; lines: 3; text-overflow: ellipsis; }
.test-ok { color: #7bc96f; }
.test-err { color: #d6544d; }
.modal-scroll { flex: 1; }
.modal-title { color: #f0eee8; font-size: 16px; font-weight: 700; margin-bottom: 12px; }
.modal-field { margin-bottom: 10px; }
.field-label { color: #a09c93; font-size: 12px; margin-bottom: 4px; }
.field-input { height: 36px; background-color: #242220; border-radius: 8px; justify-content: center; padding-left: 10px; padding-right: 10px; }
.field-input:active { background-color: #332f2a; }
.field-input-txt { color: #e8e6e0; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.field-input-row { flex-direction: row; align-items: center; justify-content: space-between; }
.field-input-switch { color: #e0b04b; font-size: 12px; font-weight: 600; margin-left: 10px; }
.set-hint { color: #e0b04b; font-size: 11px; margin-top: 4px; }
.modal-btns { flex-direction: row; margin-top: 12px; }
.modal-btn { flex: 1; border-radius: 8px; height: 34px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn:active { opacity: 0.85; }
.modal-btn-primary { background-color: #d97757; }
.modal-btn-danger { background-color: #a8443f; }
.modal-btn-secondary { background-color: #383530; }
.modal-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.modal-danger-line { margin-top: 14px; align-items: center; }
.modal-danger-line:active { opacity: 0.7; }
.modal-danger-txt { color: #d6544d; font-size: 11px; }
</style>

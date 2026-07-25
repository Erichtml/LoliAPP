<template>
  <div class="app">
    <!-- 中间：聊天主区 -->
    <div class="chat-zone">
      <div class="chat-shell">
        <div class="side-toolbar">
          <div class="side-tool-btn side-tool-btn-history" @click="toggleHistoryPanel">
            <text class="side-tool-btn-t" style="color: #b388ff; font-weight: bold;">历</text>
          </div>
          <div class="side-tool-btn side-tool-btn-guide" @click="openGuideDrawer">
            <text class="side-tool-btn-t" style="color: #b388ff; font-weight: bold;">导</text>
          </div>
          <div class="side-tool-btn side-tool-btn-preset" @click="showPresetPanel = true">
            <text class="side-tool-btn-t" style="color: #00e676; font-weight: bold;">预</text>
          </div>
          <div class="side-tool-btn side-tool-btn-settings" @click="showSettings = true">
            <text class="side-tool-btn-t" style="color: #ffd54f; font-weight: bold;">设</text>
          </div>
          <div class="side-tool-btn side-tool-btn-new" @click="createNewChat()">
            <text class="side-tool-btn-t">+</text>
          </div>
          <div class="side-tool-btn side-tool-btn-search" @click="openSearch">
            <text class="side-tool-btn-t" style="color: #80d8ff; font-weight: bold;">搜</text>
          </div>
        </div>
        <div class="chat-content">
          <div class="chat-main">
            <scroller class="msg-scroll" ref="msgScroll">
              <div v-if="messages.length === 0" class="welcome">
                <text class="welcome-t1">千问助学</text>
                <text class="welcome-t2">拍照答题、梳理知识点，帮你更高效地学习。</text>
                <div class="quick-row">
                  <div class="quick-btn" @click="openGallery">
                    <text class="quick-t">拍照答题</text>
                  </div>
                  <div class="quick-btn" @click="startReview">
                    <text class="quick-t">带我复习</text>
                  </div>
                </div>
              </div>

              <div class="msg-list">
                <div v-for="(msg, mi) in messages" :key="getMessageNodeKey(msg, mi)"
                     :ref="'msgNode'+mi"
                     :class="['msg-row', msg.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
                    <div :class="['msg-bbl', msg.role === 'user' ? 'bbl-u' : 'bbl-a']"
                         @click="onMsgTap(mi)">
                    <div v-if="msg.reasoning" class="msg-think">
                      <template v-if="reasoningDisplayEnabled">
                        <text class="msg-think-label">思考</text>
                        <div class="msg-think-body">
                          <text class="msg-think-t">{{ getShortReasoning(msg.reasoning) }}</text>
                        </div>
                      </template>
                      <template v-else>
                        <div class="msg-think-body">
                          <text class="msg-think-summary">{{ getReasoningSummary(msg, mi) }}</text>
                        </div>
                      </template>
                    </div>
                    <div class="msg-content">
                      <template v-for="(block, bi) in getParsedMessageBlocks(msg)">
                        <div v-if="block.type === 'line'" :key="'bl'+bi"
                             :style="block.indent ? 'padding-left: ' + (block.indent * 16) + 'px;' : ''"
                             :class="['msg-line', 'msg-line-' + block.variant, block.role === 'user' ? 'msg-line-u' : 'msg-line-a']">
                          <text v-if="block.prefix"
                                :class="['msg-prefix', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ block.prefix }}</text>
              <template v-for="(seg, si) in block.segments">
                <text v-if="seg.type === 'text'"
                      :key="'sgt'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-text', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'bold'"
                      :key="'sgb'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-bold', 'msg-variant-' + block.variant]">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'bold_italic'"
                      :key="'sgbi'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-bold-italic', 'msg-variant-' + block.variant]">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'italic'"
                      :key="'sgi'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-italic', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'strike'"
                      :key="'sgs'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-strike', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'mark'"
                      :key="'sgm'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-mark', 'msg-variant-' + block.variant, block.role === 'user' ? 'msg-seg-mark-u' : 'msg-seg-mark-a']">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'link'"
                      :key="'sgl'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-link', 'msg-variant-' + block.variant]"
                      @click.stop="openLink(seg.url)">{{ seg.text }}</text>
                <text v-else-if="seg.type === 'code'"
                      :key="'sgc'+bi+'-'+si"
                      :class="['msg-seg', 'msg-seg-code', 'msg-variant-' + block.variant, block.role === 'user' ? 'msg-seg-code-u' : 'msg-seg-code-a']">{{ seg.text }}</text>
                <div v-else-if="seg.type === 'latex'"
                     :key="'sgx'+bi+'-'+si+'-'+getLatexRenderKey(seg.value, seg.display)"
                     :class="['msg-latex-wrap', seg.display === 'block' ? 'msg-latex-block' : 'msg-latex-inline']">
                  <latex class="msg-latex"
                         :key="getLatexRenderKey(seg.value, seg.display)"
                         :style="'font-size: ' + (seg.display === 'block' ? '24px' : '19.2px') + '; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                         :value="seg.value"></latex>
                </div>
                <image v-else-if="seg.type === 'image_url'"
                       :key="'sgiu'+bi+'-'+si"
                       class="msg-img"
                       :src="seg.url"></image>
              </template>
                        </div>
                        <div v-else-if="block.type === 'hr'" :key="'bh'+bi" class="msg-hr"></div>
                        <div v-else-if="block.type === 'code'" :key="'bc'+bi" class="msg-code-block">
                          <text :class="['msg-code-text', block.role === 'user' ? 'msg-code-text-u' : 'msg-code-text-a']">{{ block.text }}</text>
                        </div>
                        <div v-else-if="block.type === 'latex_block'" :key="'bx'+bi+'-'+getLatexRenderKey(block.value, 'block')" class="msg-latex-wrap msg-latex-block">
                          <latex class="msg-latex"
                                 :key="getLatexRenderKey(block.value, 'block')"
                                 :style="'font-size: 24px; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                                 :value="block.value"></latex>
                        </div>
                        <div v-else-if="block.type === 'mcq'" :key="'bmc'+bi" class="msg-mcq">
                          <text class="msg-mcq-q">{{ block.question }}</text>
                          <div class="msg-mcq-opts">
                            <div v-for="(opt, oi) in block.options" :key="'opt'+oi" class="msg-mcq-opt" @click="quickSend(opt.label + '. ' + opt.text)">
                              <div class="msg-mcq-opt-label-wrap">
                                <text class="msg-mcq-opt-label">{{ opt.label }}</text>
                              </div>
                              <text class="msg-mcq-opt-text">{{ opt.text }}</text>
                            </div>
                          </div>
                        </div>
                        <div v-else-if="block.type === 'suggest'" :key="'bsg'+bi" class="msg-suggests">
                          <div v-for="(sug, sui) in block.suggests" :key="'sug'+sui" class="msg-suggest-btn" @click="quickSend(sug)">
                            <text class="msg-suggest-t">{{ sug }}</text>
                          </div>
                        </div>
                        <div v-else-if="block.type === 'spacer'" :key="'bs'+bi" class="msg-block-spacer"></div>
                      </template>
                    </div>
                  </div>
                </div>

                <div v-if="isLoading && !streamHasContent" class="typing-row">
                  <text class="typing-t">{{ thinkingStatusText }}</text>
                </div>
              </div>
              <div ref="bottomAnchor" style="height: 120px;"></div>
            </scroller>
          </div>
          <!-- 输入栏 -->
          <div class="input-bar-wrap">
            <div class="img-preview-bar" v-if="pendingImages.length > 0">
              <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-preview-item">
                <image class="img-preview-thumb" :src="img"></image>
                <div class="img-preview-del" @click="removePendingImage(ii)">
                  <text class="img-preview-del-t">×</text>
                </div>
              </div>
            </div>
            <div class="model-bar">
              <div :class="['model-option', selectedModel === flashModel ? 'model-option-active' : '', isLoading ? 'model-option-loading' : '']"
                   @click="selectModel(flashModel)">
                <text :class="['model-option-t', selectedModel === flashModel ? 'model-option-t-active' : '']">千问 flash</text>
              </div>
              <div :class="['model-option', selectedModel === plusModel ? 'model-option-active' : '', isLoading ? 'model-option-loading' : '']"
                   @click="selectModel(plusModel)">
                <text :class="['model-option-t', selectedModel === plusModel ? 'model-option-t-active' : '']">千问 plus</text>
              </div>
              <div :class="['model-option', selectedModel === xiaoyaModel ? 'model-option-active' : '', isLoading ? 'model-option-loading' : '']"
                   @click="selectModel(xiaoyaModel)">
                <text :class="['model-option-t', selectedModel === xiaoyaModel ? 'model-option-t-active' : '']">小娅</text>
              </div>
            </div>
            <div class="input-bar">
              <div :class="['mic-btn', ttsAvailable === false ? 'mic-btn-disabled' : '']" @click="onMicClick">
                <text :class="['mic-btn-t', ttsAvailable === false ? 'mic-btn-t-disabled' : '']">🎙</text>
              </div>
              <div class="inp-field" @click="openKeyboard('input')">
                <text class="inp-ph" v-if="!inputText">{{ editingIndex !== null ? '正在修改提问...' : '输入你的问题或教材内容...' }}</text>
                <text class="inp-val" v-if="inputText">{{ inputText }}</text>
              </div>
              <div class="inp-btns">
                <div class="ibtn" @click="openGallery">
                  <text class="ibtn-t">图片</text>
                </div>
                <div class="ibtn" @click="clearInput" v-if="inputText || pendingImages.length > 0">
                  <text class="ibtn-t">清空</text>
                </div>
                <div class="ibtn" @click="regenerate" v-if="canRegenerate && !isLoading">
                  <text class="ibtn-t regen-t">重试</text>
                </div>
                <div class="ibtn" @click="stopStream" v-if="isLoading">
                  <text class="ibtn-t stop-t">打断</text>
                </div>
                <div :class="['send-btn', canSend ? 'send-on' : '']" @click="sendMessage">
                  <text :class="['send-t', canSend ? 'send-t-on' : '']">发送</text>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="ops-mask" v-if="historyExpanded || opsExpanded" @click="closePanels"></div>

    <!-- 左侧：历史悬浮卡片 -->
    <div :class="['history-panel', historyExpanded ? 'history-open' : 'history-closed']">
      <div class="history-header">
        <text class="history-title">历史记录</text>
        <div class="history-header-actions">
          <div class="hdr-btn hdr-btn-new hdr-btn-history-action" @click="createNewChat(); historyExpanded = false">
            <text class="hdr-btn-t">+</text>
          </div>
          <div class="ops-close" @click="historyExpanded = false">
            <text class="ops-close-t">×</text>
          </div>
        </div>
      </div>
      <scroller class="history-scroll">
        <div v-for="(chat, ci) in chatList" :key="'cl-'+chat.id"
             :class="['cl-item', isCurrentChat(chat) ? 'cl-active' : '']">
          <div class="cl-body" @click="switchChat(chat)">
            <div class="cl-row1">
              <text :class="['cl-name', isCurrentChat(chat) ? 'text-accent' : '']">{{ chat.name }}</text>
              <text class="cl-time">{{ fmtRelative(chat.lastTime) }}</text>
            </div>
            <text class="cl-preview">{{ chat.lastMsg || '...' }}</text>
          </div>
          <div class="cl-del" @click="deleteChat(chat)">
            <text class="cl-del-t" style="pointer-events: none;">×</text>
          </div>
        </div>
        <div v-if="chatList.length === 0" class="side-empty">
          <text class="side-empty-t">暂无时间线</text>
        </div>
      </scroller>
    </div>

    <!-- 右侧：消息引导抽屉 -->
    <div :class="['ops', opsExpanded ? 'ops-open' : 'ops-closed']">
      <div class="ops-header">
        <text class="ops-title">{{ selectedMsgIndex === null ? '消息引导' : '节点操作' }}</text>
        <div class="ops-close" @click="opsExpanded = false">
          <text class="ops-close-t">×</text>
        </div>
      </div>
      <scroller class="ops-scroll">
        <div class="ops-section" v-if="selectedMsgIndex === null">
          <text class="ops-sec-title">记忆锚点</text>
          <scroller class="nav-scroll">
            <div v-for="(msg, ni) in messages" :key="'nav-'+ni"
                 :class="['nav-item', selectedMsgIndex === ni ? 'nav-active' : '']"
                 @click="scrollToMsg(ni)">
              <div :class="['nav-dot', msg.role === 'user' ? 'nav-dot-u' : 'nav-dot-a']"></div>
              <text class="nav-text">{{ getDisplayText(msg).slice(0, 15) || '...' }}</text>
            </div>
          </scroller>
        </div>

        <div class="ops-section" v-if="selectedMsgIndex !== null && messages[selectedMsgIndex]">
          <text class="ops-sec-title">节点操作 #{{ selectedMsgIndex }}</text>
          <div class="ops-sel-preview">
            <text class="ops-sel-role">{{ messages[selectedMsgIndex].role === 'user' ? '你' : 'AI' }}</text>
            <text class="ops-sel-text">{{ getDisplayText(messages[selectedMsgIndex]).slice(0, 40) }}...</text>
          </div>
          <div class="ops-action-btns">
            <div class="ops-abtn" @click="copyMessage">
              <text class="ops-abtn-t">复制</text>
            </div>
            <div class="ops-abtn" @click="editMessage(selectedMsgIndex)">
              <text class="ops-abtn-t">编辑</text>
            </div>
            <div class="ops-abtn ops-abtn-red" @click="deleteMessage(selectedMsgIndex)">
              <text class="ops-abtn-t-red">抹除</text>
            </div>
          </div>
          <div class="ops-fork-btn" @click="saveAsPreset(selectedMsgIndex)">
            <text class="ops-fork-t">★ 截止到此消息保存为预设</text>
          </div>
          <div class="ops-fork-btn" @click="forkChatAtSelected">
            <text class="ops-fork-t">↳ 截到此处创建副本</text>
          </div>
          <div class="ops-cancel" @click="selectedMsgIndex = null">
            <text class="ops-cancel-t">取消选中</text>
          </div>
        </div>
        <div style="height: 66px;"></div>
      </scroller>

      <div class="ops-bottom">
        <div class="ops-bbtn" @click="scrollToBottom" v-if="selectedMsgIndex === null">
          <text class="ops-bbtn-t">跃迁至最新</text>
        </div>
      </div>
    </div>

    <!-- 预设选择悬浮卡片 -->
    <div class="modal-mask" v-if="showSettings">
      <div class="modal-card modal-card-settings">
        <text class="modal-title">设置</text>
        <scroller class="modal-body">
          <div class="settings-item" @click="openKeyboard('totalRetention')">
            <div class="settings-item-copy">
              <text class="settings-item-title">总消息保留数</text>
              <text class="settings-item-desc">-1 表示不限制</text>
            </div>
            <div class="settings-value-chip">
              <text class="settings-value-chip-t">{{ totalRetention }}</text>
            </div>
          </div>
          <div class="settings-item" @click="openKeyboard('cotRetention')">
            <div class="settings-item-copy">
              <text class="settings-item-title">思维链保持数</text>
              <text class="settings-item-desc">仅保留最近 n 条思维链</text>
            </div>
            <div class="settings-value-chip">
              <text class="settings-value-chip-t">{{ cotRetention }}</text>
            </div>
          </div>
          <div class="settings-item" @click="toggleReasoningDisplay">
            <div class="settings-item-copy">
              <text class="settings-item-title">显示思维链</text>
              <text class="settings-item-desc">{{ reasoningDisplayEnabled ? '已开启，显示当前思维链内容' : '已关闭，仅显示 Thinking 摘要' }}</text>
            </div>
            <div :class="['toggle', reasoningDisplayEnabled ? 'toggle-on' : 'toggle-off']">
              <div :class="['toggle-thumb', reasoningDisplayEnabled ? 'toggle-thumb-on' : '']"></div>
            </div>
          </div>

          <text class="settings-section-title">小娅服务</text>
          <div class="xiaoya-mode-control">
            <div :class="['xiaoya-mode-option', xiaoyaSettingsMode === 'managed' ? 'xiaoya-mode-option-active' : '']"
                 @click="selectXiaoyaServiceMode('managed')">
              <text :class="['xiaoya-mode-option-t', xiaoyaSettingsMode === 'managed' ? 'xiaoya-mode-option-t-active' : '']">托管服务</text>
            </div>
            <div :class="['xiaoya-mode-option', xiaoyaSettingsMode === 'custom' ? 'xiaoya-mode-option-active' : '']"
                 @click="selectXiaoyaServiceMode('custom')">
              <text :class="['xiaoya-mode-option-t', xiaoyaSettingsMode === 'custom' ? 'xiaoya-mode-option-t-active' : '']">自定义服务</text>
            </div>
          </div>

          <template v-if="xiaoyaSettingsMode === 'managed'">
            <div class="settings-item">
              <div class="settings-item-copy">
                <text class="settings-item-title">公共代理</text>
                <text class="settings-item-desc">{{ xiaoyaManagedRecoveryRequired ? xiaoyaManagedRecoveryMessage : (xiaoyaManagedRegistered ? '设备已注册，可查看额度' : '首次调用时自动注册设备') }}</text>
              </div>
              <div class="settings-value-chip">
                <text class="settings-value-chip-t">gpt-5.4</text>
              </div>
            </div>
            <div v-if="xiaoyaSettingsMode === 'managed' && xiaoyaManagedRecoveryRequired"
                 class="settings-item"
                 @click="openKeyboard('xiaoyaRecoveryCode')">
              <div class="settings-item-copy">
                <text class="settings-item-title">一次性恢复码</text>
                <text class="settings-item-desc">{{ xiaoyaRecoveryCodeMasked }}</text>
              </div>
            </div>
            <div v-if="xiaoyaSettingsMode === 'managed' && xiaoyaManagedRecoveryRequired" class="xiaoya-service-actions">
              <div :class="['xiaoya-action-btn', 'xiaoya-action-primary', (xiaoyaServiceBusy || !xiaoyaRecoveryCode) ? 'xiaoya-action-btn-disabled' : '']"
                   @click="recoverXiaoyaManagedService">
                <text class="xiaoya-action-btn-t xiaoya-action-primary-t">恢复设备</text>
              </div>
            </div>
          </template>

          <template v-else>
            <div class="settings-item" @click="openKeyboard('xiaoyaBaseUrl')">
              <div class="settings-item-copy">
                <text class="settings-item-title">HTTPS API Base</text>
                <text class="settings-item-desc">{{ xiaoyaDraftBaseUrl || xiaoyaCustomBaseUrl || '例如 https://example.com/v1' }}</text>
              </div>
            </div>
            <div class="settings-item" @click="openKeyboard('xiaoyaApiKey')">
              <div class="settings-item-copy">
                <text class="settings-item-title">API Key</text>
                <text class="settings-item-desc">仅加密保存在本机</text>
              </div>
              <div class="settings-value-chip">
                <text class="settings-value-chip-t">{{ xiaoyaDisplayedKey }}</text>
              </div>
            </div>
            <div class="settings-item" @click="openKeyboard('xiaoyaModel')">
              <div class="settings-item-copy">
                <text class="settings-item-title">模型名</text>
                <text class="settings-item-desc">OpenAI 兼容模型 ID</text>
              </div>
              <div class="settings-value-chip">
                <text class="settings-value-chip-t">{{ xiaoyaDraftModel || xiaoyaCustomModel }}</text>
              </div>
            </div>
            <text v-if="xiaoyaConfigError" class="xiaoya-service-error">配置读取失败：{{ xiaoyaConfigError }}</text>
          </template>

          <div class="xiaoya-service-actions">
            <div :class="['xiaoya-action-btn', xiaoyaServiceBusy ? 'xiaoya-action-btn-disabled' : '']" @click="testXiaoyaService">
              <text class="xiaoya-action-btn-t">{{ xiaoyaServiceBusy ? '测试中' : '测试' }}</text>
            </div>
            <div v-if="xiaoyaSettingsMode === 'custom'" :class="['xiaoya-action-btn', 'xiaoya-action-primary', xiaoyaServiceBusy ? 'xiaoya-action-btn-disabled' : '']" @click="saveXiaoyaCustomService">
              <text class="xiaoya-action-btn-t xiaoya-action-primary-t">保存并使用</text>
            </div>
            <div v-if="xiaoyaSettingsMode === 'custom' && xiaoyaCustomConfigured" class="xiaoya-action-btn xiaoya-action-danger" @click="clearXiaoyaCustomService">
              <text class="xiaoya-action-btn-t xiaoya-action-danger-t">清除</text>
            </div>
          </div>
          <text v-if="xiaoyaServiceStatus" class="xiaoya-service-status">{{ xiaoyaServiceStatus }}</text>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn" @click="closeAssistantSettings">
            <text class="modal-btn-t">完成</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 预设选择悬浮卡片 -->
    <div class="modal-mask" v-if="showPresetPanel">
      <div class="modal-card">
        <text class="modal-title">预设上下文</text>
        <scroller class="modal-body">
          <div :class="['mdl-item', currentPresetName === '' ? 'mdl-active' : '']"
               style="height: 40px;"
               @click="selectPreset('')">
            <text :class="['mdl-name', currentPresetName === '' ? 'text-accent' : '']">（空）</text>
          </div>
          <div v-for="(p, pi) in presets" :key="'pre-'+pi"
               :class="['mdl-item', currentPresetName === p.name ? 'mdl-active' : '']"
               style="height: 40px; flex-direction: row; align-items: center; justify-content: space-between;">
            <div style="flex: 1; height: 40px; justify-content: center;" @click="selectPreset(p.name)">
              <text :class="['mdl-name', currentPresetName === p.name ? 'text-accent' : '']">{{ p.name }}</text>
            </div>
            <div class="cl-del" @click="deletePreset(pi)">
              <text class="cl-del-t" style="pointer-events: none;">×</text>
            </div>
          </div>
          <div v-if="presets.length === 0" style="padding: 20px; align-items: center;">
            <text style="color: #4a4f65; font-size: 14.4px;">暂无预设，选中消息后可保存</text>
          </div>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn" @click="showPresetPanel = false">
            <text class="modal-btn-t">关闭</text>
          </div>
        </div>
      </div>
    </div>
  </div>
    <!--搜索工具面板 -->
    <div class="search-ov" v-if="showSearchPanel" @click.self="showSearchPanel = false">
      <div class="search-pn">
        <div class="search-hdr">
          <text class="search-hdr-t">网页搜索</text>
          <div class="search-close" @click="showSearchPanel = false">
            <text class="search-close-t">×</text>
          </div>
        </div>
        <div class="search-inp-row" @click="openSearchKeyboard">
          <text class="search-inp-ph" v-if="!searchQuery">点击输入搜索词...</text>
          <text class="search-inp-val" v-if="searchQuery">{{ searchQuery }}</text>
        </div>
        <div class="search-action-row">
          <div class="search-btn" @click="doSearch">
            <text class="search-btn-t">搜索</text>
          </div>
          <div class="search-inject-all-btn" v-if="searchResults.length > 0" @click="injectAllResults">
            <text class="search-inject-all-t">将全部结果注入对话</text>
          </div>
        </div>
        <div v-if="searchLoading" class="search-loading">
          <text class="search-loading-t">搜索中...</text>
        </div>
        <scroller class="search-list" v-if="searchResults.length > 0">
          <div v-for="(item, si) in searchResults" :key="'sr'+si" class="search-item">
            <text class="search-item-title">{{ item.title }}</text>
            <text class="search-item-snippet">{{ item.snippet || item.summary || '' }}</text>
            <div class="search-inject-btn" @click="injectResult(item)">
              <text class="search-inject-t">注入</text>
            </div>
          </div>
        </scroller>
      </div>
    </div>
</template>

<script>
import { openKeyboard, API_BASE_URL } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';
import {
  detectXiaoyaVoiceBridgeAvailable,
  maskXiaoyaApiKey,
  XIAOYA_CHANNEL_ID,
  XIAOYA_DEFAULT_MODEL,
  XIAOYA_MODE_CUSTOM,
  XIAOYA_MODE_MANAGED
} from '../../res/xiaoya.js';
import {
  aiAssisMixin,
  aiAssisEditMessage,
  aiAssisDeleteMessage,
  aiAssisSetSelectedModel,
  aiAssisSetXiaoyaServiceMode,
  aiAssisSaveXiaoyaCustomService,
  aiAssisClearXiaoyaCustomService,
  aiAssisTestXiaoyaCustomService,
  aiAssisGetXiaoyaQuota,
  aiAssisRecoverXiaoyaManagedService,
  aiAssisSetReasoningDisplayEnabled,
  aiAssisSetRetention,
  aiAssisSetCurrentPresetName,
  aiAssisSavePresetFromChat,
  aiAssisDeletePresetByIndex,
  aiAssisCreateChatWithMessages,
  aiAssisHasRunningTasks,
  aiAssisGetState,
  aiAssisGetRev,
  aiAssisGetChatRun
} from '../../res/other.js';

export default {
  mixins: [aiAssisMixin],
  onShow: function() {
    markDesktopActivity(this, 'apps_assis');
    this.consumeLaunchChatRequest();
  },
  onHide: function() {
    this.xiaoyaRecoveryCode = '';
    clearDesktopActivity(this, 'apps_assis');
  },
  onUnload: function() {
    this.xiaoyaRecoveryCode = '';
    clearDesktopActivity(this, 'apps_assis');
  },
  data: function() {
    return {
      storageKey: 'ai_assis_history',
      loginSessionKey: 'sys_login_session',
      fixedApiBase: 'https://stc.loliyc.com/v1',
      flashModel: 'qwen3.6-plus',
      plusModel: 'qwen3.7-plus',
      xiaoyaModel: XIAOYA_CHANNEL_ID,
      selectedModel: 'qwen3.6-plus',
      xiaoyaServiceMode: XIAOYA_MODE_MANAGED,
      xiaoyaSettingsMode: XIAOYA_MODE_MANAGED,
      xiaoyaCustomConfigured: false,
      xiaoyaCustomBaseUrl: '',
      xiaoyaCustomModel: XIAOYA_DEFAULT_MODEL,
      xiaoyaCustomApiKeyMasked: '',
      xiaoyaConfigError: '',
      xiaoyaDeviceId: '',
      xiaoyaManagedRegistered: false,
      xiaoyaManagedRecoveryRequired: false,
      xiaoyaManagedRecoveryMessage: '',
      xiaoyaRecoveryCode: '',
      xiaoyaDraftBaseUrl: '',
      xiaoyaDraftApiKey: '',
      xiaoyaDraftModel: XIAOYA_DEFAULT_MODEL,
      xiaoyaServiceBusy: false,
      xiaoyaServiceStatus: '',
      ttsAvailable: null,
      bridge: null,
      Fetch: null,
      fetchUpdateToken: null,
      Dbase: null,
      shell: null,

      inputText: '',
      pendingImages: [],
      isLoading: false,
      _galleryHandler: null,
      _lastGalleryClick: 0,
      saveTimer: null,
      messages: [],
      chatList: [],
      messageStore: {},
      currentChatId: '',
      chatCounter: 0,
      totalRetention: -1,
      cotRetention: -1,
      thinkingEnabled: false,
      presets: [],
      currentPresetName: '',
      apiBase: 'https://stc.loliyc.com/v1',
      apiKey: '',
      streamAssistantIndex: null,
      streamBuffer: '',
      streamStatus: 0,
      aiBoundState: null,
      historyExpanded: false,
      opsExpanded: false,
      editingIndex: null,
      selectedMsgIndex: null,
      pendingOpenChatId: '',
      showSettings: false,
      reasoningDisplayEnabled: true,
      reasoningSummaryNowSec: Math.floor(Date.now() / 1000),
      reasoningSummaryTimer: null,

      showPresetPanel: false,
      showSearchPanel: false,
      searchQuery: '',
      searchResults: [],
      searchLoading: false
    }
  },

  computed: {
    canSend: function() {
      var hasContent = this.inputText.trim().length > 0 || this.pendingImages.length > 0;
      return hasContent && !this.isLoading;
    },
    canRegenerate: function() {
      if (this.isLoading) return false;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') return true;
      }
      return false;
    },
    currentModelName: function() {
      if (this.pendingImages && this.pendingImages.length > 0) {
        return 'qwen-vl-plus';
      }
      return 'deepseek-thinking';
    },
    streamHasContent: function() {
      if (!this.isLoading) return false;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        var m = this.messages[i];
        if (!m || m.role !== 'assistant') continue;
        return !!((m.content && m.content.length > 0) || (m.reasoning && m.reasoning.length > 0));
      }
      return false;
    },
    thinkingStatusText: function() {
      return this.selectedModel === this.xiaoyaModel ? '小娅正在思考...' : '正在整理知识点...';
    },
    xiaoyaDisplayedKey: function() {
      if (this.xiaoyaDraftApiKey) return maskXiaoyaApiKey(this.xiaoyaDraftApiKey);
      return this.xiaoyaCustomApiKeyMasked || '未配置';
    },
    xiaoyaRecoveryCodeMasked: function() {
      return this.xiaoyaRecoveryCode ? maskXiaoyaApiKey(this.xiaoyaRecoveryCode) : '点击输入管理员生成的 10 分钟一次性恢复码';
    }
  },

  mounted: function() {
    var self = this;
    this.reasoningSummaryTimer = setInterval(function() {
      self.reasoningSummaryNowSec = Math.floor(Date.now() / 1000);
    }, 1000);
    setTimeout(function() { self.initBridge(); }, 600);
  },
  beforeDestroy: function() {
    clearDesktopActivity(this, 'apps_assis');
    if (this.reasoningSummaryTimer) {
      clearInterval(this.reasoningSummaryTimer);
      this.reasoningSummaryTimer = null;
    }
    if (this.aiAssisPullTimer) {
      clearTimeout(this.aiAssisPullTimer);
      this.aiAssisPullTimer = null;
    }
    if (this.fetchUpdateToken) {
      if (!aiAssisHasRunningTasks()) {
        releaseFetchUpdater(this.fetchUpdateToken);
        this.fetchUpdateToken = null;
      }
    }
  },

  methods: {
    getShortReasoning: function(reasoning) {
      if (!reasoning) return '';
      var text = String(reasoning).trim();
      if (!text) return '';
      var lines = text.split(/\n+/);
      var lastLine = '';
      for (var i = lines.length - 1; i >= 0; i--) {
        if (lines[i].trim()) {
          lastLine = lines[i].trim();
          break;
        }
      }
      if (!lastLine) return '';
      // 提取第一句
      var punctuationIndex = -1;
      var punctuations = ['。', '！', '？', '.', '!', '?'];
      for (var j = 0; j < lastLine.length; j++) {
        if (punctuations.indexOf(lastLine[j]) !== -1) {
          punctuationIndex = j;
          break;
        }
      }
      if (punctuationIndex !== -1) {
        return lastLine.substring(0, punctuationIndex + 1).trim();
      }
      return lastLine;
    },
    estimateReasoningTokens: function(reasoning) {
      var text = String(reasoning || '').replace(/\s+/g, '');
      if (!text) return 0;
      var cjkChars = (text.match(/[\u3400-\u9fff]/g) || []).length;
      var otherChars = text.length - cjkChars;
      return Math.max(1, Math.round(cjkChars + otherChars / 4));
    },
    formatThinkingTokens: function(count) {
      var num = Math.max(0, Number(count) || 0);
      if (num >= 1000) {
        var kilo = Math.round((num / 1000) * 10) / 10;
        return kilo + 'k tokens';
      }
      return num + ' tokens';
    },
    formatThinkingDuration: function(sec) {
      var total = Math.max(0, Math.floor(Number(sec) || 0));
      var h = Math.floor(total / 3600);
      var m = Math.floor((total % 3600) / 60);
      var s = total % 60;
      if (h > 0) return h + 'h ' + m + 'm ' + s + 's';
      if (m > 0) return m + 'm ' + s + 's';
      return s + 's';
    },
    getReasoningSummary: function(msg, index) {
      if (!msg || !msg.reasoning) return '';
      var run = aiAssisGetChatRun(this.currentChatId);
      var isStreamingCurrent = !!(run && run.running && index === this.messages.length - 1);
      var startAt = Number(msg._thinkingStartedAt || (isStreamingCurrent ? run.startedAt : 0) || 0);
      var endAt = Number(msg._thinkingEndedAt || 0);
      if (!endAt && isStreamingCurrent) endAt = this.reasoningSummaryNowSec;
      if (!endAt && startAt) endAt = startAt;
      var durationSec = startAt && endAt ? Math.max(0, endAt - startAt) : 0;
      var tokenText = this.formatThinkingTokens(this.estimateReasoningTokens(msg.reasoning));
      return 'Thinking · ' + this.formatThinkingDuration(durationSec) + ' · ' + tokenText;
    },

    // ========== 初始化 ==========
    initBridge: function() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var actualM = M.default ? M.default : M;
          this.bridge = actualM;
          if (actualM.Fetch || M.Fetch) {
            this.Fetch = actualM.Fetch || M.Fetch;
            this.fetchUpdateToken = acquireFetchUpdater(this.Fetch, 32);
          }
          if (actualM.Datas || M.Datas) { this.Dbase = actualM.Datas || M.Datas; }
          else if (actualM.Dbase || M.Dbase) { this.Dbase = actualM.Dbase || M.Dbase; }
          if (actualM.Shell || M.Shell) { this.shell = actualM.Shell || M.Shell; }
        }
      } catch (e) {}
      this.initAiAssis(M);
      this.consumeLaunchChatRequest();
    },

    readLaunchChatId: function() {
      var candidates = [];
      if (this.$page && this.$page.loadOptions) candidates.push(this.$page.loadOptions);
      if (this.$page && this.$page.newOptions) candidates.push(this.$page.newOptions);
      if (this.$route && this.$route.query) candidates.push(this.$route.query);
      if (typeof $falcon !== 'undefined' && $falcon.$app && $falcon.$app.launchOptions) candidates.push($falcon.$app.launchOptions);
      for (var i = 0; i < candidates.length; i++) {
        var opt = candidates[i] || {};
        var raw = opt.chatId || opt.aiChatId || opt.cid;
        if (raw !== undefined && raw !== null && String(raw).trim()) {
          return String(raw).trim();
        }
      }
      return '';
    },

    consumeLaunchChatRequest: function() {
      var chatId = this.readLaunchChatId();
      if (!chatId) return;
      this.pendingOpenChatId = chatId;
      this.tryOpenPendingChat();
    },

    tryOpenPendingChat: function() {
      var chatId = String(this.pendingOpenChatId || '');
      if (!chatId) return false;
      this.pendingOpenChatId = ''; // 防止无限循环
      if (!this.messageStore || !this.chatList) return false;
      if (!this.hasChatRecord(chatId) && !this.messageStore[chatId]) return false;
      if (String(this.currentChatId) !== chatId) {
        this.aiSwitchChat(chatId);
      } else {
        this.pullAiAssisState();
      }
      this.selectedMsgIndex = null;
      this.historyExpanded = false;
      this.opsExpanded = false;
      this.$nextTick(this.scrollToBottom);
      return true;
    },

    pullAiAssisState: function() {
      var s = aiAssisGetState();
      if (!s || typeof s !== 'object') return;
      this.aiAssisRev = aiAssisGetRev();

      if (this.aiBoundState !== s) {
        this.aiBoundState = s;
      }

      if (this.chatList !== s.chatList) this.chatList = Array.isArray(s.chatList) ? s.chatList : [];
      if (this.messageStore !== s.messageStore) this.messageStore = s.messageStore && typeof s.messageStore === 'object' ? s.messageStore : {};

      var nextChatId = String(s.currentChatId || '');
      this.currentChatId = nextChatId;
      this.chatCounter = typeof s.chatCounter === 'number' ? s.chatCounter : 0;
      this.totalRetention = typeof s.totalRetention === 'number' ? s.totalRetention : -1;
      this.cotRetention = typeof s.cotRetention === 'number' ? s.cotRetention : -1;
      this.thinkingEnabled = !!s.thinkingEnabled;
      this.selectedModel = typeof s.selectedModel === 'string' ? s.selectedModel : this.flashModel;
      this.xiaoyaServiceMode = s.xiaoyaServiceMode === XIAOYA_MODE_CUSTOM ? XIAOYA_MODE_CUSTOM : XIAOYA_MODE_MANAGED;
      if (!this.showSettings) this.xiaoyaSettingsMode = this.xiaoyaServiceMode;
      this.xiaoyaCustomConfigured = !!s.xiaoyaCustomConfigured;
      this.xiaoyaCustomBaseUrl = typeof s.xiaoyaCustomBaseUrl === 'string' ? s.xiaoyaCustomBaseUrl : '';
      this.xiaoyaCustomModel = typeof s.xiaoyaCustomModel === 'string' && s.xiaoyaCustomModel ? s.xiaoyaCustomModel : XIAOYA_DEFAULT_MODEL;
      this.xiaoyaCustomApiKeyMasked = typeof s.xiaoyaCustomApiKeyMasked === 'string' ? s.xiaoyaCustomApiKeyMasked : '';
      this.xiaoyaConfigError = typeof s.xiaoyaConfigError === 'string' ? s.xiaoyaConfigError : '';
      this.xiaoyaDeviceId = typeof s.xiaoyaDeviceId === 'string' ? s.xiaoyaDeviceId : '';
      this.xiaoyaManagedRegistered = !!s.xiaoyaManagedRegistered;
      this.xiaoyaManagedRecoveryRequired = !!s.xiaoyaManagedRecoveryRequired;
      this.xiaoyaManagedRecoveryMessage = typeof s.xiaoyaManagedRecoveryMessage === 'string' ? s.xiaoyaManagedRecoveryMessage : '';
      if (!this.showSettings || !this.xiaoyaDraftBaseUrl) this.xiaoyaDraftBaseUrl = this.xiaoyaCustomBaseUrl;
      if (!this.showSettings || !this.xiaoyaDraftModel) this.xiaoyaDraftModel = this.xiaoyaCustomModel;
      this.reasoningDisplayEnabled = s.reasoningDisplayEnabled !== false;
      if (this.presets !== s.presets) this.presets = Array.isArray(s.presets) ? s.presets : [];
      this.currentPresetName = typeof s.currentPresetName === 'string' ? s.currentPresetName : '';

      var nextMessages = nextChatId && this.messageStore[nextChatId] ? this.messageStore[nextChatId] : [];
      if (this.messages !== nextMessages) this.messages = nextMessages;

      var run = aiAssisGetChatRun(nextChatId);
      this.isLoading = !!(run && run.running);
      this.streamAssistantIndex = null;
      this.streamBuffer = '';
      this.streamStatus = 0;
      this.tryOpenPendingChat();
    },

    selectModel: function(model) {
      if (this.isLoading) return;
      if (!aiAssisSetSelectedModel(model)) return;
      this.pullAiAssisState();
    },
    showAssistantToast: function(message) {
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
          $falcon.toast(message);
          return;
        }
      } catch (e) {}
      try {
        var ui = this.bridge && this.bridge.UI;
        if (ui && typeof ui.Toast === 'function') ui.Toast(message);
        else if (ui && ui.Toast && typeof ui.Toast.show === 'function') ui.Toast.show(message);
      } catch (e2) {}
    },
    onMicClick: function() {
      var self = this;
      detectXiaoyaVoiceBridgeAvailable(this.bridge).then(function(available) {
        self.ttsAvailable = !!available;
        self.showAssistantToast('语音输入即将上线，请先用文字输入');
        self.openKeyboard('input');
      }).catch(function() {
        self.ttsAvailable = false;
        self.showAssistantToast('语音输入即将上线，请先用文字输入');
        self.openKeyboard('input');
      });
    },
    selectXiaoyaServiceMode: function(mode) {
      if (this.xiaoyaServiceBusy) return;
      this.xiaoyaSettingsMode = mode === XIAOYA_MODE_CUSTOM ? XIAOYA_MODE_CUSTOM : XIAOYA_MODE_MANAGED;
      if (this.xiaoyaSettingsMode !== XIAOYA_MODE_MANAGED) this.xiaoyaRecoveryCode = '';
      this.xiaoyaServiceStatus = '';
      if (this.xiaoyaSettingsMode === XIAOYA_MODE_CUSTOM && !this.xiaoyaCustomConfigured) return;
      if (aiAssisSetXiaoyaServiceMode(this.xiaoyaSettingsMode)) this.pullAiAssisState();
    },
    saveXiaoyaCustomService: function() {
      if (this.xiaoyaServiceBusy) return;
      try {
        aiAssisSaveXiaoyaCustomService({
          baseUrl: this.xiaoyaDraftBaseUrl || this.xiaoyaCustomBaseUrl,
          apiKey: this.xiaoyaDraftApiKey,
          model: this.xiaoyaDraftModel || this.xiaoyaCustomModel || XIAOYA_DEFAULT_MODEL
        });
        this.xiaoyaDraftApiKey = '';
        this.xiaoyaSettingsMode = XIAOYA_MODE_CUSTOM;
        this.xiaoyaServiceStatus = '已加密保存并切换到自定义服务';
        this.pullAiAssisState();
      } catch (error) {
        this.xiaoyaServiceStatus = '保存失败：' + String(error && error.message ? error.message : error);
      }
    },
    clearXiaoyaCustomService: function() {
      if (this.xiaoyaServiceBusy) return;
      aiAssisClearXiaoyaCustomService();
      this.xiaoyaDraftBaseUrl = '';
      this.xiaoyaDraftApiKey = '';
      this.xiaoyaDraftModel = XIAOYA_DEFAULT_MODEL;
      this.xiaoyaSettingsMode = XIAOYA_MODE_MANAGED;
      this.xiaoyaServiceStatus = '自定义配置已清除，已切回托管服务';
      this.pullAiAssisState();
    },
    closeAssistantSettings: function() {
      this.xiaoyaRecoveryCode = '';
      this.showSettings = false;
    },
    recoverXiaoyaManagedService: function() {
      if (this.xiaoyaServiceBusy || !this.xiaoyaRecoveryCode) return;
      var self = this;
      var recoveryCode = String(this.xiaoyaRecoveryCode || '').trim();
      this.xiaoyaServiceBusy = true;
      this.xiaoyaServiceStatus = '';
      var request;
      try {
        request = aiAssisRecoverXiaoyaManagedService(recoveryCode);
        recoveryCode = '';
      } catch (error) {
        recoveryCode = '';
        self.xiaoyaRecoveryCode = '';
        self.xiaoyaServiceBusy = false;
        self.xiaoyaServiceStatus = '恢复失败，恢复码可能已失效，请向管理员获取新码';
        return;
      }
      self.xiaoyaRecoveryCode = '';
      Promise.resolve(request).then(function() {
        self.xiaoyaServiceStatus = '设备恢复成功，可重新使用托管服务';
        self.pullAiAssisState();
      }).catch(function(error) {
        self.xiaoyaServiceStatus = '恢复失败，恢复码可能已失效，请向管理员获取新码';
      }).then(function() {
        self.xiaoyaServiceBusy = false;
      });
    },
    testXiaoyaService: function() {
      if (this.xiaoyaServiceBusy) return;
      var self = this;
      this.xiaoyaServiceBusy = true;
      this.xiaoyaServiceStatus = '';
      var request;
      try {
        request = this.xiaoyaSettingsMode === XIAOYA_MODE_CUSTOM
          ? aiAssisTestXiaoyaCustomService({
              baseUrl: this.xiaoyaDraftBaseUrl || this.xiaoyaCustomBaseUrl,
              apiKey: this.xiaoyaDraftApiKey,
              model: this.xiaoyaDraftModel || this.xiaoyaCustomModel || XIAOYA_DEFAULT_MODEL
            })
          : aiAssisGetXiaoyaQuota();
      } catch (error) {
        this.xiaoyaServiceBusy = false;
        this.xiaoyaServiceStatus = '测试失败：' + String(error && error.message ? error.message : error);
        return;
      }
      Promise.resolve(request).then(function(result) {
        if (self.xiaoyaSettingsMode === XIAOYA_MODE_CUSTOM) {
          self.xiaoyaServiceStatus = result && result.modelFound === false ? '连接成功，但模型列表中未找到该模型' : '连接成功';
        } else {
          var remaining = result && result.remaining;
          self.xiaoyaServiceStatus = remaining && remaining.day !== undefined ? ('托管服务可用，今日剩余 ' + remaining.day + ' 次') : '托管服务可用';
        }
        self.pullAiAssisState();
      }).catch(function(error) {
        self.xiaoyaServiceStatus = '测试失败：' + String(error && error.message ? error.message : error);
      }).then(function() {
        self.xiaoyaServiceBusy = false;
      });
    },
    toggleReasoningDisplay: function() {
      aiAssisSetReasoningDisplayEnabled(!this.reasoningDisplayEnabled);
      this.pullAiAssisState();
    },

    openGuideDrawer: function() {
      var self = this;
      this.historyExpanded = false;
      this.opsExpanded = true;
      if (this.selectedMsgIndex === null) {
        this.$nextTick(function() { self.scrollToBottom(); });
      }
    },

    toggleHistoryPanel: function() {
      this.historyExpanded = !this.historyExpanded;
      if (this.historyExpanded) {
        this.opsExpanded = false;
        this.selectedMsgIndex = null;
      }
    },

    closePanels: function() {
      this.historyExpanded = false;
      this.opsExpanded = false;
    },

    hasChatRecord: function(id) {
      var sid = String(id || '');
      if (!sid) return false;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) return true;
      }
      return false;
    },

    discardEmptyDraft: function(id) {
      var sid = String(id || '');
      if (!sid || this.hasChatRecord(sid)) return;
      if (this.messageStore && Array.isArray(this.messageStore[sid]) && this.messageStore[sid].length === 0) {
        delete this.messageStore[sid];
      }
    },

    // ========== 键盘与图库 (带模式隔离的安全软键盘) ==========
    openKeyboard: async function(mode) {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;

      var initText = '';
      if (mode === 'edit' && self.editingIndex !== null) {
        initText = self.getDisplayText(self.messages[self.editingIndex]);
      } else if (mode === 'totalRetention') {
        initText = String(self.totalRetention);
      } else if (mode === 'cotRetention') {
        initText = String(self.cotRetention);
      } else if (mode === 'presetName') {
        initText = '新预设';
      } else if (mode === 'xiaoyaBaseUrl') {
        initText = self.xiaoyaDraftBaseUrl || self.xiaoyaCustomBaseUrl;
      } else if (mode === 'xiaoyaApiKey') {
        initText = '';
      } else if (mode === 'xiaoyaRecoveryCode') {
        initText = '';
      } else if (mode === 'xiaoyaModel') {
        initText = self.xiaoyaDraftModel || self.xiaoyaCustomModel || XIAOYA_DEFAULT_MODEL;
      } else {
        mode = 'input';
        initText = self.inputText;
      }

      var input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'edit') {
        self.applyEdit(input);
      } else if (mode === 'presetName') {
        self.applyPresetSave(input);
      } else if (mode === 'totalRetention') {
        var val = parseInt(input.trim());
        if (!isNaN(val)) {
          aiAssisSetRetention(val, self.cotRetention);
          self.pullAiAssisState();
        }
      } else if (mode === 'cotRetention') {
        var val2 = parseInt(input.trim());
        if (!isNaN(val2)) {
          aiAssisSetRetention(self.totalRetention, val2);
          self.pullAiAssisState();
        }
      } else if (mode === 'xiaoyaBaseUrl') {
        self.xiaoyaDraftBaseUrl = String(input || '').trim();
        self.xiaoyaServiceStatus = '';
      } else if (mode === 'xiaoyaApiKey') {
        self.xiaoyaDraftApiKey = String(input || '').trim();
        self.xiaoyaServiceStatus = '';
      } else if (mode === 'xiaoyaRecoveryCode') {
        self.xiaoyaRecoveryCode = String(input || '').trim();
        self.xiaoyaServiceStatus = '';
      } else if (mode === 'xiaoyaModel') {
        self.xiaoyaDraftModel = String(input || '').trim() || XIAOYA_DEFAULT_MODEL;
        self.xiaoyaServiceStatus = '';
      } else {
        self.inputText = input;
      }
    },

    openGallery: function() {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;
      if (typeof $falcon === 'undefined') return;
      
      var now = Date.now();
      if (this._lastGalleryClick && (now - this._lastGalleryClick < 1000)) return;
      this._lastGalleryClick = now;

      try {
        if (this._galleryHandler) {
          try { $falcon.off('tools_gallery', this._galleryHandler); } catch(e){}
        }
        this._galleryHandler = function(e) {
          try { $falcon.off('tools_gallery', self._galleryHandler); } catch(e){}
          self._galleryHandler = null;
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          if (!p) return;
          self.uploadImageToPending(p);
        };
        $falcon.on('tools_gallery', this._galleryHandler);
        $falcon.navTo('tools_gallery', { from: 'apps_assis' });
      } catch(e) {
      }
    },

    uploadImageToPending: function(localPath) {
      var self = this;
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;

      // 路径查重，避免重复添加
      var fullPath = 'file://' + path;
      for (var i = 0; i < self.pendingImages.length; i++) {
        if (self.pendingImages[i] === fullPath || self.pendingImages[i].indexOf(path) > -1) {
          return;
        }
      }

      if (this.shell && this.shell.exec) {
        try {
          var cmd = 'base64 -w 0 "' + path + '"';
          var r = this.shell.exec(cmd);
          var base64Data = '';
          if (r && typeof r === 'object' && typeof r.output === 'string') {
            base64Data = r.output.trim();
          } else if (r && typeof r === 'string') {
            base64Data = r.trim();
          }
          if (base64Data && base64Data.length > 0) {
            var ext = path.split('.').pop().toLowerCase();
            var mime = 'image/jpeg';
            if (ext === 'png') mime = 'image/png';
            else if (ext === 'gif') mime = 'image/gif';
            else if (ext === 'webp') mime = 'image/webp';
            var base64Url = 'data:' + mime + ';base64,' + base64Data;
            self.pendingImages.push(base64Url);
            return;
          }
        } catch(e) {}
      }
      self.pendingImages.push('file://' + path);
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },

    // ========== 娑堟伅鎿嶄綔 ==========
    onMsgTap: function(index) {
      this.selectedMsgIndex = (this.selectedMsgIndex === index) ? null : index;
      if (this.selectedMsgIndex !== null) {
        this.historyExpanded = false;
        this.opsExpanded = true;
      }
    },

    copyMessage: function() {
      if (this.selectedMsgIndex === null || !this.messages[this.selectedMsgIndex]) return;
      var text = this.getDisplayText(this.messages[this.selectedMsgIndex]);
      try {
        if (this.Dbase) {
          var arr = [];
          var r = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
          var idx = arr.indexOf(text);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(text);
          if (arr.length > 50) arr = arr.slice(0, 50);
          this.Dbase.write('tools_clipboard_history', arr);
        }
      } catch(e) {}
      this.selectedMsgIndex = null;
    },

    editMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.editingIndex = index;
      this.selectedMsgIndex = null;
      this.openKeyboard('edit'); // 传入 edit 模式，不再污染 inputText
    },

    applyEdit: function(newContent) {
      if (this.editingIndex === null) return;
      if (!newContent || !newContent.trim()) {
        this.editingIndex = null;
        return;
      }
      var index = this.editingIndex;
      aiAssisEditMessage(this.currentChatId, index, newContent.trim());
      this.editingIndex = null;
      this.pullAiAssisState();
    },

    deleteMessage: function(index) {
      if (this.isLoading) return;
      aiAssisDeleteMessage(this.currentChatId, index);
      this.selectedMsgIndex = null;
      this.pullAiAssisState();
    },

    // ========== 截到此处创建副本 ==========
    forkChatAtSelected: function() {
      if (this.selectedMsgIndex === null) return;
      var cutIndex = this.selectedMsgIndex;

      var forkedMessages = [];
      for (var i = 0; i <= cutIndex; i++) {
        var original = this.messages[i];
        if (!original) continue;
        var contentCopy;
        var reasoningCopy = '';
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        if (typeof original.reasoning === 'string') reasoningCopy = original.reasoning;
        forkedMessages.push({ role: original.role, content: contentCopy, reasoning: reasoningCopy });
      }
      if (forkedMessages.length === 0) return;

      var forkName = '分支';
      for (var j = 0; j < forkedMessages.length; j++) {
        if (forkedMessages[j].role === 'user') {
          var t = this.getDisplayText(forkedMessages[j]);
          if (t.length > 12) t = t.slice(0, 12) + '...';
          if (t) forkName = '↳ ' + t;
          break;
        }
      }

      aiAssisCreateChatWithMessages(forkedMessages, forkName, true);
      this.pullAiAssisState();
      this.selectedMsgIndex = null;
      this.pendingImages = [];

      this.scrollToBottom();
    },

    saveAsPreset: function(index) {
      if (index === null || !this.messages[index]) return;
      this.editingIndex = index;
      this.openKeyboard('presetName');
    },

    applyPresetSave: function(name) {
      if (!name || !name.trim()) return;
      var index = this.editingIndex;
      if (index === null || !this.messages[index]) return;
      aiAssisSavePresetFromChat(this.currentChatId, index, name.trim());
      this.editingIndex = null;
      this.selectedMsgIndex = null;
      this.opsExpanded = false;
      this.pullAiAssisState();
    },

    deletePreset: function(index) {
      if (typeof index !== 'number' || !this.presets[index]) return;
      aiAssisDeletePresetByIndex(index);
      this.pullAiAssisState();
    },
    
    selectPreset: function(name) {
      aiAssisSetCurrentPresetName(typeof name === 'string' ? name : '');
      this.showPresetPanel = false;
      this.pullAiAssisState();
    },

    // ========== 对话管理 ==========
    createNewChat: function(skipHistoryInsert) {
      if (typeof skipHistoryInsert === 'undefined') skipHistoryInsert = true;
      this.aiCreateNewChat(skipHistoryInsert);
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.editingIndex = null;
      this.historyExpanded = false;
      this.opsExpanded = false;
    },

    switchChat: function(chat) {
      if (!chat) return;
      this.aiSwitchChat(String(chat.id));
      this.selectedMsgIndex = null;
      this.pendingImages = [];
      this.historyExpanded = false;
      this.opsExpanded = false;
    },

    deleteChat: function(chat) {
      if (!chat) return;
      this.aiDeleteChat(String(chat.id));
      this.selectedMsgIndex = null;
    },

    isCurrentChat: function(chat) {
      return chat && String(chat.id) === String(this.currentChatId);
    },

    touchChat: function(id, lastMsg) {
      var sid = String(id);
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { found = i; break; }
      }
      var time = Math.floor(Date.now() / 1000);
      if (found >= 0) {
        var c = this.chatList[found];
        if (lastMsg) c.lastMsg = String(lastMsg).slice(0, 30);
        c.lastTime = time;
        if (found > 0) { this.chatList.splice(found, 1); this.chatList.unshift(c); }
      } else {
        this.chatList.unshift({ id: sid, name: '对话', lastMsg: (lastMsg || '').slice(0, 30), lastTime: time });
      }
      this.chatList = this.chatList.slice();
      this.scheduleSave();
    },

    maybeRenameChat: function(text) {
      var sid = String(this.currentChatId);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) {
          var name = this.chatList[i].name || '';
          if (name.indexOf('对话') === 0 || name.indexOf('新对话') === 0) {
            var t = (text || '').trim();
            if (t.length > 14) t = t.slice(0, 14) + '...';
            if (t.length > 0) this.chatList[i].name = t;
          }
          break;
        }
      }
    },

    // ========== 输入与发送 ==========
    clearInput: function() {
      this.inputText = '';
      this.pendingImages = [];
      this.editingIndex = null;
    },

    startReview: async function() {
      if (this.isLoading && this.editingIndex === null) return;
      var reviewPrompt = '现在帮我梳理知识点，以问答形式带我复习，我的教材：';
      var input = await openKeyboard(reviewPrompt);
      if (input === null) return;
      this.inputText = input;
    },

    quickSend: function(q) {
      this.inputText = q;
      this.sendMessage();
    },

    readLoginSession: function() {
      if (!this.Dbase) return null;
      try {
        var session = this.Dbase.read(this.loginSessionKey);
        if (session && typeof session === 'object') return session;
      } catch (e) {}
      return null;
    },

    syncApiAuth: function() {
      this.apiBase = this.fixedApiBase;
      var session = this.readLoginSession();
      var cookie = session && session.cookie ? String(session.cookie).trim() : '';
      this.apiKey = cookie;
      return !!cookie;
    },

    buildAuthHeaders: function() {
      return {
        "Authorization": "Bearer " + this.apiKey
      };
    },

    appendLoginRequiredMessage: function() {
      this.messages.push({ role: 'assistant', content: '【系统提示】请先在设置中登录砂糖账号。' });
      this.messageStore[this.currentChatId] = this.messages;
      this.scheduleSave();
      this.scrollToBottom();
    },

    buildAssistantMessage: function(content, reasoning) {
      return {
        role: 'assistant',
        content: content || '',
        reasoning: reasoning || ''
      };
    },

    getActiveModel: function() {
      if (this.pendingImages && this.pendingImages.length > 0) {
        return 'qwen-vl-plus';
      }
      return 'deepseek-thinking';
    },

    normalizeReasoningText: function(value) {
      if (value === undefined || value === null) return '';
      if (typeof value === 'string') return value;
      if (Array.isArray(value)) {
        var texts = [];
        for (var i = 0; i < value.length; i++) {
          var item = value[i];
          if (typeof item === 'string') texts.push(item);
          else if (item && typeof item.text === 'string') texts.push(item.text);
          else if (item && item.type === 'text' && typeof item.content === 'string') texts.push(item.content);
        }
        return texts.join('');
      }
      if (value && typeof value.text === 'string') return value.text;
      return String(value);
    },

    extractReasoningDelta: function(delta) {
      if (!delta) return '';
      if (typeof delta.reasoning_content === 'string') return delta.reasoning_content;
      if (Array.isArray(delta.reasoning_content)) return this.normalizeReasoningText(delta.reasoning_content);
      if (typeof delta.reasoning === 'string') return delta.reasoning;
      if (Array.isArray(delta.reasoning)) return this.normalizeReasoningText(delta.reasoning);
      if (delta.reasoning && typeof delta.reasoning.text === 'string') return delta.reasoning.text;
      if (Array.isArray(delta.content)) {
        var texts = [];
        for (var i = 0; i < delta.content.length; i++) {
          var item = delta.content[i];
          if (item && (item.type === 'reasoning' || item.type === 'reasoning_content')) {
            texts.push(this.normalizeReasoningText(item.text || item.content || item));
          }
        }
        return texts.join('');
      }
      return '';
    },

    appendReasoningText: function(text) {
      var idx = this.streamAssistantIndex;
      if (idx === null || !this.messages[idx] || !text) return;
      if (!this.messages[idx].reasoning) this.messages[idx].reasoning = '';
      this.messages[idx].reasoning += text;
      this.scheduleSave();
      this.scrollToBottom();
    },

    buildUserContent: function(text, images) {
      var hasText = text && text.trim().length > 0;
      var hasImages = images && images.length > 0;
      if (hasText && !hasImages) return text.trim();
      var parts = [];
      if (hasText) parts.push({ type: 'text', text: text.trim() });
      if (hasImages) {
        for (var i = 0; i < images.length; i++) {
          parts.push({ type: 'image_url', image_url: { url: images[i] } });
        }
      }
      if (!hasText && hasImages) parts.unshift({ type: 'text', text: '如图' });
      return parts;
    },

    sendMessage: function() {
      if (!this.canSend) return;
      var self = this;

      if (self.selectedModel === self.xiaoyaModel && self.pendingImages.length > 0) {
        self.showAssistantToast('小娅当前仅支持文字，请切换千问模型后发送图片');
        return;
      }

      var text = self.inputText.trim();
      var images = self.pendingImages.slice();
      if (!self.aiSendMessage(self.currentChatId, text, images)) {
        self.showAssistantToast('当前请求未启动，请检查小娅服务配置或稍后重试');
        return;
      }
      self.inputText = '';
      self.pendingImages = [];
      self.pullAiAssisState();
      self.scrollToBottom();
    },

    regenerate: function() {
      if (!this.canRegenerate) return;
      this.aiRegenerate(this.currentChatId);
      this.pullAiAssisState();
      this.scrollToBottom();
    },

    stopStream: function() {
      this.aiStopChat(this.currentChatId);
      this.pullAiAssisState();
    },

    // ========== 滚动 ==========
    scrollToMsg: function(index) {
      this.selectedMsgIndex = index;
      this.historyExpanded = false;
      this.opsExpanded = true;
      var self = this;
      var run = function() {
        try {
          var refs = self.$refs['msgNode' + index];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (el) {
            self.$page.$dom.scrollToElement(el, { offset: -10 });
          }
        } catch(e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 30); });
      } else {
        setTimeout(run, 60);
      }
    },

    scrollToBottom: function() {
      var self = this;
      var run = function() {
        try {
          var anchor = self.$refs.bottomAnchor;
          if (anchor) {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch(e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 50); });
      } else {
        setTimeout(run, 80);
      }
    },

    // ========== 工具方法 ==========
    fmtRelative: function(ts) {
      if (!ts) return '';
      var now = Math.floor(Date.now() / 1000);
      var d = now - ts;
      if (d < 60) return '刚刚';
      if (d < 3600) return Math.floor(d / 60) + '分钟前';
      if (d < 86400) return Math.floor(d / 3600) + '小时前';
      var dt = new Date(ts * 1000);
      return (dt.getMonth() + 1) + '/' + dt.getDate();
    },

    getContentLen: function(msg) {
      if (!msg) return 0;
      var total = 0;
      if (msg.content) {
        if (typeof msg.content === 'string') total += msg.content.length;
        else total += JSON.stringify(msg.content).length;
      }
      if (msg.reasoning) total += String(msg.reasoning).length;
      return total;
    },

    getDisplayText: function(msg) {
      if (!msg) return '';
      var c = msg.content;
      if (!c) return msg.reasoning || '';
      if (typeof c === 'string') return c;
      if (Array.isArray(c)) {
        var texts = [];
        for (var i = 0; i < c.length; i++) {
          if (c[i] && c[i].type === 'text' && c[i].text) {
            texts.push(c[i].text);
          } else if (c[i] && c[i].type === 'image_url') {
            texts.push('[图片]');
          }
        }
        return texts.join(' ');
      }
      return String(c);
    },

    parseMessageContent: function(msg) {
      if (!msg) return [{ type: 'line', variant: 'paragraph', role: 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      // 允许用户消息也渲染 Markdown 和 LaTeX
      return this.parseContent(msg.content, true, msg.role || 'assistant');
    },

    getMessageNodeKey: function(msg, index) {
      if (msg && msg._id) return String(msg._id);
      return 'm-' + String(index);
    },

    getParsedMessageBlocks: function(msg) {
      if (!msg) {
        return [{ type: 'line', variant: 'paragraph', role: 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      }
      var role = msg.role || 'assistant';
      if (
        msg.__parsedBlocks &&
        msg.__parsedContentRef === msg.content &&
        msg.__parsedReasoningRef === msg.reasoning &&
        msg.__parsedRole === role
      ) {
        return msg.__parsedBlocks;
      }
      var blocks = this.parseContent(msg.content, true, role);
      msg.__parsedBlocks = blocks;
      msg.__parsedContentRef = msg.content;
      msg.__parsedReasoningRef = msg.reasoning;
      msg.__parsedRole = role;
      return blocks;
    },

    isLikelyLatex: function(text) {
      var source = String(text || '').trim();
      return !!source && /\\[a-zA-Z]+|[_^{}]|=|\+|-|\*|\/|<|>/.test(source);
    },

    isSimpleInlineMath: function(text) {
      var s = String(text || '').trim();
      if (!s) return false;
      if (/^[0-9]$/.test(s)) return true;
      if (/^[a-zA-Z]$/.test(s)) return true;
      if (/^[a-zA-Z]{2,3}$/.test(s)) return true;
      return false;
    },

    getLatexRenderKey: function(value, display) {
      return String(display || 'inline') + ':' + String(value || '');
    },

    parseMarkdownTextSegments: function(text) {
      var source = String(text || '');
      var parts = [];
      // 简化正则，优先匹配加粗**和*，避免复杂嵌套导致的截断问题
      var regex = /\*\*([^\n]+?)\*\*|\*([^\n]+?)\*/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          parts.push({ type: 'text', text: source.slice(lastIndex, match.index) });
        }
        if (match[1]) {
          parts.push({ type: 'bold', text: match[1] });
        } else if (match[2]) {
          parts.push({ type: 'italic', text: match[2] });
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        parts.push({ type: 'text', text: source.slice(lastIndex) });
      }
      if (parts.length === 0) parts.push({ type: 'text', text: source });
      return parts;
    },

    isBareLatexCandidate: function(text) {
      var source = String(text || '').trim();
      if (!source || source.length > 120) return false;
      if (/[\u3400-\u9fff]/.test(source)) return false;
      if (/https?:\/\//i.test(source)) return false;
      if (/^[\[{][\s\S]*[\]}]$/.test(source) && !/\\[a-zA-Z]+|[_^]|[=+\-*\/<>]/.test(source)) return false;

      var hasCommand = /\\[a-zA-Z]+/.test(source);
      var hasScript = /[_^]/.test(source);
      var hasMathOp = /\d\s*[=+\-*\/<>]\s*\d|[A-Za-z]\s*[=+\-*\/<>]\s*[A-Za-z0-9\\]/.test(source);
      var hasBraceGroup = /\{[^{}]+\}/.test(source);
      var plainWords = source.replace(/\\[a-zA-Z]+/g, ' ').match(/[A-Za-z]{2,}/g) || [];

      if (plainWords.length > 6 && !hasCommand && !hasScript && !hasMathOp) return false;
      if (hasCommand) return true;
      if (hasScript) return true;
      if (hasMathOp) return true;
      if (hasBraceGroup && (hasCommand || hasScript || hasMathOp)) return true;
      return false;
    },

    parseInlineSegments: function(text, enableLatex) {
      var source = String(text || '');
      var parts = [];
      // 简化行内正则，先提取最基本的结构
      var regex = /\\\(([\s\S]+?)\\\)|\$([^\$\n]+?)\$|\[([^\]]+)\]\(([^)]+)\)|`([^`\n]+?)`/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          parts = parts.concat(this.parseMarkdownTextSegments(source.slice(lastIndex, match.index)));
        }
        if (match[1]) {
          if (enableLatex) parts.push({ type: 'latex', value: match[1].trim(), display: 'inline' });
          else parts.push({ type: 'text', text: '\\(' + match[1] + '\\)' });
        } else if (match[2]) {
          var inner = match[2].trim();
          if (enableLatex && (this.isLikelyLatex(inner) || this.isSimpleInlineMath(inner))) parts.push({ type: 'latex', value: inner, display: 'inline' });
          else parts.push({ type: 'text', text: '$' + match[2] + '$' });
        } else if (match[3] && match[4]) {
          parts.push({ type: 'link', text: match[3], url: match[4] });
        } else if (match[5]) {
          parts.push({ type: 'code', text: match[5] });
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        parts = parts.concat(this.parseMarkdownTextSegments(source.slice(lastIndex)));
      }
      if (parts.length === 0) parts.push({ type: 'text', text: source });
      return parts;
    },

    buildLineBlock: function(role, variant, text, prefix, enableLatex, indent) {
      var segments = [];
      var source = String(text || '');
      var trimmedSource = source.trim();
      var blockLatex = trimmedSource.match(/^\$\$([\s\S]+)\$\$$|^\\\[([\s\S]+)\\\]$/);
      if (enableLatex && blockLatex) {
        var formula = (blockLatex[1] || blockLatex[2] || '').trim();
        if (formula) segments.push({ type: 'latex', value: formula, display: 'block' });
      } else if (enableLatex && this.isBareLatexCandidate(trimmedSource)) {
        segments.push({ type: 'latex', value: trimmedSource, display: 'inline' });
      } else {
        segments = this.parseInlineSegments(source, enableLatex);
      }
      return {
        type: 'line',
        role: role,
        variant: variant || 'paragraph',
        prefix: prefix || '',
        segments: segments,
        indent: indent || 0
      };
    },

    appendMarkdownBlocks: function(blocks, text, enableLatex, role) {
      var source = String(text || '').replace(/\r\n/g, '\n');
      var lines = source.split('\n');
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var trimmed = line.trim();
        if (!trimmed) {
          if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'spacer') blocks.push({ type: 'spacer' });
          continue;
        }

        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
          blocks.push({ type: 'hr', role: role });
          continue;
        }

        var headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
        if (headingMatch) {
          var level = headingMatch[1].length;
          if (level > 6) level = 6;
          blocks.push(this.buildLineBlock(role, 'heading' + level, headingMatch[2], '', enableLatex));
          continue;
        }

        var quoteMatch = line.match(/^(\s*)(>+)\s?(.*)$/);
        if (quoteMatch) {
          var quoteIndent = Math.floor((quoteMatch[1] || '').length / 2) + Math.max(0, quoteMatch[2].length - 1) * 2;
          blocks.push(this.buildLineBlock(role, 'quote', quoteMatch[3], '', enableLatex, quoteIndent));
          continue;
        }

        var unorderedMatch = line.match(/^(\s*)[-*]\s+(.+)$/);
        if (unorderedMatch) {
          var indent1 = Math.floor(unorderedMatch[1].length / 2);
          blocks.push(this.buildLineBlock(role, 'list', unorderedMatch[2], '• ', enableLatex, indent1));
          continue;
        }

        var orderedMatch = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
        if (orderedMatch) {
          var indent2 = Math.floor(orderedMatch[1].length / 2);
          blocks.push(this.buildLineBlock(role, 'list', orderedMatch[3], orderedMatch[2] + '. ', enableLatex, indent2));
          continue;
        }

        blocks.push(this.buildLineBlock(role, 'paragraph', line, '', enableLatex));
      }
    },

    appendParsedBlocks: function(blocks, text, enableLatex, role) {
      var source = String(text || '');
      var regex = /```([a-zA-Z0-9_\-\+]+)?\n?([\s\S]*?)```|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\[MCQ\]([\s\S]*?)\[\/MCQ\]|\[SUGGEST\]([\s\S]*?)\[\/SUGGEST\]/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          this.appendMarkdownBlocks(blocks, source.slice(lastIndex, match.index), enableLatex, role);
        }
        if (match[2] !== undefined) {
          blocks.push({ type: 'code', role: role, text: match[2] || '' });
        } else if (match[3] !== undefined && enableLatex) {
          blocks.push({ type: 'latex_block', role: role, value: match[3].trim() });
        } else if (match[4] !== undefined && enableLatex) {
          blocks.push({ type: 'latex_block', role: role, value: match[4].trim() });
        } else if (match[5] !== undefined) {
          var mcqText = match[5].trim();
          var mcqLines = mcqText.split('\n');
          var question = [];
          var options = [];
          for(var i=0; i<mcqLines.length; i++) {
            var line = mcqLines[i].trim();
            if (!line) continue;
            // 匹配 "A. " 或 "A、" 
            var optMatch = line.match(/^([A-Z])[\.\、]\s*(.+)$/);
            if (optMatch) {
              options.push({ label: optMatch[1], text: optMatch[2] });
            } else {
              question.push(line);
            }
          }
          blocks.push({ type: 'mcq', role: role, question: question.join('\n'), options: options });
        } else if (match[6] !== undefined) {
          var suggestText = match[6].trim();
          var suggestLines = suggestText.split('\n');
          var suggests = [];
          for(var j=0; j<suggestLines.length; j++) {
            var sline = suggestLines[j].trim();
            if (!sline) continue;
            var sugMatch = sline.match(/^[-*]\s*(.+)$/);
            if (sugMatch) {
              suggests.push(sugMatch[1]);
            } else {
              suggests.push(sline);
            }
          }
          blocks.push({ type: 'suggest', role: role, suggests: suggests });
        } else {
          this.appendMarkdownBlocks(blocks, match[0], enableLatex, role);
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        this.appendMarkdownBlocks(blocks, source.slice(lastIndex), enableLatex, role);
      }
    },

    openLink: function(url) {
      if (!url || typeof $falcon === 'undefined' || !$falcon.navTo) return;
      $falcon.navTo('apps_browser', { url: url });
    },

    parseContent: function(content, enableLatex, role) {
      if (!content) return [{ type: 'line', variant: 'paragraph', role: role || 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      if (Array.isArray(content)) {
        var parts = [];
        for (var i = 0; i < content.length; i++) {
          var item = content[i];
          if (item.type === 'text' && item.text) {
            this.appendParsedBlocks(parts, item.text, enableLatex, role || 'assistant');
          } else if (item.type === 'image_url' && item.image_url && item.image_url.url) {
            parts.push(this.buildLineBlock(role || 'assistant', 'paragraph', '[图片]', '', false));
          }
        }
        if (parts.length === 0) parts.push(this.buildLineBlock(role || 'assistant', 'paragraph', '', '', false));
        return parts;
      }
      var textParts = [];
      this.appendParsedBlocks(textParts, String(content), enableLatex, role || 'assistant');
      return textParts;
    },

    // ========== 数据持久化 ==========
    loadData: function() {
      if (!this.Dbase) { this.ensureState(); return; }
      try {
        var s = this.Dbase.read(this.storageKey);
        if (s) {
          if (Array.isArray(s.chatList)) this.chatList = s.chatList;
          if (s.messageStore && typeof s.messageStore === 'object') this.messageStore = s.messageStore;
          if (s.currentChatId) this.currentChatId = s.currentChatId;
          if (typeof s.chatCounter === 'number') this.chatCounter = s.chatCounter;
          if (typeof s.totalRetention === 'number') this.totalRetention = s.totalRetention;
          if (typeof s.cotRetention === 'number') this.cotRetention = s.cotRetention;
          if (typeof s.thinkingEnabled === 'boolean') this.thinkingEnabled = s.thinkingEnabled;
          if (typeof s.reasoningDisplayEnabled === 'boolean') this.reasoningDisplayEnabled = s.reasoningDisplayEnabled;
          
          if (Array.isArray(s.presets)) this.presets = s.presets;
          if (typeof s.currentPresetName === 'string') this.currentPresetName = s.currentPresetName;
          
          // 兼容旧版数据
          if (Array.isArray(s.messages) && (!s.chatList || s.chatList.length === 0)) {
            var id = String(Date.now()) + '_1';
            this.chatList = [{ id: id, name: '对话 1', lastMsg: '', lastTime: 0 }];
            this.messageStore = {};
            this.messageStore[id] = s.messages;
            this.currentChatId = id;
            this.chatCounter = 1;
          }
        }
      } catch(e) {}
      this.ensureState();
    },

    saveData: function() {
      if (!this.Dbase) return;
      if (this.currentChatId) {
        this.messageStore[this.currentChatId] = this.messages;
      }
      try {
        this.Dbase.write(this.storageKey, {
          chatList: this.chatList,
          messageStore: this.messageStore,
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          totalRetention: this.totalRetention,
          cotRetention: this.cotRetention,
          thinkingEnabled: this.thinkingEnabled,
          reasoningDisplayEnabled: this.reasoningDisplayEnabled,
          presets: this.presets,
          currentPresetName: this.currentPresetName
        });
      } catch(e) {}
    },

    scheduleSave: function() {
      var self = this;
      if (self.saveTimer) clearTimeout(self.saveTimer);
      self.saveTimer = setTimeout(function() { self.saveData(); }, 300);
    },

    ensureState: function() {
      if (!this.messageStore || typeof this.messageStore !== 'object') this.messageStore = {};
      if (!Array.isArray(this.chatList)) this.chatList = [];
      if (!this.currentChatId && this.chatList.length > 0) this.currentChatId = this.chatList[0].id;
      if (!this.currentChatId) { this.createNewChat(true); return; }
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
      this.apiBase = this.fixedApiBase;
    },
    resText: function(r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    openSearch: function() {
      this.showSearchPanel = true;
    },
    openSearchKeyboard: function() {
      var self = this;
      openKeyboard(self.searchQuery || '').then(function(text) {
        if (text !== null && text !== undefined) self.searchQuery = text;
      }).catch(function() {});
    },
    doSearch: function() {
      var self = this;
      if (!self.searchQuery.trim() || self.searchLoading) return;
      if (!self.Fetch) return;
      self.searchLoading = true;
      self.searchResults = [];
      var url = API_BASE_URL + '/search/web';
      var body = JSON.stringify({ query: self.searchQuery.trim(), count: 10 });
      var p = self.Fetch.fetch(url, { method: 'POST', body: body, headers: { 'Content-Type': 'application/json' }, timeout: 20 });
      p.then(function(res) {
        self.searchLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.results) {
            self.searchResults = data.data.results;
          }
        }
      }).catch(function() { self.searchLoading = false; });
    },
    injectResult: function(item) {
      var text = '[\u641c\u7d22\u7ed3\u679c] ' + item.title + '\n' + (item.url || '') + '\n' + (item.snippet || item.summary || '');
      this.inputText = (this.inputText ? this.inputText + '\n' : '') + text;
      this.showSearchPanel = false;
    },
    injectAllResults: function() {
      var self = this;
      var parts = ['[\u7f51\u9875\u641c\u7d22\u7ed3\u679c: ' + self.searchQuery + ']'];
      for (var i = 0; i < self.searchResults.length; i++) {
        var item = self.searchResults[i];
        parts.push((i + 1) + '. ' + item.title + '\n' + (item.url || '') + '\n' + (item.snippet || item.summary || ''));
      }
      self.inputText = (self.inputText ? self.inputText + '\n' : '') + parts.join('\n\n');
      self.showSearchPanel = false;
    }
  }
}
</script>
<style scoped>
/* =========================================
   千问助学 · Android 15 深色主题
   ========================================= */
.app {
  flex: 1;
  height: 100%;
  background-color: #0F0F11;
  flex-direction: row;
  position: relative;
}

.text-accent {
  color: #D0BCFF;
  font-weight: bold;
}

/* ===== 左侧边栏 ===== */
.sidebar {
  width: 168px;
  height: 100%;
  background-color: #18181B;
  flex-direction: column;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.08);
}

.side-header {
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 8px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.08);
  background-color: #1D1D20;
  flex-shrink: 0;
}

.side-btns {
  flex-direction: row;
}

.side-header-hdr-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.side-header-hdr-btn-t {
  font-size: 19.2px;
}

.hdr-btn {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  background-color: rgba(255,255,255,0.05);
  justify-content: center;
  align-items: center;
  margin-left: 6px;
}

.hdr-btn-guide {
  margin-left: 0;
  margin-right: 6px;
  background-color: rgba(208, 188, 255, 0.16);
}

.hdr-btn-t {
  color: #CAC4D0;
  font-size: 16.8px;
}

.mdl-item {
  height: 28px;
  padding-left: 10px;
  padding-right: 10px;
  justify-content: center;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.02);
}

.mdl-active {
  background-color: rgba(208, 188, 255, 0.12);
  border-left-width: 2px;
  border-left-color: #D0BCFF;
}

.mdl-name {
  color: #CAC4D0;
  font-size: 13.2px;
  lines: 1;
  text-overflow: ellipsis;
}

.mdl-refresh {
  height: 28px;
  justify-content: center;
  align-items: center;
  border-top-width: 1px;
  border-top-color: rgba(255,255,255,0.08);
}

.mdl-refresh-t {
  color: #D0BCFF;
  font-size: 12px;
  font-weight: bold;
}

/* ===== 对话列表 ===== */
.side-scroll {
  flex: 1;
}

.cl-item {
  flex-direction: row;
  align-items: center;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 10px;
  padding-right: 8px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.02);
}

.cl-active {
  background-color: rgba(208, 188, 255, 0.08);
  border-left-width: 2px;
  border-left-color: #D0BCFF;
}

.cl-body {
  flex: 1;
  flex-direction: column;
}

.cl-row1 {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.cl-name {
  color: #E6E1E5;
  font-size: 16.8px;
  font-weight: 500;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-time {
  color: #CAC4D0;
  font-size: 13.2px;
  margin-left: 4px;
}

.cl-preview {
  color: #938F99;
  font-size: 14.4px;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-del {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
  background-color: rgba(255,255,255,0.05);
}

.cl-del:active {
  background-color: rgba(255, 23, 68, 0.2);
}

.cl-del-t {
  color: #CAC4D0;
  font-size: 16.8px;
}

.side-empty {
  justify-content: center;
  align-items: center;
  padding-top: 40px;
}

.side-empty-t {
  color: #938F99;
  font-size: 13.2px;
}

.chat-zone {
  flex: 1;
  height: 100%;
  position: relative;
  background-color: #0F0F11;
}

.chat-shell {
  flex: 1;
  height: 100%;
  flex-direction: row;
}

.side-toolbar {
  width: 80px;
  height: 100%;
  padding-top: 14px;
  padding-bottom: 14px;
  flex-direction: column;
  align-items: center;
  background-color: #18181B;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.08);
  flex-shrink: 0;
}

.side-tool-btn {
  width: 52px;
  height: 52px;
  margin-top: 0;
  margin-right: 0;
  margin-bottom: 14px;
  margin-left: 0;
  border-radius: 16px;
  background-color: rgba(255, 255, 255, 0.03);
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
  justify-content: center;
  align-items: center;
  align-self: center;
}

.side-tool-btn:last-child {
  margin-bottom: 0;
}

.side-tool-btn-t {
  color: #CAC4D0;
  font-size: 24px;
  font-weight: bold;
}

.side-tool-btn-history {
  background-color: rgba(208, 188, 255, 0.12);
}

.side-tool-btn-guide {
  background-color: rgba(208, 188, 255, 0.12);
}

.side-tool-btn-preset {
  background-color: rgba(163, 204, 181, 0.12);
}

.side-tool-btn-settings {
  background-color: rgba(255, 213, 79, 0.12);
}

.side-tool-btn-new {
  background-color: rgba(255,255,255,0.05);
}

.chat-content {
  flex: 1;
  height: 100%;
  flex-direction: column;
  position: relative;
}

.hdr-btn-history {
  background-color: rgba(208, 188, 255, 0.18);
}

.hdr-btn-preset {
  background-color: rgba(163, 204, 181, 0.15);
}

.hdr-btn-new {
  background-color: rgba(255,255,255,0.05);
}

/* ===== 消息主体 ===== */
.chat-main {
  flex: 1;
  flex-direction: column;
  position: relative;
}

.msg-scroll {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}

/* 欢迎页 */
.welcome {
  height: 180px;
  justify-content: center;
  align-items: center;
}

.welcome-t1 {
  color: #D0BCFF;
  font-size: 26.4px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 2px;
}

.welcome-t2 {
  color: #CAC4D0;
  font-size: 16.8px;
  margin-bottom: 16px;
}

.quick-row {
  flex-direction: row;
}

.quick-btn {
  height: 28px;
  padding-left: 14px;
  padding-right: 14px;
  background-color: rgba(255,255,255,0.04);
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
  margin-right: 6px;
  border-width: 1px;
  border-color: rgba(208, 188, 255, 0.2);
}

.quick-t {
  color: #E6E1E5;
  font-size: 15.6px;
  font-weight: 500;
}

/* 消息列表 */
.msg-list {
  padding-top: 16px;
  padding-bottom: 14px;
  padding-left: 16px;
  padding-right: 16px;
}

.msg-row {
  flex-direction: row;
  margin-bottom: 18px;
  align-items: flex-start;
}

.msg-row-r {
  justify-content: flex-end;
}

.msg-row-l {
  justify-content: flex-start;
}

/* 气泡 */
.msg-bbl {
  padding-top: 14px;
  padding-bottom: 14px;
  padding-left: 18px;
  padding-right: 18px;
  border-radius: 20px;
  border-width: 0px;
  border-color: transparent;
  flex-shrink: 1;
}

.bbl-u {
  background-color: #313033;
}

.bbl-a {
  background-color: #1D1B20;
}

.bbl-sel {
  background-color: #313033;
}

.msg-content {
  flex-direction: column;
}

.msg-line {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 4px;
}

.msg-line:last-child {
  margin-bottom: 0;
}

.msg-line-heading1 {
  margin-bottom: 8px;
}

.msg-line-heading2,
.msg-line-heading3 {
  margin-bottom: 6px;
}

.msg-line-heading4,
.msg-line-heading5,
.msg-line-heading6 {
  margin-bottom: 6px;
}

.msg-prefix {
  font-size: 20.4px;
  line-height: 31.2px;
  margin-right: 4px;
}

.msg-seg {
  font-size: 20.4px;
  line-height: 31.2px;
}

.msg-variant-heading1 {
  font-size: 24px;
  line-height: 33.6px;
  font-weight: bold;
}

.msg-variant-heading2 {
  font-size: 21.6px;
  line-height: 31.2px;
  font-weight: bold;
}

.msg-variant-heading3 {
  font-size: 20.4px;
  line-height: 28.8px;
  font-weight: bold;
}

.msg-variant-heading4 {
  font-size: 19.2px;
  line-height: 28.8px;
  font-weight: bold;
}

.msg-variant-heading5 {
  font-size: 18px;
  line-height: 26.4px;
  font-weight: bold;
}

.msg-variant-heading6 {
  font-size: 16.8px;
  line-height: 26.4px;
  font-weight: bold;
}

.msg-line-quote {
  padding-left: 8px;
  border-left-width: 2px;
  border-left-color: rgba(208, 188, 255, 0.35);
  background-color: rgba(208, 188, 255, 0.06);
  border-radius: 6px;
  align-items: flex-start;
}

.msg-seg-bold {
  color: #FFFFFF;
}

.msg-seg-bold-italic {
  color: #FFFFFF;
  font-style: italic;
}

.msg-seg-italic {
  font-style: italic;
}

.msg-seg-strike {
  text-decoration: line-through;
}

.msg-seg-link {
  color: #D0BCFF;
  text-decoration: underline;
}

.msg-seg-mark {
  line-height: 26.4px;
  padding-left: 4px;
  padding-right: 4px;
  border-radius: 4px;
}

.msg-seg-mark-u {
  color: #141218;
  background-color: rgba(208, 188, 255, 0.9);
}

.msg-seg-mark-a {
  color: #141218;
  background-color: rgba(208, 188, 255, 0.72);
}

.msg-seg-code {
  font-size: 16.8px;
  line-height: 26.4px;
  padding-left: 6px;
  padding-right: 6px;
  padding-top: 2px;
  padding-bottom: 2px;
  border-radius: 4px;
}

.msg-seg-code-u {
  color: #F4EFF4;
  background-color: rgba(255,255,255,0.12);
}

.msg-seg-code-a {
  color: #EADDFF;
  background-color: rgba(208, 188, 255, 0.14);
}

.msg-latex-wrap {
  flex-direction: row;
  justify-content: center;
  flex-grow: 0;
  flex-shrink: 0;
}

.msg-latex-inline {
  width: auto;
  margin-left: 2px;
  margin-right: 2px;
  margin-top: 2px;
  margin-bottom: 0px;
  transform: translateY(1px);
  align-self: center;
}

.msg-latex-block {
  width: 100%;
  margin-top: 4px;
  margin-bottom: 6px;
}

.msg-latex {
  min-height: 22px;
  flex-grow: 0;
  flex-shrink: 0;
}

.msg-hr {
  height: 1px;
  width: 100%;
  background-color: rgba(255,255,255,0.10);
  margin-top: 6px;
  margin-bottom: 6px;
}

.msg-img {
  width: 200px;
  height: 200px;
  border-radius: 8px;
  margin-top: 4px;
  margin-bottom: 4px;
}

.msg-code-block {
  margin-top: 4px;
  margin-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 10px;
  padding-bottom: 10px;
  border-radius: 12px;
  background-color: #141218;
  border-width: 1px;
  border-color: rgba(255,255,255,0.06);
}

.msg-code-text {
  font-size: 16.8px;
  line-height: 25.2px;
}

.msg-code-text-u {
  color: #F4EFF4;
}

.msg-code-text-a {
  color: #E6E1E5;
}

.msg-block-spacer {
  height: 8px;
}

.msg-mcq {
  background-color: rgba(255,255,255,0.04);
  border-radius: 12px;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 12px;
  padding-bottom: 12px;
  margin-top: 6px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}
.msg-mcq-q {
  color: #E6E1E5;
  font-size: 16.8px;
  line-height: 26.4px;
  margin-bottom: 12px;
  font-weight: bold;
}
.msg-mcq-opts {
  flex-direction: column;
}
.msg-mcq-opt {
  flex-direction: row;
  align-items: center;
  background-color: rgba(255,255,255,0.06);
  border-radius: 8px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 10px;
  padding-bottom: 10px;
  margin-bottom: 8px;
}
.msg-mcq-opt:active {
  background-color: rgba(208, 188, 255, 0.15);
}
.msg-mcq-opt-label-wrap {
  width: 28px;
  height: 28px;
  border-radius: 14px;
  background-color: rgba(208, 188, 255, 0.2);
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}
.msg-mcq-opt-label {
  color: #D0BCFF;
  font-size: 14.4px;
  font-weight: bold;
}
.msg-mcq-opt-text {
  color: #CAC4D0;
  font-size: 15.6px;
  flex: 1;
}

.msg-suggests {
  flex-direction: row;
  flex-wrap: wrap;
  margin-top: 8px;
  margin-bottom: 4px;
}
.msg-suggest-btn {
  background-color: rgba(208, 188, 255, 0.1);
  border-radius: 16px;
  padding-left: 14px;
  padding-right: 14px;
  padding-top: 8px;
  padding-bottom: 8px;
  margin-right: 8px;
  margin-bottom: 8px;
  border-width: 1px;
  border-color: rgba(208, 188, 255, 0.2);
}
.msg-suggest-btn:active {
  background-color: rgba(208, 188, 255, 0.25);
}
.msg-suggest-t {
  color: #D0BCFF;
  font-size: 14.4px;
}

.txt-u {
  color: #CAC4D0;
}

.txt-a {
  color: #CAC4D0;
}

.msg-think {
  background-color: #141218;
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 12px;
  padding-bottom: 12px;
  margin-top: 4px;
  margin-bottom: 12px;
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.msg-think-body {
}

.msg-think-label {
  color: #CAC4D0;
  font-size: 15.6px;
  font-weight: 600;
  margin-bottom: 6px;
}

.msg-think-t {
  color: #938F99;
  font-size: 16.8px;
  line-height: 25.2px;
  padding-right: 4px;
}

.msg-think-summary {
  color: #B8B0C7;
  font-size: 16.8px;
  line-height: 24px;
}

/* 打字指示器 */
.typing-row {
  padding-left: 16px;
  padding-top: 4px;
}

.typing-t {
  color: #D0BCFF;
  font-size: 16.8px;
}

/* ===== 输入栏 ===== */
.input-bar-wrap {
  position: absolute;
  bottom: 16px;
  right: 16px;
  width: 62%;
  flex-direction: column;
  padding-top: 8px;
  background-color: #1D1B20;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
  border-radius: 24px;
  box-shadow: 0px 8px 24px #000000;
}

.model-bar {
  height: 34px;
  margin-left: 12px;
  margin-right: 12px;
  margin-bottom: 6px;
  padding: 2px;
  flex-direction: row;
  align-items: center;
  background-color: #232327;
  border-radius: 8px;
}

.model-option {
  flex: 1;
  height: 28px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.model-option-active { background-color: #D0BCFF; }
.model-option:active { background-color: rgba(208, 188, 255, 0.24); }
.model-option-disabled { opacity: 0.45; }
.model-option-loading { opacity: 0.55; }
.model-option-t { color: #CAC4D0; font-size: 13.2px; }
.model-option-t-active { color: #141218; font-weight: bold; }
.model-option-t-disabled { color: #79747E; }

/* 图片预览栏 */
.img-preview-bar {
  flex-direction: row;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 0;
  padding-bottom: 2px;
}

.img-preview-item {
  width: 44px;
  height: 44px;
  margin-right: 8px;
  border-radius: 6px;
  overflow: hidden;
  position: relative;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.img-preview-thumb {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  background-color: #1D1D20;
}

.img-preview-del {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 16px;
  height: 16px;
  border-radius: 8px;
  background-color: #ff1744;
  justify-content: center;
  align-items: center;
}

.img-preview-del-t {
  color: #ffffff;
  font-size: 13.2px;
  font-weight: bold;
}

/* 输入栏主体 */
.input-bar {
  height: 44px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 12px;
  padding-bottom: 10px;
  flex-shrink: 0;
}

.mic-btn {
  width: 32px;
  height: 32px;
  margin-right: 8px;
  border-radius: 16px;
  justify-content: center;
  align-items: center;
  background-color: rgba(208, 188, 255, 0.14);
  flex-shrink: 0;
}

.mic-btn-disabled { background-color: rgba(255,255,255,0.04); }
.mic-btn-t { color: #D0BCFF; font-size: 19.2px; }
.mic-btn-t-disabled { color: #79747E; }

.inp-field {
  flex: 1;
  height: 32px;
  background-color: #232327;
  border-radius: 16px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.inp-ph {
  color: #938F99;
  font-size: 16.8px;
}

.inp-val {
  color: #F4EFF4;
  font-size: 16.8px;
  lines: 1;
  text-overflow: ellipsis;
}

.inp-btns {
  flex-direction: row;
  align-items: center;
  margin-left: 10px;
}

.ibtn {
  height: 32px;
  padding-left: 10px;
  padding-right: 10px;
  background-color: transparent;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}

.ibtn-t {
  color: #CAC4D0;
  font-size: 15.6px;
  font-weight: bold;
}

.regen-t {
  color: #A3CCB5;
}

.stop-t {
  color: #ff1744;
}

.send-btn {
  height: 32px;
  padding-left: 16px;
  padding-right: 16px;
  background-color: #303034;
  border-radius: 16px;
  justify-content: center;
  align-items: center;
}

.send-on {
  background-color: #D0BCFF;
}

.send-t {
  color: #938F99;
  font-size: 16.8px;
  font-weight: bold;
}

.send-t-on {
  color: #141218;
}

/* ===== 左右悬浮面板 ===== */
.history-panel,
.ops {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 220px;
  background-color: #18181B;
  flex-direction: column;
  z-index: 30;
  transition-property: transform;
  transition-duration: 0.22s;
}

.history-panel {
  left: 0;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.08);
}

.ops {
  right: 0;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.08);
}

.ops-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.38);
  z-index: 25;
}

.ops-open {
  transform: translateX(0);
}

.history-open {
  transform: translateX(0);
}

.history-closed {
  transform: translateX(-100%);
}

.ops-closed {
  transform: translateX(100%);
}

.history-header,
.ops-header {
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.08);
  background-color: #1D1D20;
  flex-shrink: 0;
}

.history-title,
.ops-title {
  color: #F4EFF4;
  font-size: 15.6px;
  font-weight: bold;
  letter-spacing: 1px;
}

.history-header-actions {
  flex-direction: row;
  align-items: center;
}

.hdr-btn-history-action {
  width: 24px;
  height: 24px;
  margin-left: 0;
  margin-right: 6px;
  border-radius: 6px;
}

.ops-close {
  width: 24px;
  height: 24px;
  justify-content: center;
  align-items: center;
  border-radius: 6px;
  background-color: rgba(255,255,255,0.05);
}

.ops-close-t {
  color: #CAC4D0;
  font-size: 16.8px;
}

.history-scroll,
.ops-scroll {
  flex: 1;
}

.ops-section {
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
}

.ops-sec-title {
  color: #CAC4D0;
  font-size: 12px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 1px;
}

/* 消息导航 */
.nav-scroll {
  max-height: 140px;
}

.nav-item {
  flex-direction: row;
  align-items: center;
  padding-top: 5px;
  padding-bottom: 5px;
  padding-left: 6px;
  padding-right: 6px;
  border-radius: 4px;
  margin-bottom: 2px;
}

.nav-active {
  background-color: rgba(208, 188, 255, 0.1);
}

.nav-dot {
  width: 5px;
  height: 5px;
  border-radius: 3px;
  margin-right: 8px;
  flex-shrink: 0;
}

.nav-dot-u {
  background-color: #CAC4D0;
}

.nav-dot-a {
  background-color: #D0BCFF;
}

.nav-text {
  color: #CAC4D0;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
}

/* 消息操作面板 */
.ops-sel-preview {
  margin-bottom: 8px;
  background-color: rgba(255,255,255,0.02);
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 6px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.04);
}

.ops-sel-role {
  color: #D0BCFF;
  font-size: 12px;
  font-weight: bold;
  margin-bottom: 4px;
}

.ops-sel-text {
  color: #CAC4D0;
  font-size: 12px;
  line-height: 16.8px;
  lines: 3;
  text-overflow: ellipsis;
}

.ops-action-btns {
  flex-direction: row;
  margin-bottom: 6px;
}

.ops-abtn {
  flex: 1;
  height: 28px;
  background-color: #232327;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.ops-abtn-t {
  color: #E6E1E5;
  font-size: 13.2px;
  font-weight: bold;
}

.ops-abtn-red {
  margin-right: 0;
  border-color: rgba(255, 23, 68, 0.15);
}

.ops-abtn-t-red {
  color: #ff1744;
  font-size: 13.2px;
  font-weight: bold;
}

/* 截到此处创建副本按钮 */
.ops-fork-btn {
  height: 30px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  background-color: rgba(208, 188, 255, 0.08);
  border-radius: 4px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: rgba(208, 188, 255, 0.2);
}

.ops-fork-t {
  color: #EADDFF;
  font-size: 12px;
  font-weight: bold;
  letter-spacing: 0.5px;
}

/* 取消选中 */
.ops-cancel {
  height: 26px;
  justify-content: center;
  align-items: center;
  border-radius: 4px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.ops-cancel-t {
  color: #938F99;
  font-size: 12px;
}

/* 底部固定按钮 */
.ops-bottom {
  flex-shrink: 0;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-top-width: 1px;
  border-top-color: rgba(255,255,255,0.08);
}

.ops-bbtn {
  height: 28px;
  background-color: #232327;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-bottom: 4px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.ops-bbtn-t {
  color: #CAC4D0;
  font-size: 13.2px;
  font-weight: bold;
}

.modal-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.6);
  justify-content: center;
  align-items: center;
}

.modal-card {
  display: flex;
  width: 300px;
  height: 80%;
  max-height: 80%;
  background-color: #1D1D20;
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
  padding: 20px;
  box-sizing: border-box;
  flex-direction: column;
}

.modal-title {
  flex-shrink: 0;
  color: #F4EFF4;
  font-size: 19.2px;
  font-weight: bold;
  margin-bottom: 12px;
  text-align: center;
}

.modal-body {
  flex: 1;
  min-height: 0;
  margin-bottom: 16px;
}

.modal-card-settings {
  width: 390px;
  max-width: 82%;
}

.settings-item {
  min-height: 58px;
  flex-direction: row;
  align-items: center;
  padding-left: 4px;
  padding-right: 4px;
  padding-top: 7px;
  padding-bottom: 7px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.08);
}

.settings-item:active {
  background-color: rgba(208,188,255,0.08);
}

.settings-item-copy {
  flex: 1;
  min-width: 0;
  padding-right: 10px;
}

.settings-item-title {
  color: #F4EFF4;
  font-size: 15.6px;
  font-weight: bold;
  margin-bottom: 3px;
}

.settings-item-desc {
  color: #938F99;
  font-size: 12px;
  lines: 2;
  text-overflow: ellipsis;
}

.settings-value-chip {
  min-width: 54px;
  max-width: 128px;
  min-height: 28px;
  padding-left: 9px;
  padding-right: 9px;
  border-radius: 6px;
  background-color: #2B2930;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.settings-value-chip-t {
  color: #D0BCFF;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

.toggle {
  width: 42px;
  height: 24px;
  border-radius: 12px;
  padding: 2px;
  justify-content: center;
  background-color: #49454F;
  flex-shrink: 0;
}

.toggle-on { background-color: #D0BCFF; }
.toggle-thumb {
  width: 20px;
  height: 20px;
  border-radius: 10px;
  background-color: #CAC4D0;
  align-self: flex-start;
}
.toggle-thumb-on {
  align-self: flex-end;
  background-color: #141218;
}

.settings-section-title {
  color: #CAC4D0;
  font-size: 13.2px;
  font-weight: bold;
  margin-top: 18px;
  margin-bottom: 8px;
}

.xiaoya-mode-control {
  height: 36px;
  flex-direction: row;
  padding: 3px;
  border-radius: 7px;
  background-color: #232327;
  margin-bottom: 6px;
}

.xiaoya-mode-option {
  flex: 1;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
}
.xiaoya-mode-option-active { background-color: #D0BCFF; }
.xiaoya-mode-option-t { color: #CAC4D0; font-size: 13.2px; }
.xiaoya-mode-option-t-active { color: #141218; font-weight: bold; }

.xiaoya-service-actions {
  flex-direction: row;
  align-items: center;
  margin-top: 12px;
  margin-bottom: 7px;
}

.xiaoya-action-btn {
  height: 32px;
  min-width: 70px;
  padding-left: 12px;
  padding-right: 12px;
  margin-right: 8px;
  border-radius: 6px;
  align-items: center;
  justify-content: center;
  background-color: #2B2930;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}
.xiaoya-action-btn:active { background-color: #3A3740; }
.xiaoya-action-primary { background-color: #D0BCFF; }
.xiaoya-action-danger { background-color: rgba(255,82,82,0.10); }
.xiaoya-action-btn-disabled { opacity: 0.5; }
.xiaoya-action-btn-t { color: #E6E1E5; font-size: 12px; font-weight: bold; }
.xiaoya-action-primary-t { color: #141218; }
.xiaoya-action-danger-t { color: #FFB4AB; }
.xiaoya-service-status { color: #A3CCB5; font-size: 12px; line-height: 18px; }
.xiaoya-service-error { color: #FFB4AB; font-size: 12px; line-height: 18px; margin-top: 6px; }

.modal-footer {
  flex-direction: row;
  justify-content: center;
  flex-shrink: 0;
}
.search-ov {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0,0,0,0.6);
  justify-content: center;
  align-items: center;
  z-index: 999;
}
.search-pn {
  width: 90%;
  max-height: 80%;
  background-color: #1a1a2e;
  border-radius: 12px;
  padding: 16px;
  flex-direction: column;
}
.search-hdr {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.search-hdr-t {
  color: #e0e0e0;
  font-size: 16px;
  font-weight: bold;
}
.search-close {
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
}
.search-close-t {
  color: #aaa;
  font-size: 20px;
}
.search-inp-row {
  background-color: #252540;
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 10px;
  min-height: 40px;
  justify-content: center;
}
.search-inp-ph {
  color: #666;
  font-size: 14px;
}
.search-inp-val {
  color: #e0e0e0;
  font-size: 14px;
}
.search-action-row {
  flex-direction: row;
  align-items: center;
  margin-bottom: 10px;
}
.search-btn {
  background-color: #7c4dff;
  border-radius: 8px;
  padding: 8px 20px;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
}
.search-btn-t {
  color: #fff;
  font-size: 14px;
  font-weight: bold;
}
.search-inject-all-btn {
  flex: 1;
  background-color: #1565c0;
  border-radius: 8px;
  padding: 8px 12px;
  align-items: center;
  justify-content: center;
}
.search-inject-all-t {
  color: #fff;
  font-size: 13px;
}
.search-loading {
  align-items: center;
  padding: 10px;
}
.search-loading-t {
  color: #80d8ff;
  font-size: 14px;
}
.search-list {
  flex: 1;
}
.search-item {
  background-color: #252540;
  border-radius: 8px;
  padding: 12px;
  margin-bottom: 8px;
  flex-direction: column;
}
.search-item-title {
  color: #b388ff;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: 4px;
}
.search-item-snippet {
  color: #aaa;
  font-size: 12px;
  margin-bottom: 8px;
}
.search-inject-btn {
  background-color: #1a237e;
  border-radius: 6px;
  padding: 6px 14px;
  align-self: flex-end;
  align-items: center;
  justify-content: center;
}
.search-inject-t {
  color: #80d8ff;
  font-size: 13px;
}
.side-tool-btn-search {
  background-color: #0d1a2a;
}
</style>

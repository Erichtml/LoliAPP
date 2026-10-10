<template>
  <div class="root">
    <scroller class="rail" show-scrollbar="false">
      <div class="rail-content">
        <text class="title">捐赠与反馈</text>
        <div class="card nav-card">
          <div :class="['nav', tab === 'donate' ? 'nav-active' : '']" @click="tab = 'donate'">
            <div class="nav-body"><text class="nav-text">支持开发</text></div><text class="arrow">›</text>
          </div>
          <div class="divider"></div>
          <div :class="['nav', tab === 'compose' ? 'nav-active' : '']" @click="tab = 'compose'">
            <div class="nav-body"><text class="nav-text">提交反馈</text></div><text class="arrow">›</text>
          </div>
          <div class="divider"></div>
          <div :class="['nav', (tab === 'history' || tab === 'detail' || tab === 'files') ? 'nav-active' : '']" @click="showHistory">
            <div class="nav-body"><text class="nav-text">我的反馈</text></div><text class="arrow">›</text>
          </div>
        </div>
        <div class="card back" @click="goBack"><text class="nav-text">返回设置</text><text class="arrow">›</text></div>
      </div>
    </scroller>
    <scroller class="body" show-scrollbar="false">
      <div class="body-content">
        <text class="section-title">反馈权限</text>
        <div class="card status-card">
          <text class="item-title" :style="stateTextStyle(unlocked ? 'unlocked' : 'locked')">{{ unlocked ? '已解锁本设备反馈' : '支持开发，解锁反馈' }}</text>
          <text class="hint">{{ unlocked ? '感谢支持 · 永久有效，不限累计次数' : '捐赠满 1 元即可永久解锁，未捐赠不影响使用' }}</text>
        </div>
        <div v-if="message" class="card notice-card"><text class="notice" :style="stateTextStyle(busy ? 'processing' : messageState)">{{ message }}</text></div>
        <div v-if="tab === 'donate'">
          <text class="section-title">捐赠金额</text>
          <div class="card amount-card">
            <div class="row amount-row">
              <div v-for="value in amounts" :key="value" :class="['button', 'amount-button', isAmountSelected(value) ? 'selected' : '']" @click="chooseAmount(value)"><text :class="['button-text', isAmountSelected(value) ? 'selected-text' : '']">{{ value }} 元</text></div>
              <div :class="['button', 'custom-button', isCustomAmount() ? 'selected' : '']" @click="edit('amount')"><text :class="['button-text', isCustomAmount() ? 'selected-text' : '']">{{ isCustomAmount() ? amount + ' 元' : '自填金额' }}</text></div>
            </div>
          </div>
          <text class="section-title">支付方式</text>
          <div class="card action-card">
            <div class="row">
              <div class="button primary" @click="donate('wxpay')"><text class="button-text">微信捐赠</text></div>
              <div class="button blue" @click="donate('alipay')"><text class="button-text">支付宝捐赠</text></div>
              <div class="button" @click="reconnect"><text class="button-text">刷新连接</text></div>
            </div>
          </div>
          <div v-if="order" class="card payment">
            <div class="payment-info"><text class="heading">{{ order.type === 'wxpay' ? '请使用微信扫码' : '请使用支付宝扫码' }}</text><text class="hint" :style="stateTextStyle(order.status)">应付 {{ money(order.payAmountCents || order.amountCents) }} 元 · {{ orderState(order.status) }}</text><text class="hint">二维码有效期 15 分钟，以服务端查询到账为准。</text><div class="button" @click="checkPayment"><text class="button-text">我已支付，查询结果</text></div></div>
            <image v-if="payQr && order.status === 'pending'" class="qr" :src="payQr"></image><text v-else class="hint">{{ order.status === 'paid' ? '感谢支持，反馈权限已解锁' : '付款码生成中或订单已失效，可点击查询' }}</text>
          </div>
          <div class="card help-card">
            <div class="help-toggle" @click="showHelp = !showHelp"><text class="nav-text">捐赠与使用说明</text><text class="arrow">{{ showHelp ? '−' : '+' }}</text></div>
            <div v-if="showHelp" class="help-content">
              <text class="hint">捐赠一次即可持续反馈，无需登录 QQ；不会开通 QQ 会员，原会员付款不算捐赠。</text>
              <text class="hint">支付渠道手续费以实际应付为准。跳转页面、点击支付按钮不代表已到账。</text>
              <text class="hint">权限跟随本设备。设备凭证丢失后无法仅凭设备编号找回，请勿随意清除应用数据。</text>
            </div>
          </div>
        </div>
        <div v-if="tab === 'donate' && orders.length">
          <text class="section-title">捐赠订单</text><text class="hint section-hint">已扣款但未解锁时，选择原订单查询，不要重复付款。</text>
          <div v-for="item in orders" :key="item.id" class="card" @click="selectOrder(item)"><text class="content">{{ money(item.amountCents) }} 元 · {{ dateText(item.createdAt) }}</text><text class="status-label" :style="stateTextStyle(item.status)">{{ orderState(item.status) }}</text><text class="hint">{{ item.id }}</text></div>
          <div v-if="orderOffset !== null" class="button" @click="loadMoreOrders"><text class="button-text">更多订单</text></div>
        </div>
        <div v-if="tab === 'compose'">
          <text class="section-title">反馈分类</text>
          <div class="card action-card"><div class="row">
            <div :class="['button', category === 'problem' ? 'selected' : '']" @click="category = 'problem'"><text :class="['button-text', category === 'problem' ? 'selected-text' : '']">问题</text></div>
            <div :class="['button', category === 'suggestion' ? 'selected' : '']" @click="category = 'suggestion'"><text :class="['button-text', category === 'suggestion' ? 'selected-text' : '']">建议</text></div>
          </div></div>
          <text class="section-title">反馈内容</text>
          <div class="card" @click="edit('text')"><text class="hint">必填 · 最多 10000 字</text><text class="content">{{ text || '点此输入发生步骤和预期结果' }}</text></div>
          <text class="section-title">联系方式</text>
          <div class="card" @click="edit('contact')"><text class="hint">选填 · 最多 200 字</text><text class="content">{{ contact || '点此填写 QQ / 邮箱等' }}</text></div>
          <div class="card help-card"><text v-if="!unlocked" class="hint">未捐赠可以查看说明，但不能提交。请先完成捐赠并确认到账。</text><text class="hint">提交后可在笔上直接上传图片/日志，也可用手机扫码。请勿提交密码、令牌、登录二维码或 QQ 聊天内容。每分钟最多 1 条，每天最多 20 条。</text></div>
          <div :class="['button', 'submit-button', !unlocked || busy ? 'button-disabled' : '']" @click="submitFeedback"><text class="button-text">{{ busy ? '正在处理…' : (unlocked ? '提交反馈' : '先捐赠才能提交') }}</text></div>
        </div>
        <div v-if="tab === 'history'">
          <div class="row history-header"><text class="section-title">我的反馈</text><div class="button" @click="loadHistory(false)"><text class="button-text">刷新</text></div></div>
          <div v-if="!feedback.length" class="card"><text class="item-title">暂无反馈</text><text class="hint">提交后，处理状态和回复会显示在这里。</text></div>
          <div v-for="item in feedback" :key="item.id" class="card" @click="openDetail(item.id)"><div class="row"><div class="status-badge" :style="stateBadgeStyle(item.status)"><text class="status-label" :style="stateTextStyle(item.status)">{{ statusName(item.status) }}</text></div><text class="item-title">{{ item.category === 'problem' ? '问题' : '建议' }}</text></div><text class="content">{{ item.text.slice(0, 90) }}</text><text class="hint">{{ dateText(item.createdAt) }} · {{ item.replies.length }} 条回复</text></div>
          <div v-if="nextOffset !== null" class="button" @click="loadHistory(true)"><text class="button-text">加载更多</text></div>
        </div>
        <div v-if="tab === 'detail' && detail">
          <text class="section-title">反馈详情</text>
          <div class="card"><div class="row"><div class="status-badge" :style="stateBadgeStyle(detail.status)"><text class="status-label" :style="stateTextStyle(detail.status)">{{ statusName(detail.status) }}</text></div><text class="item-title">{{ detail.category === 'problem' ? '问题反馈' : '功能建议' }}</text></div><text class="content">{{ detail.text }}</text><text class="hint">{{ dateText(detail.createdAt) }}</text></div>
          <text class="section-title">处理与回复</text>
          <div v-for="reply in detail.replies" :key="reply.id" class="card"><text class="hint">管理员回复 · {{ dateText(reply.at) }}</text><text class="content">{{ reply.text }}</text></div>
          <div v-if="!detail.replies.length" class="card"><text class="hint">暂未回复，请稍后刷新查看。</text></div>
          <text class="section-title">图片与日志</text>
          <div class="card">
            <text class="hint">最多 3 张图片（各 5 MB）和 1 份日志（2 MB）。先预览，确认后上传。</text>
            <div class="row"><div class="button" @click="chooseLocalImage"><text class="button-text">选择图片</text></div><div class="button" @click="chooseLocalLog"><text class="button-text">选择日志</text></div><div class="button" @click="generateDiagnostic"><text class="button-text">生成诊断日志</text></div></div>
            <div class="row"><div class="button" @click="makeUpload"><text class="button-text">手机扫码上传</text></div><div class="button" @click="openDetail(detail.id)"><text class="button-text">刷新附件与状态</text></div></div>
            <image v-if="uploadQr" class="qr" :src="uploadQr"></image><text v-if="uploadQr" class="hint">链接 15 分钟有效，请勿转发。重新生成会使旧链接失效。</text>
          </div>
          <div v-for="pending in pendingAttachment ? [pendingAttachment] : []" :key="pending.previewKey || pending.name" class="card upload-confirm">
            <text class="heading">上传前预览 · {{ pending.name }}</text>
            <text class="hint">{{ Math.ceil(pending.size / 1024) }} KB · 尚未上传</text>
            <image v-if="pending.kind === 'image'" class="attachment-image" :src="pending.previewSrc" resize="contain" @load="onPendingImageLoad($event, pending.previewKey)" @error="onPendingImageLoad({ success: false }, pending.previewKey)" @click="imagePreview = pending.previewSrc"></image>
            <text v-else class="log-preview">{{ pending.previewText }}</text><text v-if="pending.imageError" class="hint" :style="stateTextStyle('failed')">{{ pending.imageError }}</text>
            <text class="hint">日志已做常见敏感信息脱敏，但不能保证任意文本都无秘密。请确认无密码、令牌、账号或聊天内容。</text>
            <text v-if="pending.truncated" class="hint">仅预览前 16384 字，其余脱敏内容也会上传，请确认整份文件可分享。</text>
            <div class="row"><div :class="['button', pending.kind === 'image' && !pending.imageReady ? 'button-disabled' : '']" @click="confirmAttachment"><text class="button-text" :style="stateTextStyle(busy ? 'processing' : (pending.kind === 'image' && !pending.imageReady ? 'locked' : 'unlocked'))">{{ busy ? '正在上传…' : (pending.kind === 'image' && !pending.imageReady ? '等待图片预览' : '确认上传') }}</text></div><div class="button" @click="cancelAttachment"><text class="button-text">取消，不上传</text></div></div>
          </div>
          <div v-for="file in attachmentPreviews" :key="file.id" class="card">
            <text class="item-title">{{ file.name }}</text><text class="hint">{{ Math.ceil(file.size / 1024) }} KB</text>
            <image v-if="file.kind === 'image' && file.dataUrl" class="attachment-image" :src="file.dataUrl" resize="contain" @load="onAttachmentImageLoad($event, file.id)" @error="onAttachmentImageLoad({ success: false }, file.id)" @click="imagePreview = file.dataUrl"></image>
            <text v-if="file.kind === 'log' && file.text" class="log-preview">{{ file.text }}</text>
            <text v-if="file.truncated" class="hint">仅显示前 16384 字</text><text v-if="file.error" class="hint" :style="stateTextStyle('failed')">{{ file.error }}</text>
          </div>
          <div v-if="!detail.attachments.length" class="card"><text class="hint">尚无附件，选择文件或生成诊断日志即可添加。</text></div>
        </div>
        <div v-if="tab === 'files'">
          <text class="section-title">选择笔内日志</text>
          <div class="card"><text class="hint">{{ fileDir }}</text><text class="hint">只显示文件夹及 .txt/.log，最多 100 项；选择文件后先预览。</text><div class="row"><div class="button" @click="parentFileDir"><text class="button-text">上级目录</text></div><div class="button" @click="tab = 'detail'"><text class="button-text">返回反馈</text></div></div></div>
          <div v-for="entry in fileEntries" :key="entry.path" class="card" @click="selectLogEntry(entry)"><text class="content">{{ entry.isDirectory ? '目录 · ' : '日志 · ' }}{{ entry.name }}</text></div>
          <div v-if="!fileEntries.length" class="card"><text class="hint">此目录没有可选日志，请进入其他目录。</text></div>
        </div>
      </div>
    </scroller>
    <modal v-if="imagePreview" class="image-preview-modal" :floating="true" :focusable="true" :cancelable="true" :touch-through="false" @dismiss="imagePreview = ''">
      <div class="image-modal"><div class="button" @click="imagePreview = ''"><text class="button-text">关闭大图</text></div><image class="image-large" :src="imagePreview" resize="contain"></image></div>
    </modal>
  </div>
</template>
<script>
import { nowVersion } from '../../res/version.js';
import { statusPresentation, encodeTextBase64, buildSupportDiagnostics, readLocalSupportAttachment, listSupportFiles } from '../../res/calculator-support-attachments.js';
import { loadHostModules, pageBridge, readHardwareSerial, readStored } from '../../res/qq-account.js';
import { openKeyboard } from '../../res/base.js';
import { makeQrDataUrlAsync } from '../../res/qr_async.js';
import { SUPPORT_SERVER_BASE_URL, SUPPORT_BASE_KEY, SUPPORT_IDENTITY_KEY, ensureSupportIdentity, supportIdentityOptions, supportBaseUrl, createSupportClient, parseDonationAmount } from '../../res/calculator-support.js';

function pageRawBridge() { try { return require('bridge'); } catch (_) { return null; } }

export default {
  name: 'calculator_support',
  data: function () { return { attachmentPreviews: [], pendingAttachment: null, imagePreview: '', fileDir: '/userdisk', fileEntries: [], diagnosticEvents: [], lastCode: 'UNKNOWN', messageState: 'connecting', showHelp: false, tab: 'donate', message: '正在连接…', ready: false, busy: false, unlocked: false, amounts: [1, 5, 10, 20], amount: '1', category: 'problem', text: '', contact: '', requestId: '', feedback: [], nextOffset: null, detail: null, order: null, orders: [], orderOffset: null, payQr: '', uploadQr: '', timer: null, pollCount: 0 }; },
  mounted: function () { this.reconnect(); },
  beforeDestroy: function () { this.stopPoll(); this.cleanupGallery(); this.attachmentPreviews = []; this.pendingAttachment = null; this.imagePreview = ''; this._previewEpoch = (this._previewEpoch || 0) + 1; this._destroyed = true; },
  methods: {
    onShow() { this._hidden = false; this.cleanupGallery(); if (this.ready && this.order && this.order.status === 'pending') this.startPoll(); },
    onHide() { this._hidden = true; this.stopPoll(); },
    onUnload() { this.stopPoll(); this.cleanupGallery(); this._destroyed = true; this._previewEpoch = (this._previewEpoch || 0) + 1; this.attachmentPreviews = []; this.pendingAttachment = null; this.imagePreview = ''; },
    isAmountSelected(value) { return Number(this.amount) === value; },
    isCustomAmount() { return this.amounts.indexOf(Number(this.amount)) === -1; },
    async run(task) {
      if (this.busy) return; this.busy = true; const start = Date.now(); let ok = false;
      try { this.message = ''; this.messageState = 'processing'; await task(); ok = true; this.messageState = 'resolved'; }
      catch (error) { this.lastCode = error.code || 'UNKNOWN'; this.messageState = 'failed'; this.message = error.message || '操作失败，请稍后重试'; }
      finally { this.busy = false; this.diagnosticEvents.push({ ok, code: ok ? 'OK' : this.lastCode, elapsedMs: Date.now() - start }); this.diagnosticEvents = this.diagnosticEvents.slice(-30); }
    },
    async reconnect() {
      this.stopPoll();
      await this.run(async () => {
        this.ready = false;
        const modules = loadHostModules([pageRawBridge(), pageBridge(this), this, (typeof $falcon !== 'undefined' && $falcon)]); this._modules = modules;
        if (!modules) throw new Error('宿主网络与存储模块不可用，请重新打开计算器');
        if (typeof modules.hydrate === 'function') await modules.hydrate([SUPPORT_BASE_KEY, SUPPORT_IDENTITY_KEY]);
        const origin = supportBaseUrl(readStored(modules.Dbase, SUPPORT_BASE_KEY) || SUPPORT_SERVER_BASE_URL);
        if (!origin) { this.message = '捐赠与反馈服务尚未配置域名，暂未开放支付和提交。你仍可查看功能说明。'; return; }
        const hardwareId = readHardwareSerial(modules.Shell);
        const identity = await ensureSupportIdentity(supportIdentityOptions(modules.Dbase, modules.Shell, hardwareId));
        const anonymous = createSupportClient({ fetchModule: modules.Fetch, baseUrl: origin });
        const registration = await anonymous.call('/enroll', { method: 'POST', body: identity });
        this._client = createSupportClient({ fetchModule: modules.Fetch, baseUrl: origin, credential: registration.deviceId + '.' + identity.secret });
        const status = await this._client.call('/status'); this.unlocked = status.unlocked; this.ready = true;
        const result = await this._client.call('/orders');
        this.orders = result.orders; this.orderOffset = result.nextOffset == null ? null : result.nextOffset;
        this.order = result.orders.find(item => item.status === 'pending') || null;
        if (this.order) { await this.renderPayQr(); this.startPoll(); }
        this.message = this.unlocked ? '感谢支持，本设备已永久解锁反馈。' : '连接成功。服务端确认到账后自动解锁。';
      });
    },
    requireReady() { if (!this.ready || !this._client) throw new Error('服务尚未连接，请先刷新连接'); },
    chooseAmount(value) { if (!this.busy) this.amount = String(value); },
    async edit(field) { if (this.busy) return; const value = await openKeyboard(this[field] || ''); if (value !== null && value !== undefined) { this[field] = String(value); if (field !== 'amount') this.requestId = ''; } },
    async donate(type) {
      await this.run(async () => { this.requireReady(); if (this.order && this.order.status === 'pending' && this.order.expiresAt > Date.now()) throw new Error('已有待支付订单，请先查询该订单结果，避免重复付款'); const cents = parseDonationAmount(this.amount); const result = await this._client.call('/orders', { method: 'POST', body: { amountCents: cents, type } }); this.order = result.order; this.orders = [result.order].concat(this.orders); await this.renderPayQr(); this.startPoll(); this.message = '请用手机扫码付款，到账后自动解锁。'; });
    },
    async loadMoreOrders() { await this.run(async () => { this.requireReady(); if (this.orderOffset === null) return; const result = await this._client.call('/orders?offset=' + this.orderOffset); this.orders = this.orders.concat(result.orders); this.orderOffset = result.nextOffset; }); },
    async selectOrder(order) { await this.run(async () => { this.stopPoll(); this.order = order; await this.renderPayQr(); if (order.status === 'pending') this.startPoll(); this.message = '已选择此订单，可点击查询核对到账情况。'; }); },
    async renderPayQr() { this.payQr = ''; if (this.order && this.order.status === 'pending') { const value = this.order.qrPayload || this.order.payUrl; if (value) this.payQr = (await makeQrDataUrlAsync(value, { errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6 })).dataUrl; } },
    stopPoll() { if (this.timer) clearTimeout(this.timer); this.timer = null; },
    startPoll() { this.stopPoll(); this.pollCount = 0; this.schedulePoll(); },
    schedulePoll() { if (this._destroyed || this._hidden || !this.order || this.order.status !== 'pending' || this.pollCount >= 40) return; this.timer = setTimeout(async () => { this.timer = null; this.pollCount++; await this.checkPayment(); this.schedulePoll(); }, 6000); },
    async checkPayment() {
      await this.run(async () => { this.requireReady(); if (!this.order) return; const result = await this._client.call('/orders/' + this.order.id + '/refresh', { method: 'POST', body: {} }); this.order = result.order; this.orders = this.orders.map(item => item.id === result.order.id ? result.order : item); const status = await this._client.call('/status'); this.unlocked = status.unlocked; if (this.order.status !== 'pending') { this.stopPoll(); this.payQr = ''; } else if (!this.payQr) await this.renderPayQr(); this.message = this.order.status === 'paid' ? '捐赠已到账，感谢支持！可以提交反馈了。' : '订单状态：' + this.orderState(this.order.status); });
    },
    async submitFeedback() {
      await this.run(async () => { this.requireReady(); if (!this.unlocked) throw new Error('先捐赠并确认到账，才能提交反馈'); if (!this.text.trim() || this.text.trim().length > 10000 || this.contact.length > 200) throw new Error('请检查文字长度，反馈内容不能为空'); if (!this.requestId) this.requestId = 'pen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12); const result = await this._client.call('/feedback', { method: 'POST', body: { category: this.category, text: this.text, contact: this.contact, requestId: this.requestId } }); this.detail = result.feedback; this.tab = 'detail'; this.uploadQr = ''; this.text = ''; this.contact = ''; this.requestId = ''; this.pendingAttachment = null; this.attachmentPreviews = []; this.message = '反馈已提交，可直接添加图片或日志。'; });
    },
    async showHistory() { this.tab = 'history'; await this.loadHistory(false); },
    async loadHistory(append) { await this.run(async () => { this.requireReady(); const result = await this._client.call('/feedback?offset=' + (append && this.nextOffset ? this.nextOffset : 0)); this.feedback = append ? this.feedback.concat(result.feedback) : result.feedback; this.nextOffset = result.nextOffset; }); },
    async openDetail(id) { await this.run(async () => { this.requireReady(); const result = await this._client.call('/feedback/' + id); this.detail = result.feedback; this.tab = 'detail'; this.uploadQr = ''; this.pendingAttachment = null; await this.loadAttachmentPreviews(); }); },
    async makeUpload() { await this.run(async () => { this.requireReady(); const ticket = await this._client.call('/feedback/' + this.detail.id + '/upload-ticket', { method: 'POST', body: {} }); this.uploadQr = (await makeQrDataUrlAsync(ticket.url, { errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6 })).dataUrl; }); },
    imageLoadSucceeded(event) {
      const value = event && (event.data && typeof event.data.success === 'boolean' ? event.data : event);
      if (value && typeof value.success === 'boolean') return value.success === true;
      return Boolean(event && event.target && event.target.naturalWidth > 0);
    },
    nextPreviewKey() { this._previewCounter = (this._previewCounter || 0) + 1; return 'preview-' + this._previewCounter; },
    onPendingImageLoad(event, key) {
      const file = this.pendingAttachment; if (!file || file.kind !== 'image' || file.previewKey !== key) return;
      const imageReady = this.imageLoadSucceeded(event);
      this.pendingAttachment = { ...file, imageReady, imageError: imageReady ? '' : '图片预览失败，请重新选择；不会上传或占用名额。' };
    },
    onAttachmentImageLoad(event, id) {
      const ok = this.imageLoadSucceeded(event);
      this.attachmentPreviews = this.attachmentPreviews.map(file => file.id === id ? { ...file, error: ok ? '' : '图片无法显示，请刷新或重新上传可用图片。' } : file);
    },
    stateTextStyle(state) { return { color: statusPresentation(state).color }; },
    stateBadgeStyle(state) { return { backgroundColor: statusPresentation(state).backgroundColor }; },
    requireUploadRoom(kind) {
      this.requireReady(); if (!this.unlocked || !this.detail) throw new Error('先完成捐赠并提交反馈');
      const count = this.detail.attachments.filter(file => file.kind === kind).length;
      if (count >= (kind === 'image' ? 3 : 1)) throw new Error(kind === 'image' ? '每条反馈最多 3 张图片' : '每条反馈最多 1 份日志');
    },
    async loadAttachmentPreviews() {
      const epoch = this._previewEpoch = (this._previewEpoch || 0) + 1; const detail = this.detail;
      this.attachmentPreviews = []; if (!detail) return;
      for (const file of detail.attachments) {
        let preview;
        try { const result = await this._client.call('/attachments/' + file.id + '/preview'); preview = { ...file, ...result.attachment }; }
        catch (error) { preview = { ...file, error: error.message || '预览加载失败，请刷新' }; }
        if (this._destroyed || this._previewEpoch !== epoch || this.detail.id !== detail.id) return;
        this.attachmentPreviews = this.attachmentPreviews.concat([preview]);
      }
    },
    async prepareLocalAttachment(path, kind) {
      await this.run(async () => { this.requireUploadRoom(kind); const file = readLocalSupportAttachment(this._modules && this._modules.Shell, path, kind); this.pendingAttachment = { ...file, feedbackId: this.detail.id, previewKey: this.nextPreviewKey(), imageReady: kind !== 'image', imageError: '' }; this.tab = 'detail'; this.message = '文件仅在本地预览，确认后才会上传。'; });
    },
    cleanupGallery() {
      if (this._galleryHandler && typeof $falcon !== 'undefined' && $falcon && typeof $falcon.off === 'function') $falcon.off('tools_gallery', this._galleryHandler);
      this._galleryHandler = null; this._gallerySession = null;
    },
    async chooseLocalImage() {
      await this.run(async () => {
        this.requireUploadRoom('image'); if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.on !== 'function' || typeof $falcon.off !== 'function' || typeof $falcon.navTo !== 'function') throw new Error('笔端图库不可用');
        this.cleanupGallery(); const feedbackId = this.detail.id; const selectionId = 'support-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); this._gallerySession = selectionId;
        this._galleryHandler = event => { const data = event && event.data; if (!data || data.from !== 'tools_support' || data.selectionId !== selectionId || this._gallerySession !== selectionId) return; this.cleanupGallery(); const path = data.path; if (path && this.detail && this.detail.id === feedbackId && !this._destroyed) this.prepareLocalAttachment(path, 'image'); };
        $falcon.on('tools_gallery', this._galleryHandler); $falcon.navTo('tools_gallery', { from: 'tools_support', selectionId });
      });
    },
    async chooseLocalLog() { await this.run(async () => { this.requireUploadRoom('log'); this.fileDir = '/userdisk'; this.fileEntries = listSupportFiles(this._modules && this._modules.Shell, this.fileDir); this.tab = 'files'; }); },
    async selectLogEntry(entry) {
      if (entry.isDirectory) await this.run(async () => { this.fileEntries = listSupportFiles(this._modules && this._modules.Shell, entry.path); this.fileDir = entry.path; });
      else await this.prepareLocalAttachment(entry.path, 'log');
    },
    async parentFileDir() {
      if (this.fileDir === '/userdisk' || this.fileDir === '/data/userdata') return;
      await this.selectLogEntry({ isDirectory: true, path: this.fileDir.split('/').slice(0, -1).join('/') });
    },
    async generateDiagnostic() {
      await this.run(async () => { this.requireUploadRoom('log'); const text = buildSupportDiagnostics({ version: nowVersion, ready: this.ready, unlocked: this.unlocked, imageCount: this.detail.attachments.filter(file => file.kind === 'image').length, logCount: this.detail.attachments.filter(file => file.kind === 'log').length, lastCode: this.lastCode, events: this.diagnosticEvents }); const base64 = encodeTextBase64(text); this.pendingAttachment = { feedbackId: this.detail.id, name: 'calculator-diagnostic.log', kind: 'log', contentType: 'text/plain', base64, size: Math.floor(base64.length * 3 / 4), previewText: text }; this.message = '诊断只含版本与连接/操作状态，确认后上传。'; });
    },
    cancelAttachment() { if (!this.busy) { this.pendingAttachment = null; this.message = '已取消，文件未上传。'; this.messageState = 'closed'; } },
    async confirmAttachment() {
      await this.run(async () => {
        const file = this.pendingAttachment; if (!file) return; this.requireUploadRoom(file.kind);
        if (file.kind === 'image' && file.imageReady !== true) throw new Error('图片尚未成功预览，请重新选择或等待加载');
        if (file.feedbackId !== this.detail.id) throw new Error('反馈已切换，请重新选择文件');
        await this._client.call('/feedback/' + this.detail.id + '/attachments', { method: 'POST', body: { name: file.name, contentType: file.contentType, base64: file.base64 } });
        this.pendingAttachment = null;
        const result = await this._client.call('/feedback/' + this.detail.id); this.detail = result.feedback; await this.loadAttachmentPreviews(); this.message = '上传成功，附件仅本设备与管理员可见。';
      });
    },
    money(cents) { return (Number(cents || 0) / 100).toFixed(2); },
    statusName(status) { return { open: '待处理', processing: '处理中', resolved: '已解决', closed: '已关闭' }[status] || status; },
    orderState(status) { return { pending: '等待到账', paid: '已到账', expired: '已过期', cancelled: '已取消' }[status] || status; },
    dateText(value) { const date = new Date(value); return date.getFullYear() + '-' + (date.getMonth() + 1) + '-' + date.getDate(); },
    goBack() { this.stopPoll(); if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo('tools_settings'); },
  },
};
</script>
<style scoped>
.root { width: 100%; height: 100%; background-color: #000000; flex-direction: row; }
.rail { width: 288px; height: 100%; }
.rail-content { padding: 18px; padding-right: 9px; padding-bottom: 18px; }
.title { color: #ffffff; font-size: 25px; font-weight: bold; margin-bottom: 14px; }
.body { flex: 1; height: 100%; }
.body-content { padding: 18px; padding-left: 9px; padding-bottom: 36px; }
.section-title { color: #8e8e93; font-size: 13px; margin-left: 13px; margin-top: 5px; margin-bottom: 5px; }
.card { background-color: #1c1c1e; border-radius: 22px; padding: 14px 16px; margin-bottom: 10px; overflow: hidden; }
.nav-card { padding: 0; margin-bottom: 0; }
.nav { padding: 14px 16px; flex-direction: row; align-items: center; }
.nav:active { background-color: #2c2c2e; }
.nav-active { background-color: #2c2c2e; }
.nav-body { flex: 1; }
.nav-text { color: #ffffff; font-size: 14px; }
.arrow { color: #8e8e93; font-size: 18px; margin-left: 12px; }
.divider { height: 1px; background-color: #2c2c2e; margin-left: 16px; }
.back { padding: 8px 16px; margin-top: 14px; flex-direction: row; align-items: center; justify-content: space-between; }
.back:active { background-color: #2c2c2e; }
.status-card { padding: 10px 16px; margin-bottom: 0; }
.item-title { color: #ffffff; font-size: 14px; }
.notice-card { padding: 10px 16px; margin-top: 10px; margin-bottom: 0; }
.notice { color: #ff9f0a; font-size: 12px; line-height: 17px; }
.heading { color: #ffffff; font-size: 15px; font-weight: bold; margin-bottom: 6px; }
.hint { color: #8e8e93; font-size: 12px; line-height: 17px; margin-top: 4px; }
.content { color: #ffffff; font-size: 14px; line-height: 20px; margin-top: 6px; }
.row { flex-direction: row; align-items: center; flex-wrap: wrap; }
.amount-card { padding: 8px 16px; margin-bottom: 0; }
.amount-row { margin-bottom: 0; }
.action-card { padding: 8px 16px; margin-bottom: 0; }
.button { padding: 9px 14px; border-radius: 12px; background-color: #39393d; margin-right: 8px; margin-top: 4px; margin-bottom: 4px; align-items: center; justify-content: center; }
.button:active { opacity: 0.7; }
.button-text { color: #ffffff; font-size: 13px; }
.amount-button { width: 72px; }
.custom-button { min-width: 100px; }
.selected { background-color: #ffffff; }
.selected-text { color: #000000; font-weight: bold; }
.primary { background-color: #248a61; }
.blue { background-color: #007aff; }
.submit-button { margin-top: 12px; margin-right: 0; }
.button-disabled { opacity: 0.45; }
.help-card { margin-top: 14px; }
.help-toggle { flex-direction: row; align-items: center; justify-content: space-between; }
.help-content { margin-top: 8px; }
.section-hint { margin-left: 13px; margin-bottom: 8px; }
.history-header { justify-content: space-between; }
.payment { margin-top: 14px; flex-direction: row; align-items: center; }
.payment-info { flex: 1; margin-right: 14px; }
.qr { width: 160px; height: 160px; background-color: #ffffff; margin-top: 10px; margin-bottom: 10px; }
.status-badge { padding: 4px 9px; border-radius: 8px; margin-right: 10px; margin-bottom: 4px; }
.status-label { font-size: 13px; font-weight: bold; }
.attachment-image { width: 260px; height: 150px; margin-top: 10px; background-color: #111111; border-radius: 12px; }
.log-preview { color: #d1d1d6; font-size: 12px; line-height: 18px; margin-top: 10px; }
.upload-confirm { border-width: 1px; border-color: #8e8e93; }
.image-preview-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; }
.image-modal { width: 100%; height: 100%; padding: 6px 12px; background-color: #000000; }
.image-large { width: 100%; flex: 1; }
</style>

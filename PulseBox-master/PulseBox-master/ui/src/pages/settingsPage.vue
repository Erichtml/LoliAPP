<template>
    <div class="container">
        <div class="header">
            <text class="header-title">设置中心</text>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card section-toggle" @click="toggleSection('http')">
                <text class="section-title">本地 HTTP 服务器</text>
                <text class="setting-value">{{ isSectionExpanded('http') ? '收起' : '展开' }}</text>
            </div>
            <div class="section-card" v-if="isSectionExpanded('http')">
                <div class="setting-row" @click="toggleHttpServer">
                    <div class="setting-left">
                        <text class="setting-label">服务状态</text>
                        <text class="setting-hint">开启后支持外部访问设备文件</text>
                    </div>
                    <text class="setting-value">{{ httpServerRunning ? '已开启' : '已关闭' }}</text>
                </div>
                <div class="setting-row">
                    <div class="setting-left">
                        <text class="setting-label">局域网访问地址</text>
                        <text class="setting-hint">{{ httpServerQrHintText }}</text>
                    </div>
                    <text class="setting-value">{{ httpServerAddressText }}</text>
                </div>
                <text class="info-text" v-if="httpServerUrl">{{ httpServerUrl }}</text>
                <div class="qr-box" v-if="httpServerQrPath">
                    <image class="qr-image" :src="httpServerQrPath" resize="contain" />
                    <text class="qr-hint">手机扫码直接打开局域网地址</text>
                </div>
                <div class="setting-row" @click="editHttpServerPort">
                    <div class="setting-left">
                        <text class="setting-label">服务端口</text>
                        <text class="setting-hint">重启服务后生效</text>
                    </div>
                    <text class="setting-value">{{ httpServerPort }}</text>
                </div>
                <div class="setting-row" @click="setHttpBindMode('local')">
                    <div class="setting-left">
                        <text class="setting-label">仅本机访问</text>
                        <text class="setting-hint">默认模式，每次启动都会恢复</text>
                    </div>
                    <text class="setting-check" v-if="httpBindMode === 'local'">已选</text>
                </div>
                <div class="setting-row" @click="setHttpBindMode('all')">
                    <div class="setting-left">
                        <text class="setting-label">全部网络访问</text>
                        <text class="setting-hint">临时模式，关闭应用后失效</text>
                    </div>
                    <text class="setting-check" v-if="httpBindMode === 'all'">已选</text>
                </div>
                <div class="setting-row">
                    <div class="setting-left">
                        <text class="setting-label">当前绑定地址</text>
                        <text class="setting-hint">仅保留本机和全部网络两种模式</text>
                    </div>
                    <text class="setting-value">{{ httpBindModeLabel }}</text>
                </div>
                <div class="setting-row" @click="editHttpServerRoot">
                    <div class="setting-left">
                        <text class="setting-label">根目录</text>
                        <text class="setting-hint">限制网页可访问的文件路径范围</text>
                    </div>
                    <text class="setting-value">{{ httpServerRoot || '/root' }}</text>
                </div>
                <div class="setting-row" @click="testHttpServer" v-if="httpServerRunning">
                    <div class="setting-left">
                        <text class="setting-label">连通性测试</text>
                        <text class="setting-hint">测试服务是否正常响应</text>
                    </div>
                    <text class="setting-value">测试</text>
                </div>
            </div>

            <div class="section-card section-toggle" @click="toggleSection('music')">
                <text class="section-title">音乐设置</text>
                <text class="setting-value">{{ isSectionExpanded('music') ? '收起' : '展开' }}</text>
            </div>
            <div class="section-card" v-if="isSectionExpanded('music')">
                <div class="setting-row" @click="editNeteaseApiBase">
                    <div class="setting-left">
                        <text class="setting-label">API 接口地址</text>
                        <text class="setting-hint">请填写网易云音乐 Node 服务地址</text>
                    </div>
                    <text class="setting-value">{{ neteaseApiBase || '默认' }}</text>
                </div>
                <div v-for="opt in neteaseQualityOptions" :key="opt.code" class="setting-row" @click="setNeteaseQuality(opt.code)">
                    <div class="setting-left">
                        <text class="setting-label">{{ opt.name }}</text>
                        <text class="setting-hint">播放失败时会自动降级尝试</text>
                    </div>
                    <text class="setting-check" v-if="neteasePlaybackQuality === opt.code">已选</text>
                </div>
                <div class="setting-row" @click="setLyricDisplayMode('stable')">
                    <div class="setting-left">
                        <text class="setting-label">稳定模式</text>
                        <text class="setting-hint">固定居中显示，不会自己漂移</text>
                    </div>
                    <text class="setting-check" v-if="lyricDisplayMode === 'stable'">已选</text>
                </div>
                <div class="setting-row" @click="setLyricDisplayMode('animated')">
                    <div class="setting-left">
                        <text class="setting-label">动画模式</text>
                        <text class="setting-hint">保留旧动画效果，但歌词可能轻微偏移</text>
                    </div>
                    <text class="setting-check" v-if="lyricDisplayMode === 'animated'">已选</text>
                </div>
            </div>

            <div class="section-card section-toggle" @click="toggleSection('bilibili')">
                <text class="section-title">哔哩哔哩</text>
                <text class="setting-value">{{ isSectionExpanded('bilibili') ? '收起' : '展开' }}</text>
            </div>
            <div class="section-card" v-if="isSectionExpanded('bilibili')">
                <div class="setting-row" @click="openBilibiliLogin">
                    <div class="setting-left">
                        <text class="setting-label">扫码登录</text>
                        <text class="setting-hint">使用 Bilibili 手机客户端扫码</text>
                    </div>
                    <text class="setting-value">登录</text>
                </div>
                <div class="setting-row" @click="editBilibiliApiBase">
                    <div class="setting-left">
                        <text class="setting-label">API 地址</text>
                        <text class="setting-hint">默认使用官方 Web API</text>
                    </div>
                    <text class="setting-value">{{ bilibiliApiBase || '默认' }}</text>
                </div>
                <div class="setting-row" @click="editBilibiliCookie">
                    <div class="setting-left">
                        <text class="setting-label">Cookie / JSON 导入</text>
                        <text class="setting-hint">支持整串 Cookie，或含 cookies 字段的 JSON</text>
                    </div>
                    <text class="setting-value">{{ bilibiliCookie ? '已配置' : '未配置' }}</text>
                </div>
                <div class="setting-row" @click="editBilibiliPreloadSeconds">
                    <div class="setting-left">
                        <text class="setting-label">耳机预缓存等待</text>
                        <text class="setting-hint">顶部显示等待缓存倒计时，超时后直接跳转播放器</text>
                    </div>
                    <text class="setting-value">{{ bilibiliPreloadSeconds }} 秒</text>
                </div>
                <div class="setting-row" @click="toggleBilibiliLog">
                    <div class="setting-left">
                        <text class="setting-label">API 日志</text>
                        <text class="setting-hint">记录哔哩哔哩请求日志到 /userdisk/Favorite/logs</text>
                    </div>
                    <text class="setting-value">{{ bilibiliLogEnabled ? '已开启' : '已关闭' }}</text>
                </div>
            </div>

            <div class="section-card section-toggle" @click="toggleSection('ai')">
                <text class="section-title">AI 参数</text>
                <text class="setting-value">{{ isSectionExpanded('ai') ? '收起' : '展开' }}</text>
            </div>
            <div class="section-card" v-if="isSectionExpanded('ai')">
                <div class="setting-row" @click="editAIBaseUrl">
                    <div class="setting-left">
                        <text class="setting-label">接口地址</text>
                        <text class="setting-hint">请填写你自己的 OpenAI 兼容服务地址</text>
                    </div>
                    <text class="setting-value">{{ aiBaseUrl || '未配置' }}</text>
                </div>
                <div class="setting-row" @click="editAIApiKey">
                    <div class="setting-left">
                        <text class="setting-label">API Key</text>
                        <text class="setting-hint">仓库不再内置默认密钥</text>
                    </div>
                    <text class="setting-value">{{ aiApiKey ? '已配置' : '未配置' }}</text>
                </div>
                <div class="setting-row" @click="editAIDefaultModel">
                    <div class="setting-left">
                        <text class="setting-label">默认模型</text>
                        <text class="setting-hint">请填写你要使用的模型名</text>
                    </div>
                    <text class="setting-value">{{ aiDefaultModel || '未配置' }}</text>
                </div>
                <div class="setting-row" @click="toggleAIStream">
                    <div class="setting-left">
                        <text class="setting-label">流式输出</text>
                        <text class="setting-hint">实时展示回答内容</text>
                    </div>
                    <text class="setting-value">{{ enableAIStream ? '开启' : '关闭' }}</text>
                </div>
                <div class="setting-row" @click="editAIMaxTokens">
                    <div class="setting-left">
                        <text class="setting-label">最大 Token</text>
                        <text class="setting-hint">单次回答长度上限</text>
                    </div>
                    <text class="setting-value">{{ aiMaxTokens }}</text>
                </div>
                <div class="setting-row" @click="editAITemperature">
                    <div class="setting-left">
                        <text class="setting-label">温度</text>
                        <text class="setting-hint">0 到 2，越大越发散</text>
                    </div>
                    <text class="setting-value">{{ aiTemperature }}</text>
                </div>
            </div>

            <div class="section-card section-toggle" @click="toggleSection('audio')">
                <text class="section-title">音频输出</text>
                <text class="setting-value">{{ isSectionExpanded('audio') ? '收起' : '展开' }}</text>
            </div>
            <div class="section-card" v-if="isSectionExpanded('audio')">
                <div class="setting-row" @click="resetAudioDevice">
                    <div class="setting-left">
                        <text class="setting-label">默认输出</text>
                        <text class="setting-hint">使用系统默认音频设备</text>
                    </div>
                    <text class="setting-check" v-if="currentAudioDevice === 'default'">当前</text>
                </div>
                <div class="setting-row" @click="setBluetoothPolicy('ask')">
                    <div class="setting-left">
                        <text class="setting-label">连接蓝牙时询问</text>
                        <text class="setting-hint">检测到蓝牙耳机后弹窗选择</text>
                    </div>
                    <text class="setting-check" v-if="bluetoothAudioPolicy === 'ask'">已选</text>
                </div>
                <div class="setting-row" @click="setBluetoothPolicy('always')">
                    <div class="setting-left">
                        <text class="setting-label">默认切到蓝牙</text>
                        <text class="setting-hint">以后检测到蓝牙耳机会自动切换</text>
                    </div>
                    <text class="setting-check" v-if="bluetoothAudioPolicy === 'always'">已选</text>
                </div>
                <div class="setting-row" @click="setBluetoothPolicy('never')">
                    <div class="setting-left">
                        <text class="setting-label">默认不用蓝牙</text>
                        <text class="setting-hint">以后检测到蓝牙耳机也保持默认输出</text>
                    </div>
                    <text class="setting-check" v-if="bluetoothAudioPolicy === 'never'">已选</text>
                </div>
                <div class="setting-row" v-for="dev in audioDevices" :key="dev.name" @click="selectAudioDevice(dev)">
                    <div class="setting-left">
                        <text class="setting-label">{{ dev.isBluetooth ? '蓝牙: ' : '' }}{{ dev.description || dev.name }}</text>
                        <text class="setting-hint">{{ dev.name }}</text>
                    </div>
                    <text class="setting-check" v-if="currentAudioDevice === dev.name">当前</text>
                </div>
                <div v-if="audioDevices.length === 0" class="setting-row">
                    <text class="setting-hint">未检测到额外音频设备（仅 ALSA 设备会列出）</text>
                </div>
            </div>

            <div class="section-card section-toggle" @click="toggleSection('info')">
                <text class="section-title">信息与工具</text>
                <text class="setting-value">{{ isSectionExpanded('info') ? '收起' : '展开' }}</text>
            </div>
            <div class="section-card" v-if="isSectionExpanded('info')">
                <text class="info-text">下载目录：/userdisk/Music</text>
                <text class="info-text">数据目录：/userdisk/Favorite</text>
                <text class="info-text">应用：PulseBox</text>
                <text class="info-text">版本：v1.6.39</text>
                <div class="setting-row" @click="openAboutPage">
                    <div class="setting-left">
                        <text class="setting-label">软件更新</text>
                        <text class="setting-hint">检查更新、下载安装新版本与查看更新日志</text>
                    </div>
                    <text class="setting-value">打开</text>
                </div>
                <div class="setting-row" @click="openDeviceInfo">
                    <div class="setting-left">
                        <text class="setting-label">设备信息</text>
                        <text class="setting-hint">查看系统、网络与存储状态</text>
                    </div>
                    <text class="setting-value">打开</text>
                </div>
                <div class="setting-row" @click="openFileManager">
                    <div class="setting-left">
                        <text class="setting-label">文件管理</text>
                        <text class="setting-hint">浏览目录、查看文件与安装 AMR 应用</text>
                    </div>
                    <text class="setting-value">打开</text>
                </div>
                <div class="setting-row" @click="rebootDevice">
                    <div class="setting-left">
                        <text class="setting-label">重启设备</text>
                        <text class="setting-hint">立即执行 reboot</text>
                    </div>
                    <text class="setting-value">重启</text>
                </div>
            </div>

            <div class="bottom-gap"></div>
        </scroller>

        <div class="toast-bar" v-if="statusText">
            <text class="toast-msg">{{ statusText }}</text>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('settingsPage.less');
</style>

<script>
import settingsPage from './settingsPage';
export default settingsPage;
</script>

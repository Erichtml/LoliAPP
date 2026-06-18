<template>
    <div class="container">
        <div class="header">
            <text class="header-title">授权管理</text>
            <div class="header-actions">
                <div class="header-btn-box" @click="refreshStatus">
                    <image class="header-btn-icon" :src="require('../../images/icons/refresh.png')" resize="contain" />
                    <text class="header-btn">刷新</text>
                </div>
            </div>
        </div>

        <scroller class="main-scroll" scroll-direction="vertical">
            <div class="section-card status-card" :class="{ 'status-expired': isExpired, 'status-active': isActive && !isTrial, 'status-trial': isTrial }">
                <div class="status-header">
                    <text class="status-label">{{ statusLabel }}</text>
                    <text v-if="hasExpiry" class="status-time">剩余：{{ expiresText }}</text>
                </div>
                <div class="status-device" @click="copyDeviceId">
                    <text class="status-device-label">设备 ID</text>
                    <text class="status-device-value">{{ shortDeviceId || '获取中...' }}</text>
                </div>
                <text v-if="boundQQ" class="status-device-label" style="margin-top:6px">已绑定 QQ: {{ boundQQ }}</text>
                <text v-if="planLabel" class="status-device-label" style="margin-top:4px">套餐: {{ planLabel }}</text>
                <text v-if="swapsInfo" class="status-device-label" style="margin-top:4px">{{ swapsInfo }}</text>
            </div>

            <div class="section-card" v-if="canPurchaseInBrowser">
                <text class="section-title">浏览器购买 / 续费</text>
                <text class="section-desc">在手机或电脑浏览器打开网页，输入上方设备 ID 后购买或续费；非永久套餐续费会自动叠加有效期。支付成功后点刷新。</text>
                <div class="url-box">
                    <text class="url-text">example.com</text>
                </div>
            </div>

            <div class="section-card" v-if="canPurchaseInBrowser">
                <text class="section-title">已有卡密激活 / 续期</text>
                <text class="section-desc">如果你已从管理员处获得卡密，也可以直接输入激活或续期</text>
                <div class="input-row">
                    <input class="input-field" type="text" placeholder="XXXX-XXXX-XXXX-XXXX" v-model="licenseKeyInput" />
                    <div class="btn-small btn-primary-small" :class="{ 'btn-disabled': !licenseKeyInput || redeeming }" @click="redeemAction">
                        <text class="btn-primary-text">{{ redeeming ? '激活中...' : '激活' }}</text>
                    </div>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">网页管理</text>
                <div class="url-box">
                    <text class="url-text">example.com</text>
                </div>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '处理中...' : statusText }}</text>
            </div>
            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('licensePage.less');
</style>

<script>
import licensePage from './licensePage';
export default licensePage;
</script>

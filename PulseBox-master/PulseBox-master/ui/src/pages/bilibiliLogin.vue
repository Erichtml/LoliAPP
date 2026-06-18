<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card">
                <text class="section-title">账号状态</text>
                <text class="section-desc">{{ loginStatusText }}</text>
                <text class="section-desc" v-if="isLoggedIn">昵称：{{ userDisplayName }}</text>
            </div>

            <div class="section-card">
                <text class="section-title">二维码登录</text>
                <div class="action-row">
                    <text class="action-btn action-primary" @click="generateQrLogin">生成二维码</text>
                    <text class="action-btn action-secondary" v-if="isLoggedIn" @click="logout">退出登录</text>
                </div>
                <div class="qr-box" v-if="qrLogin">
                    <image v-if="qrLogin.qrImage" class="qr-image" :src="qrLogin.qrImage" resize="contain" />
                    <text class="qr-status">{{ qrLogin.statusText }}</text>
                </div>
                <text class="section-desc">使用 Bilibili 手机客户端扫码并确认</text>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '处理中...' : statusText }}</text>
            </div>
            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliLogin.less');
</style>

<script>
import bilibiliLogin from './bilibiliLogin';
export default bilibiliLogin;
</script>

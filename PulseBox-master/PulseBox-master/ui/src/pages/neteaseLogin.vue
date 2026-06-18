<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card">
                <text class="section-title">账号状态</text>
                <text class="section-desc">{{ loginStatusText }}</text>
                <text class="section-desc" v-if="isLoggedIn">昵称：{{ userDisplayName }}</text>
            </div>

            <div class="section-card">
                <text class="section-title">手机号登录</text>
                <div class="action-row">
                    <text class="action-btn action-primary" @click="beginPhoneLogin">输入手机号和密码</text>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">二维码登录</text>
                <div class="action-row">
                    <text class="action-btn action-primary" @click="generateQrLogin">生成二维码</text>
                </div>
                <div class="qr-box" v-if="qrLogin">
                    <image v-if="qrLogin.qrImage" class="qr-image" :src="qrLogin.qrImage" resize="contain" />
                    <text class="qr-status">{{ qrLogin.statusText }}</text>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">其他操作</text>
                <div class="action-row">
                    <text class="action-btn action-secondary" @click="enterGuestMode">游客模式</text>
                    <text class="action-btn action-secondary" v-if="session" @click="logout">退出登录</text>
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
@import url('neteaseLogin.less');
</style>

<script>
import neteaseLogin from './neteaseLogin';
export default neteaseLogin;
</script>

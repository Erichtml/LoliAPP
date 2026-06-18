<template>
    <div class="image-viewer-page">
        <div class="header">
            <text class="back-btn" @click="closePage">返回</text>
            <text class="header-title">{{ title }}</text>
            <text class="header-info">{{ scaleLabel }}</text>
        </div>
        <div class="image-container">
            <image class="preview-img" :src="url" resize="contain" :style="imgStyle" />
        </div>
        <div class="pan-bar">
            <text class="pan-btn" @click="panUp">↑</text>
            <div class="pan-mid-row">
                <text class="pan-btn" @click="panLeft">←</text>
                <text class="pan-btn pan-center" @click="resetPan">⌂</text>
                <text class="pan-btn" @click="panRight">→</text>
            </div>
            <text class="pan-btn" @click="panDown">↓</text>
        </div>
        <div class="toolbar">
            <text class="toolbar-btn" @click="zoomOut">−</text>
            <text class="toolbar-btn scale-display" @click="toggleScalePicker">{{ scaleLabel }}</text>
            <text class="toolbar-btn" @click="zoomIn">＋</text>
            <text class="toolbar-btn" @click="resetAll">重置</text>
        </div>
        <div class="scale-picker" v-if="showScalePicker">
            <div class="scale-option" v-for="s in scaleOptions" :key="s" @click="setScale(s)">
                <text class="scale-option-text" :class="{ 'scale-active': Math.abs(s - scale) < 0.01 }">{{ Math.round(s * 100) }}%</text>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('imageViewer.less');
</style>

<script>
import imageViewer from './imageViewer';
export default imageViewer;
</script>

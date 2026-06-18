<template>
    <div class="text-editor-page">
        <div class="header">
            <text class="back-btn" @click="closePage">返回</text>
            <text class="header-title">{{ title }}</text>
            <div class="header-actions">
                <text class="action-btn" @click="aiSummarize">摘要</text>
                <text class="edit-btn" @click="startEdit">编辑</text>
            </div>
        </div>
        <scroller class="content-scroller">
            <text class="content-text">{{ content }}</text>
        </scroller>
        <div class="status-box" v-if="isLoading || statusText">
            <text class="status-text">{{ isLoading ? '正在读取...' : statusText }}</text>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('textEditor.less');
</style>

<script>
import textEditor from './textEditor';
export default textEditor;
</script>
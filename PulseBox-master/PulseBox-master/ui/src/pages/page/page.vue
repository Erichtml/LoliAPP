<template>
    <div class="wrapper">
        <text class="title">页面入口</text>
        <text class="desc">这是 HaaS 运行时保留页面</text>
        <text class="btn" @click="jumpBack">返回首页</text>
    </div>
</template>

<script>
export default {
    name: 'page',
    methods: {
        jumpBack() {
            $falcon.navTo('index', { from: 'page' });
        }
    }
};
</script>

<style lang="less" scoped>
.wrapper {
    width: 960px;
    height: 266px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background-color: #0a1220;
}

.title {
    font-size: 20px;
    color: #eaf4ff;
}

.desc {
    margin-top: 8px;
    font-size: 13px;
    color: #9bbedd;
}

.btn {
    margin-top: 12px;
    padding: 6px 12px;
    font-size: 13px;
    color: #eaf4ff;
    background-color: #3ea6ff;
    border-radius: 8px;
}
</style>

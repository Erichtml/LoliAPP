
<template>
    <div class="md-root">
        <div v-for="(line, idx) in lines" :key="idx">
            <div v-if="line.type === 'empty'" class="md-empty"></div>
            <div v-else-if="line.type === 'hr'" class="md-hr"></div>
            <div v-else-if="line.type === 'heading1'" class="md-line">
                <div v-for="(seg, si) in line.segments" :key="si">
                    <text v-if="seg.style === 'bold'" class="md-h1 md-bold">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'code'" class="md-h1 md-inline-code">{{ seg.text }}</text>
                    <text v-else class="md-h1">{{ seg.text }}</text>
                </div>
            </div>
            <div v-else-if="line.type === 'heading2'" class="md-line">
                <div v-for="(seg, si) in line.segments" :key="si">
                    <text v-if="seg.style === 'bold'" class="md-h2 md-bold">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'code'" class="md-h2 md-inline-code">{{ seg.text }}</text>
                    <text v-else class="md-h2">{{ seg.text }}</text>
                </div>
            </div>
            <div v-else-if="line.type === 'heading3'" class="md-line">
                <div v-for="(seg, si) in line.segments" :key="si">
                    <text v-if="seg.style === 'bold'" class="md-h3 md-bold">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'code'" class="md-h3 md-inline-code">{{ seg.text }}</text>
                    <text v-else class="md-h3">{{ seg.text }}</text>
                </div>
            </div>
            <div v-else-if="line.type === 'code_start'" class="md-code-block-start"></div>
            <div v-else-if="line.type === 'code_end'" class="md-code-block-end"></div>
            <div v-else-if="line.type === 'code_line'" class="md-code-line-wrap">
                <text class="md-code-line">{{ line.raw }}</text>
            </div>
            <div v-else-if="line.type === 'list_item'" class="md-line" :style="{ paddingLeft: (line.indent * 16 + 12) + 'px' }">
                <text class="md-bullet">• </text>
                <div v-for="(seg, si) in line.segments" :key="si">
                    <text v-if="seg.style === 'bold'" class="md-text md-bold">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'code'" class="md-text md-inline-code">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'link'" class="md-text md-link">{{ seg.text }}</text>
                    <text v-else class="md-text">{{ seg.text }}</text>
                </div>
            </div>
            <div v-else-if="line.type === 'blockquote'" class="md-bq-line">
                <div class="md-bq-bar"></div>
                <div v-for="(seg, si) in line.segments" :key="si">
                    <text v-if="seg.style === 'bold'" class="md-bq-text md-bold">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'code'" class="md-bq-text md-inline-code">{{ seg.text }}</text>
                    <text v-else class="md-bq-text">{{ seg.text }}</text>
                </div>
            </div>
            <div v-else class="md-line">
                <div v-for="(seg, si) in line.segments" :key="si">
                    <text v-if="seg.style === 'bold'" class="md-text md-bold">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'code'" class="md-text md-inline-code">{{ seg.text }}</text>
                    <text v-else-if="seg.style === 'link'" class="md-text md-link">{{ seg.text }}</text>
                    <text v-else class="md-text">{{ seg.text }}</text>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('mdRenderer.less');
</style>

<script>
import mdRenderer from './mdRenderer';
export default mdRenderer;
</script>

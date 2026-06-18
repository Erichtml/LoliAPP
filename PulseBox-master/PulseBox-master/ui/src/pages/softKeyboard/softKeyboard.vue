<template>
  <div class="keyboard-page">
    <text class="keyboard-tip">绯荤粺閿洏璋冪敤涓?..</text>
  </div>
</template>

<script>
import { getGlobalModule, resolveSystemKeyboardResult } from '../../utils/keyboard';

export default {
  name: 'softKeyboard',
  data() {
    return {
      inputTaskUuid: '',
      editFinished: null,
      configText: '{}',
      finished: false
    };
  },
  mounted() {
    const options = this.$page && this.$page.options ? this.$page.options : {};
    this.configText = options.config || '{}';
    this.onEditFinished();
    this.openSystemKeyboard();
  },
  beforeDestroy() {
    const gm = getGlobalModule();
    if (this.editFinished && gm && gm.textEditFinished && gm.textEditFinished.off) {
      gm.textEditFinished.off(this.editFinished);
    }
    if (!this.finished) {
      resolveSystemKeyboardResult({
        confirmed: false,
        text: '',
        cursorIndex: 0
      });
    }
    this.inputTaskUuid = '';
  },
  methods: {
    onEditFinished() {
      const gm = getGlobalModule();
      this.editFinished = (uuid, jsonData) => {
        if (uuid === this.inputTaskUuid) {
          try {
            const result = JSON.parse(jsonData);
            if (result.editConfirmed) {
              this.editFinishedClicked(result.text, result.cursorIndex || 0);
            } else {
              this.finishWithResult('', false, result.cursorIndex || 0);
            }
          } catch (e) {
            this.finishWithResult('', false, 0);
          }
        }
      };
      if (gm && gm.textEditFinished && gm.textEditFinished.on) {
        gm.textEditFinished.on(this.editFinished);
      }
    },
    openSystemKeyboard() {
      const gm = getGlobalModule();
      if (!gm || !gm.startTextEdit) {
        this.finishWithResult('', false, 0);
        return;
      }
      this.inputTaskUuid = gm.startTextEdit(this.configText);
      if (!this.inputTaskUuid) {
        this.finishWithResult('', false, 0);
      }
    },
    editFinishedClicked(text, cursorIndex) {
      const gm = getGlobalModule();
      const cleaned = (text || '').replace(/\n/g, '');
      if (gm && gm.closeTextEdit && this.inputTaskUuid) {
        gm.closeTextEdit(this.inputTaskUuid);
      }
      this.inputTaskUuid = '';
      this.finishWithResult(cleaned, true, cursorIndex || cleaned.length);
    },
    finishWithResult(text, confirmed, cursorIndex) {
      this.finished = true;
      resolveSystemKeyboardResult({
        confirmed,
        text,
        cursorIndex
      });
      if (this.$page && this.$page.finish) {
        this.$page.finish();
      } else {
        $falcon.back();
      }
    }
  }
};
</script>

<style lang="less" scoped>
.keyboard-page {
  width: 960px;
  height: 266px;
  background-color: #121212;
  display: flex;
  align-items: center;
  justify-content: center;
}

.keyboard-tip {
  font-size: 14px;
  color: #a3a3a3;
}
</style>

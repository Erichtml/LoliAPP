<template>
  <div class="wrapper">
    <div class="calculator-container">
      
      <!-- 显示区域 -->
      <div class="display-section">
        <text class="formula-text">{{ formula }}</text>
        <text class="result-text" :class="[isResultFinal ? 'final-color' : 'preview-color']">{{ result }}</text>
      </div>

      <!-- 键盘区域 -->
      <div class="keypad-section">
        <div class="row">
          <div class="btn" @click="clear"><div class="btn-inner btn-func"><text class="txt-func">AC</text></div></div>
          <div class="btn" @click="deleteChar"><div class="btn-inner btn-func"><text class="txt-func">DEL</text></div></div>
          <div class="btn" @click="appendSymbol('%')"><div class="btn-inner btn-func"><text class="txt-func">%</text></div></div>
          <div class="btn" @click="appendSymbol('÷')"><div class="btn-inner btn-op"><text class="txt-op">÷</text></div></div>
        </div>
        
        <div class="row">
          <div class="btn" @click="appendNumber('7')"><div class="btn-inner btn-num"><text class="txt-num">7</text></div></div>
          <div class="btn" @click="appendNumber('8')"><div class="btn-inner btn-num"><text class="txt-num">8</text></div></div>
          <div class="btn" @click="appendNumber('9')"><div class="btn-inner btn-num"><text class="txt-num">9</text></div></div>
          <div class="btn" @click="appendSymbol('×')"><div class="btn-inner btn-op"><text class="txt-op">×</text></div></div>
        </div>
        
        <div class="row">
          <div class="btn" @click="appendNumber('4')"><div class="btn-inner btn-num"><text class="txt-num">4</text></div></div>
          <div class="btn" @click="appendNumber('5')"><div class="btn-inner btn-num"><text class="txt-num">5</text></div></div>
          <div class="btn" @click="appendNumber('6')"><div class="btn-inner btn-num"><text class="txt-num">6</text></div></div>
          <div class="btn" @click="appendSymbol('-')"><div class="btn-inner btn-op"><text class="txt-op">-</text></div></div>
        </div>
        
        <div class="row">
          <div class="btn" @click="appendNumber('1')"><div class="btn-inner btn-num"><text class="txt-num">1</text></div></div>
          <div class="btn" @click="appendNumber('2')"><div class="btn-inner btn-num"><text class="txt-num">2</text></div></div>
          <div class="btn" @click="appendNumber('3')"><div class="btn-inner btn-num"><text class="txt-num">3</text></div></div>
          <div class="btn" @click="appendSymbol('+')"><div class="btn-inner btn-op"><text class="txt-op">+</text></div></div>
        </div>
        
        <div class="row">
          <div class="btn" @click="appendNumber('00')"><div class="btn-inner btn-num"><text class="txt-num">00</text></div></div>
          <div class="btn" @click="appendNumber('0')"><div class="btn-inner btn-num"><text class="txt-num">0</text></div></div>
          <div class="btn" @click="appendNumber('.')"><div class="btn-inner btn-num"><text class="txt-num">.</text></div></div>
          <div class="btn" @click="finalize"><div class="btn-inner btn-equal"><text class="txt-equal">=</text></div></div>
        </div>
      </div>
    
    </div>
  </div>
</template>

<script>
export default {
  name: 'calculator',
  data() {
    return {
      formula: '',        
      result: '',         
      isResultFinal: false 
    }
  },
  methods: {
    onShow() { this.clear(); },
    checkSecret(val) {
      var v = val.toString();
      if (v === '1998') {
        $falcon.navTo('tools_settings', { from: 'index' });
      } else if (v === '1999') {
        $falcon.navTo('desktop', { from: 'index' });
      } else if (v === '1997') {
        $falcon.navTo('tools_files', { from: 'index' });
      } else if (v === '1996') {
        $falcon.navTo('tools_video', { from: 'index' });
      } else if (v === '1995') {
        $falcon.navTo('tools_browser', { from: 'index' });
      } else if (v === '1994') {
        $falcon.navTo('tools_keyboard', { from: 'index' });
      } else if (v === '1993') {
        $falcon.navTo('tools_terminal', { from: 'index' });
      } else if (v === '1980') {
        $falcon.navTo('apps_bilis', { from: 'index' });
      } else if (v === '1981') {
        $falcon.navTo('apps_qqbot', { from: 'index' });
      } else if (v === '19821514') {
        $falcon.navTo('apps_xvids', { from: 'index' });
      } else if (v === '19831514') {
        $falcon.navTo('apps_comic', { from: 'index' });
      } else if (v === '19841514') {
        $falcon.navTo('apps_iwara', { from: 'index' });
      } else if (v === '1985') {
        $falcon.navTo('tools_voice', { from: 'index' });
      } else if (v === '1234') {
        $falcon.navTo('apps_fanqie', { from: 'index' });
      }
    },
    clear() {
      this.formula = '';
      this.result = '';
      this.isResultFinal = false;
    },
    deleteChar() {
      if (this.isResultFinal) {
        this.clear();
        return;
      }
      this.formula = this.formula.toString().slice(0, -1);
      this.tryComputePreview();
    },
    appendNumber(number) {
      if (this.isResultFinal) {
        this.formula = '';
        this.isResultFinal = false;
      }
      if (number === '.') {
        var parts = this.formula.split(/[\+\-\×\÷]/);
        var currentNum = parts[parts.length - 1];
        if (currentNum.includes('.')) return;
      }
      this.formula += number;
      this.tryComputePreview();
    },
    appendSymbol(symbol) {
      if (this.isResultFinal) {
        this.formula = this.result;
        this.isResultFinal = false;
        if (this.formula === 'Error' || this.formula === '') {
          this.formula = '';
        }
      }
      if (this.formula === '' && symbol !== '-') return;
      var lastChar = this.formula.slice(-1);
      if (['+', '-', '×', '÷', '%'].includes(lastChar)) {
        this.formula = this.formula.slice(0, -1) + symbol;
      } else {
        this.formula += symbol;
      }
      this.tryComputePreview();
    },
    tryComputePreview() {
      if (!this.formula) {
        this.result = '';
        return;
      }
      var lastChar = this.formula.slice(-1);
      if (['+', '-', '×', '÷'].includes(lastChar)) {
        return;
      }
      var res = this.calculate(this.formula);
      if (res !== null) {
        this.result = res;
      }
    },
    finalize() {
      var res = this.calculate(this.formula);
      if (res !== null) {
        this.result = res;
        this.isResultFinal = true;
        this.checkSecret(res);
      }
    },
    calculate(expression) {
      try {
        var evalString = expression
          .replace(/×/g, '*')
          .replace(/÷/g, '/');
        evalString = evalString.replace(/(\d+(\.\d+)?)%/g, '($1/100)');
        /* eslint-disable no-new-func */
        var result = new Function('return ' + evalString)();
        if (!isFinite(result) || isNaN(result)) return 'Error';
        var formatted = parseFloat(result.toFixed(6)).toString();
        return formatted;
      } catch (e) {
        return null;
      }
    }
  }
}
</script>

<style lang="less" scoped>
.wrapper {
  background-color: #05080F;
  width: 100%;
  height: 100%;
  flex-direction: row;
}

.calculator-container {
  flex-direction: row;
  width: 100%;
  height: 100%;
}

/* 左侧显示区 */
.display-section {
  flex: 4.5;
  justify-content: center;
  align-items: flex-end;
  padding: 10px;
}

.formula-text {
  color: #666666;
  font-size: 16px;
  margin-bottom: 6px;
  text-align: right;
  width: 100%;
}

.result-text {
  color: #ffffff;
  font-size: 40px;
  font-weight: 300;
  text-align: right;
  width: 100%;
}

.preview-color { color: #888888; }
.final-color { color: #ffffff; }

/* 右侧键盘区 */
.keypad-section {
  flex: 5.5;
  padding: 6px;
  flex-direction: column;
  justify-content: space-between;
}

.row {
  flex-direction: row;
  flex: 1;
  justify-content: space-between;
}

/* 触控层：无背景透明，填满格子接收点击 */
.btn {
  flex: 1;
  margin: 0;
  background-color: transparent;
  display: flex;
}

/* 视觉层：通过 margin 形成间距效果 */
.btn-inner {
  flex: 1;
  margin: 3px;
  border-radius: 6px;
  display: flex;
  justify-content: center;
  align-items: center;
}

.btn-num { background-color: #111522; }

.btn-op { background-color: #152944; }

.btn-func { background-color: #1A2332; }

.btn-equal { background-color: #29ee9c; }

.txt-num {
  color: #e2ecff;
  font-size: 18px;
}

.txt-op {
  color: #409eff;
  font-size: 22px;
  font-weight: bold;
}

.txt-func {
  color: #8cc5ff;
  font-size: 16px;
}

.txt-equal {
  color: #1A2332;
  font-size: 22px;
  font-weight: bold;
}
</style>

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
          <div class="btn-inner btn-func" @click="clear"><text class="txt-func">AC</text></div>
          <div class="btn-inner btn-func" @click="deleteChar"><text class="txt-func">DEL</text></div>
          <div class="btn-inner btn-func" @click="appendSymbol('%')"><text class="txt-func">%</text></div>
          <div class="btn-inner btn-op" @click="appendSymbol('÷')"><text class="txt-op">÷</text></div>
        </div>
        
        <div class="row">
          <div class="btn-inner btn-num" @click="appendNumber('7')"><text class="txt-num">7</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('8')"><text class="txt-num">8</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('9')"><text class="txt-num">9</text></div>
          <div class="btn-inner btn-op" @click="appendSymbol('×')"><text class="txt-op">×</text></div>
        </div>
        
        <div class="row">
          <div class="btn-inner btn-num" @click="appendNumber('4')"><text class="txt-num">4</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('5')"><text class="txt-num">5</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('6')"><text class="txt-num">6</text></div>
          <div class="btn-inner btn-op" @click="appendSymbol('-')"><text class="txt-op">-</text></div>
        </div>
        
        <div class="row">
          <div class="btn-inner btn-num" @click="appendNumber('1')"><text class="txt-num">1</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('2')"><text class="txt-num">2</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('3')"><text class="txt-num">3</text></div>
          <div class="btn-inner btn-op" @click="appendSymbol('+')"><text class="txt-op">+</text></div>
        </div>
        
        <div class="row">
          <div class="btn-inner btn-num" @click="appendNumber('00')"><text class="txt-num">00</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('0')"><text class="txt-num">0</text></div>
          <div class="btn-inner btn-num" @click="appendNumber('.')"><text class="txt-num">.</text></div>
          <div class="btn-inner btn-equal" @click="finalize"><text class="txt-equal">=</text></div>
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
       if (val.toString() === '1998') {
        $falcon.navTo('tools/settings', { from: 'index' });;
      } else if (val.toString() === '1999') {
        $falcon.navTo('desktop', { from: 'index' });;
      } else if (val.toString() === '1997') {
        $falcon.navTo('tools/files', { from: 'index' });;
      } else if (val.toString() === '1996') {
        $falcon.navTo('tools/video', { from: 'index' });;
      } else if (val.toString() === '1995') {
        $falcon.navTo('tools/browser', { from: 'index' });;
      } else if (val.toString() === '1994') {
        $falcon.navTo('tools/keyboard', { from: 'index' });;
      } else if (val.toString() === '1980') {
        $falcon.navTo('apps/bilis', { from: 'index' });;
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
        const parts = this.formula.split(/[\+\-\×\÷]/);
        const currentNum = parts[parts.length - 1];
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
      const lastChar = this.formula.slice(-1);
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
      const lastChar = this.formula.slice(-1);
      if (['+', '-', '×', '÷'].includes(lastChar)) {
        return;
      }
      const res = this.calculate(this.formula);
      if (res !== null) {
        this.result = res;
      }
    },
    finalize() {
      const res = this.calculate(this.formula);
      if (res !== null) {
        this.result = res;
        this.isResultFinal = true;
        this.checkSecret(res);
      }
    },
    calculate(expression) {
      try {
        let evalString = expression
          .replace(/×/g, '*')
          .replace(/÷/g, '/');
        evalString = evalString.replace(/(\d+(\.\d+)?)%/g, '($1/100)');
        /* eslint-disable no-new-func */
        const result = new Function('return ' + evalString)();
        if (!isFinite(result) || isNaN(result)) return 'Error';
        let formatted = parseFloat(result.toFixed(6)).toString();
        return formatted;
      } catch (e) {
        return null;
      }
    }
  }
}
</script>

<style lang="less" scoped>
/* 1. 整体容器 */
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

/* 2. 左侧显示区 */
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

/* 3. 右侧键盘区 */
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

/* 5. 核心视觉层 .btn-inner */
.btn-inner {
  flex: 1;
  margin: 3px; 
  border-radius: 6px; 
  justify-content: center; 
  align-items: center; 
}

.btn-num { background-color: #111522; }
.btn-num:active { background-color: #323232; }

.btn-op { background-color: #152944; }
.btn-op:active { background-color: #3e3e3e; }

.btn-func { background-color: #1A2332; }
.btn-func:active { background-color: #3e3e3e; }

.btn-equal { background-color: #29ee9c; }
.btn-equal:active { background-color: #009624; }


/* ★★★ 6. 文字样式无需变动 ★★★ */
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
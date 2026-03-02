//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

var script = {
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
        $falcon.navTo('tools/settings', { from: 'index' });      } else if (val.toString() === '1999') {
        $falcon.navTo('desktop', { from: 'index' });      } else if (val.toString() === '1997') {
        $falcon.navTo('tools/files', { from: 'index' });      } else if (val.toString() === '1996') {
        $falcon.navTo('tools/video', { from: 'index' });      } else if (val.toString() === '1995') {
        $falcon.navTo('tools/browser', { from: 'index' });      } else if (val.toString() === '1994') {
        $falcon.navTo('tools/keyboard', { from: 'index' });      } else if (val.toString() === '1980') {
        $falcon.navTo('apps/bilis', { from: 'index' });      }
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
};

var style_0 = { "_": {
  "wrapper": {
    "backgroundColor": "#05080F",
    "width": "100%",
    "height": "100%",
    "flexDirection": "row"
  },
  "calculator-container": {
    "flexDirection": "row",
    "width": "100%",
    "height": "100%"
  },
  "display-section": {
    "flex": 4.5,
    "justifyContent": "center",
    "alignItems": "flex-end",
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px"
  },
  "formula-text": {
    "color": "#666666",
    "fontSize": "16px",
    "marginBottom": "6px",
    "textAlign": "right",
    "width": "100%"
  },
  "result-text": {
    "color": "#ffffff",
    "fontSize": "40px",
    "fontWeight": "300",
    "textAlign": "right",
    "width": "100%"
  },
  "preview-color": {
    "color": "#888888"
  },
  "final-color": {
    "color": "#ffffff"
  },
  "keypad-section": {
    "flex": 5.5,
    "paddingTop": "6px",
    "paddingRight": "6px",
    "paddingBottom": "6px",
    "paddingLeft": "6px",
    "flexDirection": "column",
    "justifyContent": "space-between"
  },
  "row": {
    "flexDirection": "row",
    "flex": 1,
    "justifyContent": "space-between"
  },
  "btn-inner": {
    "flex": 1,
    "marginTop": "3px",
    "marginRight": "3px",
    "marginBottom": "3px",
    "marginLeft": "3px",
    "borderRadius": "6px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "btn-num": {
    "backgroundColor": "#111522",
    "backgroundColor:active": "#323232"
  },
  "btn-op": {
    "backgroundColor": "#152944",
    "backgroundColor:active": "#3e3e3e"
  },
  "btn-func": {
    "backgroundColor": "#1A2332",
    "backgroundColor:active": "#3e3e3e"
  },
  "btn-equal": {
    "backgroundColor": "#29ee9c",
    "backgroundColor:active": "#009624"
  },
  "txt-num": {
    "color": "#e2ecff",
    "fontSize": "18px"
  },
  "txt-op": {
    "color": "#409eff",
    "fontSize": "22px",
    "fontWeight": "bold"
  },
  "txt-func": {
    "color": "#8cc5ff",
    "fontSize": "16px"
  },
  "txt-equal": {
    "color": "#1A2332",
    "fontSize": "22px",
    "fontWeight": "bold"
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["wrapper"]
  }, [_c('div', {
    staticClass: ["calculator-container"]
  }, [_c('div', {
    staticClass: ["display-section"]
  }, [_c('text', {
    staticClass: ["formula-text"]
  }, [_vm._v(_vm._s(_vm.formula))]), _c('text', {
    staticClass: ["result-text"],
    class: [_vm.isResultFinal ? 'final-color' : 'preview-color']
  }, [_vm._v(_vm._s(_vm.result))])]), _c('div', {
    staticClass: ["keypad-section"]
  }, [_c('div', {
    staticClass: ["row"]
  }, [_c('div', {
    staticClass: ["btn-inner", "btn-func"],
    on: {
      "click": _vm.clear
    }
  }, [_c('text', {
    staticClass: ["txt-func"]
  }, [_vm._v("AC")])]), _c('div', {
    staticClass: ["btn-inner", "btn-func"],
    on: {
      "click": _vm.deleteChar
    }
  }, [_c('text', {
    staticClass: ["txt-func"]
  }, [_vm._v("DEL")])]), _c('div', {
    staticClass: ["btn-inner", "btn-func"],
    on: {
      "click": function($event) {
        return _vm.appendSymbol('%')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-func"]
  }, [_vm._v("%")])]), _c('div', {
    staticClass: ["btn-inner", "btn-op"],
    on: {
      "click": function($event) {
        return _vm.appendSymbol('÷')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-op"]
  }, [_vm._v("÷")])])]), _c('div', {
    staticClass: ["row"]
  }, [_c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('7')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("7")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('8')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("8")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('9')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("9")])]), _c('div', {
    staticClass: ["btn-inner", "btn-op"],
    on: {
      "click": function($event) {
        return _vm.appendSymbol('×')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-op"]
  }, [_vm._v("×")])])]), _c('div', {
    staticClass: ["row"]
  }, [_c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('4')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("4")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('5')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("5")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('6')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("6")])]), _c('div', {
    staticClass: ["btn-inner", "btn-op"],
    on: {
      "click": function($event) {
        return _vm.appendSymbol('-')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-op"]
  }, [_vm._v("-")])])]), _c('div', {
    staticClass: ["row"]
  }, [_c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('1')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("1")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('2')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("2")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('3')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("3")])]), _c('div', {
    staticClass: ["btn-inner", "btn-op"],
    on: {
      "click": function($event) {
        return _vm.appendSymbol('+')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-op"]
  }, [_vm._v("+")])])]), _c('div', {
    staticClass: ["row"]
  }, [_c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('00')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("00")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('0')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v("0")])]), _c('div', {
    staticClass: ["btn-inner", "btn-num"],
    on: {
      "click": function($event) {
        return _vm.appendNumber('.')
      }
    }
  }, [_c('text', {
    staticClass: ["txt-num"]
  }, [_vm._v(".")])]), _c('div', {
    staticClass: ["btn-inner", "btn-equal"],
    on: {
      "click": _vm.finalize
    }
  }, [_c('text', {
    staticClass: ["txt-equal"]
  }, [_vm._v("=")])])])])])])
};

var staticRenderFns=[];
render._withStripped = true;
  
const __file = 'src/pages/index/index.vue';
const _scopeId = 'data-v-1badc801';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };

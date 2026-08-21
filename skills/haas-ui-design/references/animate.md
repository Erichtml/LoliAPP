# animate — 动效（克制原则）

640x260 屏上动效要克制。一动不如一静，有意义的动效才有价值。

## 允许的场景

- **加载反馈**：loading spinner、进度条动画（`@keyframes spin` 旋转）
- **状态切换**：开关 toggle、选中态切换（opacity/transform 过渡）
- **页面过渡**：navTo 跳转（框架自带）
- **有意义的微交互**：按压 :active 反馈（视觉，非动画）

## 规则

1. `transition` 只用于 9 个支持属性（opacity/transform/background-color/color/border-color/width/height/top/left）
2. `transform` 只用 translate/scale/rotate
3. 时长 200-300ms（不要 >400ms）
4. 缓动用默认 ease 或 ease-out
5. 一屏最多一处循环动画（loading spinner）

## 反模式

- 装饰性粒子/光效动画
- 入场动画（每个元素 fade-in）
- 复杂 transform 链（translate+rotate+scale 同时）
- >400ms 的长动画
- 多元素同时动画

## 模板参考

video.vue 的 loading spinner：
```css
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.loading-spinner { animation: spin 0.8s linear infinite; }
```

reader.vue 的 toggle 开关：
```css
.toggle-switch { transition: background-color 300ms; }
```

## 参考

- `platform/haas-styles.md` — 动效子集（transition 9 属性、transform 集）
- `references/craft-floor.md` — 性能底线（动效克制）

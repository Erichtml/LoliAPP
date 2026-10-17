// Eric 原生模块的唯一静态导入点。
// 只能通过动态 import() 加载，避免在缺少系统依赖时阻断页面加载。
import EricModule from 'Eric';

export default EricModule;

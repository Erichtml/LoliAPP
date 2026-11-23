let core = null;
export function registerNativeCore(M) {
  M = M && M.default ? M.default : M;
  let candidate = M && M.AICore;
  if (typeof candidate === 'function') candidate = new candidate();
  if (!candidate || typeof candidate.invoke !== 'function' || candidate.invoke('version') !== 1) throw new Error('原生核心版本不匹配，请重新安装完整应用');
  core = candidate;
}
export function nativeCore(operation, payload) {
  if (!core) throw new Error('原生核心尚未初始化');
  if(operation==='pollStream'){const handle=payload.handle;if(!handle||typeof handle.poll!=='function')throw Error('流式句柄已失效');return core.invoke('pollEvents',{id:payload.id,events:handle.poll(),finished:handle.isFinished()});}
  return core.invoke(operation, payload);
}

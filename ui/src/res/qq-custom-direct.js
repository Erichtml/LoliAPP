import {stopQqRuntime} from './qq-native-cleanup.js';
import {makeQqScopeId} from './qq-storage-scope.js';
import {ACCOUNT_SESSION_KEY,WS_CONFIG_KEY,readStored,writeIdentityStored} from './qq-account.js';
export function normalizeDirectEndpoint(endpoint,token='') {
  const value=String(endpoint || '').trim();
  if(value.length>2048 || !/^wss?:\/\/(\[[0-9a-f:]+\]|[a-z0-9.-]+)(:[0-9]{1,5})?([/?][^\s#@]*)?$/i.test(value))throw new Error('NapCat地址无效，请填写ws://或wss://地址，不要包含账号密码');
  if(typeof token!=='string' || token.length>4096)throw new Error('NapCat访问令牌无效');
  return value;
}
export async function probeDirectNapCat({fetchModule,endpoint,token='',expectedQq,timeoutMs=8000}={}) {
  const value=normalizeDirectEndpoint(endpoint,token), expected=String(expectedQq || '');
  if(!/^\d{5,12}$/.test(expected))throw new Error('请先确认当前绑定的QQ号');
  if(!fetchModule || !fetchModule.WebSocket)throw new Error('笔端WebSocket组件不可用');
  let url=value;if(token && !/[?&]access_token=/i.test(url))url+=(url.includes('?')?'&':'?')+'access_token='+encodeURIComponent(token);
  return new Promise((resolve,reject)=>{
    let socket=null,settled=false,poll=null,timeout=null;
    const echo='loli_direct_probe_'+Date.now()+'_'+Math.random().toString(36).slice(2);
    function finish(error,payload){if(settled)return;settled=true;if(timeout)clearTimeout(timeout);if(poll)clearInterval(poll);try{if(socket)socket.close();}catch(_){}if(error)reject(new Error(error));else resolve(payload);}
    function consume(events){for(const event of events || []){
      if(settled)return;
      if(event.type==='open'){try{socket.send(JSON.stringify({action:'get_login_info',params:{},echo}));}catch(_){finish('无法向NapCat发送验证请求');}}
      else if(event.type==='error' || event.type==='close')finish('笔端无法连接NapCat，请检查网络、令牌及证书');
      else if(event.type==='message'){
        let packet;try{packet=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch(_){continue;}
        if(!packet || packet.echo!==echo)continue;
        const id=String(packet.data && packet.data.user_id || '');
        if(packet.status!=='ok' || Number(packet.retcode)!==0 || !/^\d{5,12}$/.test(id)){finish('NapCat未返回有效的登录身份');return;}
        if(id!==expected){finish('NapCat登录的QQ与当前绑定不一致，请通过换号流程处理');return;}
        finish(null,{selfId:id,nickname:String(packet.data.nickname || '')});
      }
    }}
    try {
      socket=new fetchModule.WebSocket(url,[],{verifySSL:true});
      timeout=setTimeout(()=>finish('笔端验证NapCat超时，未保存配置'),Math.max(100,Math.min(30000,Number(timeoutMs)||8000)));
      if(typeof socket.setEventCallback==='function')socket.setEventCallback(consume);
      else if(typeof socket.poll==='function')poll=setInterval(()=>{try{consume(socket.poll());}catch(_){finish('笔端连接验证失败');}},80);
      else finish('笔端WebSocket事件接口不可用');
    }catch(_){finish('笔端无法创建NapCat连接');}
  });
}
export function writeVerifiedCustomDirect({dbase,nativeStore,baseUrl,channel,endpoint,token='',verified,expectedQq}={}) {
  const value=normalizeDirectEndpoint(endpoint,token), session=readStored(dbase,ACCOUNT_SESSION_KEY) || {};
  const expected=String(expectedQq || '');
  if(!session.accountId || String(session.qqUin || '')!==expected || !verified || String(verified.selfId)!==expected || !/^\d{5,12}$/.test(expected) || !channel || !channel.id || channel.kind!=='custom-forward')throw new Error('直连配置缺少已验证的账号绑定');
  if(channel.qqUin && String(channel.qqUin)!==expected)throw new Error('通道QQ号与验证身份不一致');
  const cfg={baseUrl:String(baseUrl || '').replace(/\/+$/,''),instanceId:String(channel.id),accountId:String(session.accountId),
    direct:true,verifiedQq:expected,selfId:expected,wsUrl:value,wsToken:token,updatedAt:Date.now()};
  if(!writeIdentityStored(dbase,nativeStore,WS_CONFIG_KEY,cfg))throw new Error('直连配置未能保存');
  return cfg;
}
export function createDirectIdentityGate(expectedQq,loginEcho) {
  const expected=String(expectedQq),buffer=[];let verified=false,failed='';
  function fail(error){failed=error;verified=false;buffer.length=0;return {allow:false,error};}
  function accept(packet){
    if(failed)return {allow:false,error:failed};
    if(!packet || typeof packet!=='object')return {allow:false};
    if(packet.self_id && String(packet.self_id)!==expected)return fail('QQ_IDENTITY_MISMATCH');
    if(packet.echo===loginEcho){
      if(packet.status!=='ok' || Number(packet.retcode)!==0 || String(packet.data && packet.data.user_id || '')!==expected)return fail('QQ_IDENTITY_MISMATCH');
      verified=true;return {allow:true,replay:buffer.splice(0)};
    }
    if(verified)return {allow:true};
    if(buffer.length>=128)return fail('QQ_IDENTITY_BUFFER_FULL');
    buffer.push(packet);return {allow:false};
  }
  return {get verified(){return verified;},accept};
}

export async function stopCustomConnectionRuntime(dbase) {
  const session=readStored(dbase,ACCOUNT_SESSION_KEY) || {}, cfg=readStored(dbase,WS_CONFIG_KEY) || {};
  if(!session.accountId || !session.qqUin || !cfg.instanceId)return;
  await stopQqRuntime(makeQqScopeId({accountId:String(session.accountId),qqUin:String(session.qqUin),instanceId:String(cfg.instanceId)}));
}

export function syncVerifiedCustomAccount({dbase,nativeStore,account}={}) {
  const session=readStored(dbase,ACCOUNT_SESSION_KEY) || {};
  const id=account && typeof account.id==='string' ? account.id : '';
  const qq=String(account && account.qqUin || '');
  if(!id || (qq && !/^[0-9]{5,12}$/.test(qq)))throw new Error('缺少已验证的账号绑定');
  if((session.accountId && String(session.accountId)!==id) || (session.qqUin && String(session.qqUin)!==qq))throw new Error('账号绑定发生变化，请先返回入口完成换号或恢复');
  const updated={...session,accountId:id,qqUin:qq,updatedAt:Date.now()};
  if(!writeIdentityStored(dbase,nativeStore,ACCOUNT_SESSION_KEY,updated))throw new Error('账号绑定无法保存，请重试');
  return updated;
}

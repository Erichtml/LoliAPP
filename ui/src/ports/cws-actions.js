import {addCwsProfile,selectCwsProfile} from './cws-profiles';
import {CWS_PERMISSIONS} from './cws-config';
import {copyHostText} from '../qq/res/loli-host';
import {rcWriteAskAns} from './cc/rccws';
// Presentation state belongs to this controller, never a cross-app mailbox.
export function initCws(p,manager){
 p.rcToast=t=>manager.host.toast(t);p._cwsProfiles=manager.cwsProfiles.profiles;p._cwsProfile=manager.cwsProfiles.current;
 p._cwsView='home';p._cwsBackend='claude';p._cwsPermission='default';p._cwsNewChannel='';p._cwsNewModel='';p._cwsStack=[];p._cwsDrafts={};p._cwsAnswers={};p._cwsKxDraft='';
 try{p._cwsLight=!!p.$rccwsDbase?.read('cws_mobile_ui')?.light;}catch(e){p._cwsLight=false;}
}
function rememberDraft(p){if(!p.rcSessionId)return;const drafts={...p._cwsDrafts};drafts[p.rcSessionId]={text:p._labDraft||'',images:p.pendingRcImgs||[],files:p.pendingRcFiles||[]};p._cwsDrafts=drafts;}
function restoreDraft(p,sid){const d=p._cwsDrafts?.[sid];p._labDraft=d?.text||'';p.pendingRcImgs=d?.images||[];p.pendingRcFiles=d?.files||[];}
function show(p,key,push=true){if(push&&key!==p._labPanel)p._cwsStack=[...(p._cwsStack||[]),p._labPanel||''];p._labPanel=key;p._labOffset=0;}
function validAsk(p,m){return !!(p.rcWsConnected&&m&&!m.answered&&(p.msgs||[]).includes(m)&&(!m.sid||m.sid===p.rcSessionId));}
export async function cwsAction(manager,p,method,args,long){
 const toast=t=>manager.host.toast(t);
 if(method==='onAskReply'){
  const [m,behavior]=args;if(!validAsk(p,m)){toast('提问已失效或连接已断开');return true;}
  if(!['allow','deny'].includes(behavior))return true;
  if(!p.rcSend('ask_reply',{session_id:m.sid||p.rcSessionId,ask_id:m.askId,behavior})){toast('答复未发送，请重试');return true;}
  m.answered=true;m.answeredLabel=behavior==='allow'?'允许':'拒绝';rcWriteAskAns(p.$rccwsDbase,m.askId,behavior);return true;
 }
 if(method==='featureImage'&&p.rcSessState?.[p.rcSessionId]?.backend==='openclaw'){toast('OpenClaw 暂不支持图片附件');return true;}
 if(method==='featureMessage'){if(long){p._featureMessage=args[0];show(p,'message');}return true;}
 if(!method.startsWith('cws'))return false;
 if(method==='cwsPanel'){const key=args[0];if(key==='channels'||key==='models')p.refreshChannels();if(key==='new'){p.rcSend('backends.list',{});p._cwsPermission=CWS_PERMISSIONS[p._cwsBackend||'claude'][0][0];p._cwsNewChannel=p.rcChannel||'';p._cwsNewModel='';}show(p,key);}
 else if(method==='cwsBack'){
  const previous=(p._cwsStack||[]).slice();if(p._labPanel){p._labPanel=previous.pop()||'';p._cwsStack=previous;}
  else if(p._cwsView!=='home'){p._cwsView='home';p.kxViewActive=false;}
  else await manager.host.dispatchLoli('loliPage','desktop');p._labOffset=0;
 }
 else if(method==='cwsView'){p._cwsView=args[0];p._labPanel='';p._cwsStack=[];p._labOffset=0;p.kxViewActive=args[0]==='kaxi';if(p.kxViewActive)p.kxMarkRead();}
 else if(method==='cwsAttach'){p._labPanel='';p._cwsStack=[];await manager.action({method:args[0],args:[]});}
 else if(method==='cwsSearch'){const q=await manager.openKeyboard(p._cwsQuery||'');if(q!==null)p._cwsQuery=q;p._labOffset=0;}
 else if(method==='cwsClearSearch'){p._cwsQuery='';p._labOffset=0;}
 else if(method==='cwsSession'){
  const sid=args[0];if(long){p._cwsMenuSid=sid;show(p,'session');return true;}
  if(!p.rcWsConnected){toast('请先连接服务器');return true;}
  if(sid!==p.rcSessionId){rememberDraft(p);p.onPickSession(sid);restoreDraft(p,sid);const state=p.rcSessState?.[sid];if(state){p.turnRunning=!!state.running;if(state.channel!==undefined)p.rcChannel=state.channel;}}else p.markSessRead(sid);
  p._cwsView='chat';p.kxViewActive=false;p._labPanel='';p._cwsStack=[];p._labOffset=0;
 }
 else if(method==='cwsSessionMenu'){p._cwsMenuSid=args[0];show(p,'session');}
 else if(method==='cwsPin'){p.onToggleSessTop(args[0]);p._labPanel='';p._cwsStack=[];}
 else if(method==='cwsRename'){
  const sid=args[0],q=await manager.openKeyboard(p.rcSessState?.[sid]?.remark||p.sessTitle(sid));if(q!==null){if(!p.rcWsConnected){toast('请先连接服务器');return true;}const value=q.trim().slice(0,60);if(!p.rcSend('session.remark',{session_id:sid,remark:value})){toast('备注未发送，请重试');return true;}}
 }
 else if(method==='cwsBackend'){if(['claude','codex','openclaw'].includes(args[0])){p._cwsBackend=args[0];p._cwsPermission=CWS_PERMISSIONS[args[0]][0][0];}}
 else if(method==='cwsNew'){
  if(!p.rcWsConnected){toast('请先连接服务器');return true;}rememberDraft(p);const backend=p._cwsBackend||'claude',gateway=p._cwsGateway||(p._cwsGateways||[])[0]||'';if(backend==='openclaw'&&!gateway){toast('请先在 CWS 桥配置 OpenClaw 网关');return true;}const created=p.onNewSessionClick({backend,permission_mode:p._cwsPermission,channel:backend==='openclaw'?'':p._cwsNewChannel,model:backend==='openclaw'?'':p._cwsNewModel,gateway:backend==='openclaw'?gateway:undefined});if(created===false)return true;restoreDraft(p,p.rcSessionId);p._cwsView='chat';p.kxViewActive=false;p._labPanel='';p._cwsStack=[];p._labOffset=0;
 }
 else if(method==='cwsCompose'){
  const kx=!!args[0],q=await manager.openKeyboard(kx?p._cwsKxDraft||'':p._labDraft||'');if(q!==null){if(kx)p._cwsKxDraft=q;else p._labDraft=q;}
 }
 else if(method==='cwsSend'){
  const text=p._labDraft||'';if(!text.trim()&&!(p.pendingRcImgs||[]).length&&!(p.pendingRcFiles||[]).length)return true;
  if(!p.rcWsConnected||!p.rcSessionId){toast('请先连接并新建会话');return true;}
  const images=(p.pendingRcImgs||[]).slice(),files=(p.pendingRcFiles||[]).slice();if(p.onSendText(text)!==false){p._labDraft='';p._labOffset=0;}else{p._labDraft=text;p.pendingRcImgs=images;p.pendingRcFiles=files;}
 }
 else if(method==='cwsKxSend'){
  if(!p.rcWsConnected){toast('请先连接服务器');return true;}if(p.kxBusy){toast('卡西正在回复，请稍等');return true;}
  if(p.kxTurn(p._cwsKxDraft||'')){p._cwsKxDraft='';p._labOffset=0;}
 }
 else if(method==='cwsKxPrompt'){p._cwsKxDraft=args[0];p._labPanel='';p._cwsStack=[];p._cwsView='kaxi';p.kxViewActive=true;p.kxMarkRead();}
 else if(method==='cwsTheme'){p._cwsLight=!p._cwsLight;p.$rccwsDbase?.write('cws_mobile_ui',{light:p._cwsLight});}
 else if(method==='cwsChannel'){if((p._cwsStack||[]).includes('new')){p._cwsNewChannel=args[0];show(p,'models');}else{p.applyChannel(args[0]);show(p,'models');}}
 else if(method==='cwsModel'){if((p._cwsStack||[]).includes('new')){p._cwsNewModel=args[0];p._labPanel='new';p._cwsStack=[''];}else{p.applyBoundModel(args[0]);p._labPanel='';p._cwsStack=[];}}
 else if(method==='cwsOption'){
  const [m,qi,label]=args;if(!validAsk(p,m)){toast('提问已失效或连接已断开');return true;}const q=m.questions?.[qi];if(!q||(q.options||[]).every(o=>(typeof o==='string'?o:o.label)!==label))return true;
  const selected={...(p._cwsAnswers?.[m.askId]||{})},old=selected[qi]||[];selected[qi]=q.multiSelect?(old.includes(label)?old.filter(l=>l!==label):old.concat(label)):[label];p._cwsAnswers={...p._cwsAnswers,[m.askId]:selected};
 }
 else if(method==='cwsAnswer'){
  const m=args[0];if(!validAsk(p,m)){toast('提问已失效或连接已断开');return true;}const selected=p._cwsAnswers?.[m.askId]||{},answers={};
  for(let i=0;i<(m.questions||[]).length;i++){const q=m.questions[i],values=selected[i]||[];if(!values.length){toast('请完成每一道选择');return true;}answers[q.question]=values.join(', ');}
  if(!p.rcSend('ask_reply',{session_id:m.sid||p.rcSessionId,ask_id:m.askId,behavior:'allow',updatedInput:{answers}})){toast('答复未发送，请重试');return true;}
  m.answered=true;m.answeredLabel=Object.keys(answers).map(k=>answers[k]).join(' / ');rcWriteAskAns(p.$rccwsDbase,m.askId,'allow');const next={...p._cwsAnswers};delete next[m.askId];p._cwsAnswers=next;
 }
 else if(method==='cwsMemoDone'){const result=p.kxExecTool('memo_done',{id:args[0]});toast(result?.ok?'已完成':result?.error||'操作失败');}
 else if(method==='cwsAddServer'){await addCwsProfile(manager);}
 else if(method==='cwsServer'){await selectCwsProfile(manager,args[0]);}
 else if(method==='cwsPermission'){const backend=p._labPanel==='permissions-new'?p._cwsBackend:(p.rcSessState?.[p.rcSessionId]?.backend||'claude'),mode=args[0];if(!(CWS_PERMISSIONS[backend]||[]).some(a=>a[0]===mode))return true;if(p._labPanel==='permissions-new')p._cwsPermission=mode;else if(p.rcWsConnected&&p.rcSend('set_permission',{session_id:p.rcSessionId,mode}))p.setSessState(p.rcSessionId,{permission_mode:mode});else toast('权限修改未发送');p._labPanel=p._labPanel==='permissions-new'?'new':'info';p._cwsStack=[''];}
 else if(method==='cwsGateway'){p._cwsGateway=args[0];p._labPanel='new';p._cwsStack=[''];}
 else if(method==='cwsNewModelInput'){const q=await manager.openKeyboard(p._cwsNewModel||'');if(q!==null){p._cwsNewModel=q.trim();p._labPanel='new';p._cwsStack=[''];}}
 else if(method==='cwsCopy'){await copyHostText(args[0]?.text||args[0]?.content||'');toast('已复制');}
 else if(method==='cwsExpand'){const m=args[0];m._cwsExpanded=!m._cwsExpanded;}
 else if(method==='cwsExpandMarkdown'){const m=args[0];p.onMdLineTap(m,{variant:'more'});}
 else if(method==='cwsRegenerate'){
  if(p.turnRunning){toast('请等待当前回复完成');return true;}if(!p.rcWsConnected||!p.rcSessionId){toast('请先连接服务器');return true;}
  const last=(p.msgs||[]).slice().reverse().find(m=>m.role==='user'&&String(m.text||'').trim());if(last){const images=p.pendingRcImgs,files=p.pendingRcFiles;p.pendingRcImgs=[];p.pendingRcFiles=[];try{p.onSendText(last.text);}finally{p.pendingRcImgs=images;p.pendingRcFiles=files;}}
 }
 else if(method==='cwsUpdate'){const updater=manager.host._loli?.updater;if(updater){await updater.check(true);toast(updater.message);}else toast('更新服务尚未就绪');}
 else if(method==='cwsAbout')toast('CWS 词典笔原生客户端 · 与 CWS 桥连接');
 return true;
}

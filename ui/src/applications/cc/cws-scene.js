import {inputBottom,inputField} from '../../components/input-field';
import {toast} from '../../components/feedback';
import {APP_VERSION} from '../../system/app-version';
import {CWS_PERMISSIONS} from './cws-config';
import {rckxAlarmsRead,rckxMemosRead} from './rckx';
// CWS mobile presentation, adapted to the pen's native display list.
// Theme and geometry follow cws-client/lib/main.dart; no second transport/timer.
import {Scene} from '../../components/scene';
import {cwsTimeline} from './cws-layout';
export const CWS_THEMES={
 dark:{bg:'#09090B',card:'#16161A',dim:'#9D9DA7',ink:'#F4F4F5',inset:'#101014',btn:'#26262B',line:'#232328',user:'#2A2A2F',kx:'#1F1F24',avatar:'#1E1E23',red:'#F87171',green:'#4ADE80',err:'#2E1412',accent:'#F4F4F5',on:'#18181B'},
 light:{bg:'#FAFAFA',card:'#FFFFFF',dim:'#6F6F79',ink:'#18181B',inset:'#F4F4F5',btn:'#EBEBEE',line:'#E4E4E7',user:'#EBEBEE',kx:'#F4F4F5',avatar:'#E4E4E7',red:'#E5484D',green:'#30A46C',err:'#FBEAE7',accent:'#18181B',on:'#FFFFFF'}
};
const act=(method,...args)=>({method,args});
function hit(s,x,y,w,h,m,...args){s.hit(x,y,w,h,'portAction',act(m,...args));}
function t(s,value,x,y,w,h=24,size=14,color,extra={}){s.text(value,x,y,w,h,size,color||s.c.ink,{valign:'center',...extra});}
function icon(s,g,x,y,m,...args){s.icon(g,x+12,y+12,18,s.c.dim);hit(s,x,y,42,42,m,...args);}
function button(s,label,x,y,w,m,args=[],active=false){s.rect(x,y,w,36,active?s.c.accent:s.c.btn,18);t(s,label,x+8,y,w-16,36,13,active?s.c.on:s.c.ink,{align:'center'});hit(s,x,y,w,36,m,...args);}
function offset(p,total,body){p._labMax=Math.max(0,total-body);p._labOffset=Math.max(0,Math.min(p._labMax,p._labOffset||0));return p._labOffset;}
function title(p,sid){return p.sessTitle?p.sessTitle(sid):(p.rcSessState||{})[sid]?.title||sid||'新会话';}
export function cwsGroups(p,now=Date.now()){
 const q=String(p._cwsQuery||'').trim().toLowerCase(),states=p.rcSessState||{},pins=p.rcSessTopList||[],groups=[[],[],[],[],[]];
 const midnight=new Date(now);midnight.setHours(0,0,0,0);
 const ids=(p.orderedSessionHistory||p.rcSessionHistory||[]).map(r=>typeof r==='string'?r:r.session_id||r.sid||r.id).filter(Boolean);
 const unique=Array.from(new Set(ids));unique.sort((a,b)=>Number(states[b]?.lastTime||states[b]?.lastTurn*1000||0)-Number(states[a]?.lastTime||states[a]?.lastTurn*1000||0));
 for(const sid of unique){if(q&&!String(title(p,sid)+' '+(states[sid]?.lastText||'')).toLowerCase().includes(q))continue;const at=Number(states[sid]?.lastTime||states[sid]?.lastTurn*1000||0),age=(midnight.getTime()-at)/86400000;const g=pins.includes(sid)?0:age<=0?1:age<=1?2:age<7?3:4;groups[g].push(sid);}
 groups[0].sort((a,b)=>pins.indexOf(a)-pins.indexOf(b));return ['置顶','今天','昨天','7 天内','更早'].map((label,i)=>({label,ids:groups[i]})).filter(g=>g.ids.length);
}
function header(s,p,view){
 if(view==='home'||view==='kaxi'){
  if(view==='home'){s.rect(16,20,6,6,p.rcWsConnected?s.c.green:s.c.red,3);hit(s,0,0,42,44,'cwsBack');}
  else icon(s,'chevron',2,1,'cwsView','home');
  const x=(s.w-112)/2;s.rect(x,7,112,32,s.c.inset,16);
  ['会话','卡西'].forEach((label,i)=>{const on=(view==='kaxi')===!!i;if(on)s.rect(x+3+i*53,10,53,26,s.c.accent,13);t(s,label,x+3+i*53,9,53,28,13,on?s.c.on:s.c.dim,{align:'center'});hit(s,x+3+i*53,6,53,36,'cwsView',i?'kaxi':'home');});
  if(view==='home'){icon(s,'settings',s.w-84,1,'cwsPanel','settings');icon(s,'add',s.w-42,1,'cwsPanel','new');}
  else icon(s,'cws-alarm',s.w-44,1,'cwsPanel','kaxi-tools');
 }else{
  icon(s,'chevron',2,1,'cwsView','home');t(s,title(p,p.rcSessionId),48,4,s.w-96,36,15,s.c.ink,{align:'center',weight:600});
  if(p.turnRunning)s.rect(s.w-51,18,6,6,s.c.green,3);icon(s,'settings',s.w-44,1,'cwsPanel','info');
 }
}
function home(s,p){
 const W=s.w,H=s.h,error=!p.rcWsConnected&&(p._labError||p.rcStatusMessage),extra=error?30:0;
 if(error){s.rect(0,46,W,28,s.c.err);t(s,error,12,47,W-24,26,11,s.c.red);hit(s,0,46,W,28,'onConnectClick');}
 const sy=54+extra;s.rect(14,sy,W-28,38,s.c.inset,19);s.icon('search',28,sy+10,18,s.c.dim);t(s,p._cwsQuery||'搜索对话内容…',54,sy,W-88,38,14,s.c.dim);hit(s,14,sy,W-28,38,'cwsSearch');
 if(p._cwsQuery)icon(s,'close',W-52,sy-2,'cwsClearSearch');
 const top=sy+46,body=H-top-50,groups=cwsGroups(p),total=groups.reduce((n,g)=>n+28+g.ids.length*48,0),off=offset(p,total,body);let y=top-off;
 s.withClip([0,top,W,body],()=>{for(const group of groups){if(y+28>=top&&y<top+body)t(s,group.label,18,y,W-36,28,12,s.c.dim);y+=28;
  for(const sid of group.ids){if(y+48>=top&&y<top+body){const state=(p.rcSessState||{})[sid]||{},backend=state.backend==='codex'?'Codex':state.backend==='openclaw'?'OpenClaw':'Claude Code',bw=backend==='Claude Code'?69:backend==='OpenClaw'?62:44;
   const pinned=(p.rcSessTopList||[]).includes(sid);if(pinned)s.icon('cws-pin',18,y+18,12,s.c.dim);t(s,title(p,sid),pinned?35:18,y+3,W-bw-(pinned?83:66),42,15,s.c.ink,{weight:500});hit(s,8,y,W-16,48,'cwsSession',sid);
   s.rect(W-bw-46,y+15,bw,19,s.c.inset,5);t(s,backend,W-bw-43,y+15,bw-6,19,9,s.c.dim,{align:'center'});if(state.running||state.unread)s.rect(W-39,y+21,6,6,state.running?s.c.green:s.c.red,3);icon(s,'more',W-34,y+3,'cwsSessionMenu',sid);
  }y+=48;}
 }});
 if(!groups.length)empty(s,p._cwsQuery?'没有匹配的会话':'还没有会话',p._cwsQuery?'换个关键词试试':'点右上 ＋ 新建一个',top,body,'chat');
 s.rect(0,H-48,W,1,s.c.line);s.rect(16,H-41,34,34,s.c.avatar,17);s.icon('monitor',24,H-33,18,s.c.dim);t(s,serverName(p),60,H-44,W-104,40,13);icon(s,'more',W-44,H-45,'cwsPanel','servers');
}
function serverName(p){try{return p.rcWsUrl?String(p.rcWsUrl).replace(/^wss?:\/\//,'').replace(/\/.*$/,''):'未配置服务器';}catch(e){return '服务器';}}
function empty(s,label,sub,top,body,g='chat'){
 const compact=body<220,cy=top+Math.max(0,(body-(compact?68:128))/2),size=compact?36:60;
 s.rect((s.w-size)/2,cy,size,size,g==='cws-brand'?s.c.accent:g==='cws-kaxi'?s.c.kx:s.c.inset,size/2);if(g==='cws-brand')t(s,'C',(s.w-size)/2,cy,size,size,compact?20:30,s.c.on,{align:'center',weight:700});else if(g==='cws-kaxi')t(s,'卡',(s.w-size)/2,cy,size,size,compact?18:26,s.c.green,{align:'center',weight:700});else s.icon(g,s.w/2-12,cy+size/2-12,24,s.c.dim);
 t(s,label,16,cy+size+6,s.w-32,28,compact?14:16,s.c.ink,{align:'center',weight:600});if(!compact)t(s,sub,18,cy+size+36,s.w-36,38,12,s.c.dim,{align:'center',wrap:true});
}
function composer(s,p,kaxi){
 const W=s.w,H=s.composerBottom,wide=W>500,imgs=p.pendingRcImgs||[],files=p.pendingRcFiles||[],count=kaxi?0:imgs.length+files.length,cardH=wide?68:104,extra=count?30:0,y=H-cardH-extra-10;
 s.rect(12,y,W-24,cardH+extra,s.c.card,22);
 if(count){t(s,'附件 '+count+' · 点按管理',26,y+2,W-52,28,12,s.c.dim);hit(s,20,y,W-40,30,'cwsPanel','attachments');}
 const dy=y+extra;inputField(s,'cws-message',kaxi?p._cwsKxDraft:p._labDraft,'发消息…',26,dy+4,wide?W-230:W-52,36,14,s.c.ink,s.c.dim);hit(s,20,dy+2,wide?W-230:W-40,40,'cwsCompose',kaxi);
 const by=wide?dy+15:dy+58;
 if(!kaxi){const mw=wide?Math.min(230,W-250):Math.max(82,W-174);s.rect(24,wide?dy+41:by,mw,wide?22:30,s.c.inset,15);t(s,p.channelBoundModel?.(p.rcChannel)||p.rcChannel||'默认模型',33,wide?dy+40:by,mw-18,wide?24:30,11,s.c.dim);hit(s,24,wide?dy+37:by-3,mw,wide?30:36,'cwsPanel','channels');}
 if(!kaxi)icon(s,'add',W-146,by-4,'cwsPanel','attach-menu');
 // Pen has no streaming microphone API: show supported image attachment instead.
 if(!kaxi)icon(s,'image',W-104,by-4,'featureImage');
 const running=kaxi?p.kxBusy:p.turnRunning,ready=!!String(kaxi?p._cwsKxDraft||'':p._labDraft||'').trim()||count>0;
 s.rect(W-62,by-2,38,38,running?s.c.err:ready?s.c.accent:s.c.btn,19);s.icon(running?'cws-stop':'cws-send',W-52,by+8,18,running?s.c.red:ready?s.c.on:s.c.dim);hit(s,W-64,by-4,42,42,kaxi?'cwsKxSend':running?'featureStop':'cwsSend');
 return y-8;
}
function chat(s,p,kaxi){
 const bottom=composer(s,p,kaxi),error=!p.rcWsConnected?'连接断开，点按重试':p._labError||'',top=error?78:50,body=bottom-top,W=s.w,messages=kaxi?(p.kxLog||[]):p.msgs||[];
 p._labReverse=true;
 if(error){s.rect(0,46,W,28,s.c.err);t(s,error,12,47,W-24,26,11,s.c.red);hit(s,0,46,W,28,'onConnectClick');}
 if(!messages.length){empty(s,kaxi?'我是卡西，你的管家':'你好，我能帮什么忙吗？',kaxi?'看会话、记备忘、设提醒':'点下方输入框开始',top,body,kaxi?'cws-kaxi':'cws-brand');p._labMax=0;return;}
 const layout=cwsTimeline(p,messages,W-32,body),pad=Math.max(0,body-layout.total);
 s.withClip([8,top,W-16,body],()=>{for(const row of layout.rows){const {m,c}=row,y=top+pad+row.y-layout.scroll,self=m.role==='user',minor=['tool','sys','trigger','workdiv'].includes(m.role),x=self?28:16,w=self?W-44:W-32;
  if(self||kaxi&&!minor)s.rect(x,y,w,row.h-10,self?s.c.user:s.c.kx,self?20:16);
  if(minor&&!m._cwsExpanded){t(s,(m.role==='tool'?'› ':'')+String(m.text||m.inputSummary||'执行中…').replace(/\s+/g,' '),x+8,y,w-16,28,12,s.c.dim);hit(s,x,y,w,row.h,'cwsExpand',m);continue;}
  const lineY=y+12+(c.reason?28:0);if(c.reason)t(s,'思考过程 · '+c.reason.replace(/\s+/g,' ').slice(-60),x+12,y+3,w-24,26,11,s.c.dim);
  for(const line of c.lines){const ly=lineY+line.y;if(ly+line.h<top||ly>top+body)continue;
   if(line.type==='code')s.rect(x+6,ly,w-12,line.h,s.c.inset,0);
   if(line.type==='hr'){s.rect(x+12,ly+4,w-24,1,s.c.line);continue;}
   t(s,line.text,x+12,ly,w-24,line.h,line.size,line.type==='code'||line.variant==='quote'?s.c.dim:s.c.ink,{valign:'top',lineHeight:line.h,weight:line.variant?.startsWith('heading')?600:400});
   if(line.more)hit(s,x+8,ly,w-16,line.h,'cwsExpandMarkdown',m);
  }
  // Specific rich-text actions take precedence over the full message region.
  hit(s,x,y,w,c.h,'featureMessage',m);
  for(const line of c.lines)if(line.more)hit(s,x+8,lineY+line.y,w-16,line.h,'cwsExpandMarkdown',m);
  if(row.actions){icon(s,'copy',x+2,y+c.h,'cwsCopy',m);if(!kaxi)icon(s,'refresh',x+w-42,y+c.h,'cwsRegenerate');}
  if(row.controls){
   let cy=y+c.h;
   const waiting=!!m.pendingEcho;
   if(row.options.length){
    for(let qi=0;qi<row.options.length;qi++){
     const q=row.options[qi];
     for(const line of q.prompt){if(cy+20>=top&&cy<bottom)t(s,line,x+10,cy,w-20,20,13,s.c.dim);cy+=20;}
     cy+=10;
     for(const option of q.choices){
      if(cy+option.h>=top&&cy<bottom){
       const selected=(p._cwsAnswers?.[m.askId]?.[qi]||[]).includes(option.label);
       s.rect(x+8,cy,w-16,option.h,selected?s.c.accent:s.c.btn,12);
       t(s,selected?'✓':'○',x+16,cy+6,16,19,12,selected?s.c.on:s.c.dim);
       option.labels.forEach((line,i)=>t(s,line,x+38,cy+7+i*19,w-46,19,13,selected?s.c.on:s.c.ink));
       option.description.forEach((line,i)=>t(s,line,x+38,cy+7+option.labels.length*19+i*17,w-46,17,12,selected?s.c.on:s.c.dim));
       if(!waiting)hit(s,x+8,cy,w-16,option.h,'cwsOption',m,qi,option.label);
      }
      cy+=option.h+8;
     }
    }
    if(waiting)t(s,'正在提交…',x+8,cy,w-16,36,13,s.c.dim,{align:'center'});
    else button(s,'提交选择',x+8,cy,w-16,'cwsAnswer',[m],true);
   }else if(waiting)t(s,'正在提交…',x+8,cy,w-16,36,13,s.c.dim,{align:'center'});
   else if(m.kind==='question')t(s,'没有可用选项',x+8,cy,w-16,36,13,s.c.dim);
   else{
    button(s,'拒绝',x+8,cy,(w-24)/2,'onAskReply',[m,'deny']);
    button(s,'允许',x+w/2+4,cy,(w-24)/2,'onAskReply',[m,'allow'],true);
   }
  }
 }});
 if(p._labOffset>40){s.rect(W-52,bottom-44,34,34,s.c.btn,17);icon(s,'down',W-56,bottom-48,'cwsBottom');}
 if(kaxi&&p.kxBusy)t(s,p.kxBusyText?.()||'卡西正在思考…',20,bottom-27,W-40,24,11,s.c.dim);
}
function attachmentMenu(s,p){
 s.blockInput();hit(s,0,0,s.w,s.h,'cwsBack');
 const w=Math.min(236,s.w-24),x=s.w-w-12,y=s.h-(s.w>500?180:216);
 s.rect(x,y,w,92,s.c.btn,18);
 [['image','相册图片','featureImage'],['file','文件附件','featureFile']].forEach(([g,label,m],i)=>{s.icon(g,x+16,y+14+i*42,18,s.c.dim);t(s,label,x+46,y+3+i*42,w-60,42,14);hit(s,x,y+i*44,w,44,'cwsAttach',m);});
}
function panel(s,p,key){
 const W=s.w,H=s.h,c=s.c,staging=(p._cwsStack||[]).includes('new'),activeChannel=staging?p._cwsNewChannel:p.rcChannel;
 s.blockInput();s.rect(0,0,W,H,c.bg);icon(s,'chevron',2,1,'cwsBack');
 const names={settings:'设置',servers:'服务器管理',channels:'渠道与模型',models:'选择模型',attachments:'待发送附件',new:'新建会话',info:'会话信息','kaxi-tools':'闹钟与备忘',session:'会话操作',message:'消息', 'attach-menu':'添加附件',gateways:'选择网关','permissions-new':'新会话权限',permissions:'工具权限'};
 t(s,names[key]||'CWS',48,4,W-96,36,16,c.ink,{align:'center',weight:600});
 const rows=[];const section=label=>rows.push({section:label});const row=(label,value,m,...args)=>rows.push({label,value,m,args});
 if(key==='settings'){
  section('连接');row('服务器管理',(p._cwsProfiles||[]).length+' 台','cwsPanel','servers');row('上游渠道',(p.rcChannels||[]).length+' 个','cwsPanel','channels');row('默认上游',p.rcChannel||'机器默认','cwsPanel','channels');
  section('关于');row('检查更新','v'+APP_VERSION,'cwsUpdate');row('客户端','词典笔原生版','cwsAbout');row('连接状态',p.rcWsConnected?'已连接':'未连接','onConnectClick');row('断开连接','','onDisconnectClick');
 }else if(key==='servers'){
  section('服务器');for(const profile of p._cwsProfiles||[])row(profile.name,profile.id===p._cwsProfile?'✓':'','cwsServer',profile.id);row('添加服务器','','cwsAddServer');section('当前服务器');row('服务器地址',p.rcWsUrl||'点按配置','featureField','rcWsUrl');row('访问令牌',p.rcToken?'已设置':'未设置','featureField','rcToken');row(p.rcWsConnected?'重新连接':'连接服务器','','onConnectClick');row('同步远程会话','','onRefreshSessions');
 }else if(key==='new'){
  section('会话类型');for(const [b,label] of [['claude','Claude Code'],['codex','Codex'],['openclaw','OpenClaw']])row(label,p._cwsBackend===b?'✓':'','cwsBackend',b);
  section('配置');if(p._cwsBackend==='openclaw')row('网关',p._cwsGateway||(p._cwsGateways||[])[0]||'未配置','cwsPanel','gateways');else{row('上游渠道',p._cwsNewChannel||'默认','cwsPanel','channels');row('模型',p._cwsNewModel||'后端默认','cwsNewModelInput');}row('权限',(CWS_PERMISSIONS[p._cwsBackend||'claude'].find(a=>a[0]===p._cwsPermission)||[])[1]||'默认','cwsPanel','permissions-new');row('创建会话','','cwsNew');
 }else if(key==='info'){
  const state=(p.rcSessState||{})[p.rcSessionId]||{};section('当前会话');row('名称',title(p,p.rcSessionId),'cwsRename',p.rcSessionId);row('类型',state.backend||'claude','cwsAbout');row('渠道',state.channel||p.rcChannel||'默认','cwsPanel','channels');row('模型',state.model||p.channelBoundModel?.(p.rcChannel)||'默认','cwsPanel','models');row('工具权限',state.permission_mode||'默认','cwsPanel','permissions');row('置顶',p.sessTop?.(p.rcSessionId)?'已置顶':'未置顶','onToggleSessTop',p.rcSessionId);
 }else if(key==='session'){
  const sid=p._cwsMenuSid;section(title(p,sid));row(p.sessTop?.(sid)?'取消置顶':'置顶会话','','cwsPin',sid);row('修改备注','','cwsRename',sid);row('打开会话','','cwsSession',sid);
 }else if(key==='channels'){
  section('上游渠道');row('机器默认',!activeChannel?'✓':'','cwsChannel','');for(const ch of p.rcChannels||[])row(ch.label||ch.name,activeChannel===ch.name?'✓':'','cwsChannel',ch.name);section('管理');row('刷新渠道','','refreshChannels');row('选择模型',p.channelBoundModel?.(p.rcChannel)||'默认','cwsPanel','models');row('新增渠道','','addChannel');row('编辑当前渠道','','editChannel',p.rcChannel);
 }else if(key==='models'){
  section('当前渠道 · '+(activeChannel||'机器默认'));row('后端默认',!(staging?p._cwsNewModel:p.channelBoundModel?.(activeChannel))?'✓':'','cwsModel','');for(const m of p.channelModelList?.(activeChannel)||[])row(m,m===(staging?p._cwsNewModel:p.channelBoundModel?.(activeChannel))?'✓':'','cwsModel',m);row('自定义模型','',staging?'cwsNewModelInput':'bindModel');if(!staging)row('拉取模型列表','','pullModels');
 }else if(key==='attachments'){
  section('点按移除');(p.pendingRcImgs||[]).forEach((f,i)=>row('图片 '+(i+1),'移除','featureRemoveImage',i));(p.pendingRcFiles||[]).forEach((f,i)=>row(f.name||'文件','移除','featureRemoveFile',i));if(rows.length===1)row('暂无附件','','cwsAbout');row('添加图片','','featureImage');row('添加文件','','featureFile');
 }else if(key==='attach-menu'){row('相册图片','','featureImage');row('文件附件','','featureFile');}
 else if(key==='gateways'){section('OpenClaw');for(const g of p._cwsGateways||[])row(g,p._cwsGateway===g?'✓':'','cwsGateway',g);if(!(p._cwsGateways||[]).length)row('桥上尚未配置网关','','cwsAbout');}
 else if(key==='permissions'||key==='permissions-new'){const backend=key==='permissions-new'?p._cwsBackend:(p.rcSessState?.[p.rcSessionId]?.backend||'claude'),selected=key==='permissions-new'?p._cwsPermission:p.rcSessState?.[p.rcSessionId]?.permission_mode;section('权限等级 · '+backend);for(const [mode,label] of CWS_PERMISSIONS[backend]||[])row(label,selected===mode?'✓':'','cwsPermission',mode);}
 else if(key==='message'){row('复制内容','','featureCopy');}
 else if(key==='kaxi-tools'){let alarms=[],memos=[];try{alarms=rckxAlarmsRead(p.$rccwsDbase);memos=rckxMemosRead(p.$rccwsDbase).filter(m=>!m.done);}catch(e){}section('闹钟');for(const a of alarms)row(a.label||'提醒',new Date(a.at).toLocaleTimeString().slice(0,5),'cwsKxPrompt','取消闹钟 '+a.id);if(!alarms.length)row('暂无闹钟','','cwsAbout');section('备忘');for(const m of memos)row(m.text,'完成','cwsMemoDone',m.id);section('卡西助手');row('添加提醒','','cwsKxPrompt','帮我设置一个提醒：');row('记录备忘','','cwsKxPrompt','帮我记一条备忘：');row('查看闹钟与备忘','','cwsKxPrompt','列出我的所有闹钟和未完成备忘');}
 const rowH=W>500?42:54,sectionH=W>500?26:34;
 const total=rows.reduce((n,r)=>n+(r.section?sectionH:rowH),0)+16,off=offset(p,total,H-52);let y=52-off;
 s.withClip([12,48,W-24,H-50],()=>rows.forEach((r,i)=>{
  const rh=r.section?sectionH:rowH;
  if(!r.section&&(i===0||rows[i-1].section)){let count=1;while(i+count<rows.length&&!rows[i+count].section)count++;if(y+count*rowH>=48&&y<H)s.rect(14,y,W-28,count*rowH,c.card,16);}
  if(y+rh>=48&&y<H){if(r.section)t(s,r.section,18,y+2,W-36,sectionH-2,11,c.dim);else{
   if(i>0&&!rows[i-1].section)s.rect(32,y,W-64,1,c.line);const wide=W>500,vw=wide?Math.min(460,W/2):Math.min(110,W*.4);
   t(s,r.label,28,y+1,W-vw-64,rowH-2,14);t(s,r.value,W-vw-34,y+1,vw,rowH-2,11,c.dim,{align:'right'});s.icon('cws-next',W-30,y+(rowH-12)/2,12,c.dim);hit(s,14,y,W-28,rowH,r.m,...r.args);
  }}y+=rh;
 }));
}
export function cwsScene(v,p){
 const portrait=v._loli?.orientation==='portrait',s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;s.composerBottom=inputBottom(v,s,'cws-message');s.c=CWS_THEMES[s.appearance];s.rect(0,0,s.w,s.h,s.c.bg);
 const view=p._cwsView||(p.rcSessionId?'chat':'home');p._labReverse=false;
 s.group('loli-page','cws:'+view+':'+(p._labPanel||'')+':'+(p.rcSessionId||'')+':'+(p._cwsProfile||''),()=>{
 header(s,p,view);
 if(p._labPanel==='attach-menu'){attachmentMenu(s,p);}
 else if(p._labPanel){panel(s,p,p._labPanel==='history'?'home':p._labPanel);if(p._labPanel==='history'){s.commands=[];s.hits=[];s.rect(0,0,s.w,s.h,s.c.bg);header(s,p,'home');home(s,p);}}
 else if(view==='home')home(s,p);else chat(s,p,view==='kaxi');
 });
 toast(s,v._toast);
 return s;
}

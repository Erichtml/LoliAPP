import {Scene} from './scene';
import {textMetricsRevision} from './text-layout';
import {textRows} from './keyboard-text';
import {paintFocusedInput,PORTRAIT_KEYBOARD_TOP} from './input-field';
import {uiColors} from './theme';
const SLIDE_MS=210;

export function keyboardScene(k){
 const portrait=!!k.portrait,s=new Scene(portrait?280:936,portrait?936:280),dark=k.systemAppearance?!s.light:k.dark!==false;
 const palette=dark?{
  ink:'#f8f7fb',muted:'#c0bccb',background:'#1d1b23',board:'#2c2935',cap:'#4d495a',utility:'#393544',
  active:'#514563',accent:'#eadbff',pressed:'#6a5c81',line:'#ffffff24',warning:'#ffb3b0',
  edge:'#201d29',primary:'#d8c3fc',primaryInk:'#2f2144',tray:'#25222d'
 }:{
  ink:'#24222c',muted:'#585266',background:'#f5f3f9',board:'#e2dfe9',cap:'#ffffff',utility:'#ccc7d7',
  active:'#ded3f2',accent:'#502d7b',pressed:'#c2afdf',line:'#26203926',warning:'#9c333a',
  edge:'#b6afc3',primary:'#63448c',primaryInk:'#ffffff',tray:'#edeaf3'
 };
 const {ink,muted,background,board,cap,utility,active,accent,pressed,line,warning,edge,primary,primaryInk,tray}=palette;
 const left=portrait?8:288,width=s.w-left-8,top=portrait?734:106,step=portrait?44:42,bottomY=top+3*step,bottomH=portrait?47:44,cell=width/10;
 s.portrait=portrait;s.light=!dark;
 if(portrait){
  s.rect(0,PORTRAIT_KEYBOARD_TOP,s.w,s.h-PORTRAIT_KEYBOARD_TOP,board,16);
  s.rect(0,s.h-16,s.w,16,board);
 }else{
  s.rect(0,0,s.w,s.h,background);
  s.rect(left-8,25,s.w-left+8,s.h-25,board);
 }
 const text=(value,x,y,w,h,size=14,color=ink,extra={})=>s.text(String(value??''),x,y,w,h,size,color,{align:'center',valign:'center',...extra});
 const hit=(x,y,w,h,key,value)=>s.hit(x,y,w,h,'portAction',{method:'canvasKeyboard',args:[key,value]});
 const held=Array.from(k.touches?.values?.()||[]).filter(t=>!t.cancelled&&t.hit);
 const keycap=(x,y,w,h,fill,raised=false)=>{
  const down=held.some(({hit:r})=>Math.abs(x-r.x)<.01&&Math.abs(y-r.y)<.01&&Math.abs(w-r.w)<.01&&Math.abs(h-r.h)<.01);
  const inset=raised?(portrait?2.5:4):2;
  const height=h-(raised?7:4),radius=Math.min(raised?7:9,height/2);
  if(raised&&!down)s.rect(x+inset,y+4,w-2*inset,height,edge,radius);
  if(fill||down)s.rect(x+inset,y+(raised&&down?4:2),w-2*inset,height,down?pressed:fill,radius);
 };
 const key=(label,x,y,w,h,action,value,icon,style={})=>{
  const {fill,color=ink,size=portrait?15:16,raised=!!fill&&y>=top&&y<bottomY+bottomH}=style;
  keycap(x,y,w,h,fill,raised);
  const labelY=raised?y-1:y;
  if(icon){const z=Math.min(portrait?20:21,w-8,h-8);s.icon(icon,x+(w-z)/2,labelY+(h-z)/2,z,color);}
  else if(Array.from(label).length===1)text(label,x+1,labelY,w-2,h,size,color);
  else text(label,x+4,labelY,w-8,h,size,color);
  hit(x,y,w,h,action,value);
 };
 if(!portrait){
  const headerY=28,headerH=36;
  key('取消',12,headerY,58,headerH,'cancel',null,null,{fill:utility});
  key('完成',204,headerY,64,headerH,'done',null,null,{fill:active,color:accent});
  const px=18,py=92,pw=244,ph=124;
  const source=String(k.text||''),cursor=k.cursor==null?source.length:k.cursor;
  if(source.length>20&&!k.password)text(String(source.length),78,headerY,118,headerH,12,muted);
  s.rect(12,py-6,256,ph+12,dark?'#202020':'#ffffff',8);
  text(k.password?'密码':k.placeholder||'编辑文本',px,py-27,pw,19,12,muted,{align:'left'});
  const metricsRevision=textMetricsRevision();
  if(k._editorSource!==source||k._editorWidth!==pw||k._editorPassword!==k.password||k._editorMetrics!==metricsRevision){k.editorRows=textRows(source,pw,17,k.password);k._editorSource=source;k._editorWidth=pw;k._editorPassword=k.password;k._editorMetrics=metricsRevision;k.followCursor=true;}
  if(k.editorRect?.h!==ph)k.followCursor=true;
  const rows=k.editorRows;let rowIndex=rows.findIndex((r,i)=>cursor>=r.start&&(cursor<=r.end||i===rows.length-1));if(rowIndex<0)rowIndex=rows.length-1;
  const maxOffset=Math.max(0,rows.length*26-ph);if(k.followCursor||k.textOffset==null){const old=k.textOffset||0;k.textOffset=Math.max(0,Math.min(maxOffset,rowIndex*26<old?rowIndex*26:(rowIndex+1)*26>old+ph?(rowIndex+1)*26-ph:old));k.followCursor=false;}
  k.textOffset=Math.max(0,Math.min(maxOffset,k.textOffset||0));k.editorRect={x:px,y:py,w:pw,h:ph};
  const start=Math.floor(k.textOffset/26),range=k.range?k.range():[cursor,cursor];
  s.withClip([px,py,pw,ph],()=>{
   for(let i=start;i<Math.min(rows.length,start+Math.ceil(ph/26)+1);i++){
    const row=rows[i],y=py+i*26-k.textOffset;
    for(const c of row.cells){if(c.start>=range[0]&&c.end<=range[1]&&range[0]!==range[1])s.rect(px+c.x,y,c.w,26,active);text(c.label,px+c.x,y,Math.max(c.w+8,26),26,17,ink,{align:'left',fixedBaseline:true});if(c.w>0){hit(px+c.x,y,c.w/2,26,'position',c.start);hit(px+c.x+c.w/2,y,c.w/2,26,'position',c.end);}}
    if(row.width<pw)hit(px+row.width,y,pw-row.width,26,'position',row.end);
    if(i===rowIndex){let x=0;for(const c of row.cells)if(c.end<=cursor)x=c.x+c.w;s.rect(px+Math.min(x,pw-2),y+3,1.5,20,accent);}
   }
   const endY=py+rows.length*26-k.textOffset;if(endY<py+ph)hit(px,Math.max(py,endY),pw,py+ph-Math.max(py,endY),'position',source.length);
  });
  if(maxOffset>0){const track=ph,thumb=Math.max(22,ph*ph/(rows.length*26));s.rect(px+pw+5,py,2,track,dark?'#ffffff12':'#00000012',1);s.rect(px+pw+5,py+(track-thumb)*k.textOffset/maxOffset,2,thumb,muted,1);}
 }else{
  k.editorRect=null;
  key('',214,913,48,23,'dismiss',null,'keyboard-hide',{color:muted});
  s.rect(94,927,92,4,muted,2);
 }
 const toolY=portrait?599:228,toolHeight=portrait?32:42;
 s.rect(12,toolY+2,256,toolHeight-4,tray,10);
 [['←','left',36],['→','right',36],['编辑','edit',60],['剪贴板','clip',64],['扫描','scan',60]].reduce((x,[label,a,w],i)=>{
  const panel=i>1,on=k.panel===a;key(label,x,toolY,w,toolHeight,panel?'panel':a,panel?a:undefined,null,{size:i>1?13:18,fill:on?active:null,color:on?accent:ink});return x+w;
 },12);
 if(!portrait)s.rect(left-9,25,1,249,line);
 const tabs=[['en','英文'],['cn','拼音'],['9','九键'],['num','数字'],['sym','符号']];
 const tabY=portrait?632:26,tabH=32;
 s.rect(left,tabY+2,width,tabH-4,tray,10);
 tabs.forEach(([id,label],i)=>{const w=width/5,on=k.layout===id;key(label,left+i*w,tabY,w-1,tabH,'layout',id,null,{size:13,fill:on?active:null,color:on?accent:muted});});
 const candidateY=portrait?690:61,candidateH=portrait?38:39,composeY=portrait?665:candidateY;
 const composeW=portrait?width:124,composeH=portrait?22:candidateH,items=k.candidates?.length?k.candidates:k.predictions||[],off=k.candidateOffset||0;
 const chinese=k.layout==='cn'||k.layout==='9',composing=k.preview||k.composition,notice=!composing&&k.error,canRetry=k.failed&&chinese;
 const status=(composing?(portrait?'':composing):notice)||({cn:'全拼',en:'English',num:'数字',sym:k.symEnglish?'英文符号':'中文符号','9':'九键拼音'}[k.layout]);
 if(!portrait||!composing)text(status,left+5,composeY,composeW-(canRetry?35:10),composeH,notice?11:13,notice?warning:composing?accent:muted,{align:'left'});
 if(canRetry)key('',left+composeW-28,composeY,28,composeH,'retry',null,'refresh',{color:warning});
 const candidateX=portrait?left:left+composeW,candidateW=portrait?width:width-composeW,capacity=portrait?4:8,visible=items.slice(off,off+capacity),nav=portrait?25:29,cw=(candidateW-nav*2)/capacity;
 if(!portrait||k.panel!=='edit'){
  s.rect(candidateX,candidateY,candidateW,candidateH,tray,10);
  if(off>0||(k.session&&k.page>0))key('‹',candidateX,candidateY,nav,candidateH,'prevCandidates',null,null,{size:20});
  visible.forEach((c,i)=>{
   const x=candidateX+nav+i*cw;
   if(i>1)s.rect(x-1,candidateY+12,1,candidateH-24,line,1);
   key(c.word,x,candidateY,cw-1,candidateH,'candidate',c,null,{size:15,fill:i===0?active:null,color:i===0?accent:ink});
  });
  if(off+capacity<items.length||(k.session&&k.isLastPage===false))key('›',candidateX+candidateW-nav,candidateY,nav,candidateH,'nextCandidates',null,null,{size:20});
 }
 if(k.panel){
  const panelTop=portrait&&k.panel==='edit'?candidateY:top,panelHeight=s.h-panelTop-(portrait?16:8);
  if(k.panel==='edit'){
   const groups=[['编辑',[['复制','copy'],['粘贴','paste'],['剪切','cut'],[k.selecting?'结束选择':'选择','select'],['全选','selectAll'],['删除','backspace']]],['光标',[['文首','start'],['上移','up'],['文末','end'],['左移','left'],['下移','down'],['右移','right']]],['更多',[['换行','enter'],['清拼音','clear'],['系统键盘','system'],...(!k.systemAppearance?[[dark?'浅色主题':'深色主题','theme']]:[]),[k.filterRepeated?'过滤·开':'过滤·关','filter'],['清空文字','clearText'],['清除学习','clearLearning']]]];
   if(portrait){
    let y=panelTop;
    for(const [title,actions] of groups){
     text(title,left+6,y,width-12,16,11,muted,{align:'left'});y+=17;
     actions.forEach(([label,a],i)=>{
      const w=width/3,x=left+i%3*w,row=y+Math.floor(i/3)*21;
      key(label,x,row,w-1,20,a,null,null,{size:12,fill:utility,color:a==='clearText'||a==='clearLearning'?warning:ink});
     });
     y+=Math.ceil(actions.length/3)*21+2;
    }
   }
   else groups.forEach(([title,actions],g)=>{const x=left+g*width/3,w=width/3;text(title,x+8,panelTop,w-16,20,11,muted,{align:'left'});actions.forEach(([label,a],i)=>{const cw=w/3,y=panelTop+26+Math.floor(i/3)*40;text(label,x+i%3*cw,y,cw,36,11,a==='clearText'||a==='clearLearning'?'#bf7777':ink);hit(x+i%3*cw,y,cw-1,36,a);});});
  }else if(k.panel==='clip'){
   key('清空历史',left,panelTop,width,32,'clipClear');const body=panelHeight-38,offset=Math.max(0,Math.min(k.panelOffset||0,Math.max(0,(k.history||[]).length*54-body)));k.panelOffset=offset;k.panelMax=Math.max(0,(k.history||[]).length*54-body);
   s.withClip([left,panelTop+38,width,body],()=>{const first=Math.floor(offset/54);(k.history||[]).slice(first,first+Math.ceil(body/54)+1).forEach((v,j)=>{const i=first+j,y=panelTop+38+i*54-offset;text(v,left+4,y,width-44,48,13,ink,{align:'left',wrap:true});hit(left,y,width-40,50,'paste',v);key('×',left+width-36,y,36,48,'clipDelete',i);});});
   if(!(k.history||[]).length)text(k.password?'密码模式不读取剪贴板':'暂无剪贴板历史',left,panelTop+62,width,40,13,muted);
  }else if(k.panel==='scan'){
   const cols=portrait?3:6,w=width/cols;[['单词扫描','scanWord'],['多行扫描','scanMulti'],['停止','scanStop'],['插入','scanInsert'],['清除','scanClear'],['返回键盘','panel','scan']].forEach(([label,a,arg],i)=>key(label,left+i%cols*w,panelTop+Math.floor(i/cols)*38,w,34,a,arg));
   const y=panelTop+(portrait?84:42);text(k.scanning?'扫描中…':k.scanText||'选择扫描模式后按设备扫描键',left+8,y,width-16,panelHeight-(y-panelTop)-8,14,muted,{wrap:true,valign:'top',align:'left'});
  }return s;
 }
 const letters=['qwertyuiop','asdfghjkl','zxcvbnm'];
 if(k.layout==='9'){
  const w=width/4;
  [['，','2 ABC','3 DEF'],['4 GHI','5 JKL','6 MNO'],['7 PQRS','8 TUV','9 WXYZ']].forEach((row,r)=>row.forEach((label,i)=>{
   const x=left+i*w,y=top+r*step;
   if(i===0&&r===0){key(label,x,y,w-1,step,'insert',label,null,{fill:utility,size:22});return;}
   keycap(x,y,w-1,step,cap,true);text(label[0],x,y,w,step*.63,portrait?26:22);text(label.slice(2),x,y+step*.53,w,step*.33,10,muted);hit(x,y,w-1,step,'insert',label[0]);
  }));
  [['','backspace',null,'keyboard-delete'],['。','insert','。'],['重输','clear']].forEach(([label,a,v,icon],i)=>key(label,left+3*w,top+i*step,w-1,step,a,v,icon,{fill:utility}));
 }else if(k.layout==='num'||k.layout==='sym'){
  const num=['123+-','456*/','789=%','∞0.⌫↵'],cn=['，。？！…','：、；“”','（）《》@','—·【】_'],en=[',.?!^',':;"\'`','()<>@','_-=[]'];const lines=k.layout==='num'?num:k.symPage?['~\"￥€£','$&+*/','\\|{}[',']<>^`']:k.symEnglish?en:cn;
  const h=3*step/4,w=width/5;
  lines.forEach((line,r)=>Array.from(line).forEach((ch,i)=>{
   const action=ch==='⌫'?'backspace':ch==='↵'?(portrait&&k.submitOnReturn?'submit':'enter'):'insert',icon=ch==='⌫'?'keyboard-delete':ch==='↵'?'keyboard-return':null;
   key(ch,left+i*w,top+r*h,w-1,h,action,action==='insert'?ch:null,icon,{fill:icon?utility:cap,size:portrait?23:21});
  }));
 }else{
  const upper=k.layout==='en'&&k.upper;
  letters.forEach((line,r)=>{const offset=(10-line.length)/2;Array.from(line).forEach((ch,i)=>{
   const label=upper?ch.toUpperCase():ch;
   key(label,left+(offset+i)*cell,top+r*step,cell-.5,step,'insert',label,null,{fill:cap,size:portrait?21:24});
  });});
  const edge=cell*1.5,y=top+2*step;
  if(chinese)key("'",left,y,edge-.5,step,'insert',"'",null,{fill:utility,size:21});
  else key('',left,y,edge-.5,step,'shift',null,'keyboard-shift',{fill:upper?active:utility,color:upper?accent:ink});
  key('',left+width-edge,y,edge-.5,step,'backspace',null,'keyboard-delete',{fill:utility});
 }
 const spaceLabel=chinese?'空格':k.layout==='en'?'space':'空格';
 const controls=k.layout==='sym'?
  [[k.symEnglish?'中符':'英符',2,'symMode'],['换页',1.5,'symNext'],['',1.5,'backspace',null,'keyboard-delete'],[spaceLabel,3,'space'],['返回',2,'symbols']]:
  [['符号',1.5,'symbols'],['',2,'language',null,'keyboard-globe'],[spaceLabel,3.5,'space'],[chinese?'，':',',1,'insert',chinese?'，':','],['',2,portrait&&k.submitOnReturn?'submit':'enter',null,portrait&&k.field?.endsWith('-search')?'search':'keyboard-return']];
 let col=0;for(const [label,span,a,v,icon] of controls){
  const emphasized=a==='submit'||a==='enter'&&k.field?.endsWith('-search');
  key(label,left+col*cell,bottomY,span*cell-.5,bottomH,a,v,icon,{fill:emphasized?primary:a==='space'?cap:utility,color:emphasized?primaryInk:a==='space'?muted:ink,size:13});col+=span;
 }
 return s;
}

export function portraitKeyboardOverlay(k, backdrop, now=Date.now()){
 const scene = keyboardScene(k);
 const progress = k.slideStartedAt == null ? 1 : Math.max(0, Math.min(1, (now-k.slideStartedAt)/SLIDE_MS));
 const offset = Math.round((scene.h-PORTRAIT_KEYBOARD_TOP)*Math.pow(1-progress,3));
 const candidate = backdrop.inputFields?.[k.field];
 const field = candidate && candidate.y + candidate.h <= PORTRAIT_KEYBOARD_TOP ? candidate : undefined;
 let background = backdrop.commands.filter((command, index) => command.kind !== 'videoHole' && index !== field?.commandIndex);
 const input = new Scene(scene.w, scene.h);
 if(backdrop.w !== scene.w || backdrop.h !== scene.h){
  const thumbnail = new Scene(backdrop.w,backdrop.h);
  thumbnail.commands = background;
  input.rect(0,0,scene.w,scene.h,uiColors.background);
  background = input.commands.concat(JSON.parse(thumbnail.serialize(scene.w,PORTRAIT_KEYBOARD_TOP)));
  input.commands = [];
 }
 if(field){
  paintFocusedInput(input,k,field,PORTRAIT_KEYBOARD_TOP);
 }else{
  // Actions such as renaming a file open a form owned by the app workspace.
  const y = PORTRAIT_KEYBOARD_TOP - 122;
  input.rect(0,0,scene.w,PORTRAIT_KEYBOARD_TOP,'#00000055');
  input.rect(10,y,scene.w-20,110,uiColors.surface,16);
  const label = k.placeholder || '输入文本';
  input.text(label,22,y+8,scene.w-44,28,14,uiColors.ink,{valign:'center'});
  input.rect(22,y+42,scene.w-44,50,uiColors.raised,9);
  paintFocusedInput(input,k,{x:32,y:y+42,w:scene.w-64,h:50,size:16,ink:uiColors.ink,muted:uiColors.muted},PORTRAIT_KEYBOARD_TOP);
 }
 scene.keyboardAnimating = progress < 1;
 if(scene.keyboardAnimating){
  scene.hits = [];
  scene.commands = scene.commands.map(command => ({
   ...command,y:command.y+offset,
   ...(command.clip?{clip:[command.clip[0],command.clip[1]+offset,command.clip[2],command.clip[3]]}:{})
  }));
 }else{
  const keys = scene.hits;
  scene.hits = [];
  scene.hit(0,0,scene.w,PORTRAIT_KEYBOARD_TOP,'portAction',{method:'canvasKeyboard',args:['dismiss']});
  scene.hits.push(...input.hits);
  if(field){
   const send = {'qq-message':['send'], 'chaty-message':['send'], 'assistant-message':['featureSend'], 'cws-message':['cwsSend','cwsKxSend']}[k.field];
   for(const target of backdrop.hits){
    if(target.y + target.h <= PORTRAIT_KEYBOARD_TOP && send?.includes(target.payload?.method || target.action)){
     scene.hit(target.x,target.y,target.w,target.h,'portAction',{method:'canvasKeyboard',args:['sendToApp',target]});
    }
   }
  }
  scene.hit(0,PORTRAIT_KEYBOARD_TOP,scene.w,scene.h-PORTRAIT_KEYBOARD_TOP,'noop');
  scene.hits.push(...keys);
 }
 scene.commands = background.concat(input.commands,scene.commands);
 return scene;
}

import {Scene} from '../framework/scene';
import {textRows} from './keyboard-text';
export function keyboardScene(k){
 const portrait=!!k.portrait,s=new Scene(portrait?280:936,portrait?936:280),dark=k.dark!==false;
 const ink=dark?'#d4d4d8':'#202124',muted=dark?'#92929e':'#626976',background=dark?'#000000':'#f8f9fb';s.portrait=portrait;s.light=!dark;s.rect(0,0,s.w,s.h,background);
 for(const touch of k.touches?.values?.()||[]){if(touch.cancelled)continue;const r=touch.hit;if(r)s.rect(r.x+1,r.y+1,Math.max(0,r.w-2),Math.max(0,r.h-2),dark?'#ffffff18':'#00000012',2);}
 const text=(value,x,y,w,h,size=14,color=ink,extra={})=>s.text(String(value??''),x,y,w,h,size,color,{align:'center',valign:'center',...extra});
 const hit=(x,y,w,h,key,value)=>s.hit(x,y,w,h,'portAction',{method:'canvasKeyboard',args:[key,value]});
 const key=(label,x,y,w,h,action,value,icon)=>{if(icon){const z=portrait?22:24;s.icon(icon,x+(w-z)/2,y+(h-z)/2,z,ink);}else text(label,x+2,y,w-4,h,Math.min(portrait?16:18,Math.max(10,(w-4)/Math.max(1,Array.from(label||'').length))));hit(x,y,w,h,action,value);};
 const left=portrait?8:328,width=portrait?264:600,top=portrait?540:92,rowH=portrait?80:38,step=portrait?88:44,cell=width/10;
 s.rect(portrait?208:244,8,60,30,dark?'#243d34':'#dceee3',6);key('取消',12,8,60,30,'cancel');key('完成',portrait?208:244,8,60,30,'done');if(String(k.text||'').length>20)text(String(k.text.length),88,8,portrait?104:140,30,11,muted);
 const px=20,py=portrait?78:62,pw=portrait?240:280,ph=portrait?246:130;
 text(k.password?'密码（不记录学习和剪贴板）':k.placeholder||'编辑文本',px,portrait?48:38,pw,22,11,muted);
 const source=String(k.text||''),cursor=k.cursor==null?source.length:k.cursor;
 if(k._editorSource!==source||k._editorWidth!==pw||k._editorPassword!==k.password){k.editorRows=textRows(source,pw,17,k.password);k._editorSource=source;k._editorWidth=pw;k._editorPassword=k.password;k.followCursor=true;}
 const rows=k.editorRows;let rowIndex=rows.findIndex((r,i)=>cursor>=r.start&&(cursor<=r.end||i===rows.length-1));if(rowIndex<0)rowIndex=rows.length-1;
 const maxOffset=Math.max(0,rows.length*26-ph);if(k.followCursor||k.textOffset==null){const old=k.textOffset||0;k.textOffset=Math.max(0,Math.min(maxOffset,rowIndex*26<old?rowIndex*26:(rowIndex+1)*26>old+ph?(rowIndex+1)*26-ph:old));k.followCursor=false;}
 k.textOffset=Math.max(0,Math.min(maxOffset,k.textOffset||0));k.editorRect={x:px,y:py,w:pw,h:ph};
 const start=Math.floor(k.textOffset/26),range=k.range?k.range():[cursor,cursor];
 s.withClip([px,py,pw,ph],()=>{

  for(let i=start;i<Math.min(rows.length,start+Math.ceil(ph/26)+1);i++){
   const row=rows[i],y=py+i*26-k.textOffset;
   for(const c of row.cells){if(c.start>=range[0]&&c.end<=range[1]&&range[0]!==range[1])s.rect(px+c.x,y,c.w,26,dark?'#334b65':'#cce0ff');text(c.label,px+c.x,y,c.w,26,17,ink);hit(px+c.x,y,c.w,26,'position',c.start);}
   if(row.width<pw)hit(px+row.width,y,pw-row.width,26,'position',row.end);
   if(i===rowIndex){let x=0;for(const c of row.cells)if(c.end<=cursor)x=c.x+c.w;s.rect(px+x,y+3,1.5,20,dark?'#d6e6ff':'#2563eb');}
  }
  const endY=py+rows.length*26-k.textOffset;if(endY<py+ph)hit(px,Math.max(py,endY),pw,py+ph-Math.max(py,endY),'position',source.length);
 });
 if(maxOffset>0){const track=ph,thumb=Math.max(22,ph*ph/(rows.length*26));s.rect(px+pw+5,py,2,track,dark?'#ffffff12':'#00000012',1);s.rect(px+pw+5,py+(track-thumb)*k.textOffset/maxOffset,2,thumb,muted,1);}
 const toolY=portrait?338:202,toolWidth=portrait?248:292,toolLeft=portrait?16:12;
 [['←','left'],['→','right'],['编辑','edit'],['剪贴板','clip'],['扫描','scan']].forEach(([label,a],i)=>{const w=toolWidth/5,on=k.panel===a;key(label,toolLeft+i*w,toolY,w-1,34,['edit','clip','scan'].includes(a)?'panel':a,['edit','clip','scan'].includes(a)?a:undefined);if(on)s.rect(toolLeft+i*w+w*.3,toolY+33,w*.4,1,ink);});
 if(!portrait)s.rect(314,16,1,248,dark?'#ffffff16':'#00000012');
 const tabs=[['en','英文'],['cn','拼音'],['9','九键'],['num','数字'],['sym','符号']];
 const tabY=portrait?406:0;tabs.forEach(([id,label],i)=>{const w=width/5,x=left+i*w,on=k.layout===id;text(label,x,tabY,w,30,12,on?ink:muted);if(on)s.rect(x+w*.3,tabY+29,w*.4,1,ink);hit(x,tabY,w-1,30,'layout',id);});
 const composeY=portrait?446:26;
 text(k.preview||k.composition||k.error||({cn:'中文全拼',en:'English',num:'数字',sym:k.symEnglish?'英文符号':'中文符号','9':'九键拼音'}[k.layout]),left+6,composeY,width-12,22,k.error?11:13,k.error?'#bf7777':muted);
 if(k.failed&&(k.layout==='cn'||k.layout==='9'))hit(left,composeY,width,22,'retry');
 const candidateY=composeY+(portrait?30:22),capacity=portrait?4:8,items=k.candidates?.length?k.candidates:k.predictions||[],off=k.candidateOffset||0,visible=items.slice(off,off+capacity),nav=32,cw=(width-nav*2)/Math.max(1,visible.length);
 key('‹',left,candidateY,nav,36,'prevCandidates');visible.forEach((c,i)=>key(c.word,left+nav+i*cw,candidateY,cw-1,36,'candidate',c));key('›',left+width-nav,candidateY,nav,36,'nextCandidates');
 if(k.panel){
  const panelTop=top,panelHeight=portrait?370:180;
  if(k.panel==='edit'){
   const groups=[['编辑',[['复制','copy'],['粘贴','paste'],['剪切','cut'],[k.selecting?'结束选择':'选择','select'],['全选','selectAll'],['删除','backspace']]],['光标',[['文首','start'],['上移','up'],['文末','end'],['左移','left'],['下移','down'],['右移','right']]],['更多',[['换行','enter'],['清拼音','clear'],['系统键盘','system'],[dark?'浅色主题':'深色主题','theme'],[k.filterRepeated?'过滤·开':'过滤·关','filter'],['清空文字','clearText'],['清除学习','clearLearning']]]];
   if(portrait){let y=panelTop;for(const [title,actions] of groups){text(title,left+6,y,width-12,22,11,muted,{align:'left'});y+=24;actions.forEach(([label,a],i)=>{const w=width/3;if(a==='clearText'||a==='clearLearning')text(label,left+i%3*w,y+Math.floor(i/3)*30,w,28,12,'#bf7777');else text(label,left+i%3*w,y+Math.floor(i/3)*30,w,28,13);hit(left+i%3*w,y+Math.floor(i/3)*30,w-1,28,a);});y+=Math.ceil(actions.length/3)*30+12;}}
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
  const entries=[['，','insert','，'],['2 ABC','insert','2'],['3 DEF','insert','3'],['删除','backspace'],['。','insert','。'],['4 GHI','insert','4'],['5 JKL','insert','5'],['6 MNO','insert','6'],['重输','clear'],['7 PQRS','insert','7'],['8 TUV','insert','8'],['9 WXYZ','insert','9']];
  entries.forEach(([label,a,v],i)=>{const x=left+i%4*width/4,y=top+Math.floor(i/4)*step,w=width/4;if(/^[2-9]/.test(label)){text(label[0],x,y,w,rowH*.62,portrait?28:23);text(label.slice(2),x,y+rowH*.62,w,rowH*.35,11,muted);hit(x,y,w-1,rowH,a,v);}else key(label,x,y,w-1,rowH,a,v);});
 }else if(k.layout==='num'||k.layout==='sym'){
  const num=['123+-','456*/','789=%','∞0.⌫↵'],cn=['，。？！…','：、；“”','（）《》@','—·【】_'],en=[',.?!^',':;"\'`','()<>@','_-=[]'];const lines=k.layout==='num'?num:k.symPage?['~\"￥€£','$&+*/','\\|{}[',']<>^`']:k.symEnglish?en:cn;
  lines.forEach((line,r)=>Array.from(line).forEach((ch,i)=>key(ch,left+i*width/5,top+r*(portrait?64:32),width/5,portrait?60:30,ch==='⌫'?'backspace':ch==='↵'?'enter':'insert',ch)));
 }else{
  const hints=['1234567890','~!@#%“”*?','()-_:;/'];
  letters.forEach((line,r)=>{const chars=Array.from(line),offset=(10-chars.length)/2;chars.forEach((ch,i)=>{const x=left+(offset+i)*cell,y=top+r*step,label=k.layout==='en'?(k.upper?ch.toUpperCase():ch):ch;text(Array.from(hints[r])[i]||'',x,y,cell,12,9,muted);text(label,x,y+13,cell,rowH-13,portrait?23:27);hit(x+1,y,cell-2,rowH,'insert',k.upper&&k.layout==='en'?ch.toUpperCase():ch);});});
  key('',left,top+2*step,cell*1.4,rowH,'shift',null,'keyboard-shift');key('',left+width-cell*1.4,top+2*step,cell*1.4,rowH,'backspace',null,'keyboard-delete');if(k.upper)s.rect(left+cell*.65,top+2*step+rowH-3,4,2,ink);
 }
 const bottom=top+3*step+(k.layout==='num'||k.layout==='sym'?(portrait?0:0):0),bottomH=portrait?44:40;
 // Four symbol rows fit above the same stable bottom bar.
 let controls=k.layout==='sym'?[[k.symEnglish?'中文符号':'英文符号',2,'symMode'],['换页',2,'symNext'],['',1,'backspace',null,'keyboard-delete'],['',3,'space',null,'keyboard-space'],['返回',2,'symbols']]:k.chinese?[['符',1,'symbols'],['，',1,'insert','，'],['',3,'space',null,'keyboard-space'],["'",1,'insert',"'"],['中/英',2,'language'],['',2,'enter',null,'keyboard-return']]:[['符',1,'symbols'],[',',1,'insert',','],['',4,'space',null,'keyboard-space'],['中/英',2,'language'],['',2,'enter',null,'keyboard-return']];
 // Number and symbol panels use 4 rows rather than QWERTY's 3.
 const bottomY=k.layout==='num'||k.layout==='sym'?(portrait?top+270:top+132):bottom;
 let col=0;for(const [label,span,a,v,icon] of controls){key(label,left+col*cell,bottomY,span*cell,bottomH,a,v,icon);col+=span;}
 return s;
}

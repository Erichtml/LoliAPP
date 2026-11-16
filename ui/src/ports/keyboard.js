import {Scene} from '../framework/scene';

const rows=['qwertyuiop','asdfghjkl','zxcvbnm'];
export class CanvasKeyboard {
 constructor(bridge,text,onDone,onChange){
  this.bridge=bridge;this.text=String(text||'');this.onDone=onDone;this.onChange=onChange||function(){};this.layout='cn';this.composition='';this.candidates=[];this.session='';this.error='';if(!bridge||!bridge.Spell)this.error='设备未提供拼音引擎，可切换英文输入';
  try{let Spell=bridge&&bridge.Spell;if(typeof Spell==='function')Spell=new Spell();this.spell=Spell||null;
   if(this.spell){if(this.spell.setStateCallback)this.spell.setStateCallback(state=>this.applyState(state));this.startEngine();}
  }catch(e){this.error='拼音引擎不可用，点重试或切换英文';}
 }
 startEngine(){this.startedAt=Date.now();this.nextPoll=0;this.failed=false;try{this.updateStatus(this.spell.start()||{});}catch(e){this.failed=true;this.error='拼音引擎启动失败，点重试';}}
 updateStatus(st){if(this.closed||this.session)return;if(st.state==='ready'){this.createSession();return;}if(st.state==='error'){this.failed=true;this.error='拼音引擎启动失败：'+(st.errorCategory||'未知原因')+'，点重试';return;}this.error='拼音引擎正在启动'+(st.resourceProgress>0?' '+st.resourceProgress+'%':'');}
 tick(now=Date.now()){if(this.closed||!this.spell||this.session||this.layout!=='cn'||this.failed||now<this.nextPoll)return;this.nextPoll=now+500;try{this.updateStatus(this.spell.getStatus()||{});if(!this.session&&!this.failed&&now-this.startedAt>60000){this.failed=true;this.error='拼音引擎启动超时，点重试或切换英文';}this.onChange();}catch(e){this.failed=true;this.error='无法读取拼音引擎状态，点重试';this.onChange();}}
 createSession(){try{const r=this.spell.createSession({schema:'full'})||{};if(r.ok&&r.sessionId){this.session=r.sessionId;this.failed=false;this.error='';}else{this.failed=true;this.error='拼音会话创建失败：'+(r.errorCategory||r.state||'未知原因')+'，点重试';}}catch(e){this.failed=true;this.error='拼音会话不可用，点重试';}}
 applyState(state){if(this.closed||!state)return;if(Array.isArray(state)){for(const item of state)this.applyState(item);return;}if(typeof state!=='object'||state.async)return;if(state.state&&!state.sessionId){this.updateStatus(state);this.onChange();return;}const sid=state.sid||state.sessionId;if(sid&&sid!==this.session)return;if(!state.partial)this.composition=String(state.composition||'');if(!state.partial)this.candidates=(state.candidates||[]).slice(0,8).map((c,i)=>({word:String(c.text||c.word||''),rimeIndex:c.index==null?i:c.index}));if(state.commit){const at=this.cursor==null?this.text.length:this.cursor,v=String(state.commit);this.text=this.text.slice(0,at)+v+this.text.slice(at);this.cursor=at+v.length;}this.onChange();}
 key(k){if(k==='retry'){if(!this.spell)return;try{if(this.session)this.spell.destroySession(this.session);this.session='';if(this.spell.reload)this.spell.reload();this.startEngine();}catch(e){this.failed=true;this.error='拼音引擎重试失败';}this.onChange();return;}if(k==='done'){if(this.composition){this.error='请先选择候选词或清除拼音';this.onChange();return;}this.finish(this.text);return;}if(k==='cancel'){this.finish(null);return;}
  if(k==='shift'){this.upper=!this.upper;return;}
  if(k==='clear'){if(this.session)this.applyState(this.spell.clearComposition(this.session)||{});this.composition='';this.candidates=[];return;}
  if(k==='mode'||k==='symbols'||k==='language'){const next=k==='symbols'?(this.layout==='num'?(this.letterLayout||'cn'):'num'):k==='language'?(this.layout==='cn'?'en':'cn'):(this.layout==='cn'?'en':this.layout==='en'?'num':'cn');if(next==='num'&&this.layout!=='num')this.letterLayout=this.layout;this.layout=next;if(this.session)try{this.spell.destroySession(this.session);}catch(e){}this.session='';this.composition='';this.candidates=[];if(this.layout==='cn'&&this.spell)this.startEngine();return;}
  if(k==='left'){this.cursor=Math.max(0,(this.cursor==null?this.text.length:this.cursor)-1);return;}if(k==='right'){this.cursor=Math.min(this.text.length,(this.cursor==null?this.text.length:this.cursor)+1);return;}
  if(k==='backspace'){if(this.composition){try{this.applyState(this.spell.processKey(this.session,0xff08,0));}catch(e){}}else{let c=this.cursor==null?this.text.length:this.cursor;if(c>0){this.text=this.text.slice(0,c-1)+this.text.slice(c);this.cursor=c-1;}}return;}
  if(k==='space'){if(this.candidates.length){this.select(this.candidates[0]);return;}k=' ';}
  if(k==='enter'){k='\n';}
  if(this.layout==='cn'&&/^[a-z]$/i.test(k)&&!this.session){this.tick();this.onChange();return;}
  if(this.layout==='cn'&&/^[a-z]$/i.test(k)&&this.session){try{this.applyState(this.spell.processKey(this.session,k.toLowerCase().charCodeAt(0),0)||{});return;}catch(e){this.error='拼音输入暂不可用';}}
  const c=this.cursor==null?this.text.length:this.cursor;this.text=this.text.slice(0,c)+k+this.text.slice(c);this.cursor=c+k.length;this.onChange();
 }
 select(candidate){try{this.applyState(this.spell.selectCandidate(this.session,candidate.rimeIndex)||{});}catch(e){this.error='候选词选择失败';}}
 finish(value){if(this.closed)return;this.closed=true;if(this.session)try{this.spell.destroySession(this.session);}catch(e){}this.session='';try{if(this.spell&&this.spell.setStateCallback)this.spell.setStateCallback(null);}catch(e){}this.onDone(value);}
}
// Borderless reference keyboard: visible glyphs and full-cell touch targets.
export function keyboardScene(k){
 const portrait=!!k.portrait,s=new Scene(portrait?280:936,portrait?936:280);
 const ink='#d4d4d8',muted='#81818c';s.portrait=portrait;s.light=false;s.rect(0,0,s.w,s.h,'#000000');
 const text=(value,x,y,w,h,size=14,color=ink)=>s.text(value,x,y,w,h,size,color,{align:'center',valign:'center'});
 const hit=(x,y,w,h,key,value)=>s.hit(x,y,w,h,'portAction',{method:'canvasKeyboard',args:[key,value]});
 const key=(label,x,y,w,h,action,value,icon)=>{if(icon){const size=portrait?23:25;s.icon(icon,x+(w-size)/2,y+(h-size)/2,size,ink);}else text(label,x+2,y,w-4,h,portrait?17:20);hit(x,y,w,h,action,value);};
 const left=portrait?8:328,width=portrait?264:600,top=portrait?588:80,rowH=portrait?70:42,step=portrait?78:48,cell=width/10;
 // Editing stays separate from the IME, with no decorative key cards.
 key('取消',12,8,60,34,'cancel');key('完成',portrait?208:244,8,60,34,'done');
 const px=portrait?20:20,py=portrait?80:64,pw=portrait?240:280,ph=portrait?344:130;
 s.text('编辑文本',px,portrait?52:42,pw,22,12,muted);
 const cursor=k.cursor==null?k.text.length:k.cursor,preview=k.text.slice(0,cursor)+'│'+k.text.slice(cursor);
 s.withClip([px,py,pw,ph],()=>s.text(preview,px,py,pw,ph,17,ink,{wrap:true,lineHeight:26}));
 if(!portrait)s.rect(315,12,1,256,'#ffffff12');else s.rect(20,482,240,1,'#ffffff12');
 if(k.error){s.text(k.error,20,portrait?436:204,portrait?240:280,38,12,'#dba39b',{wrap:true,lineHeight:18});if(k.failed)hit(16,portrait?432:200,portrait?248:288,44,'retry');}
 const composeY=portrait?498:4;
 s.text(k.composition||({cn:'中文拼音',en:'English',num:'数字 / 符号'}[k.layout]),left+4,composeY,width-8,26,14,muted,{valign:'center'});
 const candidateY=composeY+30,visible=(k.candidates||[]).slice(0,portrait?4:8),cw=width/Math.max(1,visible.length);
 visible.forEach((c,i)=>key(c.word,left+i*cw,candidateY,cw,32,'candidate',c));
 const hints=['1234567890','~!@#%“”*?','()-_:;/'];
 const lines=k.layout==='num'?['1234567890','-/:;()$&@','.,?!\'"_+=']:rows;
 lines.forEach((line,r)=>{
  const chars=Array.from(line),offset=(10-chars.length)/2;
  chars.forEach((ch,i)=>{const x=left+(offset+i)*cell,y=top+r*step,letter=k.layout!=='num',label=letter?ch.toUpperCase():ch;
   if(letter)text(Array.from(hints[r])[i]||'',x,y,cell,16,10,'#64646f');
   text(label,x,letter?y+16:y,cell,letter?rowH-16:rowH,portrait?23:27,ink);
   hit(x+1,y,cell-2,rowH,'insert',k.upper&&k.layout==='en'?ch.toUpperCase():ch);
  });
 });
 const lastY=top+2*step;
 if(k.layout!=='num'){key('',left,lastY,cell*1.4,rowH,'shift',null,'keyboard-shift');
 key('',left+width-cell*1.4,lastY,cell*1.4,rowH,'backspace',null,'keyboard-delete');}
 if(k.upper&&k.layout!=='num')s.rect(left+cell*.65,lastY+rowH-5,4,3,ink,1);
 const bottom=top+3*step,bottomH=portrait?44:42;
 // Stable proportions: symbol toggle, punctuation, space, language and return.
 const controls=[['符',1,'symbols'],k.layout==='num'?['',1,'backspace',null,'keyboard-delete']:[',',1,'insert',','],['',4,'space',null,'keyboard-space'],['中/英',2,'language'],['',2,'enter',null,'keyboard-return']];
 let column=0;for(const [label,span,action,value,icon] of controls){key(label,left+column*cell,bottom,span*cell,bottomH,action,value,icon);column+=span;}
 const toolY=portrait?876:244,toolLeft=portrait?16:12,toolWidth=portrait?248:292;
 [['←','left'],['→','right'],['清拼音','clear']].forEach(([label,action],i)=>{const w=toolWidth/3;text(label,toolLeft+i*w,toolY,w,32,13,muted);hit(toolLeft+i*w,toolY,w,32,action);});
 return s;
}

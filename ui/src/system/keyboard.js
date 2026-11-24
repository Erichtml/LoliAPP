import {boundary,previous,next,textRows,positionAt} from '../components/keyboard-text';
import {keyboardCandidateCapacity} from '../components/keyboard-view';
import {keyboardTouch} from '../components/keyboard-touch';
import {localCandidates,deriveInitials} from './keyboard-fallback';
export {keyboardScene} from '../components/keyboard-view';
function instance(value,method){return typeof value==='function'&&typeof value[method]!=='function'?new value():value;}
function read(db,key,fallback){try{const value=db?.read(key),parsed=typeof value==='string'?JSON.parse(value):value;return parsed??fallback;}catch(e){return fallback;}}
export class CanvasKeyboard {
 constructor(bridge,text,onDone,onChange,options={}){
  this.systemAppearance=options.systemAppearance===true;
  options={...options,...(options.loadOptions||{})};options.inputMode=String(options.inputMode||'text').toLowerCase();this.bridge=bridge||{};this.text=String(text||'');this.lastInput=this.text;this.field=typeof options.field==='string'?options.field:'';this.submitOnReturn=!this.field||this.field.endsWith('-search');this.cursor=this.text.length;this.onDone=onDone;this.onChange=onChange||(()=>{});this.options=options;this.placeholder=String(options.placeholder||'请输入内容');this.password=options.inputMode==='password';this.db=instance(this.bridge.Datas||this.bridge.Dbase,'read');this.services=this.bridge.KeyboardServices||{};
  const legacyPrefs=read(this.db,'tools_keyboard_preferences_v1',{});this.preferences=read(this.db,'native_keyboard_preferences',{dark:legacyPrefs.darkTheme!==false,layout:legacyPrefs.lastTextLayout});this.dark=this.preferences.dark!==false;this.layout=['number','numeric','tel','decimal'].includes(options.inputMode)?'num':['en','english','email','url','password'].includes(options.inputMode)?'en':['cn','chinese'].includes(options.inputMode)?'cn':['9','en'].includes(this.preferences.layout)?this.preferences.layout:'cn';
  this.letterLayout=['cn','9','en'].includes(this.layout)?this.layout:'cn';this.chineseLayout=this.preferences.chineseLayout==='9'||this.preferences.layout==='9'?'9':'cn';this.composition='';this.raw='';this.candidates=[];this.session='';this.error='';this.panel='';this.candidateOffset=0;this.page=0;this.isLastPage=true;this.pending=0;this.deferred=[];this.touches=new Map();this.history=this.password?[]:read(this.db,'native_keyboard_clipboard',read(this.db,'tools_clipboard_history',[]));if(!Array.isArray(this.history))this.history=[];this.learned=this.password?[]:read(this.db,'native_keyboard_learning',read(this.db,'tools_keyboard_user_dict',[]));if(!Array.isArray(this.learned))this.learned=[];this.bigrams=this.password?{}:read(this.db,'native_keyboard_bigrams',{});this.textOffset=0;
  try{this.spell=instance(this.bridge.Spell,'start')||null;if(this.spell){this.spell.setStateCallback?.(state=>this.applyState(state));if(this.chinese)this.startEngine();}else{this.failed=true;this.error='设备未提供拼音引擎，使用本地基础词库';}}catch(e){this.failed=true;this.error='拼音引擎不可用，使用本地基础词库';}
 }
 handleTouch(host,phase,event){return keyboardTouch(this,host,phase,event);}
 get preview(){return (this.raw||this.composition)+(this.deferred||[]).filter(([key])=>this.chinese&&(this.layout==='9'?/^[2-9]$/:/^[a-z']$/i).test(key)).map(([key])=>key).join('');}
 get chinese(){return this.layout==='cn'||this.layout==='9';}
 changed(){
  if(this.portrait && this.lastInput!==this.text){
   this.lastInput=this.text;
   this.options.onInput?.(this.text);
  }
  this.onChange();
 }
 store(key,value){if(this.password&&key!=='native_keyboard_preferences')return;try{this.db?.write(key,value);}catch(e){this.error='设置保存失败';}}
 persistPreferences(){this.preferences={dark:this.dark,layout:this.letterLayout,chineseLayout:this.chineseLayout};this.store('native_keyboard_preferences',this.preferences);}
 startEngine(reload=false){if(this.resourcePending)return;this.fallbackWhileStarting=!!this.services.rime;this.startedAt=Date.now();this.nextPoll=0;this.failed=false;const start=()=>{if(this.closed||!this.chinese)return;this.startedAt=Date.now();try{if(reload)this.spell.reload?.();this.updateStatus(this.spell.start()||{});}catch(e){this.failed=true;this.error='拼音引擎启动失败，点重试；可用本地词库';}this.changed();};if(this.services.rime){this.resourcePending=true;this.error='正在检查或下载拼音词库，可先使用本地候选';this.services.rime.ensure({verify:reload}).then(()=>{this.resourcePending=false;start();},e=>{this.resourcePending=false;if(!this.closed){this.failed=true;this.error=e.message;this.changed();}});}else start();}
 updateStatus(st){if(this.closed||this.session)return;if(st.state==='ready'){if(this.chinese)this.createSession();else this.error='';return;}if(st.state==='error'){this.failed=true;this.error='拼音引擎启动失败：'+(st.errorCategory||'未知原因')+'，点重试';return;}this.error='拼音引擎正在启动'+(st.resourceProgress>0?' '+st.resourceProgress+'%':'');}
 createSession(){if(!this.chinese||this.session)return;try{const r=this.spell.createSession({schema:this.layout==='9'?'t9':'full'})||{};if(r.ok&&r.sessionId){this.session=r.sessionId;this.failed=false;this.fallbackWhileStarting=false;this.error='';const raw=this.raw;this.raw='';this.composition='';this.candidates=[];for(const key of raw)this.key(key);}else{this.failed=true;this.error='拼音会话创建失败：'+(r.errorCategory||r.state||'未知原因')+'，点重试';}}catch(e){this.failed=true;this.error='拼音会话不可用，使用本地词库';}}
 tick(now=Date.now()){
  if(this.closed)return;
  if(this.pending&&now-this.pendingAt>1800){this.recoverNative('拼音响应超时，输入已保留；请重新选词或操作');}
  for(const touch of this.touches.values())if(touch.key==='backspace'&&!touch.cancelled&&now>=touch.repeatAt){this.key('backspace');touch.repeated=true;touch.repeatAt=now+80;this.changed();}
  if(this.resourcePending||!this.spell||this.session||!this.chinese||this.failed||now<this.nextPoll)return;this.nextPoll=now+500;try{this.updateStatus(this.spell.getStatus()||{});if(!this.session&&!this.failed&&now-this.startedAt>60000){this.failed=true;this.error='拼音引擎启动超时，点重试或使用本地词库';}this.changed();}catch(e){this.failed=true;this.error='无法读取拼音引擎状态，点重试';this.changed();}
 }
 recoverNative(reason){const queued=this.deferred.splice(0);let raw=this.raw;for(const [key,value] of queued){if(key==='backspace')raw=raw.slice(0,-1);else if(key==='clear')raw='';else if(key==='space')raw+=' ';else if(key==='enter')raw+='\n';else if(key==='paste')raw+=String(value??this.history[0]??'');else if(typeof key==='string'&&Array.from(key).length===1)raw+=key;}this.dropSession();this.raw=raw;this.failed=true;this.refreshLocal();this.error=reason;this.changed();if(this.dismissRequested)this.dismiss(this.dismissRequested.submit,this.dismissRequested.target);}
 dropSession(){const id=this.session;this.session='';this.pending=0;this._selectLearning=null;this._selectCommits='';try{if(id)this.spell.destroySession(id);}catch(e){}this.candidateOffset=0;}
 invoke(method,...args){const revision=this.stateRevision||0;try{const result=this.spell[method](this.session,...args)||{};if(result.async&&revision===(this.stateRevision||0)){this.pending++;this.pendingAt=Date.now();}else this.applyState(result);return true;}catch(e){this.recoverNative('拼音接口失败，输入已保留，使用本地词库');return false;}}
 applyState(state){
  if(this.closed||!state)return;if(Array.isArray(state)){for(const item of state)this.applyState(item);return;}if(typeof state!=='object'||state.async)return;
  if(state.state&&!state.sessionId&&!state.sid){this.updateStatus(state);this.changed();return;}
  const sid=state.sid||state.sessionId;if(sid&&sid!==this.session)return;
  if(state.errorCategory){if(state.errorCategory==='page_boundary'){if(this.pending)this.pending--;this.error='已经到候选边界';}else{this.recoverNative('拼音操作失败，已保留输入并切到本地词库');}this.changed();return;}
  if(!state.partial){this.stateRevision=(this.stateRevision||0)+1;if(this.pending)this.pending--;this.composition=String(state.composition||'');this.candidates=(state.candidates||[]).map((c,i)=>({word:String(c.text||c.word||''),rimeIndex:c.index==null?i:c.index})).filter(c=>c.word);this.page=Number(state.page)||0;this.isLastPage=state.isLastPage!==false;this.candidateOffset=0;const remaining=this.composition.toLowerCase().replace(/[^a-z2-9']/g,'');this.raw=this.layout==='9'?remaining.replace(/[a-z]/g,c=>String('22233344455566677778889999'[c.charCodeAt(0)-97])):remaining;}
  if(state.commit){const value=String(state.commit);this.insert(value);if(this._selectLearning)this._selectCommits=(this._selectCommits||'')+value;else if(!this.password)this.predict(value);}
  if(!state.partial&&this._selectLearning){const consumed=Math.max(0,this._selectLearning.length-this.raw.length);if(this._selectCommits&&consumed)this.learn(this._selectCommits,this._selectLearning.slice(0,consumed));this._selectLearning=null;this._selectCommits='';}
  if(!state.partial&&!this.pending){const commands=this.deferred.splice(0);for(const command of commands){if(this.pending){this.deferred.push(command);continue;}this.key(...command);}}
  this.changed();
 }
 range(){const cursor=Math.max(0,Math.min(this.text.length,this.cursor==null?this.text.length:this.cursor));return this.anchor==null?[cursor,cursor]:[Math.min(cursor,this.anchor),Math.max(cursor,this.anchor)];}
 insert(value){const [a,b]=this.range(),s=String(value||'');this.text=this.text.slice(0,a)+s+this.text.slice(b);this.cursor=a+s.length;this.anchor=null;this.selecting=false;this.followCursor=true;}
 move(direction){const p=this.cursor==null?this.text.length:this.cursor;if(direction==='left')this.cursor=previous(this.text,p);else if(direction==='right')this.cursor=next(this.text,p);else if(direction==='start')this.cursor=0;else if(direction==='end')this.cursor=this.text.length;else{const rows=(this.portrait?this.inlineRows?.rows:this.editorRows)||textRows(this.text,this.portrait?240:280,17,this.password),row=Math.max(0,rows.findIndex((r,i)=>p>=r.start&&(p<=r.end||i===rows.length-1))),target=Math.max(0,Math.min(rows.length-1,row+(direction==='up'?-1:1))),current=rows[row];let x=0;for(const c of current.cells)if(c.end<=p)x=c.x+c.w;this.cursor=positionAt([rows[target]],x,0);}this.followCursor=true;}
 refreshLocal(){this.candidates=localCandidates(this.raw,this.layout,this.learned);this.composition=this.raw;this.candidateOffset=0;this.page=0;this.isLastPage=true;}
 learn(word,pinyin){if(this.password||!word||!pinyin)return;const list=this.learned.filter(x=>!(x.word===word&&x.pinyin===pinyin)),old=this.learned.find(x=>x.word===word&&x.pinyin===pinyin);list.push({word,pinyin,initials:deriveInitials(pinyin,word),count:(old?.count||0)+1});this.learned=list.sort((a,b)=>b.count-a.count).slice(0,800);this.store('native_keyboard_learning',this.learned);this.predict(word);}
 predict(word){if(this.password)return;const prev=this.lastWord;if(prev&&prev!=='__proto__'&&prev!=='constructor'&&prev!=='prototype'){this.bigrams[prev]=this.bigrams[prev]||Object.create(null);this.bigrams[prev][word]=(this.bigrams[prev][word]||0)+1;const keys=Object.keys(this.bigrams);while(keys.length>300)delete this.bigrams[keys.shift()];this.store('native_keyboard_bigrams',this.bigrams);}this.lastWord=word;this.candidateOffset=0;const values=Object.prototype.hasOwnProperty.call(this.bigrams,word)?this.bigrams[word]:{};this.predictions=Object.keys(values).sort((a,b)=>values[b]-values[a]).slice(0,12).map(word=>({word,prediction:true}));}
 select(candidate){if(!candidate||this.closed)return;if(this.pending){this.error='正在处理输入，请稍候再选词';return;}if(candidate.prediction){this.insert(candidate.word);this.predict(candidate.word);this.changed();return;}if(candidate.local||!this.session){this.insert(candidate.word);const raw=this.raw,pinyin=candidate.key||raw;this.raw=raw.slice(Math.min(raw.length,pinyin.replace(/'/g,'').length));this.learn(candidate.word,pinyin);this.refreshLocal();this.changed();return;}this._selectLearning=this.raw;this.invoke('selectCandidate',candidate.rimeIndex);this.changed();}
 candidatePage(direction){const capacity=keyboardCandidateCapacity(this.portrait),offset=this.candidateOffset||0;if(direction>0&&offset+capacity<(this.candidates.length?this.candidates:this.predictions||[]).length)this.candidateOffset+=capacity;else if(direction<0&&offset>0)this.candidateOffset=Math.max(0,offset-capacity);else if(this.session&&((direction<0&&this.page>0)||(direction>0&&!this.isLastPage)))this.invoke('changePage',direction<0);this.changed();}
 settleComposition(){if(!this.composition&&!this.raw)return;this.insert(this.raw||this.composition);this.dropSession();this.composition='';this.raw='';this.candidates=[];}
 confirm(key){const now=Date.now();if(this.confirmKey!==key||now>this.confirmUntil){this.confirmKey=key;this.confirmUntil=now+2200;this.error='再次点击确认'+(key==='clearLearning'?'清除学习':'清空');return false;}this.confirmKey='';this.error='';return true;}
 key(k,value){
  if(this.closed)return;
  if(k==='dismiss'||k==='submit'||k==='sendToApp'){this.dismiss(k==='submit',k==='sendToApp'?value:undefined);return;}
  if(this.pending&&!['cancel','theme','prevCandidates','nextCandidates'].includes(k)){this.deferred.push([k,value]);this.changed();return;}
  if(k==='retry'){this.settleComposition();this.dropSession();try{if(this.spell)this.startEngine(true);else this.error='设备没有拼音引擎，可使用本地词库';}catch(e){this.failed=true;this.error='拼音引擎重试失败';}this.changed();return;}
  if(k==='done'){if(this.composition){this.error='请先选择候选词或清除拼音';this.changed();return;}this.finish(this.text);return;}if(k==='cancel'){this.finish(null);return;}
  if(k==='prevCandidates'||k==='nextCandidates'){this.candidatePage(k==='prevCandidates'?-1:1);return;}
  if(k==='panel'){this.closeScan();this.panel=this.panel===value?'':value;this.changed();return;}
  if(k==='filter'){this.filterRepeated=!this.filterRepeated;this.changed();return;}
  if(k==='symNext'){this.symPage=((this.symPage||0)+1)%2;this.changed();return;}
  if(k==='symMode'){this.symEnglish=!this.symEnglish;this.symPage=0;this.changed();return;}
  if(k==='theme'){if(this.systemAppearance)return;this.dark=!this.dark;this.persistPreferences();this.changed();return;}
  if(k==='shift'){this.upper=!this.upper;this.changed();return;}
  if(k==='clear'){this.raw='';this.composition='';this.candidates=[];this.predictions=[];if(this.session)this.invoke('clearComposition');this.changed();return;}
  if(k==='mode'||k==='symbols'||k==='language'||k==='layout'){
   const nextLayout=k==='layout'?value:k==='symbols'?(this.layout==='num'||this.layout==='sym'?this.letterLayout:'sym'):k==='language'?(this.layout==='en'?this.chineseLayout:'en'):this.layout==='cn'?'en':this.layout==='en'?'num':'cn';
   if(!['cn','9','en','num','sym'].includes(nextLayout))return;this.settleComposition();this.dropSession();this.layout=nextLayout;if(this.chinese)this.chineseLayout=nextLayout;this.panel='';this.error='';if(['cn','9','en'].includes(nextLayout))this.letterLayout=nextLayout;this.persistPreferences();if(this.chinese&&this.spell)this.startEngine();this.changed();return;
  }
  if(['left','right','up','down','start','end'].includes(k)){this.settleComposition();this.move(k);this.changed();return;}
  if(k==='position'){this.settleComposition();this.cursor=boundary(this.text,Number(value));if(!this.selecting)this.anchor=null;this.followCursor=true;this.changed();return;}
  if(k==='select'){this.settleComposition();this.selecting=!this.selecting;this.anchor=this.selecting?this.cursor:null;this.changed();return;}
  if(k==='selectAll'){this.settleComposition();this.selecting=true;this.anchor=0;this.cursor=this.text.length;this.changed();return;}
  if(k==='copy'||k==='cut'){if(this.password){this.error='密码输入不记录或复制内容';this.changed();return;}this.settleComposition();const [a,b]=this.range(),text=a===b?this.text:this.text.slice(a,b);this.addClip(text);if(k==='cut'){if(a===b){this.anchor=0;this.cursor=this.text.length;}this.insert('');}this.changed();return;}
  if(k==='paste'){this.settleComposition();this.insert(value==null?this.history[0]||'':value);this.changed();return;}
  if(k==='clipDelete'){this.history.splice(Number(value),1);this.store('native_keyboard_clipboard',this.history);this.changed();return;}
  if(k==='clipClear'){if(this.confirm(k)){this.history=[];this.store('native_keyboard_clipboard',[]);}this.changed();return;}
  if(k==='clearText'){if(this.confirm(k)){this.key('clear');this.text='';this.cursor=0;this.anchor=null;this.selecting=false;}this.changed();return;}
  if(k==='clearLearning'){if(this.confirm(k)){this.settleComposition();this.dropSession();this.learned=[];this.bigrams={};this.predictions=[];this.lastWord='';this.store('native_keyboard_learning',[]);this.store('native_keyboard_bigrams',{});try{const r=this.spell?.clearLearning?.();if(r&&r.ok===false)this.error='本地学习已清除，拼音引擎清除失败';}catch(e){this.error='本地学习已清除，拼音引擎清除失败';}if(this.chinese&&this.spell){const error=this.error;this.startEngine();if(error)this.error=error;}}this.changed();return;}
  if(k==='system'){this.settleComposition();this.openSystem();return;}
  if(k==='scanWord'||k==='scanMulti'){this.settleComposition();this.startScan(k==='scanMulti'?1:0);return;}
  if(k==='scanStop'){this.closeScan();this.changed();return;}if(k==='scanClear'){this.scanText='';this.changed();return;}if(k==='scanInsert'){this.settleComposition();this.insert(this.scanText||'');this.scanText='';this.changed();return;}
  if(k==='backspace'){
   if(this.composition||this.raw){this.raw=this.raw.slice(0,-1);if(this.session)this.invoke('processKey',0xff08,0);else this.refreshLocal();}else{const [a,b]=this.range();if(a!==b)this.insert('');else if(a>0){const p=previous(this.text,a);this.text=this.text.slice(0,p)+this.text.slice(a);this.cursor=p;}this.anchor=null;this.followCursor=true;}this.changed();return;
  }
  if(k==='space'){if(this.candidates.length){this.select(this.candidates[0]);return;}if(this.composition){this.settleComposition();this.changed();return;}k=' ';}
  if(k==='enter'){if(this.composition)this.settleComposition();k='\n';}
  if(this.chinese&&(this.layout==='9'?/^[2-9]$/:/^[a-z']$/i).test(k)){
   if(!this.session&&!this.failed&&this.spell&&!this.resourcePending&&!this.fallbackWhileStarting){this.tick();if(!this.session){this.changed();return;}}if(this.filterRepeated&&this.layout==='cn'&&this.raw.endsWith(k.toLowerCase())&&!/[aeioung]/i.test(k))return;this.raw+=k.toLowerCase();if(this.session){this.invoke('processKey',k.toLowerCase().charCodeAt(0),0);}else this.refreshLocal();this.changed();return;
  }
  this.settleComposition();this.insert(k);this.predictions=[];this.changed();
 }
 addClip(text){if(this.password||!text)return;this.history=[String(text),...this.history.filter(x=>x!==text)].slice(0,30);this.store('native_keyboard_clipboard',this.history);}
 startScan(method){this.closeScan();try{this.scans=this.services.createScans?.();if(!this.scans?.available())throw Error('固件没有扫描接口');const scan=this.scans;scan.on('ocrStart',()=>{if(!this.closed&&this.scans===scan){this.scanning=true;this.changed();}});scan.on('ocrResult',text=>{if(!this.closed&&this.scans===scan){this.scanText=String(text||'');this.scanning=false;this.changed();}});scan.on('wordResult',text=>{if(!this.closed&&this.scans===scan&&!this.scanText){this.scanText=String(text||'');this.scanning=false;this.changed();}});scan.on('error',error=>{if(!this.closed&&this.scans===scan){this.error='扫描失败：'+error;this.scanning=false;this.changed();}});this.scanText='';if(!scan.start(method))throw Error('扫描启动失败');this.scanning=true;this.scanMethod=method;this.error='';}catch(e){this.closeScan();this.error=e.message||String(e);}this.changed();}
 closeScan(){const scan=this.scans;this.scans=null;this.scanning=false;try{scan?.release();}catch(e){this.error='扫描关闭失败';}}
 openSystem(){const g=this.services.global;if(!g?.startTextEdit||!g?.textEditFinished?.on){this.error='固件没有系统键盘接口';this.changed();return;}this.closeSystem();try{this.systemId=g.startTextEdit(JSON.stringify({text:this.text,placeholder:this.placeholder,autofocus:true,maxlength:-1,inputType:this.password?'Password':'ZhCNPreferred',multiLinesEditVisible:!this.password,confirmButtonDisabledOnTextEmpty:false}));if(!this.systemId)throw Error('系统键盘启动失败');this.systemHandler=(id,raw)=>{if(this.closed||id!==this.systemId)return;try{const r=typeof raw==='string'?JSON.parse(raw):raw;if(r?.editConfirmed){this.text=String(r.text??this.text);this.cursor=this.text.length;this.followCursor=true;}}catch(e){this.error='系统键盘返回格式错误';}this.closeSystem();this.changed();};g.textEditFinished.on(this.systemHandler);}catch(e){this.closeSystem();this.error=e.message;}this.changed();}
 closeSystem(){const g=this.services.global;try{if(this.systemHandler)g?.textEditFinished?.off(this.systemHandler);if(this.systemId)g?.closeTextEdit?.(this.systemId);}catch(e){}this.systemHandler=null;this.systemId='';}
 dismiss(submit=false,target){
  if(this.closed)return;
  if(!this.field&&!submit){this.finish(null);return;}
  if(this.pending){
   if(!this.dismissRequested)this.deferred.push(target?['sendToApp',target]:[submit?'submit':'dismiss']);
   this.dismissRequested={submit,target};
   return;
  }
  this.settleComposition();
  this.changed();
  this.finish(this.text,target);
 }
 finish(value,target){if(this.closed)return;this.closed=true;this.closeScan();this.closeSystem();this.touches.clear();this.dropSession();try{this.spell?.syncUserData?.();this.spell?.setStateCallback?.(null);}catch(e){}this.deferred=[];this.onDone(value,target);}
}

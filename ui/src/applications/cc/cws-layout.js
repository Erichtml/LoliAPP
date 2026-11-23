import {layoutText,primeTextMetrics,textMetricsRevision} from '../../components/text-layout';
function bodyOf(m){if(typeof m.content==='string')return m.content;return String(m.text||m.inputSummary||m.meta||(m.state==='thinking'?'正在思考…':''));}
// Prefix geometry is reused on scroll. Per-message layouts survive streaming
// changes to the last message; paint emits only intersecting lines.
export function cwsTimeline(p,messages,width,body){
 const revision=textMetricsRevision(),last=messages[messages.length-1],tail=last?bodyOf(last):'',key=[width,revision,p._featureRevision||0,messages.length,last?.answered,last?.state].join(':'),old=p._cwsIndex;
 function visible(index){p._labMax=Math.max(0,index.total-body);p._labOffset=Math.max(0,Math.min(p._labMax,p._labOffset||0));const scroll=Math.max(0,index.total-body-p._labOffset);let lo=0,hi=index.rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(index.rows[mid].y+index.rows[mid].h<scroll)lo=mid+1;else hi=mid;}const rows=[];for(let i=lo;i<index.rows.length&&index.rows[i].y<scroll+body;i++)rows.push(index.rows[i]);return {rows,scroll,total:index.total};}
 if(old&&old.messages===messages&&old.key===key&&old.tail===tail)return visible(old);
 if(!p._cwsLayouts)p._cwsLayouts=new WeakMap();p._cwsLayoutBuilds=(p._cwsLayoutBuilds||0)+1;
 const rows=[];let total=0;
 let latest=-1;for(let i=messages.length-1;i>=0;i--)if(['cc','assistant','kx'].includes(messages[i]?.role)&&bodyOf(messages[i])){latest=i;break;}
 for(let mi=0;mi<messages.length;mi++){
  const m=messages[mi];if(!m||typeof m!=='object')continue;
  const source=bodyOf(m),reason=String(m.reasoning||''),minor=['tool','sys','trigger','workdiv'].includes(m.role),self=m.role==='user',cw=self?width-36:width-24;
  const cacheKey=[cw,revision,m.state,m.answeredLabel,!!m.__mdFull,m._cwsExpanded,minor].join(':');let c=p._cwsLayouts.get(m);
  if(!c||c.key!==cacheKey||c.source!==source||c.reason!==reason){
   const lines=[];let height=0;
   const add=(value,type='paragraph',variant='',more=false)=>{
    const size=type==='code'?13:variant.startsWith('heading')?17:15,lineHeight=type==='code'?20:variant.startsWith('heading')?26:23;
    if(type==='spacer'){height+=10;return;}if(type==='hr'){lines.push({text:'',type,y:height,h:10});height+=10;return;}
    const str=String(value||'');for(let at=0;at<Math.max(1,str.length);at+=4000){const chunk=str.slice(at,at+4000);primeTextMetrics([chunk],size);const wrapped=layoutText(chunk,cw,{size,lineHeight,maxLines:2000}).text.split('\n');for(const line of wrapped){lines.push({text:line,type,variant,more,size,y:height,h:lineHeight});height+=lineHeight;}}
   };
   if(minor&&!m._cwsExpanded)add(source.replace(/\s+/g,' ').slice(0,140));
   else if(!self&&p.mdBlocksOf&&m.role==='cc'){
    for(const block of p.mdBlocksOf(m)||[]){const value=block.text!=null?block.text:(block.prefix||'')+(block.segments||[]).map(s=>s.text||'').join('');add(value,block.type||'paragraph',block.variant||'',block.variant==='more');}
   }else if(m.role==='ask'){
    add(m.kind==='question'?'需要你选择':(m.toolName||'权限请求'));
    if(m.kind!=='question'&&source)add(source);
    if(m.answeredLabel)add(m.answeredLabel,'paragraph','quote');
   }else add(source);
   c={key:cacheKey,source,reason,lines,h:minor&&!m._cwsExpanded?32:Math.max(24,height)+24+(reason?28:0),width:self?width-12:width};p._cwsLayouts.set(m,c);
  }
  const ask=m.role==='ask'&&!m.answered;
  const questions=ask&&m.kind==='question'?m.questions||[]:[];
  let options = [];
  if (questions.length) {
   if (c.questions !== questions) {
    c.questions = questions;
    c.options = questions.map(q => {
     const prompt = layoutText(q.question || q.header || '请选择',width-20,{size:13,maxLines:4}).text.split('\n');
     const choices = (q.options || []).map(option => {
      const label = typeof option === 'string' ? option : option.label;
      const labels = layoutText(label,width-46,{size:13,maxLines:3}).text.split('\n');
      const description = option.description ? layoutText(option.description,width-46,{size:12,maxLines:4}).text.split('\n') : [];
      return {label, labels, description, h:Math.max(36,16+labels.length*19+description.length*17)};
     });
     return {prompt, choices, h:prompt.length*20+10+choices.reduce((n,o)=>n+o.h+8,0)};
    });
   }
   options = c.options;
  }
  const controls=ask?(options.length?options.reduce((n,q)=>n+q.h,44):44):0;
  const actions=mi===latest&&!p.turnRunning&&!p.kxBusy&&!minor?34:0;
  rows.push({m,c,y:total,h:c.h+controls+actions+10,controls,options,actions});total+=c.h+controls+actions+10;
 }
 const index={messages,key,tail,rows,total};p._cwsIndex=index;return visible(index);
}

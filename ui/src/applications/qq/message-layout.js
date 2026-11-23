import {layoutText,primeTextMetrics,textMetricsRevision,chatTypography as type} from '../../components/text-layout';
// Rebuild prefix positions only when message data changes. Scroll uses binary search.
function label(p){return p.type==='text'?p.text:p.type==='at'?'@'+(p.name||p.qq):p.type==='face'?(p.text||'[表情]'):p.type==='record'?'语音消息':p.type==='file'?'文件：'+(p.name||'下载文件'):p.type==='forward'?'转发：'+(p.title||'聊天记录'):p.previewText||p.text||'['+p.type+']';}
export class MessageLayout {
  constructor(){this.rows=[];this.total=0;this.builds=0;this.cache=new WeakMap();}
  update(messages,revision,width,expanded,getParts){
    if(this.source===messages&&this.length===messages.length&&this.revision===revision&&this.width===width&&this.expanded===expanded&&this.metricsRevision===textMetricsRevision())return;
    const allParts=messages.map(m=>{const p=getParts(m)||[];return p.length?p:[{type:'text',text:m.text||''}];});
    primeTextMetrics(allParts.flat().filter(p=>p.type!=='image'&&p.type!=='mface').map(label),type.size);
    this.source=messages;this.length=messages.length;this.revision=revision;this.width=width;this.expanded=expanded;this.builds++;this.metricsRevision=textMetricsRevision();
    this.rows=[];this.total=0;const maxWidth=Math.min(width-116,410);
    let previous=null;
    for(let mi=0;mi<messages.length;mi++){
      const m=messages[mi],parts=allParts[mi];
      const signature=parts.map(p=>[p.type,p.text,p.name,p.previewText,p.src]);
      let cached=this.cache.get(m);
      const equal=cached&&cached.metricsRevision===this.metricsRevision&&cached.maxWidth===maxWidth&&cached.expanded===(expanded===m)&&cached.status===m.sendStatus&&cached.tip===m.isTip&&cached.signature.length===signature.length&&signature.every((a,i)=>a.every((v,k)=>v===cached.signature[i][k]));
      if(!equal){
        let body=0,bodyW=type.minContentWidth;const blocks=[];
        for(let pi=0;pi<parts.length;pi++){
          const p=parts[pi],image=p.type==='image'||p.type==='mface',text=label(p),d=image?{w:140,h:96}:layoutText(text,maxWidth,{size:type.size,lineHeight:type.lineHeight,maxLines:expanded===m?20:5});
          if(blocks.length)body+=type.blockGap;blocks.push({p,pi,text:image?text:d.text,h:d.h,y:body,image});body+=d.h;bodyW=Math.max(bodyW,d.w);
        }
        const bubbleH=body+type.paddingY*2;
        cached={metricsRevision:this.metricsRevision,maxWidth,expanded:expanded===m,status:m.sendStatus,tip:m.isTip,signature,blocks,w:Math.min(maxWidth+type.paddingX*2,bodyW+type.paddingX*2),bubbleH};this.cache.set(m,cached);
      }
      cached.blocks.forEach((block,i)=>{block.p=parts[i];});
      const same=previous&&!previous.isTip&&!m.isTip&&!!previous.isSelf===!!m.isSelf&&(m.isSelf||(m.senderId&&String(previous.senderId)===String(m.senderId)));
      const time=Number(m.time)||0,oldTime=Number(previous&&previous.time)||0,unit=Math.max(time,oldTime)>1e12?1000:1;
      const grouped=!!same&&(!time||!oldTime||(time>=oldTime&&time-oldTime<=300*unit));
      const header=!m.isTip&&!m.isSelf&&!grouped?22:0;
      const h=m.isTip?34:header+cached.bubbleH+(m.sendStatus==='failed'?24:0);
      this.rows.push({m,blocks:cached.blocks,w:cached.w,y:this.total,h,header,bubbleH:cached.bubbleH,showAvatar:!m.isSelf&&!grouped&&!m.isTip,showSender:header>0});this.total+=h+(grouped?6:12);previous=m;
    }
  }
  visible(scrollTop,height){
    let lo=0,hi=this.rows.length;
    while(lo<hi){let mid=(lo+hi)>>1,r=this.rows[mid];if(r.y+r.h<scrollTop)lo=mid+1;else hi=mid;}
    const out=[];for(let i=lo;i<this.rows.length&&this.rows[i].y<scrollTop+height;i++)out.push(this.rows[i]);return out;
  }
}

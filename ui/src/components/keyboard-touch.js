import {PORTRAIT_KEYBOARD_TOP} from './input-field';
import {positionAt} from './keyboard-text';
const within=(p,r)=>r&&p.x>=r.x&&p.x<r.x+r.w&&p.y>=r.y&&p.y<r.y+r.h;
export function keyboardTouch(k,host,phase,event){
 if(k.closed||host._hidden||host._controlOpen||host._overview){k.touches.clear();return false;}
 if(k.systemId){k.touches.clear();return true;}
 const scene=host._scene;if(!scene)return false;
 if(host._sceneOwner!=null&&host._sceneOwner!==host.inputOwner()){k.touches.clear();return true;}
 if(phase==='cancel'){const had=k.touches.size>0;k.touches.clear();host.invalidateCanvas();return had;}
 let source=event||{};for(const candidate of [event,event?.data,event?.detail,event?.detail?.data])if(candidate&&(candidate.changedTouches||candidate.touches)){source=candidate;break;}
 let changed=source.changedTouches?.length?source.changedTouches:source.touches||[source];
 if(phase==='end'&&!source.changedTouches?.length&&source.touches){const remaining=new Set(Array.from(source.touches).map(t=>String(t.identifier??t.id??'single')));changed=Array.from(k.touches).filter(([id])=>!remaining.has(id)).map(([,touch])=>touch.raw);}
 let handled=false;
 for(const raw of Array.from(changed)){
  const p=host.point({changedTouches:[raw]});if(!p)continue;const id=String(raw.identifier??raw.id??'single');
  if(phase==='start'){
   if(k.touches.has(id)){handled=true;continue;}const backEdge=k.portrait&&p.y>=PORTRAIT_KEYBOARD_TOP?8:16;
   if(p.y<=24||p.x<=backEdge||host._touch?.pull)continue;
   const hit=scene.at(p.x,p.y);if(hit?.payload?.method!=='canvasKeyboard')continue;
   const [key,value]=hit.payload.args||[];k.touches.set(id,{raw,x:p.x,y:p.y,lastX:p.x,lastY:p.y,key,value,hit,start:Date.now(),repeatAt:Date.now()+480,revision:k.stateRevision||0,panel:k.panel});handled=true;
  }else{
   const t=k.touches.get(id);if(!t)continue;handled=true;const dx=p.x-t.x,dy=p.y-t.y;
   if(phase==='move'){
    if(t.key==='position'&&within({x:t.x,y:t.y},k.editorRect)){
     if(Math.hypot(dx,dy)>6){t.cancelled=true;if(k.selecting){k.cursor=positionAt(k.editorRows,p.x-k.editorRect.x,p.y-k.editorRect.y+(k.textOffset||0));k.followCursor=true;}else{k.textOffset=Math.max(0,(k.textOffset||0)-(p.y-t.lastY));k.followCursor=false;}}
    }else if(t.panel==='clip'&&Math.abs(dy)>6){t.cancelled=true;k.panelOffset=Math.max(0,Math.min(k.panelMax||0,(k.panelOffset||0)-(p.y-t.lastY)));}
    else if(Math.hypot(dx,dy)>12)t.cancelled=true;
    t.raw=raw;t.lastX=p.x;t.lastY=p.y;
   }else if(phase==='end'){
    k.touches.delete(id);
    if(t.key==='candidate'&&Math.abs(dx)>28&&Math.abs(dx)>Math.abs(dy)*1.4){k.candidatePage(dx<0?1:-1);}
    else if(!t.cancelled&&!t.repeated&&k.panel===t.panel&&within(p,t.hit)){
     if(t.key==='candidate'){if(t.revision===(k.stateRevision||0))k.select(t.value);}
     else k.key(t.key==='insert'?t.value:t.key,t.key==='insert'?undefined:t.value);
    }
   }
  }
 }
 if(handled){host._keyboardTouchAt=Date.now();host.invalidateCanvas();}
 return handled;
}

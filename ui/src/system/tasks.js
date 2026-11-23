// Bounded, in-memory recent tasks. Never persists messages, credentials or previews.
export class RecentTasks {
  constructor(){this.items=[];this.offset=0;this.portraitOffset=0;}
  remember(task){
    const old=this.items.find(t=>t.id===task.id);
    this.items=this.items.filter(t=>t.id!==task.id);
    this.items.unshift({...old,...task});
    this.items=this.items.slice(0,10);this.clamp();
  }
  get(id){return this.items.find(t=>t.id===id);}
  remove(id){this.items=this.items.filter(t=>t.id!==id);this.clamp();}
  clear(){this.items=[];this.offset=0;this.portraitOffset=0;}
  maxOffset(portrait=false){return portrait?Math.max(0,Math.ceil(this.items.length/2)*404-24-786):Math.max(0,(this.items.length-1)*180);}
  clamp(){this.offset=Math.max(0,Math.min(this.offset,this.maxOffset()));this.portraitOffset=Math.max(0,Math.min(this.portraitOffset,this.maxOffset(true)));}
  scroll(dx,portrait=false){if(portrait)this.portraitOffset+=dx;else this.offset+=dx;this.clamp();}
}
export function taskGesture(t,p){
  const dx=p.x-t.x,dy=t.y-p.y;
  return dy>=32&&dy>Math.abs(dx)*1.4;
}

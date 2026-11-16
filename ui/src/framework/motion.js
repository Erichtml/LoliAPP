// Animate display-list layers without remeasuring text or retaining business payloads.
const ease=t=>1-Math.pow(1-Math.max(0,Math.min(1,t)),3);
function shiftCommand(c,dy,opacity){const out={...c,y:Math.round(c.y+dy),opacity:(c.opacity==null?1:c.opacity)*opacity};if(c.clip)out.clip=c.clip.slice();return out;}
export class SceneMotion {
  constructor(){this.layers=new Map();this.active=false;}
  reset(){this.layers.clear();this.active=false;}
  compose(scene,now,pressed){
    if(!this.active&&!pressed&&(scene.groups||[]).every(g=>{const state=this.layers.get(g.name);return g.name==='loli-page'&&state&&state.key===g.key;}))return scene;
    const commands=[],hits=[];let ci=0,hi=0;this.active=false;
    for(const g of scene.groups||[]){
      commands.push(...scene.commands.slice(ci,g.start));hits.push(...scene.hits.slice(hi,g.hitStart));
      const current=scene.commands.slice(g.start,g.end),currentHits=scene.hits.slice(g.hitStart,g.hitEnd);
      let state=this.layers.get(g.name);
      if(!state)state={key:g.key,commands:current,start:now-220,old:[]};
      if(state.key!==g.key){state={key:g.key,commands:current,start:now,old:g.name==='loli-page'?[]:(state.rendered||state.commands).filter(c=>(c.opacity==null?1:c.opacity)>.08).slice(-384)};}
      const t=Math.min(1,Math.max(0,(now-state.start)/180)),p=ease(t),moving=t<1;
      const layerStart=commands.length;
      if(moving){
        this.active=true;
        if(state.old.length)commands.push(...state.old.map(c=>shiftCommand(c,-6*p,1-p)));
        commands.push(...current.map(c=>shiftCommand(c,8*(1-p),p)));
        for(const h of currentHits){const full=h.w===scene.w&&h.h===scene.h;hits.push({...h,y:full?h.y:Math.round(h.y+8*(1-p))});}
        // Keep outside clicks consumed until an exiting modal has disappeared.
        if(!current.length&&state.old.length&&g.name==='overlay')hits.push({x:0,y:0,w:scene.w,h:scene.h,action:'noop'});
      }else{commands.push(...current);hits.push(...currentHits);state.old=[];}
      state.rendered=commands.slice(layerStart);state.commands=current;this.layers.set(g.name,state);ci=g.end;hi=g.hitEnd;
    }
    commands.push(...scene.commands.slice(ci));hits.push(...scene.hits.slice(hi));
    if(pressed){
      const p=pressed.release==null?1:Math.max(0,1-(now-pressed.release)/120);
      if(p>0){const h=pressed.hit;commands.push({kind:'rect',x:h.x,y:h.y,w:h.w,h:h.h,radius:9,color:'#ffffff',opacity:.10*p});if(pressed.release!=null)this.active=true;}
    }
    scene.commands=commands;scene.hits=hits;return scene;
  }
}

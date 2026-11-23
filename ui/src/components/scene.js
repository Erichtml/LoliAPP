import { iconSVG } from './icons';
import { palette, themeColor, uiColors } from './theme';
export function sceneViewport(w,h,width,height,portrait=false){
  const fitX=width/w,fitY=height/h,scale=Math.min(fitX,fitY);
  // Fill portrait pen screens with nearby aspect ratios. Keep the uniform fit
  // for larger differences so fixed layouts remain legible and reachable.
  const fill=portrait&&Math.max(fitX,fitY)<=scale*1.15;
  const scaleX=fill?fitX:scale,scaleY=fill?fitY:scale;
  return {scale,scaleX,scaleY,offsetX:fill?0:(width-w*scale)/2,offsetY:fill?0:(height-h*scale)/2};
}

export function projectBounds(viewport,x,y,w,h){
  const {scaleX,scaleY,offsetX,offsetY}=viewport;
  const left=Math.round(offsetX+x*scaleX),top=Math.round(offsetY+y*scaleY);
  return [left,top,Math.round(offsetX+(x+w)*scaleX)-left,Math.round(offsetY+(y+h)*scaleY)-top];
}

// Framework display-list builder. Hit regions share the same bounds as painting.
const controls = {
  glass: themeColor('#202020dd', '#f7f8fbea'),
  selected: themeColor('#e5e5eb', '#2e3545'),
  onSelected: themeColor('#19191d', '#ffffff'),
};

export class Scene {
  constructor(w,h){this.light=palette.appearance==='light';this.w=w;this.h=h;this.commands=[];this.hits=[];this.clip=null;this.groups=[];}
  get appearance(){return this.light?'light':'dark';}
  color(value){return value && typeof value==='object'?value[this.appearance]:value;}
  add(kind,x,y,w,h,props){if(w<=0||h<=0)return;const c=Object.assign({kind,x,y,w,h},props||{});if(c.color!=null)c.color=this.color(c.color);if(this.clip)c.clip=this.clip.slice();this.commands.push(c);}
  rect(x,y,w,h,color,radius=0){this.add('rect',x,y,w,h,{color,radius});}
  glass(x,y,w,h,radius=14,tint=controls.glass,extra){this.add('glass',x,y,w,h,Object.assign({radius,color:tint},extra||{}));}
  text(text,x,y,w,h,size=16,color=uiColors.ink,extra){this.add('text',x,y,w,h,Object.assign({text:String(text==null?'':text),size,color,font:palette.font},extra||{}));}
  image(path,x,y,w,h,radius=0){this.add('image',x,y,w,h,{radius,path:String(path||'').replace(/^file:\/\//,'')});}
  icon(name,x,y,size=22,color=uiColors.muted){this.add('svg',x,y,size,size,{data:iconSVG(name,this.color(color))});}
  iconButton(name,x,y,action,payload,active=false){this.rect(x,y,32,32,active?controls.selected:uiColors.line,9);this.icon(name,x+7,y+7,18,active?controls.onSelected:uiColors.ink);this.hit(Math.max(0,Math.min(this.w-44,x-6)),Math.max(0,Math.min(this.h-44,y-6)),44,44,action,payload);}
  hit(x,y,w,h,action,payload){let a={x,y,w,h,action,payload};if(this.clip){const c=this.clip;const r=Math.min(x+w,c[0]+c[2]),b=Math.min(y+h,c[1]+c[3]);a.x=Math.max(x,c[0]);a.y=Math.max(y,c[1]);a.w=r-a.x;a.h=b-a.y;}if(a.w>0&&a.h>0)this.hits.push(a);}
  blockInput(){const clip=this.clip;this.clip=null;this.hit(0,0,this.w,this.h,'noop');this.clip=clip;}
  button(label,x,y,w,h,action,payload,active=false){this.rect(x,y,w,h,active?controls.selected:uiColors.raised,8);this.text(label,x+4,y,w-8,h,15,active?controls.onSelected:uiColors.ink,{align:'center',valign:'center'});this.hit(x,y,w,h,action,payload);}
  withClip(bounds,fn){const old=this.clip;this.clip=bounds;fn();this.clip=old;}
  group(name,key,fn){const g={name,key,start:this.commands.length,hitStart:this.hits.length};fn();g.end=this.commands.length;g.hitEnd=this.hits.length;this.groups.push(g);}
  at(x,y){for(let i=this.hits.length-1;i>=0;i--){let a=this.hits[i];if(x>=a.x&&y>=a.y&&x<a.x+a.w&&y<a.y+a.h)return a;}return null;}
  serialize(width=this.w,height=this.h){
    if(width===this.w&&height===this.h)return JSON.stringify(this.commands);
    const viewport=this.viewport(width,height);
    const {scale,scaleX,scaleY,offsetX,offsetY}=viewport;
    const bounds=(x,y,w,h)=>projectBounds(viewport,x,y,w,h);
    return JSON.stringify(this.commands.map(c=>{
      const out={...c};[out.x,out.y,out.w,out.h]=bounds(c.x,c.y,c.w,c.h);
      // Paint at the target resolution; never stretch a rasterized frame or glyph.
      if((c.kind==='svg'||c.kind==='image'||c.kind==='rect')&&c.w===c.h&&(c.kind!=='rect'||scaleX!==scaleY)){
        out.w=Math.round(c.w*scale);out.h=Math.round(c.h*scale);
        out.x=Math.round(offsetX+(c.x+c.w/2)*scaleX-out.w/2);out.y=Math.round(offsetY+(c.y+c.h/2)*scaleY-out.h/2);
      }
      if(c.size!=null)out.size=Math.max(c.minSize||1,Math.round(c.size*scale*64)/64);
      if(c.kind==='text'&&c.font!=='classic'){
        const right=out.x+out.w;
        out.x=Math.round((offsetX+c.x*scaleX)*4)/4;
        out.w=Math.max(0,right-out.x);
      }
      if(c.lineHeight!=null)out.lineHeight=Math.max(1,c.lineHeight*scaleY);
      if(c.radius!=null)out.radius=c.radius*scale;
      if(c.clip)out.clip=bounds(...c.clip);
      return out;
    }));
  }
  dim(color){
    const hole=this.commands.find(c=>c.kind==='videoHole');
    if(!hole){this.rect(0,0,this.w,this.h,color);return;}
    this.rect(0,0,this.w,hole.y,color);
    this.rect(0,hole.y+hole.h,this.w,this.h-hole.y-hole.h,color);
    this.rect(0,hole.y,hole.x,hole.h,color);
    this.rect(hole.x+hole.w,hole.y,this.w-hole.x-hole.w,hole.h,color);
  }
  viewport(width,height){return sceneViewport(this.w,this.h,width,height,this.portrait===true);}
}

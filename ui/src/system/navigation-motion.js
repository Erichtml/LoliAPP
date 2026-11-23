const clamp=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,t)=>a+(b-a)*t;
export class NavigationMotion {
 constructor(){this.state=null;}
 get active(){return !!this.state;}
 get settling(){return !!(this.state&&this.state.end);}
 reset(){this.state=null;}
 destination(build){
  const s=this.state;
  if(!s||!s.end)return build();
  // Keep the destination stable for the short settle; never cache moving overlays.
  if(!s.destination)s.destination=build();
  const source=s.destination,scene=Object.assign(Object.create(Object.getPrototypeOf(source)),source);
  scene.commands=source.commands.slice();scene.hits=source.hits.slice();scene.groups=source.groups.slice();
  return scene;
 }
 begin(kind,path,w,h){const radius=Math.min(w,h)*20/280;this.state={kind,path,w,h,baseRadius:radius,value:{scale:1,x:0,y:0,opacity:1,radius},end:null};}
 follow(distance,dx=0,dy=0){const s=this.state;if(!s||s.end)return;const p=clamp(distance/(s.kind==='home'?180:160));s.value=s.kind==='home'?{scale:1-.12*p,x:Math.max(-56,Math.min(56,dx*.7)),y:-Math.min(56,distance*.24)+Math.max(-28,Math.min(28,dy*.08)),opacity:1,radius:s.baseRadius*(1-.12*p)}:{scale:1-.035*p,x:Math.min(90,distance*.32),y:0,opacity:1,radius:s.baseRadius*(1-.035*p)};}
 finish(commit,now){const s=this.state;if(!s)return;s.from={...s.value};s.to=!commit?{scale:1,x:0,y:0,opacity:1,radius:s.baseRadius}:s.kind==='home'?{scale:.22,x:0,y:s.h*.24,opacity:0,radius:s.baseRadius*.22}:{scale:.96,x:s.w,y:0,opacity:0,radius:s.baseRadius*.96};s.start=now;s.duration=commit?300:210;s.end=true;}
 compose(scene,now){const s=this.state;if(!s)return;if(s.end){const t=clamp((now-s.start)/s.duration),p=1-Math.pow(1-t,3);for(const k of ['scale','x','y','opacity'])s.value[k]=lerp(s.from[k],s.to[k],p);if(t>=1){this.reset();return;}}
  s.value.radius=s.baseRadius*s.value.scale;
  const v=s.value,w=s.w*v.scale,h=s.h*v.scale,x=(s.w-w)/2+v.x,y=(s.h-h)/2+v.y;
  if(!s.end){scene.commands=[];scene.rect(0,0,s.w,s.h,'#101216');scene.hits=[];}
  scene.add('image',x,y,w,h,{path:s.path,radius:v.radius,opacity:v.opacity});
 }
}

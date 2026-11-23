import {projectBounds} from './scene';

// Falcon's primary UI plane also needs a native hole above its opaque input surface.
// Keep it mounted offscreen when idle: removing it can leave stale transparent pixels.
export function videoHoleStyle(scene,width,height){
 const parked={position:'fixed',left:'-2px',top:'-2px',width:'1px',height:'1px',zIndex:10000,backgroundColor:'transparent'};
 const command=scene?.commands.find(c=>c.kind==='videoHole');
 if(!command)return parked;
 const [x,y,w,h]=projectBounds(scene.viewport(scene.portrait?height:width,scene.portrait?width:height),command.x,command.y,command.w,command.h);
 const r=scene.portrait?{x:y,y:height-x-w,w:h,h:w}:{x,y,w,h};
 return {...parked,left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'};
}

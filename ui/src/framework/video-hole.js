// Falcon's primary UI plane also needs a native hole above its opaque input surface.
// Keep it mounted offscreen when idle: removing it can leave stale transparent pixels.
export function videoHoleStyle(scene,width,height){
 const parked={position:'fixed',left:'-2px',top:'-2px',width:'1px',height:'1px',zIndex:10000,backgroundColor:'transparent'};
 if(!scene||!scene.commands.some(c=>c.kind==='videoHole'))return parked;
 const hole=JSON.parse(scene.serialize(scene.portrait?height:width,scene.portrait?width:height)).find(c=>c.kind==='videoHole');
 if(!hole)return parked;
 const r=scene.portrait?{x:hole.y,y:height-hole.x-hole.w,w:hole.h,h:hole.w}:hole;
 return {...parked,left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'};
}

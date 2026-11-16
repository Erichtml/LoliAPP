// Frame-loop inertia; no timer, overscroll allocation, or catch-up after backgrounding.
export function stepScroll(offset,velocity,elapsed,max){
 const dt=Math.max(0,Math.min(32,elapsed));
 const next=Math.max(0,Math.min(Math.max(0,max),offset+velocity*dt));
 const speed=velocity*Math.exp(-dt/105);
 return {offset:next,velocity:next===0||next===max||Math.abs(speed)<.035?0:speed};
}

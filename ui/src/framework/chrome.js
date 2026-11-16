// Shared visual rhythm for the wide, short display.
export const UI={background:'#101113',surface:'#1b1c20',raised:'#24252b',line:'#ffffff10',ink:'#f3f3f5',muted:'#9899a3'};
export function header(s){s.rect(24,47,888,1,UI.line);}
export function tab(s,label,x,y,w,action,payload,selected){
 s.text(label,x,y,w,36,16,selected?UI.ink:UI.muted,{align:'center',valign:'center',weight:selected?600:400});
 if(selected)s.rect(x+(w-24)/2,y+34,24,2,UI.ink,1);
 s.hit(x,y-4,w,44,action,payload);
}
export function surface(s,x,y,w,h,r=14){s.rect(x,y,w,h,UI.surface,r);}

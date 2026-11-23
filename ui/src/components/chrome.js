
import {themeColor} from './theme';

const chromeBg = themeColor('#101113', '#f4f5f8');
const chromeSurface = themeColor('#1b1c20', '#ffffff');
const chromeRaised = themeColor('#24252b', '#e9ecf2');
const chromeLine = themeColor('#ffffff10', '#252c401a');
const chromeInk = themeColor('#f3f3f5', '#262a34');
const chromeMuted = themeColor('#9899a3', '#626978');

// Shared visual rhythm for the wide, short display.
export const UI={background:chromeBg,surface:chromeSurface,raised:chromeRaised,line:chromeLine,ink:chromeInk,muted:chromeMuted};
export function header(s){s.rect(24,47,888,1,UI.line);}
export function tab(s,label,x,y,w,action,payload,selected){
 s.text(label,x,y,w,36,16,selected?UI.ink:UI.muted,{align:'center',valign:'center',weight:selected?600:400});
 if(selected)s.rect(x+(w-24)/2,y+34,24,2,UI.ink,1);
 s.hit(x,y-4,w,44,action,payload);
}
export function surface(s,x,y,w,h,r=14){s.rect(x,y,w,h,UI.surface,r);}

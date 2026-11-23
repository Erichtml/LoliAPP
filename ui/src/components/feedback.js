import {UI} from './chrome';
import {themeColor} from './theme';

const toastBackground = themeColor('#292b31f5', '#fffffffe');

// Nonmodal feedback: reserve only the visible card, never lock the whole page.
export function toast(s,message){
 if(!message)return;
 const w=Math.min(416,s.w-32),h=56,x=(s.w-w)/2,y=s.h-(s.portrait?142:78);
 s.rect(x,y+3,w,h,'#00000028',16);
 s.rect(x,y,w,h,toastBackground,16);
 s.text(String(message),x+16,y+6,w-32,h-12,14,UI.ink,{align:'center',valign:'center',wrap:true,lineHeight:20});
 s.hit(x,y,w,h,'noop');
}
export function failure(s,title,message){
 const w=Math.min(440,s.w-32),x=(s.w-w)/2,y=Math.max(60,(s.h-166)/2);
 s.rect(0,0,s.w,s.h,UI.background);s.blockInput();
 s.iconButton('chevron',12,8,'portAction',{method:'mobileHome',args:[]});
 s.text(title||'应用暂时无法打开',x,y,w,32,20,UI.ink,{align:'center',valign:'center'});
 s.text(String(message||'请重试'),x+8,y+40,w-16,60,14,UI.muted,{align:'center',valign:'center',wrap:true,lineHeight:20});
 const bw=Math.min(156,w);s.button('重新打开',s.w/2-bw/2,y+116,bw,44,'portAction',{method:'retryBoot',args:[]},true);
}

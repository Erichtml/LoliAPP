import {inputField} from '../input-field';
import {palette,themeColor,uiColors} from '../theme';
const original={loliapp:'ios_icon.png',qq:'qq2.png',files:'files1.png',chaty:'chaty1.png',shop:'shop2.png',camera:'xj1.png',gallery:'xc1.png',timetable:'timetable1.png',tools:'tools0.png',rccws:'yuanchengkongzhi.icon.png',assis:'assis0.png',bilibili:'bili5.png',music:'music1.png',novel:'novel.png',settings:'settings1.png'};
export const appIcon=id=>id==='loliapp'?'asset://ios_icon.png':original[id]?'asset://desktop/'+original[id]:'';
const ink=themeColor('#f5f5f2','#252a34'),muted=themeColor('#a1a1ad','#5e6573');
function text(s,t,x,y,w,h,size=14,color=ink,align='left'){s.text(t,x,y,w,h,size,color,{align,valign:'center'});}
function dockGlass(scene,x,y,width,height,radius){
 scene.rect(x+2,y+4,width-4,height,'#16162326',radius);
 scene.glass(x,y,width,height,radius,'#fffefaaf',{refraction:1.5});
 scene.rect(x+radius,y+1,width-2*radius,1,'#ffffffb3',1);
}
function icon(s,a,x,y,size=48){
 const path=appIcon(a.id);
 if(path)s.image(path,x,y,size,size,size*.24);
 else s.icon(a.icon||'grid',x+size*.17,y+size*.17,size*.66,ink);
}
export function wallpaper(s,interior=false){
 s.rect(0,0,s.w,s.h,s.light?'#f0f2f7':'#101113');
 if(!interior)s.add('svg',0,0,936,280,{data:'<svg xmlns="http://www.w3.org/2000/svg" width="936" height="280"><defs><radialGradient id="a"><stop stop-color="#8a819c" stop-opacity=".14"/><stop offset="1" stop-color="#8a819c" stop-opacity="0"/></radialGradient><radialGradient id="b"><stop stop-color="#c4b59e" stop-opacity=".06"/><stop offset="1" stop-color="#c4b59e" stop-opacity="0"/></radialGradient></defs><ellipse cx="180" cy="0" rx="510" ry="320" fill="url(#a)"/><ellipse cx="850" cy="280" rx="400" ry="220" fill="url(#b)"/></svg>'});
}
export function homeLayout(m,all=false){
 const portrait=m.orientation==='portrait',w=portrait?280:936,h=portrait?936:280;
 const cols=portrait?3:9,top=portrait?140:Math.max(40,Math.round(h*.17)),dockY=h-(portrait?86:Math.max(56,Math.round(h*.22)));
 const rows=portrait?6:2,rowH=portrait?104:Math.min(76,Math.max(62,Math.floor((dockY-top-14)/rows)));
 return {portrait,w,h,cols,rows,top,cell:portrait?84:96,rowH,left:portrait?14:36,capacity:cols*rows,dockY};
}
export function phoneHome(s,v,all=false){
 const m=v._loli,g=homeLayout(m,all),{w,h,portrait}=g;
 s.rect(0,0,w,h,'#121318');
 // The renderer center crops rounded images to cover their bounds.
 s.image('asset://wallpapers/starry-town-'+(portrait?'portrait':'landscape')+'.jpg',0,0,w,h,portrait?0.5:0);

 statusBar(s,v);
 if(portrait){text(s,m.query?'搜索结果':'所有应用',20,54,w-80,30,22);if(v._appPages?.keyboard?.field==='desktop-search'){s.rect(16,88,w-32,34,uiColors.surface,10);inputField(s,'desktop-search',m.query,'搜索应用',24,88,w-48,34,14,ink,muted);}else text(s,m.query||m.date,20,92,w-40,24,12,muted);s.iconButton('search',w-56,50,'loliSearch');}
 else{s.iconButton('search',w-60,Math.max(0,Math.round((g.top-40)/2)),'loliSearch');}
 const allApps=m.available(''),apps=m.query?m.available(m.query):allApps,dockIds=['qq','files','camera','gallery'];
 const dock=dockIds.map(id=>allApps.find(a=>a.id===id)).filter(Boolean);
 const entries=apps;
 const pages=Math.max(1,Math.ceil(entries.length/g.capacity));
 m.homePages=pages;m.homeWidth=w;m.homePage=Math.max(0,Math.min(pages-1,m.homePage||0));
 m.homeOffset=Math.max(0,Math.min((pages-1)*w,m.homeOffset||0));m.scrollMax=0;
 const bottom=g.top+g.rows*g.rowH;
 s.withClip([0,g.top,w,bottom-g.top],()=>{
  entries.forEach((a,i)=>{const page=Math.floor(i/g.capacity),n=i%g.capacity;
   const x=g.left+(n%g.cols)*g.cell+page*w-m.homeOffset,y=g.top+Math.floor(n/g.cols)*g.rowH;
   if(x+g.cell<=0||x>=w)return;
   icon(s,a,x+(g.cell-48)/2,y,48);text(s,a.name,x,y+50,g.cell,26,13,ink,'center');if(m.pinnedApps?.includes(a.id))s.rect(x+g.cell/2-2,y+74,4,4,palette.accent,2);
   s.hit(x+4,y,g.cell-8,76,'loliApp',a);
  });
 });
 if(!entries.length)text(s,m.query?'没有匹配的应用':'暂无更多应用',16,g.top+44,w-32,36,16,muted,'center');
 const dotsY=g.dockY-12;
 for(let i=0;pages>1&&i<pages;i++){const active=i===m.homePage;const dx=w/2+(i-(pages-1)/2)*12;s.rect(dx-(active?4:2.5),dotsY,active?8:5,5,active?ink:muted,3);}
 const count=dock.length+1,step=portrait?46:56,dockH=portrait?52:Math.min(52,Math.max(44,h-g.dockY-6)),iconSize=Math.min(36,dockH-12),dw=count*step+20,x=(w-dw)/2,y=g.dockY;
 dockGlass(s,x,y,dw,dockH,dockH/2);
 dock.forEach((a,i)=>{const bx=x+10+i*step;icon(s,a,bx+(step-iconSize)/2,y+(dockH-iconSize)/2,iconSize);s.hit(bx,y,step,dockH,'loliApp',a);});
 const bx=x+10+dock.length*step,settingsSize=Math.min(22,dockH-16);s.icon('settings',bx+(step-settingsSize)/2,y+(dockH-settingsSize)/2,settingsSize,'#303541');s.hit(bx,y,step,dockH,'loliPage','settings');
}

export function statusBar(s,v){
 const m=v._loli,state=m.deviceStatus||{},w=s.w,portrait=s.h>s.w,right=portrait?w-12:w-76;
 text(s,m.clock||'--:--',16,4,54,28,14,ink);
 const qqUnread=(v.chatList||[]).reduce((n,c)=>n+Math.max(0,Number(c.unread)||0),0),unread=v._services&&v._services.notifications?v._services.notifications.badge():qqUnread;
 s.icon('chat',77,10,14,unread?ink:muted);if(unread)text(s,unread>99?'99+':String(unread),95,4,32,28,12,ink);
 s.hit(72,0,50,36,'controlOpen','notifications');
 const batteryX=right-27,wifiX=right-114,btX=right-138;
 s.icon('bluetooth',btX,9,16,state.bluetooth===true?ink:'#656570');
 s.hit(btX-4,0,24,36,'loliSystemOpen','bluetooth');
 s.icon('wifi',wifiX,9,17,state.wifi===true?ink:'#656570');if(state.wifi!==true){s.rect(wifiX,25,17,1,state.wifi===false?'#92929c':'#55555f');}
 s.hit(wifiX-3,0,28,36,'loliSystemOpen','wifi');
 text(s,state.battery==null?'—':state.battery+'%',right-90,4,56,28,12,ink,'right');
 s.rect(batteryX,10,25,13,'#a1a1ad',3);s.rect(batteryX+1.5,11.5,22,10,'#17181e',2);s.rect(batteryX+25,14,2,5,'#a1a1ad',1);
 if(state.battery!=null)s.rect(batteryX+3,13,19*Math.max(0,Math.min(100,state.battery))/100,7,state.charging?'#a8dab7':state.battery<=15?'#ee9295':ink,1);
 if(state.charging)s.icon('bolt',batteryX+7,9,14,'#17181e');
}

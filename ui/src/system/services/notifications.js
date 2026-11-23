const KEY='native_notifications_v1';
const bounded=(x,n)=>String(x==null?'':x).slice(0,n);
export class NotificationCenter {
 constructor(db,changed=()=>{}){this.db=db;this.changed=changed;this.entries=[];this.muted=[];this.disabled=[];this.seen=new Map();this.silent=false;this.sequence=0;this.banner=null;this.dead=false;try{const v=db&&db.read(KEY);if(v){this.disabled=Array.isArray(v.disabled)?v.disabled.filter(x=>typeof x==='string').slice(0,64):[];this.silent=!!v.silent;this.muted=Array.isArray(v.muted)?v.muted.filter(x=>typeof x==='string').slice(0,64):[];}}catch(e){}}
 // Message previews deliberately stay in memory; account changes erase them.
 save(){try{if(this.db)this.db.write(KEY,{silent:this.silent,muted:this.muted,disabled:this.disabled});}catch(e){}if(!this.dead)this.changed();}
 push(msg){if(this.dead||!msg||!msg.title)return false;const route=bounded(msg.route||'system',48),chatId=bounded(msg.chatId||msg._aiChatId,120),chatType=['private','group'].includes(msg.chatType)?msg.chatType:'',merge=bounded(msg._mergeKey||(chatType&&chatId?chatType+':'+chatId:msg._aiChatId)||'',150),key=route+':'+merge,now=Date.now(),event=bounded(msg.id||msg.message_id||'',100),desc=bounded(msg.desc,512);let i=merge?this.entries.findIndex(x=>x.key===key):-1;const old=i>=0?this.entries[i]:null;
  if(this.mode(route)==='off')return false;
  if(event){
   const eventKey=JSON.stringify([key,event]);
   if(this.seen.has(eventKey))return false;
   this.seen.set(eventKey,true);
   if(this.seen.size>512)this.seen.delete(this.seen.keys().next().value);
  }
  if(old&&((event&&old.event===event)||(!event&&old.desc===desc&&now-old.ts<2000)))return false;
  const entry={id:++this.sequence,key,route,title:bounded(msg.title,120),desc,event,ts:now,read:false,count:Math.min(999,Math.max(1,Number(msg.count)||1)+(old&&!old.read&&!msg.replaceExisting?old.count:0)),chatId,chatType};
  if(i>=0)this.entries.splice(i,1);this.entries.unshift(entry);this.entries=this.entries.slice(0,120);
  const audible=!msg.historyOnly&&!this.silent&&this.mode(route)==='all';
  if(audible&&(route==='update'||this.banner?.entry.route!=='update'))this.banner={entry,until:0};
  else if(old&&this.banner?.entry===old)this.banner.entry=entry;
  this.changed();return audible;
 }
 visibleBanner(allowed,now){
  const banner=this.banner;
  if(!banner)return null;
  if(banner.until&&now>=banner.until){this.banner=null;return null;}
  if(!allowed)return null;
  if(!banner.until)banner.until=now+(banner.entry.route==='update'?7200:4200);
  return banner.entry;
 }
 hideBanner(id,redraw=true){if(this.banner&&(!id||this.banner.entry.id===id)){this.banner=null;if(redraw)this.changed();}}
 clear(route){this.entries=route?this.entries.filter(x=>x.route!==route):[];if(!route||this.banner?.entry.route===route)this.hideBanner(null,false);this.changed();}
 dismiss(id){this.entries=this.entries.filter(x=>x.id!==id);this.hideBanner(id,false);this.changed();}
 read(id){const e=this.entries.find(x=>x.id===id);if(e)e.read=true;this.hideBanner(id,false);this.changed();}
 readConversation(route,type,id){
  const entry=this.entries.find(x=>x.route===route&&x.chatType===type&&x.chatId===String(id));
  if(entry&&!entry.read)this.read(entry.id);
 }
 mode(route){return this.disabled.includes(route)?'off':this.muted.includes(route)?'history':'all';}
 setMode(route,mode){
  if(!route||!['all','history','off'].includes(mode))return;
  this.muted=this.muted.filter(x=>x!==route);
  this.disabled=this.disabled.filter(x=>x!==route);
  if(mode==='history')this.muted.push(route);
  if(mode==='off'){
   this.disabled.push(route);
   this.entries=this.entries.filter(x=>x.route!==route);
  }
  if(mode!=='all'&&this.banner?.entry.route===route)this.hideBanner(null,false);
  this.save();
 }
 mute(route){
  if(route){this.setMode(route,this.mode(route)==='all'?'history':'all');return;}
  this.silent=!this.silent;
  if(this.silent)this.hideBanner(null,false);
  this.save();
 }
 badge(qqUnread=0){
  const unread=this.entries.filter(x=>!x.read&&this.mode(x.route)==='all');
  const qq=this.mode('qq')==='all'?Math.max(qqUnread,unread.filter(x=>x.route==='qq').reduce((n,x)=>n+x.count,0)):0;
  return qq+unread.filter(x=>x.route!=='qq').reduce((n,x)=>n+x.count,0);
 }
 reset(){for(const key of this.seen.keys())if(!key.startsWith('["update:'))this.seen.delete(key);this.entries=this.entries.filter(x=>x.route==='update');if(this.banner?.entry.route!=='update')this.hideBanner(null,false);this.changed();}
 destroy(){this.seen.clear();this.entries=[];this.banner=null;this.dead=true;}
}

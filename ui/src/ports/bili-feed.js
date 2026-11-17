import {Scene} from '../framework/scene';
import {toast} from '../framework/feedback';
export class BiliFeed {
 constructor(manager,page){this.manager=manager;this.page=page;this.active=true;this.generation=0;this.index=0;this.error='';this.loading=false;this.items=[];}
 start(item){const seen=new Set();this.items=[...(this.page.videos||[]),item].filter(v=>v&&v.bvid&&!seen.has(v.bvid)&&seen.add(v.bvid));this.index=Math.max(0,this.items.findIndex(v=>v.bvid===item?.bvid));this.load();}
 async load(){
  const m=this.manager,p=this.page,v=this.items[this.index],generation=++this.generation;
  m.nativePlayer.close();m.nativePlayer.error='';m.nativePlayer.position=0;m.nativePlayer.duration=0;this.error='';this.loading=true;this.started=Date.now();m.host.invalidateCanvas();
  if(!v){this.error='列表里暂无可播放的视频';this.loading=false;return;}
  try{
   if(!m.allowed('bilibili'))throw Error('会员状态待确认，请返回刷新账户');
   const request=p.lmHas&&p.lmHas('stream')?p.lmStreamReq(v.bvid,0,16):p.Fetch.fetch(p.baseUrl+'/bili/video/url',{method:'POST',timeout:15,headers:{'Content-Type':'application/json'},body:JSON.stringify({bvid:v.bvid,page_index:0,force_quality:16})});
   const res=await request;if(!this.active||generation!==this.generation)return;
   if(!res.ok)throw Error('播放地址请求失败（'+res.status+'）');
   const data=JSON.parse(p.resText(res)),url=data?.data?.play_url;
   if(data.code!==1||!url)throw Error(data.msg||'暂无可用播放地址');
   m.nativePlayer.open(url,v.title||'哔哩视频',m.host.canvasWidth,m.host.canvasHeight,true);
   this.loading=false;if(!m.nativePlayer.error&&typeof p.saveWatchHistory==='function')p.saveWatchHistory(v,url);
  }catch(e){if(this.active&&generation===this.generation){this.loading=false;this.error=String(e.message||e);}}
  if(this.active)m.host.invalidateCanvas();
 }
 move(delta){const next=this.index+delta;if(next<0||next>=this.items.length){this.manager.host.toast(delta>0?'已经是最后一条':'已经是第一条');return;}this.index=next;this.load();}
 tick(now){if(this.loading&&now-this.started>20000){this.generation++;this.loading=false;this.error='加载超时，点击重试';this.manager.host.invalidateCanvas();}}
 close(){this.active=false;this.generation++;this.manager.nativePlayer.close();}
}
export function biliFeedScene(v,feed){
 const s=new Scene(280,936);s.portrait=true;s.light=false;s.rect(0,0,280,936,'#0c0c0f');
 const player=v._appPages.nativePlayer,item=feed.items[feed.index]||{},error=feed.error||player.error;
 const hit=(x,y,w,h,method,...args)=>s.hit(x,y,w,h,'portAction',{method,args});
 s.icon('chevron',16,18,22,'#eeeeef');hit(0,4,52,48,'biliFeedClose');
 s.text('随心看',56,12,140,36,20,'#eeeeef',{valign:'center'});s.text((feed.items.length?feed.index+1:0)+' / '+feed.items.length,190,16,74,28,12,'#93939f',{align:'right',valign:'center'});
 if(player.active&&!error)s.add('videoHole',0,64,280,680,{});
 // No opaque card over the video surface; controls live outside its bounds.
 hit(0,64,280,680,'biliFeedToggle');
 if(error){s.text(error,24,300,232,96,15,'#e7aaa6',{wrap:true,align:'center',valign:'center'});s.button('重新加载',70,414,140,44,'portAction',{method:'biliFeedRetry',args:[]},true);}
 else if(feed.loading||player.loading)s.text('正在加载视频…',24,360,232,44,15,'#ababba',{align:'center',valign:'center'});
 else if(player.paused)s.text('已暂停 · 点击继续',24,694,232,36,13,'#ffffff',{align:'center',valign:'center'});
 s.text(item.title||'哔哩视频',18,764,244,60,17,'#f3f3f5',{wrap:true,lineHeight:25});
 s.text(item.author||item.owner?.name||'',18,830,244,26,13,'#a2a2ae',{valign:'center'});
 s.rect(18,872,244,3,'#34343e',1);s.rect(18,872,244*(player.duration?Math.min(1,player.position/player.duration):0),3,'#e65b87',1);
 for(let i=0;i<20;i++)hit(18+i*12.2,860,12.2,30,'biliFeedSeek',(i+.5)/20);
 s.text('上滑下一条 · 下滑上一条',18,892,244,26,12,'#898995',{align:'center',valign:'center'});
 toast(s,v._toast);return s;
}

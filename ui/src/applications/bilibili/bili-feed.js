import {Scene} from '../../components/scene';
import {toast} from '../../components/feedback';
import {biliCount} from '../legacy/mobile';
const PORTRAIT_VIDEO=[0,236,280,158],LANDSCAPE_VIDEO=[292,39,352,198];
const time=ms=>{const seconds=Math.floor((Number(ms)||0)/1000);return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');};
export class BiliFeed {
 constructor(manager,page){this.manager=manager;this.page=page;this.portrait=manager.host._loli?.orientation!=='landscape';this.active=true;this.generation=0;this.index=0;this.error='';this.loading=false;this.items=[];}
 start(item){const seen=new Set();this.items=(this.portrait?[...(this.page.videos||[]),item]:[item,...(this.page.detailRelated||[])]).filter(v=>v&&v.bvid&&!seen.has(v.bvid)&&seen.add(v.bvid));this.index=Math.max(0,this.items.findIndex(v=>v.bvid===item?.bvid));if(this.items[this.index]&&item?.bvid===this.items[this.index].bvid)this.items[this.index]=item;this.load();}
 async load(){
  if(!this.active)return;
  const m=this.manager,p=this.page,v=this.items[this.index],generation=++this.generation;
  const identity=m.host._loli?.session?.cookie||'';
  m.nativePlayer.close();m.nativePlayer.error='';m.nativePlayer.position=0;m.nativePlayer.duration=0;this.error='';this.loading=true;this.started=Date.now();m.host.invalidateCanvas();
  if(!v){this.error='列表里暂无可播放的视频';this.loading=false;return;}
  try{
   if(!m.allowed('bilibili'))throw Error('会员状态待确认，请返回刷新账户');
   const request=p.lmHas&&p.lmHas('stream')?p.lmStreamReq(v.bvid,0,16):p.Fetch.fetch(p.baseUrl+'/bili/video/url',{method:'POST',timeout:15,headers:{'Content-Type':'application/json'},body:JSON.stringify({bvid:v.bvid,page_index:0,force_quality:16})});
   const res=await request;if(!this.active||generation!==this.generation)return;
   if(m.host._hidden){this.loading=false;return;}
   if(identity!==(m.host._loli?.session?.cookie||''))throw Error('账户已变化，请重新打开视频');
   if(!m.allowed('bilibili'))throw Error('会员状态待确认，请返回刷新账户');
   if(!res.ok)throw Error('播放地址请求失败（'+res.status+'）');
   const data=JSON.parse(p.resText(res)),url=data?.data?.play_url;
   if(data.code!==1||!url)throw Error(data.msg||'暂无可用播放地址');
   const rect=this.portrait?PORTRAIT_VIDEO:LANDSCAPE_VIDEO;
   m.nativePlayer.open(url,v.title||'哔哩视频',m.host.canvasWidth,m.host.canvasHeight,this.portrait,rect);
   this.loading=false;if(!m.nativePlayer.error&&typeof p.saveWatchHistory==='function')p.saveWatchHistory(v,url);
  }catch(e){if(this.active&&generation===this.generation){this.loading=false;this.error=String(e.message||e);}}
  if(this.active)m.host.invalidateCanvas();
 }
 rotate(portrait){
  if(this.portrait===portrait)return;
  this.portrait=portrait;
  this.manager.nativePlayer.rotate(portrait,portrait?PORTRAIT_VIDEO:LANDSCAPE_VIDEO);
 }
 move(delta){if(!this.active)return;const next=this.index+delta;if(next<0||next>=this.items.length){this.manager.host.toast(delta>0?'已经是最后一条':'已经是第一条');return;}this.index=next;this.load();}
 tick(now){if(this.active&&this.loading&&now-this.started>20000){this.generation++;this.loading=false;this.error='加载超时，点击重试';this.manager.host.invalidateCanvas();}}
 close(){this.active=false;this.generation++;this.manager.nativePlayer.close();}
}
export function biliFeedScene(v,feed){
 const portrait=feed.portrait!==false,s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;s.rect(0,0,s.w,s.h,s.light?'#f4f5f8':'#080809');
 const player=v._appPages.nativePlayer,item=feed.items[feed.index]||{},error=feed.error||player.error;
 const hit=(x,y,w,h,method,...args)=>s.hit(x,y,w,h,'portAction',{method,args});
 const fg=s.light?'#242832':'#f4f4f6',dim=s.light?'#5d6573':'#a5a5ae',pink=s.light?'#ad315c':'#fb7299',stat=item.stat||{};
 const text=(value,x,y,w,h,size=14,color=fg,extra={})=>s.text(value,x,y,w,h,size,color,{valign:'center',...extra});
 const icon=(glyph,x,y,method,...args)=>{s.icon(glyph,x+10,y+9,20,fg);hit(x,y,40,38,method,...args);};
 const chip=(label,x,y,w,method,...args)=>{s.rect(x,y,w,34,(s.light?'#e1e5ed':'#242427'),17);text(label,x+3,y,w-6,34,13,fg,{align:'center'});hit(x,y,w,34,method,...args);};
 const [x,y,w,h]=portrait?PORTRAIT_VIDEO:LANDSCAPE_VIDEO;
 const cover=item.cover||item.pic,path=cover&&v.canvasImage?.(String(cover).replace(/^\/\//,'https://'));
 if(player.active&&!error)s.add('videoHole',x,y,w,h,{});
 else if(path)s.image(path,x,y,w,h);
 if(player.active&&!error)hit(x,y,w,h,'biliFeedToggle');
 if(error||feed.loading||player.loading){const label=error||'正在加载视频…';s.rect(x+8,y+14,w-16,58,(s.light?'#f1f3f7':'#101012'));text(label,x+16,y+14,w-32,58,14,error?(s.light?'#a33138':'#f2b4bd'):dim,{align:'center',wrap:true});if(error)chip('重新加载',x+(w-120)/2,y+84,120,'biliFeedRetry');}
 icon('chevron',3,2,'biliFeedClose');
 const count=(feed.items.length?feed.index+1:0)+' / '+feed.items.length;
 const actions=[['like','点赞',stat.like,'biliFeedReact','actionLike',item],['chat','评论',stat.reply,'biliPlaybackDetail',item,'comments'],['coin','投币',stat.coin,'biliFeedReact','actionCoin',item],['star','收藏',stat.favorite,'biliFeedReact','actionFavorite',item],['link','复制链接',stat.share,'biliCopyLink',item]].filter(([, , ,method])=>item.bvid&&(method!=='biliFeedReact'||item.aid));
 const image=(url,ix,iy,size)=>{const asset=url&&v.canvasImage?.(String(url).replace(/^\/\//,'https://'));if(asset)s.image(asset,ix,iy,size,size,size/2);else{s.rect(ix,iy,size,size,(s.light?'#e9ecf2':'#252529'),size/2);s.icon('user',ix+6,iy+6,size-12,dim);}};
 if(portrait){
  text('随心看',49,2,105,38,16);text(count,153,2,111,38,12,dim,{align:'right'});
  actions.forEach(([glyph,label,value,method,...args],index)=>{const row=432+index*67;s.icon(glyph,241,row,23,fg);text(biliCount(value)||label,225,row+27,54,22,12,fg,{align:'center'});if(item.bvid)hit(229,row-5,51,57,method,...args);});
  if(item.bvid){image(item.owner?.face||item.author_face,12,670,34);text(item.author||item.owner?.name||'UP主',54,668,166,37,16,pink);text(item.title||'哔哩视频',12,715,208,61,17,fg,{wrap:true,lineHeight:22});}
  if(item.play!=null||stat.view!=null)text(biliCount(item.play??stat.view)+' 播放',12,777,208,24,12,dim);
 }else{
  text(item.title||'哔哩视频',48,2,570,38,17);
  text(count,800,2,120,38,12,dim,{align:'right'});
  image(item.owner?.face||item.author_face,22,57,30);text(item.author||item.owner?.name||'',62,55,206,34,14,pink);
  actions.forEach(([glyph,label,value,method,...args],index)=>{const left=18+index*50;s.icon(glyph,left+11,115,21,fg);text(biliCount(value)||label,left,141,48,23,11,dim,{align:'center'});if(item.bvid)hit(left,106,48,62,method,...args);});
  const next=feed.items[feed.index+1];if(next){const thumb=(next.cover||next.pic)&&v.canvasImage?.(String(next.cover||next.pic).replace(/^\/\//,'https://'));s.rect(678,52,236,123,(s.light?'#e9ecf2':'#171719'),8);if(thumb)s.image(thumb,687,61,102,58,5);text('接下来',800,61,105,21,12,pink);text(next.title,800,85,105,60,13,fg,{wrap:true,lineHeight:17});hit(678,52,236,123,'biliFeedNext',1);}
 }
 const seekX=portrait?12:24,seekW=s.w-2*seekX,seekY=portrait?847:240,ctrlY=portrait?874:245;
 const progress=player.duration?Math.min(1,player.position/player.duration):0;
 s.rect(seekX,seekY,seekW,3,(s.light?'#c8cedb':'#45444c'),2);s.rect(seekX,seekY,seekW*progress,3,pink,2);
 if(player.duration)for(let index=0;index<30;index++)hit(seekX+index*seekW/30,portrait?seekY-9:237,seekW/30,portrait?20:11,'biliFeedSeek',index/29);
 if(player.active&&!error)icon(player.paused?'play':'pause',8,portrait?ctrlY-3:ctrlY-5,'biliFeedToggle');
 text(time(player.position)+' / '+time(player.duration),52,ctrlY,portrait?94:170,32,12,dim);
 if(item.bvid)chip('详情',portrait?216:836,ctrlY+(portrait?0:-3),portrait?52:76,'biliPlaybackDetail',item);
 if(player.active&&!player.loading&&!error&&typeof player.video?.setPlaybackRate==='function')chip((player.rate||1)+'×',portrait?153:740,ctrlY+(portrait?0:-3),portrait?54:78,'biliFeedRate');
 toast(s,v._toast);return s;
}

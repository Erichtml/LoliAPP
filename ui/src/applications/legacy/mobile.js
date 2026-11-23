import {inputField} from '../../components/input-field';
import {toast} from '../../components/feedback';
import {Scene} from '../../components/scene';
import {themeColor} from '../../components/theme';

const mobileHint = themeColor('#93969c', '#606672');
const biliSearch = themeColor('#242427', '#eef0f3');
const biliSearchIcon = themeColor('#999ca3', '#5c6270');
const biliSelected = themeColor('#30212a', '#ffe8f0');
const biliCard = themeColor('#1d1d20', '#f4f5f8');
const biliDim = themeColor('#85858e', '#60636f');
const biliBorder = themeColor('#2b2b30', '#e0e2e8');
const biliCover = themeColor('#101012', '#eceef2');
const biliMeta = themeColor('#a2a2ac', '#5d6270');
const biliField = themeColor('#29292d', '#e8eaf0');
const biliTag = themeColor('#312229', '#ffe8f0');
const biliAction = themeColor('#a7a7af', '#5f6472');
const storeHint = themeColor('#9899a2', '#5a606c');
const storeAccent = themeColor('#c9b2d7', '#634778');
const storeBg = themeColor('#19191e', '#f4f5f8');
const storeCard = themeColor('#232329', '#ffffff');
const storeDetail = themeColor('#d6d6dc', '#434753');
const storeIcon = themeColor('#bcb0cc', '#6f5a83');

const ink=themeColor('#dedee3','#202124'),muted=mobileHint;
const A=(method,...args)=>({method,args});
export function biliCount(value){const count=Number(value);return value==null||value===''?'':Number.isFinite(count)?(count>=10000?(count/10000).toFixed(1).replace(/\.0$/,'')+'万':String(count)):String(value);}
function t(s,text,x,y,w,h=24,size=14,color=ink,extra={}){s.text(text||'',x,y,w,h,size,color,{valign:'center',...extra});}
function hit(s,x,y,w,h,method,...args){s.hit(x,y,w,h,'portAction',A(method,...args));}
function pic(s,v,url,x,y,w,h,r=8){s.rect(x,y,w,h,s.light?'#eeeff2':'#252528',r);const path=url&&v.canvasImage(String(url).replace(/^\/\//,'https://'));if(path)s.image(path,x,y,w,h,r);else s.icon('image',x+(w-20)/2,y+(h-20)/2,20,s.light?'#747b89':'#9495a1');}
function icon(s,name,x,y,action,...args){s.icon(name,x+10,y+10,20,ink);hit(s,x,y,40,40,action,...args);}
function button(s,title,x,y,w,method,args=[],color='#b43160'){s.rect(x,y,w,38,color,19);t(s,title,x+6,y,w-12,38,14,'#ffffff',{align:'center'});hit(s,x,y,w,38,method,...args);}
function nav(s,items,selected,color){const top=s.h-54,w=s.w/items.length;s.rect(0,top,s.w,54,s.light?'#ffffff':'#19191c');s.rect(0,top,s.w,1,s.light?'#eeeeef':'#303035');items.forEach(([id,label,glyph,method,...args],i)=>{const x=i*w,on=id===selected;s.icon(glyph,x+w/2-10,top+6,20,on?color:'#8a8c91');t(s,label,x+2,top+28,w-4,20,10,on?color:muted,{align:'center'});hit(s,x,top,w,50,method,...args);});}
function tabs(s,items,selected,y,color){const width=s.w/items.length;items.forEach(([id,label,method,...args],i)=>{const x=i*width,on=id===selected;t(s,label,x,y,width,38,on?16:14,on?color:s.light?'#65676d':'#a2a2aa',{align:'center'});if(on)s.rect(x+width/2-12,y+34,24,3,color,2);hit(s,x,y,width,38,method,...args);});}
function drawFocusedSearch(s,v,p){
 if(!s.portrait||v._appPages?.keyboard?.field!=='port-search')return false;
 s.rect(44,7,s.w-128,34,biliSearch,12);
 inputField(s,'port-search',p.keyword,'搜索',52,7,s.w-145,34,14,ink,muted);
 return true;
}
function scroll(p,total,height){p._labMax=Math.max(0,total-height);p._labOffset=Math.min(Math.max(0,p._labOffset||0),p._labMax);return p._labOffset;}
function empty(s,p,top){t(s,p._labError||p.tipText||(p.isLoading?'正在加载…':'暂无内容'),20,top,s.w-40,60,14,muted,{align:'center',wrap:true});}
function sheet(s,title,color='#fb7299') {s.rect(0,0,s.w,s.h,s.light?'#ffffff':'#171719');s.hit(0,0,s.w,s.h,'noop');icon(s,'chevron',4,4,'panel','');t(s,title,50,8,s.w-100,32,17);s.rect(0,48,s.w,1,s.light?'#eeeeef':'#303035');}
function bili(s,v,p){
 if((p._labPanel==='video'||p._labPanel==='comments')&&p.currentVideo){biliDetail(s,v,p);return;}
 const pink=s.light?'#b43160':'#e65b87',wide=s.w>500,top=92,bottom=s.h-54,body=bottom-top;
 // Match the app's clean loading screen only while real first-load work is pending.
 if((p._labOpening||p.isLoading&&!p._labSeenContent)&&!p._labError&&!(p.videos||[]).length){icon(s,'chevron',0,2,'mobileHome');t(s,'正在加载视频',20,Math.max(52,s.h/2-24),s.w-40,40,15,muted,{align:'center'});s.image('asset://mobile/bili-wordmark.png',s.w/2-32,s.h-82,64,30);return;}if((p.videos||[]).length)p._labSeenContent=true;
 icon(s,'chevron',0,2,'mobileHome');pic(s,v,p.avatar||p.face,42,9,28,28,14);hit(s,40,2,36,40,'tab','mine','goNav','mine');
 s.rect(80,8,s.w-166,30,biliSearch,16);s.icon('search',90,16,14,biliSearchIcon);inputField(s,'port-search',p.keyword,'搜索视频',110,9,s.w-200,28,12,ink,muted);hit(s,80,4,s.w-166,40,'search');icon(s,'history',s.w-82,2,'tab','history','goHistory');icon(s,'play',s.w-42,2,'biliFeedOpen');
 const selected=p.tab||'rcmd';tabs(s,[['rcmd','推荐','tab','rcmd','goRcmd'],['hot','热门','tab','hot','goHot'],['feed','动态','tab','feed','goFeed'],['history','历史','tab','history','goHistory'],['fav_folders','收藏','tab','fav','goFav']],selected,48,pink);
 if(selected==='mine'&&wide){
  pic(s,v,p.avatar||p.face,20,64,60,60,30);t(s,p.isLoggedIn?p.username||'哔哩哔哩用户':'点击登录',96,66,240,32,20);t(s,'哔哩哔哩 (゜-゜)つロ 干杯~',20,136,290,28,13,muted);
  [['观看历史','history','goHistory'],['我的收藏','fav','goFav'],['关注动态','feed','goFeed']].forEach(([label,key,method],i)=>button(s,label,350,64+i*46,210,'tab',[key,method],pink));
  if(p.qrBase64)pic(s,v,p.qrBase64,s.w-160,64,136,136,0);button(s,p.isLoggedIn?'刷新账户':'扫码登录',20,178,260,p.isLoggedIn?'testUserInfo':'generateQrCode',[],pink);
 }else if(selected==='mine'){
  pic(s,v,p.avatar||p.face,20,114,60,60,30);t(s,p.isLoggedIn?p.username||'哔哩哔哩用户':'点击登录',96,118,s.w-120,32,20);t(s,'哔哩哔哩 (゜-゜)つロ 干杯~',20,192,s.w-40,28,13,muted);
  [['观看历史','history','goHistory'],['我的收藏','fav','goFav'],['关注动态','feed','goFeed']].forEach(([label,key,method],i)=>{const y=236+i*56;s.icon(key==='history'?'history':key==='fav'?'star':'chat',22,y+14,20,pink);t(s,label,58,y,s.w-110,48,15);hit(s,12,y,s.w-24,48,'tab',key,method);s.icon('chevron',s.w-34,y+17,14,muted);});
  if(p.qrBase64)pic(s,v,p.qrBase64,(s.w-180)/2,wide?100:444,180,180,0);
  button(s,p.isLoggedIn?'刷新账户':'扫码登录',20,Math.min(s.h-110,wide?190:654),s.w-40,p.isLoggedIn?'testUserInfo':'generateQrCode',[],pink);
 }else if(selected==='fav_folders'){
  const rows=p.videos||[],off=scroll(p,rows.length*74,body);s.withClip([12,top,s.w-24,body],()=>{const first=Math.floor(off/74);rows.slice(first,first+Math.ceil(body/74)+1).forEach((it,j)=>{const y=top+(first+j)*74-off;s.rect(12,y+4,60,60,biliSelected,8);s.icon('folder',30,y+20,24,pink);t(s,it.title||it.name,84,y+6,s.w-100,28,15);t(s,(it.media_count||0)+' 个视频',84,y+36,s.w-100,24,12,muted);hit(s,12,y,s.w-24,70,'openFavFolder',it);});});if(!rows.length)empty(s,p,top+40);
 }else{
  const items=p.videos||[],cols=wide?4:2,gap=8,card=(s.w-gap*(cols+1))/cols,coverH=Math.round(card*9/16),rowH=coverH+70,hero=!wide&&items.length>0&&['rcmd','hot'].includes(selected),heroH=hero?Math.round((s.w-16)*9/16)+36:0,startIndex=hero?1:0,off=scroll(p,heroH+Math.ceil((items.length-startIndex)/cols)*rowH,body);
  s.withClip([0,top,s.w,body],()=>{
   if(hero&&off<heroH){const it=items[0],y=top-off;pic(s,v,it.cover||it.pic,8,y,s.w-16,heroH-36,7);t(s,it.title||it.name,12,y+heroH-34,s.w-24,30,14);hit(s,8,y,s.w-16,heroH-4,'biliOpen',it);}
   const first=Math.max(0,Math.floor((off-heroH)/rowH))*cols,visible=(Math.ceil(body/rowH)+1)*cols;
   items.slice(startIndex+first,startIndex+first+visible).forEach((it,j)=>{const i=first+j,x=gap+(i%cols)*(card+gap),y=top+heroH+Math.floor(i/cols)*rowH-off;s.rect(x,y,card,rowH-6,biliCard,5);pic(s,v,it.cover||it.pic,x,y,card,coverH,5);s.rect(x,y+coverH-21,card,21,'#00000055',0);t(s,String(it.play||it.stat&&it.stat.view||'视频'),x+6,y+coverH-20,card-12,20,10,'#ffffff');t(s,it.title||it.name,x+2,y+coverH+4,card-4,40,13,ink,{wrap:true,lineHeight:19});t(s,it.author||it.owner&&it.owner.name||'',x+2,y+coverH+45,card-20,20,10,muted);s.icon('more',x+card-17,y+coverH+49,12,muted);hit(s,x,y,card,rowH-5,'biliOpen',it);});
  });if(!items.length)empty(s,p,top+40);
 }
 nav(s,[['home','首页','home','tab','rcmd','goRcmd'],['feed','动态','chat','tab','feed','goFeed'],['search','搜索','search','search'],['fav','收藏','star','tab','fav','goFav'],['mine','我的','user','tab','mine','goNav','mine']],selected==='mine'?'mine':selected==='feed'?'feed':selected.startsWith('fav')?'fav':'home',pink);
}
function biliDetail(s,v,p){
 const pink=s.light?'#b43160':'#e65b87',fg=ink,dim=biliDim,line=biliBorder,wide=s.w>500,it=p.currentVideo,comments=p._labPanel==='comments';
 s.commands=[];s.hits=[];s.rect(0,0,s.w,s.h,s.light?'#ffffff':'#171719');
 const playerW=wide?320:s.w,playerH=wide?180:Math.round(s.w*9/16),left=wide?336:0,width=wide?s.w-left:s.w;
 pic(s,v,it.cover||it.pic,0,0,playerW,playerH,0);s.rect(0,playerH-30,playerW,30,'#00000088');s.icon('play',12,playerH-24,18,'#ffffff');t(s,'点击播放',38,playerH-28,100,26,12,'#ffffff');hit(s,0,0,playerW,playerH,'biliPlay');
 s.rect(5,5,34,34,'#10101299',17);s.icon('chevron',12,12,20,'#ffffff');hit(s,2,2,40,40,'panel','');
 if(wide){t(s,it.title||'视频',12,188,playerW-24,46,15,fg,{wrap:true,lineHeight:21});t(s,it.author||it.owner&&it.owner.name||p.videoOwnerName||'',12,239,playerW-24,22,12,dim);}
 const tabY=wide?0:playerH+4;
 const replies=p.detailVideoInfo?.stat?.reply??it.stat?.reply;
 [['video','简介'],['comments',replies==null?'评论':'评论 '+biliCount(replies)]].forEach(([key,label],i)=>{const x=left+12+i*84,on=p._labPanel===key;t(s,label,x,tabY,84,42,14,on?pink:dim,{align:'center'});if(on)s.rect(x+26,tabY+37,32,3,pink,2);hit(s,x,tabY,84,42,'biliDetailTab',key);});s.rect(left,tabY+44,width,1,line);
 const top=tabY+52,bottom=s.h-20,body=bottom-top;
 if(comments){
  const rows=[...(p.commentsTop||[]),...(p.comments||p.commentList||[])],step=190,off=scroll(p,42+rows.length*step+48,body),first=Math.max(0,Math.floor((off-42)/step));
  s.withClip([left,top,width,body],()=>{
   t(s,p.commentsMode===2?'最新评论':'热门评论',left+12,top-off,width-106,28,13,dim);t(s,p.commentsMode===2?'按时间':'按热度',left+width-88,top-off,76,28,12,dim);hit(s,left+width-96,top-off,92,32,'biliCommentSort');
   rows.slice(first,first+Math.ceil(body/step)+1).forEach((r,j)=>{const y=top+42+(first+j)*step-off,name=r.uname||r.member&&r.member.uname||r.user_name||'用户',text=r.message||r.content&&r.content.message||r.text||'';
    pic(s,v,r.avatar||r.face||r.member&&r.member.avatar,left+12,y+4,28,28,14);const x=left+50,w=width-62;t(s,name,x,y,w,24,12,dim);t(s,text,x,y+27,w,72,14,fg,{wrap:true,lineHeight:22});t(s,r.timeText||'',x,y+103,w-64,22,10,dim);s.icon('like',left+width-64,y+105,15,dim);t(s,String(r.like||0),left+width-44,y+100,36,26,10,dim);hit(s,left+width-76,y+96,70,38,'likeComment',r);
    if(r.replies&&r.replies.length){s.rect(x,y+133,w,44,biliCover,6);const reply=r.replies[0];t(s,(reply.uname||reply.member&&reply.member.uname||'回复')+'：'+(reply.message||reply.content&&reply.content.message||''),x+8,y+136,w-16,38,12,biliMeta,{wrap:true,lineHeight:18});}s.rect(x,y+185,w,1,line);
   });
   if(!rows.length)t(s,p.commentsMsg||p._labError||(p.commentsLoading?'正在加载评论…':'暂无评论'),left+16,top+60,width-32,64,14,dim,{align:'center',wrap:true});
   if(rows.length&&!p.commentsEnd){const y=top+42+rows.length*step-off;t(s,p.commentsLoading?'正在加载…':'加载更多评论',left+12,y,width-24,40,13,pink,{align:'center'});hit(s,left+12,y,width-24,40,'loadComments',false);}
  });return;
 }
 const detail=p.detailVideoInfo||{},description=it.desc||it.description||detail.desc||'',expanded=!!p._labBiliExpanded,related=p.detailRelated||[],header=176+(expanded&&description?98:0),step=76;
 const off=scroll(p,header+36+step*related.length,body);
 s.withClip([left,top,width,body],()=>{const x=left+12,w=width-24,y=top-off;
  const canFollow=!!(p.videoOwnerMid||it.author_mid||it.owner?.mid),nameW=w-42-(canFollow?66:0);
  pic(s,v,p.videoOwnerFaceUrl||it.owner?.face||it.author_face,x,y+4,32,32,16);t(s,p.videoOwnerName||it.author||it.owner?.name||'UP主',x+42,y,nameW,23,14,pink);t(s,p.videoOwnerFansText||'',x+42,y+22,nameW,18,11,dim);
  if(canFollow){s.rect(x+w-60,y+6,60,28,p.videoFollowed?biliField:biliTag,14);t(s,p.videoFollowed?'已关注':'关注',x+w-60,y+6,60,28,13,p.videoFollowed?dim:pink,{align:'center'});hit(s,x+w-60,y+2,60,36,'actionFollow');}
  t(s,it.title||it.name,x,y+46,w-(description?24:0),44,16,fg,{wrap:true,lineHeight:21});if(description){s.icon('expand',x+w-18,y+57,16,dim);hit(s,x,y+45,w,45,'biliExpand');}
  const stat=detail.stat||it.stat||{};t(s,[[it.play??stat.view,'播放'],[it.danmaku??stat.danmaku,'弹幕']].filter(([value])=>value!=null).map(([value,label])=>biliCount(value)+' '+label).join('   '),x,y+94,w,20,12,dim);
  const actions=[['点赞','like','actionLike',p.videoStat?.like||stat.like],['投币','coin','actionCoin',p.videoStat?.coin||stat.coin],['收藏','star','actionFavorite',p.videoStat?.favorite||stat.favorite],['评论','chat','biliDetailTab',stat.reply],['复制','link','biliCopyLink']].filter(([, ,method])=>method==='biliDetailTab'||(method==='biliCopyLink'?it.bvid:it.aid));
  actions.forEach(([label,glyph,method,count],i)=>{const cw=w/actions.length,bx=x+cw*i;s.icon(glyph,bx+cw/2-10,y+121,20,method==='actionLike'&&p.videoLiked?pink:biliAction);t(s,biliCount(count)||label,bx,y+145,cw,22,11,dim,{align:'center'});hit(s,bx,y+115,cw,54,method,...(method==='biliDetailTab'?['comments']:[]));});
  if(expanded&&description)t(s,description,x,y+174,w,89,13,dim,{wrap:true,lineHeight:20});
  const listY=y+header;s.rect(left,listY,width,1,line);t(s,p.detailRelatedLoading?'正在加载相关推荐…':related.length?'相关推荐':'暂无相关推荐',x,listY+2,w,30,13,dim);
  const first=Math.max(0,Math.floor((off-header-36)/step));
  related.slice(first,first+Math.ceil(body/step)+1).forEach((item,index)=>{const row=listY+36+(first+index)*step;pic(s,v,item.cover||item.pic,x,row+3,104,58,5);t(s,item.title,x+115,row,w-115,40,14,fg,{wrap:true,lineHeight:19});t(s,[item.author,item.play!=null?biliCount(item.play)+' 播放':''].filter(Boolean).join(' · '),x+115,row+43,w-115,20,11,dim);s.rect(x,row+71,w,1,line);hit(s,x,row,w,70,'biliOpen',item);});
 });
}

function artist(it){const value=it.singer_text||it.singer||it.author||'';return Array.isArray(value)?value.map(x=>typeof x==='string'?x:x.name||'').join(' / '):typeof value==='object'?value.name||'':value;}
function music(s,v,p){
 const green=(s.light?'#087451':'#51d3a6'),wide=s.w>500,selected=p._labTab||'hot',bottom=s.h-108;
 icon(s,'chevron',0,4,'mobileHome');if(!drawFocusedSearch(s,v,p))t(s,'QQ音乐',46,8,118,32,20,ink,{weight:700});icon(s,'search',s.w-82,4,'search');icon(s,'more',s.w-42,4,'original');
 tabs(s,[['hot','推荐','tab','hot','goHot'],['rank','排行','tab','rank','loadRank',26,'热歌榜'],['fav','收藏','tab','fav','goFav'],['local','本地','tab','local','goLocal']],selected,50,green);
 const local=p.tab==='playlists',localDetail=local&&p.plViewMode==='detail',localCurrent=p.plCurrent||{},rows=localDetail?localCurrent.songs||[]:p.tab==='playlist_detail'?p.playlistSongs:p.songs||[],isLists=local&&!localDetail||(p.playlists||[]).length>0&&!localDetail,top=wide?96:176;
 if(!wide){s.rect(12,100,s.w-24,60,(s.light?'#e6f8f1':'#1c362e'),14);s.icon('music',28,115,28,green);t(s,selected==='rank'?'人气排行榜':'听你想听的音乐',70,106,s.w-96,26,17);t(s,'好音乐，随时在身边',70,132,s.w-96,20,11,(s.light?'#426b59':'#abcbbe'));}
 if(local)icon(s,localDetail?'chevron':'add',s.w-42,50,localDetail?'plBackToList':'plOpenCreate');
 const content=isLists?(local?p.plPlaylists||[]:p.playlists):rows,step=isLists?82:66,off=scroll(p,content.length*step,bottom-top);s.withClip([12,top,s.w-24,bottom-top],()=>{const first=Math.floor(off/step);content.slice(first,first+Math.ceil((bottom-top)/step)+1).forEach((it,j)=>{const i=first+j,y=top+i*step-off;if(isLists){pic(s,v,it.cover,14,y+4,66,66);t(s,it.title||it.name,94,y+8,s.w-114,30,15);t(s,(it.song_cnt||it.song_count||it.songs&&it.songs.length||0)+' 首歌曲',94,y+42,s.w-114,22,12,muted);hit(s,12,y,s.w-24,step,local?'plOpenDetail':'onPlaylistClick',it);}else{t(s,String(i+1),16,y+12,26,30,13,muted);t(s,it.title||it.name,48,y+3,s.w-84,30,15);t(s,artist(it),48,y+32,s.w-84,22,12,muted);s.icon('more',s.w-34,y+22,17,muted);hit(s,12,y,s.w-24,step,localDetail?'plPlaySongAt':'onSongClick',localDetail?i:it);}});});if(!content.length)empty(s,p,top+30);
 const np=p.nowPlaying||{},bar=s.h-106;s.rect(0,bar,s.w,52,s.light?'#ffffff':'#19191c');s.rect(0,bar,s.w,1,s.light?'#eeeeef':'#303035');pic(s,v,np.cover,12,bar+6,40,40,20);t(s,np.title||'选择一首歌',60,bar+4,s.w-148,26,13);t(s,np.singer_text||'点击展开播放器',60,bar+29,s.w-148,18,10,muted);hit(s,8,bar,s.w-96,50,'panel','player');icon(s,p.audioPlaying&&!p.audioPaused?'pause':'play',s.w-92,bar+6,'emitMusicCommand',{action:'toggle'});icon(s,'queue',s.w-46,bar+6,'panel','queue');
 nav(s,[['hot','首页','home','tab','hot','goHot'],['playlists','歌单','music','tab','playlists','goPlaylists'],['history','最近','history','tab','history','goHistory'],['fav','我的','user','tab','fav','goFav']],selected,green);
 if(p._labPanel==='player'){
  p._labMax=0;s.blockInput();s.rect(0,0,s.w,s.h,(s.light?'#eef6f1':'#141e1a'));icon(s,'down',6,8,'panel','');t(s,'正在播放',48,10,s.w-96,32,14,(s.light?'#50685c':'#adc9bb'),{align:'center'});const cover=wide?130:s.w-56,x=wide?30:28,y=wide?60:150;if(np.cover)pic(s,v,np.cover,x,y,cover,cover,cover/2);else s.rect(x,y,cover,cover,(s.light?'#e4eee8':'#263a32'),cover/2);if(!np.cover)s.icon('music',x+cover/2-28,y+cover/2-28,56,green);const tx=wide?190:24,ty=wide?64:y+cover+46,tw=wide?s.w-220:s.w-48;t(s,np.title||'尚未播放',tx,ty,tw,36,22,ink,{align:wide?'left':'center'});t(s,np.singer_text,tx,ty+42,tw,26,14,(s.light?'#526b60':'#a6c0b4'),{align:wide?'left':'center'});
  const by=wide?174:s.h-210,track=wide?tw:s.w-48;const clock=ms=>{const sec=Math.max(0,Math.floor((Number(ms)||0)/1000));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');};t(s,clock(p.audioPosition),tx,by-28,80,22,11,(s.light?'#526b60':'#a6c0b4'));t(s,clock(p.audioDuration),tx+track-80,by-28,80,22,11,(s.light?'#526b60':'#a6c0b4'),{align:'right'});s.rect(tx,by,track,3,(s.light?'#c3d3ca':'#3b5148'),2);s.rect(tx,by,track*Math.max(0,Math.min(1,(p.progressPercent||0)/100)),3,green,2);[['previous','prev'],[p.audioPlaying&&!p.audioPaused?'pause':'play','toggle'],['next','next']].forEach(([glyph,cmd],i)=>{const cx=wide?tx+70+i*80:s.w/2-100+i*80;s.icon(glyph,cx,by+32,36,green);hit(s,cx-10,by+22,56,56,'emitMusicCommand',{action:cmd});});
 }
 if(p._labPanel==='queue'){sheet(s,'播放队列',green);const rows=p.playQueue||[],off=scroll(p,rows.length*56,s.h-68),first=Math.floor(off/56);s.withClip([12,60,s.w-24,s.h-76],()=>rows.slice(first,first+Math.ceil(s.h/56)).forEach((it,j)=>{const y=60+(first+j)*56-off;t(s,it.title,20,y,s.w-40,50,15);hit(s,12,y,s.w-24,50,'jumpToQueue',first+j);}));}
}
const chapterCache=new WeakMap();
function lines(p,width){const content=String(p.currentChap&&p.currentChap.content||''),cached=chapterCache.get(p);if(cached&&cached.content===content&&cached.width===width)return cached.lines;const list=[];for(const para of content.split('\n')){const start=list.length;let line='',n=0;for(const c of para){const advance=c.charCodeAt(0)>255?18:10;if(n+advance>width&&line){list.push(line);line='';n=0;}line+=c;n+=advance;}list.push(line);if(list.length>start+1){const tail=Array.from(list[list.length-1]),previous=Array.from(list[list.length-2]);if(tail.length>0&&tail.length<4&&previous.length>6){list[list.length-1]=previous.splice(-(4-tail.length)).join('')+tail.join('');list[list.length-2]=previous.join('');}}}chapterCache.set(p,{content,width,lines:list});return list;}
function novel(s,v,p){
 const red=(s.light?'#ab3a32':'#ff8e84'),wide=s.w>500;
 if(p.view==='read'){
  s.rect(0,0,s.w,s.h,(s.light?'#f4eddf':'#1c1a17'));icon(s,'chevron',4,2,'backToChapters');t(s,p.currentChap&&p.currentChap.title,48,8,s.w-96,30,13,(s.light?'#64584b':'#bdb2a2'));const top=wide?48:76,body=s.h-top-56,rows=lines(p,s.w-40),off=scroll(p,rows.length*32,body),first=Math.floor(off/32);s.withClip([20,top,s.w-40,body],()=>rows.slice(first,first+Math.ceil(body/32)+1).forEach((line,j)=>t(s,line,20,top+(first+j)*32-off,s.w-40,32,18,(s.light?'#41392d':'#e2d8c8'))));s.rect(0,s.h-54,s.w,54,(s.light?'#efe5d3':'#352f28'));[['上一章','prevChapter'],['目录','backToChapters'],['下一章','manualNextChapter']].forEach(([label,method],i)=>{t(s,label,i*s.w/3,s.h-52,s.w/3,46,13,(s.light?'#746853':'#c3b6a2'),{align:'center'});hit(s,i*s.w/3,s.h-54,s.w/3,50,method);});return;
 }
 icon(s,'chevron',0,3,p.view==='chapters'?'showShelf':'mobileHome');if(!drawFocusedSearch(s,v,p))t(s,p.view==='chapters'?'目录':'番茄小说',46,8,s.w-138,32,21,ink,{weight:700});icon(s,'search',s.w-82,3,'search');icon(s,'more',s.w-42,3,'original');
 if(p.view==='chapters'){
  t(s,p.currentBook&&p.currentBook.name,18,62,s.w-36,44,20,ink,{wrap:true});button(s,'继续阅读',18,116,s.w-100,'continueReading',[p.currentBook],red);icon(s,'volume',s.w-62,114,'resumeAudiobookFromProgress');const top=174,body=s.h-top-14,rows=p.chapterList||[],off=scroll(p,rows.length*54,body),first=Math.floor(off/54);s.withClip([12,top,s.w-24,body],()=>rows.slice(first,first+Math.ceil(body/54)+1).forEach((it,j)=>{const y=top+(first+j)*54-off;t(s,it.title||it.name,20,y,s.w-40,50,14);s.rect(20,y+53,s.w-40,1,(s.light?'#f0f0f0':'#303035'));hit(s,12,y,s.w-24,53,'readChapter',it,first+j);}));return;
 }
 const selected=p._labTab||'shelf';tabs(s,[['shelf','书架','tab','shelf','showShelf'],['recommend','书城','tab','recommend','loadRecommend',true],['recent','最近','tab','recent','showShelf']],selected,48,red);
 const items=(p.view==='search'?p.searchResults:selected==='recommend'?(p.recommendSections||[]).reduce((a,b)=>a.concat(b.books||[]),[]):selected==='recent'?p.recentBooks:p.shelfBooks)||[],cols=wide?6:3,gap=14,card=(s.w-gap*(cols+1))/cols,coverH=card*1.4,step=coverH+65,top=wide?100:130,body=s.h-54-top,off=scroll(p,Math.ceil(items.length/cols)*step,body);
 if(!wide)t(s,selected==='recommend'?'为你推荐':'我的书架',16,92,s.w-32,30,14,muted);s.withClip([0,top,s.w,body],()=>{const first=Math.floor(off/step)*cols;items.slice(first,first+(Math.ceil(body/step)+1)*cols).forEach((it,j)=>{const i=first+j,x=gap+i%cols*(card+gap),y=top+Math.floor(i/cols)*step-off;pic(s,v,it.cover||it.pic||it.img,x,y,card,coverH,5);t(s,it.name||it.title,x,y+coverH+5,card,36,12,ink,{wrap:true,lineHeight:18});t(s,it.author,x,y+coverH+43,card,18,10,muted);hit(s,x,y,card,step-4,'openBookChapters',it);});});if(!items.length)empty(s,p,top+50);
 nav(s,[['recommend','书城','book','tab','recommend','loadRecommend',true],['shelf','书架','folder','tab','shelf','showShelf'],['recent','最近','history','tab','recent','showShelf']],selected,red);
}
function shop(s,v,p){
 const muted=storeHint,accent=storeAccent,background=storeBg,card=storeCard,W=s.w,H=s.h;
 const detail=p._labPanel==='shop'&&p._labItem;
 s.rect(0,0,W,H,background);
 if(detail){
  const it=p._labItem,wide=H<400;icon(s,'chevron',4,2,'shopBack');t(s,it.name||'应用详情',48,7,W-62,34,18);
  const top=wide?46:58,bottom=H-12;
  s.withClip([12,top,W-24,bottom-top],()=>{
   const headerH=wide?64:116;s.rect(12,top,W-24,headerH,card,14);const url=it.img&&v.canvasImage(it.img);if(url)s.image(url,24,top+(headerH-48)/2,48,48,12);else s.icon('shop',38,top+(headerH-24)/2,24,accent);
   t(s,it.name||'未命名应用',82,top+5,W-108,26,wide?15:19);t(s,[it.developer,it.version].filter(Boolean).join(' · ')||'应用商店',82,top+(wide?30:42),W-108,22,11,muted);if(!wide)t(s,p.isInstalled&&p.isInstalled(it)?'已安装':'可获取',82,top+75,W-108,20,12,accent);
   let y=top+headerH+8;
   if(it.description||it.desc){if(!wide)t(s,'应用介绍',18,y,W-36,22,13,accent);y+=wide?0:22;t(s,it.description||it.desc,18,y,W-36,wide?34:Math.max(56,Math.min(160,((it.description||it.desc).length/18|0)*20+40)),wide?11:13,storeDetail,{wrap:!wide,lineHeight:wide?16:20});y+=wide?38:Math.max(60,Math.min(172,((it.description||it.desc).length/18|0)*20+44));}
   if(it.videoUrl){const vh=wide?40:54;s.rect(12,y,W-24,vh,card,12);s.icon('play',wide?22:25,y+(vh-22)/2,22,accent);t(s,'播放应用演示',wide?52:60,y+2,W-(wide?72:78),vh-4,wide?12:14);hit(s,12,y,W-24,vh,'shopVideo',it);y+=vh+(wide?4:12);}
   if(it.channels&&it.channels.length){if(!wide)t(s,'下载渠道',18,y,W-36,28,14,accent);y+=wide?0:34;it.channels.slice(0,8).forEach((ch,i)=>{const chH=wide?42:54;s.rect(12,y,W-24,chH,card,12);t(s,ch.name||'下载',24,y+3,W-104,chH-6,wide?12:14);t(s,p.dlActive&&p.dlCurrentCh===ch?p.dlProgress+'%':'获取',W-84,y+3,62,chH-6,12,accent,{align:'right'});hit(s,12,y,W-24,chH,'downloadAndInstall',ch.url,it,ch);y+=chH+(wide?4:6);});}
   else if(p.isInstalled&&p.isInstalled(it)){s.rect(12,y,W-24,54,card,12);t(s,'打开应用',24,y+4,W-48,46,14);hit(s,12,y,W-24,54,'startApp',it.id);y+=60;}
   s.rect(12,y,W-24,50,card,12);t(s,'返回应用列表',24,y+3,W-48,44,14);hit(s,12,y,W-24,50,'shopBack');
  });return;
 }
 icon(s,'chevron',4,2,'mobileHome');if(!drawFocusedSearch(s,v,p))t(s,'应用商店',48,6,W-120,34,19);icon(s,'search',W-82,2,'search');icon(s,'refresh',W-42,2,'refresh');
 const tab=p._labTab||'all',tabY=48,items=[['all','全部'],['installed','已安装']],tw=W/items.length;
 items.forEach(([key,label],i)=>{const x=i*tw,on=tab===key;t(s,label,x,tabY,tw,38,on?15:13,on?accent:muted,{align:'center'});if(on)s.rect(x+tw/2-18,tabY+34,36,2,accent,1);hit(s,x,tabY,tw,40,'tab',key,key==='all'?'fetchShopList':'loadDeviceApps',true);});
 const rows=p.keyword?p.searchResults||[]:tab==='installed'?p.installedApps||[]:p.allApps||[],top=94,step=92,body=H-top-12,off=scroll(p,rows.length*step,body),first=Math.floor(off/step);
 s.withClip([8,top,W-16,body],()=>rows.slice(first,first+Math.ceil(body/step)+1).forEach((it,j)=>{const y=top+(first+j)*step-off;s.rect(8,y+4,W-16,82,card,13);const path=it.img&&v.canvasImage(it.img);if(path)s.image(path,18,y+20,48,48,12);else s.icon('shop',31,y+32,22,storeIcon);t(s,it.name||'未命名应用',78,y+11,W-112,27,14);t(s,it.desc||it.remark||it.version||'应用',78,y+39,W-112,32,11,muted,{wrap:true,lineHeight:15});s.icon('chevron',W-31,y+36,14,muted);hit(s,8,y+4,W-16,82,'shopDetail',it);}));
 if(!rows.length)empty(s,p,top+26);
}
export function mobilePortScene(v,id,p){const portrait=!!(v._loli&&v._loli.orientation==='portrait'),s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;s.rect(0,0,s.w,s.h,s.light?'#ffffff':'#171719');const detailKey=p._labPanel==='shop'&&p._labItem?(p._labItem.id||p._labItem.appid||p._labItem.name||'item'):'';s.group('loli-page',id+':mobile:'+(p.tab||p.view||'')+':'+(p._labTab||'')+':'+(p._labPanel||'')+':'+detailKey,()=>{if(!v._appPages.allowed(id)){icon(s,'chevron',4,4,'mobileHome');empty(s,{_labError:'会员权益尚未确认，请刷新账户后重试'},80);return;}if(id==='bilibili')bili(s,v,p);else if(id==='music')music(s,v,p);else if(id==='shop')shop(s,v,p);else novel(s,v,p);});toast(s,v._toast);return s;}

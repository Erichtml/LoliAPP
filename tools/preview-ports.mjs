import {mkdirSync,writeFileSync} from 'node:fs';
import {createController} from '../ui/src/system/controller.js';
import {portScene} from '../ui/src/applications/legacy/view.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import Chaty from '../ui/src/applications/chaty/controller.js';
const dir='out/ports';mkdirSync(dir,{recursive:true});
const items=Array.from({length:100},(_,i)=>({id:String(i),bvid:'BV'+i,title:['旅行的意义：记录每一个美好瞬间','写给未来的自己','今天也要认真生活','听见城市，遇见风景'][i%4],name:'书名 · '+(i+1),author:'洛洛',singer:'独立音乐人',version:'2.1.8',desc:'让笔上的每一天更简单',channels:[]}));
const state={bilibili:{tab:'hot',videos:items},music:{songs:items,nowPlaying:{title:'在安静的夜里，听一首歌'},audioPlaying:true},novel:{view:'read',currentChap:{title:'第一章 · 初见',content:'夜色从窗外轻轻漫进来，桌上的书还停在昨天读到的那一页。\n\n她拿起笔，想把今天发生的事记下来。文字一点点铺满纸面，像一条通往明天的小路。\n'.repeat(30)}},shop:{allApps:items},timetable:{data:{days:5,periods:Array(8).fill({}),grid:Array.from({length:8},()=>['语文','数学','英语','物理','体育'])},todayLabel:'星期三 · 下午'},tools:{}};
const host={canvasImage:()=>''};const manager=host._appPages={active:'',get(){return state[this.active];},allowed:()=>true};
for(const id of Object.keys(state)){manager.active=id;writeFileSync(dir+'/'+id+'.json',portScene(host).serialize());}
const p=state.chaty=createController(Chaty,{canvasImage:()=>'',avatarUrl:()=>'',wsConnected:true,selfId:'me',selfNick:'洛洛',currentChat:{id:'1',name:'学习小组',type:'group'},chatList:[{id:'1',name:'学习小组',type:'group',lastMsg:'晚上一起复习吧'}],messages:[{senderId:'2',senderName:'小林',time:100,text:'今天的课程已经整理好了。'},{senderId:'me',senderName:'洛洛',time:110,isSelf:true,text:'好，晚上一起复习吧。'}],_labDraft:''},()=>{});manager.active='chaty';writeFileSync(dir+'/chaty.json',portScene(host).serialize());p.$destroy();

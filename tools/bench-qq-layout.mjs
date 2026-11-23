import {performance} from 'node:perf_hooks';
import {qqScene} from '../ui/src/applications/qq/view.js';
let calls=0;
const v={selfId:'',sideCollapsed:false,activeTab:'chats',filteredChatList:[],filteredFriendList:[],filteredGroupList:[],pendingImages:[],canvasImage:()=>'',getBodyParts:m=>{calls++;return m.parts;},connectionLabel:'离线性能测试',currentChat:{id:'bench',name:'性能测试',type:'group'},_messageOffset:0};
v.messages=Array.from({length:10000},(_,i)=>({senderId:String(i%8),senderName:'测试用户',text:'第 '+i+' 条记录。测试大量消息时的排版、滚动与缓存。',parts:[{type:'text',text:'第 '+i+' 条记录。测试大量消息时的排版、滚动与缓存。'}]}));
let t=performance.now();qqScene(v);const initial=performance.now()-t;calls=0;t=performance.now();let maxCommands=0;for(let i=0;i<100;i++){v._messageOffset=i*10;maxCommands=Math.max(maxCommands,qqScene(v).commands.length);}console.log(JSON.stringify({initialMs:initial,scroll100Ms:performance.now()-t,bodyCallsDuringScroll:calls,maxCommands}));

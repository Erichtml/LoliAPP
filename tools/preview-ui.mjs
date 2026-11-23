import {mkdirSync,writeFileSync} from 'node:fs';
import {LoliModel} from '../ui/src/system/model.js';
import {loliScene} from '../ui/src/components/shell/view.js';
import {RecentTasks} from '../ui/src/system/tasks.js';
import {tasksScene,taskMeta} from '../ui/src/components/shell/tasks-view.js';
import {qqScene} from '../ui/src/applications/qq/view.js';
const dir=process.argv[2]||'out/refinement';mkdirSync(dir,{recursive:true});
const save=(name,s)=>writeFileSync(dir+'/'+name+'.json',s.serialize());
const m=new LoliModel(null,async()=>({}),()=>{});m.unlocked=true;m.clock='09:41';m.date='11月11日 星期三';m.apps=[{appid:'8001687764241341'},{appid:'8001687764241359'},{appid:'8001687764241361'}];m.member={snapshot:()=>({status:'ready',tier:4,validUntil:Date.now()+100000}),dispose(){}};
const v={_loli:m,chatList:[],_tasks:new RecentTasks()};
for(const page of ['desktop','apps','settings','notes']){m.page=page;if(page==='notes')m.note='今天的待办\n整理学习笔记，读完一本书。\n记录一个突然想到的小点子。';const scene=loliScene(v);save(page,scene);if(page!=='desktop'&&page!=='apps')v._tasks.remember({id:page,...taskMeta(page),preview:scene.commands});}
m.page='apps';m.query='无匹配项目';save('empty-search',loliScene(v));m.query='';
m.page='settings';for(const settingsTab of ['appearance','account','device']){m.settingsTab=settingsTab;save('settings-'+settingsTab,loliScene(v));}
m.page='files';m.files=Array.from({length:20},(_,i)=>({name:i===0?'名字较长的学习资料与笔记文件夹':`学习笔记 ${i}.txt`,isDir:i===0,size:i===0?'':'12 KB'}));save('files',loliScene(v));m.fileQuery='不存在';save('files-empty',loliScene(v));m.destroy();
const q={selfId:'',selfNick:'测试',sideCollapsed:false,activeTab:'chats',filteredChatList:[{id:'1',name:'学习小组',type:'group',lastMsg:'收到，明天见。'}],filteredFriendList:[],filteredGroupList:[],pendingImages:[],canvasImage:()=>'',getBodyParts:m=>[{type:'text',text:m.text}],connectionLabel:'已连接',qqConnectionReady:true,currentChat:{id:'1',type:'group',name:'学习小组'},_listOffset:0,_messageOffset:0};
q.messages=[{senderId:'2',senderName:'小林',time:100,text:'今天的笔记已经整理好了。'},{senderId:'2',senderName:'小林',time:110,text:'明天一起复习吧。'},{senderId:'3',senderName:'我',time:120,isSelf:true,text:'好，明天见。'}];
save('chat',qqScene(q));q.sideCollapsed=true;save('chat-collapsed',qqScene(q));

v._tasks.remember({id:'qq',...taskMeta('qq'),preview:qqScene(q).commands});save('tasks',tasksScene(v));

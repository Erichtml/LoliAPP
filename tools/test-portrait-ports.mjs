import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {portScene} from '../ui/src/applications/legacy/view.js';
import {tasksScene} from '../ui/src/components/shell/tasks-view.js';
const p={_labOffset:0,_labTab:'hot',tab:'hot',videos:Array.from({length:24},(_,i)=>({title:'视频 '+i,author:'作者',cover:''}))};
const v={_loli:{orientation:'portrait'},_appPages:{active:'bilibili',get:()=>p,allowed:()=>true},canvasImage:()=>''};
const dir=new URL('../out/portrait-ports/',import.meta.url);mkdirSync(dir,{recursive:true});
function check(name){const s=portScene(v);assert.equal(s.portrait,true);assert.deepEqual([s.w,s.h],[280,936]);assert.ok(s.commands.length<250);for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=280&&h.y+h.h<=936,JSON.stringify(h));writeFileSync(new URL(name+'.json',dir),s.serialize());return s;}
check('bili');assert.ok(p._labMax>0);p._labOffset=200;check('bili-scroll');
p._labPanel='video';p.currentVideo=p.videos[0];let s=check('bili-detail');assert.ok(s.hits.some(h=>h.payload?.method==='biliPlay'));
p._labPanel='comments';p.comments=[{member:{uname:'读者'},content:{message:'评论正文'}}];check('bili-comments');
v._appPages.active='novel';Object.assign(p,{_labPanel:'',_labTab:'shelf',view:'shelf',_labOffset:0,shelfBooks:Array.from({length:30},(_,i)=>({name:'小说 '+i,author:'作者'}))});check('novel-shelf');assert.ok(p._labMax>0);
Object.assign(p,{view:'chapters',currentBook:{name:'一本小说'},chapterList:[{title:'第一章'},{title:'第二章'}],_labOffset:0});s=check('novel-chapters');const hit=s.hits.find(h=>h.payload?.method==='readChapter');assert.equal(hit.payload.args[1],0);
Object.assign(p,{view:'read',currentChap:{title:'第一章 · 新的开始',content:'清晨，阳光穿过树叶落在窗前。\n这是一段用来检查竖屏阅读排版的文字。\n'.repeat(200)},_labOffset:0});s=check('novel-read');assert.ok(p._labMax>0);assert.ok(s.hits.some(h=>h.payload?.method==='manualNextChapter'));p._labOffset=800;check('novel-read-scroll');
v._appPages.allowed=()=>false;s=check('membership');assert.ok(!s.hits.some(h=>h.payload?.method==='readChapter'));
// Legacy command lists must never be replayed in overview frames.
s=tasksScene({_tasks:{offset:0,items:[{id:'novel',title:'小说',snapshot:'task://novel?1',preview:[{kind:'text',text:'PRIVATE_PREVIEW',size:20}]}]}});
assert.ok(s.commands.some(c=>c.kind==='image'&&c.path==='task://novel?1'));assert.ok(!s.commands.some(c=>c.text==='PRIVATE_PREVIEW'));
console.log('PASS portrait bili/novel states, virtualization, chapter indices, membership and snapshot-only previews');

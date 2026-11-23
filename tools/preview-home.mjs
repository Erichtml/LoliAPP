import {writeFileSync,mkdirSync} from 'node:fs';
import {LoliModel} from '../ui/src/system/model.js';
import {loliScene} from '../ui/src/components/shell/view.js';
import {gestureBar} from '../ui/src/components/shell/tasks-view.js';
const dir='out/paged-home';mkdirSync(dir,{recursive:true});
const m=new LoliModel(null,async()=>({}),()=>{});m.unlocked=true;m.page='desktop';m.clock='09:41';m.date='11月11日 星期三';
m.apps=[{appid:'8001687764241341'},{appid:'8001687764241359'},{appid:'8001687764241361'}];m.member={snapshot:()=>({status:'ready',tier:4,validUntil:Date.now()+100000}),dispose(){}};
for(const orientation of ['landscape','portrait']){m.orientation=orientation;m.homeOffset=0;m.homePage=0;let s=loliScene({_loli:m});gestureBar(s);writeFileSync(dir+'/'+orientation+'.json',s.serialize());}
m.destroy();

import {mkdirSync,writeFileSync} from 'node:fs';
import {LocalCamera} from '../ui/src/system/services/camera.js';
import {LocalPicker} from '../ui/src/system/services/picker.js';
const out=process.argv[2]||'out/local-services';mkdirSync(out,{recursive:true});
const bridge={Dbase:{read:()=>null,write(){}},Files:{listFiles:()=>[{name:'Download',isDir:true},{name:'Pictures',isDir:true},{name:'今天的学习笔记.txt',size:'12 KB',sizeBytes:12288},{name:'课堂板书.jpg',size:'240 KB',sizeBytes:245760},{name:'周末复习资料.pdf',size:'1.2 MB',sizeBytes:1258291}]}};
for(const portrait of [false,true])for(const kind of ['file','image']){const p=new LocalPicker(bridge,kind,()=>{},()=>{},portrait);writeFileSync(out+'/'+kind+'-'+(portrait?'portrait':'landscape')+'.json',p.scene().serialize());p.finish({status:'cancelled'});}

for(const portrait of [false,true]){const c=new LocalCamera(null,()=>{},()=>{},portrait,936,280);writeFileSync(out+'/camera-error-'+(portrait?'portrait':'landscape')+'.json',c.scene().serialize());c.phase='capturing';c.error='';writeFileSync(out+'/camera-capture-'+(portrait?'portrait':'landscape')+'.json',c.scene().serialize());c.back();}

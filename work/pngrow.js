const fs=require('fs'), zlib=require('zlib');
const {execSync}=require('child_process');
// 复用 pngbox.js 的解码
const src=fs.readFileSync('work/pngbox.js','utf8');
const mod=src.slice(0,src.indexOf('const img=decode'));
eval(mod);
const img=decode(process.argv[2]); const y=Number(process.argv[3]||120);
let runs=[],prev=null,start=0;
for(let x=0;x<img.w;x++){const i=y*img.w*img.ch+x*img.ch;
  const r=img.data[i],g=img.data[i+1],b=img.data[i+2];
  const key=(r>>5)+','+(g>>5)+','+(b>>5);
  if(key!==prev){ if(prev!==null) runs.push([start,x-1,prev]); prev=key; start=x; }}
runs.push([start,img.w-1,prev]);
console.log(process.argv[2],'y='+y);
runs.filter(r=>r[1]-r[0]>3).forEach(r=>console.log('  x',r[0],'-',r[1],'w='+(r[1]-r[0]+1),'rgb~',r[2].split(',').map(v=>v*32).join(',')));

const fs=require('fs'), zlib=require('zlib');
function decode(p){
  const b=fs.readFileSync(p); let o=8,w=0,h=0,ct=0,idat=[];
  while(o<b.length){const len=b.readUInt32BE(o),type=b.toString('ascii',o+4,o+8);
    if(type==='IHDR'){w=b.readUInt32BE(o+8);h=b.readUInt32BE(o+12);ct=b[o+17];}
    else if(type==='IDAT'){idat.push(b.slice(o+8,o+8+len));}
    else if(type==='IEND')break; o+=12+len;}
  const raw=zlib.inflateSync(Buffer.concat(idat));
  const ch=ct===6?4:ct===2?3:1, stride=w*ch; const out=Buffer.alloc(h*stride);
  let pos=0;
  for(let y=0;y<h;y++){const f=raw[pos++]; const line=raw.slice(pos,pos+stride); pos+=stride;
    const cur=out.slice(y*stride,(y+1)*stride); const prev=y>0?out.slice((y-1)*stride,y*stride):Buffer.alloc(stride);
    for(let x=0;x<stride;x++){const a=x>=ch?cur[x-ch]:0,bb=prev[x],c=x>=ch?prev[x-ch]:0; let v=line[x];
      if(f===1)v+=a; else if(f===2)v+=bb; else if(f===3)v+=(a+bb)>>1;
      else if(f===4){const pa=Math.abs(bb-c),pb=Math.abs(a-c),pc=Math.abs(a+bb-2*c);v+= (pa<=pb&&pa<=pc)?a:(pb<=pc?bb:c);}
      cur[x]=v&255;}}
  return {w,h,ch,data:out};
}
const img=decode(process.argv[2]);
// 只统计中间视频区域（避开左右侧栏 UI）
const x0=Number(process.argv[3]||80), x1=Number(process.argv[4]||940);
let minx=1e9,maxx=-1,miny=1e9,maxy=-1;
for(let y=0;y<img.h;y++)for(let x=x0;x<x1;x++){const i=y*img.w*img.ch+x*img.ch;
  const r=img.data[i],g=img.data[i+1],b=img.data[i+2];
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b);
  if(mx>70 && (mx-mn)>40){ if(x<minx)minx=x; if(x>maxx)maxx=x; if(y<miny)miny=y; if(y>maxy)maxy=y; }}
console.log(process.argv[2], img.w+'x'+img.h, '彩色内容 bbox=', minx+','+miny+' - '+maxx+','+maxy, '宽='+(maxx-minx+1), '高='+(maxy-miny+1), 'AR='+((maxx-minx+1)/(maxy-miny+1)).toFixed(3));

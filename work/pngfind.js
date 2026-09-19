const fs=require('fs'), zlib=require('zlib');
const src=fs.readFileSync('work/pngbox.js','utf8'); eval(src.slice(0,src.indexOf('const img=decode')));
const img=decode(process.argv[2]);
function find(pred){let mnx=1e9,mxx=-1,mny=1e9,mxy=-1,n=0;
 for(let y=0;y<img.h;y++)for(let x=0;x<img.w;x++){const i=y*img.w*img.ch+x*img.ch;
  if(pred(img.data[i],img.data[i+1],img.data[i+2])){n++;if(x<mnx)mnx=x;if(x>mxx)mxx=x;if(y<mny)mny=y;if(y>mxy)mxy=y;}}
 return {n,x0:mnx,x1:mxx,y0:mny,y1:mxy,w:mxx-mnx+1,h:mxy-mny+1};}
const green=find((r,g,b)=>g>180&&r<90&&b<90);
const blue=find((r,g,b)=>b>180&&r<90&&g<90);
const red=find((r,g,b)=>r>180&&g<90&&b<90);
console.log('红底 ', JSON.stringify(red));
console.log('绿块(缓冲0,0,20,20) ', JSON.stringify(green));
console.log('蓝块(缓冲837,0,20,20)', JSON.stringify(blue));
if(green.x0>=0&&blue.x1>=0){
 const spanPx=blue.x1-green.x0+1, spanBuf=857;
 console.log('缓冲x[0..856] → 屏幕x['+green.x0+'..'+blue.x1+']  x缩放='+(spanPx/spanBuf).toFixed(4));
 console.log('块高 绿='+green.h+' 缓冲块高=20  y缩放='+(green.h/20).toFixed(4));
}

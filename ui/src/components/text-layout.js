import {palette} from './theme';
// Font advances come from the renderer's own FreeType glyph cache. Request only
// missing characters, once per layout rebuild; scrolling never crosses the IPC.
let provider=null,revision=0;
const tables=new Map();let sizeScale=1,widthScale=1,context='';
export function setTextMetricsScale(size,width){sizeScale=size;widthScale=width;}
function syncContext(){const key=palette.font+'|'+sizeScale+'|'+widthScale;if(context!==key){context=key;tables.clear();revision++;}}
export function setTextMetricsProvider(next){provider=next;tables.clear();revision++;}
export function textMetricsRevision(){syncContext();return revision;}
function table(size){syncContext();if(!tables.has(size))tables.set(size,new Map());return tables.get(size);}
export function primeTextMetrics(texts,size=16){
 if(!provider)return;
 const widths=table(size),missing=new Set(['…']);
 for(const text of texts)for(const ch of String(text||'').slice(0,6000))if(ch!=='\r'&&ch!=='\n'&&!widths.has(ch))missing.add(ch);
 const chars=[...missing].filter(ch=>!widths.has(ch));
 for(let i=0;i<chars.length;i+=2000){
  const rows=provider({text:chars.slice(i,i+2000).join(''),size:Math.max(8,Math.min(64,Math.round(size*sizeScale*64)/64)),weight:400,font:palette.font});
  if(!Array.isArray(rows))throw new Error('字体度量不可用');
  for(const row of rows)if(Array.isArray(row)&&Number.isInteger(row[0])&&Number.isFinite(row[1])&&row[1]>=0)widths.set(String.fromCodePoint(row[0]),row[1]/widthScale);
 }
}
function advance(ch,size){const value=table(size).get(ch);if(value!==undefined)return value;
 // Preview/older-host fallback; production primes actual glyph advances above.
 if(/[\u0300-\u036f\u200d\ufe00-\ufe0f]/u.test(ch))return 0;
 return ch===' '?size*.3:ch.codePointAt(0)<128?size*(/[ilI.,!':;]/.test(ch)?.28:/[MW@]/.test(ch)?.9:.56):size;
}
export function layoutText(text,maxWidth,{size=16,lineHeight=24,maxLines=5}={}){
 const rows=[[]],widths=[0];let truncated=false;
 for(const ch of String(text||'').replace(/\r/g,'').slice(0,6000)){
  let i=rows.length-1,w=advance(ch,size);
  if(ch==='\n'||(rows[i].length&&widths[i]+w>maxWidth)){
   if(rows.length>=maxLines){truncated=true;break;}
   rows.push([]);widths.push(0);i++;
   if(ch==='\n')continue;
  }
  rows[i].push(ch);widths[i]+=w;
 }
 if(truncated){const i=rows.length-1,ellipsis=advance('…',size);while(rows[i].length&&widths[i]+ellipsis>maxWidth)widths[i]-=advance(rows[i].pop(),size);rows[i].push('…');widths[i]+=ellipsis;}
 return {text:rows.map(row=>row.join('')).join('\n'),w:Math.min(maxWidth,Math.max(...widths)),h:rows.length*lineHeight,lines:rows.length,truncated};
}
export const chatTypography=Object.freeze({size:16,lineHeight:24,paddingX:12,paddingY:9,blockGap:4,minContentWidth:24});

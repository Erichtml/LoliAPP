import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTextMetricsProvider,setTextMetricsScale,primeTextMetrics,layoutText,chatTypography as type} from '../ui/src/components/text-layout.js';
import {palette} from '../ui/src/components/theme.js';
import {Scene} from '../ui/src/components/scene.js';
import {MessageLayout} from '../ui/src/applications/qq/message-layout.js';
const widths=new Map(JSON.parse(readFileSync(new URL('../out/text-metrics-16.json',import.meta.url))));let calls=0;
setTextMetricsProvider(({text})=>{calls++;return [...text].map(c=>[c.codePointAt(0),widths.get(c.codePointAt(0))??16]);});
primeTextMetrics(['WWW iii 中文消息']);
assert.ok(layoutText('WWW',300).w>layoutText('iii',300).w*2);
const d=layoutText('中文消息中文消息',50);assert.equal(d.lines,3);assert.ok(d.text.includes('\n'));
const truncated=layoutText('中文消息'.repeat(20),50,{maxLines:2});assert.equal(truncated.lines,2);assert.ok(truncated.text.endsWith('…'));
const m=[{text:'iii',isSelf:true},{text:'WWW',isSelf:true},{text:'中文消息',senderId:'2'},{text:'中文消息',senderId:'2',sendStatus:'failed'}];const l=new MessageLayout(),parts=m=>[{type:'text',text:m.text}];l.update(m,0,280,null,parts);
assert.ok(l.rows[0].w<l.rows[1].w);for(const row of l.rows){assert.equal(row.bubbleH,type.lineHeight+type.paddingY*2);assert.equal(row.h,row.header+row.bubbleH+(row.m.sendStatus==='failed'?24:0));}
const used=calls;for(let i=0;i<100;i++){l.update(m,0,280,null,parts);l.visible(i,80);}assert.equal(calls,used,'Scrolling must not request native font metrics');
const multi=[{text:'x',isSelf:true}];l.update(multi,1,280,null,()=>[{type:'text',text:'中文消息'},{type:'image',src:'x'},{type:'text',text:'English'}]);const row=l.rows[0];assert.equal(row.bubbleH,24+96+24+2*type.blockGap+2*type.paddingY);assert.equal(row.blocks[1].y,24+type.blockGap);
let request;setTextMetricsProvider(r=>{request=r;return [...r.text].map(c=>[c.codePointAt(0),14]);});setTextMetricsScale(.85,1.1);primeTextMetrics(['中']);assert.equal(request.size,Math.round(16*.85*64)/64);assert.equal(layoutText('中',100).w,14/1.1);palette.font='classic';primeTextMetrics(['中']);assert.equal(request.font,'classic');palette.font='modern';setTextMetricsScale(1,1);
const scene=new Scene(936,280);scene.text('iii',0,0,100,24,16,'#fff',{minSize:14});assert.equal(JSON.parse(scene.serialize(640,240))[0].size,14);
setTextMetricsProvider(null);console.log('PASS native proportional widths, bounded wrapping, explicit ellipsis, shared bubble geometry, mixed blocks and zero-IPC scrolling');

import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {RimeResources,RIME_RESOURCE,RIME_ROOT} from '../ui/src/system/services/rime-resources.js';
import {CanvasKeyboard} from '../ui/src/system/keyboard.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));

// The local candidate promise must be true while the independent archive loads.
let ready,raw='',starts=0,committed;
const spell={setStateCallback(){},start(){starts++;return {state:'ready'};},createSession(){raw='';return {ok:true,sessionId:'live'};},destroySession(){},
 processKey(sid,key){raw+=String.fromCharCode(key);return {sid,composition:raw,candidates:[{text:'你',index:0}]};},
 selectCandidate(sid){raw='';return {sid,composition:'',candidates:[],commit:'你'};}};
const keyboard=new CanvasKeyboard({Spell:spell,KeyboardServices:{rime:{ensure:()=>new Promise(resolve=>ready=resolve)}}},'',value=>committed=value,()=>{});
keyboard.key('n');keyboard.key('i');assert.equal(keyboard.raw,'ni');assert.ok(keyboard.candidates.some(c=>c.word==='你'));assert.equal(starts,0);
ready();await turn();assert.equal(keyboard.session,'live');assert.equal(raw,'ni','Native startup must replay uncommitted local composition');assert.equal(keyboard.text,'');
keyboard.select(keyboard.candidates[0]);assert.equal(keyboard.text,'你');keyboard.key('done');assert.equal(committed,'你');

// A retry must finish deep resource verification before restarting native Rime.
const calls=[];let repair;
const retrySpell={...spell,start(){calls.push('start');return {state:'error',errorCategory:'archive_hash'};},reload(){calls.push('reload');}};
const retryKeyboard=new CanvasKeyboard({Spell:retrySpell,KeyboardServices:{rime:{ensure:options=>{calls.push(options.verify?'verify':'cached');return options.verify?new Promise(resolve=>repair=resolve):Promise.resolve();}}}},'',()=>{},()=>{});
await turn();assert.equal(retryKeyboard.failed,true);retryKeyboard.key('retry');assert.deepEqual(calls,['cached','start','verify']);
repair();await turn();assert.deepEqual(calls,['cached','start','verify','reload','start']);retryKeyboard.finish(null);

// Exercise the real generated shell, using a tiny archive and a local curl mock.
const dir=mkdtempSync(join(tmpdir(),'lfl-rime-recovery-')),saved={...RIME_RESOURCE};
try{
 const bin=join(dir,'bin'),cache=join(dir,'cache'),fixture=join(dir,'fixture.zip'),log=join(dir,'downloads');mkdirSync(bin);
 const payload=Buffer.from('abc');writeFileSync(fixture,payload);
 writeFileSync(join(bin,'curl'),'#!/bin/sh\nset -eu\nwhile test "$#" -gt 0; do\n case "$1" in -o) shift; output=$1;; esac\n shift\ndone\ncp "$MOCK_ARCHIVE" "$output"\nprintf x >> "$MOCK_LOG"\n',{mode:0o755});
 RIME_RESOURCE.size=payload.length;RIME_RESOURCE.sha256=createHash('sha256').update(payload).digest('hex');
 function resources(){const r=new RimeResources({execAsync:async command=>({output:execFileSync('sh',['-c',command.replaceAll(RIME_ROOT,cache)],{encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,PATH:bin+':'+process.env.PATH,MOCK_ARCHIVE:fixture,MOCK_LOG:log}})})});return r;}
 const r=resources(),archive=join(cache,'packages',RIME_RESOURCE.name);
 await r.ensure();assert.deepEqual(readFileSync(archive),payload);assert.equal(readFileSync(log,'utf8'),'x');
 await r.ensure();await r.ensure({verify:true});assert.equal(readFileSync(log,'utf8'),'x','Valid cache must not be redownloaded even on repair');
 const restarted=resources();await restarted.ensure();assert.equal(readFileSync(log,'utf8'),'x','Restart must reuse persistent resources');restarted.destroy();
 writeFileSync(archive,'bad');writeFileSync(fixture,'bad');await assert.rejects(r.ensure({verify:true}),/词库检查或下载失败/);
 assert.equal(r.ready,false);assert.equal(existsSync(archive+'.partial'),false);assert.equal(readFileSync(archive,'utf8'),'bad','Failed candidate must not replace existing archive');
 writeFileSync(fixture,payload);await r.ensure({verify:true});assert.deepEqual(readFileSync(archive),payload);assert.equal(readFileSync(log,'utf8'),'xxx');r.destroy();
}finally{Object.assign(RIME_RESOURCE,saved);rmSync(dir,{recursive:true,force:true});}
console.log('PASS usable local candidates during resource load, composition preservation, ordered native retry and actual shell cache/corruption recovery');

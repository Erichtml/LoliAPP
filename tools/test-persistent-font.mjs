import assert from 'node:assert/strict';
import {FONT_PATH,FONT_SHA256,PersistentFont} from '../ui/src/system/persistent-font.js';
let downloads=0,ready=0,command='';
const cached=new PersistentFont({downloadFile(){downloads++;}}, {exec(){return {output:'READY'};}},()=>ready++);
assert.equal(cached.start(),false);assert.equal(downloads,0,'Valid persistent font skips download');assert.equal(ready,0);
let events=[];
const shell={exec(cmd){command=cmd;return {output:''};},execAsync(cmd){command=cmd;return Promise.resolve({output:'READY'});}};
const pending=new PersistentFont({downloadFile(url,path,options){downloads++;assert.match(url,/noto-sans-sc/);assert.ok(path.startsWith(FONT_PATH+'.tmp-'));assert.equal(options.timeout,300);return {poll(){return events;}};}},shell,()=>ready++);
assert.equal(pending.start(),true);assert.equal(downloads,1);events=[{type:'progress',downloaded:100,total:200}];pending.poll();assert.equal(ready,0);events=[{type:'done'}];pending.poll();await new Promise(resolve=>setImmediate(resolve));assert.equal(ready,1);assert.match(command,new RegExp(FONT_SHA256));assert.match(command,/sha256sum/);assert.match(command,/mv -f/);
const failed=new PersistentFont({downloadFile(){return {poll(){return [{type:'error'}];}};}},{exec(){return '';}},()=>ready++);failed.start();failed.poll();assert.equal(ready,1,'Failed download does not activate cache');
pending.close();cached.close();failed.close();
console.log('Persistent font cache regressions passed');

// Starting twice must not create duplicate native downloaders or host timers.
let cancelled=0,attempts=0;const handles=[];
const retry=new PersistentFont({downloadFile(_url,path){attempts++;const handle={path,poll:()=>[],abort(){cancelled++;}};handles.push(handle);return handle;}},{exec:()=>''},()=>assert.fail('unfinished download'));
assert.equal(retry.start(),true);assert.equal(retry.start(),false);assert.equal(attempts,1);
retry.poll(retry.startedAt+310001);assert.equal(cancelled,1);assert.equal(retry.handle,null);assert.equal(retry.timer,null);
assert.equal(retry.start(),true);assert.equal(attempts,2);retry.close();assert.equal(cancelled,2);assert.equal(retry.start(),false);
const other=new PersistentFont(null,null,()=>{});assert.notEqual(other.tempPath,retry.tempPath);other.close();
// Closing during hash verification must suppress a late renderer restart.
let verified;const finishing=new PersistentFont({downloadFile:()=>({poll:()=>[{type:'done'}]})},{exec:()=>'',execAsync:()=>new Promise(resolve=>verified=resolve)},()=>assert.fail('late font activation'));
finishing.start();finishing.poll();assert.equal(finishing.verifying,true);assert.equal(finishing.start(),false);finishing.close();verified({output:'READY'});await new Promise(resolve=>setImmediate(resolve));assert.equal(finishing.timer,null);
console.log('PASS font download ownership, idempotent start, bounded polling, explicit retry, abort and late-verification isolation');

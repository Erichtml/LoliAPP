import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,mkdirSync,chmodSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {APP_VERSION} from '../ui/src/framework/app-version.js';
import {AppUpdater,compareVersions,validateUpdate,downloadScript,APP_ID} from '../ui/src/loli/updater.js';
assert.equal(APP_VERSION,JSON.parse(readFileSync(new URL('../ui/package.json',import.meta.url))).version);
assert.equal(compareVersions('0.5.100','0.5.66'),1);assert.equal(compareVersions('0.5.66','0.5.66'),0);assert.throws(()=>compareVersions('0.5.66;evil','0.5.66'));
const manifest={appid:APP_ID,version:'0.5.67',url:'https://sq.loliyc.com/a/posc/apps/'+APP_ID+'.0_5_67.amr',size:2048,sha256:'a'.repeat(64)};
assert.deepEqual(validateUpdate(manifest,'0.5.66'),manifest);assert.equal(validateUpdate({...manifest,appid:'other'},'0.5.66'),null);assert.equal(validateUpdate(manifest,'0.5.68'),null);
for(const bad of [{url:'https://evil.example/test.amr'},{url:manifest.url+'?x=1'},{size:-1},{size:100*1024*1024},{sha256:'x;reboot'}])assert.throws(()=>validateUpdate({...manifest,...bad},'0.5.66'));
let saved,changes=0,fetches=0,shells=0,release=manifest;
const bridge={Dbase:{read(){return null;},write(k,v){saved=v;}},Fetch:{fetch:async function(url,opts){assert.equal(this,bridge.Fetch);assert.equal(opts.timeout,10);fetches++;return {ok:true,text:()=>JSON.stringify(release)};}},Shell:{execAsync:async script=>{shells++;return {output:(script.includes('miniapp_cli install')?'{"ret":0}':'VERIFIED')+'\n__LFL_EXIT__0\n'};}}};
let u=new AppUpdater(bridge,'0.5.66',()=>changes++);
await Promise.all([u.check(true),u.check(true)]);assert.equal(fetches,1);assert.equal(shells,1);assert.equal(u.status,'ready');assert.ok(saved.lastCheck>0);assert.ok(changes>0);
await u.check();assert.equal(fetches,1,'Cooldown must prevent network storms');await u.install();assert.equal(u.status,'installed');assert.equal(shells,2);
u.destroy();await u.check(true);assert.equal(fetches,1);
u=new AppUpdater({...bridge,Fetch:{fetch:async()=>{throw Error('offline');}}},'0.5.66',()=>{});await u.check(true);assert.equal(u.status,'error');assert.equal(u.busy,false);assert.ok(Date.now()-u.lastCheck<6*3600000);u.destroy();
release={...manifest,version:'0.5.66'};u=new AppUpdater(bridge,'0.5.66',()=>{});await u.check(true);assert.equal(u.status,'latest');u.resume();u.pause();assert.equal(u.timer,null);u.destroy();
let resolveFetch;u=new AppUpdater({...bridge,Fetch:{fetch:()=>new Promise(r=>resolveFetch=r)}},'0.5.66',()=>{});const checking=u.check(true);await Promise.resolve();u.destroy();await checking;assert.equal(u.busy,false,'Dispose must settle pending request and clear timeout');
// Exercise the real checksum/archive/atomic-replace script without a network.
const dir=mkdtempSync(join(tmpdir(),'lfl-update-test-'));try{
 const fixture=join(dir,'fixture.amr'),bin=join(dir,'bin'),dest=join(dir,'updates');mkdirSync(bin);
 let result=spawnSync('python3',['-c','import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("manifest.json", "test"*1024); z.close()',fixture]);assert.equal(result.status,0);
 const bytes=readFileSync(fixture),m={...manifest,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 const curl=join(bin,'curl');writeFileSync(curl,'#!/bin/sh\nwhile [ "$#" -gt 0 ]; do if [ "$1" = "--output" ]; then shift; target="$1"; fi; shift; done\ncp "$FIXTURE" "$target"\n');chmodSync(curl,0o755);
 const script=downloadScript(m).replaceAll('/userdisk/loli-frame-lab/updates',dest),env={...process.env,PATH:bin+':'+process.env.PATH,FIXTURE:fixture};
 result=spawnSync('sh',['-c',script],{env,encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.deepEqual(readFileSync(join(dest,m.version+'.amr')),bytes);
 writeFileSync(curl,'#!/bin/sh\nexit 42\n');result=spawnSync('sh',['-c',script],{env});assert.equal(result.status,0,'Verified cache should skip download');
 writeFileSync(join(dest,m.version+'.amr'),'corrupt');result=spawnSync('sh',['-c',script],{env});assert.notEqual(result.status,0,'Corrupt cache must not install');
 assert.ok(!existsSync(join(dest,m.version+'.amr.part')));
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('PASS updater version/manifest/async lifecycle/cooldown/checksum/atomic cache/install');

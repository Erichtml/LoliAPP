import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve,dirname,extname,relative} from 'node:path';
const root=resolve('ui/src'),seen=new Set(),missing=[],violations=[];
function walk(file){
 file=resolve(file);if(seen.has(file))return;seen.add(file);
 if(!['.js','.vue'].includes(extname(file)))return;
 const source=readFileSync(file,'utf8'),name=relative(root,file);
 for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*|\brequire\(\s*)['"](\.[^'"]+)['"]/g)){
  const path=resolve(dirname(file),match[1]),target=[path,path+'.js',path+'.vue',resolve(path,'index.js')].find(existsSync);
  if(target)walk(target);else missing.push(name+': '+match[1]);
 }
 for(const forbidden of ['18090','18093','hostRequest','show_global_notification_modal',...(name==='compat/x7/legacy-preview-source.js'?[]:['/userdisk/loli/'])])if(source.includes(forbidden))violations.push(name+': '+forbidden);
 if(source.includes('8001687764241341'))assert.equal(name,'system/model.js','Old AppID is allowed only as an explicitly installed desktop app');
}
const app=JSON.parse(readFileSync(resolve(root,'app.json'),'utf8'));
for(const entry of Object.values(app.pages))walk(resolve(root,entry));
if(existsSync(resolve(root,'app.js')))walk(resolve(root,'app.js'));
assert.deepEqual(missing,[]);assert.deepEqual(violations,[]);
const facade=readFileSync(resolve(root,'system/services/loli-host.js'),'utf8');assert.ok(!facade.includes('Fetch.fetch'));assert.ok(!facade.includes('$navigate'));
const source=readFileSync(resolve(root,'pages/index.vue'),'utf8');assert.ok(source.includes('requirePrivate:true'));assert.ok(source.includes('registerMediaService(this._media)'));
function auditNative(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const path=resolve(dir,entry.name);if(entry.isDirectory())auditNative(path);else if(/\.(cpp|hpp|h)$/.test(entry.name)){const source=readFileSync(path,'utf8');assert.ok(!source.includes('/userdisk/loli/')&&!source.includes('/userdisk/loliapp/'),path);}}}
auditNative(resolve('native-bridge/src'));
if(existsSync('ui/libs/libjsapi_bridge.so')){const binary=readFileSync('ui/libs/libjsapi_bridge.so');for(const old of ['/userdisk/loli/','/userdisk/loliapp/'])assert.ok(!binary.includes(Buffer.from(old)),'Bundled native bridge has a legacy data path: '+old);}
console.log('PASS independent entry graph: '+seen.size+' local files; no original RPC, data path, global popup or implicit original app route');

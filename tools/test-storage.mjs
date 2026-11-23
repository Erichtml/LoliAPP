import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {StorageBrowser,validName} from '../ui/src/system/storage.js';
import {storageScene} from '../ui/src/components/shell/storage-view.js';
import {NavigationMotion} from '../ui/src/system/navigation-motion.js';
import {Scene} from '../ui/src/components/scene.js';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lfl-storage-')),db=new Map();
const actual=p=>p.replace('/userdisk',dir),read=p=>fs.readdirSync(actual(p)).map(name=>{const st=fs.statSync(path.join(actual(p),name));return {name,isDir:st.isDirectory(),sizeBytes:st.size,mtime:st.mtimeMs/1000};});
const m={path:'/userdisk',fileQuery:'',fileOffset:0,files:[],orientation:'portrait',page:'files',changed(){},bridge:{Dbase:{read:k=>db.get(k),write:(k,v)=>db.set(k,structuredClone(v))}},nativeFiles:{listFiles:read},filePath:f=>'/userdisk/'+f.name,visibleFiles(){return this.files.filter(f=>f.name.includes(this.fileQuery));},loadFiles(){this.files=read(this.path);this.fileOffset=0;}};
m.bridge.Shell={execAsync:async command=>({output:execFileSync('bash',['-c',command.replaceAll('/userdisk',dir)],{encoding:'utf8'}).replaceAll(dir,'/userdisk')})};
m.storage=new StorageBrowser(m);const b=m.storage;
try{
 assert.equal(validName('../escape'),false);fs.writeFileSync(path.join(dir,"a'$(bad).txt"),'data');m.loadFiles();m.selection=m.files[0];await b.rename("renamed ' file.txt");assert.ok(fs.existsSync(path.join(dir,"renamed ' file.txt")));
 await b.mkdir('folder');m.selection=m.files.find(f=>f.name==="renamed ' file.txt");b.copy(false);m.path='/userdisk/folder';await b.paste();assert.ok(fs.existsSync(path.join(dir,'folder',"renamed ' file.txt")));await assert.rejects(b.paste());
 m.path='/userdisk';m.loadFiles();m.selection=m.files.find(f=>f.name==="renamed ' file.txt");await b.recycle();assert.equal(b.trash.length,1);assert.ok(!fs.existsSync(path.join(dir,"renamed ' file.txt")));
 const recovered=new StorageBrowser(m);await recovered.refreshTrash();assert.deepEqual(recovered.trash,b.trash);await recovered.restore(recovered.trash[0]);recovered.destroy();await b.refreshTrash();assert.equal(b.trash.length,0);assert.ok(fs.existsSync(path.join(dir,"renamed ' file.txt")));
 fs.writeFileSync(path.join(dir,'a.png'),'fixture');b.scan();b.stopScan();assert.equal(b.scanning,false);assert.equal(b.timer,null);
 fs.mkdirSync(new URL('../out/mobile-ui/',import.meta.url),{recursive:true});
 for(const orientation of ['portrait','landscape']){m.orientation=orientation;m.loadFiles();for(const page of ['files','gallery']){m.page=page;const s=storageScene({_loli:m});for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w&&h.y+h.h<=s.h,JSON.stringify(h));assert.ok(s.commands.length<150);fs.writeFileSync(new URL('../out/mobile-ui/storage-'+page+'-'+orientation+'.json',import.meta.url),s.serialize());}
 m.page='files';m.selection=m.files[0];for(const dialog of ['file','text','trash']){m.dialog=dialog;m.preview='文件预览内容\n'.repeat(200);const s=storageScene({_loli:m});for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w&&h.y+h.h<=s.h);assert.ok(s.commands.length<180);fs.writeFileSync(new URL('../out/mobile-ui/storage-'+dialog+'-'+orientation+'.json',import.meta.url),s.serialize());}m.dialog='';}
 const motion=new NavigationMotion();motion.begin('home','task://test',280,936);motion.follow(90,30,-40);const before={...motion.state.value};assert.ok(before.x>0&&before.y<0&&before.radius>0,'Landscape home gesture follows X/Y and rounds the screenshot');motion.begin('home','task://test',280,936);motion.follow(90,30,-40,true);const portraitBefore={...motion.state.value};assert.ok(portraitBefore.x>0&&portraitBefore.y<0,'Portrait logical movement follows the same direction after input conversion');motion.finish(true,100);const s=new Scene(280,936);motion.compose(s,100);assert.deepEqual(motion.state.value,portraitBefore,'Release keeps the current transform');motion.compose(new Scene(280,936),220);assert.ok(motion.state.value.radius<portraitBefore.radius,'Rounded corners shrink with the screenshot');assert.ok(Math.abs(motion.state.value.radius/motion.state.value.scale-20)<1e-9,'Corner radius stays proportional through release');motion.compose(new Scene(280,936),420);assert.equal(motion.active,false);
 motion.begin('back','task://test',280,936);motion.follow(70);motion.finish(false,0);motion.compose(new Scene(280,936),220);assert.equal(motion.active,false,'Cancel returns cleanly without retained animation');
 console.log('PASS real temporary filesystem rename/copy/conflict/recycle/restore, scan cancellation, responsive storage and continuous navigation animation');
}finally{b.destroy();fs.rmSync(dir,{recursive:true,force:true});}

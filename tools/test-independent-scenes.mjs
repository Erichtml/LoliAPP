import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {notificationScene} from '../ui/src/components/shell/notifications-view.js';
import {membershipScene} from '../ui/src/components/shell/membership-view.js';
import {optionsScene} from '../ui/src/components/options-view.js';
import {NotificationCenter} from '../ui/src/system/services/notifications.js';
const out=new URL('../out/independence-review/',import.meta.url);mkdirSync(out,{recursive:true});
const n=new NotificationCenter(null);for(let i=0;i<12;i++)n.push({title:'会话 '+i,desc:'一条需要核对的中文通知 · Hello',route:i%2?'chaty':'qq',_mergeKey:String(i)});
const purchase={sync(){},busy:false,error:'',uncertain:false,prepared:null};
const host={_loli:{orientation:'landscape',offset:0,purchase,session:{money:3000},member:{snapshot:()=>({plan:'plus'})}},_services:{notifications:n},chatList:[],canvasImage:()=>''};
for(const orientation of ['landscape','portrait']){
 host._loli.orientation=orientation;
 const cases=[['notifications',()=>notificationScene(host)],['member',()=>membershipScene(host)],['options',()=>optionsScene(host,{},'music')],['qr',()=>optionsScene(host,{showLoginModal:true,loginStatusText:'请使用手机 QQ 扫码'},'music')],['logout',()=>optionsScene(host,{showLogoutModal:true},'music')]];
 for(const [name,make] of cases){const s=make();check(s);writeFileSync(new URL(name+'-'+orientation+'.json',out),s.serialize());}
 purchase.prepared={name:'Plus',yuan:7};let s=membershipScene(host);check(s);assert.equal(s.at(1,1).action,'noop','Confirmation overlay blocks underlying controls');writeFileSync(new URL('confirm-'+orientation+'.json',out),s.serialize());purchase.prepared=null;
 purchase.uncertain=true;purchase.reconciled=true;s=membershipScene(host);check(s);assert.ok(s.hits.some(h=>h.action==='loliMemberAcknowledge'));purchase.uncertain=false;
}
function check(s){for(const h of s.hits)assert.ok([h.x,h.y,h.w,h.h].every(Number.isFinite)&&h.x>=0&&h.y>=0&&h.x+h.w<=s.w+.001&&h.y+h.h<=s.h+.001,JSON.stringify(h));
 for(const [w,h] of (s.portrait?[[280,936],[260,966]]:[[936,280],[966,260]]))for(const c of JSON.parse(s.serialize(w,h)))assert.ok([c.x,c.y,c.w,c.h].every(Number.isFinite));}
console.log('PASS independent notifications, membership/confirmation and options scenes: both orientations, 936×280/966×260, bounded hit regions and modal isolation');

// App-owned session. No host RPC and no persisted password.
const KEY='native_account_session_v1',BASE='https://auth.loliyc.com/api/';
export class Account {
 constructor(bridge,changed=()=>{}){
  bridge=bridge||{};
  this.db=bridge.Datas||bridge.Dbase;this.fetch=typeof bridge.Fetch==='function'&&!bridge.Fetch.fetch?new bridge.Fetch():bridge.Fetch;this.changed=changed;this.session=null;this.busy=false;this.error='';this.generation=0;this.dead=false;
  try{const s=this.db.read(KEY);if(s&&typeof s.cookie==='string'&&s.cookie.trim())this.session=this.clean(s);}catch(e){}
 }
 clean(s){const out={};for(const k of ['cookie','id','nick','avatar','money','point'])if(['string','number'].includes(typeof s[k]))out[k]=s[k];return out;}
 save(s){const value=s?this.clean(s):null;const result=this.db.write(KEY,value);if(result===false)throw Error('本地会话保存失败');if(this.db.flush)this.db.flush();this.session=value;this.changed();}
 async request(path,body){
  if(!this.fetch||typeof this.fetch.fetch!=='function')throw Error('网络模块尚未就绪');
  const r=await this.fetch.fetch(BASE+path,{method:'POST',timeout:15,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r||r.ok===false||Number(r.status||r.statusCode||200)>=400)throw Error('账户服务暂时不可用');
  let data;if(typeof r.text==='function')data=JSON.parse(await r.text());else data=await r.json();
  if(typeof data==='string')data=JSON.parse(data);
  if(!data||![0,1].includes(data.code))throw Error('账户服务响应异常');return data;
 }
 async login(id,pw){
  if(this.busy||this.dead)return false;id=String(id||'').trim().replace(/@qq\.com$/i,'');if(!id||!pw){this.error='请输入账号和密码';this.changed();return false;}
  const gen=++this.generation;this.busy=true;this.error='';this.changed();
  try{const d=await this.request('login',{id,pw});if(this.dead||gen!==this.generation)return false;
   if(d.code!==1||typeof d.cookie!=='string'||!d.cookie.trim())throw Error(d.msg||'账号或密码错误');
   this.save({id:id+'@qq.com',nick:id,cookie:d.cookie.trim()});return true;
  }catch(e){if(!this.dead&&gen===this.generation)this.error=e.message||'登录失败';return false;}
  finally{if(!this.dead&&gen===this.generation){this.busy=false;this.changed();}}
 }
 async refresh(name){
  if(this.busy||!this.session||this.dead)return false;
  const gen=this.generation,cookie=this.session.cookie;this.busy=true;this.error='';this.changed();
  try{const rename=name!==undefined;const d=await this.request(rename?'name_set':'get',rename?{cookie,name}:{cookie});
   if(this.dead||gen!==this.generation)return false;
   if(d.code===0){if(!rename){this.save(null);this.error='登录已失效，请重新登录';}else this.error=d.msg||'修改失败';return false;}
   if(!d.data||typeof d.data!=='object')throw Error('账户资料响应异常');
   this.save({...this.session,...this.clean(d.data),cookie});return true;
  }catch(e){if(!this.dead&&gen===this.generation)this.error=e.message||'账户刷新失败';return false;}
  finally{if(!this.dead&&gen===this.generation){this.busy=false;this.changed();}}
 }
 reject(cookie){if(!this.session||this.session.cookie!==cookie)return false;this.logout();this.error='登录已失效，请重新登录';this.changed();return true;}
 logout(){this.generation++;this.busy=false;this.error='';try{this.save(null);}catch(e){this.session=null;this.error='已退出，但本地会话清除失败，请检查存储';this.changed();}}
 destroy(){this.dead=true;this.generation++;}
}

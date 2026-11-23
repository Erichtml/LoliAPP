export const MEMBER_PLANS=[{plan:'lite',name:'Lite',yuan:3},{plan:'plus',name:'Plus',yuan:7},{plan:'pro',name:'Pro',yuan:15},{plan:'max',name:'Max',yuan:30}];
const owner=cookie=>{let hash=2166136261;for(const c of String(cookie||''))hash=Math.imul(hash^c.charCodeAt(0),16777619);return (hash>>>0).toString(16);};
export class MembershipPurchase {
 constructor(account,member,changed=()=>{}){this.account=account;this.member=member;this.changed=changed;this.db=account.db;this.busy=false;this.error='';this.prepared=null;this.generation=0;this.uncertain=false;this.reconciled=false;this.identity=null;this.sync();}
 cookie(){return this.account.session&&this.account.session.cookie||'';}
 sync(){const c=this.cookie();if(c===this.identity)return;this.identity=c;this.generation++;this.busy=false;this.prepared=null;this.error='';this.uncertain=false;this.reconciled=false;this.key='native_purchase_pending_'+owner(c);if(c)try{this.uncertain=!!this.db.read(this.key);}catch(e){this.uncertain=true;this.error='无法核对上次兑换记录';}}
 write(value){if(!this.db||this.db.write(this.key,value)===false)throw Error('无法保存兑换状态，未发送兑换请求');if(this.db.flush)this.db.flush();}
 async status(){this.sync();if(!this.cookie())throw Error('请先登录账户');const c=this.cookie(),g=this.generation;const r=await this.account.request('member_status',{cookie:c});if(g!==this.generation||c!==this.cookie())throw Error('账户已变化');if(r.code!==1||!r.data)throw Error(r.msg||'无法获取会员状态');this.statusData=r.data;return r.data;}
 async prepare(plan){this.sync();if(this.busy||this.account.busy)return;if(this.uncertain){this.error='上次兑换结果未知，请先核对余额和权益，避免重复扣款';this.changed();return;}const info=MEMBER_PLANS.find(p=>p.plan===plan);if(!info)return;this.busy=true;this.error='';const g=this.generation;try{const d=await this.status();if(g!==this.generation)return;this.prepared={...info,cookie:this.cookie()};if(Number.isFinite(Number(d.money))&&Number(d.money)<info.yuan*100){this.prepared=null;this.error='砂糖余额不足';}}catch(e){if(g===this.generation)this.error=e.message;}finally{if(g===this.generation){this.busy=false;this.changed();}}}
 cancel(){this.prepared=null;this.changed();}
 async confirm(){this.sync();if(this.busy||!this.prepared||this.uncertain)return false;const info=this.prepared,cookie=this.cookie(),g=this.generation;if(info.cookie!==cookie){this.cancel();return false;}this.busy=true;this.error='';this.prepared=null;let sent=false;
  try{this.write({plan:info.plan,time:Date.now(),stage:'pending'});this.uncertain=true;sent=true;const r=await this.account.request('member_redeem',{cookie,plan:info.plan});if(g!==this.generation||cookie!==this.cookie())return false;
   this.write(null);this.uncertain=false;if(r.code!==1)throw Error(r.msg||'兑换被服务端拒绝');this.error='兑换成功，正在刷新真实权益';try{if(this.member)await this.member.refresh(true);await this.account.refresh();if(g===this.generation)this.error='兑换成功';}catch(e){if(g===this.generation)this.error='服务端已确认兑换成功，权益刷新失败，请刷新账户：'+e.message;}return true;
  }catch(e){if(g===this.generation){this.error=this.uncertain&&sent?'兑换结果待核对，请勿重复提交：'+e.message:e.message;this.reconciled=false;}return false;}
  finally{if(g===this.generation){this.busy=false;this.changed();}}
 }
 async reconcile(){this.sync();if(this.busy)return;const g=this.generation;this.busy=true;try{const d=await this.status();if(this.member)await this.member.refresh(true);if(g!==this.generation)return;this.reconciled=true;this.error='最新余额 '+String(d.money==null?'未知':d.money)+' g；套餐 '+String(d.plan||'无')+'。请核对是否已到账，确认后再允许下一次兑换。';}catch(e){if(g===this.generation)this.error=e.message;}finally{if(g===this.generation){this.busy=false;this.changed();}}}
 acknowledge(){if(!this.uncertain||!this.reconciled||this.busy)return;try{this.write(null);this.uncertain=false;this.reconciled=false;this.error='已允许重新选择套餐；每次兑换仍需确认扣款';}catch(e){this.error=e.message;}this.changed();}
 destroy(){this.generation++;this.prepared=null;this.busy=false;}
}

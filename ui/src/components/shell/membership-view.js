import {Scene} from '../scene';
import {MEMBER_PLANS} from '../../system/services/membership-purchase';
import {themeColor} from '../theme';

const memberBackground = themeColor('#111318', '#f4f5f8');
const memberInk = themeColor('#eeeeee', '#262a34');
const memberHint = themeColor('#b2bac8', '#5d6573');
const memberCard = themeColor('#232731', '#ffffff');
const memberAccent = themeColor('#ecc390', '#81551d');
const memberSecondary = themeColor('#aeb7c5', '#596475');
const memberRaised = themeColor('#252a34', '#e9ecf2');
const memberSubtle = themeColor('#c6cbd6', '#4e5767');

export function membershipScene(v){const m=v._loli,p=m.purchase;p.sync();const portrait=m.orientation==='portrait',w=portrait?280:936,h=portrait?936:280,s=new Scene(w,h);s.portrait=portrait;s.rect(0,0,w,h,memberBackground);s.blockInput();s.iconButton('chevron',12,10,'loliPage','settings');s.text('账户与会员兑换',58,8,w-120,38,19,memberInk,{valign:'center'});
 const st=m.member&&m.member.snapshot();s.text('余额 '+String(m.session&&m.session.money||0)+' g · '+(st&&st.plan?st.plan.toUpperCase():'普通账户'),16,52,w-32,28,14,memberHint,{valign:'center'});
 const gap=10,cw=portrait?w-32:(w-62)/4;MEMBER_PLANS.forEach((x,i)=>{const bx=portrait?16:16+i*(cw+gap),y=portrait?98+i*100:92;s.rect(bx,y,cw,portrait?88:94,memberCard,12);s.text(x.name+' · 30 天',bx+12,y+8,cw-24,28,18,memberInk,{valign:'center'});s.button('兑换 · '+x.yuan*100+' g',bx+10,y+44,cw-20,34,'loliMemberPrepare',x.plan);});
 s.text(p.busy?'正在处理，请稍候…':p.error||'从砂糖余额扣款；套餐生效顺序以服务端为准。',16,portrait?510:194,w-32,portrait?112:54,14,p.uncertain?memberAccent:memberSecondary,{wrap:true,lineHeight:22});
 if(p.uncertain){s.button('核对最新余额与权益',16,portrait?638:238,portrait?w-32:280,32,'loliMemberReconcile');if(p.reconciled)s.button('已核对，允许再次兑换',portrait?16:312,portrait?686:238,portrait?w-32:330,36,'loliMemberAcknowledge');}
 if(p.prepared){s.rect(0,0,w,h,'#000000aa');s.blockInput();const bw=portrait?w-24:580,bh=portrait?290:232,bx=(w-bw)/2,by=(h-bh)/2;s.rect(bx,by,bw,bh,memberRaised,16);s.text('确认兑换 '+p.prepared.name,bx+16,by+12,bw-32,36,20,'#ffffff',{valign:'center'});s.text('将扣除 '+p.prepared.yuan*100+' g 砂糖余额，兑换 '+p.prepared.name+' 30 天。请确认套餐和金额；网络异常时请先核对结果，勿重复兑换。',bx+16,by+62,bw-32,bh-124,16,memberSubtle,{wrap:true,lineHeight:25});s.button('取消',bx+16,by+bh-50,(bw-40)/2,36,'loliMemberCancel');s.button('确认扣款',bx+24+(bw-40)/2,by+bh-50,(bw-40)/2,36,'loliMemberConfirm',null,true);}
 return s;}

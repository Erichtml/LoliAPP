import {drawNotificationSettings} from './notification-settings';
import {toast as sharedToast} from '../../components/feedback';
import {Scene} from '../../components/scene';
import {ACCENTS,APPEARANCES,themeColor} from '../../components/theme';

const settingsHint = themeColor('#9798a3', '#626978');
const settingsInk = themeColor('#f0f0f4', '#242832');
const settingsCard = themeColor('#1c1d23', '#ffffff');
const settingsBadge = themeColor('#303139', '#e6eaf1');
const settingsIcon = themeColor('#cacbd7', '#495265');
const settingsValue = themeColor('#b9b7de', '#5d4c91');
const settingsBg = themeColor('#101114', '#f4f5f8');
const settingsLine = themeColor('#676974', '#7f889b');

const muted=settingsHint,ink=settingsInk;
const text=(s,t,x,y,w,h=26,size=16,color=ink)=>s.text(t||'',x,y,w,h,size,color,{valign:'center'});
function row(s,icon,title,detail,y,action,payload,value){
 s.rect(12,y,256,88,settingsCard,18);s.rect(24,y+16,36,36,settingsBadge,12);s.icon(icon,32,y+24,20,settingsIcon);text(s,title,72,y+12,value?110:174,26,16);text(s,detail,72,y+44,174,24,12,muted);if(value)s.text(value,188,y+14,64,24,12,settingsValue,{align:'right',valign:'center'});if(action)s.hit(12,y,256,88,action,payload);
}
export function portraitSettings(v){
 const m=v._loli,s=new Scene(280,936);s.portrait=true;s.rect(0,0,280,936,settingsBg);s.iconButton('chevron',12,12,'loliPage','desktop');s.iconButton('sliders',236,12,'controlOpen');
 text(s,'设置',20,66,240,48,32);text(s,'按你的习惯，调整每一个细节',22,116,240,24,13,muted);
 const tabs=[['general','通用'],['appearance','外观'],['account','账户'],['device','设备'],['notifications','通知管理']];
 tabs.forEach(([id,t],i)=>{const x=12+(i%2)*132,y=158+Math.floor(i/2)*48;s.button(t,x,y,124,40,'loliSettingsTab',id,m.settingsTab===id);});
 s.group('loli-page','portrait-settings:'+m.settingsTab,()=>{
 if(m.settingsTab==='notifications'&&v._services?.notifications){drawNotificationSettings(s,v._services.notifications,true);
 }else if(m.settingsTab==='general'){
  row(s,'rotate','屏幕方向','切换横屏与竖屏布局',318,'loliOrientation',null,m.orientation==='portrait'?'竖屏':'横屏');
  row(s,'spark','动画效果','页面切换与触摸反馈',408,'loliMotion',null,m.motion?'已开启':'已关闭');
  row(s,'wifi','系统设置','网络、蓝牙、声音与显示',498,'loliSystemOpen','wifi');
  row(s,'key','桌面入口','更改计算器中的解锁口令',678,'loliSecret');
  row(s,'lock','回到计算器','隐藏桌面并清除当前算式',588,'loliLock');
 }else if(m.settingsTab==='appearance'){
  text(s,'明暗主题',20,318,240,30,14,muted);
  Object.entries(APPEARANCES).forEach(([id,title],i)=>s.button(title,12+i*132,354,124,46,'loliAppearance',id,m.appearance===id));
  text(s,'界面字体',20,410,240,30,14,muted);
  s.button('Noto Sans',12,446,124,46,'loliFont','modern',m.font==='modern');s.button('经典字体',144,446,124,46,'loliFont','classic',m.font==='classic');
  text(s,'强调色',20,502,240,30,14,muted);
  [['sage','月光灰'],['sand','暖砂'],['lilac','淡紫']].forEach(([id,t],i)=>{const y=542+i*74;s.rect(12,y,256,64,settingsCard,18);s.rect(28,y+19,26,26,ACCENTS[id],9);text(s,t,72,y+17,144,30);if(id===m.accent)s.icon('check',230,y+23,18,ink);s.hit(12,y,256,64,'loliAccent',id);});
  text(s,'中文清晰度优化已启用',20,678,240,30,13,muted);
 }else if(m.settingsTab==='account'){
  const state=m.member&&m.member.snapshot(),valid=!!m.session&&state&&state.status==='ready'&&Date.now()<state.validUntil;
  row(s,'user',m.session?(m.session.nick||'账户已连接'):'尚未连接账户',!m.session?'连接后可查看会员权益':valid?(state.tier>0?'会员权益已生效':'当前为普通账户'):'会员状态待确认',318,null);
  row(s,'user',m.account&&m.account.busy?'处理中…':m.session?'刷新账户':'登录账户',m.account&&m.account.error||'当前应用独立登录砂糖云',408,'loliAccount');row(s,'refresh','刷新权益','重新确认会员权限',498,'loliRefresh');if(m.session){row(s,'edit','修改昵称','更新砂糖云账户昵称',588,'loliAccountRename');row(s,'lock','退出登录','仅退出当前应用账户',678,'loliAccountLogout');row(s,'shop','会员兑换','砂糖余额兑换，提交前确认扣款',768,'loliPage','membership');}
 }else{
  const sys=m.system||{},storage=sys.storage||{},ram=sys.ram||{};
  row(s,'folder','设备存储',storage.total?(storage.used||'—')+' / '+storage.total:'暂未获取设备信息',318,null);
  row(s,'monitor','运行内存',ram.total?(ram.used||'—')+' / '+ram.total:'暂未获取设备信息',408,null);
  row(s,'refresh','软件更新 · '+(m.updater?m.updater.current:''),m.updater?m.updater.message:'检查更新',498,'loliUpdate');
  row(s,'settings','自动检查与下载','安装前请点击上方更新确认',588,'loliAutoUpdate',null,m.updater&&m.updater.enabled?'已开启':'已关闭');row(s,'folder','导入旧预览版数据','仅导入旧3.0数据，不覆盖新数据',678,'loliImportPreview');
 }
 });
 text(s,'Loli · 让小屏幕，也有好体验',20,862,240,28,12,settingsLine);
 sharedToast(s,v._toast);
 return s;
}

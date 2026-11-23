import {Scene} from '../../components/scene';
import {themeColor} from '../../components/theme';

const systemInk = themeColor('#f0f0f4', '#242832');
const systemHint = themeColor('#a0a3b1', '#626978');
const systemBg = themeColor('#101114', '#f4f5f8');
const systemBadge = themeColor('#323440', '#e6eaf1');
const systemCard = themeColor('#1d1e24', '#ffffff');
const systemDanger = themeColor('#e8afa4', '#913d37');
const systemLine = themeColor('#34353e', '#dce0e8');

const ink=systemInk,muted=systemHint;
export function systemSettingsScene(v){
 const m=v._loli,c=v._systemSettings,portrait=m.orientation==='portrait',w=portrait?280:936,h=portrait?936:280,s=new Scene(w,h);s.portrait=portrait;s.rect(0,0,w,h,systemBg);
 const text=(t,x,y,width,size=14,color=ink)=>s.text(String(t||''),x,y,width,28,size,color,{valign:'center'});
 s.iconButton('chevron',12,10,'loliPage','settings');text('系统设置',58,12,w-120,20);s.iconButton('refresh',w-52,10,'loliSystemRefresh');
 const tabs=[['wifi','网络'],['bluetooth','蓝牙'],['sound','声音'],['display','显示']];
 tabs.forEach(([id,title],i)=>s.button(title,12+i*(w-24)/4,portrait?66:54,(w-32)/4,36,'loliSystemTab',id,c.tab===id));
 const top=portrait?124:100,rh=portrait?76:48,limit=portrait?8:3;
 const row=(title,detail,i,action,payload,active=false)=>{const y=top+i*rh;s.rect(12,y,w-24,rh-8,active?systemBadge:systemCard,14);s.text(String(title||''),26,y+(portrait?6:0),w-52,24,16,ink,{valign:'center'});s.text(String(detail||''),26,y+(portrait?34:22),w-52,18,12,muted,{valign:'center'});if(action)s.hit(12,y,w-24,rh-8,action,payload);};
 if(c.tab==='wifi'){
  const connected=c.status.wpa_state==='COMPLETED';row(connected?c.status.ssid:'无线网络',connected?'已连接 · '+(c.status.ip_address||'正在获取地址'):'未连接',0,connected?'loliWifiMenu':null);
  if(c.selected){s.button('断开连接',12,top+rh,(w-36)/2,40,'loliWifiManage','disconnect');s.button('忘记网络',24+(w-36)/2,top+rh,(w-36)/2,40,'loliWifiManage','forget');}
  const list=c.networks,offset=c.offset||0;(c.selected?[]:list.slice(offset,offset+limit-1)).forEach((n,i)=>row(n.ssid,(n.ssid===c.status.ssid?'已连接 · ':'')+(n.signal>=-55?'信号强':n.signal>=-75?'信号良好':'信号弱')+' · '+(/WPA|WEP/.test(n.flags)?'加密':'开放网络'),i+1,'loliWifiConnect',n,n.ssid===c.status.ssid));
  if(!list.length)row('扫描附近网络','点击下方扫描按钮',1);
 }else if(c.tab==='bluetooth'){
  row('蓝牙',c.bluetooth.powered?'已开启 · '+(c.bluetooth.name||''):'已关闭',0,'loliBluetoothPower',null,c.bluetooth.powered);
  if(c.selected){row(c.selected.name,c.selected.connected?'已连接':c.selected.paired?'已配对':'未配对',1,'loliBluetoothDeselect');const y=top+2*rh;s.button(c.selected.connected?'断开':'连接',12,y,(w-36)/2,40,'loliBluetoothDevice',c.selected.connected?'disconnect':'connect',true);s.button(c.selected.paired?'取消配对':'配对',24+(w-36)/2,y,(w-36)/2,40,'loliBluetoothDevice',c.selected.paired?'remove':'pair');}
  else{c.devices.slice(c.offset||0,(c.offset||0)+limit-1).forEach((d,i)=>row(d.name,d.address,i+1,'loliBluetoothSelect',d));if(!c.devices.length)row('尚无可用设备','开启耳机配对模式后扫描',1);}
 }else if(c.tab==='sound'){
  row('系统音量',v._systemLevel==null?'尚未获取':Math.round(v._systemLevel*100)+'%',0);const y=top+rh;s.button('降低',12,y,(w-36)/2,44,'loliSystemVolume',-.1);s.button('提高',24+(w-36)/2,y,(w-36)/2,44,'loliSystemVolume',.1,true);text('调节后读取系统音量确认结果',24,y+54,w-48,12,muted);
 }else{
  row('应用亮度',Math.round((m.brightness||1)*100)+'% · 仅调整当前应用',0);s.button('调暗',12,top+rh,(w-36)/2,40,'loliSystemBrightness',-.1);s.button('调亮',24+(w-36)/2,top+rh,(w-36)/2,40,'loliSystemBrightness',.1);row('屏幕方向',portrait?'竖屏':'横屏',2,'loliOrientation');
 }
 const y=h-(portrait?108:36);
 if(c.tab==='wifi'||c.tab==='bluetooth'){
  s.button(c.busy?'请稍候…':'扫描',12,y,portrait?80:120,32,'loliSystemScan');
  const list=c.tab==='wifi'?c.networks:c.devices,pageSize=limit-1;
  if(list.length>pageSize){s.button('上一页',portrait?98:144,y,portrait?80:120,32,'loliSystemPage',-pageSize);s.button('下一页',portrait?184:276,y,portrait?84:120,32,'loliSystemPage',pageSize);}
 }
 if(c.busy||c.error)text(c.error||'正在读取设备…',portrait?24:420,portrait?h-66:h-36,portrait?w-48:w-444,12,c.error?systemDanger:muted);
 if(v._toast){s.rect(12,h-170,w-24,48,systemLine,14);text(v._toast,24,h-160,w-48,13);}
 return s;
}

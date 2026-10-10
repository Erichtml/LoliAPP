// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
const $=id=>document.getElementById(id);
let config=null,busy=false;
let csrf=sessionStorage.getItem('gateway_csrf')||'';
const notice=(message,error=false)=>{$('notice').textContent=message;$('notice').classList.toggle('error',error);};
const element=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
async function api(path,method='GET',body) {
 const response=await fetch('/api/gateway-admin/'+path,{method,credentials:'same-origin',headers:{'content-type':'application/json','x-csrf-token':csrf},body:body===undefined?undefined:JSON.stringify(body)});
 let data;try{data=await response.json();}catch{throw Error('服务器响应无法解析');}
 if(!response.ok||data.ok!==true){if(response.status===401){$('login').hidden=false;$('workspace').hidden=true;}throw Error(data.error?.message||'请求失败');}return data;
}
function render() {
 $('providers').replaceChildren();$('revision').textContent='配置修订 #'+config.revision;$('minimum').textContent=config.latestVersion?'最低版本 '+config.latestVersion:'版本来源暂不可用（不放行客户端）';
 for(const [name,provider]of Object.entries(config.providers)) {
  const card=element('article','card'+(name==='comic'?' disabled-card':'')),heading=element('div','card-heading');heading.append(element('h2','',config.names[name]||name));
  const toggle=element('label','switch'),check=document.createElement('input');check.type='checkbox';check.checked=provider.enabled;check.disabled=name==='comic';check.addEventListener('change',()=>{provider.enabled=check.checked;notice('有未保存修改；保存后才对计算器生效。');});toggle.append(check,document.createTextNode(name==='comic'?'未接入':'启用'));heading.append(toggle);card.append(heading);
  if(name==='comic'){card.append(element('p','hint','暂无兼容上游，本次暂缓，不计作已实现。'));$('providers').append(card);continue;}
  for(const [channel,url]of Object.entries(provider.upstreams)) {
   const label=element('label','',channel==='ws'?'WebSocket 上游':channel==='http'?'业务 API 上游':channel==='api'?'官方 API 上游':channel==='passport'?'扫码登录上游':'弹幕资源上游');
   const input=document.createElement('input');input.type='text';input.value=url;input.autocomplete='off';input.spellcheck=false;input.maxLength=2048;input.addEventListener('input',()=>{provider.upstreams[channel]=input.value.trim();notice('有未保存修改；测试连接不会自动保存。');});label.append(input);card.append(label);
   if(/^http:|^ws:/.test(url))card.append(element('p','hint','注意：该上游使用明文 HTTP/WS；计算器到网关仍使用 HTTPS/WSS。'));
   const row=element('div','probe-row'),button=element('button','secondary','测试地址'),result=element('span','probe-result');button.type='button';button.disabled=channel==='comments';button.addEventListener('click',async()=>{const testedUrl=input.value.trim();button.disabled=true;result.textContent='检查中…';try{const {probe}=await api('probe','POST',{provider:name,channel,baseUrl:testedUrl});if(input.value.trim()!==testedUrl){result.textContent='地址已改变，请重新测试';return;}result.textContent=probe.kind==='websocket'?(probe.transportOk?'握手通过（业务未验证）':'握手未通过'):probe.businessOk===true?'只读样例响应通过':`HTTP ${probe.httpStatus}（完整业务未验证）`;if(probe.note)result.title=probe.note;}catch(error){result.textContent=input.value.trim()===testedUrl?error.message:'地址已改变，请重新测试';}finally{button.disabled=false;}});row.append(button,result);card.append(row);
  }
  $('providers').append(card);
 }
}
async function refresh(){config=await api('config');render();$('workspace').hidden=false;$('login').hidden=true;}
async function action(fn){if(busy)return;busy=true;const inputs=Array.from(document.querySelectorAll('#providers input'));const states=inputs.map(input=>input.disabled);inputs.forEach(input=>{input.disabled=true;});for(const id of ['save','rollback','refresh'])$(id).disabled=true;try{await fn();}catch(error){notice(error.message,true);}finally{inputs.forEach((input,index)=>{input.disabled=states[index];});busy=false;for(const id of ['save','rollback','refresh'])$(id).disabled=false;}}
$('login').addEventListener('submit',event=>{event.preventDefault();action(async()=>{const input={username:$('username').value,password:$('password').value};try{const data=await api('login','POST',input);csrf=data.csrfToken;sessionStorage.setItem('gateway_csrf',csrf);await refresh();notice('登录成功。');}finally{$('password').value='';}});});
$('save').addEventListener('click',()=>action(async()=>{const result=await api('config','PUT',{revision:config.revision,providers:config.providers});await refresh();notice('修订 #'+result.revision+' 已保存，新请求立即使用新配置。');}));
$('rollback').addEventListener('click',()=>action(async()=>{if(!confirm('回滚为上一份配置？新请求将切换回旧上游，已有连接不中断。'))return;const result=await api('rollback','POST',{revision:config.revision});await refresh();notice('已回滚并保存为修订 #'+result.revision+'。');}));
$('refresh').addEventListener('click',()=>action(async()=>{await refresh();notice('已读取服务器最新配置。未保存的输入已被替换。');}));
$('logout').addEventListener('click',()=>action(async()=>{await api('logout','POST',{});csrf='';sessionStorage.removeItem('gateway_csrf');$('workspace').hidden=true;$('login').hidden=false;notice('已退出。');}));
if(csrf)action(async()=>{await refresh();});

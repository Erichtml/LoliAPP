// Copyable consumer SDK. It needs only the caller's HTTP module and cross-app navTo.
// Supply a fresh unpredictable requestId; never log input, result or the full request URL.
const BASE='http://127.0.0.1:18090';
function apiError(code){const error=new Error('跨应用键盘：'+code);error.code=code;return error;}
function resultOf(value,time,file=false){
 if(!value || typeof value.value!=='string' || value.value.length>4096 || typeof value.cancelled!=='boolean' || !Number.isFinite(value.ts))return null;
 if(file && (!Number.isFinite(value.expires) || value.expires<=time))return null;
 return {value:value.cancelled?'':value.value,cancelled:value.cancelled,ts:value.ts};
}
export async function requestExternalKeyboard({fetchModule,navTo,requestId,text='',placeholder='',inputMode='text',
 appid='8001687764241342',caller='',readFallback,timeoutMs=300000,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
 if((requestId!==undefined && (typeof requestId!=='string' || !/^[A-Za-z0-9_-]{1,64}$/.test(requestId))) || typeof text!=='string' || text.length>4096 || typeof placeholder!=='string' || placeholder.length>256 || !/^[0-9]{16}$/.test(appid))throw apiError('invalid_request');
 if(typeof caller!=='string' || caller.length>128 || (caller && !/^falcon:\/\/[0-9]{16}\/[A-Za-z0-9_/-]+$/.test(caller)))throw apiError('invalid_request');
 if(!['text','chinese','english','number','password','cn','en','numeric','tel','url','email'].includes(inputMode))throw apiError('invalid_request');
 if(!fetchModule || typeof fetchModule.fetch!=='function')throw apiError('http_unavailable');
 const fetch=fetchModule.fetch.bind(fetchModule),until=now()+Math.max(1000,Math.min(300000,Number(timeoutMs)||300000));
 async function get(path,timeout){
   const response=await fetch(BASE+path,{method:'GET',timeout});
   let payload;
   if(response && typeof response.json==='function')payload=await response.json();
   else {const raw=response && (typeof response.text==='function'?await response.text():response.data || response.body || response.text);payload=typeof raw==='object'?raw:JSON.parse(raw || '{}');}
   return {status:Number(response && response.status || 200),payload};
 }
 let discovered=false;
 try {const ping=await get('/ping',2);discovered=ping.status===200 && ping.payload && ping.payload.ok===1 && ping.payload.appid===appid;}catch(_){}
 if(requestId===undefined) {
   if(!discovered) {
     if(typeof navTo!=='function')throw apiError('keyboard_not_running');
     try {navTo('falcon://'+appid+'/index',{from:'external_keyboard'});}catch(_){throw apiError('launch_failed');}
     while(now()<until && !discovered){
       await sleep(400);try{const ping=await get('/ping',2);discovered=ping.status===200 && ping.payload && ping.payload.ok===1 && ping.payload.appid===appid;}catch(_){}
     }
   }
   if(!discovered)throw apiError('keyboard_not_running');
   let allocated;try{allocated=await get('/request-id',2);}catch(_){throw apiError('secure_random_unavailable');}
   if(allocated.status!==200 || !allocated.payload || allocated.payload.appid!==appid || !/^kb_[0-9a-f]{32}$/.test(allocated.payload.requestId || ''))throw apiError('secure_random_unavailable');
   requestId=allocated.payload.requestId;
 }
 const path='/kb?kbReq='+encodeURIComponent(requestId)+'&data='+encodeURIComponent(text)+'&placeholder='+encodeURIComponent(placeholder)+'&inputMode='+encodeURIComponent(inputMode)+'&caller='+encodeURIComponent(caller);
 if(discovered){
   while(now()<until){
     let response;try{response=await get(path,Math.max(1,Math.min(70,Math.ceil((until-now())/1000))));}catch(_){await sleep(400);continue;}
     if(response.status===200){const value=resultOf(response.payload,now());if(!value)throw apiError('invalid_response');return value;}
     const code=response.payload && response.payload.error;
     if(response.status===504 && code==='hold_timeout'){await sleep(100);continue;}
     if([502,503].includes(response.status)){await sleep(400);continue;}
     throw apiError(typeof code==='string' && /^[a-z_]{1,64}$/.test(code)?code:'request_failed');
   }
   throw apiError('input_timeout');
 }
 if(typeof navTo!=='function')throw apiError('keyboard_not_running');
 try {navTo('falcon://'+appid+'/tools_keyboard',{kbReq:requestId,data:text,placeholder,inputMode,kbCaller:caller});}catch(_){throw apiError('launch_failed');}
 while(now()<until){
   try {
     const ping=await get('/ping',2);
     if(ping.status===200 && ping.payload && ping.payload.ok===1 && ping.payload.appid===appid) {
       const response=await get('/result?kbReq='+encodeURIComponent(requestId),2);if(response.status===200){const value=resultOf(response.payload,now());if(value)return value;}
     }
   }catch(_){}
   if(inputMode!=='password' && typeof readFallback==='function'){
     try {let raw=await readFallback(requestId);if(typeof raw==='string')raw=JSON.parse(raw);const value=resultOf(raw,now(),true);if(value)return value;}catch(_){}
   }
   await sleep(400);
 }
 throw apiError(inputMode==='password'?'password_requires_native_http':'input_timeout');
}

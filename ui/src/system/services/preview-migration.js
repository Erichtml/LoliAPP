// Explicit import of 3.0-owned keys only. Never import the original app's account.
export async function importPreviewData(source,target,yieldTask=()=>Promise.resolve()){
 const marker='preview_data_import_v1';if(target.read(marker))return {already:true,count:0};
 let keys=typeof source.keys==='function'?await source.keys():typeof source.list==='function'?await source.list():null;if(typeof keys==='string')keys=JSON.parse(keys);if(!Array.isArray(keys))throw Error('旧预览版数据列表不可用');
 const allowed=keys.filter(k=>typeof k==='string'&&/^framelab_qq_[a-zA-Z0-9_.-]+$/.test(k)&&!/(sys_login_session|native_account_session_v1|kb_api_info)$/.test(k));let count=0;
 for(let i=0;i<allowed.length;i++){
  const key=allowed[i];if(target.read(key)!=null)continue;let value=await source.read(key);if(typeof value==='string'){try{value=JSON.parse(value);}catch(e){}}
  if(value==null)continue;const ok=target.write(key,value);if(ok===false)throw Error('预览版数据导入失败');count++;if(i%8===7)await yieldTask();
 }
 if(target.flush)target.flush();target.write(marker,{count,at:Date.now()});if(target.flush)target.flush();return {already:false,count};
}

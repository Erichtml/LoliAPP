import {SystemSettings,shellQuote} from '../../compat/x7/system-settings';
export async function addAIImage(p,path,changed){
 path=String(path||'').replace(/^file:\/\//,'');
 if(!/^(\/userdisk\/|\/tmp\/)/.test(path)||/[\x00-\x1f]/.test(path))throw Error('图片路径不可用');
 const ext=path.split('.').pop().toLowerCase(),mime={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'}[ext];
 if(!mime)throw Error('请选择 PNG、JPEG 或 WebP 图片');if((p.pendingImages||[]).length>=3)throw Error('图片最多 3 张');
 if(p._labImageBusy)return;p._labImageBusy=true;
 const runner=p._imageReader||(p._imageReader=new SystemSettings(p.shell,()=>{}));
 try{const file=shellQuote(path);const data=(await runner.run('size=$(wc -c < '+file+'); [ "$size" -gt 0 ] && [ "$size" -le 4194304 ] && base64 -w 0 '+file,8)).trim();if(!data||!/^[A-Za-z0-9+/=]+$/.test(data))throw Error('图片读取失败');p.pendingImages=p.pendingImages.concat(['data:'+mime+';base64,'+data]);changed();}finally{p._labImageBusy=false;}
}

// A small options adapter: business state is retained, original DOM/mounted loops are not.
// Root writes notify the single Canvas scheduler. No deep proxy of native handles.
export function createController(options,overrides,changed){
 const chain=[];const visit=o=>{for(const m of o.mixins||[])visit(m);chain.push(o);};visit(options);
 const raw={$refs:{},$page:{loadOptions:{}},$nextTick:fn=>Promise.resolve().then(fn),$set:(o,k,v)=>{o[k]=v;changed();}};
 const watchers={};let ready=false,dead=false,depth=0;
 const state=new Proxy(raw,{set(target,key,value){const old=target[key];target[key]=value;if(ready&&!dead&&old!==value&&!String(key).startsWith('_')){if(depth<8){depth++;try{for(const w of watchers[key]||[])w.call(state,value,old);}finally{depth--;}}if(key==='messages')target._msgRevision=(target._msgRevision||0)+1;changed();}return true;}});
 for(const o of chain){if(o.data)Object.assign(raw,o.data.call(state));for(const [k,f] of Object.entries(o.methods||{}))raw[k]=f.bind(state);for(const [k,f] of Object.entries(o.computed||{}))Object.defineProperty(raw,k,{configurable:true,get:()=>typeof f==='function'?f.call(state):f.get.call(state)});for(const [k,w] of Object.entries(o.watch||{})){const f=typeof w==='function'?w:w&&w.handler;if(typeof f==='function')(watchers[k]||(watchers[k]=[])).push(f);}}
 Object.assign(raw,overrides);for(const k of Object.keys(overrides))if(typeof overrides[k]==='function')raw[k]=overrides[k].bind(state);
 raw.$destroy=()=>{if(dead)return;for(const o of chain.slice().reverse())if(o.beforeDestroy)try{o.beforeDestroy.call(state);}catch(e){}dead=true;};ready=true;return state;
}

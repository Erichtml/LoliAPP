// Apply the policy to every native page owned by this app, not system-wide.
export function configureHostPage(page){
 const native=page&&page.$npage;if(!native)return false;
 let configured=true;
 for(const method of ['setSupportBack','setSupportTopPanel']){
  try{if(typeof native[method]==='function')native[method](false);else configured=false;}catch(e){configured=false;}
 }
 return configured;
}

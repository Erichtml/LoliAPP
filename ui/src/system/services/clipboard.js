// Shared by message actions and our keyboard. No dependency on another app.
export class LocalClipboard {
 constructor(db){this.db=db;}
 read(){try{const value=this.db.read('native_keyboard_clipboard');return Array.isArray(value)?value.filter(x=>typeof x==='string').slice(0,30):[];}catch(e){return [];}}
 write(value){
  const text=String(value==null?'':value);if(!text||text.length>65536)return false;
  try{const history=[text,...this.read().filter(x=>x!==text)].slice(0,30);const result=this.db.write('native_keyboard_clipboard',history);if(result===false||result&&result.ok===false)return false;return this.read()[0]===text;}catch(e){return false;}
 }
}

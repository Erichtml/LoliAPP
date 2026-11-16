import { readFile } from 'node:fs/promises';
export async function resolve(specifier,context,next){
 if(specifier.startsWith('.')&&!/\.[a-z]+$/.test(specifier))return next(specifier+'.js',context);
 return next(specifier,context);
}
export async function load(url,context,next){
 if(url.startsWith('file:')&&url.includes('/LoliFrameLab/ui/src/'))return {format:'module',source:await readFile(new URL(url),'utf8'),shortCircuit:true};
 return next(url,context);
}

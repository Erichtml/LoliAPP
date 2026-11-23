import {notesApp} from './notes/index';

const entries=[
 {id:'qq',workspace:'qq',name:'笔上 QQ',icon:'chat',local:true,desc:'框架内运行'},
 {id:'files',workspace:'shell',name:'文件管理',icon:'folder',local:true,desc:'浏览本机文件'},
 {id:'calculator',workspace:'shell',name:'计算器',icon:'calculator',local:true,desc:'科学计算'},
 {id:'settings',workspace:'shell',name:'设置',icon:'settings',local:true},
 notesApp,
 {id:'chaty',workspace:'port',name:'Chaty',icon:'chat',route:'apps_chaty'},
 {id:'shop',workspace:'port',name:'应用商店',icon:'shop',route:'apps_shop'},
 {id:'camera',workspace:'capture',legacyPort:true,name:'拍照',icon:'camera',route:'tools_camera'},
 {id:'gallery',workspace:'shell',legacyPort:true,name:'相册',icon:'image',local:true},
 {id:'timetable',workspace:'port',name:'课程表',icon:'calendar',route:'apps_timetable'},
 {id:'tools',workspace:'port',name:'工具箱',icon:'grid',route:'apps_tools'},
 {id:'rccws',workspace:'port',name:'CC 远程',icon:'monitor',local:true},
 {id:'assis',workspace:'port',name:'笔上 Ai',icon:'spark',local:true},
 {id:'bilibili',workspace:'port',name:'哔哩',icon:'video',route:'apps_bilis',tier:'lite'},
 {id:'music',workspace:'port',name:'音乐',icon:'music',route:'apps_music',tier:'plus'},
 {id:'novel',workspace:'port',name:'小说',icon:'book',route:'apps_novel',tier:'pro'}
];
export const appAliases={qq:'qq binshangqq',files:'file wenjianguanli wjgl',calculator:'calc jisuanqi jsq',settings:'settings shezhi sz',notes:'notes beiwanglu bwl',shop:'store yingyongshangdian yysd',camera:'photo paizhao pz',gallery:'gallery xiangce xc',timetable:'calendar kechengbiao kcb',tools:'tools gongjuxiang gjx',rccws:'cc remote yuancheng yc',assis:'ai bishangai',bilibili:'bili b站 bilibili',music:'music yinyue yy',novel:'novel xiaoshuo xs',loliapp:'loli luoli'};

export const builtinApps=Object.freeze(entries.map(app=>Object.freeze({...app,aliases:appAliases[app.id]||''})));

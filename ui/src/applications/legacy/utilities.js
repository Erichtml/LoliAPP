import {Scene} from '../../components/scene';
import {UI} from '../../components/chrome';
import {toast} from '../../components/feedback';
const A=(method,...args)=>({method,args});
const text=(s,t,x,y,w,h=26,size=14,color=UI.ink)=>s.text(t||'',x,y,w,h,size,color,{valign:'center'});
export function utilityScene(v,id,p){
 const portrait=!!(v._loli&&v._loli.orientation==='portrait'),s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;
 s.rect(0,0,s.w,s.h,UI.background);s.iconButton('chevron',12,8,'portAction',A('mobileHome'));
 text(s,{tools:'工具箱',camera:'相机',gallery:'相册',timetable:'课程表'}[id],56,10,s.w-112,32,20);
 s.rect(16,51,s.w-32,1,UI.line);
 if(id==='timetable'){
  const data=p.data||{days:5,periods:[],grid:[]},days=Math.max(1,Math.min(7,data.days||5)),day=Math.max(0,Math.min(days-1,p._utilityDay||0));
  p._utilityDay=day;
  const tabW=(s.w-32)/days;
  for(let d=0;d<days;d++){const x=16+d*tabW;s.button(['一','二','三','四','五','六','日'][d],x,60,tabW-4,36,'portAction',A('utilityDay',d),day===d);}
  const top=108,bottom=s.h-68,rowH=72,body=bottom-top;
  p._labMax=Math.max(0,data.periods.length*rowH-body);p._labOffset=Math.max(0,Math.min(p._labMax,p._labOffset||0));
  s.withClip([16,top,s.w-32,body],()=>{const first=Math.floor(p._labOffset/rowH);for(let i=first;i<Math.min(data.periods.length,first+Math.ceil(body/rowH)+1);i++){
   const y=top+i*rowH-p._labOffset;s.rect(16,y,s.w-32,64,UI.surface,14);
   text(s,'第'+(i+1)+'节',28,y+10,64,42,13,UI.muted);s.hit(16,y,80,64,'portAction',A('editPeriodTime',i));
   text(s,data.grid[i]&&data.grid[i][day]||'添加课程',100,y+10,s.w-128,42,16);s.hit(96,y,s.w-112,64,'portAction',A('editCell',i,day));
  }});
  if(!data.periods.length)text(s,'还没有课程，先添加节次',24,top+24,s.w-48,40,14,UI.muted);
  s.button('增加节次',16,s.h-58,(s.w-40)/2,40,'portAction',A('addPeriod'));
  s.button('识别课表',24+(s.w-40)/2,s.h-58,(s.w-40)/2,40,'portAction',A('pickImages'));
  if(p._labPanel==='ai'){
   s.rect(0,0,s.w,s.h,UI.background);s.blockInput();s.iconButton('chevron',12,8,'portAction',A('panel',''));text(s,'识别课程表',56,10,s.w-72,32,20);
   text(s,p.aiStatus||'选择图片后开始识别',20,66,s.w-40,56,14,UI.muted);
   s.button(p.aiBusy?'识别中…':'开始识别',20,134,s.w-40,44,'portAction',A('runAiRecognize'),true);
   if(p.aiResult)s.button('应用识别结果',20,190,s.w-40,44,'portAction',A('applyAiResult'));
  }
 }else{
  const entries=id==='tools'?[['camera','拍照','camera'],['gallery','相册','image'],['files','文件管理','folder'],['calculator','计算器','calculator'],['notes','备忘录','note'],['timetable','课程表','calendar']]:[[id,id==='camera'?'拍摄照片':'选择照片',id==='camera'?'camera':'image']];
  const cols=entries.length===1?1:portrait?2:3,gap=12,cw=(s.w-32-gap*(cols-1))/cols,rh=portrait?112:88;
  entries.forEach(([key,title,glyph],i)=>{const x=16+(i%cols)*(cw+gap),y=68+Math.floor(i/cols)*(rh+12);s.rect(x,y,cw,rh,UI.surface,16);s.icon(glyph,x+16,y+16,24,UI.ink);text(s,title,x+16,y+rh-38,cw-32,26,15);s.hit(x,y,cw,rh,['camera','gallery'].includes(key)?'portAction':'loliApp',['camera','gallery'].includes(key)?A('tool',key):{id:key,local:true});});
  if(p._labResult&&id!=='tools'){const path=typeof p._labResult==='string'?p._labResult:p._labResult.path;if(path)s.image(path,16,portrait?208:168,s.w-32,s.h-(portrait?232:188),14);}
 }
 toast(s,v._toast);return s;
}

#!/usr/bin/env python3
import json,pathlib,struct,subprocess,sys
root=pathlib.Path(__file__).resolve().parent.parent
p=subprocess.Popen([str(root/'build/loli-frame-lab'),'--canvas','--assets',str(root/'assets'),'--width','936','--height','280'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
def read(n):
 out=bytearray()
 while len(out)<n:
  part=p.stdout.read(n-len(out));assert part,'Renderer terminated unexpectedly';out.extend(part)
 return bytes(out)
def frame(scene):
 payload=json.dumps(scene,ensure_ascii=False).encode();p.stdin.write(struct.pack('5i',-1,-1,0,0,len(payload))+payload);p.stdin.flush();assert read(4)==b'\0'*4;return read(936*280*4)
base=[{'kind':'rect','x':0,'y':0,'w':936,'h':280,'color':'#15171b'}]
a=frame(base)
b=frame(base+[{'kind':'text','text':'中文测试 English','x':20,'y':20,'w':300,'h':60,'size':24,'color':'#ffffff','clip':[20,20,120,60]}])
assert a!=b,'Unicode text did not render'
for y in range(280):
 for x in range(936):
  if not(20<=x<140 and 20<=y<80):
   i=(y*936+x)*4;assert a[i:i+4]==b[i:i+4],'Clip escaped its bounds'
assert all(x==255 for x in b[3::4])
# A cached label must still obey new clips and positions.
c=frame(base+[{'kind':'text','text':'中文测试 English','x':40,'y':20,'w':300,'h':60,'size':24,'color':'#ffffff','clip':[40,20,60,60]}])
assert c!=b
for y in range(280):
 for x in range(936):
  if not(40<=x<100 and 20<=y<80):
   i=(y*936+x)*4;assert a[i:i+4]==c[i:i+4], 'Cached text escaped clip'
# Rounded thumbnails keep their corners transparent and reuse the scaled cache.
try:
 from PIL import Image
 import tempfile
 imageRoot=pathlib.Path('/userdisk/loli-frame-lab');imageRoot.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(dir=imageRoot) as directory:
  path=pathlib.Path(directory)/'red.png';Image.new('RGB',(120,120),(240,30,30)).save(path)
  image=frame(base+[dict(kind='image',path=str(path),x=320,y=100,w=32,h=32,radius=12)])
  assert image[(116*936+336)*4]>200
  assert image[(100*936+320)*4:(100*936+320)*4+4]==a[(100*936+320)*4:(100*936+320)*4+4]
  imageCmd=dict(kind='image',path=str(path),x=320,y=100,w=32,h=32,radius=12)
  assert frame(base+[dict(imageCmd,opacity=0)])==a
  assert frame(base+[dict(imageCmd,opacity=.5)]) not in (a,image)
  assert frame(base+[imageCmd])==image
except ImportError:
 pass
# Glass blurs the actual content beneath it; it does not change outside pixels.
stripes=base+[dict(kind='rect',x=x,y=100,w=2,h=80,color='#ffffff' if x%4==0 else '#000000') for x in range(100,260,2)]
before=frame(stripes)
after=frame(stripes+[dict(kind='glass',x=110,y=110,w=140,h=60,radius=10,color='#00000000')])
assert before!=after
samples=[after[(140*936+x)*4] for x in range(130,230)]
assert max(samples)-min(samples)<100, 'Backdrop was not blurred'
assert before[:100*936*4]==after[:100*936*4], 'Glass changed pixels outside its region'
# Liquid edge refraction alters the backdrop only within its own bounds.
prism=base+[dict(kind='rect',x=110,y=110,w=50,h=60,color='#dd3333'),dict(kind='rect',x=160,y=110,w=90,h=60,color='#3388ee')]
flat=frame(prism+[dict(kind='glass',x=110,y=110,w=140,h=60,radius=10,color='#00000000')])
lens=frame(prism+[dict(kind='glass',x=110,y=110,w=140,h=60,radius=10,color='#00000000',refraction=5)])
assert lens!=flat, 'Glass edge refraction did not affect sampling'
assert lens[:100*936*4]==flat[:100*936*4]
# Original app icons are loaded from the packaged asset root, never traversal.
assert frame(base+[dict(kind='image',path='asset://desktop/qq2.png',x=20,y=20,w=48,h=48,radius=12)])!=a
assert frame(base+[dict(kind='image',path='asset://../desktop/qq2.png',x=20,y=20,w=48,h=48)])==a
# Alpha changes reuse textures, recover full opacity, and preserve rounded corners.
for kind,props in [('rect',{'color':'#ffffff','radius':12}),('text',{'color':'#ffffff','text':'Aa中文','size':18}),('svg',{'data':'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="white"/></svg>'}),('glass',{'color':'#ffffff','radius':12})]:
 cmd=dict(kind=kind,x=400,y=100,w=80,h=40,**props)
 full=frame(base+[cmd]);half=frame(base+[dict(cmd,opacity=.5)]);zero=frame(base+[dict(cmd,opacity=0)])
 assert zero==a,kind+' opacity zero changed background'
 assert half!=full and half!=a,kind+' opacity did not blend'
 assert frame(base+[cmd])==full,kind+' cached alpha was not reset'
 if kind=='rect':assert full[(100*936+400)*4:(100*936+400)*4+4]==a[(100*936+400)*4:(100*936+400)*4+4], 'Rounded rectangle lost its corners'
# Font weight is a cache key; medium stems gain coverage without losing regular glyphs.
# The downloaded modern UI font is a static instance. Exercise synthetic
# emboldening with the classic face, which actually supports that path.
label=dict(kind='text',x=400,y=100,w=300,h=48,size=18,text='()!? x²Aa',color='#ffffff',font='classic')
regular=frame(base+[dict(label,weight=400)])
medium=frame(base+[dict(label,weight=500)])
assert sum(medium[0::4])>sum(regular[0::4]), 'Medium weight did not strengthen strokes'
assert frame(base+[dict(label,weight=400)])==regular, 'Text weight polluted the regular cache'
modern=frame(base+[dict(label,text='0ag中',font='modern')]);classic=frame(base+[dict(label,text='0ag中',font='classic')])
assert modern!=classic, 'The modern font was not loaded'
assert frame(base+[dict(label,text='0ag中',font='modern')])==modern, 'Font family polluted glyph/texture caches'
fixed=dict(label,x=20,y=20,w=90,h=30,text='() +8')
assert frame(base+[fixed])==frame(base+[dict(fixed,w=90.2)]), 'Fractional container width rescaled the glyph strokes'
# Dense Chinese gets a 14px floor in both font families; Latin-only labels
# retain their requested size. Explicit line height isolates the glyphs.
small=dict(kind='text',x=20,y=20,w=400,h=36,size=12,lineHeight=22,text='中文设置 Aa',font='modern',color='#ffffff')
small_frame=frame(base+[small])
assert small_frame==frame(base+[dict(small,size=14)]), 'Modern CJK minimum size was not applied'
latin=dict(small,text='English Aa 123')
assert frame(base+[latin])!=frame(base+[dict(latin,size=14)]), 'Latin-only text was unnecessarily enlarged'
classic=dict(small,font='classic')
assert frame(base+[classic])==frame(base+[dict(classic,size=14)]), 'Classic CJK did not receive its minimum readable size'
assert frame(base+[small])==small_frame, 'Other font families and sizes polluted the hinted CJK cache'
if len(sys.argv)>1:
 data=frame(json.loads(pathlib.Path(sys.argv[1]).read_text()))
 from PIL import Image
 Image.frombytes('RGBA',(936,280),data).save('/tmp/lfl-qq-preview.png')
p.stdin.close();assert p.wait(timeout=3)==0
print('PASS Unicode, cached-text clipping, true backdrop blur, opacity and clean shutdown')

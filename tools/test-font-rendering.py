"""Native raster regression and visual specimen; no network or device required."""
import os,json,struct,subprocess
from pathlib import Path
from PIL import Image, ImageChops, ImageOps
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'out/font-review';OUT.mkdir(parents=True,exist_ok=True)
def render(scene,w,h,portrait=False,*,gpu=True):
 data=json.dumps(scene,ensure_ascii=False).encode();packet=struct.pack('5i',-2 if portrait else -1,-1,0,0,len(data))+data
 env={**os.environ,'SDL_VIDEODRIVER':'dummy','LOLI_GPU':'1' if gpu else '0'}
 if gpu:env['LOLI_GPU_TEST']='1'
 else:env.pop('LOLI_GPU_TEST',None)
 p=subprocess.run([str(ROOT/'build/loli-frame-lab'),'--assets',str(ROOT/'assets'),'--canvas','--width',str(w),'--height',str(h)],input=packet*2,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,timeout=30)
 stride=4+w*h*4;assert p.returncode==0 and len(p.stdout)==stride*2,p.stderr.decode()
 assert p.stdout[:stride]==p.stdout[stride:],'Cached text changed raster output'
 assert (b'GPU full scene active' in p.stderr)==gpu,p.stderr.decode()
 im=Image.frombytes('RGBA',(w,h),p.stdout[4:stride])
 return im.transpose(Image.Transpose.ROTATE_270) if portrait else im
for w,h in [(936,280),(966,260)]:
 for portrait in [False,True]:
  W,H=(h,w) if portrait else (w,h);scene=[]
  for col,bg,fg in [(0,'#15171b','#eeeeee'),(1,'#f5f5f5','#202124')]:
   x=col*W/2;scene.append(dict(kind='rect',x=x,y=0,w=W/2,h=H,color=bg))
   for i,size in enumerate([10,12,13.5,14,16,20,24,32]):
    y=12+i*(H-24)/8
    scene.append(dict(kind='text',text='中文永国器 Aa 0123',x=x+8,y=y,w=W/2-16,h=(H-24)/8,size=size,color=fg,font='modern',valign='center'))
  im=render(scene,w,h,portrait)
  cpu=render(scene,w,h,portrait,gpu=False)
  diff=ImageChops.difference(im.convert('RGB'),cpu.convert('RGB'))
  assert max(high for _,high in diff.getextrema())<=3,(w,h,portrait,diff.getextrema())
  im.save(OUT/f'{w}x{h}-{"portrait" if portrait else "landscape"}.png')
# A 12px Chinese request must remain smaller than 14px (no hidden size floor).
for size in [12,14]:
 scene=[dict(kind='rect',x=0,y=0,w=936,h=280,color='#000000'),dict(kind='text',text='国国国国',x=0,y=0,w=900,h=100,size=size,color='#ffffff')]
 im=render(scene,936,280);box=im.convert('RGB').getbbox();assert box
 if size==12:small=box
 else:assert box[2]>small[2] and box[3]>=small[3],(small,box)
# Tiny CJK must keep the same stroke coverage when layout moves a quarter pixel.
# Compare visible ink independently of its integer position and texture bounds.
for size in [10,12,13.5,14]:
 for char in ['国','目','田','器']:
  masks=[]
  for x in [20,20.25,20.5,20.75]:
   im=render([dict(kind='text',text=char,x=x,y=20,w=100,h=40,size=size,color='#ffffff',font='modern')],936,280)
   alpha=im.getchannel('A');bounds=alpha.getbbox();assert bounds,(size,char)
   masks.append(alpha.crop(bounds))
  assert all(mask.size==masks[0].size and mask.tobytes()==masks[0].tobytes() for mask in masks),(size,char,'phase changed stem coverage')
print('PASS fractional sizes, tiny CJK stroke stability, real small CJK sizes, GPU text cache, both orientations and resolutions')

# Recover visible coverage from complementary ink and opaque backgrounds.
# Black/white endpoints keep the measurement independent of framebuffer alpha.
for size, font, sample, corrected in [(11.125,'modern','器国蓝',True),(14,'modern','器国蓝',True),
                                     (16,'modern','器国蓝',False),(12,'classic','器国蓝',False),
                                     (12,'modern','Aa12',False)]:
 scene=[dict(kind='rect',x=20,y=20,w=110,h=40,color='#ffffff'),
        dict(kind='rect',x=140,y=20,w=110,h=40,color='#000000')]
 scene.extend(dict(kind='text',text=sample,x=20+i*120,y=20,w=110,h=40,size=size,color=color,font=font)
              for i,color in enumerate(['#000000','#ffffff']))
 for gpu in [False,True]:
  pixels=render(scene,936,280,gpu=gpu).getchannel('R')
  dark=ImageOps.invert(pixels.crop((20,20,130,60)))
  light=pixels.crop((140,20,250,60))
  assert dark.getbbox() and dark.getbbox()==light.getbbox(),(size,font,gpu,'ink color moved glyphs')
  pairs=list(zip(dark.tobytes(),light.tobytes()))
  if corrected:
   assert any(d>l+2 for d,l in pairs),(size,font,gpu,'small CJK must respond to ink brightness')
   assert all(d>=l-2 for d,l in pairs),(size,font,gpu,'dark ink lost edge coverage')
   assert all((d==0)==(l==0) and (d==255)==(l==255) for d,l in pairs),(size,font,gpu,'empty or fully covered pixels changed')
  else:
   assert all(abs(d-l)<=1 for d,l in pairs),(size,font,gpu,'correction leaked outside small modern CJK')
print('PASS brightness-dependent small CJK coverage on CPU and GLES without changes to glyph bounds, solid strokes or other text')

# Mixed-script runs and separately selectable cells share the same baseline.
for portrait,w,h in [(False,936,280),(True,966,260)]:
 for gpu in [False,True]:
  W,H=(h,w) if portrait else (w,h)
  scene=[dict(kind='rect',x=0,y=0,w=W,h=H,color='#000000')]
  for i,label in enumerate(['a','aH','ag','a国É']):
   scene.append(dict(kind='text',text=label,x=12,y=12+32*i,w=150,h=30,size=20,color='#ffffff',valign='center',fixedBaseline=True))
  im=render(scene,w,h,portrait,gpu=gpu).getchannel('R')
  samples=[im.crop((12,12+i*32,22,42+i*32)).tobytes() for i in range(4)]
  assert any(samples[0]) and all(sample==samples[0] for sample in samples),(portrait,gpu,'input baseline moved with the surrounding glyphs')
print('PASS fixed input baseline on CPU and GLES, across Latin descenders, accents and Chinese characters')

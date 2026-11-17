"""Native raster regression and visual specimen; no network or device required."""
import os,json,struct,subprocess
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'out/font-review';OUT.mkdir(parents=True,exist_ok=True)
def render(scene,w,h,portrait=False):
 data=json.dumps(scene,ensure_ascii=False).encode();packet=struct.pack('5i',-2 if portrait else -1,-1,0,0,len(data))+data
 p=subprocess.run([str(ROOT/'build/loli-frame-lab'),'--assets',str(ROOT/'assets'),'--canvas','--width',str(w),'--height',str(h)],input=packet*2,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env={**os.environ,'SDL_VIDEODRIVER':'dummy','LOLI_GPU_TEST':'1'},timeout=30)
 stride=4+w*h*4;assert p.returncode==0 and len(p.stdout)==stride*2,p.stderr.decode()
 assert p.stdout[:stride]==p.stdout[stride:],'Cached text changed raster output'
 assert b'GPU full scene active' in p.stderr,p.stderr.decode()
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
  im.save(OUT/f'{w}x{h}-{"portrait" if portrait else "landscape"}.png')
# A 12px Chinese request must remain smaller than 14px (no hidden size floor).
for size in [12,14]:
 scene=[dict(kind='rect',x=0,y=0,w=936,h=280,color='#000000'),dict(kind='text',text='国国国国',x=0,y=0,w=900,h=100,size=size,color='#ffffff')]
 im=render(scene,936,280);box=im.convert('RGB').getbbox();assert box
 if size==12:small=box
 else:assert box[2]>small[2] and box[3]>=small[3],(small,box)
print('PASS fractional sizes, real small CJK sizes, GPU text cache, both orientations and resolutions')

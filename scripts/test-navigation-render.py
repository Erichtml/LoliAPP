"""Render real navigation snapshots through CPU and GLES; check fade/corners/resolution/fallback."""
import json,os,pathlib,signal,struct,subprocess
root=pathlib.Path(__file__).resolve().parent.parent

def test(gpu):
 env=dict(os.environ,LOLI_GPU='1' if gpu else '0',LOLI_GPU_TEST='1')
 p=subprocess.Popen([str(root/'build/loli-frame-lab'),'--canvas','--assets',str(root/'assets'),'--width','936','--height','280'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env)
 def read(n):
  out=bytearray()
  while len(out)<n:
   b=p.stdout.read(n-len(out));assert b,'Native renderer stopped';out.extend(b)
  return bytes(out)
 def request(cmd,data,portrait=False):
  b=(json.dumps(data) if isinstance(data,list) else data).encode();p.stdin.write(struct.pack('5i',cmd,-1,-1 if cmd==-3 else 0,0,len(b))+b);p.stdin.flush();assert read(4)==bytes(4)
  return read(936*280*4) if cmd!=-3 else None
 def frame(commands,portrait=False):return request(-2 if portrait else -1,commands)
 def pixel(raw,x,y,portrait=False):
  if portrait:x,y=y,279-x
  offset=(y*936+x)*4;return tuple(raw[offset:offset+4])
 try:
  for portrait in [False,True]:
   w,h=(280,936) if portrait else (936,280)
   bg=[dict(kind='rect',x=0,y=0,w=w,h=h,color='#000000')]
   frame([dict(kind='rect',x=0,y=0,w=w,h=h,color='#ff0000')],portrait);request(-3,'navigation')
   previous=256
   for alpha in [1,.75,.5,.25,.05,0]:
    image=dict(kind='image',path='task://navigation?1',x=20,y=20,w=w-40,h=h-40,radius=20,opacity=alpha)
    raw=frame(bg+[image],portrait)
    actual=pixel(raw,w//2,h//2,portrait)[0]
    assert abs(actual-255*alpha)<=3,(gpu,portrait,alpha,actual)
    assert actual<=previous,'Fade cannot become brighter';previous=actual
    assert pixel(raw,20,20,portrait)[:3]==(0,0,0),'Rounded corner must show background'
   # Navigation uses native-resolution snapshots; fine lines must not get box-downsampled.
   stripes=bg+[dict(kind='rect',x=x,y=0,w=1,h=h,color='#ffffff') for x in range(0,w,2)]
   source=frame(stripes,portrait);request(-3,'navigation')
   restored=frame(bg+[dict(kind='image',path='task://navigation?2',x=0,y=0,w=w,h=h,radius=0,opacity=1)],portrait)
   for x in range(20,80):
    a=pixel(source,x,h//2,portrait)[0];assert a==(255 if x%2==0 else 0),('source stripes',portrait,x,a);b=pixel(restored,x,h//2,portrait)[0];assert abs(a-b)<=2,(gpu,portrait,x,a,b)
  if gpu:
   # Initialize the landscape compositor before killing its helper; orientation
   # changes intentionally recreate renderer-specific textures and clients.
   frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#ff0000')]);request(-3,'navigation')
   frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#000000'),dict(kind='image',path='task://navigation?3',x=20,y=20,w=896,h=240,radius=20,opacity=1)])
   children=pathlib.Path(f'/proc/{p.pid}/task/{p.pid}/children').read_text().split()
   # Orientation reset can briefly leave a defunct previous helper awaiting reap.
   live=[]
   for pid in children:
    try:
     status=pathlib.Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()[0]
    except FileNotFoundError:
     continue
    if status not in ('Z','X'):live.append(pid)
   assert len(live)==1,(children,live)
   os.kill(int(live[0]),signal.SIGKILL)
   frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#ff0000')]);request(-3,'navigation')
   raw=frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#000000'),dict(kind='image',path='task://navigation?3',x=20,y=20,w=896,h=240,radius=20,opacity=.5)])
   assert abs(pixel(raw,200,120)[0]-127)<=3,'Helper failure must draw same frame in CPU fallback'
 finally:
  p.stdin.close();assert p.wait(timeout=5)==0
  logs=p.stderr.read().decode()
  if gpu:assert 'GPU full scene active' in logs and logs.count('GPU scene fallback:')==1,logs
 print('PASS '+('GLES shader + killed-helper fallback' if gpu else 'CPU fallback')+': continuous opacity, rounded mask, portrait/landscape, pixel-sharp native snapshot')

if __name__=='__main__':
 test(False);test(True)

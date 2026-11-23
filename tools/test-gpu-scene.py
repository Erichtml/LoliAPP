"""Real GLES shader/readback regression. Mesa is used only in test mode."""
import json, os, struct, subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def run(frames, gpu=True, w=936,h=280):
    env={**os.environ,'SDL_VIDEODRIVER':'dummy','LOLI_GPU_TEST':'1'}
    if not gpu:env['LOLI_GPU']='off'
    p=subprocess.Popen([str(ROOT/'build/loli-frame-lab'),'--assets',str(ROOT/'assets'),'--canvas','--width',str(w),'--height',str(h)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env)
    payload=b''
    for command,scene in frames:
        data=json.dumps(scene,ensure_ascii=False).encode() if isinstance(scene,list) else scene.encode()
        payload+=struct.pack('5i',command,-1,-1 if command in (-3,-4) else 0,0,len(data))+data
    out,err=p.communicate(payload,timeout=35)
    assert p.returncode==0,err.decode()
    if gpu:assert b'GPU full scene active' in err and b'fallback' not in err,err.decode()
    return out,err

def rect(x,y,w,h,c,r=0,**kw):return dict(kind='rect',x=x,y=y,w=w,h=h,color=c,radius=r,**kw)
def pixel(frame,x,y,w=936):return tuple(frame[(y*w+x)*4:(y*w+x)*4+4])
size=936*280*4
scene=[rect(0,0,936,280,'#000000'),rect(10,10,80,80,'#ff0000',16),rect(110,10,80,80,'#ffffff80'),rect(210,10,80,80,'#00ff00',clip=[230,30,20,20]),dict(kind='text',text='GPU 中文 Aa',x=20,y=110,w=240,h=36,size=22,color='#ffffff'),dict(kind='svg',data='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#00ff00"/></svg>',x=300,y=10,w=32,h=32),dict(kind='glass',x=400,y=10,w=80,h=80,radius=16,color='#303030aa'),dict(kind='videoHole',x=500,y=10,w=80,h=80)]
a,err=run([(-1,scene),(-1,scene)])
assert len(a)==2*(4+size)
f=a[4:4+size];second=a[8+size:]
assert f==second,'Cached texture frame differs from upload frame'
assert pixel(f,50,50)==(255,0,0,255)
assert pixel(f,10,10)==(0,0,0,255),'Rounded corner leaked'
assert abs(pixel(f,130,30)[0]-128)<=1
assert pixel(f,215,15)==(0,0,0,255) and pixel(f,235,35)==(0,255,0,255),'Clip mismatch'
assert pixel(f,315,25)==(0,255,0,255),'SVG texture missing'
assert pixel(f,520,30)[0:3]==(0,0,0),'Video hole RGB must stay black'
# Canvas transport is opaque RGB by contract; direct output preserves alpha.
assert sum(f[(y*936+x)*4] for y in range(110,146) for x in range(20,260))>10000,'Text texture missing'
# Snapshot is captured from the new full-scene output and used as GPU texture.
shot=[rect(0,0,936,280,'#000000'),dict(kind='image',path='task://navigation?r=1',x=100,y=20,w=468,h=140,radius=24,opacity=.5)]
a,_=run([(-1,scene),(-3,'navigation'),(-1,shot)])
assert len(a)==2*(4+size)+4
f=a[-size:];assert pixel(f,125,45)[0]>100 and pixel(f,100,20)==(0,0,0,255),'Snapshot scaling/alpha/radius'
# Orientation changes rebuild all cache/helper state, then restore landscape.
a,_=run([(-1,scene),(-2,[rect(0,0,280,936,'#204060')]),(-1,scene)])
assert len(a)==3*(4+size)
assert a[4:4+size]==a[-size:],'Orientation/cache rebuild changed scene'
a,e=run([(-1,scene)],False);assert b'GPU fallback' in e and len(a)==4+size
print('PASS full-scene GLES rect/clip/alpha/text/SVG/glass/cache/snapshot/orientation/software fallback')
for w,h in [(936,280),(966,260)]:
    fit=[rect(0,0,w,h,'#102030'),rect(w-30,h-30,30,30,'#ff0000')]
    a,_=run([(-1,fit)],True,w,h);f=a[4:]
    assert len(f)==w*h*4 and pixel(f,w-1,h-1,w)==(255,0,0,255)
    assert pixel(f,1,1,w)==(16,32,48,255)
print('PASS full-scene 936x280 and 966x260 exact bounds')
# Local backdrop copies must include the blur halo and refresh after the glass moves.
for w,h in [(936,280),(966,260)]:
    pattern=[rect(0,0,w,h,'#102030')]+[rect(x,0,5,h,'#c09060') for x in range(0,w,11)]
    def glass(x,y,gw,gh,**extra):return dict(kind='glass',x=x,y=y,w=gw,h=gh,radius=0,color='#30303044',refraction=0,**extra)
    reference,_=run([(-1,pattern+[glass(-8,-8,w+16,h+16)])],True,w,h)
    regions=[(0,0,43,37),(w-51,h-39,51,39),(w//2,20,77,61)]
    frames=[(-1,pattern+[glass(x-8,y-8,rw+16,rh+16,clip=[x,y,rw,rh])]) for x,y,rw,rh in regions]
    actual,_=run(frames,True,w,h)
    size=w*h*4
    for i,(x,y,rw,rh) in enumerate(regions):
        frame=actual[i*(size+4)+4:(i+1)*(size+4)]
        for py in range(y,y+rh):
            start=(py*w+x)*4;end=start+rw*4
            assert frame[start:end]==reference[4+start:4+end], 'Local glass copy lost blur halo or retained stale pixels'
print('PASS local glass copy halo, screen edges, clip and moving regions')

# More than the previous 64 SVG entries: repeatedly revisit the visible icon set.
icons=[dict(kind='svg',x=(i%16)*50,y=(i//16)*45,w=24,h=24,data='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#%06x"/></svg>' % (0x202020+i*1297)) for i in range(80)]
frame=[rect(0,0,936,280,'#102030')]+icons
out,_=run([(-1,frame)]*12)
stride=4+936*280*4
assert all(out[i*stride:(i+1)*stride]==out[:stride] for i in range(12)), 'SVG cache churn changed repeated frames'
print('PASS 80 SVG cache entries across repeated frames')

# A full-screen blur changes edge sharpness without tinting flat colored areas.
for w,h in [(936,280),(966,260)]:
    for gpu in [False,True]:
        for portrait in [False,True]:
            sw,sh=(h,w) if portrait else (w,h)
            edge=sw//2
            base=[rect(0,0,sw,sh,'#203040'),rect(edge,0,sw-edge,sh,'#b06020')]
            frames=[(-2 if portrait else -1,base+[dict(kind='blur',x=0,y=0,w=sw,h=sh,strength=s,opacity=1)]) for s in [0,4,10,16]]
            raw,_=run(frames,gpu,w,h)
            size=w*h*4
            def sample(frame,x,y):
                return pixel(frame,y,h-1-x,w) if portrait else pixel(frame,x,y,w)
            previous=-1
            for i in range(len(frames)):
                frame=raw[i*(size+4)+4:(i+1)*(size+4)]
                for y in [0,sh//2,sh-1]:
                    assert sample(frame,1,y)==(32,48,64,255),(w,h,gpu,portrait,i,y)
                    assert sample(frame,sw-2,y)==(176,96,32,255),(w,h,gpu,portrait,i,y)
                variation=sum(abs(sample(frame,x,y)[0]-(32 if x<edge else 176))
                              for x in range(edge-24,edge+24) for y in [0,sh//2,sh-1])
                assert variation>previous,(w,h,gpu,portrait,i,variation,previous)
                previous=variation
print('PASS progressive full-screen blur without tint, on CPU and GLES at both resolutions and orientations')

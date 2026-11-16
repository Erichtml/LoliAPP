#!/usr/bin/env python3
"""Exercise the actual binary Canvas protocol and renderer, without Falcon."""
import pathlib, struct, subprocess, sys
root = pathlib.Path(__file__).resolve().parent.parent
binary = pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else root/'build/loli-frame-lab'
def exact(stream, size):
    parts=[]
    while size:
        b=stream.read(size)
        assert b, 'Renderer closed channel before completing frame'
        parts.append(b);size-=len(b)
    return b''.join(parts)
for w,h in [(800,240),(936,280),(1024,320)]:
    p=subprocess.Popen([str(binary),'--canvas','--assets',str(root/'assets'),'--width',str(w),'--height',str(h)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    def frame(x=-1,y=-1,bgra=0):
        p.stdin.write(struct.pack('5i',x,y,33,bgra,0));p.stdin.flush()
        ended=struct.unpack('I',exact(p.stdout,4))[0]
        return ended,exact(p.stdout,w*h*4)
    ended,rgba=frame();assert ended==0
    assert all(a==255 for a in rgba[3::4]), 'Canvas frame must remain opaque after antialiasing'
    _,bgra=frame(bgra=1)
    assert rgba[0::4]==bgra[2::4] and rgba[2::4]==bgra[0::4] and rgba[1::4]==bgra[1::4]
    _,light=frame(w-16-100-12-50,32)
    assert light!=rgba, 'Theme hit-test did not change the image'
    ended,_=frame(w-66,32);assert ended==1
    p.stdin.close();assert p.wait(timeout=3)==0,p.stderr.read().decode()
    print(f'PASS Canvas frame length, RGBA/BGRA, touch, Exit {w}x{h}')
p=subprocess.Popen([str(binary),'--canvas','--assets',str(root/'assets')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
p.stdin.close();assert p.wait(timeout=3)==0
print('PASS Canvas channel close terminates renderer')

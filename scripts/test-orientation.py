"""Exercise the real native transport across portrait/landscape switches."""
import json, pathlib, struct, subprocess
from PIL import Image
root=pathlib.Path(__file__).resolve().parent.parent
p=subprocess.Popen([str(root/'build/loli-frame-lab'),'--canvas','--assets',str(root/'assets'),'--width','936','--height','280'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
def read(n):
    out=bytearray()
    while len(out)<n:
        chunk=p.stdout.read(n-len(out)); assert chunk, 'Renderer stopped during rotation'
        out.extend(chunk)
    return bytes(out)
def frame(commands,portrait=False):
    b=json.dumps(commands,ensure_ascii=False).encode()
    p.stdin.write(struct.pack('5i',-2 if portrait else -1,-1,0,0,len(b))+b);p.stdin.flush()
    assert read(4)==bytes(4)
    return Image.frombytes('RGBA',(936,280),read(936*280*4))
for i in range(8):
    for portrait in [True,False]:
        w,h=(280,936) if portrait else (936,280)
        im=frame([dict(kind='rect',x=0,y=0,w=w,h=h,color='#101010'),dict(kind='rect',x=0,y=0,w=20,h=30,color='#ff0000')],portrait)
        assert im.getpixel((10,270) if portrait else (10,10))==(255,0,0,255)
        assert im.getpixel((930,10) if portrait else (930,10))==(16,16,16,255)
# Capture the actual framebuffer, then discard the source display list.
frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#ce1122')])
def control(command,key):
    b=key.encode();p.stdin.write(struct.pack('5i',command,-1,0,0,len(b))+b);p.stdin.flush();assert read(4)==bytes(4);read(936*280*4)
control(-3,'snapshot_test')
# ACK-only control must leave the stream aligned for the next normal frame.
def fastControl(command,key):
    b=key.encode();p.stdin.write(struct.pack('5i',command,-1,-1,0,len(b))+b);p.stdin.flush();assert read(4)==bytes(4)
fastControl(-3,'fast_snapshot')
fastControl(-4,'fast_snapshot')
frame([dict(kind='rect',x=0,y=0,w=280,h=936,color='#00ff00')],True)
im=frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#000000'),dict(kind='image',path='task://snapshot_test?1',x=0,y=0,w=936,h=280)])
assert im.getpixel((400,140))==(206,17,34,255), 'Snapshot must survive orientation changes and source replacement'
control(-4,'*')
im=frame([dict(kind='rect',x=0,y=0,w=936,h=280,color='#000000'),dict(kind='image',path='task://snapshot_test?1',x=0,y=0,w=936,h=280)])
assert im.getpixel((400,140))==(0,0,0,255), 'Clear must discard cached screenshot textures too'
for orientation in ['landscape','portrait']:
    source=root/'out/paged-home'/f'{orientation}.json'
    im=frame(json.loads(source.read_text()),orientation=='portrait')
    if orientation=='portrait':im=im.transpose(Image.Transpose.ROTATE_270)
    im.save(source.with_suffix('.png'))
p.stdin.close();assert p.wait(timeout=5)==0
print('PASS native orientation changes, exact pixel mapping, fixed cfg-sized transport and clean shutdown')

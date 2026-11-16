"""Exercise ACK-only display protocol, native PNG and snapshots without DRM hardware."""
import json,pathlib,struct,subprocess,select,os
from PIL import Image
root=pathlib.Path(__file__).resolve().parent.parent
p=subprocess.Popen([str(root/'build/loli-frame-lab'),'--direct','--assets',str(root/'assets'),'--width','936','--height','280'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
path=pathlib.Path('/userdisk/Pictures/Screenshots')/f'Loli-test-{os.getpid()}.png'
def request(command,data):
    b=(json.dumps(data) if isinstance(data,list) else data).encode()
    p.stdin.write(struct.pack('5i',command,-1,-1,0,len(b))+b);p.stdin.flush()
    assert select.select([p.stdout],[],[],3)[0], 'Renderer ACK timeout'
    ack=p.stdout.read(4);assert len(ack)==4, p.stderr.read().decode()
    assert not select.select([p.stdout],[],[],0.02)[0], 'Direct replies must not contain pixel frames'
    return struct.unpack('I',ack)[0]
try:
    for portrait in [False,True,False,True]:
        w,h=(280,936) if portrait else (936,280)
        assert request(-2 if portrait else -1,[dict(kind='rect',x=0,y=0,w=w,h=h,color='#101010'),dict(kind='rect',x=0,y=0,w=20,h=30,color='#ff0000')])==0
        assert request(-6,str(path))==0
        with Image.open(path) as im:
            assert im.format=='PNG' and im.size==(w,h)
            assert im.getpixel((10,10))==(255,0,0)
            assert im.getpixel((w-10,h-10))==(16,16,16)
        assert request(-3,'direct-snapshot')==0
        assert request(-2 if portrait else -1,[dict(kind='rect',x=0,y=0,w=w,h=h,color='#000000'),dict(kind='image',path='task://direct-snapshot?1',x=0,y=0,w=w,h=h)])==0
        assert request(-6,str(path))==0
        with Image.open(path) as im:assert im.getpixel((10,10))==(255,0,0)
        assert request(-4,'*')==0
    assert request(-6,'/tmp/refused.png')==1
    assert request(-1,[dict(kind='rect',x=0,y=0,w=936,h=280,color='#ffffff')])==0, 'Invalid screenshots must not kill renderer'
finally:
    path.unlink(missing_ok=True)
    p.stdin.close()
    assert p.wait(timeout=5)==0
print('PASS native direct ACK-only frames, portrait/landscape, retained snapshots, real PNG decoding, path guard and cleanup')

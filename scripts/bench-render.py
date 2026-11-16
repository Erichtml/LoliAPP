import pathlib,struct,subprocess,time,json,statistics,sys
root=pathlib.Path(__file__).resolve().parent.parent
binary=sys.argv[1] if len(sys.argv)>1 else str(root/'build/loli-frame-lab')
scene=[dict(kind='rect',x=0,y=0,w=936,h=280,color='#181818')]
for i in range(20):
 scene.append(dict(kind='text',x=(i%2)*460+12,y=(i//2)*26,w=440,h=24,text='中文消息性能验证 Cached text 0123456789 '+str(i),size=16,color='#eeeeee'))
p=subprocess.Popen([binary,'--canvas','--assets',str(root/'assets'),'--width','936','--height','280'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
def exact(n):
 out=bytearray()
 while len(out)<n:
  b=p.stdout.read(n-len(out));assert b;out.extend(b)
 return out
samples=[]
for i in range(36):
 scene[0]['color']='#181818' if i%2 else '#191919'
 payload=json.dumps(scene,ensure_ascii=False).encode();start=time.perf_counter();p.stdin.write(struct.pack('5i',-1,-1,0,0,len(payload))+payload);p.stdin.flush();exact(4+936*280*4)
 if i>=6:samples.append((time.perf_counter()-start)*1000)
p.stdin.close();p.wait(timeout=3)
print(json.dumps(dict(meanMs=statistics.mean(samples),medianMs=statistics.median(samples),p95Ms=sorted(samples)[int(len(samples)*.95)-1])))

#!/usr/bin/env python3
"""Exercise metrics IPC and pixel-level visual centering using the real renderer."""
import json,pathlib,struct,subprocess
root=pathlib.Path(__file__).resolve().parent.parent
p=subprocess.Popen([str(root/'build/loli-frame-lab'),'--canvas','--assets',str(root/'assets'),'--width','936','--height','280'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
def read(n):
 data=b''
 while len(data)<n:
  chunk=p.stdout.read(n-len(data));assert chunk,'unexpected renderer exit';data+=chunk
 return data
def metrics(text,size=16):
 data=json.dumps({'text':text,'size':size},ensure_ascii=False).encode();p.stdin.write(struct.pack('5i',-5,-1,-1,0,len(data))+data);p.stdin.flush();return json.loads(read(struct.unpack('I',read(4))[0]))
def frame(text,**options):
 label={'kind':'text','text':text,'x':20,'y':20,'w':240,'h':72,'size':16,'lineHeight':24,'wrap':True,'valign':'center','color':'#ffffff',**options}
 data=json.dumps([{'kind':'rect','x':0,'y':0,'w':936,'h':280,'color':'#000000'},label],ensure_ascii=False).encode();p.stdin.write(struct.pack('5i',-1,-1,0,0,len(data))+data);p.stdin.flush();assert read(4)==b'\0'*4;return read(936*280*4)
try:
 advances=dict(metrics('Wi.中，Hg\u0301'))
 assert advances[ord('W')]>advances[ord('i')],advances
 assert advances[ord('\u0301')]==0,'Combining accents must not take an em'
 for char in 'W中':
  assert 0<dict(metrics(char,13.25))[ord(char)]-dict(metrics(char,13))[ord(char)]<0.5
 base=frame('永国 Aa',size=13.25)
 offset=frame('永国 Aa',x=20.5,w=239.5,size=13.25)
 assert base!=offset,'A half-pixel offset must move the ink without moving the frame boundary'
 assert base==frame('永国 Aa',size=13.25),'Fractional variants must not poison the original cache entry'
 for text in ['中文消息','English Hg','中文 English 123','第一行\n第二行','，。？！']:
  pixels=frame(text);ys=[y for y in range(20,92) for x in range(20,260) if pixels[(y*936+x)*4]>20]
  assert ys,text
  above=min(ys)-20;below=91-max(ys)
  assert abs(above-below)<=2,(text,above,below)
 # A second metrics call must not rotate, render or consume a framebuffer.
 assert dict(metrics('W'))[ord('W')]==advances[ord('W')]
 assert frame('中文消息')
 sample=''.join(chr(i) for i in range(32,127))+'中文消息第一行第二行你好，。？！测试混合排版宽高自动对齐发送失败EnglishHg…'
 out=root/'out/text-metrics-16.json';out.write_text(json.dumps(metrics(sample)))
 print('PASS native glyph advances, combining marks, Chinese/Latin/multiline ink centering and metrics/frame protocol')
finally:p.kill();p.wait()

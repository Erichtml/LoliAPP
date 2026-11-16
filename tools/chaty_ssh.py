#!/usr/bin/env python3
"""Run one shell script on an explicitly selected online Chaty device."""
import argparse, asyncio, base64, os, sys, uuid
from pathlib import Path
from urllib.parse import quote
import websockets

async def run(args):
 token=Path(args.token_file).read_text().strip()
 url=args.server.rstrip('/')+'/admin/ws/ssh?token='+quote(token,safe='')+'&device='+quote(args.device,safe='')
 script=Path(args.script).read_text() if args.script else sys.stdin.read()
 marker=uuid.uuid4().hex
 async with websockets.connect(url,open_timeout=10,ping_interval=None,max_size=16*1024*1024) as ws:
  while True:
   data=await asyncio.wait_for(ws.recv(),15)
   if not isinstance(data,str):data=data.decode(errors='replace')
   if '服务器本地终端' in data or '未在线' in data:raise RuntimeError('Device offline; refusing local-shell fallback')
   if '远程设备终端已连接' in data:break
  await asyncio.sleep(.8)
  for c in 'stty -echo\r':
   await ws.send(c);await asyncio.sleep(.02)
  await asyncio.sleep(.4)
  command="printf '\\nBEGIN_%s\\n' "+marker+"; printf %s '"+base64.b64encode(script.encode()).decode()+"' | base64 -d | sh; rc=$?; printf '\\nEND_%s:%s\\n' "+marker+" $rc; stty echo\r"
  for c in command:
   await ws.send(c);await asyncio.sleep(.006)
  buf=''
  while 'END_'+marker+':' not in buf:
   data=await asyncio.wait_for(ws.recv(),args.timeout)
   buf+=data if isinstance(data,str) else data.decode(errors='replace')
  start=buf.index('BEGIN_'+marker)+len('BEGIN_'+marker)
  output,ending=buf[start:].split('END_'+marker+':',1)
  print(output.strip('\r\n'))
  return int(ending.splitlines()[0].strip())

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--device',required=True);p.add_argument('--script');p.add_argument('--server',default='ws://43.240.127.120:66');p.add_argument('--token-file',default=os.environ.get('CHATY_ADMIN_TOKEN_FILE','/my/run/chaty/data/admin_token'));p.add_argument('--timeout',type=int,default=45);a=p.parse_args()
 try:sys.exit(asyncio.run(run(a)))
 except Exception as e:
  detail=str(e)
  try:detail=detail.replace(Path(a.token_file).read_text().strip(),'[redacted]')
  except OSError:pass
  print(type(e).__name__+': '+detail,file=sys.stderr);sys.exit(1)

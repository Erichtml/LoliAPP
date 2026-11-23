#!/usr/bin/env python3
"""Validate an AMR, publish immutable package, then atomically advance update feed.
Does not modify store listings or other applications.
"""
import argparse, fcntl, hashlib, json, os, re, tempfile, zipfile
from pathlib import Path
APPID='8001687764241362'
ROOT=Path('/www/wwwroot/sq.loliyo.cc/a/posc/apps')
BASE='https://sq.loliyc.com/a/posc/apps/'
def atomic(path,data):
    fd,name=tempfile.mkstemp(prefix=path.name+'.tmp-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:f.write(data);f.flush();os.fsync(f.fileno())
        os.chmod(name,0o644);os.replace(name,path)
    finally:
        if os.path.exists(name):os.unlink(name)
def validate_device_report(report,release):
    if not isinstance(report,dict) or any(report.get(key)!=release[key] for key in ('version','sha256')):
        raise ValueError('Device report must match this exact package')
    devices=report.get('devices')
    checks=('upgrade','entryVisible','calculatorFirstFrame','desktopFirstFrame')
    if not isinstance(devices,list) or not devices or any(not isinstance(row,dict) or not isinstance(row.get('device'),str) or not row['device'].strip() or type(row.get('width')) is not int or type(row.get('height')) is not int or any(row.get(key) is not True for key in checks) for row in devices):
        raise ValueError('Every device must pass upgrade, launcher entry, calculator and desktop checks')
    if not {(936,280),(966,260)}.issubset({(row['width'],row['height']) for row in devices}):
        raise ValueError('Device report must include both 936x280 and 966x260 configurations')
def main():
    parser=argparse.ArgumentParser();parser.add_argument('package',type=Path)
    gate=parser.add_mutually_exclusive_group(required=True)
    gate.add_argument('--device-report',type=Path)
    gate.add_argument('--preview',action='store_true',help='Publish an explicitly authorized 3.0 preview without claiming hardware acceptance')
    parser.add_argument('--verify-only',action='store_true');args=parser.parse_args()
    data=args.package.read_bytes()
    with zipfile.ZipFile(args.package) as z:
        assert z.testzip() is None,'Corrupt archive'
        manifest=json.loads(z.read('manifest.json'));version=manifest['version']
        assert manifest['appid']==APPID and manifest['appName']=='计算器'
        assert re.fullmatch(r'\d+\.\d+\.\d+',version)
        assert len(z.namelist())==len(set(z.namelist())),'Duplicate zip entries'
        for name,cert in manifest['cert'].items():
            b=z.read(name);assert len(b)==cert['size'] and hashlib.md5(b).hexdigest()==cert['md5'],name
        for name in ['assets/runtime/loli-frame-lab','assets/runtime/loli-frame-gpu','libs/libjsapi_framelab.so']:
            assert z.read(name).startswith(b'\x7fELF'),name
    filename=APPID+'.'+version.replace('.','_')+'.amr';assert args.package.name==filename
    release={'appid':APPID,'version':version,'url':BASE+filename,'size':len(data),'sha256':hashlib.sha256(data).hexdigest()}
    if args.preview:
        release.update(channel='preview',hardwareVerified=False)
    else:
        try:validate_device_report(json.loads(args.device_report.read_text()),release)
        except (ValueError,OSError) as error:parser.error(str(error))
    if args.verify_only:
        print(json.dumps(release,ensure_ascii=False,indent=2));return
    ROOT.mkdir(parents=True,exist_ok=True)
    with open('/tmp/lfl-public-release.lock','w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        destination=ROOT/filename
        assert not destination.exists() or destination.read_bytes()==data,'Published versions are immutable'
        feed=ROOT/'framelab-update.json'
        if feed.exists():
            old=json.loads(feed.read_text());assert tuple(map(int,old['version'].split('.')))<=tuple(map(int,version.split('.'))),'Refusing update feed downgrade'
            backup=feed.with_name(feed.name+'.bak-'+old['version'])
            if not backup.exists():atomic(backup,feed.read_bytes())
        atomic(destination,data)
        assert destination.read_bytes()==data
        atomic(feed,(json.dumps(release,ensure_ascii=False,indent=2)+'\n').encode())
    print(json.dumps(release,ensure_ascii=False,indent=2))
if __name__=='__main__':main()

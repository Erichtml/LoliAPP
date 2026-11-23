"""Import original business scripts, leaving original templates/styles untouched."""
from pathlib import Path
import re
src=Path('/tmp/coding/LoliAPP/ui/src');dst=Path('ui/src/applications/legacy/original')
# Only JS dependencies; no original page templates or layouts are shipped.
for p in (src/'res').rglob('*.js'):
 out=dst/p.relative_to(src);out.parent.mkdir(parents=True,exist_ok=True)
 text=p.read_text().replace("require('bridge')","globalThis.__frameLabAppsBridge")
 out.write_text(text)
for name in ['bilis','chaty','music','novel','shop','timetable']:
 text=(src/('pages/apps/'+name+'.vue')).read_text().split('<script>')[1].split('</script>')[0]
 text=text.replace("import VideoPlayer from '../tools/video.vue';","const VideoPlayer = {};")
 text=text.replace("require('bridge')","globalThis.__frameLabAppsBridge")
 text=re.sub(r"require\('\./novel/icons/[^']+'\)","''",text)
 p=dst.parent.parent/('bilibili' if name=='bilis' else name)/'controller.js'
 text=text.replace('../../res/', '../legacy/original/res/').replace('./novel/api.js','./api.js')
 p.parent.mkdir(parents=True,exist_ok=True);p.write_text(text)
for p in (src/'pages/apps/novel').glob('*.js'):
 out=dst.parent.parent/'novel'/p.name;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(p.read_text())
p=dst/'res/base.js';text=p.read_text()
for name in ['openKeyboard','openGallery']:
 text=text.replace('export function '+name+'(', 'function legacy'+name+'(')
text="import {openHostKeyboard,openHostGallery} from '../../../../system/services/loli-host.js';\n"+text+"\nexport const openKeyboard=openHostKeyboard;\nexport const openGallery=openHostGallery;\n"
p.write_text(text)
# Use the common host timer registry, not another global timer pump.
p=dst/'res/runtime-timers.js';p.write_text("export {setTimeout,clearTimeout,setInterval,clearInterval} from '../../../../compat/falcon/runtime-timers.js';\n")
# Resolve original image require() calls to bounded runtime assets.
import shutil
for p in dst.rglob('*.js'):
 text=p.read_text()
 for name in re.findall(r"require\('([^']+\.(?:png|jpg))'\)",text):
  origin=(src/p.relative_to(dst)).parent/name
  target=Path('assets/ports')/origin.name;target.parent.mkdir(parents=True,exist_ok=True)
  if origin.exists(): shutil.copy2(origin,target)
  text=text.replace("require('"+name+"')", "'asset://ports/"+target.name+"'")
 p.write_text(text)
p=dst/'res/version.js';p.write_text(p.read_text().replace("appid = '8001687764241341'", "appid = '8001687764241362'"))

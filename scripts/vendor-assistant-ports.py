"""Vendor standalone assistant business scripts and native cores; never edit source apps."""
from pathlib import Path
import re,shutil
root=Path(__file__).resolve().parent.parent
for folder,page in [('LoliAI','assis'),('LoliCC','rccws')]:
 src=Path('/tmp/coding')/folder/'ui/src';dst=root/'ui/src/applications'/('ai' if page=='assis' else 'cc');pending=[Path('pages/apps')/(page+'.vue')];seen=set()
 while pending:
  rel=pending.pop()
  if rel in seen:continue
  seen.add(rel);origin=src/rel;text=origin.read_text()
  if rel.suffix=='.vue':text=text.split('<script>')[1].split('</script>')[0]
  for dep in re.findall(r"(?:from\s+|import\s*)['\"]([^'\"]+)['\"]",text):
   if dep.startswith('.'):
    path=(origin.parent/dep).resolve().relative_to(src.resolve());pending.append(path)
  text=text.replace("require('bridge')",'globalThis.'+('__frameLabAI' if page=='assis' else '__frameLabCC'))
  for dep in re.findall(r"require\('([^']+\.(?:png|jpg))'\)",text):
   image=(origin.parent/dep).resolve();out=root/'assets/ports'/image.name
   if image.exists():out.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(image,out)
   text=text.replace("require('"+dep+"')","'asset://ports/"+image.name+"'")
  target=dst/rel.with_suffix('.js');target.parent.mkdir(parents=True,exist_ok=True);target.write_text(text)
 (dst/'res/runtime-timers.js').write_text("export {setTimeout,clearTimeout,setInterval,clearInterval} from '../../compat/falcon/runtime-timers.js';\n")
 # All feature tools use the framework's existing HTTP host client and caller AppID.
 (dst/'res/loli-host.js').write_text("export {openHostKeyboard,openHostGallery,openHostTool,copyHostText,hostNotify,hostRequest,refreshHostSession} from '../../system/services/loli-host.js';\nimport {registerNativeCore} from './native-core.js';\nexport function registerHostBridge(M){registerNativeCore(M);}\n")
 for name in ['CoreLogic.h','Json.h','JsonUtil.h']:
  target=root/'amr-native/cores'/('ai' if page=='assis' else 'cc')/name;target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src.parent.parent/'jsapi/src/AppCore'/name,target)
# Stream transport handles stay in the already-loaded host bridge. The C++ core
# receives drained data events for parsing; it must not own a second handle map.

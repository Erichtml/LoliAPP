from pathlib import Path
import re,shutil
src=Path('/tmp/coding/LoliAPP/ui/src/pages/tools/video.vue');s=src.read_text()
s=s.replace("from '@/res/", "from '../applications/legacy/original/res/")
s=s.replace("<script>","<script>\nimport {Frame} from '../compat/falcon/native-frame';\nimport {setTimeout,clearTimeout,setInterval,clearInterval} from '../compat/falcon/runtime-timers';")
s=s.replace("require('bridge')","globalThis.__frameLabAppsBridge")
for name in re.findall(r"require\('([^']+\.png)'\)",s):
 origin=Path('/tmp/coding/LoliAPP/ui')/name;dest=Path('ui/src/res/player')/Path(name).name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(origin,dest);s=s.replace("require('"+name+"')","require('../res/player/"+dest.name+"')")
s=s.replace('screenWidth: 936, screenHeight: 280,','screenWidth: Frame.displayConfig().width, screenHeight: Frame.displayConfig().height,')
a=s.index('    getScreenSize() {');b=s.index('    calculateLayout() {',a)
s=s[:a]+'''    getScreenSize() {
      const size=Frame.displayConfig();this.screenWidth=size.width;this.screenHeight=size.height;this.calculateLayout();
    },

'''+s[b:]
a=s.index('      if (this.isP5Mode) {');b=s.index('      this.topBarPadding',a)
s=s[:a]+'''      this.videoTop=0;this.videoLeft=0;this.videoWidth=this.screenWidth;this.videoHeight=this.screenHeight;
'''+s[b:]
s=s.replace('if (!this.embedded) return {};',"if (!this.embedded) return {width:this.screenWidth+'px',height:this.screenHeight+'px'};")
s=s.replace('    eatEvent() {},','''    labEdgeStart(e){const t=(e.changedTouches||e.touches||[])[0];this._labEdge=t?{x:Number(t.pageX),y:Number(t.pageY)}:null;},
    labEdgeEnd(e){const t=(e.changedTouches||[])[0],p=this._labEdge;this._labEdge=null;if(p&&t&&p.y-Number(t.pageY)>=32&&p.y-Number(t.pageY)>Math.abs(p.x-Number(t.pageX))*1.4)this.labTasks();},
    labTasks(){try{$falcon.emit('framelab_tasks',{});}catch(e){}this.goBack();},
    eatEvent() {},''')
pos=s.index('</template>');before=s[:pos];idx=before.rfind('  </div>');s=s[:idx]+'''    <div class="lab-gesture" @touchstart="labEdgeStart" @touchend="labEdgeEnd" @click="labTasks"><div class="lab-indicator"></div></div>
'''+s[idx:]
s=s.replace('<style>', '<style>\n.lab-gesture {position:absolute;bottom:0;left:0;right:0;height:14px;align-items:center;justify-content:center;z-index:99999;}\n.lab-indicator {width:80px;height:3px;border-radius:2px;background-color:#aab5ad;}\n')
# Neutral controls, preserve native video geometry and decoder logic.
s=s.replace('#2196F3','#b8cdbb').replace('#1e88e5','#b8cdbb').replace('#1E88E5','#b8cdbb')
s=s.replace("import {Frame}","import {lifecycle} from '../lifecycle';\nimport {Frame}")
s=s.replace('  mounted() {','  mounted() {\n    if(lifecycle.hide)lifecycle.hide();',1)
s=s.replace('    this.player = null;\n  },','    this.player = null;\n    if(lifecycle.show)lifecycle.show();\n  },',1)
s=s.replace(':class="{ active: idx === currentPageIndex }"', ':class="{ \'page-picker-active\': idx === currentPageIndex }"').replace('.page-picker-item.active {', '.page-picker-active {').replace('pointer-events: none;','')
Path('ui/src/pages/player.vue').write_text(s)

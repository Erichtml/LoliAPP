import { Frame } from 'framelab';
import { lifecycle } from './lifecycle';
class App extends $falcon.App {
  onLaunch(options) { super.onLaunch(options); }
  onShow() { super.onShow(); if(lifecycle.show)lifecycle.show(); }
  onHide() { if(lifecycle.hide)lifecycle.hide(); try { Frame.stop(); } catch (e) {} super.onHide(); }
  onDestroy() { if(lifecycle.hide)lifecycle.hide(); lifecycle.hide=null; lifecycle.show=null; try { Frame.stop(); } catch (e) {} super.onDestroy(); }
}
export default App;

import {configureHostPage} from './host-page';
export function frameworkPage(Component){
 return class extends $falcon.Page {
  onLoad(options){super.onLoad(options);this._labNativeGesturesDisabled=configureHostPage(this);this.setRootComponent(Component);}
  onShow(){super.onShow();this._labNativeGesturesDisabled=configureHostPage(this);if(this.$root&&typeof this.$root.reportHostIntegration==='function')this.$root.reportHostIntegration();}
 };
}

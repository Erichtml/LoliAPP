import { BasePage } from './base-page.js'
import { startBilibiliVideoCacheCleanup } from './utils/bilibiliCache'
import { restoreSavedAudioDevice } from './utils/bluetoothAudio'

class App extends $falcon.App {
    constructor() {
        super()
    }

    async onLaunch(options) {
        super.onLaunch(options)
        this.setViewPort(840)
        $falcon.useDefaultBasePageClass(BasePage)
        startBilibiliVideoCacheCleanup()
        this.applySavedAudioDevice()
    }

    async applySavedAudioDevice() {
        try {
            await restoreSavedAudioDevice()
        } catch (e) {
        }
    }

    onShow() {
        super.onShow()
    }

    onHide() {
        super.onHide()
    }

    onDestroy() {
        super.onDestroy()
    }
}

// Compatibility shims for runtime globals expected by dependencies.
try {
    globalThis['window'] = {
        requestAnimationFrame,
        cancelAnimationFrame
    }
} catch (err) {
}

try {
    globalThis['process'] = {
        env: {
            NODE_ENV: 'production'
        }
    }
} catch (err) {
}

export default App

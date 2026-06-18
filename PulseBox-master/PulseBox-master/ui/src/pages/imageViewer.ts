import { defineComponent } from '../utils/compatVue';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ url: string; title: string }>,
            url: '',
            title: '',
            scale: 1,
            panX: 0,
            panY: 0,
            scaleOptions: [0.5, 0.75, 1, 1.5, 2, 3, 4],
            scaleIndex: 2,
            showScalePicker: false
        };
    },
    mounted() {
        this.url = this.$page.options?.url || '';
        this.title = this.$page.options?.title || '图片预览';
    },
    computed: {
        imgStyle(): Record<string, string> {
            return {
                transform: `scale(${this.scale}) translate(${this.panX}px, ${this.panY}px)`,
                transformOrigin: 'center center'
            };
        },
        scaleLabel(): string {
            return `${Math.round(this.scale * 100)}%`;
        }
    },
    methods: {
        setScale(value: number) {
            this.scale = Math.max(0.25, Math.min(5, value));
            this.scaleIndex = this.scaleOptions.findIndex((s: number) => Math.abs(s - this.scale) < 0.01);
            if (this.scaleIndex < 0) this.scaleIndex = 2;
            if (this.scale <= 1) {
                this.panX = 0;
                this.panY = 0;
            }
            this.showScalePicker = false;
        },
        zoomIn() {
            const next = this.scaleOptions.findIndex((s: number) => s > this.scale + 0.01);
            if (next >= 0) {
                this.setScale(this.scaleOptions[next]);
            } else {
                this.setScale(Math.min(5, this.scale + 0.5));
            }
        },
        zoomOut() {
            for (let i = this.scaleOptions.length - 1; i >= 0; i--) {
                if (this.scaleOptions[i] < this.scale - 0.01) {
                    this.setScale(this.scaleOptions[i]);
                    return;
                }
            }
            this.setScale(Math.max(0.25, this.scale - 0.5));
        },
        resetZoom() {
            this.setScale(1);
        },
        toggleScalePicker() {
            this.showScalePicker = !this.showScalePicker;
        },
        panUp() {
            this.panY += 60;
        },
        panDown() {
            this.panY -= 60;
        },
        panLeft() {
            this.panX += 60;
        },
        panRight() {
            this.panX -= 60;
        },
        resetPan() {
            this.panX = 0;
            this.panY = 0;
        },
        resetAll() {
            this.setScale(1);
            this.panX = 0;
            this.panY = 0;
        },
        closePage() {
            $falcon.back();
        }
    }
});

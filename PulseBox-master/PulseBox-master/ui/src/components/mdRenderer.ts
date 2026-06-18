import { defineComponent } from '../utils/compatVue';
import { parseMarkdown } from '../utils/markdownParser';

export default defineComponent({
    props: {
        content: { type: String, default: '' }
    },
    computed: {
        lines(): any[] {
            return parseMarkdown(this.content || '');
        }
    }
});

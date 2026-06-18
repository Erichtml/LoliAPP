import Vue from 'vue';

type CompatComponentOptions = {
    data?: (this: any) => any;
    computed?: Record<string, any> & ThisType<any>;
    methods?: Record<string, any> & ThisType<any>;
    [key: string]: any;
} & ThisType<any>;

export function defineComponent(options: CompatComponentOptions): any {
    return Vue.extend(options);
}

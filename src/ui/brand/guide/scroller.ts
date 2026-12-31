import type { InjectionKey, Ref } from 'vue';

/** La zone qui défile dans la charte : jamais la fenêtre (voir scroll.ts) */
export const SCROLLER: InjectionKey<Ref<HTMLElement | undefined>> = Symbol('guide-scroller');

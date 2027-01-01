import type { InjectionKey, Ref } from 'vue';

/** The scrolling area in the style guide: never the window (see scroll.ts) */
export const SCROLLER: InjectionKey<Ref<HTMLElement | undefined>> = Symbol('guide-scroller');

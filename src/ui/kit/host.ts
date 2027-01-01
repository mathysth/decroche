/** Who answers the kit: a module's isolated page (ui/frame), or the application itself */
import { ref, shallowReactive } from 'vue';

import type { FrameContext } from '../../shared/module-frame';

export interface KitHost {
  call: (method: string, input: unknown) => Promise<unknown>;
  on: (name: string, run: (event: KitEvent) => void) => () => void;
}
export interface KitEvent {
  name: string;
  clientId: number | null;
  data: unknown;
}

let host: KitHost | null = null;
export function setKitHost(next: KitHost): void {
  host = next;
}
export function kitHost(): KitHost {
  if (!host) throw new Error('Le kit n’a pas d’hôte.');
  return host;
}
/** What the open view is looking at */
export const context = ref<FrameContext>({
  locale: 'fr',
  view: '',
  rest: [],
  query: {},
  client: null,
  found: null,
  sale: null,
  settings: {},
  editable: false,
});
/** How many <Split> are mounted: their list stays in place when what follows in the address changes */
export const splits = { mounted: 0 };
/** What it keeps in this browser (`kept`), as the application gave it */
export const keptValues = shallowReactive<Record<string, unknown>>({});
export const go = (to: string): void => void kitHost().call('ui.go', { to });
export const editModule = (): void => void kitHost().call('ui.edit', {});

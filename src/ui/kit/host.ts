/** Qui répond au kit : la page isolée d'un module (ui/frame), ou l'application elle-même */
import { ref } from 'vue';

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
/** Ce que regarde la vue ouverte */
export const context = ref<FrameContext>({
  locale: 'fr',
  view: '',
  rest: [],
  query: {},
  client: null,
  found: null,
  settings: {},
  editable: false,
});
export const go = (to: string): void => void kitHost().call('ui.go', { to });
export const editModule = (): void => void kitHost().call('ui.edit', {});

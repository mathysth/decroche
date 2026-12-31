/** Ce qui se passe dans l'application, pour les pages de modules ouvertes. Une seule connexion, quel que soit leur nombre. */
import { onScopeDispose } from 'vue';

import { API } from './apps';

interface LiveEvent {
  name: string;
  clientId: number | null;
  data: unknown;
}
const listeners = new Set<(event: LiveEvent) => void>();
let source: EventSource | null = null;

/** Jusqu'à la fermeture du composant qui écoute. Coupée, la connexion se rétablit toute seule. */
export function useLiveEvents(run: (event: LiveEvent) => void): void {
  listeners.add(run);
  if (!source) {
    source = new EventSource(`/api${API}/events`);
    source.onmessage = ({ data }: MessageEvent<string>) => {
      const event = JSON.parse(data) as LiveEvent;
      for (const listener of listeners) listener(event);
    };
  }
  onScopeDispose(() => {
    listeners.delete(run);
    if (listeners.size) return;
    source?.close();
    source = null;
  });
}

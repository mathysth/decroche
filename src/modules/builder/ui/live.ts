/** What happens in the application, for open module pages. A single connection, however many there are. */
import { onScopeDispose } from 'vue';

import { API } from './apps';

interface LiveEvent {
  name: string;
  clientId: number | null;
  data: unknown;
}
const listeners = new Set<(event: LiveEvent) => void>();
let source: EventSource | null = null;

/** Until the listening component is closed. If cut, the connection restores itself. */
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

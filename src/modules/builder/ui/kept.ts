/** What each module keeps in this browser (the kit's `kept`): an isolated page has no storage of its own */
import { effectScope, type Ref } from 'vue';

import { kept, KEPT_PREFIX, me, tr } from '../../../sdk/ui';

type Values = Record<string, unknown>;
const MAX = 500_000;

/** Modules from before: what they kept under their own name, picked up the first time */
const BEFORE: Record<string, Record<string, string>> = {
  inbox: { replies: 'inbox-replies', written: 'inbox-new' },
};
function before(id: string): Values {
  const found: Values = {};
  for (const [key, name] of Object.entries(BEFORE[id] ?? {}))
    try {
      const text = localStorage.getItem(`${KEPT_PREFIX}${me.value?.id}.${name}`);
      if (text) found[key] = JSON.parse(text);
    } catch {
      // Unreadable: as if there were nothing
    }
  return found;
}

const stores = new Map<string, Ref<Values>>();
export function keptBy(id: string): Ref<Values> {
  const known = stores.get(id);
  if (known) return known;
  // Outside the page that asked for it: it serves all of them, until reload
  const store = effectScope(true).run(() =>
    kept(`m.${id}`, (value) =>
      value && typeof value === 'object' ? (value as Values) : before(id),
    ),
  )!;
  stores.set(id, store);
  return store;
}
export function keep(id: string, key: string, value: unknown): void {
  if (!key || (JSON.stringify(value) ?? '').length > MAX)
    throw new Error(tr('C’est trop long pour être gardé dans le navigateur.'));
  const store = keptBy(id);
  store.value = { ...store.value, [key]: value };
}

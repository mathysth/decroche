/** Ce que chaque module garde dans ce navigateur (`kept` du kit) : une page isolée n'a pas de stockage à elle */
import { effectScope, type Ref } from 'vue';

import { kept, KEPT_PREFIX, me, tr } from '../../../sdk/ui';

type Values = Record<string, unknown>;
const MAX = 500_000;

/** Des modules d'avant : ce qu'ils gardaient sous leur propre nom, repris la première fois */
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
      // Illisible : comme s'il n'y avait rien
    }
  return found;
}

const stores = new Map<string, Ref<Values>>();
export function keptBy(id: string): Ref<Values> {
  const known = stores.get(id);
  if (known) return known;
  // Hors de la page qui l'a demandé : il sert à toutes, jusqu'au rechargement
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

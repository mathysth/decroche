/** Place des onglets, des blocs et du menu, lue au démarrage : celle de l'équipe, puis ce que la personne a changé */
import { shallowRef } from 'vue';

import {
  arrange,
  keepAbsent,
  type Layout,
  type Layouts,
  type LayoutArea,
  type LayoutEntry,
  type LayoutOwner,
  type Placed,
} from '../../shared/layout';
import type { SpacesLayout } from '../../shared/spaces';
import { api, errorMessage } from '../api';
import { toast } from '../feedback';

export const layouts = shallowRef<Layouts>({ team: {}, mine: {} });

export async function loadLayout(): Promise<void> {
  layouts.value = await api.get<Layouts>('/layout');
}

/** `null` : retour à la disposition de l'équipe, ou à celle de départ pour l'équipe */
export async function saveLayout(
  owner: LayoutOwner,
  area: LayoutArea,
  entries: LayoutEntry[] | null,
): Promise<void> {
  layouts.value = await api.put<Layouts>(`/layout/${owner}/${area}`, {
    entries: entries && keepAbsent(entries, layouts.value[owner][area]),
  });
}

/** Tout, ce qui est caché compris : pour la page qui range */
export function arranged<T extends Placed>(
  owner: LayoutOwner,
  area: LayoutArea,
  items: readonly T[],
) {
  const team = arrange(items, layouts.value.team[area], area);
  return owner === 'team' ? team : arrange(team, layouts.value.mine[area], area);
}
/** Ce qu'on montre à la personne, dans l'ordre et avec les noms choisis */
export const visible = <T extends Placed>(area: LayoutArea, items: readonly T[]) =>
  arranged('mine', area, items).filter(({ hidden }) => !hidden);

/* ---- Le menu (menu.ts) : il bouge tout de suite, l'enregistrement suit ---------------------------------------------- */
/** Ce qui reste à envoyer : seul le dernier état compte, les flèches du clavier en donnent beaucoup */
const waiting = new Map<LayoutOwner, SpacesLayout | null>();
let sending = false;

function put(owner: LayoutOwner, fields: Partial<Layout>): void {
  layouts.value = { ...layouts.value, [owner]: { ...layouts.value[owner], ...fields } };
}

/** `null` : retour au menu de l'équipe, ou à celui de départ pour l'équipe */
export async function saveSpaces(owner: LayoutOwner, spaces: SpacesLayout | null): Promise<void> {
  put(owner, { spaces: spaces ?? undefined, nav: undefined, sales: undefined });
  waiting.set(owner, spaces);
  if (sending) return;
  sending = true;
  try {
    for (let next = [...waiting][0]; next; next = [...waiting][0]) {
      waiting.delete(next[0]);
      await api.put<Layouts>(`/layout/${next[0]}/spaces`, { spaces: next[1] });
    }
  } catch (error) {
    waiting.clear();
    toast(errorMessage(error), 'danger');
    await loadLayout().catch(() => undefined);
  } finally {
    sending = false;
  }
}

/** Ces pages ne sont plus nouvelles pour cette personne. Un échec les laisse nouvelles une fois de plus, sans plus. */
export function saveSeen(keys: string[]): void {
  put('mine', { seen: [...(layouts.value.mine.seen ?? []), ...keys] });
  void api.put('/layout/seen', { keys }).catch(() => undefined);
}

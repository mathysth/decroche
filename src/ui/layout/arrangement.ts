/** Place des onglets et des blocs, lue au démarrage : celle de l'équipe, puis ce que la personne a changé */
import { shallowRef } from 'vue';

import {
  arrange,
  keepAbsent,
  type Layouts,
  type LayoutArea,
  type LayoutEntry,
  type LayoutOwner,
  type Placed,
} from '../../shared/layout';
import { api } from '../api';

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

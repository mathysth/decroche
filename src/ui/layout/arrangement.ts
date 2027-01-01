/** Position of the tabs, blocks and menu, read at startup: the team's, then what the person changed */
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

/** `null`: back to the team's layout, or to the initial one for the team */
export async function saveLayout(
  owner: LayoutOwner,
  area: LayoutArea,
  entries: LayoutEntry[] | null,
): Promise<void> {
  layouts.value = await api.put<Layouts>(`/layout/${owner}/${area}`, {
    entries: entries && keepAbsent(entries, layouts.value[owner][area]),
  });
}

/** Everything, hidden included: for the arranging page */
export function arranged<T extends Placed>(
  owner: LayoutOwner,
  area: LayoutArea,
  items: readonly T[],
) {
  const team = arrange(items, layouts.value.team[area], area);
  return owner === 'team' ? team : arrange(team, layouts.value.mine[area], area);
}
/** What we show the person, in the chosen order and with the chosen names */
export const visible = <T extends Placed>(area: LayoutArea, items: readonly T[]) =>
  arranged('mine', area, items).filter(({ hidden }) => !hidden);

/* ---- The menu (menu.ts): it moves right away, the save follows ------------------------------------------------------ */
/** What remains to be sent: only the last state counts, keyboard arrows produce many */
const waiting = new Map<LayoutOwner, SpacesLayout | null>();
let sending = false;

function put(owner: LayoutOwner, fields: Partial<Layout>): void {
  layouts.value = { ...layouts.value, [owner]: { ...layouts.value[owner], ...fields } };
}

/** `null`: back to the team's menu, or to the initial one for the team */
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

/** These pages are no longer new for this person. A failure leaves them new one more time, no more. */
export function saveSeen(keys: string[]): void {
  put('mine', { seen: [...(layouts.value.mine.seen ?? []), ...keys] });
  void api.put('/layout/seen', { keys }).catch(() => undefined);
}

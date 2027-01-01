/** What we ask the server about a search. Each response is its new state. */
import { useRouter } from 'vue-router';

import { api, confirmAction, toast, tr } from '../../../sdk/ui';

import type { DiscoverySearchDetail } from '../shared/types';
import { withWish } from './plan/plan';
import { dropSearch, loadSearches } from './searches';
import type { OpenSearch } from './use-search';

type Task = () => Promise<DiscoverySearchDetail>;

/** `settle` first sends what is pending on screen, a decision or a plan line; false if the plan didn't go through */
export function useActions(
  id: number,
  { detail, act, attempt, update }: OpenSearch,
  settle: () => Promise<boolean>,
) {
  const router = useRouter();
  const own = `/modules/find/searches/${id}`;
  async function send(task: Task): Promise<boolean> {
    await settle();
    return act(task);
  }
  /** Searching with an unsaved plan would bring back something other than what is written: don't start */
  const launch = async (task: Task) => (await settle()) && act(task);

  async function copy(action: 'copy-plan' | 'replay'): Promise<void> {
    if (!(await settle())) return;
    await attempt(async () => {
      const copy = await api.post<DiscoverySearchDetail>(`${own}/${action}`);
      void loadSearches();
      await router.push(`/find/${copy.id}`);
      toast(tr('Le plan est prêt, il n’y a plus qu’à lancer'));
    });
  }

  return {
    copyPlan: () => copy('copy-plan'),
    /** Launches, or resumes where it stopped */
    run: () => launch(() => api.post(`${own}/run`)),
    stop: () => send(() => api.post(`${own}/stop`)),
    setCap: (maxUsd: number | null) => send(() => api.put(`${own}/cap`, { maxUsd })),

    more: (count: number, wish: string) =>
      launch(async () => {
        const { plan, targetCount } = detail.value!;
        const wanted = withWish(plan, wish);
        if (wanted !== plan) update(await api.patch(own, { plan: wanted, targetCount }));
        return api.post(`${own}/more`, { count });
      }),

    /** Rereads and re-judges, for a little money; without a list, all those that couldn't be verified */
    reverify: (ids?: number[]) =>
      send(async () => {
        const { count, search } = await api.post<{ count: number; search: DiscoverySearchDetail }>(
          `${own}/reverify`,
          { ids },
        );
        if (!count) throw new Error(tr('Il n’y a rien à revérifier ici.'));
        return search;
      }),

    /** Site, register, number, email: free */
    recheck: async (itemId: number) => {
      const done = await send(async () => {
        await api.post('/modules/find/items/recheck', { ids: [itemId] });
        return api.get(own);
      });
      if (done) toast(tr('Recontrôlé'));
    },

    /** “Later”, when it offers to draw instructions from the refusals */
    learnLater: () =>
      send(async () => {
        await api.post('/modules/find/learning/suggestion/dismiss');
        return api.get(own);
      }),

    /** The same request with the other AI: a new search, to launch whenever you like */
    replay: () => copy('replay'),

    remove: async () => {
      const sure = await confirmAction({
        title: tr('Supprimer cette recherche ?'),
        message: tr('Les lieux que tu n’as pas gardés partent avec elle. Tes clients restent.'),
        confirmLabel: tr('Supprimer'),
        danger: true,
      });
      if (!sure) return;
      await settle();
      await attempt(async () => {
        await api.delete(own);
        dropSearch(id);
        await router.push('/find');
        toast(tr('Recherche supprimée'));
      });
    },
  };
}
export type Actions = ReturnType<typeof useActions>;

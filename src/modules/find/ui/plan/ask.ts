/**
 * La demande en cours d'écriture. Elle vit ici et non dans la page : on peut aller voir un client et la
 * retrouver telle quelle. Les réglages s'appliquent une fois le plan reçu, car c'est lui qui crée la recherche.
 */
import { reactive, ref } from 'vue';

import { api, errorMessage, type Journey, toast, tr } from '../../../../sdk/ui';

import type { ImprovedRequest } from '../../shared/request';
import type { SearchModelMode } from '../../shared/search-models';
import type {
  DiscoverySearchDetail,
  DiscoverySourceId,
  SearchSourcesResponse,
} from '../../shared/types';
import { withUsualColumns } from './plan';

interface Request {
  prompt: string;
  target: number;
  models: SearchModelMode;
  /** Dépense maximale en dollars ; null : le plafond des réglages */
  maxUsd: number | null;
  journey: Journey;
  /** null : les sources cochées dans les réglages */
  sources: Record<DiscoverySourceId, boolean> | null;
}
const blank = (): Request => ({
  prompt: '',
  target: 25,
  models: 'settings',
  maxUsd: null,
  journey: 'call_first',
  sources: null,
});

export const request = reactive<Request>(blank());
/** Demande dont le plan se prépare, vide sinon : on la retrouve en revenant sur la page */
export const planning = ref('');
export const planError = ref('');

/** L'IA remet la demande au propre */
export const improving = ref(false);
export const improveError = ref('');
/** Ta demande d'avant et ce que l'IA aimerait savoir en plus ; null tant que rien n'a été amélioré */
export const improved = ref<{ before: string; missing: string[] } | null>(null);

/** Remplace la demande par sa version améliorée ; elle reste à relire, à corriger ou à reprendre comme avant */
export async function improvePrompt(): Promise<void> {
  const before = request.prompt;
  improving.value = true;
  improveError.value = '';
  try {
    const { prompt, missing } = await api.post<ImprovedRequest>('/modules/find/improve', {
      prompt: before.trim(),
    });
    request.prompt = prompt;
    improved.value = { before, missing };
  } catch (e) {
    improveError.value = errorMessage(e);
  } finally {
    improving.value = false;
  }
}

export function restorePrompt(): void {
  if (improved.value) request.prompt = improved.value.before;
  improved.value = null;
}

/** Fait le plan (quelques secondes, un appel à l'IA) ; null s'il n'a pas pu, la demande reste alors écrite */
export async function preparePlan(): Promise<DiscoverySearchDetail | null> {
  planning.value = request.prompt.trim();
  planError.value = '';
  try {
    const { target, models } = request;
    const search = await api.post<DiscoverySearchDetail>('/modules/find/plan', {
      prompt: planning.value,
      targetCount: target,
      models,
    });
    return await applySettings(search);
  } catch (e) {
    planError.value = errorMessage(e);
    return null;
  } finally {
    planning.value = '';
  }
}

async function applySettings(draft: DiscoverySearchDetail): Promise<DiscoverySearchDetail> {
  const { target, maxUsd, journey, sources } = request;
  let search = draft;
  Object.assign(request, blank());
  improved.value = null;
  const path = `/modules/find/searches/${search.id}`;
  try {
    const plan = withUsualColumns(search.plan);
    if (plan !== search.plan)
      search = await api.patch<DiscoverySearchDetail>(path, { plan, targetCount: target });
    if (maxUsd !== null) search = await api.put<DiscoverySearchDetail>(`${path}/cap`, { maxUsd });
    if (journey !== search.journey)
      search = await api.put<DiscoverySearchDetail>(`${path}/journey`, { journey });
    if (sources) {
      const own = `/modules/find/sources/searches/${search.id}`;
      const { selection } = await api.get<SearchSourcesResponse>(own);
      await api.put(own, { sources, areaQuery: selection.areaQuery });
    }
  } catch (e) {
    // Le plan est fait et payé : on le montre, les réglages se corrigent dedans
    toast(
      tr('Le plan est prêt, mais un réglage n’est pas passé : {error}', { error: errorMessage(e) }),
      'danger',
    );
  }
  return search;
}

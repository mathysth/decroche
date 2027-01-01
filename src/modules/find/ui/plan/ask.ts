/**
 * The request being written. It lives here and not in the page: you can go look at a client and find it just as it was.
 * The settings are applied once the plan is received, since that is what creates the search.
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
  /** Maximum spend in dollars; null: the cap from the settings */
  maxUsd: number | null;
  journey: Journey;
  /** null: the sources ticked in the settings */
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
/** Request whose plan is being prepared, empty otherwise: it is found again when coming back to the page */
export const planning = ref('');
export const planError = ref('');

/** The AI is tidying up the request */
export const improving = ref(false);
export const improveError = ref('');
/** Your previous request and what the AI would like to know in addition; null until something has been improved */
export const improved = ref<{ before: string; missing: string[] } | null>(null);

/** Replaces the request with its improved version; it can still be reread, corrected or reverted to how it was */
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

/** Builds the plan (a few seconds, one AI call); null if it couldn't, and the request then stays written */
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
    // The plan is built and paid for: show it, the settings are corrected inside it
    toast(
      tr('The plan’s ready, but one setting didn’t go through: {error}', {
        error: errorMessage(e),
      }),
      'danger',
    );
  }
  return search;
}

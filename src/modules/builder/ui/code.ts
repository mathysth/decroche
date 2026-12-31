/** Le code d'un module en ligne, lu une fois par version : dix clients ouverts à la suite ne le relisent pas dix fois */
import { shallowRef, watch, type Ref } from 'vue';

import { api, errorMessage, type AppCode } from '../../../sdk/ui';

import type { LiveApp } from '../shared/app';
import { API } from './apps';

const known = new Map<string, Promise<AppCode>>();
function read({ id, version }: LiveApp): Promise<AppCode> {
  const key = `${id}@${version}`;
  const found = known.get(key);
  if (found) return found;
  const reading = api
    .get<{ version: number; code: AppCode }>(`${API}/live/${id}`)
    .then(({ code }) => code);
  known.set(key, reading);
  reading.catch(() => known.delete(key));
  return reading;
}

export function useLiveCode(app: Ref<LiveApp | undefined>) {
  const code = shallowRef<AppCode | null>(null);
  const error = shallowRef('');
  async function load(): Promise<void> {
    const wanted = app.value;
    error.value = '';
    if (!wanted) return void (code.value = null);
    try {
      const next = await read(wanted);
      if (app.value?.id === wanted.id && app.value.version === wanted.version) code.value = next;
    } catch (failure) {
      error.value = errorMessage(failure);
    }
  }
  watch(
    () => app.value && `${app.value.id}@${app.value.version}`,
    (_, before) => {
      if (before?.split('@')[0] !== app.value?.id) code.value = null;
      void load();
    },
    { immediate: true },
  );
  return { code, error, load };
}

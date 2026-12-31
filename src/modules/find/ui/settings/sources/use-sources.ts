/**
 * Les sources et leurs réglages. Le serveur garde les réglages en un seul bloc : chaque geste attend le précédent et part
 * des dernières valeurs, sinon deux interrupteurs touchés coup sur coup n'en changeraient qu'un.
 */
import { computed } from 'vue';

import { api, useLoad } from '../../../../../sdk/ui';

import type {
  SourcesConfig,
  SourcesOverviewResponse,
  SourcesSettingsResponse,
} from '../../../shared/types';
import { switchesOf } from './switches';

/** Ce qui change, à partir des dernières valeurs ; `null` remet les réglages de départ */
export type SourcesChange = (config: SourcesConfig) => Partial<SourcesConfig> | null;

export function useSources() {
  const { data, error, load } = useLoad(async () => {
    const [settings, overview] = await Promise.all([
      api.get<SourcesSettingsResponse>('/modules/find/sources/settings'),
      api.get<SourcesOverviewResponse>('/modules/find/sources/overview'),
    ]);
    return { settings, overview };
  });

  const switches = computed(() =>
    data.value ? switchesOf(data.value.overview.sources, data.value.settings.config) : [],
  );

  let queue: Promise<unknown> = Promise.resolve();
  function save(change: SourcesChange): Promise<void> {
    const next = queue.then(async () => {
      const { settings, overview } = data.value!;
      const fields = change(settings.config);
      data.value = {
        overview,
        settings: await api.put<SourcesSettingsResponse>('/modules/find/sources/settings', {
          config: fields && { ...settings.config, ...fields },
        }),
      };
    });
    queue = next.catch(() => undefined);
    return next;
  }

  return { data, error, load, save, switches };
}

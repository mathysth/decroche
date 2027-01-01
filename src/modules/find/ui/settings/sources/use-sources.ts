/**
 * The sources and their settings. The server keeps the settings as a single block: each action waits for the previous
 * one and starts from the latest values, otherwise two switches flipped in quick succession would only change one.
 */
import { computed } from 'vue';

import { api, useLoad } from '../../../../../sdk/ui';

import type {
  SourcesConfig,
  SourcesOverviewResponse,
  SourcesSettingsResponse,
} from '../../../shared/types';
import { switchesOf } from './switches';

/** What changes, based on the latest values; `null` restores the initial settings */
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

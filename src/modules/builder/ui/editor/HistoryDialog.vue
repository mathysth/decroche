<script setup lang="ts">
/** Les versions mises en ligne, ou le journal du module, dans une fenêtre */
import { ref } from 'vue';

import { LoadState } from '../../../../sdk/components';
import { api, currentLocale, formatter, tr, useLoad, useModal } from '../../../../sdk/ui';

import type { AppVersion, LogLine } from '../../shared/app';
import type { Editor } from './editor';

const props = defineProps<{ editor: Editor; show: 'versions' | 'logs' }>();
const emit = defineEmits<{ close: [] }>();
const { path, restore } = props.editor;

const root = ref<HTMLElement | null>(null);
useModal(root, { close: () => emit('close') });
const versions = useLoad(() =>
  props.show === 'versions' ? api.get<AppVersion[]>(`${path}/versions`) : Promise.resolve([]),
);
const logs = useLoad(() =>
  props.show === 'logs' ? api.get<LogLine[]>(`${path}/logs`) : Promise.resolve([]),
);
const fmt = formatter(currentLocale());
const when = (iso: string) => `${fmt.date(iso, 'short')}, ${fmt.time(iso)}`;
async function back(version: number): Promise<void> {
  if (await restore(version)) emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim" @mousedown.self.prevent="emit('close')">
      <div
        class="dialog wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
        tabindex="-1"
      >
        <div>
          <h2 id="history-title">{{ show === 'logs' ? tr('Journal') : tr('Versions') }}</h2>
          <p class="text-2">
            {{
              show === 'logs'
                ? tr('Ce que fait le module quand personne ne le regarde, et ses erreurs.')
                : tr(
                    'Reprendre une version la remet dans l’éditeur. Rien ne change en ligne avant de la publier.',
                  )
            }}
          </p>
        </div>
        <LoadState
          v-if="show === 'versions'"
          :ready="!!versions.data.value"
          :error="versions.error.value"
          @retry="versions.load"
        >
          <ul v-if="versions.data.value?.length" class="cells">
            <li
              v-for="{ version, note, by, at, live } in versions.data.value"
              :key="version"
              class="cell"
            >
              <div class="label">
                {{ tr('Version {number}', { number: version }) }}
                <small>{{
                  by ? tr('{when}, par {name}', { when: when(at), name: by }) : when(at)
                }}</small>
                <small v-if="note">{{ note }}</small>
              </div>
              <span v-if="live" class="tag ok">{{ tr('Mis en ligne') }}</span>
              <button type="button" class="btn sm" @click="back(version)">
                {{ tr('Reprendre') }}
              </button>
            </li>
          </ul>
          <p v-else class="muted">{{ tr('Pas encore mis en ligne.') }}</p>
        </LoadState>
        <LoadState v-else :ready="!!logs.data.value" :error="logs.error.value" @retry="logs.load">
          <ul v-if="logs.data.value?.length" class="list-plain lines small">
            <li v-for="{ id, at, level, text } in logs.data.value" :key="id">
              <span class="muted num">{{ when(at) }}</span>
              <span :class="{ 'danger-text': level === 'error' }">{{ text }}</span>
            </li>
          </ul>
          <p v-else class="muted">{{ tr('Rien pour l’instant.') }}</p>
        </LoadState>
        <div class="actions">
          <button type="button" class="btn" @click="emit('close')">{{ tr('Fermer') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.lines {
  display: grid;
  gap: 6px;
  max-height: 50vh;
  overflow-y: auto;
}

.lines li {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr);
  gap: var(--s3);
  overflow-wrap: anywhere;
}
</style>

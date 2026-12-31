<script setup lang="ts">
/** Où il cherche : la recherche web de l'IA, et des bases de lieux gratuites. Il en faut toujours une qui cherche. */
import { computed } from 'vue';

import { UiSwitch } from '../../../../sdk/components';
import { isAdmin, tr, trServer } from '../../../../sdk/ui';

import {
  DISCOVERY_SOURCES,
  type DiscoverySourceId,
  type SourceAvailability,
} from '../../shared/types';
import { SOURCE_NAMES } from '../source-names';
import { LAST_SOURCE, SOURCE_HINTS } from '../settings/sources/words';

const props = defineProps<{
  availability: Record<DiscoverySourceId, SourceAvailability>;
  disabled?: boolean;
}>();
const model = defineModel<Record<DiscoverySourceId, boolean>>({ required: true });

const isOn = (source: DiscoverySourceId) =>
  model.value[source] && props.availability[source].available;
/** Google complète les lieux trouvés par les autres. Seul, il ne trouve rien. */
const finders = computed(() =>
  DISCOVERY_SOURCES.filter((source) => source !== 'google' && isOn(source)),
);

const rows = computed(() =>
  DISCOVERY_SOURCES.map((source) => {
    const { available, reason } = props.availability[source];
    const last = finders.value.length === 1 && finders.value[0] === source;
    // Le serveur nomme la variable à remplir : c'est la page des clés qui explique où
    const lacksKey = !available && !!reason?.includes('.env');
    return {
      source,
      on: isOn(source),
      hint: available ? (last ? LAST_SOURCE : SOURCE_HINTS[source]) : problemOf(reason, lacksKey),
      connect: lacksKey && isAdmin.value,
      locked: !available || last,
    };
  }),
);
function problemOf(reason: string | null, lacksKey: boolean): string {
  if (!isAdmin.value) return tr('Pas encore branché');
  return lacksKey ? tr('Il manque sa clé') : (trServer(reason) ?? tr('Ne répond pas'));
}
</script>

<template>
  <ul class="cells">
    <li v-for="row in rows" :key="row.source" class="cell">
      <span class="label"
        >{{ SOURCE_NAMES[row.source]
        }}<small
          >{{ row.hint }}
          <RouterLink v-if="row.connect" class="link" to="/settings/models#keys">{{
            tr('L’ajouter')
          }}</RouterLink></small
        ></span
      >
      <UiSwitch
        :model-value="row.on"
        :aria-label="SOURCE_NAMES[row.source]"
        :disabled="disabled || row.locked"
        @update:model-value="model = { ...model, [row.source]: $event }"
      />
    </li>
  </ul>
</template>

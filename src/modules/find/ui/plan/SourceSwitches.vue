<script setup lang="ts">
/** Où il cherche : la recherche web de l'IA, et des bases de lieux gratuites. Il en faut toujours une qui cherche. */
import { computed } from 'vue';

import { UiSwitch } from '../../../../sdk/components';
import { isAdmin, tr, trServer } from '../../../../sdk/ui';

import type { DiscoverySourceId, SourceAvailability, SourceInfo } from '../../shared/types';
import { sourceName } from '../source-names';
import { LAST_SOURCE, sourceHint } from '../settings/sources/words';

const props = defineProps<{
  sources: readonly SourceInfo[];
  availability: Record<DiscoverySourceId, SourceAvailability>;
  disabled?: boolean;
}>();
const model = defineModel<Record<DiscoverySourceId, boolean>>({ required: true });

/** Ajoutée depuis : elle n'a pas encore été cochée ici */
const isOn = (source: DiscoverySourceId) =>
  !!model.value[source] && !!props.availability[source]?.available;
const finders = computed(() => props.sources.filter(({ id, finds }) => finds && isOn(id)));

const rows = computed(() =>
  props.sources.map((info) => {
    const { id: source } = info;
    const { available, reason, missingKey } = props.availability[source]!;
    const last = finders.value.length === 1 && finders.value[0] === info;
    const lacksKey = !!missingKey;
    return {
      source,
      on: isOn(source),
      hint: available ? (last ? LAST_SOURCE : sourceHint(info)) : problemOf(reason, lacksKey),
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
        >{{ sourceName(row.source)
        }}<small
          >{{ row.hint }}
          <RouterLink v-if="row.connect" class="link" to="/settings/models#keys">{{
            tr('L’ajouter')
          }}</RouterLink></small
        ></span
      >
      <UiSwitch
        :model-value="row.on"
        :aria-label="sourceName(row.source)"
        :disabled="disabled || row.locked"
        @update:model-value="model = { ...model, [row.source]: $event }"
      />
    </li>
  </ul>
</template>

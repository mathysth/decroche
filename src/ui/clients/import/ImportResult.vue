<script setup lang="ts">
/** Ce que chaque ligne est devenue : ajoutée, déjà là, bloquée ou illisible */
import { computed, reactive } from 'vue';

import { tr, trServer } from '../../../shared/i18n';
import type { ImportReport } from '../../../shared/types';
import Fold from '../../components/Fold.vue';
import { grouped, plural } from '../../format';
import { blockedBy, recognisedBy } from './reasons';

const props = defineProps<{ report: ImportReport }>();

/** Un import peut avoir des milliers de lignes : les premières suffisent, les autres sont à un clic */
const FIRST = 100;
const whole = reactive(new Set<keyof ImportReport>());
/** Combien restent cachées ; pour une poignée, autant tout montrer */
const hidden = ({ key, lines }: Group) =>
  whole.has(key) || lines.length < FIRST * 1.2 ? 0 : lines.length - FIRST;

interface Group {
  key: keyof ImportReport;
  title: string;
  lines: { label: string; id?: number; reason?: string }[];
  /** La raison du serveur, dans nos mots */
  say: (reason: string) => string;
}
const groups = computed(() => {
  const { created, duplicates, blocked, invalid } = props.report;
  const all: Group[] = [
    {
      key: 'created',
      title: plural(created.length, 'client ajouté', 'clients ajoutés'),
      lines: created,
      say: trServer,
    },
    {
      key: 'duplicates',
      title: plural(duplicates.length, 'déjà là', 'déjà là'),
      lines: duplicates,
      say: recognisedBy,
    },
    {
      key: 'blocked',
      title: plural(blocked.length, 'bloqué, à ne plus contacter', 'bloqués, à ne plus contacter'),
      lines: blocked,
      say: blockedBy,
    },
    {
      key: 'invalid',
      title: plural(invalid.length, 'ligne illisible', 'lignes illisibles'),
      lines: invalid,
      say: trServer,
    },
  ];
  return all
    .filter(({ lines }) => lines.length)
    .map((group) => ({
      ...group,
      title: grouped(group.title),
      lines: hidden(group) ? group.lines.slice(0, FIRST) : group.lines,
      others: hidden(group),
    }));
});
</script>

<template>
  <div>
    <Fold
      small
      v-for="{ key, title, lines, others, say } in groups"
      :key="key"
      :name="`import-${key}`"
      :title="title"
    >
      <ul class="list-plain">
        <li v-for="(line, index) in lines" :key="index">
          <RouterLink v-if="line.id" class="link" :to="`/clients/${line.id}`">{{
            line.label
          }}</RouterLink>
          <span v-else>{{ line.label }}</span>
          <small v-if="line.reason">{{ say(line.reason) }}</small>
        </li>
      </ul>
      <button v-if="others" type="button" class="link" @click="whole.add(key)">
        {{ grouped(tr('Voir les {count} autres', { count: others })) }}
      </button>
    </Fold>
    <p v-if="!groups.length" class="muted">{{ tr('Il n’y avait rien à importer.') }}</p>
  </div>
</template>

<style scoped>
ul {
  display: grid;
  gap: var(--s2);
}

li {
  display: grid;
  justify-items: start;
  overflow-wrap: anywhere;
}

small {
  color: var(--muted);
  font-size: var(--fs-14);
}
</style>

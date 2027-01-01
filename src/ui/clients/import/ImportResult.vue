<script setup lang="ts">
/** What became of each line: added, already there, blocked or unreadable */
import { computed, reactive } from 'vue';

import { tr, trServer } from '../../../shared/i18n';
import type { ImportReport } from '../../../shared/types';
import Fold from '../../components/Fold.vue';
import { grouped, plural } from '../../format';
import { blockedBy, recognisedBy } from './reasons';

const props = defineProps<{ report: ImportReport }>();

/** An import can have thousands of lines: the first ones are enough, the others are one click away */
const FIRST = 100;
const whole = reactive(new Set<keyof ImportReport>());
/** How many stay hidden; for a handful, may as well show everything */
const hidden = ({ key, lines }: Group) =>
  whole.has(key) || lines.length < FIRST * 1.2 ? 0 : lines.length - FIRST;

interface Group {
  key: keyof ImportReport;
  title: string;
  lines: { label: string; id?: number; reason?: string }[];
  /** The server's reason, in our words */
  say: (reason: string) => string;
}
const groups = computed(() => {
  const { created, duplicates, blocked, invalid } = props.report;
  const all: Group[] = [
    {
      key: 'created',
      title: plural(created.length, 'client added', 'clients added'),
      lines: created,
      say: trServer,
    },
    {
      key: 'duplicates',
      title: plural(duplicates.length, 'already here', 'already here'),
      lines: duplicates,
      say: recognisedBy,
    },
    {
      key: 'blocked',
      title: plural(blocked.length, 'blocked, do not contact', 'blocked, do not contact'),
      lines: blocked,
      say: blockedBy,
    },
    {
      key: 'invalid',
      title: plural(invalid.length, 'row I couldn’t read', 'rows I couldn’t read'),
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
        {{ grouped(tr('See the other {count}', { count: others })) }}
      </button>
    </Fold>
    <p v-if="!groups.length" class="muted">{{ tr('There was nothing to import.') }}</p>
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

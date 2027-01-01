<script setup lang="ts">
/** What it notes about each place besides its contact details: one line per thing to record, edited in place */
import { nextTick, ref } from 'vue';

import { Icon } from '../../../../sdk/components';
import { tr, trServer } from '../../../../sdk/ui';

import type { DiscoveryEnrichment } from '../../shared/types';
import { isRemovable, MAX_COLUMNS } from './plan';

defineProps<{ disabled: boolean }>();
const model = defineModel<DiscoveryEnrichment[]>({ required: true });

const list = ref<HTMLElement | null>(null);
/** Open line */
const editing = ref<number | null>(null);

async function open(index: number): Promise<void> {
  editing.value = index;
  await nextTick();
  list.value?.querySelector('input')?.focus();
}
/** A line left without a name goes away */
function close(): void {
  editing.value = null;
  model.value = model.value.filter(({ label }) => label.trim());
}
function add(): void {
  const index = model.value.length;
  // Empty key: the server derives it from the name
  model.value = [...model.value, { key: '', label: '', description: '' }];
  void open(index);
}
function set(index: number, change: Partial<DiscoveryEnrichment>): void {
  model.value = model.value.map((column, i) => (i === index ? { ...column, ...change } : column));
}
function remove(index: number): void {
  editing.value = null;
  model.value = model.value.toSpliced(index, 1);
}
</script>

<template>
  <ul ref="list" class="list-plain">
    <li v-for="(column, index) in model" :key="index">
      <form v-if="editing === index && !disabled" class="edit" @submit.prevent="close">
        <input
          :value="column.label"
          type="text"
          maxlength="60"
          :aria-label="tr('Ce que je note')"
          :placeholder="tr('Par exemple : parking')"
          @input="set(index, { label: ($event.target as HTMLInputElement).value })"
        />
        <input
          :value="column.description"
          type="text"
          maxlength="300"
          :aria-label="tr('Ce que je dois chercher')"
          :placeholder="tr('Ce que je dois chercher')"
          @input="set(index, { description: ($event.target as HTMLInputElement).value })"
        />
        <div class="row">
          <button type="submit" class="btn sm">{{ tr('C’est bon') }}</button>
          <button
            v-if="isRemovable(column)"
            type="button"
            class="btn danger sm"
            @click="remove(index)"
          >
            {{ tr('Retirer') }}
          </button>
        </div>
      </form>
      <div v-else class="row nowrap">
        <span class="grow"
          ><strong>{{ trServer(column.label) }}</strong
          ><span v-if="column.description" class="muted small">{{
            trServer(column.description)
          }}</span></span
        >
        <button
          v-if="!disabled && editing === null"
          type="button"
          class="btn ghost icon sm"
          :aria-label="tr('Corriger {name}', { name: trServer(column.label) })"
          :title="tr('Corriger {name}', { name: trServer(column.label) })"
          @click="open(index)"
        >
          <Icon name="edit" :size="16" />
        </button>
      </div>
    </li>
  </ul>
  <button
    v-if="!disabled && editing === null && model.length < MAX_COLUMNS"
    type="button"
    class="btn ghost sm add"
    @click="add"
  >
    <Icon name="plus" :size="16" />{{ tr('Noter autre chose') }}
  </button>
</template>

<style scoped>
li {
  padding: 7px 0;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

li > .row {
  min-height: 34px;
}

strong {
  display: block;
  font-weight: 500;
}

.edit {
  display: grid;
  gap: 8px;
  padding: 4px 0 8px;
}

.add {
  margin: 6px 0 0 -10px;
}
</style>

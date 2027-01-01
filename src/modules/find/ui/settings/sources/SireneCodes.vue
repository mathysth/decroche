<script setup lang="ts">
/** Activity codes added by hand, on top of those of the chosen place types, and how far to read the responses */
import { ref } from 'vue';

import { Icon, InputCell } from '../../../../../sdk/components';
import { kindLabel, toast, tr, useAction, wholeNumber } from '../../../../../sdk/ui';

import type { SireneNafRule, SourcesConfig } from '../../../shared/types';
import SireneCodeDialog from './SireneCodeDialog.vue';
import { codeText } from './terms';
import type { SourcesChange } from './use-sources';

const props = defineProps<{
  config: SourcesConfig;
  save: (change: SourcesChange) => Promise<void>;
}>();
const { run } = useAction();

const saveRules = (change: (rules: SireneNafRule[]) => SireneNafRule[]) =>
  props.save(({ sirene }) => ({ sirene: { ...sirene, naf: change(sirene.naf) } }));

/** As many as the server accepts */
const MAX = 20;

/** Code being written: its place in the list, or the end for a new one */
const editing = ref<number | null>(null);
async function put(rule: SireneNafRule): Promise<void> {
  const at = editing.value!;
  await saveRules((rules) => [...rules.slice(0, at), rule, ...rules.slice(at + 1)]);
  editing.value = null;
  toast(tr('Noted'));
}

async function remove(at: number): Promise<void> {
  const rule = props.config.sirene.naf[at]!;
  const done = await run('remove', () =>
    saveRules((rules) => rules.filter((_, index) => index !== at)).then(() => true),
  );
  if (done)
    toast(tr('Removed from the list'), 'ok', undefined, {
      label: tr('Cancel'),
      run: () => void run('undo', () => saveRules((rules) => rules.toSpliced(at, 0, rule))),
    });
}
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Search for other companies too') }}</h2>
    <p class="muted">
      {{ tr('By their activity code, like 59.20Z. The list is on the Insee website.') }}
    </p>
    <ul class="cells">
      <li v-for="(rule, index) in config.sirene.naf" :key="index" class="cell rule">
        <span class="label">
          {{ codeText(rule) }}
          <small>{{ kindLabel(rule.entityType) }}</small>
        </span>
        <button type="button" class="btn ghost" @click="editing = index">
          {{ tr('Edit') }}
        </button>
        <button
          type="button"
          class="btn ghost icon"
          :aria-label="tr('Remove {value}', { value: rule.code })"
          @click="remove(index)"
        >
          <Icon name="trash" :size="18" />
        </button>
      </li>
      <li class="cell">
        <p v-if="config.sirene.naf.length >= MAX" class="muted full">
          {{ tr('{max} at most: remove one to add another.', { max: MAX }) }}
        </p>
        <button v-else type="button" class="btn" @click="editing = config.sirene.naf.length">
          <Icon name="plus" :size="17" />{{ tr('Add a code') }}
        </button>
      </li>
    </ul>

    <div class="cells pages">
      <InputCell
        :label="tr('Pages read per request')"
        :hint="tr('25 companies per page. More pages: more complete, slower.')"
        :value="String(config.sirene.maxPagesPerQuery)"
        :save="
          (text) =>
            save(({ sirene }) => ({
              sirene: { ...sirene, maxPagesPerQuery: wholeNumber(text, 1, 40) },
            }))
        "
      />
    </div>

    <SireneCodeDialog
      v-if="editing !== null"
      :rule="config.sirene.naf[editing] ?? null"
      :submit="put"
      @close="editing = null"
    />
  </section>
</template>

<style scoped>
.muted {
  margin-bottom: var(--s3);
}

.full {
  margin: 0;
}

.rule {
  gap: var(--s2);
  padding-right: var(--s2);
}

.pages {
  margin-top: var(--s4);
}
</style>

<script setup lang="ts">
/** Codes d'activité ajoutés à la main, en plus de ceux des types de lieux choisis, et jusqu'où lire les réponses */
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

/** Autant que le serveur en accepte */
const MAX = 20;

/** Code en cours d'écriture : sa place dans la liste, ou la fin pour un nouveau */
const editing = ref<number | null>(null);
async function put(rule: SireneNafRule): Promise<void> {
  const at = editing.value!;
  await saveRules((rules) => [...rules.slice(0, at), rule, ...rules.slice(at + 1)]);
  editing.value = null;
  toast(tr('C’est noté'));
}

async function remove(at: number): Promise<void> {
  const rule = props.config.sirene.naf[at]!;
  const done = await run('remove', () =>
    saveRules((rules) => rules.filter((_, index) => index !== at)).then(() => true),
  );
  if (done)
    toast(tr('Retiré de la liste'), 'ok', undefined, {
      label: tr('Annuler'),
      run: () => void run('undo', () => saveRules((rules) => rules.toSpliced(at, 0, rule))),
    });
}
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Chercher d’autres entreprises en plus') }}</h2>
    <p class="muted">
      {{ tr('Par leur code d’activité, comme 59.20Z. La liste est sur le site de l’Insee.') }}
    </p>
    <ul class="cells">
      <li v-for="(rule, index) in config.sirene.naf" :key="index" class="cell rule">
        <span class="label">
          {{ codeText(rule) }}
          <small>{{ kindLabel(rule.entityType) }}</small>
        </span>
        <button type="button" class="btn ghost" @click="editing = index">
          {{ tr('Modifier') }}
        </button>
        <button
          type="button"
          class="btn ghost icon"
          :aria-label="tr('Retirer {value}', { value: rule.code })"
          @click="remove(index)"
        >
          <Icon name="trash" :size="18" />
        </button>
      </li>
      <li class="cell">
        <p v-if="config.sirene.naf.length >= MAX" class="muted full">
          {{ tr('{max} au plus : enlèves-en un pour en ajouter.', { max: MAX }) }}
        </p>
        <button v-else type="button" class="btn" @click="editing = config.sirene.naf.length">
          <Icon name="plus" :size="17" />{{ tr('Ajouter un code') }}
        </button>
      </li>
    </ul>

    <div class="cells pages">
      <InputCell
        :label="tr('Pages lues par demande')"
        :hint="tr('25 entreprises par page. Plus de pages : plus complet, plus lent.')"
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

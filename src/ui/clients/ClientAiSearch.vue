<script setup lang="ts">
import { ref } from 'vue';

import { tr } from '../../shared/i18n';
import FormDialog from '../components/FormDialog.vue';
import { searchWithAi } from './list';

const props = defineProps<{ initial: string }>();
const emit = defineEmits<{ close: [] }>();
const query = ref(props.initial);
const mode = ref<'filters' | 'records'>('records');

async function submit(): Promise<void> {
  await searchWithAi(query.value.trim(), mode.value);
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="tr('Recherche IA')"
    :submit-label="mode === 'filters' ? tr('Appliquer les filtres') : tr('Chercher')"
    :submit="submit"
    :disabled="!query.trim()"
    @close="emit('close')"
  >
    <fieldset class="modes">
      <legend class="sr-only">{{ tr('Recherche IA') }}</legend>
      <label>
        <input v-model="mode" type="radio" value="records" />
        <span
          ><strong>{{ tr('Chercher dans les fiches') }}</strong
          ><br />
          <small class="muted">{{
            tr('Sélectionne les clients pertinents à partir de leurs fiches et notes.')
          }}</small>
        </span>
      </label>
      <label>
        <input v-model="mode" type="radio" value="filters" />
        <span
          ><strong>{{ tr('Créer des filtres') }}</strong
          ><br />
          <small class="muted">{{
            tr('Applique les critères. Les nouveaux clients qui y répondent s’ajoutent tout seuls.')
          }}</small>
        </span>
      </label>
    </fieldset>
    <textarea
      v-model="query"
      :aria-label="tr('Quels clients veux-tu trouver ?')"
      :placeholder="tr('Quels clients veux-tu trouver ?')"
      maxlength="1000"
      rows="3"
      required
    ></textarea>
    <small class="muted">{{
      tr('Ta recherche reste gardée : tu peux la quitter et y revenir.')
    }}</small>
  </FormDialog>
</template>

<style scoped>
.modes {
  display: grid;
  gap: var(--s2);
  margin: 0;
  padding: 0;
  border: 0;
}

.modes label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: var(--s3);
  padding: var(--s3) var(--s4);
  border: 1px solid var(--line-strong);
  border-radius: var(--r);
  cursor: pointer;
  transition:
    background-color var(--t-fast) var(--ease),
    border-color var(--t-fast) var(--ease);
}

.modes label:hover,
.modes label:has(input:checked) {
  background: var(--sunken);
}

.modes label:has(input:checked) {
  border-color: var(--line-control);
}

.modes input {
  appearance: none;
  display: grid;
  place-items: center;
  width: 18px;
  min-width: 18px;
  height: 18px;
  min-height: 18px;
  margin: 2px 0 0;
  padding: 0;
  border: 1.5px solid var(--line-control);
  border-radius: 50%;
  background: var(--surface);
  color: var(--primary);
  cursor: pointer;
}

.modes input:checked::after {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  content: '';
}

@media (forced-colors: active) {
  .modes input {
    appearance: auto;
  }
}
</style>

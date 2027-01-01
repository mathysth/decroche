<script setup>
/** A competitor: its name, its website, who it is for. With a website, the AI starts reading it right away. */
import { computed, reactive } from 'vue';
import { core, t, useAsync } from 'decroche';

import { saveCompetitor } from '../store.js';

const props = defineProps({ competitor: Object });
const emit = defineEmits(['saved', 'close']);

const form = reactive({
  name: props.competitor?.name ?? '',
  website: props.competitor?.website ?? '',
  kind: props.competitor?.kind ?? null,
});
const { data: known } = useAsync(() => core.clients.kinds(), []);
/** Only one kind of client: nothing to choose */
const kinds = computed(() =>
  known.value.length > 1 ? [...known.value, { key: 'both', label: t('All') }] : [],
);

const submit = async () => emit('saved', await saveCompetitor(props.competitor, form));
</script>

<template>
  <Dialog
    :title="competitor ? t('Edit {name}', { name: competitor.name }) : t('New competitor')"
    :hint="
      competitor ? undefined : t('With their website, I fill in their page while you carry on.')
    "
    :submit-label="competitor ? t('Save') : t('Add')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Name')">
      <input
        v-model="form.name"
        maxlength="80"
        autocomplete="off"
        :placeholder="t('For example: Privateaser')"
        required
      />
    </Field>
    <Field :label="t('Their website (optional)')">
      <input
        v-model="form.website"
        maxlength="500"
        inputmode="url"
        autocapitalize="off"
        autocomplete="off"
        placeholder="privateaser.com"
      />
    </Field>
    <Field v-if="kinds.length" :label="t('Who is it for? (optional)')" group>
      <div class="chips" role="group" :aria-label="t('Who is it for? (optional)')">
        <button
          v-for="{ key, label } in kinds"
          :key="key"
          type="button"
          class="chip sm"
          :aria-pressed="form.kind === key"
          @click="form.kind = form.kind === key ? null : key"
        >
          {{ label }}
        </button>
      </div>
    </Field>
  </Dialog>
</template>

<script setup>
/** A clause: write it, reuse it from another contract, or let the AI draft it */
import { computed, ref } from 'vue';
import { core, t } from 'decroche';

import { CLAUSE_MAX } from '../contracts.js';
import { CLAUSE_LABELS } from '../texts.js';
import WriteDialog from './WriteDialog.vue';

const text = defineModel({ type: String, required: true });
const props = defineProps({
  clause: { type: String, required: true },
  template: { type: Object, default: null },
  /** What the contract covers, for the AI */
  sold: { type: String, required: true },
  clientId: { type: Number, default: null },
});
const emit = defineEmits(['template']);
const writing = ref(false);

const actions = computed(() =>
  [
    text.value.trim() &&
      text.value !== props.template?.text && {
        key: 'keep',
        label: t('Save as template'),
        icon: 'bookmark',
      },
    props.template &&
      text.value !== props.template.text && {
        key: 'use',
        label: t('Use the template'),
        icon: 'copy',
      },
    props.template && {
      key: 'forget',
      label: t('Delete template'),
      icon: 'trash',
      danger: true,
    },
  ].filter(Boolean),
);
async function replace(next) {
  const sure =
    !text.value.trim() ||
    (await core.ui.confirm({
      title: t('Replace this clause’s text?'),
      yes: t('Replace'),
    }));
  if (sure) text.value = next;
  return sure;
}
async function act(key) {
  if (key === 'use') return replace(props.template.text);
  const { id } = props.template ?? {};
  const collection = 'templates';
  const sure =
    !id ||
    (await core.ui.confirm({
      title:
        key === 'keep' ? t('Replace this clause template?') : t('Delete this clause template?'),
      text: t('This applies to your next contracts.'),
      yes: key === 'keep' ? t('Replace') : t('Delete'),
      danger: key === 'forget',
    }));
  if (!sure) return;
  try {
    const data = { field: props.clause, text: text.value };
    if (key === 'forget') await core.data.remove({ collection, id });
    else if (id) await core.data.update({ collection, id, data });
    else await core.data.create({ collection, data });
    core.ui.toast({ text: key === 'keep' ? t('Template saved') : t('Template deleted') });
    emit('template');
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  }
}
</script>

<template>
  <section>
    <EditableText
      :title="CLAUSE_LABELS[clause]"
      :placeholder="t('Click to write.')"
      :value="text"
      :maxlength="CLAUSE_MAX"
      @save="text = $event ?? ''"
    />
    <div class="row">
      <button type="button" class="btn sm" @click="writing = true">
        {{ t('Write with AI') }}
      </button>
      <Menu
        v-if="actions.length"
        :items="actions"
        icon="more"
        :aria-label="t('Template for this clause')"
        button-class="btn ghost icon sm"
        @select="act"
      />
    </div>
    <WriteDialog
      v-if="writing"
      :clause="clause"
      :current="text"
      :sold="sold"
      :client-id="clientId"
      :use="replace"
      @close="writing = false"
    />
  </section>
</template>

<style scoped>
.row {
  margin-top: var(--s2);
}
</style>

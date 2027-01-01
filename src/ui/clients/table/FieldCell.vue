<script setup lang="ts">
/**
 * A product's field for a client: a link opens, a text is read, and either one is filled in place. Enter or ↓ moves to
 * the next client. We don't sell them this product: the cell is empty.
 */
import { computed, nextTick, ref, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import { safeUrl } from '../../../shared/safe-url';
import type { LeadSummary } from '../../../shared/types';
import Icon from '../../components/Icon.vue';
import { leadName, pageLabel } from '../../leads';
import { fieldValue, type Filling } from './columns';
import { cellOf, editing, fill, forgetTyped, typedIn } from './fill';

const props = defineProps<{ lead: LeadSummary; filling: Filling }>();
const emit = defineEmits<{
  /** Write the same field for the next client, or the previous one */
  next: [by: 1 | -1];
}>();

const cell = computed(() => cellOf(props.lead, props.filling));
const isEditing = computed(() => editing.value === cell.value);
const saved = computed(() => fieldValue(props.lead, props.filling));
const typed = computed(() => typedIn(cell.value));
const value = computed(() => typed.value?.value ?? saved.value);
const isLink = computed(() => props.filling.field.type === 'link');
const link = computed(() => (isLink.value ? safeUrl(value.value) : null));

const root = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const draft = ref('');
watch(isEditing, (on) => on && (draft.value = value.value ?? ''), { immediate: true });
watch(
  input,
  (element) => {
    element?.focus();
    element?.select();
  },
  { flush: 'post' },
);

function commit(): void {
  // Enter closes the field, which then loses focus: saved only once
  if (!isEditing.value) return;
  editing.value = '';
  const text = draft.value.trim();
  const failed = !!typed.value?.error;
  if (failed && text === saved.value) forgetTyped(cell.value);
  else if (failed || text !== value.value) fill(props.lead, props.filling, text);
}
function onBlur(): void {
  // Gone to copy the link in another window: the cell waits for it
  if (document.hasFocus()) commit();
}
async function onKey(event: KeyboardEvent): Promise<void> {
  const back = event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey);
  if (!back && !['ArrowDown', 'Enter', 'Escape'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Escape') {
    editing.value = '';
    if (typed.value?.error) forgetTyped(cell.value);
  } else {
    commit();
    emit('next', back ? -1 : 1);
  }
  // No client after: the keyboard stays on this cell
  await nextTick();
  if (document.activeElement === document.body)
    root.value?.querySelector<HTMLElement>('a, button')?.focus();
}
</script>

<template>
  <td v-if="value === null"></td>
  <td v-else ref="root" class="fillable" @click.stop="editing = cell">
    <input
      v-if="isEditing"
      ref="input"
      v-model="draft"
      type="text"
      :inputmode="isLink ? 'url' : undefined"
      maxlength="2000"
      autocomplete="off"
      spellcheck="false"
      :aria-label="`${filling.field.label}, ${leadName(lead)}`"
      :aria-invalid="!!typed?.error || undefined"
      :placeholder="isLink ? 'https://…' : tr('À remplir')"
      @keydown="onKey"
      @blur="onBlur"
    />
    <button v-else-if="!value" type="button" class="value empty">{{ tr('À remplir') }}</button>
    <span v-else-if="link" class="linked">
      <a
        class="link ellipsis"
        :href="link"
        target="_blank"
        rel="noopener noreferrer"
        :title="link"
        @click.stop
        >{{ pageLabel(link) }}</a
      >
      <button
        type="button"
        class="pencil"
        :aria-label="tr('Modifier : {label}', { label: filling.field.label })"
        :title="tr('Modifier')"
      >
        <Icon name="edit" :size="15" />
      </button>
    </span>
    <button v-else type="button" class="value ellipsis" :title="value">{{ value }}</button>
    <p v-if="typed?.error" class="refused">{{ typed.error }}</p>
  </td>
</template>

<style scoped>
.fillable {
  cursor: text;
}

.value {
  display: block;
  width: 100%;
  padding: 6px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: text;
}

.empty {
  color: var(--muted);
}

.fillable:hover .empty {
  color: var(--text);
}

/* The text doesn't move when you start typing */
input[type='text'] {
  width: calc(100% + 20px);
  height: 36px;
  margin: 0 -10px;
  padding: 0 10px;
  border-radius: var(--r-sm);
  background: var(--surface);
  font-size: var(--fs-14);
}

.linked {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pencil {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--muted);
  opacity: 0;
  cursor: pointer;
}

.fillable:hover .pencil,
.pencil:focus-visible {
  opacity: 1;
}

.pencil:hover {
  background: var(--raised);
  color: var(--text);
}

.refused {
  padding-bottom: 6px;
  color: var(--danger);
  font-size: var(--fs-13);
  line-height: 1.3;
  white-space: normal;
}

@media (hover: none) {
  .pencil {
    width: 44px;
    height: 44px;
    opacity: 1;
  }
}
</style>

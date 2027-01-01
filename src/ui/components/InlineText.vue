<script setup lang="ts">
/**
 * Value editable in place: click to edit, Enter to save, Escape to cancel. With the keyboard, focus returns to where it
 * came from. When a click already does something else (copy a number, open a site), the content goes in the slot and a
 * pencil opens the input.
 */
import { nextTick, ref } from 'vue';

import Icon from './Icon.vue';
import { tr } from '../../shared/i18n';

const props = withDefaults(
  defineProps<{
    value: string | null;
    label: string;
    placeholder?: string;
    disabled?: boolean;
    maxlength?: number;
    inputmode?: 'text' | 'email' | 'tel' | 'numeric' | 'decimal';
  }>(),
  { placeholder: tr('À compléter'), disabled: false, maxlength: 300, inputmode: 'text' },
);
const emit = defineEmits<{ save: [value: string] }>();

const editing = ref(false);
const draft = ref('');
const input = ref<HTMLInputElement | null>(null);
const opener = ref<HTMLButtonElement | null>(null);

async function start(): Promise<void> {
  if (props.disabled) return;
  draft.value = props.value ?? '';
  editing.value = true;
  await nextTick();
  input.value?.focus();
  input.value?.select();
}

function commit(): void {
  if (!editing.value) return;
  editing.value = false;
  if (draft.value.trim() !== (props.value ?? '').trim()) emit('save', draft.value.trim());
}

/** Enter or Escape: the input disappears, and without this focus would go back to the top of the page */
async function close(end: () => void): Promise<void> {
  end();
  await nextTick();
  opener.value?.focus();
}
</script>

<template>
  <input
    v-if="editing"
    ref="input"
    v-model="draft"
    class="inline-input"
    :aria-label="label"
    :maxlength="maxlength"
    :inputmode="inputmode"
    @keydown.enter.prevent="close(commit)"
    @keydown.esc.stop.prevent="close(() => (editing = false))"
    @blur="commit"
  />
  <span v-else-if="value && $slots.default" class="shown">
    <slot />
    <button
      ref="opener"
      type="button"
      class="change"
      :disabled="disabled"
      :aria-label="tr('Modifier : {label}', { label })"
      :title="tr('Modifier')"
      @click="start"
    >
      <Icon name="edit" :size="15" />
    </button>
  </span>
  <button
    v-else
    ref="opener"
    type="button"
    class="inline-value"
    :class="{ empty: !value }"
    :disabled="disabled"
    :aria-label="tr('Modifier : {label}', { label })"
    @click="start"
  >
    <span class="text">{{ value || placeholder }}</span>
    <Icon name="edit" :size="15" class="pen" />
  </button>
</template>

<style scoped>
.inline-value {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 8px;
  max-width: calc(100% + 16px);
  min-height: 32px;
  margin: 0 -8px;
  padding: 3px 8px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: text;
  transition: background-color var(--t-fast) var(--ease);
}

.inline-value:hover:not(:disabled) {
  background: var(--btn-bg);
}

.inline-value:disabled {
  cursor: default;
}

.text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty .text {
  color: var(--muted);
}

.pen {
  flex: none;
  color: var(--muted);
  opacity: 0;
  transition: opacity var(--t-fast) var(--ease);
}

.inline-value:is(:hover, :focus-visible, .empty) .pen {
  opacity: 1;
}

.inline-input {
  width: 100%;
  min-height: 32px;
}

.shown {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  min-height: 32px;
}

.change {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
  opacity: 0;
}

.change:hover {
  background: var(--btn-bg);
  color: var(--text);
}

.shown:hover .change,
.change:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .pen,
  .change {
    opacity: 1;
  }
}

/* 44 px for touch, without spreading the lines apart */
@media (max-width: 860px) {
  .inline-value,
  .inline-input {
    min-height: 44px;
    margin-block: -6px;
  }

  .change {
    width: 44px;
    height: 44px;
    margin: -7px -7px -7px 0;
  }
}
</style>

<script setup lang="ts" generic="T extends string | number">
/**
 * Dropdown list, in place of the native <select>. Button + `role="listbox"` list rendered in <body>. The button is a
 * `combobox`: a screen reader says its label then its value.
 *
 * Keyboard: Enter, Space or ↓ opens; ↑ ↓ Home End to move; Enter or Space chooses; Escape closes; typing letters jumps
 * to the option starting that way. Beyond eight options (or `searchable`), a search field filters the list; accents and
 * capitals don't count. On a touch screen it waits for a tap: the keyboard would hide the list.
 *
 * Slots: `value` (button content), `option` (rendering of an option) for richer lists (colored status…).
 */
import { computed, nextTick, ref, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import { revealInScrollArea } from '../../scroll';
import { TOUCH_QUERY } from '../../viewport';
import Icon from '../Icon.vue';
import { fold, uid, usePopover } from './popover';

export interface SelectOption<V> {
  value: V;
  label: string;
  hint?: string;
  count?: number;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    modelValue: T | null;
    options: SelectOption<T>[];
    placeholder?: string;
    /** `auto`: search beyond eight options */
    searchable?: boolean | 'auto';
    size?: 'sm' | 'md';
    /** `field`: form field; `pill`: toolbar pill; `bare`: no frame (the parent dresses it) */
    variant?: 'field' | 'pill' | 'bare';
    ariaLabel?: string;
    id?: string;
    disabled?: boolean;
    align?: 'start' | 'end';
    /** Label before the value in a pill: “Sort by: Score” */
    prefix?: string;
  }>(),
  { searchable: 'auto', size: 'md', variant: 'field', placeholder: tr('Choose…'), align: 'start' },
);
const emit = defineEmits<{ 'update:modelValue': [value: T]; change: [value: T] }>();
defineOptions({ inheritAttrs: false });

const trigger = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const searchInput = ref<HTMLInputElement | null>(null);
const box = ref<HTMLElement | null>(null);
const listId = uid('ui-select');
const { open, style, show, hide } = usePopover(trigger, panel, { align: props.align });

const query = ref('');
const active = ref(0);
const withSearch = computed(() =>
  props.searchable === 'auto' ? props.options.length > 8 : props.searchable,
);
const current = computed(() => props.options.find((option) => option.value === props.modelValue));
const visible = computed(() => {
  const q = fold(query.value.trim());
  if (!q) return props.options;
  return props.options.filter((option) => fold(`${option.label} ${option.hint ?? ''}`).includes(q));
});
const optionId = (index: number) => `${listId}-opt-${index}`;
const activeId = computed(() => (active.value < 0 ? undefined : optionId(active.value)));

function firstEnabled(from: number, delta: 1 | -1): number {
  const list = visible.value;
  for (let i = 0, at = from; i < list.length; i += 1, at += delta) {
    const index = (at + list.length) % list.length;
    if (!list[index]?.disabled) return index;
  }
  return -1;
}

async function openList(): Promise<void> {
  if (props.disabled) return;
  query.value = '';
  const index = visible.value.findIndex((option) => option.value === props.modelValue);
  active.value = index >= 0 ? index : firstEnabled(0, 1);
  await show();
  await nextTick();
  if (withSearch.value && !window.matchMedia(TOUCH_QUERY).matches) searchInput.value?.focus();
  else box.value?.focus();
  scrollActive();
}

function choose(option: SelectOption<T> | undefined): void {
  if (!option || option.disabled) return;
  hide();
  if (option.value !== props.modelValue) {
    emit('update:modelValue', option.value);
    emit('change', option.value);
  }
}

function scrollActive(): void {
  void nextTick(() => {
    if (activeId.value) revealInScrollArea(document.getElementById(activeId.value), 'nearest');
  });
}

watch(query, () => {
  active.value = firstEnabled(0, 1);
});

let typed = '';
let typedTimer: number | undefined;
function typeAhead(key: string): void {
  window.clearTimeout(typedTimer);
  typed += fold(key);
  typedTimer = window.setTimeout(() => (typed = ''), 600);
  const index = visible.value.findIndex(
    (option) => !option.disabled && fold(option.label).startsWith(typed),
  );
  if (index >= 0) {
    active.value = index;
    scrollActive();
  }
}

function onTriggerKey(event: KeyboardEvent): void {
  if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
    event.preventDefault();
    void openList();
  }
}

function onListKey(event: KeyboardEvent): void {
  // The page shortcuts (J / K, “/”) must not react while typing in the list
  event.stopPropagation();
  const last = visible.value.length - 1;
  const inSearch = event.target === searchInput.value;
  switch (event.key) {
    case 'ArrowDown':
      active.value = firstEnabled(active.value + 1, 1);
      break;
    case 'ArrowUp':
      active.value = firstEnabled(active.value - 1, -1);
      break;
    case 'Home':
      if (inSearch) return;
      active.value = firstEnabled(0, 1);
      break;
    case 'End':
      if (inSearch) return;
      active.value = firstEnabled(last, -1);
      break;
    case 'Enter':
      if (event.isComposing) return;
      choose(visible.value[active.value]);
      break;
    case 'Escape':
      if (event.isComposing) return;
      hide();
      break;
    case 'Tab':
      // The button takes focus back, then Tab moves to the next field
      hide();
      return;
    default:
      if (inSearch || event.key.length !== 1 || event.metaKey || event.ctrlKey) return;
      if (event.key === ' ' && !typed) choose(visible.value[active.value]);
      else typeAhead(event.key);
  }
  event.preventDefault();
  scrollActive();
}
</script>

<template>
  <button
    :id="id"
    ref="trigger"
    type="button"
    role="combobox"
    class="ui-select"
    v-bind="$attrs"
    :class="[`is-${variant}`, size, { open, placeholder: !current }]"
    aria-haspopup="listbox"
    :aria-expanded="open"
    :aria-controls="open ? listId : undefined"
    :aria-label="ariaLabel"
    :disabled="disabled"
    @click="open ? hide() : openList()"
    @keydown="onTriggerKey"
  >
    <span class="value ellipsis">
      <span v-if="prefix" class="prefix">{{ prefix }}</span>
      <slot name="value" :option="current">{{ current?.label ?? placeholder }}</slot>
    </span>
    <Icon name="chevronDown" :size="14" class="caret" />
  </button>

  <Teleport to="body">
    <div v-if="open" ref="panel" class="ui-pop" :style="style" @keydown="onListKey">
      <label v-if="withSearch" class="pop-search">
        <Icon name="search" :size="14" />
        <input
          ref="searchInput"
          v-model="query"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          :aria-controls="listId"
          aria-expanded="true"
          :aria-activedescendant="activeId"
          :placeholder="tr('Filter…')"
          :aria-label="tr('Filter: {ariaLabel}', { ariaLabel: ariaLabel ?? placeholder })"
        />
      </label>
      <ul
        :id="listId"
        ref="box"
        class="options"
        role="listbox"
        tabindex="-1"
        :aria-label="ariaLabel"
        :aria-activedescendant="activeId"
      >
        <li
          v-for="(option, index) in visible"
          :id="optionId(index)"
          :key="String(option.value)"
          role="option"
          class="opt"
          :class="{ active: index === active, disabled: option.disabled }"
          :aria-selected="option.value === modelValue"
          :aria-disabled="option.disabled || undefined"
          @mousemove="!option.disabled && (active = index)"
          @mousedown.prevent
          @click="choose(option)"
        >
          <span class="opt-text">
            <slot name="option" :option="option">
              <span class="ellipsis">{{ option.label }}</span>
            </slot>
            <span v-if="option.hint" class="opt-hint">{{ option.hint }}</span>
          </span>
          <span v-if="option.count !== undefined" class="opt-count num">{{ option.count }}</span>
          <Icon v-if="option.value === modelValue" name="check" :size="14" class="opt-check" />
        </li>
      </ul>
      <p v-if="!visible.length" class="empty" role="status">{{ tr('Nothing by that name.') }}</p>
    </div>
  </Teleport>
</template>

<style scoped>
.ui-select {
  display: inline-flex;
  align-items: center;
  gap: var(--s2);
  min-width: 0;
  max-width: 100%;
  border: 0;
  background: var(--field-bg);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.ui-select.is-field {
  width: 100%;
  height: var(--control-h);
  padding: 0 13px 0 14px;
  border-radius: var(--r);
}

.ui-select.is-field.sm {
  height: var(--control-h-sm);
  font-size: var(--fs-14);
}

.ui-select.is-pill {
  height: 36px;
  padding: 0 12px 0 14px;
  border-radius: 18px;
  background: var(--btn-bg);
  font-size: var(--fs-14);
  font-weight: 550;
}

.ui-select.is-pill.sm {
  height: 33px;
  border-radius: 17px;
}

.ui-select.is-pill:hover:not(:disabled) {
  background: var(--btn-hover);
}

.ui-select.is-bare {
  height: auto;
  padding: 0;
  background: transparent;
  color: inherit;
}

.ui-select.is-field.open {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.ui-select:disabled {
  color: var(--muted);
  opacity: 0.7;
  cursor: not-allowed;
}

.value {
  flex: 1;
  min-width: 0;
}

.placeholder .value {
  color: var(--muted);
}

.prefix {
  margin-right: 5px;
  color: var(--muted);
  font-weight: 400;
}

.caret {
  flex: none;
  color: var(--muted);
  transition: transform var(--t-fast) var(--ease);
}

.open > .caret {
  transform: rotate(180deg);
}
</style>

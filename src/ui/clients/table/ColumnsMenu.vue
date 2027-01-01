<script setup lang="ts">
/** “Columns”: what the table shows. A product's fields are grouped under its name. */
import { computed, nextTick, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import { usePopover } from '../../components/ui/popover';
import type { Column } from './columns';
import { catalogue, forgetChoices, hasChoices, isColumnShown, showColumn } from './shown';

const trigger = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const { open, style, show, hide } = usePopover(trigger, panel, {
  align: 'end',
  matchWidth: false,
  maxHeight: 560,
});

/** The name isn't offered: without it, you no longer know who it's about */
const groups = computed(() => {
  const byProduct = new Map<string, Column[]>();
  for (const column of catalogue.value.filter(({ key }) => key !== 'name')) {
    const title = column.filling?.product.name ?? '';
    byProduct.set(title, [...(byProduct.get(title) ?? []), column]);
  }
  return [...byProduct].map(([title, columns]) => ({ title, columns }));
});

const focusFirst = () => panel.value?.querySelector('button')?.focus();
async function toggle(): Promise<void> {
  if (open.value) {
    hide();
    return;
  }
  await show();
  await nextTick();
  focusFirst();
}
/** The button that resets everything leaves with this action: the keyboard restarts from the first column */
function reset(): void {
  forgetChoices();
  focusFirst();
}
/** Tab and the arrows cycle through the list, Esc leaves it */
function onKey(event: KeyboardEvent): void {
  const back = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey);
  if (event.key === 'Escape') hide();
  else if (back || event.key === 'ArrowDown' || event.key === 'Tab') {
    const buttons = [...panel.value!.querySelectorAll('button')];
    const at = buttons.findIndex((button) => button === document.activeElement);
    buttons.at((at + (back ? -1 : 1)) % buttons.length)?.focus();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}
</script>

<template>
  <span ref="trigger">
    <button
      type="button"
      class="th-sort"
      aria-haspopup="dialog"
      :aria-expanded="open"
      @click="toggle"
    >
      {{ tr('Colonnes') }}<Icon name="chevronDown" :size="14" />
    </button>
  </span>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="ui-pop choices"
      role="dialog"
      :aria-label="tr('Colonnes')"
      :style="style"
      @keydown="onKey"
    >
      <div class="options">
        <template v-for="group in groups" :key="group.title">
          <p v-if="group.title" class="group-label">{{ group.title }}</p>
          <button
            v-for="column in group.columns"
            :key="column.key"
            type="button"
            class="opt"
            role="checkbox"
            :aria-checked="isColumnShown(column)"
            @click="showColumn(column, !isColumnShown(column))"
          >
            <span class="tick"><Icon v-if="isColumnShown(column)" name="check" :size="13" /></span>
            <span class="ellipsis">{{ column.label }}</span>
          </button>
        </template>
      </div>
      <button v-if="hasChoices" type="button" class="btn sm reset" @click="reset">
        {{ tr('Remettre les colonnes de départ') }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.choices {
  width: 290px;
}

.choices .opt {
  width: 100%;
  border: 0;
  background: none;
  font-family: inherit;
  text-align: left;
}

.choices .opt:is(:hover, :focus-visible) {
  background: var(--sunken);
}

.choices .opt:focus-visible {
  outline-offset: -2px;
}

.tick {
  display: grid;
  flex: none;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: var(--r-xs);
  box-shadow: inset 0 0 0 1.5px var(--line-control);
}

.opt[aria-checked='true'] .tick {
  background: var(--primary);
  box-shadow: none;
  color: var(--on-primary);
}

.reset {
  flex: none;
  margin: 6px;
}
</style>

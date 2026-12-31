<script setup lang="ts">
/**
 * Menu d'actions : un bouton ouvre une liste `role="menu"` (changer le statut d'une sélection, actions
 * secondaires d'une ligne). ↑ ↓ pour se déplacer, Entrée pour lancer, Échap pour fermer. Le bouton se dessine dans le
 * slot `trigger` (reçoit `open` et `toggle`) ou prend `label`.
 */
import { nextTick, ref } from 'vue';

import { revealInScrollArea } from '../../scroll';
import Icon, { type IconName } from '../Icon.vue';
import { uid, usePopover } from './popover';

export interface MenuItem {
  key: string;
  label: string;
  icon?: IconName;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Pastille de couleur (statut) devant le libellé */
  dot?: string;
  /** Trait de séparation avant cet élément */
  separated?: boolean;
  /** Titre d'un groupe qui commence à cet élément */
  group?: string;
  /** Nombre à droite (combien de clients dans une liste) */
  count?: number;
  /** Choix en cours : coché */
  on?: boolean;
}

const props = withDefaults(
  defineProps<{
    items: MenuItem[];
    label?: string;
    icon?: IconName;
    ariaLabel?: string;
    align?: 'start' | 'end';
    disabled?: boolean;
    buttonClass?: string;
    /** Titre en tête de la liste */
    heading?: string;
  }>(),
  { align: 'start', buttonClass: 'btn' },
);
const emit = defineEmits<{ select: [key: string] }>();
defineOptions({ inheritAttrs: false });

const trigger = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const menuId = uid('ui-menu');
const { open, style, show, hide } = usePopover(trigger, panel, {
  align: props.align,
  matchWidth: false,
  maxHeight: 640,
});
const active = ref(-1);

function enabled(from: number, delta: 1 | -1): number {
  const n = props.items.length;
  for (let i = 0, at = from; i < n; i += 1, at += delta) {
    const index = (at + n) % n;
    if (!props.items[index]?.disabled) return index;
  }
  return -1;
}

async function openMenu(focusFirst = false): Promise<void> {
  if (props.disabled) return;
  active.value = focusFirst ? enabled(0, 1) : -1;
  await show();
  await nextTick();
  panel.value?.focus();
}

function toggle(): void {
  if (open.value) hide();
  else void openMenu();
}

function run(item: MenuItem | undefined): void {
  if (!item || item.disabled) return;
  hide();
  emit('select', item.key);
}

function onTriggerKey(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    void openMenu(true);
  }
}

function onKey(event: KeyboardEvent): void {
  event.stopPropagation();
  if (event.key === 'ArrowDown') active.value = enabled(active.value + 1, 1);
  else if (event.key === 'ArrowUp')
    active.value = enabled(active.value < 0 ? props.items.length - 1 : active.value - 1, -1);
  else if (event.key === 'Home') active.value = enabled(0, 1);
  else if (event.key === 'End') active.value = enabled(props.items.length - 1, -1);
  else if (event.key === 'Enter' || event.key === ' ') run(props.items[active.value]);
  else if (event.key === 'Escape') hide();
  else if (event.key === 'Tab') {
    // Le bouton reprend le focus, puis Tab passe à la suite
    hide();
    return;
  } else return;
  event.preventDefault();
  void nextTick(() =>
    revealInScrollArea(document.getElementById(`${menuId}-${active.value}`), 'nearest'),
  );
}
</script>

<template>
  <span ref="trigger" class="ui-menu-trigger" v-bind="$attrs" @keydown="onTriggerKey">
    <slot name="trigger" :open="open" :toggle="toggle">
      <button
        type="button"
        :class="buttonClass"
        aria-haspopup="menu"
        :aria-expanded="open"
        :aria-controls="open ? menuId : undefined"
        :aria-label="ariaLabel"
        :disabled="disabled"
        @click="toggle"
      >
        <Icon v-if="icon" :name="icon" :size="18" />{{ label
        }}<Icon v-if="label" name="chevronDown" :size="14" class="caret" />
      </button>
    </slot>
  </span>
  <Teleport to="body">
    <div
      v-if="open"
      :id="menuId"
      ref="panel"
      class="ui-pop"
      role="menu"
      :aria-label="ariaLabel ?? label"
      tabindex="-1"
      :aria-activedescendant="active >= 0 ? `${menuId}-${active}` : undefined"
      :style="style"
      @keydown="onKey"
    >
      <p v-if="heading" class="group-label">{{ heading }}</p>
      <template v-for="(item, index) in items" :key="item.key">
        <div v-if="item.separated" class="sep" role="separator"></div>
        <p v-if="item.group" class="group-label">{{ item.group }}</p>
        <div
          :id="`${menuId}-${index}`"
          :role="item.on === undefined ? 'menuitem' : 'menuitemcheckbox'"
          class="opt"
          :aria-checked="item.on"
          :class="{ active: index === active, danger: item.danger, disabled: item.disabled }"
          :aria-disabled="item.disabled || undefined"
          @mousemove="!item.disabled && (active = index)"
          @mousedown.prevent
          @click="run(item)"
        >
          <span v-if="item.dot" class="menu-dot" :style="{ background: item.dot }"></span>
          <Icon v-else-if="item.icon" :name="item.icon" :size="17" />
          <span class="opt-text">
            <span class="ellipsis">{{ item.label }}</span>
            <span v-if="item.hint" class="opt-hint">{{ item.hint }}</span>
          </span>
          <span v-if="item.count !== undefined" class="opt-count">{{ item.count }}</span>
          <Icon v-if="item.on" name="check" :size="15" />
        </div>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
/* Une longue liste (les vues) défile dans le menu au lieu d'en sortir */
.ui-pop {
  overflow-y: auto;
}

.ui-menu-trigger {
  display: inline-flex;
}

.caret {
  margin-left: -2px;
  opacity: 0.7;
}

.menu-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin: 0 4px;
  border-radius: 50%;
}
</style>

<script setup lang="ts">
/** Point de couleur d'un statut ou d'une étiquette : un clic ouvre la palette */
import { computed, nextTick, ref } from 'vue';

import Icon from '../../components/Icon.vue';
import { usePopover } from '../../components/ui/popover';
import { tr } from '../../../shared/i18n';
import { dotOf, PALETTE, sameColor, type Color } from './palette';

const props = defineProps<{
  value: Color;
  label: string;
  /** Couleur de départ, dessinée avec le point de la charte comme partout dans l'application */
  original?: (Color & { dot: string }) | null;
}>();
const emit = defineEmits<{ pick: [color: Color] }>();

const trigger = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const { open, style, show, hide } = usePopover(trigger, panel, { matchWidth: false });
const swatches = computed(() =>
  PALETTE.map((color) =>
    props.original && sameColor(color, props.original)
      ? { ...color, dot: props.original.dot, name: tr('Couleur d’origine') }
      : { ...color, dot: dotOf(color) },
  ),
);
const current = computed(() => swatches.value.find((color) => sameColor(color, props.value)));

async function openPalette(): Promise<void> {
  await show();
  await nextTick();
  const chosen = panel.value?.querySelector<HTMLElement>('[aria-pressed="true"]');
  (chosen ?? panel.value?.querySelector<HTMLElement>('button'))?.focus();
}

function pick({ color, background }: Color): void {
  hide();
  if (!sameColor({ color, background }, props.value)) emit('pick', { color, background });
}

/** Deux rangées de six : les flèches vont d'une couleur à l'autre */
const MOVES: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 };
function onKey(event: KeyboardEvent): void {
  const move = MOVES[event.key];
  if (event.key === 'Escape' || event.key === 'Tab') hide();
  else if (move) {
    const buttons = [...(panel.value?.querySelectorAll('button') ?? [])];
    const index = buttons.findIndex((button) => button === document.activeElement) + move;
    buttons[(index + buttons.length) % buttons.length]?.focus();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="dot-button"
    aria-haspopup="true"
    :aria-expanded="open"
    :aria-label="current ? `${label} (${current.name})` : label"
    @click="open ? hide() : openPalette()"
  >
    <span class="dot" :style="{ background: current?.dot ?? dotOf(value) }"></span>
  </button>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="ui-pop palette"
      role="group"
      :aria-label="tr('Couleurs')"
      :style="style"
      @keydown="onKey"
    >
      <button
        v-for="color in swatches"
        :key="color.name"
        type="button"
        class="swatch"
        :aria-label="color.name"
        :title="color.name"
        :aria-pressed="sameColor(color, value)"
        :style="{ background: color.dot }"
        @click="pick(color)"
      >
        <Icon v-if="sameColor(color, value)" name="check" :size="16" />
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.dot-button {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--control-h);
  height: var(--control-h);
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.dot-button:hover,
.dot-button[aria-expanded='true'] {
  background: var(--btn-bg);
}

.dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
}

.palette {
  display: grid;
  grid-template-columns: repeat(6, var(--control-h-sm));
  gap: var(--s2);
  padding: var(--s3);
}

.swatch {
  display: grid;
  place-items: center;
  width: var(--control-h-sm);
  height: var(--control-h-sm);
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--on-primary);
  cursor: pointer;
}

@media (max-width: 860px) {
  .palette {
    grid-template-columns: repeat(6, 1fr);
    justify-items: center;
  }

  .swatch {
    width: var(--control-h);
    height: var(--control-h);
  }
}
</style>

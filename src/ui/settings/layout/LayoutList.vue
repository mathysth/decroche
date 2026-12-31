<script setup lang="ts">
/** Les éléments d'un endroit : leur place, leur nom, montrés ou non. Chaque changement s'enregistre tout de suite. */
import { computed, ref } from 'vue';

import {
  ALWAYS_SHOWN,
  LAYOUT_LABEL_MAX,
  type LayoutArea,
  type LayoutEntry,
  type LayoutOwner,
  type Placed,
} from '../../../shared/layout';
import { tr } from '../../../shared/i18n';
import InlineText from '../../components/InlineText.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { arranged, saveLayout } from '../../layout/arrangement';
import { useAction } from '../shared/action';
import Grip from '../shared/Grip.vue';
import { useReorder } from '../shared/reorder';

const props = defineProps<{ owner: LayoutOwner; area: LayoutArea; items: readonly Placed[] }>();
const { run } = useAction();

const current = computed(() => arranged(props.owner, props.area, props.items));
/** Nom avant ce choix : celui du code pour l'équipe, celui de l'équipe pour soi */
const originals = computed(() => {
  const before = props.owner === 'mine' ? arranged('team', props.area, props.items) : props.items;
  return new Map(before.map(({ key, label }) => [key, label]));
});

/** Tout l'endroit part à chaque fois : ce qui n'a jamais été touché garde alors sa place */
const save = (change: (entries: LayoutEntry[]) => LayoutEntry[]): Promise<boolean> =>
  run('save', async () => {
    const entries = current.value.map(({ key, label, renamed, hidden }) => ({
      key,
      ...(renamed ? { label } : {}),
      ...(hidden ? { hidden } : {}),
    }));
    await saveLayout(props.owner, props.area, change(entries));
    return true;
  }).then(Boolean);
const patch = (key: string, fields: Partial<LayoutEntry>) =>
  save((entries) => entries.map((entry) => (entry.key === key ? { ...entry, ...fields } : entry)));
/** Vide, ou son nom de départ : il le reprend, et suit de nouveau la langue de chacun */
const rename = (key: string, label: string) =>
  patch(key, { label: label === originals.value.get(key) ? '' : label });

const list = ref<{ $el: HTMLElement } | null>(null);
const { order, dragging, grab, nudge } = useReorder(
  () => current.value.map(({ key }) => key),
  computed(() => list.value?.$el ?? null),
  (keys) =>
    save((entries) => keys.flatMap((key) => entries.find((entry) => entry.key === key) ?? [])),
);
const rows = computed(() =>
  order.value.flatMap((key) => current.value.find((item) => item.key === key) ?? []),
);
const locked = (key: string) => ALWAYS_SHOWN[props.area].includes(key);

const announced = ref('');
async function onNudge(event: KeyboardEvent, key: string, name: string): Promise<void> {
  await nudge(event, key);
  if (event.defaultPrevented)
    announced.value = tr('{name}, place {place} sur {total}', {
      name,
      place: order.value.indexOf(key) + 1,
      total: order.value.length,
    });
}
</script>

<template>
  <TransitionGroup ref="list" tag="ul" name="swap" class="cells" :class="{ sorting: dragging }">
    <li
      v-for="item in rows"
      :key="item.key"
      class="cell item"
      :class="{ dragging: dragging === item.key }"
      :data-key="item.key"
    >
      <Grip
        :name="item.label"
        :dragging="dragging === item.key"
        @grab="grab($event, item.key)"
        @nudge="onNudge($event, item.key, item.label)"
      />
      <div class="label" :class="{ muted: item.hidden }">
        <InlineText
          :value="item.label"
          :label="tr('Nom de {name}', { name: item.label })"
          :maxlength="LAYOUT_LABEL_MAX"
          @save="rename(item.key, $event)"
        />
        <small v-if="item.renamed">{{
          tr('« {name} » au départ', { name: originals.get(item.key) ?? '' })
        }}</small>
        <small v-if="locked(item.key)">{{ tr('Toujours montré') }}</small>
      </div>
      <UiSwitch
        v-if="!locked(item.key)"
        :model-value="!item.hidden"
        :aria-label="tr('Montrer {name}', { name: item.label })"
        @update:model-value="patch(item.key, { hidden: !$event })"
      />
    </li>
  </TransitionGroup>
  <p class="sr-only" aria-live="polite">{{ announced }}</p>
</template>

<style scoped>
.item {
  gap: var(--s2);
  padding-left: var(--s2);
}

.item.dragging {
  z-index: 1;
  background: var(--raised);
}

.sorting {
  user-select: none;
}

.swap-move {
  transition: transform var(--t-mid) var(--ease);
}
</style>

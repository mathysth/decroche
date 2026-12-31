<script setup lang="ts">
/** Les réponses d'un choix : une couleur, un nom, leur ordre. Entrée passe à la suivante. */
import { computed, nextTick, ref } from 'vue';

import { ColorPicker, Grip, Icon } from '../../../../sdk/components';
import { STATUS_PALETTE, tr, useReorder } from '../../../../sdk/ui';

import { colorAt, isKept, LIMITS, newId, type Choice } from '../../shared/definition';

const props = defineProps<{
  /** Déjà enregistrées : retirées, elles restent sur ce qui les porte */
  saved: readonly Choice[];
}>();
const model = defineModel<Choice[]>({ required: true });

const shown = computed(() => model.value.filter(isKept));
const removed = computed(() => model.value.filter((choice) => !isKept(choice)));
const list = ref<HTMLElement | null>(null);
const { order, dragging, grab, nudge } = useReorder(
  () => shown.value.map(({ id }) => id),
  list,
  async (ids) => {
    model.value = [...ids.map((id) => shown.value.find((one) => one.id === id)!), ...removed.value];
    return true;
  },
);
const ordered = computed(() =>
  order.value.flatMap((id) => shown.value.find((choice) => choice.id === id) ?? []),
);

const change = (id: string, next: Partial<Choice>) =>
  (model.value = model.value.map((choice) => (choice.id === id ? { ...choice, ...next } : choice)));
const inputs = () => [...(list.value?.querySelectorAll<HTMLInputElement>('input') ?? [])];
async function add(): Promise<void> {
  if (shown.value.length >= LIMITS.choices) return;
  model.value = [
    ...shown.value,
    { id: newId('c'), label: '', color: colorAt(shown.value.length) },
    ...removed.value,
  ];
  await nextTick();
  inputs().at(-1)?.focus();
}
function onEnter(event: KeyboardEvent): void {
  if (event.isComposing) return;
  event.preventDefault();
  const all = inputs();
  const next = all[all.indexOf(event.target as HTMLInputElement) + 1];
  if (next) next.focus();
  else if ((event.target as HTMLInputElement).value.trim()) void add();
}
function remove({ id }: Choice): void {
  if (props.saved.some((choice) => choice.id === id)) change(id, { removed: true });
  else model.value = model.value.filter((choice) => choice.id !== id);
}
const putBack = (id: string) =>
  (model.value = model.value.map(({ removed: gone, ...choice }) =>
    choice.id === id || !gone ? choice : { ...choice, removed: true as const },
  ));
if (!shown.value.length) void add();
</script>

<template>
  <div class="field" role="group" :aria-label="tr('Réponses possibles')">
    <span class="label">{{ tr('Réponses possibles') }}</span>
    <ul ref="list" class="list-plain">
      <li
        v-for="(choice, index) in ordered"
        :key="choice.id"
        :data-key="choice.id"
        :class="{ dragging: dragging === choice.id }"
      >
        <Grip
          :name="choice.label || tr('Réponse {rank}', { rank: index + 1 })"
          :dragging="dragging === choice.id"
          @grab="grab($event, choice.id)"
          @nudge="nudge($event, choice.id)"
        />
        <ColorPicker
          :value="STATUS_PALETTE[choice.color]!"
          :label="tr('Couleur de {name}', { name: choice.label })"
          @pick="
            ({ color, background }) =>
              change(choice.id, {
                color: STATUS_PALETTE.findIndex(
                  (one) => one.color === color && one.background === background,
                ),
              })
          "
        />
        <input
          :value="choice.label"
          :maxlength="LIMITS.name"
          autocomplete="off"
          :aria-label="tr('Réponse {rank}', { rank: index + 1 })"
          @input="change(choice.id, { label: ($event.target as HTMLInputElement).value })"
          @keydown.enter="onEnter"
        />
        <button
          type="button"
          class="btn ghost icon"
          :aria-label="tr('Retirer {name}', { name: choice.label })"
          @click="remove(choice)"
        >
          <Icon name="x" :size="17" />
        </button>
      </li>
    </ul>
    <div>
      <button type="button" class="btn sm" :disabled="shown.length >= LIMITS.choices" @click="add">
        <Icon name="plus" :size="16" />{{ tr('Ajouter une réponse') }}
      </button>
    </div>
    <p v-if="removed.length" class="muted small">
      {{ tr('Retirées, gardées là où elles servent déjà :') }}
      <template v-for="(choice, index) in removed" :key="choice.id"
        >{{ index ? ', ' : ''
        }}<button
          type="button"
          class="link"
          :aria-label="tr('Remettre {name}', { name: choice.label })"
          @click="putBack(choice.id)"
        >
          {{ choice.label }}
        </button></template
      >
    </p>
  </div>
</template>

<style scoped>
li {
  display: flex;
  align-items: center;
  min-height: 46px;
}

li input {
  flex: 1;
  margin: 0 4px;
}

.dragging {
  opacity: 0.6;
}
</style>

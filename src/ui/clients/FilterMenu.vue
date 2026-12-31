<script setup lang="ts">
/**
 * Filtrer sans taper : on choisit quoi, puis la valeur. Écrire dans le champ cherche dans toutes les valeurs à la
 * fois (« lyon », « resto »). Rien ne se ferme quand on coche : on voit la liste changer derrière.
 */
import { computed, nextTick, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import Icon from '../components/Icon.vue';
import { fold, uid, usePopover } from '../components/ui/popover';
import { exceptLabel } from '../filter-labels';
import { clearFilters, criteria, filterCount, sorts, type Choice } from './criteria';
import { isReversed, sort, sortBy } from './list';
import { revealInScrollArea } from '../scroll';

interface Line {
  key: string;
  label: string;
  /** Ce qui est choisi, à droite du nom d'un filtre */
  value?: string;
  count?: number;
  on?: boolean;
  dot?: string;
  inner?: boolean;
  opens?: boolean;
  /** Trait avant cette ligne */
  separated?: boolean;
  run: () => void;
  /** Écarté de la liste */
  off?: boolean;
  exclude?: () => void;
}

const trigger = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const field = ref<HTMLInputElement | null>(null);
const { open, style, show, hide } = usePopover(trigger, panel, {
  align: 'end',
  matchWidth: false,
  maxHeight: 520,
});
const listId = uid('filters');

const SORT = 'sort';
const inside = ref('');
const text = ref('');
const active = ref(0);

const criterion = computed(() => criteria.value.find((item) => item.key === inside.value) ?? null);
const heading = computed(() => (inside.value === SORT ? tr('Trier') : criterion.value?.label));
const sortKey = computed(() => sort.value?.key ?? 'next');
/** Dit aussi dans quel sens : choisir deux fois le même tri l'inverse */
const nameOf = (item: (typeof sorts.value)[number]) =>
  item.key === sortKey.value && isReversed.value ? item.reversed : item.label;
const sortLabel = computed(() =>
  sorts.value
    .filter((item) => item.key === sortKey.value)
    .map(nameOf)
    .join(),
);

const choiceLine = (choice: Choice): Line => ({
  key: choice.value,
  label: choice.label,
  count: choice.count,
  on: choice.on,
  dot: choice.dot,
  inner: choice.inner,
  run: choice.toggle,
  off: choice.off,
  exclude: choice.exclude,
});
/** « Lyon, Sauf Paris » : ce qui est gardé, puis ce qui est écarté */
function summary(choices: Choice[]): string {
  const names = (list: Choice[]) => list.map((choice) => choice.label);
  const off = names(choices.filter((choice) => choice.off));
  return [
    ...names(choices.filter((choice) => choice.on)),
    ...(off.length ? [exceptLabel(off)] : []),
  ].join(', ');
}
const lines = computed<Line[]>(() => {
  const wanted = fold(text.value.trim());
  const matches = (label: string) => !wanted || fold(label).includes(wanted);
  if (inside.value === SORT)
    return sorts.value
      .filter((item) => matches(nameOf(item)))
      .map((item) => ({
        key: item.key,
        label: nameOf(item),
        on: item.key === sortKey.value,
        run: () => sortBy(item.key),
      }));
  if (criterion.value)
    return criterion.value.choices.filter((choice) => matches(choice.label)).map(choiceLine);
  // Taper à la racine : toutes les valeurs de tous les filtres
  if (wanted)
    return criteria.value.flatMap((item) =>
      item.choices
        .filter((choice) => matches(choice.label))
        .slice(0, 6)
        .map((choice) => ({
          ...choiceLine(choice),
          key: `${item.key}-${choice.value}`,
          value: item.label,
          inner: false,
        })),
    );
  return [
    ...criteria.value.map((item) => ({
      key: item.key,
      label: item.label,
      value: summary(item.choices),
      opens: true,
      run: () => enter(item.key),
    })),
    {
      key: SORT,
      label: tr('Trier'),
      value: sortLabel.value,
      opens: true,
      separated: true,
      run: () => enter(SORT),
    },
  ];
});
watch(text, () => (active.value = 0));

function enter(key: string): void {
  const from = inside.value;
  inside.value = key;
  text.value = '';
  // Au retour, la ligne qu'on vient de quitter est encore sous le doigt
  active.value = key
    ? 0
    : Math.max(
        0,
        lines.value.findIndex((line) => line.key === from),
      );
  field.value?.focus();
}
async function toggle(): Promise<void> {
  if (open.value) {
    hide();
    return;
  }
  inside.value = '';
  text.value = '';
  active.value = 0;
  await show();
  await nextTick();
  field.value?.focus();
}
function onKey(event: KeyboardEvent): void {
  event.stopPropagation();
  // Sur un bouton (« Enlever les filtres »), Entrée est pour lui
  if (event.key === 'Enter' && event.target !== field.value) return;
  const last = lines.value.length - 1;
  if (event.key === 'ArrowDown') active.value = active.value >= last ? 0 : active.value + 1;
  else if (event.key === 'ArrowUp') active.value = active.value <= 0 ? last : active.value - 1;
  else if (event.key === 'Enter' && event.shiftKey) lines.value[active.value]?.exclude?.();
  else if (event.key === 'Enter') lines.value[active.value]?.run();
  else if (event.key === 'ArrowRight' && !text.value && lines.value[active.value]?.opens)
    lines.value[active.value]!.run();
  else if ((event.key === 'ArrowLeft' || event.key === 'Backspace') && !text.value && inside.value)
    enter('');
  else if (event.key === 'Escape' && inside.value) enter('');
  else if (event.key === 'Escape') hide();
  else return;
  event.preventDefault();
  void nextTick(() =>
    revealInScrollArea(document.getElementById(`${listId}-${active.value}`), 'nearest'),
  );
}
</script>

<template>
  <span ref="trigger" class="filters">
    <button
      type="button"
      class="open"
      :class="{ on: filterCount || sortKey !== 'next' }"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-label="tr('Filtrer et trier')"
      :title="tr('Filtrer et trier')"
      @click="toggle"
    >
      <Icon name="filter" :size="18" />
    </button>
  </span>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="ui-pop panel"
      role="dialog"
      :aria-label="tr('Filtrer et trier')"
      :style="style"
      @keydown="onKey"
    >
      <div class="top">
        <button
          v-if="inside"
          type="button"
          class="back"
          :aria-label="tr('Tous les filtres')"
          @click="enter('')"
        >
          <Icon name="chevronLeft" :size="18" />
        </button>
        <label class="pop-search">
          <Icon name="search" :size="16" />
          <input
            ref="field"
            v-model="text"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            :aria-controls="listId"
            :aria-activedescendant="lines.length ? `${listId}-${active}` : undefined"
            :aria-label="heading ?? tr('Une ville, une étape, une étiquette…')"
            :placeholder="heading ?? tr('Une ville, une étape, une étiquette…')"
          />
        </label>
      </div>
      <ul :id="listId" class="options" role="listbox" aria-multiselectable="true">
        <template v-for="(line, index) in lines" :key="line.key">
          <li v-if="line.separated" class="sep" role="presentation"></li>
          <li
            :id="`${listId}-${index}`"
            role="option"
            class="opt"
            :class="{ active: index === active, inner: line.inner, off: line.off }"
            :aria-selected="!!line.on"
            @mousemove="active = index"
            @mousedown.prevent
            @click="line.run()"
          >
            <span v-if="!line.opens" class="tick" :class="{ on: line.on, off: line.off }"
              ><Icon v-if="line.on || line.off" :name="line.off ? 'x' : 'check'" :size="13"
            /></span>
            <span v-if="line.dot" class="status-dot" :style="{ background: line.dot }"></span>
            <span class="name ellipsis"
              ><span v-if="line.off" class="sr-only">{{ tr('Exclu') }} </span>{{ line.label }}</span
            >
            <span v-if="line.value" class="opt-hint ellipsis value">{{ line.value }}</span>
            <span v-if="line.count !== undefined" class="opt-count">{{ line.count }}</span>
            <button
              v-if="line.exclude"
              type="button"
              class="except"
              tabindex="-1"
              :aria-pressed="!!line.off"
              :aria-label="tr('Exclure {name}', { name: line.label })"
              :title="line.off ? tr('Ne plus exclure') : tr('Exclure (Maj + Entrée)')"
              @click.stop="line.exclude()"
            >
              <Icon name="ban" :size="15" />
            </button>
            <Icon v-if="line.opens" name="chevronRight" :size="15" class="muted" />
          </li>
        </template>
        <li v-if="!lines.length" class="empty">{{ tr('Rien de ce nom.') }}</li>
      </ul>
      <button
        v-if="filterCount && !inside"
        type="button"
        class="btn sm clear"
        @click="clearFilters"
      >
        {{ tr('Enlever les filtres') }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.filters {
  display: inline-flex;
}

.open {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 11px;
  background: none;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease);
}

.open:hover,
.open[aria-expanded='true'] {
  background: var(--raised);
  color: var(--text);
}

.open.on {
  color: var(--text);
}

.panel {
  width: 340px;
}

.top {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  margin-bottom: 6px;
}

.top .pop-search {
  flex: 1;
  margin: 0;
}

.back {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: none;
  cursor: pointer;
}

.back:hover {
  background: var(--sunken);
}

.name {
  flex: 1 1 auto;
}

.value {
  flex: 0 1 auto;
  max-width: 52%;
}

.inner {
  padding-left: 30px !important;
}

.tick {
  display: grid;
  flex: none;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: 6px;
  box-shadow: inset 0 0 0 1.5px var(--line-control);
}

.tick.on {
  background: var(--primary);
  box-shadow: none;
  color: var(--on-primary);
}

.tick.off {
  background: var(--danger);
  box-shadow: none;
  color: var(--on-primary);
}

.off .name {
  text-decoration: line-through;
}

.except {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -4px -6px -4px 0;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.except:hover {
  background: var(--raised);
  color: var(--danger);
}

.except[aria-pressed='true'] {
  color: var(--danger);
}

.clear {
  flex: none;
  margin: 6px;
}

@media (max-width: 860px) {
  .panel {
    width: auto;
  }

  .open,
  .back,
  .except {
    width: 44px;
    height: 44px;
  }

  .except {
    margin-block: -10px;
  }
}
</style>

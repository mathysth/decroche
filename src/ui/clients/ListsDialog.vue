<script setup lang="ts">
/**
 * My lists: reorder them, rename them, choose which one opens on arrival, delete some. They are created from the search
 * (“Save”). Each account has its own.
 */
import { ref } from 'vue';

import { tr } from '../../shared/i18n';
import type { LeadView } from '../../shared/views';
import { api, errorMessage } from '../api';
import Icon from '../components/Icon.vue';
import { useModal } from '../components/ui/modal';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { toast } from '../feedback';
import { activeFilters } from '../filter-labels';
import { views } from '../lead-views';
import { removeView } from './list';
import { dayInText } from './words';

const emit = defineEmits<{ close: [] }>();
const root = ref<HTMLElement | null>(null);
const close = () => emit('close');
useModal(root, { close });

/** Shown right away; put back as before if the server refuses */
async function change(next: LeadView[] | null, save: () => Promise<LeadView[]>): Promise<boolean> {
  const previous = views.value;
  if (next) views.value = next;
  try {
    views.value = await save();
    return true;
  } catch (error) {
    views.value = previous;
    toast(errorMessage(error), 'danger');
    return false;
  }
}

function rename(view: LeadView, field: HTMLInputElement): void {
  const name = field.value.trim();
  if (!name) field.value = view.name;
  else if (name !== view.name)
    void change(null, () => api.patch<LeadView[]>(`/views/${view.id}`, { name }));
}
async function openFirst(view: LeadView): Promise<void> {
  const isDefault = !view.isDefault;
  const done = await change(null, () => api.patch<LeadView[]>(`/views/${view.id}`, { isDefault }));
  if (done)
    toast(
      isDefault
        ? tr('“{name}” will open when you arrive', { name: view.name })
        : tr('“To do” will open when you arrive'),
    );
}
function place(ids: number[]): void {
  const list = ids.flatMap((id) => views.value.find((view) => view.id === id) ?? []);
  void change(list, () => api.post<LeadView[]>('/views/reorder', { ids }));
}
function move(view: LeadView, by: 1 | -1): void {
  const ids = views.value.map((item) => item.id);
  const at = ids.indexOf(view.id);
  ids.splice(at, 1);
  ids.splice(at + by, 0, view.id);
  place(ids);
}
const itemsFor = (view: LeadView, index: number): MenuItem[] => [
  {
    key: 'first',
    label: view.isDefault ? tr('Stop opening it when I arrive') : tr('Open it when I arrive'),
    icon: 'bookmark',
  },
  { key: 'up', label: tr('Move up'), icon: 'arrowUp', disabled: !index },
  {
    key: 'down',
    label: tr('Move down'),
    icon: 'arrowDown',
    disabled: index === views.value.length - 1,
  },
  { key: 'remove', label: tr('Delete'), icon: 'trash', danger: true, separated: true },
];
function onSelect(view: LeadView, key: string): void {
  if (key === 'first') void openFirst(view);
  else if (key === 'remove') void removeView(view);
  else move(view, key === 'up' ? -1 : 1);
}

/* ---- Drag a row by its handle ------------ */
const dragged = ref<number | null>(null);
const over = ref<number | null>(null);
/** Grabbed by its handle: only the handle drags, the name stays selectable */
const armed = ref<number | null>(null);
const indexOf = (id: number | null) => views.value.findIndex((view) => view.id === id);
function start(event: DragEvent, id: number): void {
  dragged.value = id;
  event.dataTransfer!.effectAllowed = 'move';
  event.dataTransfer!.setData('text/plain', String(id));
}
function end(): void {
  dragged.value = over.value = armed.value = null;
}
function drop(target: number): void {
  const id = dragged.value;
  end();
  if (id === null || id === target) return;
  const [from, to] = [indexOf(id), indexOf(target)];
  const ids = views.value.map((view) => view.id).filter((other) => other !== id);
  ids.splice(ids.indexOf(target) + (from < to ? 1 : 0), 0, id);
  place(ids);
}
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim" @mousedown.self="close">
      <div
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lists-title"
        tabindex="-1"
      >
        <div>
          <h2 id="lists-title">{{ tr('My lists') }}</h2>
          <p class="muted">
            {{ tr('To add one: search or filter, then “Save”. An AI search is added on its own.') }}
          </p>
        </div>
        <ul v-if="views.length" class="cells">
          <li
            v-for="(view, index) in views"
            :key="view.id"
            class="cell"
            :class="{
              dragged: dragged === view.id,
              before: over === view.id && indexOf(dragged) > index,
              after: over === view.id && indexOf(dragged) < index,
            }"
            :draggable="armed === view.id"
            @dragstart="start($event, view.id)"
            @dragover.prevent="over = view.id"
            @drop.prevent="drop(view.id)"
            @dragend="end"
          >
            <span
              class="grip"
              aria-hidden="true"
              :title="tr('Drag to reorder')"
              @pointerdown="armed = view.id"
              @pointerup="armed = null"
              ><Icon name="grip" :size="17"
            /></span>
            <span class="label">
              <input
                class="name"
                :value="view.name"
                maxlength="60"
                :aria-label="tr('Name of the list {name}', { name: view.name })"
                @change="rename(view, $event.target as HTMLInputElement)"
                @keydown.enter="($event.target as HTMLInputElement).blur()"
              />
              <small class="ellipsis">{{
                [
                  view.isDefault ? tr('Opens when you arrive') : '',
                  view.ai?.mode === 'records'
                    ? tr('Records found by AI {when}', { when: dayInText(view.ai.at) })
                    : '',
                  ...activeFilters(view.filters).map((filter) => filter.label),
                ]
                  .filter(Boolean)
                  .join(', ') || tr('All clients')
              }}</small>
            </span>
            <UiMenu
              :items="itemsFor(view, index)"
              icon="more"
              align="end"
              button-class="btn ghost icon sm"
              :aria-label="tr('Actions for {name}', { name: view.name })"
              @select="onSelect(view, $event)"
            />
          </li>
        </ul>
        <p v-else class="muted">{{ tr('No lists yet.') }}</p>
        <div class="actions">
          <button type="button" class="btn primary" @click="close">{{ tr('Done') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.cells {
  flex: 0 1 auto;
  overflow-y: auto;
}

.cell {
  gap: 10px;
  padding-left: 10px;
}

.grip {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 36px;
  color: var(--muted);
  cursor: grab;
  touch-action: none;
}

/* A name edited in place: no frame until you touch it */
.label .name:not([type='checkbox']) {
  height: 28px;
  padding: 0 6px;
  margin-left: -6px;
  border-radius: 8px;
  background: transparent;
  font-weight: 500;
}

.label .name:not([type='checkbox']):is(:hover, :focus) {
  background: var(--surface);
}

.dragged {
  opacity: 0.4;
}

.before {
  box-shadow: inset 0 2px var(--text);
}

.after {
  box-shadow: inset 0 -2px var(--text);
}

@media (hover: none) {
  .grip {
    display: none;
  }

  .cell {
    padding-left: 16px;
  }
}
</style>

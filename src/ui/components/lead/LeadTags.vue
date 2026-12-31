<script setup lang="ts">
/**
 * Étiquettes d'un client : une pastille chacune, et une liste à cocher avec recherche. Un nom inconnu se crée
 * d'une touche Entrée. Elles sont communes à toute l'équipe.
 */
import { computed, nextTick, ref } from 'vue';

import { errorMessage } from '../../api';
import { toast } from '../../feedback';
import { createTag, tags, tagsOf } from '../../tags';
import Icon from '../Icon.vue';
import RemovableChip from '../RemovableChip.vue';
import { fold, uid, usePopover } from '../ui/popover';
import { tr } from '../../../shared/i18n';

const props = defineProps<{ ids: readonly number[]; disabled?: boolean }>();
const emit = defineEmits<{ change: [ids: number[]] }>();

const trigger = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const menuId = uid('tags');
const { open, style, show, hide } = usePopover(trigger, panel, { matchWidth: false });
const query = ref('');
const active = ref(0);
const creating = ref(false);

const current = computed(() => tagsOf(props.ids));
const visible = computed(() => {
  const q = fold(query.value.trim());
  return q ? tags.value.filter((tag) => fold(tag.label).includes(q)) : tags.value;
});
/** Nom tapé qui ne correspond à aucun tag : on propose de le créer */
const newLabel = computed(() => {
  const label = query.value.trim();
  if (!label) return null;
  return tags.value.some((tag) => fold(tag.label) === fold(label)) ? null : label.slice(0, 40);
});
const count = computed(() => visible.value.length + (newLabel.value ? 1 : 0));

async function openList(): Promise<void> {
  if (props.disabled) return;
  query.value = '';
  active.value = 0;
  await show();
  await nextTick();
  input.value?.focus();
}

function toggle(id: number): void {
  const set = new Set(props.ids);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  emit('change', [...set]);
}

async function create(): Promise<void> {
  if (!newLabel.value || creating.value) return;
  creating.value = true;
  try {
    const id = await createTag(newLabel.value);
    emit('change', [...new Set([...props.ids, id])]);
    query.value = '';
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    creating.value = false;
  }
}

function pick(index: number): void {
  const tag = visible.value[index];
  if (tag) toggle(tag.id);
  else if (newLabel.value) void create();
}

function onKey(event: KeyboardEvent): void {
  event.stopPropagation();
  const n = count.value;
  if (event.key === 'ArrowDown') active.value = n ? (active.value + 1) % n : 0;
  else if (event.key === 'ArrowUp') active.value = n ? (active.value - 1 + n) % n : 0;
  else if (event.key === 'Enter') pick(active.value);
  else if (event.key === 'Escape') hide();
  else if (event.key === 'Tab') {
    hide(false);
    return;
  } else {
    active.value = 0;
    return;
  }
  event.preventDefault();
}
</script>

<template>
  <div class="lead-tags" role="group" :aria-label="tr('Étiquettes')">
    <span class="label">{{ tr('Étiquettes') }}</span>
    <RemovableChip
      v-for="tag in current"
      :key="tag.id"
      :name="tag.label"
      :disabled="disabled"
      @remove="toggle(tag.id)"
    >
      <span class="status-dot" :style="{ background: tag.color }" aria-hidden="true"></span>
      <span class="ellipsis">{{ tag.label }}</span>
    </RemovableChip>
    <button
      ref="trigger"
      type="button"
      class="add"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-controls="open ? menuId : undefined"
      :aria-label="tr('Ajouter une étiquette')"
      @click="open ? hide() : openList()"
    >
      {{ current.length ? tr('Ajouter') : tr('Choisir une étiquette') }}
      <Icon name="chevronDown" :size="16" />
    </button>
    <Teleport to="body">
      <div v-if="open" ref="panel" class="ui-pop tags-pop" :style="style" @keydown="onKey">
        <label class="pop-search">
          <Icon name="search" :size="14" />
          <input
            ref="input"
            v-model="query"
            type="text"
            maxlength="40"
            :placeholder="tr('Chercher ou créer une étiquette')"
            :aria-label="tr('Chercher ou créer une étiquette')"
            :aria-controls="menuId"
            :aria-activedescendant="count ? `${menuId}-${active}` : undefined"
          />
        </label>
        <div :id="menuId" class="options" role="menu" :aria-label="tr('Étiquettes')">
          <div
            v-for="(tag, index) in visible"
            :id="`${menuId}-${index}`"
            :key="tag.id"
            role="menuitemcheckbox"
            class="opt"
            :class="{ active: index === active }"
            :aria-checked="ids.includes(tag.id)"
            @mousemove="active = index"
            @mousedown.prevent
            @click="toggle(tag.id)"
          >
            <span class="fake-box" :class="{ on: ids.includes(tag.id) }" aria-hidden="true">
              <svg v-if="ids.includes(tag.id)" viewBox="0 0 16 16">
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
            </span>
            <span class="status-dot" :style="{ background: tag.color }" aria-hidden="true"></span>
            <span class="opt-text ellipsis">{{ tag.label }}</span>
            <span class="opt-count num">{{ tag.count }}</span>
          </div>
          <div
            v-if="newLabel"
            :id="`${menuId}-${visible.length}`"
            role="menuitem"
            class="opt create"
            :class="{ active: active === visible.length }"
            @mousemove="active = visible.length"
            @mousedown.prevent
            @click="create"
          >
            <Icon name="plus" :size="14" />
            <span class="opt-text ellipsis">{{ tr('Créer « {newLabel} »', { newLabel }) }}</span>
          </div>
          <p v-if="!count" class="empty">
            {{ tr('Tape un nom pour créer ta première étiquette') }}
          </p>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.lead-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.label {
  flex: 1 0 100%;
  color: var(--muted);
  font-size: var(--fs-13);
}

.add {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 33px;
  padding: 0 10px 0 14px;
  border: 0;
  border-radius: 17px;
  background: var(--btn-bg);
  color: inherit;
  font: inherit;
  font-size: var(--fs-14);
  font-weight: 550;
  cursor: pointer;
}

.add:is(:hover, [aria-expanded='true']):not(:disabled) {
  background: var(--btn-hover);
}

.add svg {
  color: var(--muted);
}

.tags-pop {
  width: 280px;
  padding: 6px;
}

.pop-search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 10px;
  color: var(--muted);
}

.pop-search input {
  flex: 1;
  min-width: 0;
  padding: 0;
  outline: 0;
  background: none;
}

.options {
  max-height: 260px;
  overflow-y: auto;
}

.opt {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 12px;
  cursor: pointer;
}

.opt.active {
  background: var(--sunken);
}

.opt.create {
  font-weight: 550;
}

.opt-text {
  flex: 1;
  min-width: 0;
}

.opt-count {
  color: var(--muted);
  font-size: var(--fs-13);
}

.fake-box {
  display: grid;
  width: 18px;
  height: 18px;
  flex: none;
  place-items: center;
  border: 1.5px solid var(--line-strong);
  border-radius: 6px;
}

.fake-box.on {
  border-color: var(--primary);
  background: var(--primary);
}

.fake-box svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: var(--on-primary);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.empty {
  padding: 10px;
  color: var(--muted);
}
</style>

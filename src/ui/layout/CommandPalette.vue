<script setup lang="ts">
/**
 * Search everywhere (⌘K): a client, a page, an action. Before typing, the last clients opened and quick shortcuts. ↑ ↓
 * to move, Enter to open, Escape to close.
 */
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter, type RouteLocationRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import Face from '../brand/Face.vue';
import { factsOf } from '../clients/words';
import Icon, { type IconName } from '../components/Icon.vue';
import { useModal } from '../components/ui/modal';
import { fold } from '../components/ui/popover';
import { leadName, leads, recentIds } from '../leads';
import { moduleCommands, moreClients } from '../modules/registry';
import { stepOf } from '../pipeline';
import { revealInScrollArea } from '../scroll';
import { settingsPages } from '../settings/pages';
import { useClientSearch } from './client-search';
import { addingClient, visibleGroups } from './layout';
import {
  ALL_ROOT,
  ARRANGE_ROOT,
  chooseSpace,
  doorOf,
  pages as menuPages,
  settingsLabel,
  spaces,
  spacesOf,
} from './menu';

const emit = defineEmits<{ close: [] }>();
const router = useRouter();

interface Entry {
  key: string;
  label: string;
  hint?: string;
  icon?: IconName;
  lead?: LeadSummary;
  /** Other words that lead here, in the interface language */
  words?: string;
  to?: RouteLocationRaw;
  run?: () => void;
}
interface Group {
  title: string;
  entries: Entry[];
}
/** Beyond that, the Clients page shows it better */
const MAX = 6;

const query = ref('');
const typed = computed(() => query.value.trim());

/* ---- Clients --------------------------------------------------------------------------------------------------------- */
const { clients, looking } = useClientSearch(typed);
const leadEntry = (lead: LeadSummary): Entry => ({
  key: `lead-${lead.id}`,
  label: leadName(lead),
  hint: factsOf(lead),
  lead,
  to: `/clients/${lead.id}`,
});
const found = computed<Entry[]>(() => {
  const list = clients.value.slice(0, MAX).map(leadEntry);
  if (clients.value.length > MAX)
    list.push({
      key: 'all',
      label: tr('See all {count} clients', { count: clients.value.length }),
      icon: 'list',
      to: { path: '/clients', query: { q: typed.value } },
    });
  return list;
});
const recent = computed(() =>
  recentIds.value.flatMap((id) => leads.value.find((lead) => lead.id === id) ?? []).slice(0, 4),
);

/* ---- Pages and actions ------------------------------------------------------------------------------------------------ */
const ACTIONS = computed<Entry[]>(() => [
  {
    key: 'run',
    label: tr('Call one after another'),
    icon: 'phone',
    to: { path: '/clients', query: { run: '1' } },
    words: tr('session phone ring dial call back'),
  },
  ...(moreClients.value
    ? [
        {
          key: 'more',
          label: moreClients.value.command,
          icon: moreClients.value.icon,
          to: moreClients.value.to,
          words: moreClients.value.words,
        },
      ]
    : []),
  {
    key: 'add',
    label: tr('Add a client'),
    icon: 'plus',
    run: () => (addingClient.value = true),
    words: tr('create new prospect lead'),
  },
  {
    key: 'import',
    label: tr('Import a file'),
    icon: 'upload',
    to: '/clients/import',
    words: tr('csv excel spreadsheet list addresses upload'),
  },
  {
    key: 'arrange',
    label: tr('Arrange the menu'),
    icon: 'edit',
    to: ARRANGE_ROOT,
    words: tr('spaces order rename icon customise'),
  },
]);
const PAGES = computed<Entry[]>(() => [
  // Even those in no space. Their original name leads there too.
  ...menuPages.value.map(({ to, label, icon, words, original, key }) => ({
    key: to,
    label,
    hint: spacesOf(key)
      .map(({ name }) => name)
      .join(', '),
    icon,
    to,
    words: `${original} ${words}`,
  })),
  ...visibleGroups(settingsPages.value)
    .flatMap((group) => group.items)
    .map((page) => ({
      key: page.to,
      label: page.label,
      hint: settingsLabel.value,
      icon: 'sliders' as const,
      to: page.to,
      words: `${tr('Settings')} ${page.hint ?? ''} ${page.words ?? ''}`,
    })),
  ...spaces.value.map((space) => ({
    key: `space-${space.id}`,
    label: tr('Go to {space}', { space: space.name }),
    icon: space.glyph,
    to: doorOf(space),
    words: tr('space'),
    run: () => chooseSpace(space.id),
  })),
  {
    key: ALL_ROOT,
    label: tr('All modules'),
    icon: 'grid',
    to: ALL_ROOT,
    words: tr('all everything'),
  },
  {
    key: '/brand',
    label: tr('The Décroche brand guide'),
    icon: 'bookmark',
    to: '/brand',
    words: tr('logo brand guidelines colours colors'),
  },
]);

const said = computed(() => fold(typed.value));
const withWords = (list: Entry[]) =>
  list.filter((entry) => {
    const text = fold(`${entry.label} ${entry.words ?? ''}`);
    return said.value.split(/\s+/).every((word) => text.includes(word));
  });

const groups = computed<Group[]>(() => {
  const actions = { title: tr('Actions'), entries: withWords(ACTIONS.value) };
  if (!typed.value)
    return [{ title: tr('Recently opened'), entries: recent.value.map(leadEntry) }, actions];
  // Always last: Enter opens a client or a page first
  const more = moduleCommands(typed.value);
  const people = { title: tr('Clients'), entries: found.value };
  const pages = { title: tr('Pages'), entries: withWords(PAGES.value).slice(0, MAX) };
  // “équipe”: the page goes ahead of clients whose record mentions a team
  const isPlace = [...actions.entries, ...pages.entries].some(({ label }) =>
    fold(label).startsWith(said.value),
  );
  const isClient = clients.value.some((lead) => fold(leadName(lead)).includes(said.value));
  return isPlace && !isClient
    ? [actions, pages, people, ...more]
    : [people, actions, pages, ...more];
});
const shown = computed(() => groups.value.filter((group) => group.entries.length));
const flat = computed(() => shown.value.flatMap((group) => group.entries));

/* ---- Choose ------------------------------------------------------------------------------------------------------------- */
/** Remembered by its key: a server response adds lines without moving the choice */
const chosen = ref('');
const current = computed(() => flat.value.find(({ key }) => key === chosen.value) ?? flat.value[0]);
watch(typed, () => (chosen.value = ''));
const idOf = (entry: Entry) => `palette-${entry.key}`;

function move(by: 1 | -1): void {
  if (!current.value) return;
  const count = flat.value.length;
  const next = flat.value[(flat.value.indexOf(current.value) + by + count) % count]!;
  chosen.value = next.key;
  void nextTick(() => revealInScrollArea(document.getElementById(idOf(next)), 'nearest'));
}

function open(entry: Entry | undefined): void {
  if (!entry) return;
  emit('close');
  entry.run?.();
  if (entry.to) void router.push(entry.to);
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing) return;
  if (event.key === 'Enter') open(current.value);
  else if (event.key === 'ArrowDown') move(1);
  else if (event.key === 'ArrowUp') move(-1);
  else return;
  event.preventDefault();
}

const root = ref<HTMLElement | null>(null);
const field = ref<HTMLInputElement | null>(null);
useModal(root, { close: () => emit('close'), first: () => field.value });
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim palette" @mousedown.self.prevent="emit('close')">
      <div
        class="box"
        role="dialog"
        aria-modal="true"
        :aria-label="tr('Search everything')"
        tabindex="-1"
      >
        <div class="bar">
          <label class="seek">
            <Icon name="search" :size="20" />
            <input
              ref="field"
              v-model="query"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls="palette-list"
              :aria-activedescendant="current && idOf(current)"
              :aria-label="tr('Search everything')"
              :placeholder="tr('A client, a page, an action')"
              enterkeyhint="go"
              autocapitalize="off"
              autocomplete="off"
              spellcheck="false"
              @keydown="onKey"
            />
          </label>
          <button type="button" class="btn ghost close" @click="emit('close')">
            {{ tr('Close') }}
          </button>
        </div>
        <!-- With touch, scrolling puts the keyboard away: it hides half the list -->
        <div
          v-show="flat.length"
          id="palette-list"
          class="results"
          role="listbox"
          :aria-label="tr('Results')"
          @mousedown.prevent
          @touchmove.passive="field?.blur()"
        >
          <div v-for="group in shown" :key="group.title" role="group" :aria-label="group.title">
            <p class="group" aria-hidden="true">{{ group.title }}</p>
            <div
              v-for="entry in group.entries"
              :id="idOf(entry)"
              :key="entry.key"
              role="option"
              class="entry"
              :class="{ active: entry === current }"
              :aria-selected="entry === current"
              @mousemove="chosen = entry.key"
              @click="open(entry)"
            >
              <Face v-if="entry.lead" :src="entry.lead.photo" :name="entry.label" :size="36" />
              <span v-else class="glyph"
                ><Icon v-if="entry.icon" :name="entry.icon" :size="18"
              /></span>
              <span class="grow ellipsis"
                >{{ entry.label }}
                <span v-if="entry.hint" class="hint">{{ entry.hint }}</span></span
              >
              <span v-if="entry.lead" class="step"
                ><span
                  class="status-dot"
                  :style="{ background: stepOf(entry.lead.status).color }"
                ></span
                >{{ stepOf(entry.lead.status).label }}</span
              >
            </div>
          </div>
        </div>
        <p v-if="!flat.length" class="muted nothing" role="status">
          {{ looking ? tr('Looking…') : tr('I can’t find anything with those words.') }}
        </p>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.palette {
  place-items: start center;
  padding-top: min(14vh, 140px);
}

.box {
  display: flex;
  flex-direction: column;
  width: min(620px, 100%);
  max-height: min(560px, 74vh);
  overflow: hidden;
  border-radius: var(--r-xl);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  outline: none;
  animation: ui-pop-in var(--t-mid) var(--ease) both;
}

.bar {
  display: flex;
  flex: none;
  align-items: center;
  height: 62px;
  border-bottom: 1px solid var(--line);
}

.seek {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  height: 100%;
  padding: 0 22px;
  color: var(--muted);
  cursor: text;
}

.seek input[type='text'] {
  flex: 1;
  height: 100%;
  padding: 0;
  background: none;
  font-size: var(--fs-18);
  outline: 0;
}

.results {
  padding: 6px 8px 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.group {
  padding: 12px 14px 5px;
  color: var(--muted);
  font-size: var(--fs-13);
}

.entry {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 46px;
  padding: 5px 14px;
  border-radius: 14px;
  cursor: pointer;
}

.entry.active {
  background: var(--sunken);
}

.glyph {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--muted);
}

.hint {
  margin-left: 6px;
  color: var(--muted);
  font-size: var(--fs-14);
}

.step {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-size: var(--fs-14);
}

.nothing {
  padding: 20px 22px 22px;
}

@media (max-width: 860px) {
  .palette {
    padding: 0;
  }

  .box {
    width: 100%;
    height: 100%;
    max-height: none;
    padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
    border-radius: 0;
    animation: none;
  }

  .seek {
    padding: 0 4px 0 18px;
  }

  .close {
    margin-right: 6px;
  }

  .entry {
    min-height: 56px;
  }

  /* Under the name: side by side, both would be cut off */
  .hint {
    display: block;
    margin-left: 0;
    overflow: hidden;
    line-height: 1.35;
    text-overflow: ellipsis;
  }
}

@media (min-width: 861px) {
  .close {
    display: none;
  }
}
</style>

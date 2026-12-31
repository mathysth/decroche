<script setup lang="ts">
/**
 * Ranger le menu : les espaces côte à côte, leurs pages dedans, et dessous tout ce qui est allumé. On glisse, ou on passe
 * par les menus et les flèches du clavier. Chaque geste s'enregistre tout de suite.
 */
import { computed, onMounted, ref } from 'vue';

import type { UserRole } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import type { LayoutOwner } from '../../../shared/layout';
import Icon from '../../components/Icon.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import { accountOptions, loadAccountOptions } from '../../session';
import Grip from '../../settings/shared/Grip.vue';
import { isNew, pagesFor, type MenuPage, type MenuSpace } from '../menu';
import { useBoard, type Held, type Place } from './board';
import {
  arrangeSpaces,
  canAddSpace,
  chooseIn,
  moveSpace,
  placePage,
  spaceChoices,
  spacesToArrange,
  takeOut,
} from './edit';
import PageDialog from './PageDialog.vue';
import SpaceDialog from './SpaceDialog.vue';

const props = defineProps<{ owner: LayoutOwner }>();

const spaces = computed(() => spacesToArrange(props.owner));
const placesOf = (key: string) => spaces.value.filter(({ keys }) => keys.includes(key)).length;
/** Celles qui ne sont nulle part d'abord : c'est elles qu'on vient ranger */
const tray = computed(() =>
  [...pagesFor(props.owner)].sort((a, b) => Number(!!placesOf(a.key)) - Number(!!placesOf(b.key))),
);

/* ---- À qui sert un espace de l'équipe ---- */
const ROLES: Record<UserRole, string> = {
  admin: tr('Les administrateurs'),
  sales: tr('Les commerciaux'),
};
onMounted(() => {
  if (props.owner === 'team') void loadAccountOptions().catch(() => undefined);
});
const readers = ({ audience }: MenuSpace) =>
  props.owner === 'team' && audience
    ? [
        ...audience.roles.map((role) => ROLES[role]),
        ...accountOptions.value
          .filter(({ id }) => audience.users.includes(id))
          .map((one) => one.name),
      ].join(', ')
    : '';

/* ---- Glisser ---- */
const root = ref<HTMLElement | null>(null);
const announced = ref('');
const nameOf = ({ kind, key }: Held) =>
  kind === 'space'
    ? spaces.value.find(({ id }) => id === key)?.name
    : tray.value.find((page) => page.key === key)?.label;
const { drag, grab, nudge } = useBoard(root, {
  drop(held: Held, { list, before }: Place) {
    if (held.kind === 'space') return moveSpace(props.owner, held.key, before);
    const from = spaces.value.find(({ id }) => id === held.from);
    if (list !== 'out')
      return placePage(props.owner, held.key, { from: from?.id, to: list, before });
    const page = tray.value.find(({ key }) => key === held.key);
    if (page && from) takeOut(props.owner, page, from);
  },
  moved(held, { list }) {
    const space = spaces.value.find(({ id }) => id === list);
    const keys = space?.pages.map(({ key }) => key) ?? spaces.value.map(({ id }) => id);
    const fields = {
      name: nameOf(held) ?? '',
      place: keys.indexOf(held.key) + 1,
      total: keys.length,
    };
    announced.value = space
      ? tr('{name}, place {place} sur {total} dans {space}', { ...fields, space: space.name })
      : tr('{name}, place {place} sur {total}', fields);
  },
});
const ghost = computed(() => {
  const { held } = drag;
  if (!held) return null;
  const { icon = undefined } = tray.value.find(({ key }) => key === held.key) ?? {};
  return {
    label: nameOf(held),
    icon: icon ?? spaces.value.find(({ id }) => id === held.key)?.glyph,
  };
});
const isHeld = (from: string, key: string) => drag.held?.from === from && drag.held.key === key;

/* ---- Fenêtres et menus ---- */
/** `space` absent : on en crée un, avec cette page dedans si on vient d'elle */
const editing = ref<{ space?: MenuSpace; first?: string } | null>(null);
const dressing = ref<MenuPage | null>(null);
defineExpose({ create: () => (editing.value = {}) });

const canAdd = computed(() => canAddSpace(props.owner));
const choicesFor = (page: MenuPage) =>
  spaceChoices(props.owner, page).filter(({ key }) => key !== 'new' || canAdd.value);
const spaceMenu = (at: number): MenuItem[] => [
  { key: 'edit', label: tr('Modifier'), icon: 'edit' },
  { key: 'before', label: tr('Vers la gauche'), icon: 'chevronLeft', disabled: !at },
  {
    key: 'after',
    label: tr('Vers la droite'),
    icon: 'chevronRight',
    disabled: at === spaces.value.length - 1,
  },
  {
    key: 'delete',
    label: tr('Supprimer l’espace'),
    icon: 'trash',
    danger: true,
    separated: true,
    // Le dernier ne s'enlève pas : il faut un menu
    disabled: spaces.value.length < 2,
  },
];
function onSpace(space: MenuSpace, key: string): void {
  const at = spaces.value.indexOf(space);
  if (key === 'edit') editing.value = { space };
  else if (key === 'before') moveSpace(props.owner, space.id, spaces.value[at - 1]!.id);
  else if (key === 'after') moveSpace(props.owner, space.id, spaces.value[at + 2]?.id ?? null);
  else
    arrangeSpaces(
      props.owner,
      (list) => list.filter(({ id }) => id !== space.id),
      tr('L’espace {name} est supprimé. Ses pages restent dans Tout.', { name: space.name }),
    );
}

const pageMenu = (page: MenuPage, space?: MenuSpace): MenuItem[] => [
  { key: 'dress', label: tr('Nom et icône'), icon: 'edit' },
  ...(space ? [{ key: 'out', label: tr('Enlever de cet espace'), icon: 'x' as const }] : []),
  ...choicesFor(page)
    .filter(({ key }) => key !== `put:${space?.id}`)
    .map((item, index) => ({
      ...item,
      ...(!index && item.key !== 'new' && { group: tr('Dans ces espaces') }),
    })),
];
function onPage(page: MenuPage, key: string, space?: MenuSpace): void {
  if (key === 'dress') dressing.value = page;
  else if (key === 'out') takeOut(props.owner, page, space!);
  else if (key === 'new') editing.value = { first: page.key };
  else chooseIn(props.owner, page, key.slice('put:'.length));
}
const missing = (space: MenuSpace): MenuItem[] =>
  tray.value
    .filter(({ key }) => !space.keys.includes(key))
    .map(({ key, label, icon }) => ({ key, label, icon }));
</script>

<template>
  <div ref="root" class="board" :class="{ dragging: drag.held }">
    <ul class="spaces" data-list="spaces" :aria-label="tr('Espaces')">
      <li
        v-for="(space, at) in spaces"
        :key="space.id"
        class="space"
        :class="{ held: isHeld('spaces', space.id) }"
        :data-key="space.id"
      >
        <div class="space-head">
          <Grip
            :name="space.name"
            @grab="grab($event, { kind: 'space', key: space.id, from: 'spaces' })"
            @nudge="nudge($event, { kind: 'space', key: space.id, from: 'spaces' })"
          />
          <button
            type="button"
            class="open"
            :aria-label="tr('Modifier {name}', { name: space.name })"
            :title="tr('Nom, icône et page qui s’ouvre')"
            @click="editing = { space }"
          >
            <Icon :name="space.glyph" :size="19" /><span class="ellipsis">{{ space.name }}</span>
          </button>
          <UiMenu
            :items="spaceMenu(at)"
            icon="more"
            align="end"
            button-class="more"
            :aria-label="tr('Autres actions pour {name}', { name: space.name })"
            @select="onSpace(space, $event)"
          />
        </div>
        <p v-if="readers(space)" class="readers ellipsis" :title="readers(space)">
          {{ readers(space) }}
        </p>
        <ul class="pages" :data-list="space.id" :aria-label="space.name">
          <li
            v-for="page in space.pages"
            :key="page.key"
            class="item"
            :class="{ held: isHeld(space.id, page.key) }"
            :data-key="page.key"
          >
            <Grip
              :name="page.label"
              @grab="grab($event, { kind: 'page', key: page.key, from: space.id })"
              @nudge="nudge($event, { kind: 'page', key: page.key, from: space.id })"
            />
            <button
              type="button"
              class="open"
              :aria-label="tr('Modifier {name}', { name: page.label })"
              :title="tr('Nom et icône')"
              @click="dressing = page"
            >
              <Icon :name="page.icon" :size="18" /><span class="ellipsis">{{ page.label }}</span>
            </button>
            <UiMenu
              :items="pageMenu(page, space)"
              icon="more"
              align="end"
              button-class="more"
              :aria-label="tr('Autres actions pour {name}', { name: page.label })"
              @select="onPage(page, $event, space)"
            />
          </li>
          <li v-if="!space.pages.length" class="empty">{{ tr('Glisse des pages ici') }}</li>
        </ul>
        <UiMenu
          class="add"
          :items="missing(space)"
          :disabled="!missing(space).length"
          :heading="tr('Ajouter à {name}', { name: space.name })"
          :aria-label="tr('Ajouter à {name}', { name: space.name })"
          @select="placePage(owner, $event, { to: space.id })"
        >
          <template #trigger="{ open, toggle }">
            <button
              type="button"
              class="btn ghost sm"
              aria-haspopup="menu"
              :aria-expanded="open"
              :disabled="!missing(space).length"
              @click="toggle"
            >
              <Icon name="plus" :size="16" />{{ tr('Ajouter') }}
            </button>
          </template>
        </UiMenu>
      </li>
    </ul>

    <h2 class="section-title">{{ tr('Tout ce qui est allumé') }}</h2>
    <p class="muted small">
      {{
        tr(
          'Glisse une page dans un ou plusieurs espaces. Repose-la ici pour l’enlever d’un espace.',
        )
      }}
    </p>
    <ul class="tray" data-list="out">
      <li
        v-for="page in tray"
        :key="page.key"
        class="item"
        :class="{ held: isHeld('out', page.key) }"
        :data-key="page.key"
      >
        <!-- Au clavier, le menu fait tout : une poignée de plus ne servirait à rien -->
        <Grip
          :name="page.label"
          tabindex="-1"
          @grab="grab($event, { kind: 'page', key: page.key, from: 'out' })"
        />
        <Icon :name="page.icon" :size="18" /><span class="grow ellipsis">{{ page.label }}</span
        ><span v-if="!placesOf(page.key)" class="nowhere">{{
          isNew(page.key) ? tr('Nouveau') : tr('Nulle part')
        }}</span>
        <UiMenu
          :items="pageMenu(page)"
          icon="more"
          align="end"
          button-class="more"
          :aria-label="tr('Autres actions pour {name}', { name: page.label })"
          @select="onPage(page, $event)"
        />
      </li>
    </ul>

    <div
      v-if="drag.mark"
      class="mark"
      :class="{ frame: drag.mark.frame }"
      :style="drag.mark.style"
    />
    <div v-if="ghost" class="flying" :style="{ left: `${drag.x}px`, top: `${drag.y}px` }">
      <Icon v-if="ghost.icon" :name="ghost.icon" :size="18" />{{ ghost.label }}
    </div>
    <p class="sr-only" aria-live="polite">{{ announced }}</p>
  </div>

  <SpaceDialog
    v-if="editing"
    :owner="owner"
    :space="editing.space"
    :first="editing.first"
    @close="editing = null"
  />
  <PageDialog v-if="dressing" :owner="owner" :page="dressing" @close="dressing = null" />
</template>

<style scoped>
.board.dragging {
  cursor: grabbing;
  user-select: none;
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Côte à côte, comme des étapes */
.spaces {
  display: grid;
  grid-auto-columns: minmax(220px, 320px);
  grid-auto-flow: column;
  gap: 12px;
  align-items: start;
  padding-bottom: 8px;
  overflow-x: auto;
  scrollbar-color: var(--line-strong) transparent;
  scrollbar-width: thin;
}

.space {
  border-radius: var(--r-lg);
  background: var(--sunken);
  --btn-bg: var(--raised);
  --btn-hover: var(--raised-hover);
}

.space-head {
  display: flex;
  align-items: center;
  padding: 8px 6px 4px;
}

.open {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 9px;
  min-width: 0;
  min-height: 40px;
  padding: 0 4px;
  border: 0;
  border-radius: 10px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.space-head .open {
  font-size: var(--fs-16);
  font-weight: 600;
}

.item :is(.open > svg, > svg) {
  flex: none;
  color: var(--muted);
}

.readers {
  padding: 0 14px 8px;
  color: var(--muted);
  font-size: var(--fs-13);
}

.pages {
  display: grid;
  gap: 3px;
  min-height: 60px;
  padding: 0 6px;
  align-content: start;
}

.item {
  display: flex;
  align-items: center;
  min-width: 0;
  border-radius: 12px;
}

.pages .item {
  background: var(--surface);
}

.held {
  opacity: 0.35;
}

.empty {
  display: grid;
  place-items: center;
  min-height: 60px;
  color: var(--muted);
  font-size: var(--fs-14);
}

.add {
  margin: 6px 6px 10px;
}

.board :deep(.more) {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.board :deep(.more:hover) {
  color: var(--text);
}

.tray {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 4px 6px;
  margin-top: var(--s3);
  padding: 6px;
  border-radius: var(--r-lg);
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
}

.tray .item {
  gap: 8px;
  min-height: 44px;
  padding-right: 2px;
}

.tray .item:hover {
  background: var(--hover);
}

.nowhere {
  flex: none;
  color: var(--muted);
  font-size: var(--fs-13);
}

.mark {
  position: fixed;
  z-index: 40;
  border-radius: 2px;
  background: var(--text);
  pointer-events: none;
}

.mark.frame {
  border-radius: var(--r-lg);
  outline: 2px solid var(--text);
  outline-offset: -2px;
  background: none;
}

.flying {
  position: fixed;
  z-index: 41;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 42px;
  padding: 0 16px 0 12px;
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  font-weight: 550;
  white-space: nowrap;
  pointer-events: none;
  transform: translate(-22px, -50%);
}

@media (max-width: 860px) {
  .spaces {
    grid-auto-columns: 82%;
  }

  .board :deep(:is(.more, .grip)) {
    width: 44px;
    height: 44px;
  }

  .tray {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

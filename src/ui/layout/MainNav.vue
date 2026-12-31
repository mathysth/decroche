<script setup lang="ts">
/**
 * Le menu : les espaces, et à côté les pages de celui qui est ouvert. Replié, ou dès que la page a besoin de la place, un
 * clic sur un espace ouvre ses pages par-dessus. Sur téléphone, les espaces sont en bas et les pages en haut.
 * Un seul espace ne vaut pas deux colonnes : ses pages prennent alors la place des espaces.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, useId, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { USER_ROLE_LABELS } from '../../shared/accounts';
import { currentLocale, tr } from '../../shared/i18n';
import { spaceWith } from '../../shared/spaces';
import BrandMark from '../brand/BrandMark.vue';
import { isShortcut } from '../clients/keys';
import Icon, { type IconName } from '../components/Icon.vue';
import Spinner from '../components/Spinner.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { changeLocale, LOCALE_OPTIONS } from '../i18n';
import { initialOf } from '../format';
import { sidePanels } from '../modules/registry';
import { logout, me } from '../session';
import { SETTINGS_ROOT } from '../settings/pages';
import { summary } from '../summary';
import { PHONE_QUERY, useMediaQuery } from '../viewport';
import { saveSeen } from './arrangement';
import { openedPanel, paletteOpen, panelControl } from './layout';
import {
  ALL_ROOT,
  ARRANGE_ROOT,
  chooseSpace,
  doorOf,
  isNew,
  loose,
  openPage,
  openSpace,
  PHONE_SPACES,
  settingsLabel,
  spaces,
  type MenuPage,
  type MenuSpace,
} from './menu';
import { placePage } from './spaces/edit';

const props = defineProps<{
  /** Le panneau d'un module est ouvert à droite : la page a moins de place */
  beside: boolean;
}>();

const route = useRoute();
const router = useRouter();
const tools = useTemplateRef<HTMLElement>('tools');
watch(tools, (element) => (panelControl.value = element), { flush: 'post' });
const isOn = (to: string) => route.path === to || route.path.startsWith(`${to}/`);

const phone = useMediaQuery(PHONE_QUERY);
/** Sous ces largeurs, la liste des clients et la conversation passent avant le menu */
const narrow = useMediaQuery('(max-width: 1240px)');
const narrowBeside = useMediaQuery('(max-width: 1680px)');
const tight = computed(() => narrow.value || (props.beside && narrowBeside.value));

/* ---- Colonne de gauche : les espaces, ou les pages du seul espace ---------------------------------------------------- */
const FLAT = { desktop: 6, phone: 4 };
const flat = computed(
  () =>
    spaces.value.length === 1 &&
    spaces.value[0]!.pages.length <= (phone.value ? FLAT.phone : FLAT.desktop),
);

/** Ce qu'on lit déjà à côté ne se répète pas sur l'espace. Un nombre n'est écrit qu'une fois, sur le premier espace. */
const readable = computed(() =>
  !flat.value && (docked.value || top.value.length) ? (openSpace.value?.keys ?? []) : [],
);
function signs(id: string | null, pages: readonly MenuPage[]) {
  const hidden = pages.filter(({ key }) => !readable.value.includes(key));
  const own = hidden.filter(({ key }) => !id || spaceWith(spaces.value, key)?.id === id);
  const busy = own.find((page) => page.busy?.());
  const count = own.reduce((sum, page) => sum + (page.count?.() ?? 0), 0);
  const fresh = own.filter(({ key }) => isNew(key) && key !== openPage.value?.key);
  return {
    count,
    busy: busy?.busy?.() ?? null,
    fresh: fresh.length > 0,
    said: [
      count && tr('{count} à faire', { count }),
      busy?.busy?.(),
      fresh.length &&
        tr('nouveau : {names}', { names: fresh.map(({ label }) => label).join(', ') }),
    ]
      .filter(Boolean)
      .join(', '),
  };
}
interface Tab extends ReturnType<typeof signs> {
  key: string;
  label: string;
  icon: IconName;
  to: string;
  on: boolean;
  space?: MenuSpace;
}
const tabs = computed<Tab[]>(() =>
  flat.value
    ? spaces.value[0]!.pages.map((page) => ({
        ...signs(null, [page]),
        key: page.key,
        label: page.label,
        icon: page.icon,
        to: page.to,
        on: page.key === openPage.value?.key,
      }))
    : spaces.value.slice(0, phone.value ? PHONE_SPACES : undefined).map((space) => ({
        ...signs(space.id, space.pages),
        key: space.id,
        label: space.name,
        icon: space.glyph,
        to: doorOf(space),
        on: space.id === openSpace.value?.id,
        space,
      })),
);
const all = computed(() => signs(null, loose.value));

/* ---- Panneau ----------------------------------------------------------------------------------------------------------- */
const STORAGE = 'decroche.menu.folded';
const folded = ref(localStorage.getItem(STORAGE) === 'true');
watch(folded, (value) => localStorage.setItem(STORAGE, String(value)));
const docked = computed(
  () => !phone.value && !flat.value && !!openSpace.value && !folded.value && !tight.value,
);
/** Espace ouvert par-dessus la page */
const peeked = ref<string | null>(null);
const over = computed(() =>
  docked.value ? undefined : spaces.value.find(({ id }) => id === peeked.value),
);
const shown = computed(() => (docked.value ? openSpace.value : over.value));
/** Un module arrivé sans dire où aller : l'espace ouvert le propose, une fois */
const arrived = computed(() => loose.value.find(({ key }) => isNew(key)));
/** Sur téléphone, les pages de l'espace, en haut */
const top = computed(() =>
  phone.value && !flat.value && (openSpace.value?.pages.length ?? 0) > 1
    ? openSpace.value!.pages
    : [],
);

const panelId = useId();
const root = useTemplateRef<HTMLElement>('root');
const panel = useTemplateRef<HTMLElement>('panel');
/** Un clic change d'espace ; sans panneau à côté, il montre d'abord ses pages */
const peeks = (tab: Tab) => !phone.value && !!tab.space && !docked.value && opens(tab.space);
const opens = (space: MenuSpace) =>
  // Rien à choisir : l'espace d'une seule page l'ouvre. Réglages et « Tout » gardent leur écran, replié ou non.
  space.pages.length > 1 && (folded.value || tight.value);

async function peek(id: string): Promise<void> {
  if (peeked.value === id) return close();
  peeked.value = id;
  await nextTick();
  const rows = [...(panel.value?.querySelectorAll<HTMLElement>('.row-link') ?? [])];
  const row = rows.find((one) => one.hasAttribute('aria-current')) ?? rows[0];
  row?.focus({ preventScroll: true });
}
function close(back = true): void {
  const id = peeked.value;
  peeked.value = null;
  if (id && back) root.value?.querySelector<HTMLElement>(`[data-space="${id}"]`)?.focus();
}
function onAway({ target }: Event): void {
  if (over.value && target instanceof Element && !target.closest('.panel, [data-space]'))
    close(false);
}
function onLeave({ relatedTarget }: FocusEvent): void {
  if (over.value && relatedTarget instanceof Element && !panel.value?.contains(relatedTarget))
    close(false);
}
watch([() => route.path, docked, phone], () => (peeked.value = null));

/** Repliée, ou trop étroite pour le garder : la même touche montre les pages, puis les range */
function fold(): void {
  if (flat.value) return;
  if (tight.value) void peek((openSpace.value ?? spaces.value[0]!).id);
  else folded.value = !folded.value;
}
function keep(): void {
  if (over.value) chooseSpace(over.value.id);
  folded.value = false;
}
function onKey(event: KeyboardEvent): void {
  if (phone.value || !isShortcut(event)) return;
  // La touche, pas le signe : sur un clavier français, 1 est sous la majuscule
  const at = Number(/^Digit([1-9])$/.exec(event.code)?.[1] ?? 0);
  const tab = tabs.value[at - 1];
  if (tab) {
    if (tab.space) chooseSpace(tab.space.id);
    void router.push(tab.to);
  } else if (event.key.toLowerCase() === 'm') fold();
  else return;
  event.preventDefault();
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onAway);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
  document.removeEventListener('pointerdown', onAway);
});

/* ---- Outils ------------------------------------------------------------------------------------------------------------- */
/** Sites en cours de lecture ou en attente */
const reading = computed(() =>
  summary.value ? summary.value.jobs.running + summary.value.jobs.queued : 0,
);
const readingText = computed(() =>
  tr('{count} {count:site|sites} en cours de lecture', { count: reading.value }),
);
const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl ';
const keysOf = (letter: string) => `${MOD}${letter.toUpperCase()}`;
/** Un panneau dont la page est ouverte y est déjà en grand */
const panels = computed(() => sidePanels.value.filter(({ page }) => !page || !isOn(page)));

const other = LOCALE_OPTIONS.find((option) => option.value !== currentLocale())!;
const ACCOUNT: MenuItem[] = [
  { key: 'profile', label: tr('Mon compte'), icon: 'user' },
  { key: 'locale', label: other.label, icon: 'languages' },
  { key: 'brand', label: tr('La charte de Décroche'), icon: 'bookmark' },
  { key: 'logout', label: tr('Se déconnecter'), icon: 'logOut', separated: true },
];
function onAccount(key: string): void {
  if (key === 'profile') void router.push('/settings/profile');
  else if (key === 'locale') changeLocale(other.value);
  else if (key === 'brand') void router.push('/brand');
  else void logout();
}
</script>

<template>
  <div ref="root" class="menu">
    <nav v-if="top.length" class="top chips line" :aria-label="openSpace?.name">
      <RouterLink
        v-for="page in top"
        :key="page.key"
        :to="page.to"
        class="chip sm"
        :aria-current="page.key === openPage?.key ? 'page' : undefined"
        >{{ page.label }}<Spinner v-if="page.busy?.()" :size="12" /><span
          v-if="page.count?.()"
          class="count"
          >{{ page.count() }}</span
        ><span v-if="isNew(page.key) && page.key !== openPage?.key" class="fresh">{{
          tr('Nouveau')
        }}</span></RouterLink
      >
    </nav>

    <div class="rail">
      <RouterLink to="/clients" class="home" :aria-label="tr('Décroche, à faire')"
        ><BrandMark :size="30"
      /></RouterLink>
      <nav class="tabs" :aria-label="tr('Navigation principale')">
        <component
          :is="peeks(tab) ? 'button' : 'RouterLink'"
          v-for="(tab, index) in tabs"
          :key="tab.key"
          v-bind="
            peeks(tab)
              ? {
                  type: 'button',
                  'aria-expanded': over?.id === tab.key,
                  'aria-controls': over?.id === tab.key ? panelId : undefined,
                }
              : { to: tab.to }
          "
          class="tab"
          :class="{ on: over?.id === tab.key }"
          :data-space="tab.space?.id"
          :aria-current="tab.on ? 'page' : undefined"
          :title="phone || index > 8 ? tab.label : `${tab.label} (${index + 1})`"
          @click="peeks(tab) ? peek(tab.key) : tab.space && chooseSpace(tab.space.id)"
        >
          <span class="glyph"
            ><Icon :name="tab.icon" :size="22" /><span
              v-if="tab.count"
              class="badge"
              aria-hidden="true"
              >{{ tab.count > 99 ? '99+' : tab.count }}</span
            ><Spinner v-else-if="tab.busy" class="working" :size="15" /><span
              v-else-if="tab.fresh"
              class="dot"
            ></span></span
          ><span class="ellipsis">{{ tab.label }}</span
          ><span v-if="tab.said" class="sr-only">, {{ tab.said }}</span>
        </component>
        <span class="line" aria-hidden="true"></span>
        <RouterLink
          :to="ALL_ROOT"
          class="tab"
          :title="tr('Tous les modules')"
          :aria-current="
            isOn(ALL_ROOT) || (openPage && !tabs.some(({ on }) => on)) ? 'page' : undefined
          "
        >
          <span class="glyph"
            ><Icon name="grid" :size="22" /><Spinner
              v-if="all.busy"
              class="working"
              :size="15" /><span v-else-if="all.fresh || all.count" class="dot"></span></span
          >{{ tr('Tout') }}<span v-if="all.said" class="sr-only">, {{ all.said }}</span>
        </RouterLink>
        <!-- Sur téléphone, la recherche partout rejoint la navigation tant qu'il y a la place -->
        <button
          v-if="phone && tabs.length < PHONE_SPACES"
          type="button"
          class="tab"
          @click="paletteOpen = true"
        >
          <Icon name="search" :size="22" />{{ tr('Chercher') }}
        </button>
      </nav>
      <div v-if="!phone" class="foot">
        <span v-if="reading" class="reading" role="status" :title="readingText"
          ><Icon name="refresh" :size="18" /><span class="sr-only">{{ readingText }}</span></span
        >
        <button
          v-for="item in panels"
          :key="item.id"
          type="button"
          class="tool"
          :class="{ on: openedPanel === item.id }"
          :aria-pressed="openedPanel === item.id"
          :aria-label="item.label"
          :title="`${item.label} (${keysOf(item.shortcut)})`"
          @click="openedPanel = openedPanel === item.id ? null : item.id"
        >
          <Icon :name="item.icon" :size="20" />
        </button>
        <button
          type="button"
          class="tool"
          :aria-label="tr('Chercher partout')"
          :title="tr('Chercher partout ({keys})', { keys: keysOf('K') })"
          @click="paletteOpen = true"
        >
          <Icon name="search" :size="20" />
        </button>
        <div ref="tools" class="panel-control"></div>
        <RouterLink
          :to="SETTINGS_ROOT"
          class="tool"
          :class="{ on: isOn(SETTINGS_ROOT) }"
          :aria-current="isOn(SETTINGS_ROOT) ? 'page' : undefined"
          :aria-label="settingsLabel"
          :title="settingsLabel"
          ><Icon name="sliders" :size="20"
        /></RouterLink>
        <UiMenu
          v-if="me"
          :items="ACCOUNT"
          :heading="
            tr('{name}, {role}', { name: me.name, role: USER_ROLE_LABELS[me.role].toLowerCase() })
          "
          :aria-label="tr('Mon compte')"
          @select="onAccount"
        >
          <template #trigger="{ open, toggle }">
            <button
              type="button"
              class="avatar"
              aria-haspopup="menu"
              :aria-expanded="open"
              :aria-label="tr('Mon compte')"
              :title="me.name"
              @click="toggle"
            >
              {{ initialOf(me.name) }}
            </button>
          </template>
        </UiMenu>
      </div>
    </div>

    <section
      v-if="shown"
      :id="panelId"
      ref="panel"
      class="panel"
      :class="{ over }"
      :aria-label="shown.name"
      @keydown.esc.stop="over && close()"
      @focusout="onLeave"
    >
      <div class="panel-head">
        <h2 class="ellipsis">{{ shown.name }}</h2>
        <RouterLink
          :to="ARRANGE_ROOT"
          class="tool sm"
          :aria-label="tr('Ranger le menu')"
          :title="tr('Ranger le menu')"
          ><Icon name="edit" :size="17"
        /></RouterLink>
        <button
          v-if="!over"
          type="button"
          class="tool sm"
          :aria-label="tr('Replier le menu')"
          :title="`${tr('Replier le menu')} (M)`"
          @click="fold"
        >
          <Icon name="panelLeft" :size="18" />
        </button>
        <button
          v-else-if="!tight"
          type="button"
          class="tool sm"
          :aria-label="tr('Garder le menu ouvert')"
          :title="`${tr('Garder le menu ouvert')} (M)`"
          @click="keep"
        >
          <Icon name="panelLeft" :size="18" />
        </button>
      </div>
      <nav class="scroll" :aria-label="tr('Pages de {space}', { space: shown.name })">
        <ul class="list-plain rows">
          <li v-for="page in shown.pages" :key="page.key">
            <RouterLink
              :to="page.to"
              class="row-link"
              :aria-current="page.key === openPage?.key ? 'page' : undefined"
              @click="
                chooseSpace(shown.id);
                over && close(false);
              "
            >
              <Icon :name="page.icon" :size="19" /><span class="grow ellipsis">{{
                page.label
              }}</span
              ><Spinner v-if="page.busy?.()" :size="13" /><span v-if="page.busy?.()" class="sr-only"
                >, {{ page.busy() }}</span
              ><span v-if="page.count?.()" class="number"
                ><span aria-hidden="true">{{ page.count() }}</span
                ><span class="sr-only"
                  >, {{ tr('{count} à faire', { count: page.count() }) }}</span
                ></span
              ><span v-if="isNew(page.key) && page.key !== openPage?.key" class="fresh">{{
                tr('Nouveau')
              }}</span>
            </RouterLink>
          </li>
        </ul>
      </nav>
      <div v-if="arrived" class="arrived">
        <p>{{ tr('{name} vient d’arriver. Tu le veux ici ?', { name: arrived.label }) }}</p>
        <div class="row">
          <button
            type="button"
            class="btn sm"
            @click="
              placePage(
                'mine',
                arrived.key,
                { to: shown.id },
                tr('{name} est dans {space}', { name: arrived.label, space: shown.name }),
              )
            "
          >
            {{ tr('Ajouter') }}
          </button>
          <button type="button" class="btn ghost sm" @click="saveSeen([arrived.key])">
            {{ tr('Non') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.menu {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
}

.rail {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  width: var(--rail-w);
  min-height: 0;
  padding: 18px 0 14px;
  border-right: 1px solid var(--line);
}

.home {
  flex: none;
  margin-bottom: 22px;
  border-radius: 12px;
}

/* Beaucoup d'espaces : ils défilent, les outils restent */
.tabs {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 0;
  padding: 2px 0;
  overflow-y: auto;
  scrollbar-width: none;
}

.tab {
  display: grid;
  flex: none;
  justify-items: center;
  gap: 4px;
  width: 70px;
  padding: 9px 0 8px;
  border: 0;
  border-radius: 15px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-12);
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition:
    color var(--t-fast) var(--ease),
    background-color var(--t-fast) var(--ease);
}

/* « Prospection » tient entier : un nom peut dépasser le fond de sa case */
.tab > .ellipsis {
  max-width: calc(var(--rail-w) - 3px);
}

.tab:hover {
  color: var(--text);
}

.tab:is([aria-current], .on) {
  background: var(--sunken);
  color: var(--text);
}

.line {
  flex: none;
}

.tabs > .line {
  width: 34px;
  height: 1px;
  margin: 4px 0;
  background: var(--line);
}

.glyph {
  position: relative;
}

/* Le nombre à faire, en Encre : le vert reste au bouton d'appel */
.badge {
  position: absolute;
  top: -7px;
  left: 13px;
  min-width: 18px;
  padding: 0 5px;
  border-radius: var(--r-sm);
  outline: 2px solid var(--surface);
  background: var(--primary);
  color: var(--on-primary);
  font-size: var(--fs-12);
  font-weight: 600;
  line-height: 18px;
  text-align: center;
}

.dot {
  position: absolute;
  top: -2px;
  right: -3px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  outline: 2px solid var(--surface);
  background: var(--primary);
}

.tab:is([aria-current], .on) :is(.badge, .dot) {
  outline-color: var(--sunken);
}

.working {
  position: absolute;
  top: -5px;
  left: 15px;
  outline: 2px solid var(--surface);
  background: var(--surface);
}

.foot {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
}

.panel-control:empty {
  display: none;
}

.tool,
.reading {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: none;
  color: var(--muted);
}

.tool {
  cursor: pointer;
  transition:
    color var(--t-fast) var(--ease),
    background-color var(--t-fast) var(--ease);
}

.tool.sm {
  width: 34px;
  height: 36px;
  border-radius: 11px;
}

.tool:hover,
.tool.on {
  background: var(--sunken);
  color: var(--text);
}

.reading svg {
  animation: turn 1.6s linear infinite;
}

@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}

.avatar {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--face);
  color: var(--text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.avatar:hover {
  background: var(--line-strong);
}

/* ---- Les pages de l'espace ---- */
.panel {
  display: flex;
  flex-direction: column;
  width: var(--panel-w);
  min-height: 0;
  border-right: 1px solid var(--line);
  background: var(--surface);
}

.panel.over {
  position: absolute;
  z-index: 30;
  top: 10px;
  bottom: 10px;
  left: calc(100% + 8px);
  width: 250px;
  height: fit-content;
  max-height: calc(100% - 20px);
  padding-bottom: 8px;
  border: 0;
  border-radius: 18px;
  box-shadow: var(--shadow-pop);
  animation: slide-in var(--t-mid) var(--ease) both;
}

@keyframes slide-in {
  from {
    opacity: 0;
    transform: translateX(-6px);
  }
}

.panel-head {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  height: var(--head-h);
  padding: 0 8px 0 20px;
}

.over .panel-head {
  height: 56px;
}

h2 {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-18);
  letter-spacing: -0.015em;
}

.rows {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1px;
  padding: 0 8px;
}

.row-link {
  display: flex;
  align-items: center;
  gap: 11px;
  min-height: 37px;
  padding: 0 10px;
  border-radius: 12px;
  color: var(--text-2);
  font-weight: 450;
  transition: background-color var(--t-fast) var(--ease);
}

.row-link > svg {
  flex: none;
  color: var(--muted);
}

.row-link:focus-visible {
  outline-offset: -2px;
}

.row-link:hover {
  background: var(--hover);
  color: var(--text);
}

.row-link[aria-current] {
  background: var(--sunken);
  color: var(--text);
  font-weight: 550;
}

.row-link[aria-current] > svg {
  color: var(--text);
}

.number {
  flex: none;
  min-width: 22px;
  padding: 0 6px;
  border-radius: var(--r-sm);
  background: var(--primary);
  color: var(--on-primary);
  font-size: var(--fs-13);
  font-weight: 600;
  line-height: 20px;
  text-align: center;
}

.fresh {
  flex: none;
  color: var(--text);
  font-size: var(--fs-13);
  font-weight: 600;
}

.chip[aria-current] .count {
  opacity: 0.8;
}

.arrived {
  flex: none;
  margin: 12px 10px 14px;
  padding: 12px 14px 14px;
  border-radius: var(--r);
  background: var(--sunken);
  font-size: var(--fs-14);
  line-height: 1.4;
  --btn-bg: var(--raised);
  --btn-hover: var(--raised-hover);
}

.arrived .row {
  margin-top: 8px;
}

@media (max-width: 1100px) {
  .tab {
    width: 64px;
  }
}

/* Téléphone : les espaces en bas, les pages en haut ; tout s'efface quand une conversation est ouverte (App.vue) */
@media (max-width: 860px) {
  .menu {
    display: contents;
  }

  .menu > .top {
    flex: none;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line);
  }

  .rail {
    order: 2;
    width: auto;
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
    border-top: 1px solid var(--line);
    border-right: 0;
  }

  .home,
  .tabs > .line {
    display: none;
  }

  .tabs {
    flex-direction: row;
    gap: 0;
    overflow: visible;
  }

  .tab {
    flex: 1;
    min-width: 0;
    max-width: 110px;
    margin-inline: auto;
  }

  .tab > .ellipsis {
    max-width: 100%;
  }

  .tab[aria-current] {
    background: none;
  }

  .tab[aria-current] :is(.badge, .dot) {
    outline-color: var(--surface);
  }
}
</style>

<script setup lang="ts">
/**
 * La coquille de Décroche : le menu, à gauche sur ordinateur et en bas sur téléphone.
 * Tout le reste se passe dedans. ⌘K mène partout sans lâcher le clavier ; un module peut ajouter
 * son panneau à droite de la page, avec son raccourci.
 */
import { computed, onMounted, onUnmounted, provide, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { USER_ROLE_LABELS } from '../shared/accounts';
import { currentLocale, tr } from '../shared/i18n';
import BrandMark from './brand/BrandMark.vue';
import AddClientDialog from './clients/AddClientDialog.vue';
import CallPill from './clients/CallPill.vue';
import MeetingDialog from './clients/MeetingDialog.vue';
import { meetingDialog } from './clients/meetings';
import { dueCount } from './clients/inbox';
import ConfirmDialog from './components/ConfirmDialog.vue';
import Icon from './components/Icon.vue';
import Spinner from './components/Spinner.vue';
import ToastHost from './components/ToastHost.vue';
import UiMenu, { type MenuItem } from './components/ui/UiMenu.vue';
import { dialog } from './feedback';
import { changeLocale, LOCALE_OPTIONS } from './i18n';
import CommandPalette from './layout/CommandPalette.vue';
import { addingClient, openedPanel, paletteOpen, paneOpen, PANEL_CONTROL } from './layout/layout';
import { shownNav } from './layout/nav';
import { initialOf, loadLeads, refreshLeads } from './leads';
import { loadMoneyDisplay } from './money';
import { loadProducts } from './products';
import { isAdmin, logout, me } from './session';
import { loadStatuses } from './statuses';
import { moduleNotices, refreshModules, sidePanels } from './modules/registry';
import type { ModuleNotice } from './modules/types';
import { refreshSummary, summary } from './summary';
import { loadTags } from './tags';

const route = useRoute();
const router = useRouter();
provide(PANEL_CONTROL, useTemplateRef<HTMLElement>('panel-control'));

const isOn = (to: string) => route.path === to || route.path.startsWith(`${to}/`);
/** La conversation ouverte montre déjà l'appel en cours */
const inConversation = computed(
  () =>
    !!route.params.id &&
    isOn('/clients') &&
    (route.params.page === 'discussion' || (!route.params.page && route.query.write !== undefined)),
);

/** Sites en cours de lecture ou en attente */
const reading = computed(() =>
  summary.value ? summary.value.jobs.running + summary.value.jobs.queued : 0,
);
const readingText = computed(() =>
  tr('{count} {count:site|sites} en cours de lecture', { count: reading.value }),
);

/** Ce qui empêche de travailler, et rien d'autre. Seul un administrateur peut y faire quelque chose. */
const notices = computed<ModuleNotice[]>(() => {
  if (!summary.value || route.meta.bare) return [];
  const { budget, claudeConfigured } = summary.value;
  const list: ModuleNotice[] = [];
  if (budget.exhausted)
    list.push({
      text: tr('Le budget IA du mois est atteint : plus de recherche ni de texte proposé.'),
      link: tr('Changer le budget'),
      to: '/settings/models',
      danger: true,
    });
  if (!claudeConfigured)
    list.push({
      text: tr('Il manque la clé de Claude : pas de recherche ni de texte proposé.'),
      link: tr('Ajouter la clé'),
      to: '/settings/models#keys',
    });
  // Un commercial n'y peut rien : il l'apprend là où ça compte pour lui
  return isAdmin.value ? [...list, ...moduleNotices.value] : list;
});

/* ---- Compte --------------------------------------------------------------------------------------------------------- */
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

/* ---- Raccourcis ------------------------------------------------------------------------------------------------------ */
const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl ';
const SEARCH_KEYS = `${MOD}K`;
const keysOf = (letter: string) => `${MOD}${letter.toUpperCase()}`;
/** Un panneau dont la page est ouverte y est déjà en grand */
const panels = computed(() => sidePanels.value.filter(({ page }) => !page || !isOn(page)));
const beside = computed(() =>
  route.meta.bare ? undefined : panels.value.find(({ id }) => id === openedPanel.value),
);
const togglePanel = (id: string) => (openedPanel.value = openedPanel.value === id ? null : id);
function onKey(event: KeyboardEvent): void {
  const key = event.key.toLowerCase();
  if (!(event.metaKey || event.ctrlKey)) return;
  const panel = sidePanels.value.find(({ shortcut }) => shortcut.toLowerCase() === key);
  if (key !== 'k' && !panel) return;
  if (event.defaultPrevented || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (key !== 'k') {
    if (
      panels.value.includes(panel!) &&
      !document.querySelector('[aria-modal="true"], dialog[open]')
    )
      togglePanel(panel!.id);
    return;
  }
  // Une autre fenêtre attend une réponse : rien ne s'ouvre par-dessus
  if (paletteOpen.value || !document.querySelector('[aria-modal="true"], dialog[open]'))
    paletteOpen.value = !paletteOpen.value;
}
// Retour du navigateur ou du téléphone : ce qui était ouvert par-dessus la page se ferme avec elle
watch(
  () => route.path,
  () => {
    paletteOpen.value = false;
    addingClient.value = false;
    meetingDialog.value = null;
  },
);

/* ---- Données partagées : au démarrage, puis tenues à jour ------------------------------------------------------------- */
let timer = 0;
function tick(): void {
  if (document.hidden) return;
  void refreshSummary();
  // Pendant une lecture de site, l'état de chaque client change vite
  void refreshLeads(reading.value ? 9 : 120);
  refreshModules();
}
function onVisible(): void {
  if (document.hidden) return;
  void refreshSummary();
  void refreshLeads(30);
  refreshModules();
}
onMounted(() => {
  void refreshSummary();
  void loadMoneyDisplay();
  void loadLeads();
  refreshModules();
  void loadStatuses().catch(() => undefined);
  void loadTags().catch(() => undefined);
  void loadProducts().catch(() => undefined);
  timer = window.setInterval(tick, 10_000);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisible);
});
onUnmounted(() => {
  window.clearInterval(timer);
  window.removeEventListener('keydown', onKey);
  document.removeEventListener('visibilitychange', onVisible);
});
</script>

<template>
  <div class="shell" :class="{ 'pane-open': paneOpen, bare: route.meta.bare, beside: !!beside }">
    <div v-if="!route.meta.bare" class="rail">
      <RouterLink to="/clients" class="home" :aria-label="tr('Décroche, à faire')"
        ><BrandMark :size="30"
      /></RouterLink>
      <nav :aria-label="tr('Navigation principale')">
        <RouterLink
          v-for="tab in shownNav"
          :key="tab.to"
          :to="tab.to"
          class="tab"
          :aria-current="isOn(tab.to) ? 'page' : undefined"
        >
          <span class="glyph"
            ><Icon :name="tab.icon" :size="22" /><span
              v-if="tab.to === '/clients' && dueCount"
              class="badge"
              aria-hidden="true"
              >{{ dueCount > 99 ? '99+' : dueCount }}</span
            ><Spinner v-if="tab.busy?.()" class="working" :size="15" /></span
          >{{ tab.label
          }}<span v-if="tab.to === '/clients' && dueCount" class="sr-only"
            >, {{ tr('{count} à faire', { count: dueCount }) }}</span
          ><span v-if="tab.busy?.()" class="sr-only">, {{ tab.busy() }}</span>
        </RouterLink>
        <!-- Sur téléphone, la recherche partout rejoint la navigation -->
        <button type="button" class="tab seek" @click="paletteOpen = true">
          <Icon name="search" :size="22" />{{ tr('Chercher') }}
        </button>
      </nav>
      <div class="foot">
        <span v-if="reading" class="reading" role="status" :title="readingText"
          ><Icon name="refresh" :size="18" /><span class="sr-only">{{ readingText }}</span></span
        >
        <button
          v-for="panel in panels"
          :key="panel.id"
          type="button"
          class="tool"
          :class="{ on: openedPanel === panel.id }"
          :aria-pressed="openedPanel === panel.id"
          :aria-label="panel.label"
          :title="`${panel.label} (${keysOf(panel.shortcut)})`"
          @click="togglePanel(panel.id)"
        >
          <Icon :name="panel.icon" :size="20" />
        </button>
        <button
          type="button"
          class="tool"
          :aria-label="tr('Chercher partout')"
          :title="tr('Chercher partout ({keys})', { keys: SEARCH_KEYS })"
          @click="paletteOpen = true"
        >
          <Icon name="search" :size="20" />
        </button>
        <div ref="panel-control" class="panel-control"></div>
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

    <main class="main">
      <CallPill v-if="!inConversation && !route.meta.bare" class="call" />
      <div
        v-for="notice in notices"
        :key="notice.text"
        class="notice banner"
        :class="{ danger: notice.danger }"
        role="status"
      >
        <Icon name="alert" :size="18" />
        <span
          >{{ notice.text }}
          <RouterLink v-if="isAdmin" :to="notice.to" class="link">{{
            notice.link
          }}</RouterLink><template v-else>{{
            tr('Un administrateur peut régler ça.')
          }}</template></span
        >
      </div>
      <!-- viewKey : garder la même page montée d'un client à l'autre, d'une page de réglages à l'autre -->
      <RouterView v-slot="{ Component, route: current }">
        <component :is="Component" :key="String(current.meta.viewKey ?? current.path)" />
      </RouterView>
    </main>
    <component :is="beside.component" v-if="beside" :key="beside.id" @close="openedPanel = null" />

    <ToastHost />
    <CommandPalette v-if="paletteOpen" @close="paletteOpen = false" />
    <AddClientDialog v-if="addingClient" @close="addingClient = false" />
    <MeetingDialog v-if="meetingDialog" v-bind="meetingDialog" @close="meetingDialog = null" />
    <!-- Montée quand on pose la question : elle passe devant la fenêtre qui la pose -->
    <ConfirmDialog v-if="dialog.open" :key="dialog.id" />
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: var(--rail-w) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  /* clip, pas hidden : un conteneur « hidden » peut encore défiler par programme */
  overflow: clip;
}

/* La charte prend tout l'écran */
.shell.bare {
  grid-template-columns: minmax(0, 1fr);
}

/* Le panneau d'un module à côté de la page ; plus étroit, il passe par-dessus */
@media (min-width: 1241px) {
  .shell.beside {
    grid-template-columns: var(--rail-w) minmax(0, 1fr) minmax(360px, 30vw);
  }
}

.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* Comme sur un téléphone : on retourne à l'appel par le haut de l'écran */
.call {
  flex: none;
  align-self: center;
  max-width: calc(100% - 24px);
  margin-top: 10px;
}

.banner {
  flex: none;
  border-radius: 0;
  padding: 10px 20px;
}

/* ---- Navigation ---- */
.rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 18px 0 14px;
  border-right: 1px solid var(--line);
}

.home {
  margin-bottom: 22px;
  border-radius: 12px;
}

nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tab {
  display: grid;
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
  transition:
    color var(--t-fast) var(--ease),
    background-color var(--t-fast) var(--ease);
}

.tab:hover {
  color: var(--text);
}

.tab[aria-current] {
  background: var(--sunken);
  color: var(--text);
}

.glyph {
  position: relative;
}

.seek {
  display: none;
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

.tab[aria-current] .badge {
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
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: auto;
}

.panel-control:empty {
  display: none;
}

.tool,
.reading {
  display: grid;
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

@media (max-width: 1100px) {
  .tab {
    width: 64px;
  }
}

/* Téléphone : la navigation passe en bas et s'efface quand une conversation est ouverte */
@media (max-width: 860px) {
  .shell {
    display: flex;
    flex-direction: column;
  }

  .main {
    flex: 1;
  }

  .rail {
    order: 2;
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
    border-top: 1px solid var(--line);
    border-right: 0;
  }

  .home,
  .foot {
    display: none;
  }

  nav {
    flex-direction: row;
    width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .tab {
    flex: 1;
    max-width: 110px;
    margin-inline: auto;
    white-space: nowrap;
  }

  .seek {
    display: grid;
    cursor: pointer;
  }

  .tab[aria-current] {
    background: none;
  }

  .tab[aria-current] .badge {
    outline-color: var(--surface);
  }

  .pane-open .rail {
    display: none;
  }
}
</style>

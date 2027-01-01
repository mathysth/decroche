<script setup lang="ts">
/**
 * Décroche's shell: the menu, on the left on desktop and at the bottom on phone. Everything else happens inside. ⌘K
 * leads everywhere without leaving the keyboard; a module can add its panel to the right of the page, with its
 * shortcut.
 */
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';

import { tr } from '../shared/i18n';
import AddClientDialog from './clients/AddClientDialog.vue';
import CallPill from './clients/CallPill.vue';
import MeetingDialog from './clients/MeetingDialog.vue';
import { meetingDialog } from './clients/meetings';
import ConfirmDialog from './components/ConfirmDialog.vue';
import Icon from './components/Icon.vue';
import ToastHost from './components/ToastHost.vue';
import { dialog } from './feedback';
import CommandPalette from './layout/CommandPalette.vue';
import { addingClient, openedPanel, paletteOpen, paneOpen } from './layout/layout';
import MainNav from './layout/MainNav.vue';
import { startSeen, visit } from './layout/menu';
import { loadLeads, refreshLeads } from './leads';
import { loadMoneyDisplay } from './money';
import { loadProducts } from './products';
import { isAdmin } from './session';
import { loadStatuses } from './statuses';
import { moduleNotices, refreshModules, sidePanels } from './modules/registry';
import type { ModuleNotice } from './modules/types';
import { refreshSummary, summary } from './summary';
import { loadTags } from './tags';

const route = useRoute();

const isOn = (to: string) => route.path === to || route.path.startsWith(`${to}/`);
/** The open conversation already shows the call in progress */
const inConversation = computed(
  () =>
    !!route.params.id &&
    isOn('/clients') &&
    (route.params.page === 'discussion' || (!route.params.page && route.query.write !== undefined)),
);

/** Websites being read or waiting */
const reading = computed(() =>
  summary.value ? summary.value.jobs.running + summary.value.jobs.queued : 0,
);

/** What prevents working, and nothing else. Only an administrator can do something about it. */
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
  // A salesperson can do nothing about it: they learn it where it matters to them
  return isAdmin.value ? [...list, ...moduleNotices.value] : list;
});

/* ---- Shortcuts ------------------------------------------------------------------------------------------------------- */
/** A panel whose page is open is already there at full size */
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
  // Another dialog is waiting for an answer: nothing opens on top of it
  if (paletteOpen.value || !document.querySelector('[aria-modal="true"], dialog[open]'))
    paletteOpen.value = !paletteOpen.value;
}
/* ---- Where we are --- */
watch(() => route.path, visit, { immediate: true });
startSeen();
// Browser or phone back: what was open on top of the page closes with it
watch(
  () => route.path,
  () => {
    paletteOpen.value = false;
    addingClient.value = false;
    meetingDialog.value = null;
  },
);

/* ---- Shared data: at startup, then kept up to date -------------------------------------------------------------------- */
let timer = 0;
function tick(): void {
  if (document.hidden) return;
  void refreshSummary();
  // While a website is being read, each client's state changes quickly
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
    <MainNav v-if="!route.meta.bare" class="nav" :beside="!!beside" />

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
      <!-- viewKey: keep the same page mounted from one client to another, from one settings page to another -->
      <RouterView v-slot="{ Component, route: current }">
        <component :is="Component" :key="String(current.meta.viewKey ?? current.path)" />
      </RouterView>
    </main>
    <component :is="beside.component" v-if="beside" :key="beside.id" @close="openedPanel = null" />

    <ToastHost />
    <CommandPalette v-if="paletteOpen" @close="paletteOpen = false" />
    <AddClientDialog v-if="addingClient" @close="addingClient = false" />
    <MeetingDialog v-if="meetingDialog" v-bind="meetingDialog" @close="meetingDialog = null" />
    <!-- Mounted when the question is asked: it goes in front of the dialog asking it -->
    <ConfirmDialog v-if="dialog.open" :key="dialog.id" />
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  /* clip, not hidden: a “hidden” container can still be scrolled programmatically */
  overflow: clip;
}

/* The style guide takes the whole screen */
.shell.bare {
  grid-template-columns: minmax(0, 1fr);
}

/* A module's panel beside the page; when narrower, it goes on top */
@media (min-width: 1241px) {
  .shell.beside {
    grid-template-columns: auto minmax(0, 1fr) minmax(360px, 30vw);
  }
}

.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* Like on a phone: you return to the call from the top of the screen */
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

/* Phone: navigation moves to the bottom and disappears when a conversation is open */
@media (max-width: 860px) {
  .shell {
    display: flex;
    flex-direction: column;
  }

  .main {
    flex: 1;
    order: 1;
  }

  .pane-open > .nav {
    display: none;
  }
}
</style>

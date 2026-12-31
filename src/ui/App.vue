<script setup lang="ts">
/**
 * La coquille de Décroche : le menu, à gauche sur ordinateur et en bas sur téléphone.
 * Tout le reste se passe dedans. ⌘K mène partout sans lâcher le clavier ; un module peut ajouter
 * son panneau à droite de la page, avec son raccourci.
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

/* ---- Raccourcis ------------------------------------------------------------------------------------------------------ */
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
/* ---- Où on est ---- */
watch(() => route.path, visit, { immediate: true });
startSeen();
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
  grid-template-columns: auto minmax(0, 1fr);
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
    grid-template-columns: auto minmax(0, 1fr) minmax(360px, 30vw);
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

/* Téléphone : la navigation passe en bas et s'efface quand une conversation est ouverte */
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

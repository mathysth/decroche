<script setup lang="ts">
/** Ce qu'on peut faire avec les clients choisis : une barre au-dessus de la liste, partie dès que c'est fait. */
import { computed, onMounted, onUnmounted } from 'vue';

import { tr, trServer } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { errorMessage } from '../api';
import Handset from '../brand/Handset.vue';
import Icon, { type IconName } from '../components/Icon.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { ask, toast } from '../feedback';
import { products } from '../products';
import { accountOptions, isAdmin } from '../session';
import { statusDot, statuses } from '../statuses';
import { createTag, tags } from '../tags';
import { listed } from './list';
import { callable } from './run';
import { clearSelection, progress, selectAll, selected, selectedLeads } from './selection';
import {
  approveEmails,
  assign,
  exportCsv,
  forgetSelected,
  linkSentToSelected,
  readSitesOfSelected,
  sellToSelected,
  setStatusOfSelected,
  tagSelected,
} from './several';

defineProps<{ wide?: boolean }>();
const emit = defineEmits<{ run: [leads: LeadSummary[], title: string] }>();

const count = computed(() => selected.value.size);
/** Dans l'ordre de la liste */
const ordered = computed(() => {
  const inList = listed.value.filter((lead) => selected.value.has(lead.id));
  return inList.length === count.value ? inList : selectedLeads.value;
});

interface Menu {
  key: string;
  label: string;
  icon: IconName;
  items: MenuItem[];
  select: (key: string) => void;
}
const NEW_TAG = 'new';
const OWNER = 'owner:';
const NOBODY = 0;
const menus = computed<Menu[]>(() => [
  {
    key: 'step',
    label: tr('Étape'),
    icon: 'columns',
    items: statuses.value.map((status) => ({
      key: status.key,
      label: trServer(status.label),
      dot: statusDot(status.key),
    })),
    select: (key) => void setStatusOfSelected(key),
  },
  {
    key: 'tag',
    label: tr('Étiquette'),
    icon: 'tag',
    items: [
      ...tags.value.map((tag) => ({ key: String(tag.id), label: tag.label, dot: tag.color })),
      {
        key: NEW_TAG,
        label: tr('Nouvelle étiquette'),
        icon: 'plus',
        separated: !!tags.value.length,
      },
    ],
    select: (key) => void addTag(key),
  },
  ...(products.value.length
    ? [
        {
          key: 'sell',
          label: tr('À leur vendre'),
          icon: 'euro' as const,
          items: products.value.map(({ id, name }) => ({ key: String(id), label: name })),
          select: (key: string) =>
            void sellToSelected(products.value.find(({ id }) => String(id) === key)!),
        },
      ]
    : []),
  {
    key: 'more',
    label: tr('Plus'),
    icon: 'more',
    items: [
      ...(ordered.value.some((lead) => lead.autoSequence === 'pending_approval')
        ? [{ key: 'approve', label: tr('Envoyer leurs premiers e-mails'), icon: 'mail' as const }]
        : []),
      ...(ordered.value.some((lead) => !lead.linkSentAt)
        ? [{ key: 'sent', label: tr('Marquer « Lien envoyé »'), icon: 'link' as const }]
        : [{ key: 'unsent', label: tr('Retirer « Lien envoyé »'), icon: 'link' as const }]),
      ...(ordered.value.some((lead) => lead.website)
        ? [{ key: 'read', label: tr('Lire leur site'), icon: 'globe' as const }]
        : []),
      ...(isAdmin.value
        ? [{ key: 'export', label: tr('Exporter en CSV'), icon: 'download' as const }]
        : []),
      ...(count.value < listed.value.length
        ? [
            {
              key: 'all',
              label: tr('Choisir toute la liste ({count})', { count: listed.value.length }),
              icon: 'check' as const,
            },
          ]
        : []),
      // Confier un client est rare : quelques noms ici plutôt qu'un bouton de plus
      ...(isAdmin.value
        ? [
            ...accountOptions.value.filter((account) => account.active),
            { id: NOBODY, name: tr('Personne') },
          ].map(({ id, name }, index) => ({
            key: `${OWNER}${id}`,
            label: name,
            ...(index ? {} : { separated: true, group: tr('Suivi par') }),
          }))
        : []),
      {
        key: 'forget',
        label: tr('Ne plus contacter'),
        icon: 'ban',
        danger: true,
        separated: true,
      },
    ],
    select: onMore,
  },
]);

async function addTag(key: string): Promise<void> {
  if (key !== NEW_TAG) {
    const tag = tags.value.find((item) => String(item.id) === key)!;
    await tagSelected(tag.id, tag.label);
    return;
  }
  const label = await ask({
    title: tr('Nouvelle étiquette'),
    input: { label: tr('Son nom'), value: '' },
    confirmLabel: tr('Ajouter'),
  });
  if (!label?.trim()) return;
  try {
    await tagSelected(await createTag(label.trim()), label.trim());
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
async function setOwner(key: string): Promise<void> {
  const account = accountOptions.value.find((item) => String(item.id) === key);
  if (await assign(selectedLeads.value, account?.id ?? null, account?.name ?? '')) clearSelection();
}
function onMore(key: string): void {
  if (key.startsWith(OWNER)) void setOwner(key.slice(OWNER.length));
  else if (key === 'approve') void approveEmails(ordered.value);
  else if (key === 'sent' || key === 'unsent') void linkSentToSelected(key === 'sent');
  else if (key === 'read') void readSitesOfSelected();
  else if (key === 'export') void exportCsv(ordered.value.map((lead) => lead.id));
  else if (key === 'all') selectAll(listed.value);
  else void forgetSelected();
}
function run(): void {
  const list = ordered.value;
  clearSelection();
  emit('run', list, tr('Ma sélection'));
}

function onKey(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  event.preventDefault();
  clearSelection();
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="bulk" :class="{ wide }" role="region" :aria-label="tr('Clients choisis')">
    <p v-if="progress" class="count" role="status">
      {{ tr('{done} sur {total}…', { done: progress.done, total: progress.total }) }}
    </p>
    <template v-else>
      <p class="count" role="status">{{ tr('{count} {count:client|clients}', { count }) }}</p>
      <button
        v-if="callable(ordered, true).length"
        type="button"
        class="act"
        :aria-label="tr('Enchaîner les appels')"
        :title="tr('Enchaîner les appels')"
        @click="run"
      >
        <Handset :size="19" /><span v-if="wide">{{ tr('Enchaîner les appels') }}</span>
      </button>
      <UiMenu
        v-for="menu in menus"
        :key="menu.key"
        :items="menu.items"
        :heading="menu.key === 'more' ? undefined : menu.label"
        :aria-label="menu.label"
        align="end"
        @select="menu.select"
      >
        <template #trigger="{ open, toggle }">
          <button
            type="button"
            class="act"
            aria-haspopup="menu"
            :aria-expanded="open"
            :aria-label="menu.label"
            :title="menu.label"
            @click="toggle"
          >
            <Icon :name="menu.icon" :size="18" /><span v-if="wide && menu.key !== 'more'">{{
              menu.label
            }}</span>
          </button>
        </template>
      </UiMenu>
    </template>
    <button
      type="button"
      class="act close"
      :aria-label="tr('Ne plus rien choisir')"
      :title="tr('Ne plus rien choisir')"
      @click="clearSelection"
    >
      <Icon name="x" :size="18" />
    </button>
  </div>
</template>

<style scoped>
.bulk {
  position: absolute;
  z-index: 8;
  right: 10px;
  bottom: 12px;
  left: 10px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px 6px 6px 18px;
  border-radius: 24px;
  background: var(--primary);
  color: var(--on-primary);
  animation: rise var(--t-slow) var(--ease);
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
}

.wide {
  right: auto;
  bottom: 22px;
  left: 50%;
  gap: 4px;
  width: max-content;
  max-width: calc(100% - 32px);
  translate: -50% 0;
}

.count {
  margin-right: auto;
  font-weight: 550;
  white-space: nowrap;
}

.wide .count {
  margin-right: 12px;
}

.act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 38px;
  height: 38px;
  padding: 0 10px;
  border: 0;
  border-radius: 19px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--fs-14);
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.act:is(:hover, [aria-expanded='true']) {
  background: rgb(255 255 255 / 14%);
}

.act:focus-visible {
  outline-color: var(--on-primary);
  outline-offset: -3px;
}

@media (max-width: 860px) {
  .bulk,
  .wide {
    right: 8px;
    bottom: 10px;
    left: 8px;
    width: auto;
    max-width: none;
    translate: none;
  }

  .act {
    min-width: 44px;
    height: 44px;
  }

  .act span {
    display: none;
  }
}
</style>

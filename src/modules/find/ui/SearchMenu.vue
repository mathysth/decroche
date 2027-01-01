<script setup lang="ts">
/** Rare actions on a search; those that cost money say how much first */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { type MenuItem, UiMenu } from '../../../sdk/components';
import {
  api,
  formatMoney,
  isAdmin,
  type ModelSettingsResponse,
  providerName,
  tr,
} from '../../../sdk/ui';

import { otherProvider } from '../shared/search-models';
import type { DiscoverySearchDetail } from '../shared/types';
import type { Actions } from './actions';
import { isUnverified } from './triage/table';
import { checkingCost, isActive, isHalted, isSpent } from './words';

const props = defineProps<{ search: DiscoverySearchDetail; actions: Actions; busy: boolean }>();
const emit = defineEmits<{ more: []; rename: [] }>();
const router = useRouter();

const openai = ref(true);
onMounted(async () => {
  try {
    openai.value = (await api.get<ModelSettingsResponse>('/models')).openaiConfigured;
  } catch {
    // The server will refuse if the key is missing
  }
});

const items = computed<MenuItem[]>(() => {
  const { status, provider, costUsd, estimate } = props.search;
  const rename: MenuItem = { key: 'rename', label: tr('Renommer la recherche'), icon: 'edit' };
  if (isActive(status))
    return [rename, { key: 'stop', label: tr('Arrêter la recherche'), icon: 'stop' }];
  const remove: MenuItem = {
    key: 'remove',
    label: tr('Supprimer la recherche'),
    icon: 'trash',
    danger: true,
    separated: status !== 'draft',
  };
  if (status === 'draft') return [rename, remove];

  const list: MenuItem[] = [{ key: 'more', label: tr('En trouver d’autres'), icon: 'plus' }];
  if (isHalted(status)) {
    const spent = isSpent(props.search);
    list.unshift({
      key: 'run',
      label: tr('Reprendre la recherche'),
      icon: 'play',
      hint: spent ? tr('Elle a déjà atteint sa dépense maximum') : undefined,
      disabled: spent,
    });
  }
  const unverified = props.search.items.filter(
    (item) => item.status === 'pending' && isUnverified(item, false),
  ).length;
  if (unverified)
    list.push({
      key: 'reverify',
      label: tr('Vérifier ceux qui restent'),
      icon: 'refresh',
      hint: tr('{count} {count:lieu|lieux}, environ {cost}', {
        count: unverified,
        cost: formatMoney(checkingCost(estimate, unverified)),
      }),
    });
  const other = otherProvider(provider);
  const replay: MenuItem = {
    key: 'replay',
    label: tr('Refaire la même avec {name}', { name: providerName(other) }),
    icon: 'copy',
    // Stopped before spending anything, it doesn't say what the other one would cost
    hint: costUsd
      ? tr('Environ {cost}, et rien ne part avant que tu lances', { cost: formatMoney(costUsd) })
      : tr('Rien ne part avant que tu lances'),
  };
  if (other === 'openai' && !openai.value)
    Object.assign(
      replay,
      isAdmin.value
        ? { key: 'connect', hint: tr('Il manque sa clé, voir comment l’ajouter') }
        : { disabled: true, hint: tr('Pas encore branché') },
    );
  return [rename, ...list, replay, remove];
});

function select(key: string): void {
  if (key === 'rename') emit('rename');
  else if (key === 'more') emit('more');
  else if (key === 'connect') void router.push('/settings/models#keys');
  else void props.actions[key as 'stop' | 'run' | 'reverify' | 'replay' | 'remove']();
}
</script>

<template>
  <UiMenu
    :items="items"
    icon="more"
    align="end"
    button-class="btn ghost icon"
    :aria-label="tr('Autres actions')"
    :disabled="busy"
    @select="select"
  />
</template>

<script setup lang="ts">
/**
 * Onglets et blocs : l'ordre, le nom et ce qu'on cache. Un administrateur choisit pour l'équipe, puis chacun
 * arrange la sienne par-dessus. Ceux des modules se rangent comme les autres. Cacher ne ferme rien : la page garde son adresse et la recherche ⌘K y mène.
 */
import { computed, ref } from 'vue';

import type { LayoutArea, LayoutOwner, Placed } from '../../../shared/layout';
import { tr } from '../../../shared/i18n';
import { infoBlocks } from '../../clients/blocks';
import { leadTabs } from '../../clients/tabs';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import { toast } from '../../feedback';
import { layouts, saveLayout } from '../../layout/arrangement';
import { navItems } from '../../layout/nav';
import SectionPage from '../../layout/SectionPage.vue';
import { salesItems } from '../../sales/pages';
import { isAdmin } from '../../session';
import { useAction } from '../shared/action';
import LayoutList from './LayoutList.vue';

const AREAS: { value: LayoutArea; label: string }[] = [
  { value: 'nav', label: tr('Menu') },
  { value: 'lead-tabs', label: tr('Onglets d’un client') },
  { value: 'lead-blocks', label: tr('Blocs d’un client') },
  { value: 'sales', label: tr('Pages de Ventes') },
];
const OWNERS: { value: LayoutOwner; label: string }[] = [
  { value: 'team', label: tr('Toute l’équipe') },
  { value: 'mine', label: tr('Moi') },
];
const owner = ref<LayoutOwner>(isAdmin.value ? 'team' : 'mine');
const text = computed(() =>
  owner.value === 'team'
    ? tr(
        'C’est ce que tout le monde voit au départ. Chacun peut ensuite arranger la sienne. Cacher ne bloque l’accès à personne.',
      )
    : tr('Range, renomme ou cache ce que tu veux : ça ne change que ton écran.'),
);
const area = ref<LayoutArea>('nav');
const items = computed<Placed[]>(
  () =>
    ({
      nav: navItems.value,
      'lead-tabs': leadTabs.value,
      'lead-blocks': infoBlocks.value,
      sales: salesItems.value.filter((page) => !page.adminOnly || isAdmin.value),
    })[area.value],
);

const { busy, run } = useAction();
async function reset(): Promise<void> {
  const [whose, place] = [owner.value, area.value];
  const before = layouts.value[whose][place]!;
  const put = (entries: typeof before | null) =>
    run('reset', async () => {
      await saveLayout(whose, place, entries);
      return true;
    });
  if (await put(null))
    toast(
      whose === 'team'
        ? tr('Tout est revenu comme au départ')
        : tr('Tu as de nouveau la disposition de l’équipe'),
      'ok',
      undefined,
      { label: tr('Annuler'), run: () => void put(before) },
    );
}
</script>

<template>
  <SectionPage :title="tr('Onglets et blocs')" :text="text">
    <template #actions>
      <button
        v-if="layouts[owner][area]"
        type="button"
        class="btn"
        :disabled="!!busy"
        @click="reset"
      >
        {{ owner === 'team' ? tr('Remettre comme au départ') : tr('Reprendre celle de l’équipe') }}
      </button>
    </template>
    <div class="choices">
      <UiSegmented v-if="isAdmin" v-model="owner" :options="OWNERS" :aria-label="tr('Pour qui')" />
      <UiSegmented v-model="area" :options="AREAS" :aria-label="tr('Endroit')" />
      <p v-if="owner === 'team' && layouts.mine[area]" class="muted">
        {{ tr('Tu as arrangé cet endroit pour toi : ton écran garde tes choix.') }}
      </p>
    </div>
    <LayoutList :key="`${owner} ${area}`" :owner="owner" :area="area" :items="items" />
  </SectionPage>
</template>

<style scoped>
.choices {
  display: grid;
  justify-items: start;
  gap: var(--s3);
  margin-bottom: var(--s4);
}

.choices > * {
  max-width: 100%;
  margin: 0;
  overflow-x: auto;
}
</style>

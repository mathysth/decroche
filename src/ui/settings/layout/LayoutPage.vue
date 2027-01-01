<script setup lang="ts">
/**
 * Menu, tabs and blocks: what you see, in what order and under what name. An administrator chooses for the team, then
 * each person arranges their own on top. What modules add is arranged like the rest. Removing closes nothing: the page
 * keeps its address, “All” and the ⌘K search lead to it. The menu's pencil opens the same page, on the menu (/menu).
 */
import { computed, ref, useTemplateRef } from 'vue';
import { useRouter } from 'vue-router';

import type { LayoutArea, LayoutOwner, Placed } from '../../../shared/layout';
import { tr } from '../../../shared/i18n';
import { infoBlocks } from '../../clients/blocks';
import { leadTabs } from '../../clients/tabs';
import Icon from '../../components/Icon.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import { toast } from '../../feedback';
import { layouts, saveLayout } from '../../layout/arrangement';
import SectionPage from '../../layout/SectionPage.vue';
import { canAddSpace, resetSpaces } from '../../layout/spaces/edit';
import SpacesEditor from '../../layout/spaces/SpacesEditor.vue';
import { isAdmin } from '../../session';
import { useAction } from '../shared/action';
import LayoutList from './LayoutList.vue';

/** `menuOnly`: opened from the menu, for yourself first */
const props = defineProps<{ menuOnly?: boolean }>();
const router = useRouter();

type Area = 'menu' | LayoutArea;
const AREAS: { value: Area; label: string }[] = [
  { value: 'menu', label: tr('Menu') },
  { value: 'lead-tabs', label: tr('Onglets d’un client') },
  { value: 'lead-blocks', label: tr('Blocs d’un client') },
];
const OWNERS: { value: LayoutOwner; label: string }[] = [
  { value: 'team', label: tr('Toute l’équipe') },
  { value: 'mine', label: tr('Moi') },
];
const owner = ref<LayoutOwner>(isAdmin.value && !props.menuOnly ? 'team' : 'mine');
const area = ref<Area>('menu');
const text = computed(() => {
  if (area.value === 'menu')
    return owner.value === 'team'
      ? tr('C’est le menu que tout le monde a au départ. Chacun peut ensuite arranger le sien.')
      : tr('Crée tes espaces et mets-y ce que tu veux : ça ne change que ton écran.');
  return owner.value === 'team'
    ? tr(
        'C’est ce que tout le monde voit au départ. Chacun peut ensuite arranger la sienne. Cacher ne bloque l’accès à personne.',
      )
    : tr('Range, renomme ou cache ce que tu veux : ça ne change que ton écran.');
});
const items = computed<readonly Placed[]>(() =>
  area.value === 'lead-tabs' ? leadTabs.value : infoBlocks.value,
);
const isArranged = (whose: LayoutOwner) => {
  const layout = layouts.value[whose];
  return area.value === 'menu'
    ? !!(layout.spaces ?? layout.nav ?? layout.sales)
    : !!layout[area.value];
};

const board = useTemplateRef('board');
const { busy, run } = useAction();
async function reset(): Promise<void> {
  const [whose, place] = [owner.value, area.value];
  const said =
    whose === 'team'
      ? tr('Tout est revenu comme au départ')
      : place === 'menu'
        ? tr('Tu as de nouveau le menu de l’équipe')
        : tr('Tu as de nouveau la disposition de l’équipe');
  if (place === 'menu') return resetSpaces(whose, said);
  const before = layouts.value[whose][place]!;
  const put = (entries: typeof before | null) =>
    run('reset', async () => {
      await saveLayout(whose, place, entries);
      return true;
    });
  if (await put(null))
    toast(said, 'ok', undefined, { label: tr('Annuler'), run: () => void put(before) });
}

/** We return to where we were */
function done(): void {
  if (window.history.state?.back) router.back();
  else void router.push('/clients');
}
</script>

<template>
  <SectionPage
    :title="menuOnly ? tr('Ranger le menu') : tr('Menu, onglets et blocs')"
    :text="text"
    :wide="area === 'menu'"
  >
    <template #actions>
      <button v-if="isArranged(owner)" type="button" class="btn" :disabled="!!busy" @click="reset">
        {{
          owner === 'team'
            ? tr('Remettre comme au départ')
            : area === 'menu'
              ? tr('Reprendre celui de l’équipe')
              : tr('Reprendre celle de l’équipe')
        }}
      </button>
      <button v-if="menuOnly" type="button" class="btn primary" @click="done">
        {{ tr('Terminé') }}
      </button>
    </template>
    <div class="choices">
      <UiSegmented v-if="isAdmin" v-model="owner" :options="OWNERS" :label="tr('Pour qui')" />
      <UiSegmented v-if="!menuOnly" v-model="area" :options="AREAS" :label="tr('Endroit')" />
      <button
        v-if="area === 'menu'"
        type="button"
        class="btn sm create"
        :disabled="!canAddSpace(owner)"
        @click="board?.create()"
      >
        <Icon name="plus" :size="16" />{{ tr('Créer un espace') }}
      </button>
      <p v-if="owner === 'team' && isArranged('mine')" class="muted">
        {{ tr('Tu as arrangé cet endroit pour toi : ton écran garde tes choix.') }}
      </p>
    </div>
    <SpacesEditor v-if="area === 'menu'" ref="board" :key="owner" :owner="owner" />
    <LayoutList v-else :key="`${owner} ${area}`" :owner="owner" :area="area" :items="items" />
  </SectionPage>
</template>

<style scoped>
.choices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s3);
  margin-bottom: var(--s4);
}

.choices > * {
  max-width: 100%;
  margin: 0;
}

.choices > p {
  flex-basis: 100%;
}
</style>

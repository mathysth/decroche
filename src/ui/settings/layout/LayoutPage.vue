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
  { value: 'lead-tabs', label: tr('Client tabs') },
  { value: 'lead-blocks', label: tr('Client blocks') },
];
const OWNERS: { value: LayoutOwner; label: string }[] = [
  { value: 'team', label: tr('Whole team') },
  { value: 'mine', label: tr('Me') },
];
const owner = ref<LayoutOwner>(isAdmin.value && !props.menuOnly ? 'team' : 'mine');
const area = ref<Area>('menu');
const text = computed(() => {
  if (area.value === 'menu')
    return owner.value === 'team'
      ? tr('This is the menu everyone starts with. Each person can then arrange their own.')
      : tr(
          'Create your own spaces and put whatever you want in them: it only changes your screen.',
        );
  return owner.value === 'team'
    ? tr(
        'This is what everyone sees to begin with. Each person can then arrange their own. Hiding doesn’t block anyone’s access.',
      )
    : tr('Reorder, rename or hide whatever you want: it only changes your screen.');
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
      ? tr('Everything is back to how it was')
      : place === 'menu'
        ? tr('You’re back to the team’s menu')
        : tr('You’re back to the team’s layout');
  if (place === 'menu') return resetSpaces(whose, said);
  const before = layouts.value[whose][place]!;
  const put = (entries: typeof before | null) =>
    run('reset', async () => {
      await saveLayout(whose, place, entries);
      return true;
    });
  if (await put(null))
    toast(said, 'ok', undefined, { label: tr('Cancel'), run: () => void put(before) });
}

/** We return to where we were */
function done(): void {
  if (window.history.state?.back) router.back();
  else void router.push('/clients');
}
</script>

<template>
  <SectionPage
    :title="menuOnly ? tr('Arrange the menu') : tr('Menu, tabs and blocks')"
    :text="text"
    :wide="area === 'menu'"
  >
    <template #actions>
      <button v-if="isArranged(owner)" type="button" class="btn" :disabled="!!busy" @click="reset">
        {{
          owner === 'team'
            ? tr('Reset to default')
            : area === 'menu'
              ? tr('Use the team’s menu')
              : tr('Use the team’s layout')
        }}
      </button>
      <button v-if="menuOnly" type="button" class="btn primary" @click="done">
        {{ tr('Done') }}
      </button>
    </template>
    <div class="choices">
      <UiSegmented v-if="isAdmin" v-model="owner" :options="OWNERS" :label="tr('For whom')" />
      <UiSegmented v-if="!menuOnly" v-model="area" :options="AREAS" :label="tr('Where')" />
      <button
        v-if="area === 'menu'"
        type="button"
        class="btn sm create"
        :disabled="!canAddSpace(owner)"
        @click="board?.create()"
      >
        <Icon name="plus" :size="16" />{{ tr('Create a space') }}
      </button>
      <p v-if="owner === 'team' && isArranged('mine')" class="muted">
        {{ tr('You arranged this place for yourself: your screen keeps your choices.') }}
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

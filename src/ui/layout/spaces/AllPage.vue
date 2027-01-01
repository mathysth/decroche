<script setup lang="ts">
/** Everything that is enabled, by topic: from here you open a page, and choose your spaces */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { tr } from '../../../shared/i18n';
import { SPACE_CATEGORIES } from '../../../shared/spaces';
import Icon from '../../components/Icon.vue';
import Spinner from '../../components/Spinner.vue';
import { fold } from '../../components/ui/popover';
import UiMenu from '../../components/ui/UiMenu.vue';
import { SETTINGS_ROOT } from '../../settings/pages';
import { PHONE_QUERY, useMediaQuery } from '../../viewport';
import { paletteOpen } from '../layout';
import {
  ARRANGE_ROOT,
  CATEGORIES,
  chooseSpace,
  doorOf,
  isNew,
  loose,
  pages,
  PHONE_SPACES,
  settingsLabel,
  spaces,
  spacesOf,
  type MenuPage,
} from '../menu';
import { chooseIn, spaceChoices } from './edit';
import SpaceDialog from './SpaceDialog.vue';

const router = useRouter();
const phone = useMediaQuery(PHONE_QUERY);

const query = ref('');
const found = computed(() => {
  const words = fold(query.value.trim()).split(/\s+/);
  return pages.value.filter((page) => {
    const where = spacesOf(page.key).map(({ name }) => name);
    const text = fold([page.label, page.original, page.words, ...where].join(' '));
    return words.every((word) => text.includes(word));
  });
});
/** A page with two topics is under the first: here, each appears only once */
const groups = computed(() =>
  [
    ...SPACE_CATEGORIES.map((id) => ({
      title: CATEGORIES[id].label,
      pages: found.value.filter(({ categories }) => categories[0] === id),
    })),
    { title: tr('Autres'), pages: found.value.filter(({ categories }) => !categories.length) },
  ].filter((group) => group.pages.length),
);
const first = computed(() => (query.value.trim() ? groups.value[0]?.pages[0] : undefined));
const where = (page: MenuPage) =>
  spacesOf(page.key)
    .map(({ name }) => name)
    .join(', ');

const creating = ref<MenuPage | null>(null);
function choose(page: MenuPage, key: string): void {
  if (key === 'new') creating.value = page;
  else chooseIn('mine', page, key.slice('put:'.length));
}

const field = ref<HTMLInputElement | null>(null);
// With touch, the keyboard would hide half the page
onMounted(() => !phone.value && field.value?.focus());
</script>

<template>
  <h1 class="sr-only">{{ tr('Tous les modules') }}</h1>
  <div class="bar">
    <label class="seek">
      <Icon name="search" :size="20" />
      <input
        ref="field"
        v-model="query"
        type="text"
        :aria-label="tr('Chercher un module')"
        :placeholder="tr('Chercher un module')"
        enterkeyhint="go"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        @keydown.enter="first && router.push(first.to)"
        @keydown.esc="query = ''"
      />
    </label>
    <RouterLink v-if="!phone" :to="ARRANGE_ROOT" class="btn sm"
      ><Icon name="edit" :size="16" />{{ tr('Ranger le menu') }}</RouterLink
    >
  </div>

  <div class="scroll">
    <div class="body">
      <section v-if="loose.length && !query.trim()" class="loose">
        <h2>{{ tr('Dans aucun espace') }}</h2>
        <div class="chips">
          <UiMenu
            v-for="page in loose"
            :key="page.key"
            :items="spaceChoices('mine', page)"
            :heading="tr('Mettre {name} dans', { name: page.label })"
            :aria-label="tr('Mettre {name} dans', { name: page.label })"
            @select="choose(page, $event)"
          >
            <template #trigger="{ open, toggle }">
              <button
                type="button"
                class="chip"
                aria-haspopup="menu"
                :aria-expanded="open"
                @click="toggle"
              >
                <Icon :name="page.icon" :size="16" />{{ page.label
                }}<span v-if="isNew(page.key)" class="fresh">{{ tr('Nouveau') }}</span
                ><Icon name="plus" :size="14" />
              </button>
            </template>
          </UiMenu>
        </div>
      </section>

      <div class="cols">
        <section v-for="group in groups" :key="group.title">
          <h2>{{ group.title }}</h2>
          <ul class="list-plain">
            <li
              v-for="page in group.pages"
              :key="page.key"
              class="tile"
              :class="{ active: page === first }"
            >
              <RouterLink :to="page.to" :title="where(page) || undefined">
                <Icon :name="page.icon" :size="19" /><span class="grow ellipsis">{{
                  page.label
                }}</span
                ><Spinner v-if="page.busy?.()" :size="13" /><span
                  v-if="page.busy?.()"
                  class="sr-only"
                  >, {{ page.busy() }}</span
                ><span v-if="page.count?.()" class="number">{{ page.count() }}</span
                ><span v-if="isNew(page.key)" class="fresh">{{ tr('Nouveau') }}</span>
              </RouterLink>
              <UiMenu
                :items="spaceChoices('mine', page)"
                :heading="tr('Mettre {name} dans', { name: page.label })"
                align="end"
                @select="choose(page, $event)"
              >
                <template #trigger="{ open, toggle }">
                  <button
                    type="button"
                    class="more"
                    aria-haspopup="menu"
                    :aria-expanded="open"
                    :aria-label="tr('Choisir les espaces de {name}', { name: page.label })"
                    :title="tr('Choisir ses espaces')"
                    @click="toggle"
                  >
                    <Icon name="more" :size="18" />
                  </button>
                </template>
              </UiMenu>
            </li>
          </ul>
        </section>
      </div>
      <p v-if="!groups.length" class="muted" role="status">
        {{ tr('Je ne trouve rien avec ces mots.') }}
      </p>

      <ul v-if="phone && !query.trim()" class="list-plain links">
        <!-- Those that don't have room at the bottom of the screen -->
        <li v-for="space in spaces.slice(PHONE_SPACES)" :key="space.id">
          <RouterLink :to="doorOf(space)" @click="chooseSpace(space.id)"
            ><Icon :name="space.glyph" :size="19" />{{
              tr('Aller dans {space}', { space: space.name })
            }}</RouterLink
          >
        </li>
        <li>
          <RouterLink :to="ARRANGE_ROOT"
            ><Icon name="edit" :size="19" />{{ tr('Ranger le menu') }}</RouterLink
          >
        </li>
        <li>
          <RouterLink :to="SETTINGS_ROOT"
            ><Icon name="sliders" :size="19" />{{ settingsLabel }}</RouterLink
          >
        </li>
        <li>
          <button type="button" @click="paletteOpen = true">
            <Icon name="search" :size="19" />{{ tr('Chercher partout') }}
          </button>
        </li>
      </ul>
    </div>
  </div>
  <SpaceDialog v-if="creating" owner="mine" :first="creating.key" @close="creating = null" />
</template>

<style scoped>
.bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s3);
  height: var(--head-h);
  padding-right: var(--s5);
  border-bottom: 1px solid var(--line);
}

.seek {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  height: 100%;
  padding: 0 22px;
  color: var(--muted);
  cursor: text;
}

.seek input[type='text'] {
  flex: 1;
  height: 100%;
  padding: 0;
  background: none;
  font-size: var(--fs-18);
  outline: 0;
}

.body {
  max-width: 1160px;
  padding: 18px 14px 32px;
}

h2 {
  padding: 6px 10px;
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 450;
  letter-spacing: 0;
}

.loose {
  margin-bottom: var(--s4);
  padding-bottom: var(--s5);
  border-bottom: 1px solid var(--line-soft);
}

.loose .chips {
  padding: 2px 8px 0;
}

.cols {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--s5) var(--s3);
  align-items: start;
}

.tile {
  display: flex;
  align-items: center;
  border-radius: 12px;
}

.tile:is(.active, :hover, :focus-within) {
  background: var(--sunken);
}

.tile a {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 11px;
  min-width: 0;
  min-height: 42px;
  padding: 0 4px 0 10px;
  border-radius: 12px;
}

.tile a > svg,
.links svg {
  flex: none;
  color: var(--muted);
}

.more {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-right: 3px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: none;
  color: var(--muted);
  opacity: 0;
  cursor: pointer;
}

.tile:hover .more,
.more:is(:focus-visible, [aria-expanded='true']) {
  opacity: 1;
}

.more:hover {
  background: var(--raised);
  color: var(--text);
}

.number {
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 550;
}

.fresh {
  font-size: var(--fs-13);
  font-weight: 600;
}

.links {
  margin-top: var(--s5);
  padding-top: var(--s3);
  border-top: 1px solid var(--line-soft);
}

.links :is(a, button) {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  min-height: 48px;
  padding: 0 10px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
}

/* No hover with touch: the button is always visible */
@media (hover: none), (max-width: 860px) {
  .more {
    width: 44px;
    height: 44px;
    opacity: 1;
  }

  .tile a {
    min-height: 48px;
  }
}
</style>

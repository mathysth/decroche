<script setup lang="ts">
/**
 * Section à plusieurs pages (Ventes, Réglages), comme les réglages d'un téléphone : la liste des pages à gauche, la page
 * à droite. Sur grand écran, la première page s'ouvre toute seule (ou la dernière vue) ; sur téléphone, la liste d'abord.
 */
import { computed, provide, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import Icon from '../components/Icon.vue';
import { PHONE_QUERY, useMediaQuery } from '../viewport';
import { SECTION, visibleGroups, type SectionGroup } from './layout';
import SplitView from './SplitView.vue';

const props = defineProps<{ title: string; root: string; groups: SectionGroup[] }>();

const route = useRoute();
const router = useRouter();
const phone = useMediaQuery(PHONE_QUERY);
provide(SECTION, { title: props.title, root: props.root });

const shown = computed(() => visibleGroups(props.groups));
const pages = computed(() => shown.value.flatMap((group) => group.items));
const atRoot = computed(() => route.path.replace(/\/$/, '') === props.root);
const isOn = (to: string) => route.path === to || route.path.startsWith(`${to}/`);

/** Dernière page vue dans cette section, le temps de l'onglet */
const lastKey = `decroche.section${props.root}`;
watch(
  () => route.path,
  (path) => {
    if (pages.value.some((page) => page.to === path)) sessionStorage.setItem(lastKey, path);
  },
  { immediate: true },
);
watch(
  [atRoot, phone],
  () => {
    if (!atRoot.value || phone.value) return;
    const last = sessionStorage.getItem(lastKey);
    const page = pages.value.find(({ to }) => to === last) ?? pages.value[0];
    if (page) void router.replace(page.to);
  },
  { immediate: true },
);
</script>

<template>
  <SplitView :open="!atRoot" :label="title">
    <template #side>
      <!-- Le titre de l'écran est celui de la page, sauf quand on ne voit que la liste -->
      <component :is="atRoot ? 'h1' : 'p'" class="title">{{ title }}</component>
      <nav class="scroll" :aria-label="title">
        <div v-for="(group, index) in shown" :key="group.title ?? index" class="group">
          <h2 v-if="group.title">{{ group.title }}</h2>
          <ul class="list-plain">
            <li v-for="page in group.items" :key="page.to">
              <RouterLink :to="page.to" :aria-current="isOn(page.to) ? 'page' : undefined">
                <span class="label"
                  >{{ page.label }}<small v-if="page.hint">{{ page.hint }}</small></span
                >
                <span v-if="page.count?.()" class="muted small">{{ page.count() }}</span>
                <Icon name="chevronRight" :size="16" />
              </RouterLink>
            </li>
          </ul>
        </div>
      </nav>
    </template>
    <RouterView v-slot="{ Component, route: current }">
      <component :is="Component" :key="current.path" />
    </RouterView>
  </SplitView>
</template>

<style scoped>
.title {
  padding: 20px 20px 10px;
  font-size: var(--fs-24);
  font-weight: 650;
  line-height: var(--lh-tight);
  letter-spacing: -0.025em;
}

nav {
  padding: 0 8px 16px;
}

.group + .group {
  margin-top: 14px;
}

h2 {
  padding: 6px 12px 5px;
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 450;
  letter-spacing: 0;
}

a {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 42px;
  padding: 8px 10px 8px 12px;
  border-radius: var(--r);
  transition: background-color var(--t-fast) var(--ease);
}

a:hover {
  background: var(--hover);
}

a[aria-current] {
  background: var(--sunken);
}

a[aria-current] .label {
  font-weight: 550;
}

.label {
  display: grid;
  flex: 1;
  min-width: 0;
  line-height: 1.35;
}

small {
  color: var(--muted);
  font-size: var(--fs-14);
  font-weight: 400;
}

/* Sur grand écran, la page est déjà à côté : seul le téléphone a besoin de dire qu'on change d'écran */
a svg {
  display: none;
}

@media (max-width: 860px) {
  a {
    min-height: 50px;
  }

  a svg {
    display: block;
    flex: none;
    color: var(--line-control);
  }
}
</style>

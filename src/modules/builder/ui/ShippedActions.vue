<script setup lang="ts">
/** Next to a module shipped with Décroche: read its code, change it, take it with you */
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { UiMenu, type MenuItem } from '../../../sdk/components';
import { tr, trServer, type ModuleInfo } from '../../../sdk/ui';

import { editPageOf, exportApp, isShippedApp } from './apps';

const props = defineProps<{ module: ModuleInfo }>();
const router = useRouter();
const ours = computed(() => isShippedApp(props.module.id));

const ACTIONS: MenuItem[] = [
  { key: 'edit', label: tr('Edit'), icon: 'edit' },
  { key: 'export', label: tr('Export the module'), icon: 'download' },
];
const act = (key: string) =>
  key === 'edit' ? router.push(editPageOf(props.module.id)) : exportApp(props.module.id);
</script>

<template>
  <UiMenu
    v-if="ours"
    :items="ACTIONS"
    icon="more"
    button-class="btn ghost icon"
    align="end"
    :aria-label="tr('More actions, {name}', { name: trServer(module.name) })"
    @select="act"
  />
</template>

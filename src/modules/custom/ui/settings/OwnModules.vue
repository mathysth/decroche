<script setup lang="ts">
/** Les modules faits ici, en haut de Réglages → Modules : les éteindre, les changer, les partager, les supprimer */
import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { LoadState, UiMenu, UiSwitch, type MenuItem } from '../../../../sdk/components';
import {
  api,
  isModuleOn,
  loadEnabledModules,
  toast,
  tr,
  useAction,
  useLoad,
} from '../../../../sdk/ui';

import type { OwnedModule } from '../../shared/definition';
import { API, countText, download, editPageOf, LANG, pageOf } from '../modules';
import DeleteDialog from './DeleteDialog.vue';

const router = useRouter();
const { data: modules, error, load } = useLoad(() => api.get<OwnedModule[]>(`${API}/definitions`));
const { busy, run } = useAction();
const deleting = ref<OwnedModule | null>(null);

async function toggle({ id, name }: OwnedModule, enabled: boolean): Promise<void> {
  const next = await run('toggle', () =>
    api.put<OwnedModule[]>(`${API}/definitions/${id}/enabled`, { enabled }),
  );
  if (!next) return;
  modules.value = next;
  await loadEnabledModules();
  toast(
    enabled
      ? tr('{name} est allumé', { name })
      : tr('{name} est éteint. Ses données restent.', { name }),
  );
}

const ACTIONS: MenuItem[] = [
  { key: 'edit', label: tr('Modifier'), icon: 'edit' },
  { key: 'file', label: tr('Partager le modèle'), icon: 'upload' },
  { key: 'csv', label: tr('Exporter les données en CSV'), icon: 'download' },
  { key: 'delete', label: tr('Supprimer'), icon: 'trash', danger: true, separated: true },
];
function act(key: string, module: OwnedModule): void {
  const path = `${API}/definitions/${module.id}`;
  if (key === 'edit') void router.push(editPageOf(module.id));
  else if (key === 'file') download(`${path}/file`);
  else if (key === 'csv') download(`${path}/entries.csv?${LANG}`);
  else deleting.value = module;
}
async function deleted(next: OwnedModule[]): Promise<void> {
  const name = deleting.value!.name;
  deleting.value = null;
  modules.value = next;
  await loadEnabledModules();
  toast(tr('{name} est supprimé', { name }));
}
</script>

<template>
  <section v-if="error || modules?.length" class="own">
    <h2 class="section-title">
      {{ isModuleOn('builder') ? tr('Faits sans code') : tr('Faits ici') }}
    </h2>
    <LoadState :ready="!!modules" :error="error" @retry="load">
      <ul class="cells">
        <li v-for="module in modules" :key="module.id" class="cell">
          <div class="label">
            <RouterLink v-if="module.enabled" :to="pageOf(module.id)" class="name">{{
              module.name
            }}</RouterLink>
            <template v-else>{{ module.name }}</template>
            <small>{{ countText(module, module.entries) }}</small>
          </div>
          <UiMenu
            :items="ACTIONS"
            icon="more"
            button-class="btn ghost icon"
            align="end"
            :disabled="!!busy"
            :aria-label="tr('Autres actions, {name}', { name: module.name })"
            @select="act($event, module)"
          />
          <UiSwitch
            :model-value="module.enabled"
            :disabled="!!busy"
            :aria-label="tr('Allumer {name}', { name: module.name })"
            @update:model-value="toggle(module, $event)"
          />
        </li>
      </ul>
    </LoadState>
    <DeleteDialog v-if="deleting" :module="deleting" @deleted="deleted" @close="deleting = null" />
  </section>
</template>

<style scoped>
.name {
  justify-self: start;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>

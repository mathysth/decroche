<script setup lang="ts">
/** Changer un module qui sert déjà : renommer ou retirer un champ ne fait perdre aucune valeur */
import { useRouter } from 'vue-router';

import { LoadState, SectionPage } from '../../../../sdk/components';
import { api, loadEnabledModules, toast, tr, useLoad } from '../../../../sdk/ui';

import type { Definition, OwnedModule } from '../../shared/definition';
import { API, countText, LANG, pageOf } from '../modules';
import ModuleForm from './ModuleForm.vue';

const props = defineProps<{ module: string }>();
const router = useRouter();
const path = `${API}/definitions/${props.module}`;
const { data, error, load } = useLoad(() => api.get<OwnedModule>(path));

async function save(definition: Definition): Promise<void> {
  data.value = await api.put<OwnedModule>(`${path}?${LANG}`, {
    definition,
    seen: data.value!.updatedAt,
  });
  await loadEnabledModules();
  toast(tr('Enregistré'));
  await router.push(data.value.enabled ? pageOf(props.module) : '/settings/modules');
}
</script>

<template>
  <SectionPage
    :title="data?.name ?? tr('Modifier le module')"
    :text="
      data?.entries
        ? tr('{what} dedans. Changer les champs ne les efface pas.', {
            what: countText(data, data.entries),
          })
        : undefined
    "
    :back="{ to: '/settings/modules', label: tr('Modules') }"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <ModuleForm
        v-if="data"
        :start="data"
        existing
        :submit="save"
        :submit-label="tr('Enregistrer')"
      />
    </LoadState>
  </SectionPage>
</template>

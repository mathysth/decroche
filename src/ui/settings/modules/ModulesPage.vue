<script setup lang="ts">
/** Modules : ce que l'application sait faire en plus. On allume, on éteint, tout de suite ; rien n'est effacé. */
import { computed, ref } from 'vue';

import type { ModuleSettingValues } from '../../../shared/module-settings';
import type { ModuleInfo } from '../../../shared/modules';
import { tr, trServer } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { confirmAction, toast } from '../../feedback';
import SectionPage from '../../layout/SectionPage.vue';
import { details, loadLeads } from '../../leads';
import ModuleSlot from '../../modules/ModuleSlot.vue';
import { loadEnabledModules, uiModules } from '../../modules/registry';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import AddRemoteDialog from './AddRemoteDialog.vue';
import { hostOfModule, permissionLabel } from './remote';
import ModuleSettings from './ModuleSettings.vue';
import SecretDialog from './SecretDialog.vue';

const { data: modules, error, load } = useLoad(() => api.get<ModuleInfo[]>('/modules/admin'));
const { busy, run } = useAction();
const adding = ref(false);
const secret = ref<string | null>(null);

const nameOf = (id: string) => {
  const found = modules.value?.find((module) => module.id === id);
  return found ? trServer(found.name) : id;
};
/** Ceux qu'on écrit dans l'application ont leur propre liste, au-dessus (`modules-top`) */
const shipped = computed(() => modules.value?.filter(({ source }) => source !== 'built') ?? []);
const settingsOf = (id: string) => uiModules.value.find((module) => module.id === id)?.settings;

/** Ce qu'il ajoute aux clients apparaît ou disparaît partout : la liste et les fiches gardées se relisent */
async function refresh(next: ModuleInfo[]): Promise<void> {
  modules.value = next;
  await loadEnabledModules();
  details.clear();
  await loadLeads();
}
async function change(
  name: string,
  request: () => Promise<ModuleInfo[]>,
  done: string,
): Promise<void> {
  const ok = await run(name, async () => {
    await refresh(await request());
    return true;
  });
  if (ok) toast(done);
}

const toggle = (module: ModuleInfo, enabled: boolean) =>
  change(
    'toggle',
    () => api.put<ModuleInfo[]>(`/modules/admin/${module.id}/enabled`, { enabled }),
    enabled
      ? tr('{name} est allumé', { name: trServer(module.name) })
      : tr('{name} est éteint. Ses données restent.', { name: trServer(module.name) }),
  );
async function saveSettings(module: ModuleInfo, values: ModuleSettingValues): Promise<void> {
  modules.value = await api.put<ModuleInfo[]>(`/modules/admin/${module.id}/settings`, values);
  await loadEnabledModules();
}
async function pickSettings(module: ModuleInfo, values: ModuleSettingValues): Promise<void> {
  const ok = await run('settings', async () => {
    await saveSettings(module, values);
    return true;
  });
  if (ok) toast(tr('C’est noté'));
}
/** Un module qui en porte d'autres ne s'éteint pas tant qu'ils tournent */
const lockedBy = (module: ModuleInfo) =>
  module.enabled && module.requiredBy.length
    ? tr('Éteins d’abord {names}.', { names: module.requiredBy.map(nameOf).join(', ') })
    : '';

/** Ce que l'allumer allumerait avec lui : ce qui tourne déjà ne s'annonce pas */
const needs = computed(() => (module: ModuleInfo) => {
  if (module.enabled) return '';
  const off = module.requires.filter((id) => !modules.value?.find((m) => m.id === id)?.enabled);
  return off.length ? tr('Allume aussi {names}.', { names: off.map(nameOf).join(', ') }) : '';
});

const REMOTE_ACTIONS: MenuItem[] = [
  { key: 'refresh', label: tr('Relire sa carte d’identité'), icon: 'refresh' },
  { key: 'secret', label: tr('Changer son secret'), icon: 'link' },
  { key: 'remove', label: tr('Retirer'), icon: 'trash', danger: true, separated: true },
];
async function act(key: string, module: ModuleInfo): Promise<void> {
  const path = `/modules/admin/${module.id}`;
  const name = trServer(module.name);
  if (key === 'refresh')
    await change(
      'refresh',
      () => api.post<ModuleInfo[]>(`${path}/refresh`),
      tr('{name} est à jour', { name }),
    );
  else if (key === 'secret') {
    const sure = await confirmAction({
      title: tr('Changer le secret de {name} ?', { name }),
      message: tr('L’ancien ne marche plus tout de suite : le module attend le nouveau.'),
      confirmLabel: tr('Changer son secret'),
    });
    if (!sure) return;
    const answer = await run('secret', () => api.post<{ secret: string }>(`${path}/secret`));
    if (answer) secret.value = answer.secret;
  } else {
    const sure = await confirmAction({
      title: tr('Retirer {name} ?', { name }),
      message: tr(
        'Il ne reçoit plus rien et ses blocs disparaissent. Tes clients ne changent pas.',
      ),
      confirmLabel: tr('Retirer'),
      danger: true,
    });
    if (sure)
      await change(
        'remove',
        () => api.delete<ModuleInfo[]>(path),
        tr('{name} est retiré', { name }),
      );
  }
}
const accept = (module: ModuleInfo) =>
  change(
    'accept',
    () =>
      api.put<ModuleInfo[]>(`/modules/admin/${module.id}/permissions`, {
        permissions: [...module.permissions, ...module.pendingPermissions],
      }),
    tr('C’est noté'),
  );

async function added(result: { secret: string; modules: ModuleInfo[] }): Promise<void> {
  adding.value = false;
  secret.value = result.secret;
  await refresh(result.modules);
}
</script>

<template>
  <SectionPage
    :title="tr('Modules')"
    :text="tr('Ce que l’application sait faire en plus. Éteindre un module n’efface rien.')"
  >
    <template #actions>
      <ModuleSlot name="modules-actions" />
      <button type="button" class="btn" @click="adding = true">
        <Icon name="plus" :size="17" />{{ tr('Module distant') }}
      </button>
    </template>

    <ModuleSlot name="modules-top" />
    <LoadState :ready="!!modules" :error="error" @retry="load">
      <h2 class="section-title">{{ tr('Livrés avec Décroche') }}</h2>
      <ul v-if="shipped.length" class="list-plain modules">
        <li v-for="module in shipped" :key="module.id">
          <div class="cells">
            <div class="cell">
              <div class="label">
                {{ trServer(module.name) }}
                <small v-if="module.description">{{ trServer(module.description) }}</small>
                <small v-if="module.url">{{
                  tr('Module distant, {host}', { host: hostOfModule(module.url) })
                }}</small>
                <small v-if="lockedBy(module) || needs(module)">{{
                  lockedBy(module) || needs(module)
                }}</small>
                <small v-if="module.uses.length">{{
                  tr('Marche aussi avec {names}.', { names: module.uses.map(nameOf).join(', ') })
                }}</small>
                <small v-if="module.error" class="danger-text">{{
                  tr('Il ne démarre pas : {reason}', { reason: trServer(module.error) })
                }}</small>
              </div>
              <UiMenu
                v-if="module.source === 'remote'"
                :items="REMOTE_ACTIONS"
                icon="more"
                button-class="btn ghost icon"
                align="end"
                :disabled="!!busy"
                :aria-label="tr('Autres actions, {name}', { name: trServer(module.name) })"
                @select="act($event, module)"
              />
              <ModuleSlot
                v-if="module.source === 'code'"
                name="module-actions"
                :module="module"
                @changed="load"
              />
              <UiSwitch
                v-if="!module.error && !module.always"
                :model-value="module.enabled"
                :disabled="!!busy || !!lockedBy(module)"
                :aria-label="tr('Allumer {name}', { name: trServer(module.name) })"
                @update:model-value="toggle(module, $event)"
              />
            </div>
          </div>
          <div v-if="module.pendingPermissions.length" class="notice">
            <Icon name="alert" :size="18" />
            <span>
              {{ tr('Il demande maintenant plus de droits :') }}
              {{ module.pendingPermissions.map(permissionLabel).join(', ') }}.
              <button type="button" class="link" :disabled="!!busy" @click="accept(module)">
                {{ tr('Accepter') }}
              </button>
            </span>
          </div>
          <ModuleSettings
            v-if="module.enabled && module.settings.length"
            :module="module"
            :save="(values) => saveSettings(module, values)"
            @pick="pickSettings(module, $event)"
          />
          <component :is="settingsOf(module.id)" v-if="module.enabled && settingsOf(module.id)" />
        </li>
      </ul>
      <p v-else class="muted">{{ tr('Aucun module installé.') }}</p>
    </LoadState>

    <AddRemoteDialog v-if="adding" @close="adding = false" @added="added" />
    <SecretDialog v-if="secret" :secret="secret" @close="secret = null" />
  </SectionPage>
</template>

<style scoped>
.modules {
  display: grid;
  gap: var(--s5);
}

li {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s3);
}

.danger-text {
  color: var(--danger-strong);
}
</style>

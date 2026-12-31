<script setup lang="ts">
/** Les modules écrits ici, en haut de Réglages → Modules : les ouvrir, les changer, les éteindre, les régler */
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import {
  DeclaredSettings,
  LoadState,
  UiMenu,
  UiSwitch,
  type MenuItem,
} from '../../../sdk/components';
import {
  api,
  confirmAction,
  loadEnabledModules,
  toast,
  tr,
  useAction,
  useLoad,
  type ModuleInfo,
  type ModuleSettingValues,
} from '../../../sdk/ui';

import type { AppSummary } from '../shared/app';
import { API, editPageOf, exportApp, liveApps, pageOf } from './apps';

const router = useRouter();
const { data: all, error, load } = useLoad(() => api.get<AppSummary[]>(`${API}/apps`));
/** Ceux livrés avec Décroche sont dans la liste du dessous */
const apps = computed(() => all.value?.filter(({ shipped }) => !shipped) ?? null);
/** Leurs réglages se lisent comme ceux des autres modules */
const { data: infos } = useLoad(() => api.get<ModuleInfo[]>('/modules/admin'));
const infoOf = (id: string) => infos.value?.find((info) => info.id === id && info.settings.length);
const { busy, run } = useAction();

const opens = computed(() =>
  Object.fromEntries(liveApps.value.map(({ id, pages }) => [id, pages.length > 0])),
);
const stateOf = ({ version, changed }: AppSummary) =>
  !version ? tr('Brouillon') : changed ? tr('Des changements ne sont pas encore en ligne') : '';

async function toggle({ id, name }: AppSummary, enabled: boolean): Promise<void> {
  const next = await run('toggle', () =>
    api.put<AppSummary[]>(`${API}/apps/${id}/enabled`, { enabled }),
  );
  if (!next) return;
  all.value = next;
  await loadEnabledModules();
  infos.value = await api.get<ModuleInfo[]>('/modules/admin');
  toast(
    enabled
      ? tr('{name} est allumé', { name })
      : tr('{name} est éteint. Ses données restent.', { name }),
  );
}
async function saveSettings(id: string, values: ModuleSettingValues): Promise<void> {
  infos.value = await api.put<ModuleInfo[]>(`/modules/admin/${id}/settings`, values);
  await loadEnabledModules();
}
async function pickSettings(id: string, values: ModuleSettingValues): Promise<void> {
  const done = await run('settings', async () => {
    await saveSettings(id, values);
    return true;
  });
  if (done) toast(tr('C’est noté'));
}

const ACTIONS: MenuItem[] = [
  { key: 'edit', label: tr('Modifier'), icon: 'edit' },
  { key: 'export', label: tr('Exporter le module'), icon: 'download' },
  { key: 'delete', label: tr('Supprimer'), icon: 'trash', danger: true, separated: true },
];
async function act(key: string, { id, name, records, storedFiles }: AppSummary): Promise<void> {
  if (key === 'edit') return void router.push(editPageOf(id));
  if (key === 'export') return exportApp(id);
  const sure = await confirmAction({
    title: tr('Supprimer {name} ?', { name }),
    message: storedFiles
      ? tr(
          'Son code, ses données et ses {count:fichier|fichiers} s’effacent. Rien ne les ramène.',
          {
            count: storedFiles,
          },
        )
      : records
        ? tr('Son code et ses {count:donnée|données} s’effacent. Rien ne les ramène.', {
            count: records,
          })
        : tr('Son code et ses versions s’effacent.'),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!sure) return;
  const next = await run('delete', () => api.delete<AppSummary[]>(`${API}/apps/${id}`));
  if (!next) return;
  all.value = next;
  await loadEnabledModules();
  toast(tr('{name} est supprimé', { name }));
}
</script>

<template>
  <section v-if="error || apps?.length" class="own">
    <h2 class="section-title">{{ tr('Faits ici') }}</h2>
    <LoadState :ready="!!apps" :error="error" @retry="load">
      <ul class="list-plain apps">
        <li v-for="app in apps" :key="app.id">
          <div class="cells">
            <div class="cell">
              <div class="label">
                <RouterLink
                  :to="app.enabled && opens[app.id] ? pageOf(app.id) : editPageOf(app.id)"
                  class="name"
                  >{{ app.name }}</RouterLink
                >
                <small v-if="app.description">{{ app.description }}</small>
                <small v-if="stateOf(app)">{{ stateOf(app) }}</small>
              </div>
              <UiMenu
                :items="ACTIONS"
                icon="more"
                button-class="btn ghost icon"
                align="end"
                :disabled="!!busy"
                :aria-label="tr('Autres actions, {name}', { name: app.name })"
                @select="act($event, app)"
              />
              <UiSwitch
                v-if="app.version"
                :model-value="app.enabled"
                :disabled="!!busy"
                :aria-label="tr('Allumer {name}', { name: app.name })"
                @update:model-value="toggle(app, $event)"
              />
            </div>
          </div>
          <DeclaredSettings
            v-if="app.enabled && infoOf(app.id)"
            :module="infoOf(app.id)!"
            :save="(values: ModuleSettingValues) => saveSettings(app.id, values)"
            @pick="pickSettings(app.id, $event)"
          />
        </li>
      </ul>
    </LoadState>
  </section>
</template>

<style scoped>
.own {
  margin-bottom: var(--s6);
}

.apps {
  display: grid;
  gap: var(--s3);
}

li {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s3);
}

.name {
  justify-self: start;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>

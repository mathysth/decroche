<script setup lang="ts">
/** Sauvegardes et export : la base est-elle à l'abri, comment la récupérer, comment revenir en arrière */
import { ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import type { BackupFile } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { momentInText } from '../../clients/words';
import Fold from '../../components/Fold.vue';
import Icon from '../../components/Icon.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import { toast } from '../../feedback';
import { capitalize, formatBytes } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { useAction } from '../shared/action';
import { useFirst } from '../shared/first';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import { downloadUrl, originOf } from './backups';
import RestoreDialog from './RestoreDialog.vue';

const PAGE = '/settings/data';
const route = useRoute();
const router = useRouter();

const { data: backups, error, load } = useLoad(() => api.get<BackupFile[]>('/data/backups'));
const { busy, run } = useAction();
const { shown, more, all } = useFirst(() => backups.value ?? [], 5);

async function backUp(): Promise<void> {
  const list = await run('backup', () => api.post<BackupFile[]>('/data/backups'));
  if (!list) return;
  backups.value = list;
  toast(tr('Sauvegardé'));
}

const EXPORTS = [
  {
    href: '/api/data/export/db',
    label: tr('Toute la base'),
    hint: tr('Un seul fichier, à garder en lieu sûr (SQLite)'),
  },
  {
    href: '/api/data/export/leads.csv',
    label: tr('Les clients'),
    hint: tr('Un tableau pour Excel ou Numbers (CSV)'),
  },
  {
    href: '/api/data/export/dnc.csv',
    label: tr('Ne plus contacter'),
    hint: tr('Le même genre de tableau (CSV)'),
  },
];

/* ---- Revenir en arrière ------------------------------------------------------------------------------------------------------ */
interface Copy {
  hint: string;
  read: () => Promise<Blob>;
}
const chosen = shallowRef<Copy | null>(null);

const ACTIONS: MenuItem[] = [
  { key: 'download', label: tr('Télécharger'), icon: 'download' },
  { key: 'restore', label: tr('Revenir à cette sauvegarde'), icon: 'undo' },
];
function act(key: string, backup: BackupFile): void {
  if (key === 'download') window.location.assign(downloadUrl(backup));
  else
    chosen.value = {
      hint: tr(
        'Clients, appels, e-mails, comptes et réglages reviennent à ce qu’ils étaient {when}.',
        {
          when: momentInText(backup.createdAt),
        },
      ),
      read: async () => {
        const response = await fetch(downloadUrl(backup));
        if (!response.ok) throw new Error(tr('Cette sauvegarde ne se lit pas.'));
        return response.blob();
      },
    };
}

const picker = ref<HTMLInputElement | null>(null);
function pick(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // Sans ça, choisir deux fois le même fichier ne dit rien la deuxième fois
  input.value = '';
  if (file)
    chosen.value = {
      hint: tr('Clients, appels, e-mails, comptes et réglages sont remplacés par ceux de {file}.', {
        file: file.name,
      }),
      read: () => Promise.resolve(file),
    };
}

/** Comptes, statuts, listes : tout a pu changer. L'application repart de zéro, et l'adresse dit ce qui s'est passé. */
async function restore(pause: boolean): Promise<void> {
  await api.upload(`/data/restore${pause ? '?pause=1' : ''}`, await chosen.value!.read());
  window.history.replaceState(null, '', `${PAGE}?restored=${pause ? 'paused' : 'running'}`);
  window.location.reload();
  await new Promise(() => undefined);
}

/** De retour d'une restauration, parfois après s'être reconnecté */
const { restored } = route.query;
if (restored) void router.replace(PAGE);
</script>

<template>
  <SectionPage
    :title="tr('Sauvegardes et export')"
    :text="
      tr(
        'Une sauvegarde se fait toute seule chaque jour. Les 14 dernières restent ici. Les fichiers déposés dans les modules n’en font pas partie.',
      )
    "
  >
    <template #actions>
      <button type="button" class="btn primary" :disabled="!!busy" @click="backUp">
        {{ busy === 'backup' ? tr('Sauvegarde…') : tr('Sauvegarder maintenant') }}
      </button>
    </template>

    <p v-if="restored" class="notice restored" :class="{ ok: restored === 'paused' }" role="status">
      <Icon :name="restored === 'paused' ? 'check' : 'alert'" :size="16" />
      <span>
        <strong>{{
          restored === 'paused'
            ? tr('C’est restauré, et les envois automatiques sont en pause.')
            : tr('C’est restauré.')
        }}</strong>
        {{
          restored === 'paused'
            ? tr(
                'Avant de les reprendre, arrête ceux qui sont déjà partis : ta boîte d’envoi garde tous les messages envoyés.',
              )
            : tr('Des e-mails déjà partis peuvent repartir : arrête-les tout de suite.')
        }}
        <RouterLink to="/settings/outbox">{{ tr('Voir ce qui est prévu') }}</RouterLink>
        <span class="line">
          {{ tr('Un compte désactivé depuis a pu se rouvrir.') }}
          <RouterLink to="/settings/accounts">{{ tr('Vérifier les comptes') }}</RouterLink>
        </span>
      </span>
    </p>

    <LoadState :ready="!!backups" :error="error" @retry="load">
      <ul v-if="shown.length" class="cells">
        <li v-for="backup in shown" :key="backup.name" class="cell">
          <span class="label">
            {{ capitalize(momentInText(backup.createdAt)) }}
            <small>{{
              tr('{origin}, {size}', { origin: originOf(backup), size: formatBytes(backup.size) })
            }}</small>
          </span>
          <UiMenu
            :items="ACTIONS"
            icon="more"
            button-class="btn ghost icon"
            align="end"
            :aria-label="
              tr('Autres actions, sauvegarde {when}', { when: momentInText(backup.createdAt) })
            "
            @select="act($event, backup)"
          />
        </li>
      </ul>
      <p v-else class="muted">{{ tr('Aucune sauvegarde pour l’instant.') }}</p>
      <button v-if="more" type="button" class="btn after" @click="all = true">
        {{ tr('Tout afficher ({count})', { count: backups!.length }) }}
      </button>
    </LoadState>

    <h2 class="section-title">{{ tr('Télécharger') }}</h2>
    <div class="cells">
      <a v-for="{ href, label, hint } in EXPORTS" :key="href" class="cell" :href="href">
        <span class="label">
          {{ label }}
          <small>{{ hint }}</small>
        </span>
        <Icon name="download" :size="18" />
      </a>
    </div>

    <Fold :title="tr('Revenir à un fichier que tu as gardé')">
      <div class="cells">
        <button type="button" class="cell" @click="picker?.click()">
          <span class="label">
            {{ tr('Choisir le fichier') }}
            <small>{{ tr('Une base téléchargée ici. Elle remplacera tout.') }}</small>
          </span>
          <Icon name="upload" :size="18" />
        </button>
      </div>
    </Fold>
    <input
      ref="picker"
      type="file"
      hidden
      accept=".sqlite,.db,application/octet-stream"
      @change="pick"
    />

    <RestoreDialog v-if="chosen" :hint="chosen.hint" :restore="restore" @close="chosen = null" />
  </SectionPage>
</template>

<style scoped>
.restored {
  margin-bottom: var(--s6);
}

.line {
  display: block;
  margin-top: var(--s1);
}

.after {
  margin-top: var(--s4);
}
</style>

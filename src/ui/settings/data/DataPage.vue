<script setup lang="ts">
/** Backups and export: is the database safe, how to get it back, how to roll back */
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
  toast(tr('Backed up'));
}

const EXPORTS = [
  {
    href: '/api/data/export/db',
    label: tr('The whole database'),
    hint: tr('A single file, to keep somewhere safe (SQLite)'),
  },
  {
    href: '/api/data/export/leads.csv',
    label: tr('The clients'),
    hint: tr('A spreadsheet for Excel or Numbers (CSV)'),
  },
  {
    href: '/api/data/export/dnc.csv',
    label: tr('Do not contact'),
    hint: tr('The same kind of spreadsheet (CSV)'),
  },
];

/* ---- Roll back --------------------------------------------------------------------------------------------------------------- */
interface Copy {
  hint: string;
  read: () => Promise<Blob>;
}
const chosen = shallowRef<Copy | null>(null);

const ACTIONS: MenuItem[] = [
  { key: 'download', label: tr('Download'), icon: 'download' },
  { key: 'restore', label: tr('Go back to this backup'), icon: 'undo' },
];
function act(key: string, backup: BackupFile): void {
  if (key === 'download') window.location.assign(downloadUrl(backup));
  else
    chosen.value = {
      hint: tr('Clients, calls, emails, accounts and settings go back to this point: {when}.', {
        when: momentInText(backup.createdAt),
      }),
      read: async () => {
        const response = await fetch(downloadUrl(backup));
        if (!response.ok) throw new Error(tr('This backup can’t be read.'));
        return response.blob();
      },
    };
}

const picker = ref<HTMLInputElement | null>(null);
function pick(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // Without this, choosing the same file twice says nothing the second time
  input.value = '';
  if (file)
    chosen.value = {
      hint: tr(
        'Clients, calls, emails, accounts and settings are replaced with the ones from {file}.',
        {
          file: file.name,
        },
      ),
      read: () => Promise.resolve(file),
    };
}

/** Accounts, statuses, lists: anything may have changed. The app starts over, and the address says what happened. */
async function restore(pause: boolean): Promise<void> {
  await api.upload(`/data/restore${pause ? '?pause=1' : ''}`, await chosen.value!.read());
  window.history.replaceState(null, '', `${PAGE}?restored=${pause ? 'paused' : 'running'}`);
  window.location.reload();
  await new Promise(() => undefined);
}

/** Back from a restore, sometimes after signing in again */
const { restored } = route.query;
if (restored) void router.replace(PAGE);
</script>

<template>
  <SectionPage
    :title="tr('Backups and export')"
    :text="
      tr(
        'A backup is made automatically every day. The last 14 stay here. Files added in modules are not part of it.',
      )
    "
  >
    <template #actions>
      <button type="button" class="btn primary" :disabled="!!busy" @click="backUp">
        {{ busy === 'backup' ? tr('Backing up…') : tr('Back up now') }}
      </button>
    </template>

    <p v-if="restored" class="notice restored" :class="{ ok: restored === 'paused' }" role="status">
      <Icon :name="restored === 'paused' ? 'check' : 'alert'" :size="16" />
      <span>
        <strong>{{
          restored === 'paused' ? tr('Restored, and automatic sending is paused.') : tr('Restored.')
        }}</strong>
        {{
          restored === 'paused'
            ? tr(
                'Before you resume, stop the ones that have already gone out: your sending mailbox keeps every message it sent.',
              )
            : tr('Emails that have already gone out may go out again: stop them straight away.')
        }}
        <RouterLink to="/settings/outbox">{{ tr('See what’s scheduled') }}</RouterLink>
        <span class="line">
          {{ tr('An account you’ve turned off since may be open again.') }}
          <RouterLink to="/settings/accounts">{{ tr('Check the accounts') }}</RouterLink>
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
              tr('More actions, backup from {when}', { when: momentInText(backup.createdAt) })
            "
            @select="act($event, backup)"
          />
        </li>
      </ul>
      <p v-else class="muted">{{ tr('No backups yet.') }}</p>
      <button v-if="more" type="button" class="btn after" @click="all = true">
        {{ tr('Show all ({count})', { count: backups!.length }) }}
      </button>
    </LoadState>

    <h2 class="section-title">{{ tr('Download') }}</h2>
    <div class="cells">
      <a v-for="{ href, label, hint } in EXPORTS" :key="href" class="cell" :href="href">
        <span class="label">
          {{ label }}
          <small>{{ hint }}</small>
        </span>
        <Icon name="download" :size="18" />
      </a>
    </div>

    <Fold :title="tr('Go back to a file you kept')">
      <div class="cells">
        <button type="button" class="cell" @click="picker?.click()">
          <span class="label">
            {{ tr('Choose the file') }}
            <small>{{ tr('A database downloaded from here. It will replace everything.') }}</small>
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

<script setup lang="ts">
/** Clients supprimés : 30 jours pour en récupérer un. Un commercial voit ceux qui lui étaient confiés. */
import { TRASH_DAYS, type TrashedClient } from '../../../shared/audit';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { toast } from '../../feedback';
import { formatDate } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { loadLeads } from '../../leads';
import { useAction } from '../shared/action';
import { useFirst } from '../shared/first';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';

const { data: clients, error, load } = useLoad(() => api.get<TrashedClient[]>('/trash'));
const { busy, run } = useAction();
const { shown, more, all } = useFirst(() => clients.value ?? [], 100);

const nameOf = (client: TrashedClient): string => client.name ?? tr('Sans nom');

function about({ deletedAt, deletedBy, erasedAt }: TrashedClient): string {
  const dates = { date: formatDate(deletedAt), end: formatDate(erasedAt) };
  return deletedBy
    ? tr('Supprimé par {name} le {date}. Effacé pour de bon le {end}.', {
        ...dates,
        name: deletedBy,
      })
    : tr('Supprimé le {date}. Effacé pour de bon le {end}.', dates);
}

async function restore(client: TrashedClient): Promise<void> {
  const list = await run('restore', () => api.post<TrashedClient[]>(`/trash/${client.id}/restore`));
  if (!list) return;
  clients.value = list;
  void loadLeads();
  toast(tr('{name} est de retour', { name: nameOf(client) }), 'ok', undefined, {
    label: tr('Ouvrir'),
    to: `/clients/${client.id}`,
  });
}
</script>

<template>
  <SectionPage
    :title="tr('Clients supprimés')"
    :text="
      tr(
        'Tu as {days} jours pour en récupérer un, avec tout son historique. Ses envois automatiques restent arrêtés.',
        { days: TRASH_DAYS },
      )
    "
  >
    <LoadState :ready="!!clients" :error="error" @retry="load">
      <ul v-if="shown.length" class="cells">
        <li v-for="client in shown" :key="client.id" class="cell">
          <div class="label">
            <span class="name">
              {{ nameOf(client) }}
              <span v-if="client.city" class="muted">{{ client.city }}</span>
            </span>
            <small>{{ about(client) }}</small>
          </div>
          <button
            type="button"
            class="btn"
            :disabled="busy !== null"
            :aria-label="tr('Récupérer {name}', { name: nameOf(client) })"
            @click="restore(client)"
          >
            {{ tr('Récupérer') }}
          </button>
        </li>
      </ul>
      <p v-else class="muted">{{ tr('Aucun client supprimé.') }}</p>
      <button v-if="more" type="button" class="btn more" @click="all = true">
        {{ tr('Tout afficher ({count})', { count: clients?.length ?? 0 }) }}
      </button>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.name {
  overflow-wrap: anywhere;
}

.name .muted {
  margin-left: var(--s2);
  font-weight: 400;
}

.more {
  margin-top: var(--s4);
}
</style>

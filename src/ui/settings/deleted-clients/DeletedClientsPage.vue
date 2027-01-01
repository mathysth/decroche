<script setup lang="ts">
/** Deleted clients: 30 days to recover one. A salesperson sees those that were assigned to them. */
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

const nameOf = (client: TrashedClient): string => client.name ?? tr('No name');

function about({ deletedAt, deletedBy, erasedAt }: TrashedClient): string {
  const dates = { date: formatDate(deletedAt), end: formatDate(erasedAt) };
  return deletedBy
    ? tr('Deleted by {name} on {date}. Erased for good on {end}.', {
        ...dates,
        name: deletedBy,
      })
    : tr('Deleted on {date}. Erased for good on {end}.', dates);
}

async function restore(client: TrashedClient): Promise<void> {
  const list = await run('restore', () => api.post<TrashedClient[]>(`/trash/${client.id}/restore`));
  if (!list) return;
  clients.value = list;
  void loadLeads();
  toast(tr('{name} is back', { name: nameOf(client) }), 'ok', undefined, {
    label: tr('Open'),
    to: `/clients/${client.id}`,
  });
}
</script>

<template>
  <SectionPage
    :title="tr('Deleted clients')"
    :text="
      tr(
        'You have {days} days to restore one, with their whole history. Their automatic emails stay stopped.',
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
            :aria-label="tr('Restore {name}', { name: nameOf(client) })"
            @click="restore(client)"
          >
            {{ tr('Restore') }}
          </button>
        </li>
      </ul>
      <p v-else class="muted">{{ tr('No deleted clients.') }}</p>
      <button v-if="more" type="button" class="btn more" @click="all = true">
        {{ tr('Show all ({count})', { count: clients?.length ?? 0 }) }}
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

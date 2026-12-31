<script setup lang="ts">
/** Journal : qui a supprimé un client ou touché à une vente, et ce qui a changé. On le lit, on n'y change rien. */
import { computed, ref } from 'vue';

import { AUDIT_LABELS, type AuditEntry, type AuditPage } from '../../../shared/audit';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { momentInText } from '../../clients/words';
import { plural } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { moduleAuditLabel, moduleAuditNotes } from '../../modules/registry';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import { fieldLabel, valueText } from './values';

const { data: page, error, load } = useLoad(() => api.get<AuditPage>('/audit'));
const { busy, run } = useAction();

async function loadMore(): Promise<void> {
  const current = page.value;
  if (!current?.next) return;
  const older = await run('more', () => api.get<AuditPage>(`/audit?before=${current.next}`));
  if (older) page.value = { entries: [...current.entries, ...older.entries], next: older.next };
}

const actionLabel = (action: string): string =>
  (AUDIT_LABELS as Record<string, string>)[action] ?? moduleAuditLabel(action) ?? action;
const who = ({ userName, at }: AuditEntry): string =>
  tr('{name}, {moment}', { name: userName ?? tr('Automatique'), moment: momentInText(at) });

/** Rien avant et rien après une fois lus : inutile de le montrer */
const changesOf = (entry: AuditEntry) =>
  entry.changes
    .map((change) => ({
      label: fieldLabel(change.field),
      before: valueText(change, change.before),
      after: valueText(change, change.after),
    }))
    .filter(({ before, after }) => before || after);
const rows = computed(() =>
  (page.value?.entries ?? []).map((entry) => ({ entry, changes: changesOf(entry) })),
);
const opened = ref(new Set<number>());
function toggle(id: number): void {
  if (!opened.value.delete(id)) opened.value.add(id);
}
</script>

<template>
  <SectionPage
    :title="tr('Journal')"
    :text="tr('Qui a supprimé un client ou touché à une vente. Personne ne peut le modifier.')"
  >
    <LoadState :ready="!!page" :error="error" @retry="load">
      <ul v-if="rows.length" class="cells">
        <li v-for="{ entry, changes } in rows" :key="entry.id" class="cell entry">
          <div class="label">
            <span class="what">
              {{ actionLabel(entry.action) }}
              <span v-if="entry.subject" class="muted">{{ entry.subject }}</span>
            </span>
            <small>
              {{ who(entry) }}
              {{ moduleAuditNotes(entry).join(' ') }}
            </small>
          </div>
          <button
            v-if="changes.length"
            type="button"
            class="btn ghost"
            :aria-expanded="opened.has(entry.id)"
            @click="toggle(entry.id)"
          >
            {{ opened.has(entry.id) ? tr('Masquer') : plural(changes.length, 'changement') }}
          </button>
          <dl v-if="opened.has(entry.id)">
            <div v-for="change in changes" :key="change.label">
              <dt>{{ change.label }}</dt>
              <dd>
                <del v-if="change.before">{{ change.before }}</del>
                <ins v-if="change.after">{{ change.after }}</ins>
                <span v-else class="muted">{{ tr('Retiré') }}</span>
              </dd>
            </div>
          </dl>
        </li>
      </ul>
      <p v-else class="muted">
        {{
          tr('Rien pour l’instant. Les suppressions et les ventes s’inscrivent ici toutes seules.')
        }}
      </p>
      <button v-if="page?.next" type="button" class="btn more" :disabled="!!busy" @click="loadMore">
        {{ tr('Voir la suite') }}
      </button>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.entry {
  flex-wrap: wrap;
}

.what,
dd {
  overflow-wrap: anywhere;
}

.what .muted {
  margin-left: var(--s2);
  font-weight: 400;
}

dl {
  display: grid;
  gap: var(--s3);
  width: 100%;
}

dt {
  color: var(--muted);
}

dd {
  display: grid;
  gap: var(--s1);
  white-space: pre-line;
}

del {
  color: var(--muted);
}

ins {
  text-decoration: none;
}

.more {
  margin-top: var(--s4);
}
</style>

<script setup lang="ts">
/**
 * Ne plus contacter : un champ qui cherche et qui ajoute, puis la liste. La plupart des entrées arrivent seules, depuis
 * la fiche d'un client. Retirer se confirme : la date d'ajout prouve quand la personne a dit non.
 */
import { computed, ref, watch } from 'vue';

import type { DncEntry, DncKind } from '../../../shared/types';
import { tr, trServer } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { confirmAction, toast } from '../../feedback';
import { formatDate } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { useAction } from '../shared/action';
import FindOrAdd from '../shared/FindOrAdd.vue';
import { useFirst } from '../shared/first';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import { guessKind, matches, readable } from './kind';

const KINDS: { value: DncKind; label: string }[] = [
  { value: 'email', label: tr('Un e-mail') },
  { value: 'phone', label: tr('Un numéro') },
  { value: 'domain', label: tr('Un site et tous ses e-mails') },
  { value: 'siret', label: tr('Une entreprise, par son SIRET') },
];
/** Ce qui est bloqué en plus de la valeur écrite */
const REACH: Partial<Record<DncKind, string>> = {
  domain: tr('Tout le site, et ses e-mails'),
  siret: tr('Toute l’entreprise'),
};

const { data: entries, error, load } = useLoad(() => api.get<DncEntry[]>('/dnc'));
const { busy, run } = useAction();

const text = ref('');
const reason = ref('');
/** Corrigé à la main quand on a mal deviné */
const corrected = ref<DncKind | null>(null);
const kind = computed(() => corrected.value ?? guessKind(text.value));
watch(text, (value) => {
  if (!value.trim()) corrected.value = null;
});

/** « Demandé au téléphone, depuis le 3 déc. 2026 » */
function since({ reason, createdAt }: DncEntry): string {
  const date = formatDate(createdAt);
  return reason
    ? tr('{reason}, depuis le {date}', { reason: trServer(reason).replace(/[\s.]+$/, ''), date })
    : tr('Depuis le {date}', { date });
}

const found = computed(() => (entries.value ?? []).filter((entry) => matches(entry, text.value)));
const { shown, more, all } = useFirst(() => found.value, 100);

async function add(): Promise<void> {
  const before = entries.value?.length ?? 0;
  const list = await run('add', () =>
    api.post<DncEntry[]>('/dnc', {
      kind: kind.value,
      value: text.value,
      reason: reason.value.trim() || null,
    }),
  );
  if (!list) return;
  entries.value = list;
  text.value = reason.value = '';
  if (list.length > before) toast(tr('Ajouté'));
  else toast(tr('Déjà dans la liste'), 'info');
}

async function remove(entry: DncEntry): Promise<void> {
  const ok = await confirmAction({
    title: tr('Retirer {value} ?', { value: readable(entry) }),
    message: tr('On pourra de nouveau lui écrire, et le retrouver dans une recherche.'),
    confirmLabel: tr('Retirer'),
    danger: true,
  });
  if (!ok) return;
  const list = await run('remove', () => api.delete<DncEntry[]>(`/dnc/${entry.id}`));
  if (!list) return;
  entries.value = list;
  toast(tr('Retiré de la liste'));
}
</script>

<template>
  <SectionPage
    :title="tr('Ne plus contacter')"
    :text="
      tr(
        'Ils ont dit non : aucun e-mail ne part vers eux, et ils ne reviennent ni dans tes recherches ni dans tes imports.',
      )
    "
  >
    <template #actions>
      <a v-if="entries?.length" class="btn" href="/api/data/export/dnc.csv">
        <Icon name="download" :size="17" />{{ tr('Exporter') }}
      </a>
    </template>

    <LoadState :ready="!!entries" :error="error" @retry="load">
      <FindOrAdd
        v-model="text"
        :label="tr('Chercher, ou coller un e-mail, un numéro, un site')"
        :maxlength="300"
        :can-add="!!kind && !busy"
        @add="add"
      >
        <div v-if="kind" class="fields">
          <UiField :label="tr('C’est')" group>
            <UiSelect
              :model-value="kind"
              :options="KINDS"
              :aria-label="tr('C’est')"
              @change="corrected = $event"
            />
          </UiField>
          <UiField :label="tr('Pourquoi')">
            <input v-model="reason" maxlength="300" :placeholder="tr('Facultatif')" />
          </UiField>
        </div>
      </FindOrAdd>

      <ul v-if="shown.length" class="cells">
        <li v-for="entry in shown" :key="entry.id" class="cell">
          <div class="label">
            <span class="value">
              {{ readable(entry) }}
              <span v-if="REACH[entry.kind]" class="muted">{{ REACH[entry.kind] }}</span>
            </span>
            <small>{{ since(entry) }}</small>
          </div>
          <button
            type="button"
            class="btn ghost"
            :aria-label="tr('Retirer {value}', { value: readable(entry) })"
            @click="remove(entry)"
          >
            {{ tr('Retirer') }}
          </button>
        </li>
      </ul>
      <p v-else class="muted">
        {{
          entries?.length
            ? tr('Personne avec ces mots.')
            : tr(
                'Personne pour l’instant. Quand quelqu’un te demande d’arrêter, choisis « Ne plus contacter » dans sa conversation : il arrive ici.',
              )
        }}
      </p>
      <button v-if="more" type="button" class="btn more" @click="all = true">
        {{ tr('Tout afficher ({count})', { count: found.length }) }}
      </button>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.value {
  overflow-wrap: anywhere;
}

.value .muted {
  margin-left: var(--s2);
  font-weight: 400;
}

.more {
  margin-top: var(--s4);
}
</style>

<script setup lang="ts">
/**
 * L'agenda : ce qui est à faire aujourd'hui, puis les jours suivants. Rendez-vous, appels et e-mails ensemble. Rien ne
 * vient d'un autre calendrier : ce qu'on rentre ici fait foi.
 */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { fresh, now } from '../clients/inbox';
import { show } from '../clients/list';
import { openMeeting, placeText } from '../clients/meetings';
import { ago, dayTitle, momentInText } from '../clients/words';
import EmptyState from '../components/EmptyState.vue';
import Icon from '../components/Icon.vue';
import { capitalize } from '../format';
import SectionPage from '../layout/SectionPage.vue';
import { leadName, leads, leadsLoaded } from '../leads';
import { SILENT_DAYS } from '../stages';
import AgendaRow from './AgendaRow.vue';
import { AGENDA_KINDS, agendaOf, forgotten, itemsOf, ofKind, type AgendaKind } from './days';

const router = useRouter();
const KIND_LABELS: Record<AgendaKind, string> = {
  all: tr('Tout'),
  silent: tr('Sans nouvelles'),
  meeting: tr('Rendez-vous'),
  call: tr('Appels'),
  email: tr('E-mails'),
};
const kind = ref<AgendaKind>('all');

const items = computed(() => itemsOf(leads.value, now.value));
const agenda = computed(() => agendaOf(ofKind(items.value, kind.value), now.value));
const groups = computed(() => {
  const { silent, late, today, days } = agenda.value;
  return [
    ...(late.length ? [{ key: 'late', title: tr('En retard'), items: late }] : []),
    ...(kind.value === 'silent' ? [] : [{ key: 'today', title: tr('Aujourd’hui'), items: today }]),
    ...(silent.length || kind.value === 'silent'
      ? [{ key: 'silent', title: tr('Sans nouvelles'), items: silent }]
      : []),
    ...days.map((day) => ({ key: day.at, title: dayTitle(day.at), items: day.items })),
  ];
});

const NEXT = 5;
const meetings = computed(() => {
  const { today, days } = agendaOf(ofKind(items.value, 'meeting'), now.value);
  return [...today, ...days.flatMap((day) => day.items)].flatMap(({ key, lead, todo }) =>
    todo.kind === 'meeting' ? [{ key, lead, meeting: todo.meeting }] : [],
  );
});
const waiting = computed(() => forgotten(leads.value, now.value));
/** Depuis quand on ne s'est plus parlé */
const lastTouch = (lead: LeadSummary) =>
  [lead.lastCallAt, lead.linkSentAt]
    .filter((at) => !!at)
    .sort()
    .at(-1) ?? null;

function openFresh(): void {
  show('new');
  void router.push('/clients');
}
</script>

<template>
  <SectionPage :title="tr('Agenda')" wide>
    <template #actions>
      <button type="button" class="btn primary" @click="openMeeting()">
        {{ tr('Ajouter un rendez-vous') }}
      </button>
    </template>

    <div v-if="leadsLoaded" class="agenda">
      <div class="days">
        <div class="filters">
          <div class="segmented" role="group" :aria-label="tr('Quoi afficher')">
            <button
              v-for="option in AGENDA_KINDS"
              :key="option"
              type="button"
              :aria-pressed="kind === option"
              @click="kind = option"
            >
              {{ KIND_LABELS[option] }}
              <span class="count">{{ ofKind(items, option).length }}</span>
            </button>
          </div>
        </div>
        <EmptyState
          v-if="!items.length"
          :title="tr('Rien de prévu')"
          :text="
            tr('Un rappel, un e-mail ou un rendez-vous que tu prévois arrive ici, à son jour.')
          "
        />
        <section v-for="group in groups" v-else :key="group.key" :aria-label="group.title">
          <h2 :class="{ 'danger-text': group.key === 'late' }">{{ group.title }}</h2>
          <p v-if="group.key === 'silent'" class="muted small why">
            {{
              tr(
                'Tu leur as écrit il y a {days} jours ou plus, et rien n’est prévu avec eux. Relance, ou ferme le dossier.',
                { days: SILENT_DAYS },
              )
            }}
          </p>
          <ul v-if="group.items.length">
            <AgendaRow v-for="item in group.items" :key="item.key" :item="item" />
          </ul>
          <p v-else class="muted none">
            {{
              group.key === 'silent'
                ? tr('Personne ne te laisse sans nouvelles.')
                : tr('Rien de prévu')
            }}
          </p>
        </section>
      </div>

      <aside>
        <section class="card">
          <h3>{{ tr('Prochains rendez-vous') }}</h3>
          <ul v-if="meetings.length">
            <li v-for="{ key, lead, meeting } in meetings.slice(0, NEXT)" :key="key">
              <button type="button" class="entry" @click="openMeeting(lead, meeting)">
                <b class="ellipsis">{{ leadName(lead) }}</b>
                <span>{{ capitalize(momentInText(meeting.at)) }}</span>
                <span class="muted small ellipsis">{{
                  [meeting.contactName, placeText(meeting)].filter(Boolean).join(', ')
                }}</span>
              </button>
            </li>
          </ul>
          <p v-else class="muted small">{{ tr('Aucun rendez-vous à venir.') }}</p>
        </section>
        <section v-if="waiting.length" class="card">
          <h3>{{ tr('Intéressés, rien de prévu') }}</h3>
          <ul>
            <li v-for="lead in waiting" :key="lead.id">
              <RouterLink :to="`/clients/${lead.id}`" class="entry">
                <b class="ellipsis">{{ leadName(lead) }}</b>
                <span class="muted small">{{
                  [
                    lead.linkSentAt ? tr('Lien envoyé') : tr('Pas encore de lien'),
                    lastTouch(lead) && tr('dernier contact {ago}', { ago: ago(lastTouch(lead)!) }),
                  ]
                    .filter(Boolean)
                    .join(', ')
                }}</span>
              </RouterLink>
            </li>
          </ul>
        </section>
        <button v-if="fresh.length" type="button" class="fresh link" @click="openFresh">
          {{
            tr('{count} {count:nouveau client|nouveaux clients} à appeler', { count: fresh.length })
          }}
        </button>
      </aside>
    </div>
  </SectionPage>
</template>

<style scoped>
.agenda {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: var(--s6) var(--s10);
  align-items: start;
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Sur téléphone, les choix défilent sans élargir la page */
.filters {
  overflow-x: auto;
  scrollbar-width: none;
}

.days section {
  margin-top: var(--s6);
}

.days h2 {
  padding-bottom: var(--s2);
  border-bottom: 1px solid var(--line);
}

.why {
  padding-top: var(--s3);
}

.none {
  padding: var(--s4) 0;
}

aside .card {
  padding: var(--s5);
}

h3 {
  margin-bottom: var(--s3);
}

.entry {
  display: grid;
  width: calc(100% + 2 * var(--s3));
  min-height: 44px;
  margin: 0 calc(-1 * var(--s3));
  padding: var(--s2) var(--s3);
  border: 0;
  border-radius: var(--r);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.entry:hover {
  background: var(--raised);
}

.fresh {
  min-height: 44px;
  margin-top: var(--s3);
}

@media (max-width: 1100px) {
  .agenda {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

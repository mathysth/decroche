<script setup lang="ts">
/** « Combien ça me coûte, et depuis quand ? » : les sorties mois par mois, puis le détail du mois ouvert */
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState, Icon, LoadState, SectionPage } from '../../../sdk/components';
import {
  api,
  capitalize,
  confirmAction,
  formatShortCents,
  localDay,
  tr,
  useAction,
  useLoad,
} from '../../../sdk/ui';

import { dueDay, expenseTotals, type Expense } from '../shared/expenses';
import ExpenseDialog from './ExpenseDialog.vue';
import ExpenseRow from './ExpenseRow.vue';
import { changeText, monthBars, monthName } from './months';
import MonthsChart from './MonthsChart.vue';
import StopDialog from './StopDialog.vue';

const route = useRoute();
const router = useRouter();
const { data, error, load } = useLoad(() => api.get<Expense[]>('/modules/expenses'));
const { busy, run } = useAction();
const dialog = ref<{ expense: Expense | null } | null>(null);
const stopping = ref<Expense | null>(null);

const currentMonth = localDay().slice(0, 7);
const bars = computed(() => monthBars(data.value ?? [], currentMonth));
/** Le mois ouvert reste dans l'adresse ; un mois sans barre ramène au mois en cours */
const month = computed({
  get: () => bars.value.find((bar) => bar.month === route.query.month)?.month ?? currentMonth,
  set: (value) => void router.replace({ query: value === currentMonth ? {} : { month: value } }),
});
const totals = computed(() => expenseTotals(data.value ?? [], month.value));
const change = computed(() => changeText(data.value ?? [], month.value));

/** Ce qui est prélevé ce mois-là, dans l'ordre des dates */
const due = computed(() =>
  (data.value ?? [])
    .flatMap((expense) => {
      const day = expense.included && dueDay(expense, month.value);
      return day ? [{ expense, day }] : [];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.expense.id - b.expense.id)
    .map(({ expense }) => expense),
);
const others = computed(() => (data.value ?? []).filter((expense) => !due.value.includes(expense)));
const groups = computed(() =>
  [
    { key: 'due', title: '', expenses: due.value },
    { key: 'others', title: tr('Pas comptées ce mois-là'), expenses: others.value },
  ].filter(({ expenses }) => expenses.length),
);

function keep(expense: Expense): void {
  data.value = [expense, ...(data.value ?? []).filter(({ id }) => id !== expense.id)].sort(
    (a, b) => b.startsOn.localeCompare(a.startsOn) || b.id - a.id,
  );
}

async function include(expense: Expense, included: boolean): Promise<void> {
  const updated = await run('include', () =>
    api.patch<Expense>(`/modules/expenses/${expense.id}`, { included }),
  );
  if (updated) keep(updated);
}

async function select(action: string, expense: Expense): Promise<void> {
  if (action === 'edit') {
    dialog.value = { expense };
    return;
  }
  if (action === 'stop') {
    stopping.value = expense;
    return;
  }
  if (
    !(await confirmAction({
      title: tr('Supprimer {name} ?', { name: expense.name }),
      message:
        expense.frequency === 'once'
          ? tr('Elle disparaîtra de son mois.')
          : tr(
              'Elle disparaîtra de tous les mois, même passés. Pour garder l’historique, choisis plutôt « Arrêter ».',
            ),
      confirmLabel: tr('Supprimer'),
      danger: true,
    }))
  )
    return;
  const result = await run('delete', () =>
    api.delete<{ ok: boolean }>(`/modules/expenses/${expense.id}`),
  );
  if (result?.ok) data.value = (data.value ?? []).filter(({ id }) => id !== expense.id);
}
</script>

<template>
  <SectionPage :title="tr('Dépenses')">
    <template #actions>
      <button
        type="button"
        class="btn primary"
        :disabled="!data || !!busy"
        @click="dialog = { expense: null }"
      >
        <Icon name="plus" :size="17" />{{ tr('Ajouter une dépense') }}
      </button>
    </template>

    <LoadState :ready="data !== null" :error="error" @retry="load">
      <EmptyState v-if="!data?.length" :title="tr('Aucune dépense enregistrée')" />
      <template v-else>
        <MonthsChart v-model="month" :bars="bars" />

        <h2 class="section-title">{{ capitalize(monthName(month)) }}</h2>
        <p v-if="change" class="change">{{ change }}</p>
        <dl class="overview">
          <div>
            <dt>
              {{
                month < currentMonth ? tr('Sorties du mois') : tr('Sorties prévues pour le mois')
              }}
            </dt>
            <dd>
              <strong class="num">{{ formatShortCents(totals.monthlyOutflowCents) }}</strong>
              <p>
                {{
                  tr('{recurring} récurrents · {once} ponctuels', {
                    recurring: formatShortCents(totals.recurringDueCents),
                    once: formatShortCents(totals.oneOffCents),
                  })
                }}
              </p>
            </dd>
          </div>
          <div>
            <dt>{{ tr('Coût récurrent moyen par mois') }}</dt>
            <dd>
              <strong class="num">{{ formatShortCents(totals.averageRecurringCents) }}</strong>
              <p>{{ tr('Les frais annuels sont répartis sur douze mois.') }}</p>
            </dd>
          </div>
        </dl>

        <p v-if="!due.length" class="muted">{{ tr('Rien à payer ce mois-là.') }}</p>
        <template v-for="group in groups" :key="group.key">
          <h3 v-if="group.title" class="group">{{ group.title }}</h3>
          <ul class="list-plain">
            <ExpenseRow
              v-for="expense in group.expenses"
              :key="expense.id"
              :expense="expense"
              :month="month"
              :disabled="!!busy"
              @include="include(expense, $event)"
              @select="select($event, expense)"
            />
          </ul>
        </template>
      </template>
    </LoadState>

    <ExpenseDialog
      v-if="dialog"
      :expense="dialog.expense"
      :initial-day="month === currentMonth ? localDay() : `${month}-01`"
      @close="dialog = null"
      @saved="
        keep($event);
        dialog = null;
      "
    />
    <StopDialog
      v-if="stopping"
      :expense="stopping"
      @close="stopping = null"
      @saved="
        keep($event);
        stopping = null;
      "
    />
  </SectionPage>
</template>

<style scoped>
.change {
  margin: calc(-1 * var(--s1)) 0 var(--s4);
  color: var(--text-2);
  overflow-wrap: anywhere;
}

.overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: var(--s3);
  margin-bottom: var(--s4);
}

.overview > div {
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--r);
}

.overview dt {
  font-weight: 550;
}

.overview dd strong {
  display: block;
  margin: 4px 0;
  font-size: var(--fs-24);
  font-weight: 650;
}

.overview p {
  color: var(--muted);
  font-size: var(--fs-14);
}

.group {
  margin-top: var(--s6);
  color: var(--muted);
  font-size: var(--fs-15);
  font-weight: 550;
}
</style>

<script setup>
/** « Combien ça me coûte, et depuis quand ? » : les sorties mois par mois, puis le détail du mois ouvert */
import { computed, ref } from 'vue';
import { core, money, month as monthName, t, today, useAsync, usePlace } from 'decroche';

import { dueDay, monthBars, totalsOf } from '../expenses.js';
import ExpenseDialog from '../parts/ExpenseDialog.vue';
import ExpenseRow from '../parts/ExpenseRow.vue';
import MonthStrip from '../parts/MonthStrip.vue';
import StopDialog from '../parts/StopDialog.vue';
import { changeText } from '../texts.js';

const place = usePlace();
const {
  data: expenses,
  error,
  reload,
} = useAsync(() =>
  core.data.list({ collection: 'expenses', sort: 'startsOn', desc: true, limit: 5000 }),
);

const current = today().slice(0, 7);
const bars = computed(() => monthBars(expenses.value ?? [], current));
/** Le mois ouvert reste dans l'adresse ; un mois sans barre ramène au mois en cours */
const month = computed({
  get: () => bars.value.find((bar) => bar.month === place.value.query.month)?.month ?? current,
  set: (value) => core.ui.go({ to: value === current ? './' : `./?month=${value}`, replace: true }),
});
const totals = computed(() => totalsOf(expenses.value ?? [], month.value));
const change = computed(() => changeText(expenses.value ?? [], month.value));

/** Ce qui est prélevé ce mois-là, dans l'ordre des dates */
const due = computed(() =>
  (expenses.value ?? [])
    .flatMap((expense) => {
      const day = expense.included && dueDay(expense, month.value);
      return day ? [{ expense, day }] : [];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.expense.id - b.expense.id)
    .map(({ expense }) => expense),
);
const groups = computed(() =>
  [
    { key: 'due', title: '', expenses: due.value },
    {
      key: 'others',
      title: t('Pas comptées ce mois-là'),
      expenses: (expenses.value ?? []).filter((expense) => !due.value.includes(expense)),
    },
  ].filter((group) => group.expenses.length),
);

const editing = ref(null);
const stopping = ref(null);
const busy = ref(false);
async function saved() {
  editing.value = null;
  stopping.value = null;
  await reload();
}
async function apply(run) {
  busy.value = true;
  try {
    await run();
    await reload();
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}
const include = ({ id }, included) =>
  apply(() => core.data.update({ collection: 'expenses', id, data: { included } }));
async function act(action, expense) {
  if (action === 'edit') editing.value = { expense };
  else if (action === 'stop') stopping.value = expense;
  else {
    const sure = await core.ui.confirm({
      title: t('Supprimer {name} ?', { name: expense.name }),
      text:
        expense.frequency === 'once'
          ? t('Elle disparaîtra de son mois.')
          : t(
              'Elle disparaîtra de tous les mois, même passés. Pour garder l’historique, choisis plutôt « Arrêter ».',
            ),
      yes: t('Supprimer'),
      danger: true,
    });
    if (sure) await apply(() => core.data.remove({ collection: 'expenses', id: expense.id }));
  }
}
const capital = (text) => text[0].toUpperCase() + text.slice(1);
</script>

<template>
  <Page :title="t('Dépenses')">
    <template #actions>
      <button
        type="button"
        class="btn primary"
        :disabled="!expenses || busy"
        @click="editing = { expense: null }"
      >
        <Icon name="plus" :size="17" />{{ t('Ajouter une dépense') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!expenses" />
    <Empty
      v-else-if="!expenses.length"
      :title="t('Aucune dépense enregistrée')"
      :text="t('Ajoute ce que tu paies : un abonnement, un frais annuel, un achat.')"
    />
    <div v-else>
      <MonthStrip v-model="month" :bars="bars" />
      <h2 class="section-title">{{ capital(monthName(month)) }}</h2>
      <p v-if="change" class="change">{{ change }}</p>

      <Grid :columns="2" :min="240" class="totals">
        <Stat
          :label="month < current ? t('Sorties du mois') : t('Sorties prévues pour le mois')"
          :value="money(totals.outflowCents)"
          :hint="
            t('{recurring} récurrents, {once} ponctuels', {
              recurring: money(totals.recurringCents),
              once: money(totals.onceCents),
            })
          "
        />
        <Stat
          :label="t('Coût récurrent moyen par mois')"
          :value="money(totals.averageCents)"
          :hint="t('Les frais annuels sont répartis sur douze mois.')"
        />
      </Grid>

      <p v-if="!due.length" class="muted">{{ t('Rien à payer ce mois-là.') }}</p>
      <template v-for="group in groups" :key="group.key">
        <h3 v-if="group.title" class="group">{{ group.title }}</h3>
        <ul class="list-plain">
          <ExpenseRow
            v-for="expense in group.expenses"
            :key="expense.id"
            :expense="expense"
            :month="month"
            :disabled="busy"
            @include="include(expense, $event)"
            @select="act($event, expense)"
          />
        </ul>
      </template>
    </div>

    <ExpenseDialog
      v-if="editing"
      :expense="editing.expense"
      :first-day="month === current ? today() : `${month}-01`"
      @close="editing = null"
      @saved="saved"
    />
    <StopDialog v-if="stopping" :expense="stopping" @close="stopping = null" @saved="saved" />
  </Page>
</template>

<style scoped>
.change {
  margin: calc(-1 * var(--s1)) 0 var(--s4);
  color: var(--text-2);
  overflow-wrap: anywhere;
}

.totals {
  margin-bottom: var(--s4);
}

.group {
  margin-top: var(--s6);
  color: var(--muted);
  font-size: var(--fs-15);
  font-weight: 550;
}
</style>

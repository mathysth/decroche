<script setup>
/**
 * The contract as it prints, in its own language (`contract.language`), not the one of the screen: once final, it no
 * longer changes.
 */
import { computed, ref } from 'vue';

import { depositOf, endOf, totalsOf } from '../contracts.js';
import { tagOf, wordsOf } from '../document-words.js';

const props = defineProps({ contract: { type: Object, required: true } });
const paper = ref(null);
defineExpose({ print: () => paper.value.print() });

const words = computed(() => wordsOf(props.contract));
const money = (cents) =>
  new Intl.NumberFormat(tagOf(props.contract), { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
const day = (value) =>
  value
    ? new Intl.DateTimeFormat(tagOf(props.contract), { dateStyle: 'long', timeZone: 'UTC' }).format(
        new Date(`${value}T12:00:00Z`),
      )
    : '…';

const parties = computed(() => {
  const { seller, client } = props.contract;
  const siret = (value) => value && `${words.value.siret} ${value}`;
  return [
    {
      title: words.value.provider,
      name: seller.name,
      lines: [seller.legalForm, seller.address, siret(seller.siret), seller.email, seller.phone],
    },
    {
      title: words.value.client,
      name: client.name,
      lines: [client.address, siret(client.siret), client.email],
    },
  ];
});
const end = computed(() => endOf(props.contract));
const prices = computed(() => {
  const { contract } = props;
  const { onceCents, monthlyCents, yearlyCents } = totalsOf(contract.lines);
  const deposit = depositOf(contract);
  const due = day(contract.balanceOn || contract.startsOn);
  const first = day(contract.firstRecurringOn || contract.startsOn);
  const say = words.value;
  return [
    deposit
      ? `${say.deposit(money(deposit), day(contract.startsOn))} ${say.balance(money(onceCents - deposit), due)}`
      : onceCents && say.once(money(onceCents), due),
    monthlyCents && say.monthly(money(monthlyCents), first),
    yearlyCents && say.yearly(money(yearlyCents), first),
    contract.seller.vatNote,
  ].filter(Boolean);
});
const AFTER = ['providerTerms', 'clientTerms', 'endTerms'];
</script>

<template>
  <Paper ref="paper" :title="contract.title || words.title">
    <div class="contract" :lang="contract.language ?? 'fr'">
      <header>
        <p>
          {{ contract.finalizedAt ? words.title : words.draft }}
        </p>
        <h1>{{ contract.title }}</h1>
      </header>
      <div class="two keep">
        <section v-for="party in parties" :key="party.title">
          <h2>{{ party.title }}</h2>
          <p>
            <strong>{{ party.name }}</strong>
          </p>
          <p v-for="line in party.lines.filter(Boolean)" :key="line">{{ line }}</p>
        </section>
      </div>
      <section>
        <h2>{{ words.term }}</h2>
        <p>
          {{ words.starts(day(contract.startsOn)) }}
          <template v-if="end">
            {{ words.commitment(contract.commitmentMonths, day(end)) }}
          </template>
        </p>
        <p v-if="contract.quoteNumber">{{ words.quote(contract.quoteNumber) }}</p>
      </section>
      <section v-if="contract.services">
        <h2>{{ words.services }}</h2>
        <RichText :value="contract.services" />
      </section>
      <section>
        <h2>{{ words.prices }}</h2>
        <ul class="lines">
          <li v-for="(line, at) in contract.lines" :key="at" class="keep">
            <div>
              {{ line.label }}
              <RichText v-if="line.description" :value="line.description" />
            </div>
            <span>{{ money(line.amountCents) }}{{ words.per[line.billing] }}</span>
          </li>
        </ul>
        <p v-for="price in prices" :key="price">{{ price }}</p>
      </section>
      <template v-for="clause in AFTER" :key="clause">
        <section v-if="contract[clause]">
          <h2>{{ words[clause] }}</h2>
          <RichText :value="contract[clause]" />
        </section>
      </template>
      <div class="two keep">
        <div class="sign">{{ words.providerSigns }}</div>
        <div class="sign">{{ words.clientSigns }}</div>
      </div>
    </div>
  </Paper>
</template>

<style scoped>
.contract {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
}

header {
  padding-bottom: 14px;
  border-bottom: 2px solid var(--text);
}

h1 {
  font-size: 2em;
  line-height: 1.15;
}

h2 {
  margin-bottom: 4px;
  font-size: 1.15em;
}

p {
  white-space: pre-line;
}

.two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
}

.lines {
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
}

.lines li {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding: 6px 0;
  border-bottom: 1px solid var(--line);
}

.lines span {
  flex: none;
}

.sign {
  min-height: 96px;
  padding: 10px;
  border: 1px solid var(--line-strong);
}
</style>

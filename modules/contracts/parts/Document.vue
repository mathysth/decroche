<script setup>
/** Le contrat tel qu'il s'imprime. En français quelle que soit la langue de l'écran : validé, il ne change plus. */
import { computed, ref } from 'vue';

import { depositOf, endOf, totalsOf } from '../contracts.js';

const props = defineProps({ contract: { type: Object, required: true } });
const paper = ref(null);
defineExpose({ print: () => paper.value.print() });

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const days = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const money = (cents) => euros.format(cents / 100);
const day = (value) => (value ? days.format(new Date(`${value}T12:00:00Z`)) : '…');
const PER = { once: '', monthly: ' par mois', yearly: ' par an' };

const parties = computed(() => {
  const { seller, client } = props.contract;
  const siret = (value) => value && `SIRET ${value}`;
  return [
    {
      title: 'Prestataire',
      name: seller.name,
      lines: [seller.legalForm, seller.address, siret(seller.siret), seller.email, seller.phone],
    },
    {
      title: 'Client',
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
  return [
    deposit
      ? `Acompte de ${money(deposit)} le ${day(contract.startsOn)}. Solde de ${money(onceCents - deposit)} le ${due}.`
      : onceCents && `Paiement unique de ${money(onceCents)} le ${due}.`,
    monthlyCents && `${money(monthlyCents)} chaque mois à partir du ${first}.`,
    yearlyCents && `${money(yearlyCents)} chaque année à partir du ${first}.`,
    contract.seller.vatNote,
  ].filter(Boolean);
});
const after = [
  ['providerTerms', 'Conditions du prestataire'],
  ['clientTerms', 'Conditions du client'],
  ['endTerms', 'Fin, renouvellement et résiliation'],
];
</script>

<template>
  <Paper ref="paper" :title="contract.title || 'Contrat de prestation'">
    <div class="contract" lang="fr">
      <header>
        <p>
          {{ contract.finalizedAt ? 'Contrat de prestation' : 'Contrat de prestation, brouillon' }}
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
        <h2>Durée</h2>
        <p>
          Début le {{ day(contract.startsOn) }}.
          <template v-if="end">
            Engagement de {{ contract.commitmentMonths }} mois, jusqu’au {{ day(end) }} exclu.
          </template>
        </p>
        <p v-if="contract.quoteNumber">Devis de référence {{ contract.quoteNumber }}.</p>
      </section>
      <section v-if="contract.services">
        <h2>Prestations</h2>
        <RichText :value="contract.services" />
      </section>
      <section>
        <h2>Prix et échéances</h2>
        <ul class="lines">
          <li v-for="(line, at) in contract.lines" :key="at" class="keep">
            <div>
              {{ line.label }}
              <RichText v-if="line.description" :value="line.description" />
            </div>
            <span>{{ money(line.amountCents) }}{{ PER[line.billing] }}</span>
          </li>
        </ul>
        <p v-for="price in prices" :key="price">{{ price }}</p>
      </section>
      <template v-for="[clause, title] in after" :key="clause">
        <section v-if="contract[clause]">
          <h2>{{ title }}</h2>
          <RichText :value="contract[clause]" />
        </section>
      </template>
      <div class="two keep">
        <div class="sign">Date et signature du prestataire</div>
        <div class="sign">Date et signature du client</div>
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

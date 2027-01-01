<script setup lang="ts">
/** How it searches and verifies, opened on demand: trust is earned by saying it, not by displaying it everywhere */
import { tr } from '../../../../sdk/ui';

const STEPS = [
  tr('I search the internet, directories and free place databases.'),
  tr(
    'I read each place’s website and check your criteria one by one. I always check three more things: they’re open, they’re the kind of client you’re looking for, they’re in the area.',
  ),
  tr(
    'I check their website, phone number and email and, in France, their company in the official register.',
  ),
  tr('You sort. What you keep becomes a client, what you reject teaches me what you want.'),
];
</script>

<template>
  <details class="how">
    <summary>{{ tr('How I search and check') }}</summary>
    <ol>
      <li v-for="step in STEPS" :key="step">{{ step }}</li>
    </ol>
    <p>
      {{
        tr(
          'The AI costs money for every place it reads and checks. I give you an estimate with the plan, and the search doesn’t start until you say yes.',
        )
      }}
    </p>
  </details>
</template>

<style scoped>
summary {
  width: fit-content;
  color: var(--text-2);
  font-size: var(--fs-14);
  cursor: pointer;
}

summary:hover {
  color: var(--text);
}

ol {
  display: grid;
  gap: 8px;
  max-width: 62ch;
  margin: var(--s4) 0 var(--s3);
  padding-left: 20px;
}

li::marker {
  color: var(--muted);
}

p {
  max-width: 62ch;
  color: var(--muted);
}
</style>

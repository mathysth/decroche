<script setup lang="ts">
/** A criterion, its answer, and the sentence found with the page it is on */
import { pageLabel, tr } from '../../../../sdk/ui';
import type { CriterionRow } from './candidate';
import { VERDICTS } from './checks';
import ToneMark from './ToneMark.vue';

defineProps<{ row: CriterionRow }>();
</script>

<template>
  <div class="evidence">
    <ToneMark v-bind="VERDICTS[row.verdict]" />
    <div>
      <p class="label">{{ row.label }}</p>
      <p class="proof">
        {{ row.evidence || tr('Je n’ai rien trouvé là-dessus.') }}
        <a
          v-for="link in row.links"
          :key="link"
          :href="link"
          target="_blank"
          rel="noopener noreferrer"
          >{{ pageLabel(link) }}</a
        >
      </p>
    </div>
  </div>
</template>

<style scoped>
.evidence {
  display: flex;
  gap: 10px;
}

.evidence > .tone {
  margin-top: 3px;
}

.evidence > div {
  min-width: 0;
  overflow-wrap: anywhere;
}

.label {
  font-weight: 500;
  line-height: 1.4;
}

.proof {
  margin-top: 2px;
  color: var(--text-2);
  font-size: var(--fs-14);
}

.proof a {
  margin-right: 8px;
  color: var(--muted);
}
</style>

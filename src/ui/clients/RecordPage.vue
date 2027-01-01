<script setup lang="ts">
/**
 * Their record: what the tool read on their site, checked by us. It is used by the modules and to write their messages.
 * Another client starts from scratch (`key`): what was being typed for one never carries over to another.
 */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { safeUrl } from '../../shared/safe-url';
import type { LeadDetail } from '../../shared/types';
import Icon from '../components/Icon.vue';
import { useLead } from '../components/panel/context';
import PaneHead from '../layout/PaneHead.vue';
import { leadName } from '../leads';
import { infoSections } from './info-sections';
import NoRecord from './record/NoRecord.vue';
import RecordEditor from './record/RecordEditor.vue';

const ctx = useLead();
const lead = computed(() => ctx.lead.value as LeadDetail);
const site = computed(() => safeUrl(lead.value.website ?? lead.value.record?.website));
</script>

<template>
  <div :key="lead.id" class="frame">
    <PaneHead
      always
      :back="`/clients/${lead.id}`"
      :back-label="tr('Back to the venue')"
      :title="tr('Their profile')"
      :text="leadName(lead)"
    >
      <template v-if="site" #actions>
        <a :href="site" target="_blank" rel="noopener noreferrer" class="btn"
          >{{ tr('Their website') }}<Icon name="external" :size="16"
        /></a>
      </template>
    </PaneHead>
    <nav class="info-links" :aria-label="tr('Info')">
      <RouterLink
        v-for="section in infoSections"
        :key="section.key"
        :to="{ path: `/clients/${lead.id}/info`, query: { section: section.key } }"
        class="btn sm"
        >{{ section.label }}</RouterLink
      >
    </nav>
    <RecordEditor v-if="lead.record" />
    <div v-else class="scroll"><NoRecord /></div>
  </div>
</template>

<style scoped>
.info-links {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: var(--s2);
  padding: 8px 16px;
  border-bottom: 1px solid var(--line);
}

.frame {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
</style>

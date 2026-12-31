<script setup lang="ts">
/** Instructions : tout ce que l'IA fait, puis une tâche à la fois (`?prompt=call_script`) */
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import type { AiInstruction, AiInstructionsResponse } from '../../../shared/ai-instructions';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import { toast } from '../../feedback';
import SectionPage from '../../layout/SectionPage.vue';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import InstructionEditor from './InstructionEditor.vue';
import { momentsOf } from './moments';

const PAGE = '/settings/instructions';
const route = useRoute();
const { data, error, load } = useLoad(() => api.get<AiInstructionsResponse>('/ai-instructions'));
const { busy, run } = useAction();

const moments = computed(() => momentsOf(data.value?.prompts ?? []));
const job = computed(() =>
  moments.value.flatMap(({ jobs }) => jobs).find(({ id }) => id === route.query.prompt),
);
const instruction = computed(() => data.value?.prompts.find(({ id }) => id === job.value?.id));
const changed = computed(
  () =>
    new Set(
      data.value?.prompts.filter(({ extra, override }) => extra || override).map(({ id }) => id),
    ),
);

async function save(fields: Pick<AiInstruction, 'extra' | 'override'>): Promise<void> {
  const next = await run('save', () =>
    api.put<AiInstructionsResponse>(`/ai-instructions/${job.value!.id}`, fields),
  );
  if (!next) return;
  data.value = next;
  toast(tr('C’est noté pour la prochaine fois'));
}
</script>

<template>
  <SectionPage
    v-if="job"
    :key="job.id"
    :title="job.label"
    :text="job.text"
    :back="{ to: PAGE, label: tr('Instructions') }"
  >
    <LoadState :ready="!!instruction" :error="error" @retry="load">
      <InstructionEditor
        :instruction="instruction!"
        :job="job"
        :learned-rules="data!.learnedRules"
        :learned-rules-page="data!.learnedRulesPage"
        :saving="!!busy"
        @save="save"
      />
    </LoadState>
  </SectionPage>

  <SectionPage
    v-else
    :title="tr('Instructions')"
    :text="tr('Dis à l’IA comment travailler. Ce que tu changes ici compte dès la prochaine fois.')"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <section v-for="moment in moments" :key="moment.title">
        <h2 class="section-title">{{ moment.title }}</h2>
        <div class="cells">
          <RouterLink
            v-for="{ id, label, text } in moment.jobs"
            :key="id"
            class="cell"
            :to="{ path: PAGE, query: { prompt: id } }"
          >
            <span class="label">
              {{ label }}
              <small>{{ text }}</small>
            </span>
            <span v-if="changed.has(id)" class="muted">{{ tr('Personnalisé') }}</span>
            <Icon name="chevronRight" :size="18" />
          </RouterLink>
        </div>
      </section>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
section:first-child .section-title {
  margin-top: 0;
}

section + section .section-title {
  margin-top: var(--s8);
}
</style>

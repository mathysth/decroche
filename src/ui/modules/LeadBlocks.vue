<script setup lang="ts">
/**
 * Blocs que les modules, d'ici ou distants, ajoutent aux infos d'un client. Ils sont décrits, jamais du HTML : c'est
 * l'application qui les dessine. Un module lent ou en panne ne retient que son propre bloc.
 */
import { ref, watch } from 'vue';

import type { LeadBlocksResponse, ModuleLeadBlock, BlockAction } from '../../shared/modules';
import { tr, trServer } from '../../shared/i18n';
import { safeUrl } from '../../shared/safe-url';
import type { LeadDetail } from '../../shared/types';
import { api } from '../api';
import { useLead } from '../components/panel/context';
import { confirmAction } from '../feedback';
import { hasLeadBlocks } from './registry';

const ctx = useLead();
const { busy } = ctx;
const answer = ref<LeadBlocksResponse | null>(null);

async function load(id: number): Promise<void> {
  answer.value = null;
  if (!hasLeadBlocks.value) return;
  const next = await api.get<LeadBlocksResponse>(`/leads/${id}/blocks`).catch(() => null);
  // Réponse d'un client quitté entre-temps : ignorée
  if (id === ctx.id.value) answer.value = next;
}
watch([ctx.id, hasLeadBlocks], ([id]) => void load(id), { immediate: true });

async function run(block: ModuleLeadBlock, action: BlockAction): Promise<void> {
  if (action.confirm) {
    const ok = await confirmAction({
      title: action.label,
      message: action.confirm,
      confirmLabel: action.label,
    });
    if (!ok) return;
  }
  const { value: id } = ctx.id;
  await ctx.act(`block-${block.moduleId}-${action.id}`, async () => {
    const { detail, ...next } = await api.post<LeadBlocksResponse & { detail: LeadDetail }>(
      `/leads/${id}/blocks/${block.moduleId}/${encodeURIComponent(action.id)}`,
    );
    if (id === ctx.id.value) answer.value = next;
    return detail;
  });
}
</script>

<template>
  <div v-if="answer?.blocks.length || answer?.errors.length" class="blocks">
    <section
      v-for="block in answer.blocks"
      :key="`${block.moduleId}-${block.id}`"
      class="summary-card"
    >
      <h2>{{ block.title }}</h2>
      <template v-for="(item, index) in block.items" :key="index">
        <p v-if="item.type === 'text'" class="text">{{ item.text }}</p>
        <p v-else-if="item.type === 'field'" class="text">
          <span class="muted small">{{ item.label }}</span>
          {{ item.value }}
        </p>
        <span v-else-if="item.type === 'badge'" class="tag" :class="item.tone">{{
          item.text
        }}</span>
        <a
          v-else-if="safeUrl(item.url)"
          class="link"
          :href="safeUrl(item.url)!"
          target="_blank"
          rel="noopener noreferrer"
          >{{ item.label }}</a
        >
      </template>
      <div v-if="block.actions?.length" class="row">
        <button
          v-for="action in block.actions"
          :key="action.id"
          type="button"
          class="btn sm"
          :disabled="busy !== null"
          @click="run(block, action)"
        >
          {{ action.label }}
        </button>
      </div>
    </section>
    <p v-for="error in answer.errors" :key="error.moduleId" class="muted small">
      {{ trServer(error.message) }}
      <button type="button" class="link" @click="load(ctx.id.value)">{{ tr('Réessayer') }}</button>
    </p>
  </div>
</template>

<style scoped>
.blocks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
  gap: var(--s4);
}

.summary-card {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: var(--s2);
  min-width: 0;
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.summary-card h2 {
  font-size: var(--fs-18);
}

.text {
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.text span {
  display: block;
}
</style>

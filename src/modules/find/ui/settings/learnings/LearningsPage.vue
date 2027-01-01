<script setup lang="ts">
/**
 * What it has learned from your choices. If there is a proposal to review, it is the only thing on screen; otherwise
 * its instructions, to turn off or correct in place.
 */
import { computed } from 'vue';

import { AddCell, Icon, LoadState, SectionPage } from '../../../../../sdk/components';
import {
  api,
  confirmAction,
  formatMoney,
  plural,
  quoted,
  toast,
  tr,
  useAction,
  useLoad,
} from '../../../../../sdk/ui';

import type {
  LearnedRule,
  LearningResponse,
  RejectFeedback,
  RuleChange,
} from '../../../shared/types';
import ProposalReview from './ProposalReview.vue';
import RuleRow from './RuleRow.vue';

const { data, error, load } = useLoad(() => api.get<LearningResponse>('/modules/find/learning'));
const { busy, run } = useAction();

/** Writes the server's response, which is always the whole page; false if the action didn't go through */
async function act(
  name: string,
  send: () => Promise<LearningResponse>,
  done?: string,
): Promise<boolean> {
  const next = await run(name, send);
  if (!next) return false;
  data.value = next;
  if (done) toast(done);
  return true;
}

/* ---- Instructions ------------------------------------------------------------------------------------------------------- */
const ruleUrl = ({ id }: LearnedRule) => `/modules/find/learning/rules/${id}`;
const byId = computed(() => new Map(data.value?.feedback.map((entry) => [entry.id, entry])));
const sourcesOf = ({ feedbackIds }: LearnedRule): RejectFeedback[] =>
  feedbackIds.flatMap((id) => byId.value.get(id) ?? []);

const add = (text: string) =>
  act(
    'add',
    () => api.post<LearningResponse>('/modules/find/learning/rules', { text }),
    tr('Ajouté'),
  );
const rename = (rule: LearnedRule, text: string) =>
  act('rename', () => api.patch<LearningResponse>(ruleUrl(rule), { text }), tr('C’est noté'));
const toggle = (rule: LearnedRule, enabled: boolean) =>
  act(
    'toggle',
    () => api.patch<LearningResponse>(ruleUrl(rule), { enabled }),
    enabled
      ? tr('Suivie dès la prochaine recherche')
      : tr('Mise de côté dès la prochaine recherche'),
  );

async function remove(rule: LearnedRule): Promise<void> {
  const ok = await confirmAction({
    title: tr('Supprimer la consigne ?'),
    message: tr('{text} Pour la mettre seulement de côté, éteins-la.', { text: quoted(rule.text) }),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (ok) await act('remove', () => api.delete<LearningResponse>(ruleUrl(rule)), tr('Supprimé'));
}

/* ---- What it proposes ------------------------------------------------------------------------------------------------------- */
const propose = () =>
  act('propose', () => api.post<LearningResponse>('/modules/find/learning/propose'));

const keep = (changes: RuleChange[]) =>
  act(
    'keep',
    () =>
      api.post<LearningResponse>('/modules/find/learning/apply', {
        changes: changes.map(({ action, ruleId, text, feedbackIds }) => ({
          action,
          ruleId,
          text,
          feedbackIds,
        })),
        feedbackIds: data.value!.proposal!.feedbackIds,
      }),
    changes.length ? tr('C’est noté pour la prochaine recherche') : tr('Rien n’a changé'),
  );

async function discard(): Promise<void> {
  const ok = await confirmAction({
    title: tr('Abandonner ces changements ?'),
    message: tr(
      'Tes consignes restent comme elles sont. Tu pourras lui faire relire tes raisons, mais il faudra payer de nouveau.',
    ),
    confirmLabel: tr('Abandonner'),
    danger: true,
  });
  if (ok)
    await act('discard', () => api.delete<LearningResponse>('/modules/find/learning/proposal'));
}
</script>

<template>
  <SectionPage
    :title="tr('Ce qu’elle a appris')"
    :text="
      tr(
        'Quand tu dis pourquoi tu écartes un lieu, l’IA en tire des consignes. Elle les suit dans les recherches suivantes.',
      )
    "
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <template v-if="data">
        <ProposalReview
          v-if="data.proposal"
          :key="data.proposal.createdAt"
          :proposal="data.proposal"
          :busy="!!busy"
          @keep="keep"
          @discard="discard"
        />

        <template v-else>
          <div v-if="data.unprocessed" class="cells unread">
            <div class="cell">
              <div class="label">
                {{ plural(data.unprocessed, 'nouvelle raison à lire', 'nouvelles raisons à lire') }}
                <small>{{
                  tr('Tu relis avant de garder. Environ {cost}, avec {model}.', {
                    cost: formatMoney(data.estimateUsd),
                    model: data.model.model,
                  })
                }}</small>
              </div>
              <button type="button" class="btn primary" :disabled="!!busy" @click="propose">
                {{ busy === 'propose' ? tr('Elle lit…') : tr('En tirer des consignes') }}
              </button>
            </div>
          </div>

          <h2 class="section-title">{{ tr('Ses consignes') }}</h2>
          <p v-if="!data.rules.length" class="muted before">
            {{
              tr(
                'Aucune pour l’instant. Écarte des lieux en disant pourquoi, ou écris la première toi-même.',
              )
            }}
          </p>
          <ul class="cells">
            <RuleRow
              v-for="rule in data.rules"
              :key="rule.id"
              :rule="rule"
              :sources="sourcesOf(rule)"
              :rename="(text) => rename(rule, text)"
              @toggle="toggle(rule, $event)"
              @remove="remove(rule)"
            />
            <AddCell :label="tr('Écrire une consigne')" :maxlength="300" :add="add" />
          </ul>

          <div class="cells more">
            <RouterLink class="cell" to="/settings/learnings/rejected">
              <span class="label">
                {{ tr('Lieux écartés') }}
                <small>{{ tr('Tes raisons, et celles qu’elle a déjà lues') }}</small>
              </span>
              <span v-if="data.feedback.length" class="muted num">{{ data.feedback.length }}</span>
              <Icon name="chevronRight" :size="18" />
            </RouterLink>
          </div>
        </template>
      </template>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.unread {
  margin-bottom: var(--s8);
}

.before {
  margin-bottom: var(--s3);
}

.more {
  margin-top: var(--s8);
}

@media (max-width: 860px) {
  .unread .cell {
    flex-wrap: wrap;
    padding-block: var(--s4);
  }

  .unread .label {
    flex-basis: 100%;
  }
}
</style>

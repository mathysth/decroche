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
    tr('Added'),
  );
const rename = (rule: LearnedRule, text: string) =>
  act('rename', () => api.patch<LearningResponse>(ruleUrl(rule), { text }), tr('Noted'));
const toggle = (rule: LearnedRule, enabled: boolean) =>
  act(
    'toggle',
    () => api.patch<LearningResponse>(ruleUrl(rule), { enabled }),
    enabled ? tr('Followed from the next search') : tr('Set aside from the next search'),
  );

async function remove(rule: LearnedRule): Promise<void> {
  const ok = await confirmAction({
    title: tr('Delete this rule?'),
    message: tr('{text} To just set it aside, switch it off.', { text: quoted(rule.text) }),
    confirmLabel: tr('Delete'),
    danger: true,
  });
  if (ok) await act('remove', () => api.delete<LearningResponse>(ruleUrl(rule)), tr('Deleted'));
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
    changes.length ? tr('Noted for the next search') : tr('Nothing has changed'),
  );

async function discard(): Promise<void> {
  const ok = await confirmAction({
    title: tr('Discard these changes?'),
    message: tr(
      'Your rules stay as they are. You can have it read your reasons again, but you’ll pay again.',
    ),
    confirmLabel: tr('Discard'),
    danger: true,
  });
  if (ok)
    await act('discard', () => api.delete<LearningResponse>('/modules/find/learning/proposal'));
}
</script>

<template>
  <SectionPage
    :title="tr('What it has learnt')"
    :text="
      tr(
        'When you say why you reject a place, the AI draws rules from it. It follows them in the next searches.',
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
                {{ plural(data.unprocessed, 'new reason to read', 'new reasons to read') }}
                <small>{{
                  tr('You check before keeping anything. About {cost}, with {model}.', {
                    cost: formatMoney(data.estimateUsd),
                    model: data.model.model,
                  })
                }}</small>
              </div>
              <button type="button" class="btn primary" :disabled="!!busy" @click="propose">
                {{ busy === 'propose' ? tr('It’s reading…') : tr('Draw rules from them') }}
              </button>
            </div>
          </div>

          <h2 class="section-title">{{ tr('Its rules') }}</h2>
          <p v-if="!data.rules.length" class="muted before">
            {{ tr('None yet. Reject places and say why, or write the first one yourself.') }}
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
            <AddCell :label="tr('Write a rule')" :maxlength="300" :add="add" />
          </ul>

          <div class="cells more">
            <RouterLink class="cell" to="/settings/learnings/rejected">
              <span class="label">
                {{ tr('Rejected places') }}
                <small>{{ tr('Your reasons, and the ones it has already read') }}</small>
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

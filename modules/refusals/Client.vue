<script setup>
/**
 * Why this client said no: the AI's sentence, their reasons, their words. An administrator corrects; a salesperson
 * reads, and notes what is missing. Nothing to show until they have said no.
 */
import { computed, ref } from 'vue';
import { ago, core, on, t, useAsync, useClient } from 'decroche';

import { addRefusal, change, counted, loadRefusals } from './data.js';
import RefusalDialog from './parts/RefusalDialog.vue';
import { isWorking, LIMITS } from './refusals.js';
import { attempt, loadReasons, quoted, startReading } from './store.js';

const client = useClient();
const { data, error, reload } = useAsync(async () => {
  const clientId = client.value.id;
  const [[{ role } = {}], refusals, reasons, me] = await Promise.all([
    core.clients.list({ ids: [clientId] }),
    loadRefusals({ clientId }).then(counted),
    loadReasons(),
    core.team.me(),
  ]);
  return { refused: role === 'not_interested', refusals, reasons, isAdmin: me.role === 'admin' };
});
for (const event of ['refusals.changed', 'lead.refused', 'lead.unrefused', 'lead.status_changed'])
  on(event, ({ clientId }) => clientId === client.value.id && reload());

const reasonsOf = ({ reasonIds }) => data.value.reasons.filter(({ id }) => reasonIds.includes(id));

/* ---- Note why ---------------------------------------------------------------------------------------------------- */
const asking = computed(() => data.value.refused && !data.value.refusals.length);
const note = ref('');
const busy = ref(false);
async function add() {
  busy.value = true;
  const text = note.value.trim();
  if (
    await attempt(async () =>
      startReading(await addRefusal({ clientId: client.value.id, note: text })),
    )
  )
    note.value = '';
  await reload();
  busy.value = false;
}

/* ---- Correct ----------------------------------------------------------------------------------------------------- */
const ACTIONS = [
  { key: 'edit', label: t('Fix'), icon: 'edit' },
  { key: 'read', label: t('Run the AI again'), icon: 'refresh' },
  { key: 'remove', label: t('Remove'), icon: 'trash', danger: true, separated: true },
];
const editing = ref(null);
async function readAgain(refusal) {
  const yes =
    !refusal.edited ||
    (await core.ui.confirm({
      title: t('Run the AI again on this refusal?'),
      text: t(
        'You corrected it by hand: the sentence, their words and the reasons will be replaced. Your original note doesn’t change.',
      ),
      yes: t('Run again'),
    }));
  if (yes) await attempt(() => startReading(refusal));
}
/** Kept aside: its note does not come back in the refusals to sort */
async function setRemoved({ id }, removed) {
  const ok = await attempt(() => change('refusals', id, { removed }));
  await reload();
  return ok;
}
async function remove(refusal) {
  if (!(await setRemoved(refusal, true))) return;
  if (await core.ui.toast({ text: t('It no longer counts in your refusals'), undo: true }))
    await setRemoved(refusal, false);
}
function act(refusal, key) {
  if (key === 'edit') editing.value = refusal;
  else if (key === 'read') void readAgain(refusal);
  else void remove(refusal);
}
function saved() {
  editing.value = null;
  void reload();
}
</script>

<template>
  <p v-if="error" class="small danger-text" role="alert">{{ error }}</p>
  <form v-else-if="data && asking" @submit.prevent="add">
    <textarea
      v-model="note"
      :maxlength="LIMITS.note"
      rows="2"
      :aria-label="t('Why they said no')"
      :placeholder="t('Why did they say no? In their own words if possible.')"
    ></textarea>
    <button v-if="note.trim()" type="submit" class="btn sm" :disabled="busy">
      {{ t('Record') }}
    </button>
  </form>
  <ul v-else-if="data?.refusals.length" class="list-plain">
    <li v-for="refusal in data.refusals" :key="refusal.id">
      <div class="head">
        <p class="grow">{{ refusal.summary ?? refusal.note }}</p>
        <Menu
          v-if="data.isAdmin && !isWorking(refusal)"
          :items="ACTIONS"
          icon="more"
          :aria-label="t('This refusal')"
          align="end"
          button-class="btn ghost icon sm"
          @select="act(refusal, $event)"
        />
      </div>
      <p v-if="refusal.quote" class="muted">{{ quoted(refusal.quote) }}</p>
      <p v-if="isWorking(refusal)" class="muted small">
        {{ t('The AI is summing up why they said no…') }}
      </p>
      <p v-else-if="refusal.failure" class="danger-text small">
        {{ t('The AI couldn’t sum it up: {error}', { error: t(refusal.failure) }) }}
      </p>
      <p v-if="refusal.reasonIds.length" class="chips">
        <template v-for="{ id, name } in reasonsOf(refusal)" :key="id">
          <Link v-if="data.isAdmin" :to="`./?reason=${id}`" class="tag">{{ name }}</Link>
          <span v-else class="tag">{{ name }}</span>
        </template>
      </p>
      <details v-if="refusal.summary">
        <summary class="muted small">
          {{ t('Your note, {ago}', { ago: ago(refusal.refusedAt) }) }}
        </summary>
        <RichText :value="refusal.note" />
      </details>
      <p v-else class="muted small">{{ ago(refusal.refusedAt) }}</p>
    </li>
  </ul>
  <RefusalDialog
    v-if="editing"
    :refusal="editing"
    :reasons="data.reasons"
    @saved="saved"
    @close="editing = null"
  />
</template>

<style scoped>
form,
li {
  display: grid;
  gap: var(--s2);
}

form .btn {
  justify-self: end;
}

li {
  overflow-wrap: anywhere;
}

li + li {
  margin-top: var(--s4);
  padding-top: var(--s4);
  border-top: 1px solid var(--line-soft);
}

.head {
  display: flex;
  align-items: flex-start;
  gap: var(--s2);
}

.tag {
  color: inherit;
  text-decoration: none;
  white-space: normal;
}

summary {
  width: fit-content;
  cursor: pointer;
}
</style>

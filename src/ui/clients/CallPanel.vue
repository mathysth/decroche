<script setup lang="ts">
/**
 * Pendant l'appel : son numéro, quoi dire, ce qu'il faut retenir, puis la suite en deux gestes. Le fil reste
 * lisible au-dessus. Quand on enchaîne les appels, enregistrer mène au client suivant.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { quoted, tr } from '../../shared/i18n';
import type { LeadDetail } from '../../shared/types';
import { api, errorMessage } from '../api';
import BrandMark from '../brand/BrandMark.vue';
import Handset from '../brand/Handset.vue';
import Icon from '../components/Icon.vue';
import { useLead } from '../components/panel/context';
import RichTextEditor from '../components/ui/RichTextEditor.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import UiSwitch from '../components/ui/UiSwitch.vue';
import { copyContact, toast } from '../feedback';
import { fromLocalInput } from '../format';
import { leadName, upsertLead } from '../leads';
import { moduleHint } from '../modules/registry';
import { PHONE_QUERY, TOUCH_QUERY, useMediaQuery } from '../viewport';
import {
  callWith,
  canSave,
  choose,
  isAgainForced,
  isOver,
  leaveCall,
  OUTCOMES,
  reopenCall,
  saveCall,
  setPlan,
  startCall,
  type Outcome,
} from './call';
import { isBusy, isShortcut } from './keys';
import { phonesOf, ring, type Phone } from './phones';
import { advance, back, finishRun, forgetOutcome, run, runStep } from './run';
import WhenChips from './WhenChips.vue';
import { AI_MAY_READ, momentInText, opening } from './words';

/** Son script est-il ouvert à côté ? */
const script = defineModel<boolean>('script', { default: false });

const ctx = useLead();
const router = useRouter();
const lead = computed(() => ctx.lead.value as LeadDetail);
const form = computed(() => callWith(lead.value.id));
const phones = computed(() => phonesOf(lead.value));
/** La personne au bout du numéro composé, sinon son contact, sinon le lieu */
const person = computed(() => {
  const dialled = form.value?.phone;
  const phone = dialled ? phones.value.find(({ label }) => label === dialled) : phones.value[0];
  return phone?.name ?? lead.value.contactName?.trim();
});
const who = computed(() => person.value || leadName(lead.value));
/** « Ne plus contacter » : dans une série commencée avant, il ne reste qu'à passer */
const blocked = computed(() => lead.value.blockedBy.length > 0);
/** Sur téléphone, son nom est déjà juste au-dessus : le numéro prend sa place */
const narrow = useMediaQuery(PHONE_QUERY);

/* ---- Composer ------------------------------------------------------------------------------------------------------- */
const numbers = computed<MenuItem[]>(() =>
  phones.value.map(({ dial, label, name, hint }) => ({
    key: dial,
    label: name ?? label,
    hint: name ? label : hint,
    on: label === form.value?.phone,
  })),
);
function dialPhone(phone: Phone): void {
  ring(phone);
  startCall(lead.value, phone);
}
function dialNumber(dial: string): void {
  const phone = phones.value.find((item) => item.dial === dial);
  if (phone) dialPhone(phone);
}

const note = ref<InstanceType<typeof RichTextEditor> | null>(null);
const ringing = ref(false);
const seconds = ref(0);
let clock = 0;
let quiet = 0;
function stopClock(): void {
  window.clearInterval(clock);
  window.clearTimeout(quiet);
}
watch(
  () => form.value?.startedAt,
  (at) => {
    stopClock();
    ringing.value = false;
    seconds.value = 0;
    if (!at) return;
    const tick = () => (seconds.value = Math.max(0, Math.floor((Date.now() - at) / 1000)));
    tick();
    clock = window.setInterval(tick, 1000);
    // On revient sur un appel en cours : il ne sonne plus
    if (Date.now() - at > 1500) return;
    ringing.value = true;
    quiet = window.setTimeout(() => (ringing.value = false), 1100);
    if (!window.matchMedia(TOUCH_QUERY).matches) void nextTick(() => note.value?.focus());
  },
  { immediate: true },
);
const time = computed(() => {
  const two = (value: number) => String(value).padStart(2, '0');
  const minutes = Math.floor(seconds.value / 60);
  // Un appel oublié une heure : on lit des heures, pas « 74 minutes »
  const clock = minutes < 60 ? `${minutes}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}`;
  return `${clock}:${two(seconds.value % 60)}`;
});

/* ---- Les appels enchaînés ------------------------------------------------------------------------------------------- */
const inRun = computed(() => runStep.value?.id === lead.value.id);
/** Issue déjà notée : celle de ce client dans la série, ou celle qu'on vient d'enregistrer */
const saved = ref<Outcome | null>(null);
const noted = computed(() => {
  const outcome = saved.value ?? (inRun.value ? runStep.value?.outcome : null);
  return OUTCOMES.find(({ key }) => key === outcome)?.label ?? '';
});
watch(
  () => inRun.value && !noted.value && !form.value && !blocked.value,
  (waits) => waits && startCall(lead.value),
  { immediate: true },
);

const go = (id: number | null) => router.push(id ? `/clients/${id}/discussion` : '/clients');
async function next(): Promise<void> {
  const step = runStep.value;
  if (!step || saving.value) return;
  if (noted.value) await go(advance(step.outcome ?? 'skipped', step.undoId));
  else if (await leaveCall(lead.value.id)) await go(advance('skipped'));
}
/** Ce qui est commencé ici reste ouvert : on y revient */
async function previous(): Promise<void> {
  if (!run.value?.at || saving.value) return;
  const id = back();
  if (id) await go(id);
}
async function close(): Promise<void> {
  const wasInRun = inRun.value;
  if ((await leaveCall(lead.value.id)) && wasInRun && finishRun()) await go(null);
}

/* ---- Enregistrer ---------------------------------------------------------------------------------------------------- */
const saving = ref(false);
async function save(): Promise<void> {
  const current = form.value;
  if (!current?.outcome || !canSave(current) || saving.value) return;
  const { id } = lead.value;
  const { outcome } = current;
  const step = inRun.value;
  saving.value = true;
  try {
    const { undoId } = await saveCall(lead.value, current, {
      undone: step ? () => forgetOutcome(id) : undefined,
      noted: () => (saved.value = outcome),
    });
    if (step) await go(advance(outcome, undoId));
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    saving.value = false;
    saved.value = null;
  }
}
/** L'issue était fausse : on l'annule, et ce qu'on avait écrit revient */
async function redo(): Promise<void> {
  const { id } = lead.value;
  const undoId = runStep.value?.undoId;
  try {
    if (undoId) upsertLead(await api.post<LeadDetail>(`/leads/${id}/undo/${undoId}`));
    reopenCall(id);
    forgetOutcome(id);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

/* ---- La suite ------------------------------------------------------------------------------------------------------- */
/** La date de l'e-mail se lit en mots ; on la touche pour la changer */
const datesEmail = ref(false);
const emailWhen = computed(() => {
  const at = form.value && fromLocalInput(form.value.emailAt);
  return at ? momentInText(at) : '';
});

/* ---- Clavier -------------------------------------------------------------------------------------------------------- */
function onKey(event: KeyboardEvent): void {
  if (isSave(event) && !event.defaultPrevented && !isBusy()) {
    event.preventDefault();
    void save();
  }
  if (!isShortcut(event)) return;
  const key = event.key.toLowerCase();
  const outcome = OUTCOMES[Number(event.key) - 1];
  if (outcome && form.value) choose(form.value, outcome.key);
  else if (key === 'c' && form.value && !form.value.startedAt && phones.value[0])
    dialPhone(phones.value[0]);
  else if (inRun.value && key === 'n') void next();
  else if (inRun.value && key === 'p') void previous();
  else return;
  event.preventDefault();
}
const isSave = (event: KeyboardEvent) => event.key === 'Enter' && (event.metaKey || event.ctrlKey);
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => {
  stopClock();
  window.removeEventListener('keydown', onKey);
});
/** Avant l'éditeur de texte, qui prendrait ⌘ Entrée pour un retour à la ligne */
function onFormKey(event: KeyboardEvent): void {
  if (isSave(event)) {
    event.preventDefault();
    event.stopPropagation();
    void save();
  } else if (event.key === 'Escape') {
    event.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur();
  }
}
</script>

<template>
  <form
    class="call-panel"
    :aria-label="tr('Appel avec {who}', { who })"
    @submit.prevent="save"
    @keydown.capture="onFormKey"
  >
    <header>
      <template v-if="form?.startedAt">
        <BrandMark :size="23" up :ringing="ringing" class="mark" />
        <p class="line">
          <b v-if="!narrow || person" class="ellipsis">{{ who }}</b>
          <button
            type="button"
            class="number num"
            :title="tr('Copier le numéro')"
            @click="copyContact('phone', form.phone)"
          >
            {{ form.phone }}
          </button>
        </p>
        <UiMenu
          v-if="phones.length > 1"
          :items="numbers"
          :aria-label="tr('Essayer un autre numéro')"
          :heading="tr('Essayer un autre numéro')"
          align="end"
          @select="dialNumber"
        >
          <template #trigger="{ open, toggle }">
            <button
              type="button"
              class="round"
              aria-haspopup="menu"
              :aria-expanded="open"
              :aria-label="tr('Essayer un autre numéro')"
              :title="tr('Essayer un autre numéro')"
              @click="toggle"
            >
              <Icon name="chevronDown" :size="18" />
            </button>
          </template>
        </UiMenu>
        <span class="time num" role="timer">{{ time }}</span>
      </template>
      <p v-else-if="noted || blocked" class="line">
        <b class="ellipsis">{{ who }}</b>
      </p>
      <button
        v-else-if="phones[0]"
        type="button"
        class="dial"
        :aria-label="`${tr('Appeler {who}', { who })} ${phones[0].label}`"
        @click="dialPhone(phones[0])"
      >
        <Handset :size="22" />
        <b v-if="!narrow" class="ellipsis">{{ tr('Appeler {who}', { who }) }}</b>
        <span class="num">{{ phones[0].label }}</span>
      </button>
      <p v-else class="line">
        <b class="ellipsis">{{ who }}</b>
        <span>{{ tr('Aucun numéro') }}</span>
      </p>
      <span v-if="inRun && run" class="place num">{{
        tr('{at} sur {total}', { at: run.at + 1, total: run.steps.length })
      }}</span>
      <button
        type="button"
        class="round"
        :aria-label="inRun ? tr('Arrêter les appels') : tr('Fermer sans noter')"
        :title="inRun ? tr('Arrêter les appels') : tr('Fermer sans noter')"
        @click="close"
      >
        <Icon name="x" :size="19" />
      </button>
    </header>

    <div v-if="form" class="in">
      <p class="say">
        {{ quoted(opening({ ...lead, contactName: person || null })) }}
        <button type="button" class="link" :aria-expanded="script" @click="script = !script">
          {{ script ? tr('Fermer le script') : tr('Voir le script') }}
        </button>
      </p>
      <RichTextEditor
        ref="note"
        v-model="form.note"
        :rows="2"
        :maxlength="2000"
        :label="tr('Ce qu’il faut retenir')"
        :placeholder="tr('Ce qu’il faut retenir')"
      />
      <UiCheckbox
        v-model="form.includeInAi"
        class="small"
        :label="moduleHint('ai-note') ?? AI_MAY_READ"
      />
      <div class="chips" role="group" :aria-label="tr('Comment ça s’est passé')">
        <button
          v-for="(item, index) in OUTCOMES"
          :key="item.key"
          type="button"
          class="chip"
          :class="{ rare: item.rare }"
          :aria-pressed="form.outcome === item.key"
          :title="tr('Touche {number}', { number: index + 1 })"
          @click="choose(form, item.key)"
        >
          {{ item.label }}
        </button>
      </div>
      <Transition name="more">
        <div v-if="form.outcome && !isOver(form.outcome)" class="more">
          <div>
            <div class="then">
              <UiSwitch
                :model-value="form.again"
                :disabled="isAgainForced(form.outcome)"
                :label="tr('Le rappeler')"
                @update:model-value="setPlan(form, 'again', $event)"
              />
              <WhenChips
                v-if="form.again"
                :model-value="form.at"
                :label="tr('Quand le rappeler')"
                @update:model-value="setPlan(form, 'at', $event)"
              />
            </div>
            <div class="then">
              <UiSwitch
                :model-value="form.email"
                :label="tr('Lui écrire aussi')"
                @update:model-value="setPlan(form, 'email', $event)"
              />
              <template v-if="form.email">
                <WhenChips
                  v-if="datesEmail || !form.emailAt"
                  :model-value="form.emailAt"
                  today
                  :label="tr('Quand lui écrire')"
                  @update:model-value="setPlan(form, 'emailAt', $event)"
                />
                <button v-else type="button" class="link" @click="datesEmail = true">
                  {{ emailWhen }}
                </button>
              </template>
            </div>
          </div>
        </div>
      </Transition>
      <div class="foot">
        <template v-if="inRun">
          <button v-if="run?.at" type="button" class="btn ghost" @click="previous">
            {{ tr('Revenir') }}
          </button>
          <button type="button" class="btn ghost" @click="next">{{ tr('Passer') }}</button>
        </template>
        <button
          class="btn"
          :class="form.outcome === 'ne_plus_contacter' ? 'danger-solid' : 'primary'"
          :disabled="!canSave(form) || saving"
        >
          <template v-if="form.outcome === 'ne_plus_contacter'">{{
            tr('Ne plus contacter')
          }}</template>
          <template v-else>{{
            inRun ? tr('Enregistrer, au suivant') : tr('Enregistrer l’appel')
          }}</template>
        </button>
      </div>
    </div>

    <div v-else-if="blocked && inRun" class="in done">
      <p class="grow">
        <b>{{ tr('Il ne veut plus être contacté.') }}</b>
      </p>
      <button type="button" class="btn" @click="next">{{ tr('Passer') }}</button>
    </div>

    <div v-else-if="noted" class="in done">
      <p class="grow">
        {{ tr('Noté') }} <b>{{ noted }}</b>
      </p>
      <template v-if="inRun">
        <button type="button" class="btn ghost" :disabled="saving" @click="redo">
          {{ tr('Refaire') }}
        </button>
        <button type="button" class="btn primary" :disabled="saving" @click="next">
          {{ tr('Au suivant') }}
        </button>
      </template>
    </div>
  </form>
</template>

<style scoped>
.call-panel {
  display: flex;
  flex: none;
  flex-direction: column;
  width: calc(100% - 40px);
  max-width: 740px;
  max-height: min(68vh, 620px);
  margin: 0 auto 18px;
  overflow: hidden;
  border-radius: var(--r-xl);
  background: var(--surface);
  box-shadow:
    0 0 0 1px var(--line),
    var(--shadow-panel);
  animation: rise 0.45s var(--ease);
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
}

/* Le seul vert de l'écran : ici on téléphone */
header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  min-height: 56px;
  padding: 9px 12px 9px 20px;
  background: var(--call);
  color: var(--on-call);
}

.mark {
  margin-right: 10px;
}

.line {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 12px;
  min-width: 0;
}

.line b {
  max-width: 100%;
}

.number,
.dial,
.round {
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.num {
  white-space: nowrap;
}

.number {
  padding: 0;
}

.number:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.dial {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 44px;
  margin: -3px 0 -3px -12px;
  padding: 0 14px 0 12px;
  border-radius: 22px;
  text-align: left;
}

.dial:hover,
.round:hover,
.round[aria-expanded='true'] {
  background: rgb(10 51 20 / 12%);
}

.dial:hover :deep(.lift) {
  animation: handset-ring 0.1s 6 alternate linear;
}

.time {
  padding: 0 6px;
  font-weight: 600;
}

.place {
  padding: 0 6px;
  font-size: var(--fs-14);
}

.round {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
}

header :is(button):focus-visible {
  outline: 2px solid var(--on-call);
  outline-offset: 1px;
}

.in {
  --edge: 20px;

  display: grid;
  gap: 14px;
  min-height: 0;
  padding: 18px var(--edge) 0;
  overflow-y: auto;
}

.say {
  max-width: 60ch;
  font-size: 18px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.say .link {
  margin-left: 6px;
  font-size: var(--fs-14);
  letter-spacing: 0;
  white-space: nowrap;
}

.chip.rare:not([aria-pressed='true']) {
  background: none;
  color: var(--muted);
}

.chip.rare:not([aria-pressed='true']):hover {
  background: var(--sunken);
  color: var(--text);
}

.more {
  display: grid;
  grid-template-rows: 1fr;
}

.more > div {
  display: grid;
  gap: 10px;
  min-height: 0;
  overflow: hidden;
}

.then {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  min-height: 36px;
}

.foot,
.done {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-bottom: var(--edge);
}

/* Enregistrer reste à portée quand l'écran est trop petit pour tout montrer */
.foot {
  position: sticky;
  bottom: 0;
  margin: 0 calc(-1 * var(--edge));
  padding-inline: var(--edge);
  background: var(--surface);
  box-shadow: 0 -8px 10px -2px var(--surface);
}

.more-enter-active {
  transition:
    grid-template-rows 0.35s var(--ease),
    opacity 0.25s;
}

.more-enter-from {
  grid-template-rows: 0fr;
  opacity: 0;
}

@media (max-width: 860px) {
  .call-panel {
    width: calc(100% - 20px);
    max-height: 74dvh;
    margin-bottom: calc(10px + env(safe-area-inset-bottom));
  }

  header {
    padding-left: 16px;
  }

  .in {
    --edge: 14px;

    gap: 12px;
    padding-top: 14px;
  }

  .say {
    font-size: 16.5px;
  }

  .round {
    width: 44px;
    height: 44px;
  }

  .foot .btn {
    min-height: 48px;
  }

  .foot .btn:last-child {
    flex: 1;
  }

  /* À trois, les deux petits passent au-dessus */
  .foot .btn.ghost:first-child:nth-last-child(3),
  .foot .btn.ghost:first-child:nth-last-child(3) + .btn {
    flex: 1 1 40%;
  }

  .foot .btn.ghost:first-child:nth-last-child(3) ~ .btn:last-child {
    flex: 1 1 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .call-panel {
    animation: none;
  }
}
</style>

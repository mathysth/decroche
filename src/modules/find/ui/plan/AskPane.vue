<script setup lang="ts">
/**
 * La demande, écrite comme un message. Un exemple se choisit d'un clic et se corrige ; le reste est derrière
 * « Plus de réglages ». On peut la dicter, et la faire remettre au propre avant de l'envoyer. Le plan prend quelques secondes : on peut aller voir ailleurs, il prévient quand il est prêt.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Icon, PaneHead } from '../../../../sdk/components';
import {
  currentLocale,
  PHONE_QUERY,
  searchExamples,
  toast,
  TOUCH_QUERY,
  tr,
  useMediaQuery,
} from '../../../../sdk/ui';

import { MAX_PROMPT, MIN_PROMPT } from '../../shared/request';
import { loadSearches } from '../searches';
import {
  improved,
  improveError,
  improvePrompt,
  improving,
  planError,
  planning,
  preparePlan,
  request,
  restorePrompt,
} from './ask';
import AskSettings from './AskSettings.vue';
import HowItWorks from './HowItWorks.vue';
import { MAX_TARGET } from './plan';

const examples = searchExamples();

const route = useRoute();
const router = useRouter();
const touch = useMediaQuery(TOUCH_QUERY);
const phone = useMediaQuery(PHONE_QUERY);
const SEND_KEYS = navigator.platform.startsWith('Mac') ? '⌘ ↵' : tr('Ctrl Entrée');

/** Écrite ailleurs (l'assistant) : /find?new=1&ask=…&count=25. Lue une fois, puis retirée de l'adresse. */
watch(
  () => route.query.ask,
  (ask) => {
    if (typeof ask !== 'string' || !ask.trim()) return;
    request.prompt = ask.slice(0, MAX_PROMPT);
    improved.value = null;
    const count = Number(route.query.count);
    if (Number.isInteger(count) && count >= 1 && count <= MAX_TARGET) request.target = count;
    void router.replace({ query: { new: '1' } });
  },
  { immediate: true },
);

const field = ref<HTMLTextAreaElement | null>(null);
const more = ref(false);
const counted = computed(() => request.target >= 1 && request.target <= MAX_TARGET);
const written = computed(() => request.prompt.trim().length >= MIN_PROMPT);
const ready = computed(() => counted.value && written.value);
const missing = computed(() => improved.value?.missing.join(', ') ?? '');

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult:
    ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const speech = window as Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
const SpeechRecognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
let recognition: Recognition | null = null;
const dictation = ref<'idle' | 'starting' | 'listening' | 'stopping'>('idle');
const dictating = computed(() => dictation.value !== 'idle');
const voiceError = ref('');
const interim = ref('');
const voiceLabel = computed(() =>
  dictating.value ? tr('Arrêter la dictée') : tr('Dicter la demande'),
);
const voiceStatus = computed(() => {
  if (dictation.value === 'starting') return tr('Activation du micro…');
  if (dictation.value === 'listening') return tr('Micro ouvert, tu peux parler.');
  if (dictation.value === 'stopping') return tr('Finalisation de la dictée…');
  return '';
});

function appendSpeech(text: string, transcript: string): string {
  const spoken = transcript.trim();
  if (!spoken || text.length >= MAX_PROMPT) return text;
  const space = text && !/\s$/.test(text) ? ' ' : '';
  return (text + space + spoken).slice(0, MAX_PROMPT).trimEnd();
}

function clearDictation(): void {
  recognition = null;
  dictation.value = 'idle';
  interim.value = '';
}

function cancelDictation(): void {
  const active = recognition;
  clearDictation();
  active?.abort();
}

function toggleDictation(): void {
  if (dictation.value === 'starting') {
    cancelDictation();
    return;
  }
  if (dictation.value === 'listening' && recognition) {
    dictation.value = 'stopping';
    recognition.stop();
    return;
  }
  if (
    !SpeechRecognition ||
    improving.value ||
    dictating.value ||
    request.prompt.length >= MAX_PROMPT
  )
    return;

  voiceError.value = '';
  const session = new SpeechRecognition();
  recognition = session;
  session.lang = currentLocale();
  session.continuous = true;
  session.interimResults = true;
  session.onstart = () => {
    if (recognition === session) dictation.value = 'listening';
  };
  session.onend = () => {
    if (recognition === session) clearDictation();
  };
  session.onerror = ({ error }) => {
    if (recognition !== session) return;
    clearDictation();
    if (error === 'aborted') return;
    if (error === 'not-allowed' || error === 'service-not-allowed') {
      voiceError.value = tr('Autorise le micro dans ton navigateur pour dicter.');
    } else if (error === 'no-speech') {
      voiceError.value = tr('Je n’ai rien entendu. Tu peux réessayer.');
    } else {
      voiceError.value = tr('La dictée a été interrompue. Vérifie ton micro et réessaie.');
    }
  };
  session.onresult = ({ resultIndex, results }) => {
    if (recognition !== session) return;
    interim.value = '';
    for (const result of Array.from(results).slice(resultIndex)) {
      if (result.isFinal) request.prompt = appendSpeech(request.prompt, result[0].transcript);
      else interim.value = appendSpeech(interim.value, result[0].transcript);
    }
    if (request.prompt.length >= MAX_PROMPT && dictation.value === 'listening') toggleDictation();
  };
  try {
    dictation.value = 'starting';
    session.start();
  } catch {
    clearDictation();
    voiceError.value = tr('Le micro n’a pas pu démarrer. Tu peux réessayer.');
  }
}

// Au doigt, le clavier cacherait les exemples avant qu'on les ait lus
onMounted(() => !touch.value && field.value?.focus());

async function useExample(example: string): Promise<void> {
  request.prompt = example;
  improved.value = null;
  await nextTick();
  field.value?.focus();
}

/** Encore devant la demande : sur téléphone, /find seul montre la liste */
const isHere = () => route.path === '/find' && (!phone.value || 'new' in route.query);
watch(isHere, (here) => {
  if (!here && recognition) cancelDictation();
});
onBeforeUnmount(cancelDictation);

async function improve(): Promise<void> {
  if (!written.value || improving.value || dictating.value) return;
  await improvePrompt();
  if (improveError.value && !isHere()) toast(improveError.value, 'danger');
}

async function send(): Promise<void> {
  if (!ready.value || planning.value || dictating.value || improving.value) return;
  const search = await preparePlan();
  void loadSearches();
  if (!search) {
    if (!isHere()) toast(planError.value, 'danger');
    return;
  }
  const to = `/find/${search.id}`;
  if (isHere()) await router.push(to);
  else toast(tr('Le plan est prêt'), 'ok', undefined, { label: tr('Le relire'), to });
}
</script>

<template>
  <PaneHead
    back="/find"
    :back-label="tr('Retour aux recherches')"
    :title="tr('Nouvelle recherche')"
  >
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </PaneHead>
  <div class="scroll">
    <div v-if="planning" class="flow thread">
      <p class="me">{{ planning }}</p>
      <p class="them" role="status">
        {{ tr('Je prépare le plan, ça prend quelques secondes.') }}
      </p>
      <span class="skeleton plan" aria-hidden="true"></span>
    </div>

    <form v-else class="flow thread" @submit.prevent="send">
      <p class="them">
        {{
          tr(
            'Qui veux-tu que je te trouve ? Dis-moi quel genre de lieu, où, et ce qui compte pour toi.',
          )
        }}
      </p>

      <div class="ask">
        <textarea
          ref="field"
          :value="appendSpeech(request.prompt, interim)"
          :readonly="dictating || improving"
          :class="{ improving }"
          :aria-busy="improving"
          rows="4"
          :maxlength="MAX_PROMPT"
          :aria-label="tr('Ta demande')"
          :placeholder="examples[0]"
          @input="request.prompt = ($event.target as HTMLTextAreaElement).value"
          @keydown.enter.meta.prevent="send"
          @keydown.enter.ctrl.prevent="send"
        ></textarea>
        <div class="line">
          <label class="target">
            {{ tr('J’en veux') }}
            <input
              v-model.number="request.target"
              type="number"
              min="1"
              :max="MAX_TARGET"
              :aria-invalid="!counted"
              required
            />
          </label>
          <div class="ask-actions">
            <button
              type="button"
              class="btn ghost improve"
              :disabled="!written || dictating || improving"
              :title="tr('L’IA remet ta demande au propre. Tu la relis avant de l’envoyer.')"
              @click="improve"
            >
              <Icon name="sparkles" :size="19" />
              {{ tr('Améliorer') }}
            </button>
            <button
              v-if="SpeechRecognition"
              type="button"
              class="btn ghost icon dictation"
              :class="{ active: dictating }"
              :aria-label="voiceLabel"
              :title="voiceLabel"
              :disabled="
                dictation === 'stopping' ||
                improving ||
                (!dictating && request.prompt.length >= MAX_PROMPT)
              "
              @click="toggleDictation"
            >
              <Icon :name="dictating ? 'stop' : 'mic'" :size="19" />
            </button>
            <button
              type="submit"
              class="btn primary"
              :disabled="!ready || dictating || improving"
              :title="SEND_KEYS"
            >
              {{ tr('Préparer le plan') }}
            </button>
          </div>
        </div>
        <p v-if="improving || voiceStatus" class="status small" role="status">
          {{ improving ? tr('Je remets ta demande au propre…') : voiceStatus }}
        </p>
      </div>
      <div v-if="improved && !improving" class="improved small">
        <p v-if="missing" class="text-2" role="status">
          {{ tr('Pour viser plus juste, précise aussi : {details}.', { details: missing }) }}
        </p>
        <button type="button" class="link" @click="restorePrompt">
          {{ tr('Reprendre ma version') }}
        </button>
      </div>
      <p v-if="improveError" class="notice danger" role="alert">{{ improveError }}</p>
      <p v-if="voiceError" class="notice danger" role="alert">{{ voiceError }}</p>
      <p v-if="!counted" class="text-2 small" role="alert">
        {{ tr('Demande-moi de 1 à {max} lieux.', { max: MAX_TARGET }) }}
      </p>
      <p v-if="planError" class="notice danger" role="alert">{{ planError }}</p>

      <div v-if="!dictating && !request.prompt.trim()" class="examples">
        <p class="muted small">{{ tr('Par exemple') }}</p>
        <button
          v-for="example in examples"
          :key="example"
          type="button"
          class="example"
          @click="useExample(example)"
        >
          {{ example }}
        </button>
      </div>

      <div class="rest">
        <button type="button" class="link small" :aria-expanded="more" @click="more = !more">
          {{ more ? tr('Moins de réglages') : tr('Plus de réglages') }}
        </button>
        <AskSettings v-if="more" />
        <HowItWorks />
      </div>
    </form>
  </div>
</template>

<style scoped>
.thread {
  display: flex;
  flex-direction: column;
  gap: var(--s4);
}

.plan {
  height: 320px;
  border-radius: var(--r-lg);
  background: var(--sunken);
}

.ask {
  padding: 6px;
  border-radius: var(--r-xl);
  background: var(--sunken);
}

.ask:focus-within {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

textarea,
textarea:focus {
  display: block;
  min-height: 112px;
  padding: 14px 16px 8px;
  outline: none;
  background: none;
  font-size: var(--fs-18);
  resize: none;
  field-sizing: content;
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
  padding: 0 6px 6px 16px;
}

.ask-actions {
  display: flex;
  align-items: center;
  gap: var(--s2);
  margin-inline-start: auto;
}

.dictation.active {
  color: var(--danger);
  background: var(--surface);
}

.status {
  padding: 0 16px 8px;
  color: var(--text-2);
}

textarea.improving {
  color: var(--muted);
}

.improved {
  display: grid;
  gap: 6px;
  justify-items: start;
  padding: 0 16px;
}

.target {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-2);
}

/* Trop étroit pour le point d'exclamation d'un champ refusé : la raison est écrite dessous */
.target input {
  width: 76px;
  padding: 0 14px;
  background: var(--surface);
  text-align: center;
}

.examples {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.example {
  min-height: 44px;
  padding: 10px 16px;
  border: 0;
  border-radius: var(--r-bubble);
  background: none;
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.example:hover {
  background: var(--hover);
}

.rest {
  display: grid;
  gap: var(--s4);
  justify-items: start;
  margin-top: var(--s4);
}

.rest > :deep(.settings),
.rest > :deep(.notice) {
  justify-self: stretch;
}
</style>

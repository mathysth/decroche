<script setup lang="ts">
/**
 * The request, written like a message. An example is picked with one click and edited; the rest is behind “More
 * settings”. You can dictate it, and have it tidied up before sending. The plan takes a few seconds: you can go look
 * elsewhere, it lets you know when it's ready.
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
const SEND_KEYS = navigator.platform.startsWith('Mac') ? '⌘ ↵' : tr('Ctrl Enter');

/** Written elsewhere (the assistant): /find?new=1&ask=…&count=25. Read once, then removed from the address. */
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
  dictating.value ? tr('Stop dictation') : tr('Dictate your request'),
);
const voiceStatus = computed(() => {
  if (dictation.value === 'starting') return tr('Turning on the microphone…');
  if (dictation.value === 'listening') return tr('Microphone on. You can speak now.');
  if (dictation.value === 'stopping') return tr('Finishing dictation…');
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
      voiceError.value = tr('Allow microphone access in your browser to dictate.');
    } else if (error === 'no-speech') {
      voiceError.value = tr('No speech detected. You can try again.');
    } else {
      voiceError.value = tr('Dictation stopped. Check your microphone and try again.');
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
    voiceError.value = tr('The microphone could not start. You can try again.');
  }
}

// On touch, the keyboard would hide the examples before they could be read
onMounted(() => !touch.value && field.value?.focus());

async function useExample(example: string): Promise<void> {
  request.prompt = example;
  improved.value = null;
  await nextTick();
  field.value?.focus();
}

/** Still before the request: on a phone, /find alone shows the list */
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
  else toast(tr('The plan’s ready'), 'ok', undefined, { label: tr('Check it'), to });
}
</script>

<template>
  <PaneHead back="/find" :back-label="tr('Back to searches')" :title="tr('New search')">
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </PaneHead>
  <div class="scroll">
    <div v-if="planning" class="flow thread">
      <p class="me">{{ planning }}</p>
      <p class="them" role="status">
        {{ tr('I’m drafting the plan, it only takes a few seconds.') }}
      </p>
      <span class="skeleton plan" aria-hidden="true"></span>
    </div>

    <form v-else class="flow thread" @submit.prevent="send">
      <p class="them">
        {{
          tr(
            'Who do you want me to find? Tell me what kind of place, where, and what matters to you.',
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
          :aria-label="tr('Your request')"
          :placeholder="examples[0]"
          @input="request.prompt = ($event.target as HTMLTextAreaElement).value"
          @keydown.enter.meta.prevent="send"
          @keydown.enter.ctrl.prevent="send"
        ></textarea>
        <div class="line">
          <label class="target">
            {{ tr('I want') }}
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
              :title="tr('AI tidies up your request. You read it before sending.')"
              @click="improve"
            >
              <Icon name="sparkles" :size="19" />
              {{ tr('Improve') }}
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
              {{ tr('Draft the plan') }}
            </button>
          </div>
        </div>
        <p v-if="improving || voiceStatus" class="status small" role="status">
          {{ improving ? tr('Tidying up your request…') : voiceStatus }}
        </p>
      </div>
      <div v-if="improved && !improving" class="improved small">
        <p v-if="missing" class="text-2" role="status">
          {{ tr('To be more precise, also add: {details}.', { details: missing }) }}
        </p>
        <button type="button" class="link" @click="restorePrompt">
          {{ tr('Go back to mine') }}
        </button>
      </div>
      <p v-if="improveError" class="notice danger" role="alert">{{ improveError }}</p>
      <p v-if="voiceError" class="notice danger" role="alert">{{ voiceError }}</p>
      <p v-if="!counted" class="text-2 small" role="alert">
        {{ tr('Ask me for 1 to {max} places.', { max: MAX_TARGET }) }}
      </p>
      <p v-if="planError" class="notice danger" role="alert">{{ planError }}</p>

      <div v-if="!dictating && !request.prompt.trim()" class="examples">
        <p class="muted small">{{ tr('For example') }}</p>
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
          {{ more ? tr('Fewer settings') : tr('More settings') }}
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

/* Too narrow for the exclamation mark of a rejected field: the reason is written underneath */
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

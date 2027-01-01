<script setup lang="ts">
/** “With AI”: what was asked, what it did, and a way to ask for more */
import { computed, nextTick, ref, watch } from 'vue';

import { AiImages, AiImagesButton, AiThinking, Icon } from '../../../../sdk/components';
import { tr, useAiImages, useMediaQuery } from '../../../../sdk/ui';

import { LIMITS } from '../../shared/app';
import { aiReady } from '../apps';
import AskedQuestions from './AskedQuestions.vue';
import { stepTexts, type Editor } from './editor';
import LiveCode from './LiveCode.vue';

const props = defineProps<{ editor: Editor }>();
const { codeFirst, turns, live, ask, stop, undoTurn } = props.editor;
/** Otherwise it takes the whole other side (PreviewSide) */
const phone = useMediaQuery('(max-width: 860px)');
const codeHere = computed(() => !!live.value?.file && (phone.value || !codeFirst.value));

const request = ref('');
const images = useAiImages();
const ready = computed(
  () => !images.preparing.value && (!!request.value.trim() || images.list.value.length > 0),
);
/** What it is doing has its own line, below what is done */
const doing = computed(() => {
  const { phase, steps = [], file } = live.value ?? {};
  if (phase === 'writing' && !file) return tr('Writing');
  return phase === 'thinking' ? undefined : stepTexts(steps.slice(-1))[0];
});
const done = computed(() =>
  stepTexts(live.value?.steps ?? []).filter((step) => step !== doing.value),
);
const list = ref<HTMLElement | null>(null);
async function send(): Promise<void> {
  if (!ready.value || live.value) return;
  const text = request.value.trim();
  request.value = '';
  await ask(text, { images: images.take() });
}
function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey || event.isComposing) return;
  event.preventDefault();
  void send();
}

/** We follow what is being written, unless the reader has scrolled up */
let following = true;
const onScroll = () => {
  const el = list.value!;
  following = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
};
watch(
  [() => turns.value.length, live],
  async () => {
    await nextTick();
    if (following && list.value) list.value.scrollTop = list.value.scrollHeight;
  },
  { deep: true, immediate: true, flush: 'post' },
);
/** Going back before an old request would also throw away the later ones: it is only offered on the last one */
const last = computed(() => turns.value.at(-1)?.id);
</script>

<template>
  <div class="chat" @dragover="images.onDragOver" @drop="images.onDrop">
    <div ref="list" class="turns" @scroll="onScroll">
      <div v-if="!turns.length && !live" class="start muted">
        <p>{{ tr('Say what you want to see or track. The module takes shape beside it.') }}</p>
        <p>
          {{ tr('Then ask for what is missing: a column, a chart, another page.') }}
        </p>
      </div>
      <article v-for="turn in turns" :key="turn.id">
        <AiImages :images="turn.images" class="shown" />
        <p v-if="turn.repair" class="muted small">
          {{ tr('An error came up, the AI is fixing it.') }}
        </p>
        <p v-else-if="turn.request" class="me">{{ turn.request }}</p>
        <AiThinking :text="turn.thinking" :working="false" />
        <ul v-if="turn.steps.length" class="list-plain steps">
          <li v-for="step in stepTexts(turn.steps)" :key="step">
            <Icon name="check" :size="15" />{{ step }}
          </li>
        </ul>
        <p v-if="turn.answer" class="answer">{{ turn.answer }}</p>
        <AskedQuestions
          v-if="turn.questions.length && turn.id === last && !live"
          :questions="turn.questions"
          @answer="ask($event)"
        />
        <p v-for="{ question } in turn.id === last && !live ? [] : turn.questions" :key="question">
          {{ question }}
        </p>
        <p v-if="turn.error" class="danger-text small">{{ turn.error }}</p>
        <p v-else-if="turn.state === 'stopped'" class="muted small">{{ tr('Stopped.') }}</p>
        <button
          v-if="turn.id === last && !live && turn.steps.some((step) => step.startsWith('write'))"
          type="button"
          class="link small"
          @click="undoTurn(turn.id)"
        >
          {{ tr('Go back to before') }}
        </button>
      </article>
      <article v-if="live" aria-live="polite">
        <AiImages :images="live.images" class="shown" />
        <p v-if="live.repair" class="muted small">
          {{ tr('An error came up, the AI is fixing it.') }}
        </p>
        <p v-else-if="live.request" class="me">{{ live.request }}</p>
        <ul v-if="done.length" class="list-plain steps">
          <li v-for="step in done" :key="step"><Icon name="check" :size="15" />{{ step }}</li>
        </ul>
        <div v-if="codeHere" class="writing"><LiveCode :editor="editor" /></div>
        <p v-if="live.text" class="answer">{{ live.text }}</p>
        <AiThinking
          working
          :text="live.thinking"
          :since="live.since"
          :doing="doing"
          :quiet="live.phase === 'writing'"
        />
        <p class="stay small">
          <Icon name="alert" :size="16" />{{ tr('Stay on this page: leaving it stops the AI.') }}
        </p>
      </article>
    </div>
    <p v-if="!aiReady" class="notice">
      <Icon name="alert" :size="18" />
      <span>
        {{ tr('You need your Claude key to ask the AI.') }}
        <RouterLink to="/settings/models" class="link">{{ tr('Add it') }}</RouterLink>
      </span>
    </p>
    <form v-else class="composer" @submit.prevent="send">
      <AiImages
        class="to-send"
        :images="images.list.value"
        removable
        @remove="images.remove($event)"
      />
      <AiImagesButton :images="images" />
      <textarea
        v-model="request"
        rows="1"
        :maxlength="LIMITS.request"
        :aria-label="tr('What you want to change')"
        :placeholder="
          turns.at(-1)?.questions.length
            ? tr('Your answer…')
            : turns.length
              ? tr('Change, add, remove…')
              : tr('I would like…')
        "
        @keydown.enter="onEnter"
        @paste="images.onPaste"
      ></textarea>
      <button
        v-if="live"
        type="button"
        class="send"
        :aria-label="tr('Stop')"
        :title="tr('Stop')"
        @click="stop"
      >
        <Icon name="stop" :size="18" />
      </button>
      <button v-else type="submit" class="send" :disabled="!ready" :aria-label="tr('Send')">
        <Icon name="arrowUp" :size="18" />
      </button>
    </form>
  </div>
</template>

<style scoped>
.chat {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.turns {
  display: grid;
  flex: 1;
  align-content: start;
  gap: var(--s6);
  padding: var(--s5);
  overflow-y: auto;
  scrollbar-width: thin;
}

.start {
  display: grid;
  gap: var(--s3);
}

article {
  display: grid;
  justify-items: start;
  gap: var(--s3);
  min-width: 0;
}

.me {
  justify-self: end;
  max-width: 88%;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.steps {
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: var(--fs-14);
}

.steps li {
  display: flex;
  align-items: center;
  gap: 7px;
}

.stay {
  display: flex;
  align-items: center;
  gap: 7px;
}

.stay svg {
  flex: none;
}

.answer {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.writing {
  display: flex;
  width: 100%;
  height: 260px;
  border-radius: var(--r);
  background: var(--sunken);
}

.notice {
  margin: 0 var(--s4) var(--s4);
}

.shown {
  justify-content: flex-end;
  justify-self: end;
}

.composer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 4px;
  margin: 0 var(--s4) var(--s4);
  padding: 5px;
  border-radius: 25px;
  background: var(--sunken);
}

.to-send {
  width: 100%;
  padding: 10px 10px 4px;
}

.composer:focus-within {
  box-shadow: 0 0 0 2px var(--text);
}

textarea,
textarea:focus {
  flex: 1;
  min-width: 0;
  height: auto;
  min-height: 40px;
  max-height: 220px;
  padding: 9px 8px 9px 4px;
  border: 0;
  outline: none;
  background: none;
  box-shadow: none;
  font-size: var(--fs-16);
  line-height: 22px;
  resize: none;
  field-sizing: content;
}
</style>

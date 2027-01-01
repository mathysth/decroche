<script setup lang="ts">
/**
 * The conversation with the assistant, full size (/assistant) or beside a page (⌘J). `client`: the one on screen, so
 * you can say “them” without naming them.
 */
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';

import { AiImages, AiImagesButton, AiThinking, Icon } from '../../../sdk/components';
import {
  copyText,
  errorMessage,
  formatMoney,
  isAdmin,
  TOUCH_QUERY,
  tr,
  trServer,
  useMediaQuery,
} from '../../../sdk/ui';

import { plainAnswer } from '../shared/answer';
import { QUESTION_MAX, type AssistantTurn } from '../shared/assistant';
import ActionCard from './ActionCard.vue';
import AnswerText from './AnswerText.vue';
import {
  answering,
  askAssistant,
  busy,
  dismissAction,
  doAction,
  images,
  openThread,
  phase,
  question,
  stopAnswer,
  threadOf,
  working,
} from './conversations';

const props = defineProps<{
  conversation: number | null;
  client?: { id: number; name: string } | null;
}>();
const emit = defineEmits<{ opened: [id: number] }>();

const router = useRouter();
const touch = useMediaQuery(TOUCH_QUERY);
const turns = computed(() => threadOf(props.conversation));
const last = computed(() => turns.value?.at(-1));
const error = ref('');
const here = computed(() => answering.value !== null && answering.value === props.conversation);

const EXAMPLES = computed(() =>
  props.client
    ? [
        tr('Where do we stand with this client?'),
        tr('Prepare my next call'),
        tr('Write a short follow-up'),
      ]
    : [
        tr('Who should I call first today, and why?'),
        tr('How are my sales going this month?'),
        tr('List the interested clients we haven’t heard from in two weeks'),
        tr('Create a client from what I paste'),
      ],
);

/* ---- Read ---- */
const scroller = useTemplateRef<HTMLElement>('scroller');
const field = useTemplateRef<HTMLTextAreaElement>('field');
/** We follow the answer, unless the reader has scrolled up */
let follows = true;
function onScroll(): void {
  const area = scroller.value;
  if (area) follows = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
}
async function toEnd(): Promise<void> {
  await nextTick();
  if (follows && scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight;
}
watch(
  () => [
    last.value?.thinking.length,
    last.value?.answer.length,
    last.value?.steps.length,
    last.value?.actions.length,
    last.value?.state,
  ],
  toEnd,
);

async function read(): Promise<void> {
  error.value = '';
  follows = true;
  try {
    if (props.conversation !== null) await openThread(props.conversation);
  } catch (failure) {
    error.value = errorMessage(failure);
  }
  void toEnd();
}
watch(() => props.conversation, read, { immediate: true });
onMounted(() => !touch.value && field.value?.focus());

/* ---- Ask --------- */
async function send(text = question.value): Promise<void> {
  const wanted = text.trim();
  if ((!wanted && !images.list.value.length) || images.preparing.value || busy.value) return;
  error.value = '';
  follows = true;
  question.value = '';
  const shown = images.take();
  try {
    await askAssistant(props.conversation, wanted, shown, props.client?.id ?? null, (id) => {
      if (id !== props.conversation) emit('opened', id);
      void toEnd();
    });
  } catch (failure) {
    question.value ||= wanted;
    images.restore(shown);
    error.value = errorMessage(failure);
  }
}
/** Enter sends, as in a messaging app; on touch, it adds a new line */
function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey || event.isComposing || touch.value) return;
  event.preventDefault();
  void send();
}
function start(example: string): void {
  // This one waits for the rest: what is about to be pasted
  if (example === tr('Create a client from what I paste')) {
    question.value = `${tr('Create a client from this:')}\n`;
    field.value?.focus();
  } else void send(example);
}

/* ---- Act ----- */
const left = (turn: AssistantTurn) =>
  turn.actions.flatMap(({ state }, index) => (state === 'proposed' ? [index] : []));
async function run(turn: AssistantTurn, index: number): Promise<void> {
  const to = await doAction(turn, index);
  if (to) await router.push(to);
}
/** All one after another, without leaving the conversation; what cannot be undone keeps its own click */
const together = (turn: AssistantTurn) =>
  left(turn).filter((index) => turn.actions[index]!.action.type !== 'do_not_contact');
async function runAll(turn: AssistantTurn): Promise<void> {
  for (const index of together(turn)) await doAction(turn, index);
}
const doing = (turn: AssistantTurn) =>
  phase.value === 'writing'
    ? tr('Writing')
    : phase.value === 'doing'
      ? turn.steps.at(-1)
      : undefined;
const isWorking = (turn: AssistantTurn) => turn.actions.some((action) => working.has(action));
</script>

<template>
  <div class="chat" @dragover="images.onDragOver" @drop="images.onDrop">
    <div ref="scroller" class="scroll" @scroll.passive="onScroll">
      <div class="flow thread">
        <div v-if="turns && !turns.length" class="empty">
          <p class="them">
            {{
              client
                ? tr(
                    'Ask me anything about {name}, or about everything else. I can also prepare an email, a note or a callback.',
                    { name: client.name },
                  )
                : tr(
                    'I can read everything in Décroche: clients, calls, emails, sales. Ask a question, or tell me what to do: I prepare it, you click.',
                  )
            }}
          </p>
          <div class="examples">
            <button
              v-for="example in EXAMPLES"
              :key="example"
              type="button"
              class="chip"
              :disabled="busy"
              @click="start(example)"
            >
              {{ example }}
            </button>
          </div>
        </div>
        <span v-else-if="!turns && !error" class="skeleton" style="width: 60%"></span>

        <section v-for="(turn, position) in turns" :key="position" class="turn">
          <AiImages :images="turn.images" class="shown" />
          <p v-if="turn.question" class="me asked">{{ turn.question }}</p>
          <AiThinking v-if="turn.state !== 'running'" :text="turn.thinking" :working="false" />
          <details v-if="turn.state !== 'running' && turn.steps.length" class="looked small">
            <summary>
              {{
                tr('{count} {count:lookup|lookups} in your data', {
                  count: turn.steps.length,
                })
              }}
            </summary>
            <ul>
              <li v-for="(label, index) in turn.steps" :key="index">{{ label }}</li>
            </ul>
          </details>
          <AnswerText
            v-if="turn.answer"
            :value="turn.answer"
            :writing="turn.state === 'running'"
            :aria-busy="turn.state === 'running'"
          />
          <AiThinking
            v-if="turn.state === 'running'"
            working
            :text="turn.thinking"
            :since="turn.createdAt"
            :doing="doing(turn)"
            :quiet="phase === 'writing'"
          />
          <p v-if="turn.state === 'running'" class="small">
            {{ tr('You can open another page. Closing this tab stops the answer.') }}
          </p>
          <div v-if="turn.actions.length" class="actions">
            <ActionCard
              v-for="(proposed, index) in turn.actions"
              :key="index"
              :proposed="proposed"
              :working="working.has(proposed)"
              :disabled="turn.state === 'running' || isWorking(turn)"
              @run="run(turn, index)"
              @dismiss="dismissAction(turn, index)"
            />
            <button
              v-if="turn.state !== 'running' && together(turn).length > 1"
              type="button"
              class="btn"
              :disabled="isWorking(turn)"
              @click="runAll(turn)"
            >
              {{ tr('Do all {count} actions', { count: together(turn).length }) }}
            </button>
          </div>
          <p v-if="turn.error" class="notice danger" role="alert">{{ trServer(turn.error) }}</p>
          <p v-else-if="turn.state === 'stopped'" class="muted small">
            {{ tr('Answer stopped') }}
          </p>
          <footer v-if="turn.state !== 'running' && turn.answer" class="muted xsmall">
            <button
              type="button"
              class="btn ghost icon sm"
              :aria-label="tr('Copy the answer')"
              :title="tr('Copy the answer')"
              @click="copyText(plainAnswer(turn.answer), tr('Answer copied'))"
            >
              <Icon name="copy" :size="16" />
            </button>
            <span v-if="isAdmin && turn.costUsd" :title="tr('Taken from this month’s AI budget')">{{
              formatMoney(turn.costUsd)
            }}</span>
          </footer>
        </section>
        <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
      </div>
    </div>

    <form class="ask" @submit.prevent="send()">
      <AiImages
        class="to-send"
        :images="images.list.value"
        removable
        @remove="images.remove($event)"
      />
      <AiImagesButton :images="images" />
      <textarea
        ref="field"
        v-model="question"
        rows="1"
        :maxlength="QUESTION_MAX"
        :aria-label="tr('Your question for the assistant')"
        :placeholder="client ? tr('Ask, or say what to do…') : tr('Ask me something…')"
        @keydown.enter="onEnter"
        @paste="images.onPaste"
      ></textarea>
      <button
        v-if="here"
        type="button"
        class="send"
        :aria-label="tr('Stop the answer')"
        :title="tr('Stop the answer')"
        @click="stopAnswer"
      >
        <Icon name="stop" :size="18" />
      </button>
      <button
        v-else
        type="submit"
        class="send"
        :disabled="
          (!question.trim() && !images.list.value.length) || images.preparing.value || busy
        "
        :aria-label="tr('Send my question')"
        :title="tr('Send my question')"
      >
        <Icon name="arrowUp" :size="20" />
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
  container-type: inline-size;
}

.thread,
.turn,
.empty {
  display: grid;
  gap: var(--s4);
}

.thread {
  gap: var(--s8);
}

/* A grid column widens with a table: it keeps the room it has */
.thread,
.turn {
  grid-template-columns: minmax(0, 1fr);
}

.examples {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

.examples .chip {
  padding-block: 7px;
  text-align: left;
  white-space: normal;
}

.asked {
  white-space: pre-line;
}

.shown {
  justify-content: flex-end;
}

.looked {
  color: var(--muted);
}

.looked summary {
  width: fit-content;
  cursor: pointer;
}

.looked ul {
  margin: 6px 0 0;
  padding-left: 18px;
}

.actions {
  display: grid;
  gap: var(--s3);
  justify-items: stretch;
}

.actions > .btn {
  justify-self: start;
}

footer {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: -8px 0 0 -8px;
}

.ask {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 4px;
  width: calc(100% - 32px);
  max-width: 748px;
  margin: 0 auto 16px;
  padding: 6px;
  border-radius: var(--r-xl);
  background: var(--sunken);
}

.to-send {
  width: 100%;
  padding: 8px 8px 4px;
}

.ask:focus-within {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

textarea,
textarea:focus {
  flex: 1;
  min-width: 0;
  height: auto;
  min-height: 40px;
  max-height: 220px;
  padding: 9px 8px 9px 4px;
  outline: none;
  background: none;
  font-size: var(--fs-16);
  line-height: 22px;
  resize: none;
  field-sizing: content;
}

@container (max-width: 560px) {
  .flow {
    padding: 20px 18px 24px;
  }
}
</style>

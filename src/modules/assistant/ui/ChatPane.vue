<script setup lang="ts">
/**
 * La conversation avec l'assistant, en grand (/assistant) ou à côté d'une page (⌘J). `client` : celui qui est à l'écran,
 * pour pouvoir dire « lui » sans le nommer.
 */
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Icon, Spinner } from '../../../sdk/components';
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
  openThread,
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
        tr('Où en est-on avec ce client ?'),
        tr('Prépare mon prochain appel'),
        tr('Écris une relance courte'),
      ]
    : [
        tr('Qui dois-je appeler en premier aujourd’hui, et pourquoi ?'),
        tr('Où en sont mes ventes ce mois-ci ?'),
        tr('Fais-moi la liste des clients intéressés sans nouvelles depuis deux semaines'),
        tr('Crée une fiche avec ce que je te colle'),
      ],
);

/* ---- Lire ---- */
const scroller = useTemplateRef<HTMLElement>('scroller');
const field = useTemplateRef<HTMLTextAreaElement>('field');
/** On suit la réponse, sauf si on est remonté lire plus haut */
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

/* ---- Demander ---- */
async function send(text = question.value): Promise<void> {
  const wanted = text.trim();
  if (!wanted || busy.value) return;
  error.value = '';
  follows = true;
  question.value = '';
  try {
    await askAssistant(props.conversation, wanted, props.client?.id ?? null, (id) => {
      if (id !== props.conversation) emit('opened', id);
      void toEnd();
    });
  } catch (failure) {
    question.value ||= wanted;
    error.value = errorMessage(failure);
  }
}
/** Entrée envoie, comme dans une messagerie ; au doigt, elle va à la ligne */
function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey || event.isComposing || touch.value) return;
  event.preventDefault();
  void send();
}
function start(example: string): void {
  // Celui-ci attend la suite : ce qu'on va coller
  if (example === tr('Crée une fiche avec ce que je te colle')) {
    question.value = `${tr('Crée une fiche avec ça :')}\n`;
    field.value?.focus();
  } else void send(example);
}

/* ---- Agir ---- */
const left = (turn: AssistantTurn) =>
  turn.actions.flatMap(({ state }, index) => (state === 'proposed' ? [index] : []));
async function run(turn: AssistantTurn, index: number): Promise<void> {
  const to = await doAction(turn, index);
  if (to) await router.push(to);
}
/** Toutes à la suite, sans quitter la conversation ; ce qui ne se rattrape pas garde son propre clic */
const together = (turn: AssistantTurn) =>
  left(turn).filter((index) => turn.actions[index]!.action.type !== 'do_not_contact');
async function runAll(turn: AssistantTurn): Promise<void> {
  for (const index of together(turn)) await doAction(turn, index);
}
const isWorking = (turn: AssistantTurn) => turn.actions.some((action) => working.has(action));
</script>

<template>
  <div class="chat">
    <div ref="scroller" class="scroll" @scroll.passive="onScroll">
      <div class="flow thread">
        <div v-if="turns && !turns.length" class="empty">
          <p class="them">
            {{
              client
                ? tr(
                    'Demande-moi ce que tu veux sur {name}, ou sur tout le reste. Je peux aussi préparer un e-mail, une note, un rappel.',
                    { name: client.name },
                  )
                : tr(
                    'Je lis tout ce qu’il y a dans Décroche : clients, appels, e-mails, ventes. Pose ta question, ou dis-moi quoi faire : je prépare, tu cliques.',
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
          <p class="me asked">{{ turn.question }}</p>
          <p v-if="turn.state === 'running' && !turn.answer" class="step muted" role="status">
            <Spinner :size="15" />{{ turn.steps.at(-1) ?? tr('Je regarde…') }}
          </p>
          <details v-else-if="turn.steps.length" class="looked small">
            <summary>
              {{
                tr('{count} {count:lecture|lectures} dans tes données', {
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
              {{ tr('Faire les {count} actions', { count: together(turn).length }) }}
            </button>
          </div>
          <p v-if="turn.error" class="notice danger" role="alert">{{ trServer(turn.error) }}</p>
          <p v-else-if="turn.state === 'stopped'" class="muted small">
            {{ tr('Réponse arrêtée') }}
          </p>
          <footer v-if="turn.state !== 'running' && turn.answer" class="muted xsmall">
            <button
              type="button"
              class="btn ghost icon sm"
              :aria-label="tr('Copier la réponse')"
              :title="tr('Copier la réponse')"
              @click="copyText(plainAnswer(turn.answer), tr('Réponse copiée'))"
            >
              <Icon name="copy" :size="16" />
            </button>
            <span v-if="isAdmin && turn.costUsd" :title="tr('Pris sur le budget IA du mois')">{{
              formatMoney(turn.costUsd)
            }}</span>
          </footer>
        </section>
        <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
      </div>
    </div>

    <form class="ask" @submit.prevent="send()">
      <textarea
        ref="field"
        v-model="question"
        rows="1"
        :maxlength="QUESTION_MAX"
        :aria-label="tr('Ta question à l’assistant')"
        :placeholder="client ? tr('Demande, ou dis quoi faire…') : tr('Demande-moi quelque chose…')"
        @keydown.enter="onEnter"
      ></textarea>
      <button
        v-if="here"
        type="button"
        class="send"
        :aria-label="tr('Arrêter la réponse')"
        :title="tr('Arrêter la réponse')"
        @click="stopAnswer"
      >
        <Icon name="stop" :size="18" />
      </button>
      <button
        v-else
        type="submit"
        class="send"
        :disabled="!question.trim() || busy"
        :aria-label="tr('Envoyer ma question')"
        :title="tr('Envoyer ma question')"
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

/* Une colonne de grille s'élargit avec un tableau : elle garde la place qu'elle a */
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

.step {
  display: flex;
  align-items: center;
  gap: var(--s2);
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
  align-items: flex-end;
  gap: var(--s2);
  width: calc(100% - 32px);
  max-width: 748px;
  margin: 0 auto 16px;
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
  flex: 1;
  height: auto;
  min-height: 40px;
  max-height: 220px;
  padding: 9px 12px;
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

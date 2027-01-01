<script setup lang="ts">
/** « Avec l'IA » : ce qu'on a demandé, ce qu'elle a fait, et de quoi demander la suite */
import { computed, nextTick, ref, watch } from 'vue';

import { Icon, Spinner } from '../../../../sdk/components';
import { tr, useMediaQuery } from '../../../../sdk/ui';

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
const list = ref<HTMLElement | null>(null);
async function send(): Promise<void> {
  const text = request.value.trim();
  if (!text || live.value) return;
  request.value = '';
  await ask(text);
}
function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey || event.isComposing) return;
  event.preventDefault();
  void send();
}

/** On suit ce qui s'écrit, sauf si on est remonté lire */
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
/** Revenir avant une demande ancienne jetterait aussi les suivantes : on ne le propose que sur la dernière */
const last = computed(() => turns.value.at(-1)?.id);
</script>

<template>
  <div class="chat">
    <div ref="list" class="turns" @scroll="onScroll">
      <div v-if="!turns.length && !live" class="start muted">
        <p>{{ tr('Dis ce que tu veux voir ou suivre. Le module se construit à côté.') }}</p>
        <p>
          {{ tr('Ensuite, demande ce qui manque : une colonne, un graphique, une autre page.') }}
        </p>
      </div>
      <article v-for="turn in turns" :key="turn.id">
        <p v-if="!turn.repair" class="me">{{ turn.request }}</p>
        <p v-else class="muted small">{{ tr('Une erreur est apparue, l’IA la corrige.') }}</p>
        <ul v-if="turn.steps.length" class="list-plain steps">
          <li v-for="step in stepTexts(turn.steps)" :key="step">
            <Icon name="check" :size="15" />{{ step }}
          </li>
        </ul>
        <p v-if="turn.answer" class="answer">{{ turn.answer }}</p>
        <AskedQuestions
          v-if="turn.questions.length && turn.id === last && !live"
          :questions="turn.questions"
          @answer="ask"
        />
        <p v-for="{ question } in turn.id === last && !live ? [] : turn.questions" :key="question">
          {{ question }}
        </p>
        <p v-if="turn.error" class="danger-text small">{{ turn.error }}</p>
        <p v-else-if="turn.state === 'stopped'" class="muted small">{{ tr('Arrêté.') }}</p>
        <button
          v-if="turn.id === last && !live && turn.steps.some((step) => step.startsWith('write'))"
          type="button"
          class="link small"
          @click="undoTurn(turn.id)"
        >
          {{ tr('Revenir à avant') }}
        </button>
      </article>
      <article v-if="live" aria-live="polite">
        <p v-if="!live.repair" class="me">{{ live.request }}</p>
        <p v-else class="muted small">{{ tr('Une erreur est apparue, l’IA la corrige.') }}</p>
        <ul class="list-plain steps">
          <li v-for="(step, index) in stepTexts(live.steps)" :key="step">
            <Spinner v-if="index === stepTexts(live.steps).length - 1 && !live.text" :size="15" />
            <Icon v-else name="check" :size="15" />{{ step }}
          </li>
          <li v-if="!live.steps.length && !live.text">
            <Spinner :size="15" />{{ tr('Réfléchit') }}
          </li>
        </ul>
        <div v-if="codeHere" class="writing"><LiveCode :editor="editor" /></div>
        <p v-if="live.text" class="answer">{{ live.text }}</p>
      </article>
    </div>
    <p v-if="!aiReady" class="notice">
      <Icon name="alert" :size="18" />
      <span>
        {{ tr('Il faut ta clé de Claude pour demander à l’IA.') }}
        <RouterLink to="/settings/models" class="link">{{ tr('L’ajouter') }}</RouterLink>
      </span>
    </p>
    <form v-else class="composer" @submit.prevent="send">
      <textarea
        v-model="request"
        rows="1"
        :maxlength="LIMITS.request"
        :aria-label="tr('Ce que tu veux changer')"
        :placeholder="
          turns.at(-1)?.questions.length
            ? tr('Ta réponse…')
            : turns.length
              ? tr('Change, ajoute, enlève…')
              : tr('Je voudrais…')
        "
        @keydown.enter="onEnter"
      ></textarea>
      <button
        v-if="live"
        type="button"
        class="send"
        :aria-label="tr('Arrêter')"
        :title="tr('Arrêter')"
        @click="stop"
      >
        <Icon name="stop" :size="18" />
      </button>
      <button
        v-else
        type="submit"
        class="send"
        :disabled="!request.trim()"
        :aria-label="tr('Envoyer')"
      >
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

.composer {
  display: flex;
  flex: none;
  align-items: flex-end;
  gap: 4px;
  margin: 0 var(--s4) var(--s4);
  padding: 5px;
  border-radius: 25px;
  background: var(--sunken);
}

.composer:focus-within {
  box-shadow: 0 0 0 2px var(--text);
}

textarea,
textarea:focus {
  flex: 1;
  height: auto;
  min-height: 40px;
  max-height: 220px;
  padding: 9px 12px;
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

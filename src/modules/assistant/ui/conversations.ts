/**
 * Les conversations avec l'assistant. Elles vivent ici et non dans la page : on peut aller voir un client pendant qu'il
 * répond, et la même conversation s'ouvre en grand ou à côté d'une fiche.
 */
import { computed, reactive, ref, shallowRef } from 'vue';

import {
  api,
  ApiError,
  currentLocale,
  errorMessage,
  kept,
  streamEvents,
  tr,
} from '../../../sdk/ui';

import type {
  AssistantConversation,
  AssistantConversationDetail,
  AssistantEvent,
  AssistantTurn,
  ProposedAction,
} from '../shared/assistant';
import { runAction } from './actions';

export const conversations = ref<AssistantConversation[]>([]);
export const conversationsLoaded = ref(false);
export const conversationsError = ref('');
export async function loadConversations(): Promise<void> {
  try {
    conversations.value = await api.get<AssistantConversation[]>(
      '/modules/assistant/conversations',
    );
    conversationsError.value = '';
  } catch (error) {
    conversationsError.value = errorMessage(error);
  } finally {
    conversationsLoaded.value = true;
  }
}

/** Échanges déjà lus, par conversation */
const threads = reactive(new Map<number, AssistantTurn[]>());
export const threadOf = (id: number | null): AssistantTurn[] | undefined =>
  id === null ? [] : threads.get(id);

export async function openThread(id: number): Promise<void> {
  if (answering.value === id) return;
  const { turns } = await api.get<AssistantConversationDetail>(
    `/modules/assistant/conversations/${id}`,
  );
  threads.set(id, turns);
}

/** Question commencée, gardée d'une page à l'autre */
export const question = kept('assistant', (value) => (typeof value === 'string' ? value : ''));
/** La conversation ouverte à côté des pages (⌘J) */
export const besideId = ref<number | null>(null);

/* ---- Poser une question --------------------------------------------------------------------------------------------- */
/** Conversation où il est en train de répondre ; une seule à la fois */
export const answering = ref<number | null>(null);
const starting = ref(false);
export const busy = computed(() => starting.value || answering.value !== null);
const current = shallowRef<AbortController | null>(null);
export const stopAnswer = (): void => current.value?.abort();

const blank = (text: string): AssistantTurn => ({
  // Pas encore de numéro : le serveur le donne en commençant
  id: 0,
  question: text,
  answer: '',
  steps: [],
  actions: [],
  state: 'running',
  error: null,
  costUsd: 0,
  createdAt: new Date().toISOString(),
});

/** `onStart` reçoit le numéro de la conversation, nouvelle ou non. Lève une erreur si elle n'a pas pu commencer. */
export async function askAssistant(
  conversationId: number | null,
  text: string,
  leadId: number | null,
  onStart: (id: number) => void,
): Promise<void> {
  if (busy.value) return;
  starting.value = true;
  let id = conversationId;
  try {
    if (id === null) {
      const created = await api.post<AssistantConversation>('/modules/assistant/conversations', {
        question: text,
      });
      id = created.id;
      threads.set(id, []);
    } else if (!threads.has(id)) await openThread(id);
  } finally {
    starting.value = false;
  }
  const thread = threads.get(id)!;
  thread.push(blank(text));
  // Relu dans la liste : c'est cette version-là que Vue suit
  const turn = thread.at(-1)!;
  answering.value = id;
  onStart(id);
  const stop = new AbortController();
  current.value = stop;
  try {
    await streamEvents<AssistantEvent>(
      `/modules/assistant/conversations/${id}/ask`,
      {
        question: text,
        leadId,
        language: currentLocale(),
        // Le fuseau de l'appareil, pas un format d'affichage

        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      (event) => {
        if (event.type === 'start') turn.id = event.turnId;
        else if (event.type === 'text') turn.answer += event.text;
        else if (event.type === 'step') turn.steps.push(event.label);
        else if (event.type === 'actions') turn.actions = event.actions;
        else Object.assign(turn, event.turn);
      },
      stop.signal,
    );
    if (turn.state === 'running') {
      turn.state = 'failed';
      turn.error = tr('La réponse s’est coupée. Repose ta question.');
    }
  } catch (error) {
    if (stop.signal.aborted) turn.state = 'stopped';
    else {
      turn.state = 'failed';
      turn.error = errorMessage(error);
      // Refusée avant de commencer : la question n'est gardée nulle part, on la rend
      if (!turn.id && error instanceof ApiError) {
        thread.pop();
        throw error;
      }
    }
  } finally {
    answering.value = null;
    current.value = null;
    void loadConversations();
  }
}

export async function removeConversation(id: number): Promise<void> {
  conversations.value = await api.delete<AssistantConversation[]>(
    `/modules/assistant/conversations/${id}`,
  );
  threads.delete(id);
  if (besideId.value === id) besideId.value = null;
}

/* ---- Ce qu'il propose de faire -------------------------------------------------------------------------------------- */
async function settle(turn: AssistantTurn, index: number, result: Omit<ProposedAction, 'action'>) {
  Object.assign(turn.actions[index]!, { outcome: undefined, to: undefined }, result);
  // L'action est faite : ne pas pouvoir le noter ne doit pas la faire passer pour ratée
  await api
    .patch(`/modules/assistant/turns/${turn.id}/actions/${index}`, result)
    .catch(() => undefined);
}

export const working = reactive(new Set<ProposedAction>());

/** Fait l'action ; rend l'adresse à ouvrir quand la suite se passe ailleurs */
export async function doAction(turn: AssistantTurn, index: number): Promise<string | null> {
  const proposed = turn.actions[index]!;
  if (working.has(proposed) || proposed.state === 'done') return null;
  working.add(proposed);
  try {
    const { outcome, to, leave } = await runAction(proposed.action);
    await settle(turn, index, { state: 'done', outcome, to });
    return leave && to ? to : null;
  } catch (error) {
    await settle(turn, index, { state: 'failed', outcome: errorMessage(error) });
    return null;
  } finally {
    working.delete(proposed);
  }
}
export const dismissAction = (turn: AssistantTurn, index: number): Promise<void> =>
  settle(turn, index, { state: 'dismissed' });

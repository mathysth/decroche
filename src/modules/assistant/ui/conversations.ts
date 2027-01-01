/**
 * Conversations with the assistant. They live here and not in the page: you can go and look at a client while it
 * answers, and the same conversation opens full size or beside a record.
 */
import { computed, reactive, ref, shallowRef } from 'vue';

import {
  api,
  ApiError,
  currentLocale,
  errorMessage,
  holdTab,
  kept,
  sentImages,
  streamEvents,
  tr,
  useAiImages,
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

/** Exchanges already read, per conversation */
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

/** Question being typed, kept from one page to another */
export const question = kept('assistant', (value) => (typeof value === 'string' ? value : ''));
/** Images to show with it */
export const images = useAiImages();
/** The conversation open beside the pages (⌘J) */
export const besideId = ref<number | null>(null);

/* ---- Ask a question ------------------------------------------------------------------------------------------------- */
/** Conversation it is currently answering; only one at a time */
export const answering = ref<number | null>(null);
const starting = ref(false);
export const busy = computed(() => starting.value || answering.value !== null);
/** `doing`: its last step */
export const phase = ref<'thinking' | 'doing' | 'writing'>('thinking');
// The answer goes on from page to page, and stops with the tab
holdTab(() => busy.value);
const current = shallowRef<AbortController | null>(null);
export const stopAnswer = (): void => current.value?.abort();

const blank = (text: string, shown: string[]): AssistantTurn => ({
  // No number yet: the server gives it when starting
  id: 0,
  question: text,
  images: shown,
  thinking: '',
  answer: '',
  steps: [],
  actions: [],
  state: 'running',
  error: null,
  costUsd: 0,
  createdAt: new Date().toISOString(),
});

/** `onStart` receives the conversation's number, new or not. Throws an error if it could not start. */
export async function askAssistant(
  conversationId: number | null,
  text: string,
  shown: string[],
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
  thread.push(blank(text, shown));
  // Read back from the list: that is the version Vue tracks
  const turn = thread.at(-1)!;
  answering.value = id;
  phase.value = 'thinking';
  onStart(id);
  const stop = new AbortController();
  current.value = stop;
  try {
    await streamEvents<AssistantEvent>(
      `/modules/assistant/conversations/${id}/ask`,
      {
        question: text,
        images: sentImages(shown),
        leadId,
        language: currentLocale(),
        // The device's time zone, not a display format

        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      (event) => {
        if (event.type === 'start') turn.id = event.turnId;
        else if (event.type === 'thinking') {
          phase.value = 'thinking';
          turn.thinking += event.text;
        } else if (event.type === 'text') {
          phase.value = 'writing';
          turn.answer += event.text;
        } else if (event.type === 'step') {
          phase.value = 'doing';
          turn.steps.push(event.label);
        } else if (event.type === 'actions') turn.actions = event.actions;
        else Object.assign(turn, event.turn);
      },
      stop.signal,
    );
    if (turn.state === 'running') {
      turn.state = 'failed';
      turn.error = tr('The answer was cut off. Ask again.');
    }
  } catch (error) {
    if (stop.signal.aborted) turn.state = 'stopped';
    else {
      turn.state = 'failed';
      turn.error = errorMessage(error);
      // Refused before starting: the question is kept nowhere, we give it back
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

/* ---- What it proposes to do ----------------------------------------------------------------------------------------- */
async function settle(turn: AssistantTurn, index: number, result: Omit<ProposedAction, 'action'>) {
  Object.assign(turn.actions[index]!, { outcome: undefined, to: undefined }, result);
  // The action is done: failing to record that must not make it look like it failed
  await api
    .patch(`/modules/assistant/turns/${turn.id}/actions/${index}`, result)
    .catch(() => undefined);
}

export const working = reactive(new Set<ProposedAction>());

/** Performs the action; returns the address to open when the rest happens elsewhere */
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

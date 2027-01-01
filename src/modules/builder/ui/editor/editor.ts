/**
 * Le module ouvert dans l'éditeur : son brouillon, ce qu'on y tape, et ce que l'IA écrit. Une écriture à la fois ; ce qui
 * est tapé entre-temps part juste après.
 */
import { computed, onScopeDispose, ref, shallowRef } from 'vue';

import {
  api,
  ApiError,
  currentLocale,
  errorMessage,
  loadEnabledModules,
  streamEvents,
  toast,
  tr,
} from '../../../../sdk/ui';

import type { AppDraft, AppFiles, AppTurn, BuildEvent } from '../../shared/app';
import { API } from '../apps';

const SAVE_AFTER = 700;

export function useEditor(id: string) {
  const path = `${API}/apps/${id}`;
  const draft = shallowRef<AppDraft | null>(null);
  const turns = ref<AppTurn[]>([]);
  const error = ref('');
  /** Ce qui est à l'écran ; le brouillon du serveur suit de peu */
  const files = shallowRef<AppFiles>({});
  const saving = ref(false);
  /** Tapé, pas encore envoyé */
  const pending = ref(false);

  function take(next: AppDraft, keepTyped = false): void {
    draft.value = next;
    if (!keepTyped) files.value = next.files;
  }
  async function load(): Promise<void> {
    error.value = '';
    try {
      const found = await api.get<{ draft: AppDraft; turns: AppTurn[] }>(path);
      turns.value = found.turns;
      take(found.draft);
    } catch (failure) {
      error.value = errorMessage(failure);
    }
  }

  /* ---- Écrire soi-même ---- */
  let timer = 0;
  let writing: Promise<void> | null = null;
  function change(next: AppFiles): void {
    files.value = next;
    pending.value = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), SAVE_AFTER);
  }
  /** Tout ce qui est tapé est sur le serveur ; lance une erreur sinon */
  async function flush(): Promise<void> {
    window.clearTimeout(timer);
    if (writing) await writing;
    if (!pending.value || !draft.value) return;
    pending.value = false;
    saving.value = true;
    const sent = files.value;
    writing = api
      .put<AppDraft>(`${path}/files`, { files: sent, revision: draft.value.revision })
      .then((next) => take(next, files.value !== sent))
      .catch(async (failure: unknown) => {
        toast(errorMessage(failure), 'danger');
        // Quelqu'un d'autre a écrit : on repart de sa version. Réseau coupé : on garde ce qui est tapé.
        if (failure instanceof ApiError && failure.status === 409) await load();
        else pending.value = true;
      })
      .finally(() => {
        writing = null;
        saving.value = false;
      });
    await writing;
  }
  onScopeDispose(() => void flush());

  /** Une demande qui rend le nouveau brouillon */
  async function send(run: (revision: number) => Promise<AppDraft>): Promise<boolean> {
    try {
      await flush();
      take(await run(draft.value!.revision));
      return true;
    } catch (failure) {
      toast(errorMessage(failure), 'danger');
      return false;
    }
  }

  /* ---- L'IA ---- */
  /** La demande en cours : ce qu'elle a déjà dit et fait */
  const live = ref<{
    request: string;
    repair: boolean;
    text: string;
    steps: string[];
    /** The file being written, and how far its new text goes */
    file: { path: string; at: number } | null;
  } | null>(null);
  /** The AI waits to know what the page looks like: PreviewSide answers */
  const checking = ref<string | null>(null);
  const pageSeen = ref(false);
  /** Until the AI has made a first page there is nothing worth watching: its code takes the place of the preview */
  const codeFirst = computed(
    () =>
      !draft.value?.code ||
      (!pageSeen.value &&
        !turns.value.some(({ steps }) => steps.some((step) => step.startsWith('write')))),
  );
  function seen(problem: string | null, page: string | null): void {
    const check = checking.value;
    checking.value = null;
    pageSeen.value ||= page !== null;
    // Without an answer the AI goes on by itself after a while
    if (check !== null) void api.post(`${path}/seen`, { check, problem, page }).catch(() => {});
  }

  /* The code comes in much faster than a screen needs: it is drawn once per frame */
  let typing: { path: string; before: string; text: string; after: string } | null = null;
  let frame = 0;
  function drawCode(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!typing || !live.value) return;
    const { path: name, before, text, after } = typing;
    files.value = { ...files.value, [name]: before + text + after };
    live.value.file = { path: name, at: before.length + text.length };
  }
  function startFile({ path: name, from, to }: Extract<BuildEvent, { type: 'file' }>): void {
    drawCode();
    const whole = files.value[name] ?? '';
    typing = {
      path: name,
      before: whole.slice(0, from),
      text: '',
      after: to === null ? '' : whole.slice(to),
    };
  }
  function addCode(text: string): void {
    if (!typing) return;
    typing.text += text;
    frame ||= requestAnimationFrame(drawCode);
  }
  function stopFile(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    typing = null;
    if (live.value) live.value.file = null;
  }
  let stopper: AbortController | null = null;
  async function ask(request: string, repair = false): Promise<void> {
    if (live.value) return;
    await flush();
    live.value = { request, repair, text: '', steps: [], file: null };
    stopper = new AbortController();
    let ended = false;
    try {
      await streamEvents<BuildEvent>(
        `${path}/ask`,
        { request, repair, language: currentLocale() },
        (event) => {
          if (event.type === 'text') live.value!.text += event.text;
          else if (event.type === 'step') live.value!.steps.push(event.label);
          else if (event.type === 'file') startFile(event);
          else if (event.type === 'code') addCode(event.text);
          else if (event.type === 'draft') {
            stopFile();
            take(event.draft);
            checking.value = event.check ?? null;
          } else if (event.type === 'end') {
            ended = true;
            stopFile();
            take(event.draft);
            turns.value = [...turns.value, event.turn];
          }
        },
        stopper.signal,
      );
    } catch (failure) {
      if (!stopper.signal.aborted) toast(errorMessage(failure), 'danger');
    }
    stopFile();
    checking.value = null;
    // Arrêtée ou coupée : ce qui est écrit est déjà sur le serveur, le temps qu'elle finisse
    if (!ended) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await load();
    }
    live.value = null;
  }
  const stop = () => stopper?.abort();
  onScopeDispose(stop);

  const undoTurn = (turn: number) =>
    send((revision) => api.post<AppDraft>(`${path}/turns/${turn}/undo`, { revision }));
  const restore = (version: number) =>
    send((revision) => api.post<AppDraft>(`${path}/versions/${version}/restore`, { revision }));
  const original = () => send((revision) => api.post<AppDraft>(`${path}/original`, { revision }));
  const grant = () => send(() => api.post<AppDraft>(`${path}/grant`));
  const saveSecret = (name: string, value: string) =>
    send(() => api.put<AppDraft>(`${path}/secrets/${name}`, { value }));
  async function publish(accept: boolean, note = ''): Promise<boolean> {
    const done = await send((revision) =>
      api.post<AppDraft>(`${path}/publish`, { revision, note, accept }),
    );
    // Il entre dans le menu tout de suite
    if (done) await loadEnabledModules();
    return done;
  }

  void load();
  return {
    id,
    path,
    draft,
    turns,
    files,
    error,
    load,
    change,
    flush,
    /** « Enregistré », ou pas encore */
    dirty: computed(() => pending.value || saving.value),
    live,
    codeFirst,
    checking,
    seen,
    ask,
    stop,
    undoTurn,
    restore,
    original,
    grant,
    saveSecret,
    publish,
    address: path,
  };
}
export type Editor = ReturnType<typeof useEditor>;

/** Ce que fait l'IA, en mots : « write:pages/Main.vue » ne parle à personne */
export function stepText(step: string): string {
  const [kind = '', detail = ''] = step.split(/:(.*)/s);
  if (kind === 'write') {
    if (detail === 'module.json') return tr('Prépare le module');
    if (/^server\./.test(detail)) return tr('Écrit ce qui tourne tout seul');
    return detail.endsWith('.vue')
      ? tr('Dessine {file}', { file: detail.split('/').at(-1)!.replace('.vue', '') })
      : tr('Écrit {file}', { file: detail.split('/').at(-1)! });
  }
  if (kind === 'read') return tr('Regarde tes données');
  return kind === 'check' ? tr('Vérifie que tout marche') : step;
}
/** Le dernier de chaque sorte, sans se répéter */
export const stepTexts = (steps: readonly string[]): string[] => [...new Set(steps.map(stepText))];

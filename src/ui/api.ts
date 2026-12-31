/** Appels au serveur local ; l'en-tête X-Decroche protège les routes qui modifient (src/server/app.ts) */
import { tr, trServer } from '../shared/i18n';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** undefined : pas du JSON (page d'erreur du serveur web pendant un redémarrage, par exemple) */
function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Réseau coupé ou serveur arrêté : le navigateur n'a qu'un message technique en anglais */
async function send(
  path: string,
  init: RequestInit,
): Promise<{ response: Response; text: string }> {
  try {
    const response = await fetch(`/api${path}`, init);
    return { response, text: await response.text() };
  } catch {
    throw new ApiError(tr('Le serveur ne répond pas. Réessaie dans un instant.'), 0);
  }
}

async function request<T>(method: string, path: string, body?: unknown, raw?: Blob): Promise<T> {
  const headers: Record<string, string> = { 'x-decroche': '1' };
  let payload: BodyInit | undefined;
  if (raw) {
    headers['content-type'] = 'application/octet-stream';
    payload = raw;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const { response, text } = await send(path, { method, headers, body: payload });
  const data = parseJson(text);
  if (response.ok && data === undefined)
    throw new ApiError(tr('Réponse illisible du serveur.'), 502);
  // Session expirée ou fermée : la page se recharge et affiche la connexion
  if (response.status === 401 && !path.startsWith('/auth/')) window.location.reload();
  if (!response.ok) throw new ApiError(messageOf(data, response.status), response.status);
  return data as T;
}

function messageOf(data: unknown, status: number): string {
  return data && typeof data === 'object' && 'message' in data
    ? trServer(String((data as { message: unknown }).message))
    : tr('Erreur {status}', { status });
}

/** Réponse envoyée au fil de l'écriture (l'assistant) : `onEvent` reçoit chaque morceau dès qu'il arrive */
export async function streamEvents<T>(
  path: string,
  body: unknown,
  onEvent: (event: T) => void,
  signal: AbortSignal,
): Promise<void> {
  const unreachable = () =>
    new ApiError(tr('Le serveur ne répond pas. Réessaie dans un instant.'), 0);
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'x-decroche': '1', 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }).catch(() => {
    throw unreachable();
  });
  if (response.status === 401) window.location.reload();
  if (!response.ok || !response.body)
    throw new ApiError(
      messageOf(parseJson(await response.text()), response.status),
      response.status,
    );
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let waiting = '';
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw unreachable();
    });
    if (done) return;
    waiting += value;
    const events = waiting.split('\n\n');
    waiting = events.pop()!;
    for (const event of events)
      if (event.startsWith('data: ')) onEvent(JSON.parse(event.slice(6)) as T);
  }
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, file: Blob) => request<T>('POST', path, undefined, file),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

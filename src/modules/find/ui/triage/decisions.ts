/**
 * Garder ou écarter, tout de suite à l'écran. Un lieu gardé devient un client et son site est lu dans la foulée :
 * le serveur ne sait pas revenir en arrière. La dernière décision attend donc quelques secondes avant de partir, le temps
 * d'annuler ou de dire pourquoi. Elle part aussi à la décision suivante, et dès qu'on quitte la recherche ou l'onglet.
 */
import { onScopeDispose, ref, shallowReactive } from 'vue';

import {
  api,
  capitalize,
  errorMessage,
  leads,
  loadLeads,
  refreshSummary,
  toast,
  tr,
  trServer,
} from '../../../../sdk/ui';

import type { DiscoveryAcceptReport, DiscoveryItem, RejectReasonInput } from '../../shared/types';
import { knownAs } from './known';

/** Écarter attend plus longtemps : la raison part alors avec la décision, en une seule fois */
const HOLD_MS = { accepted: 8000, rejected: 20_000 };
const NO_REASON: RejectReasonInput = { code: null, note: null };

export interface Decision {
  kind: 'accepted' | 'rejected';
  /** Tels qu'ils étaient avant */
  items: DiscoveryItem[];
  reason: RejectReasonInput;
  /** `waiting` : rien n'est parti ; `done` : le serveur a répondu */
  state: 'waiting' | 'sent' | 'done' | 'failed';
  /** Le client créé, quand un seul lieu a été gardé */
  leadId: number | null;
  /** Remet l'écran comme avant elle */
  takeBack: () => void;
}
type Change = Partial<Pick<DiscoveryItem, 'status' | 'leadId' | 'rejectReason'>>;

/** Envoi d'une décision : adresse et contenu, les mêmes à la fermeture de l'onglet */
const requestOf = ({ kind, items, reason }: Decision) => {
  const ids = items.map(({ id }) => id);
  return kind === 'accepted'
    ? { path: '/modules/find/items/accept', body: { ids } }
    : { path: '/modules/find/items/status', body: { ids, status: 'rejected', reason } };
};

/** Un lieu que le serveur n'a pas voulu garder : déjà client, ou à ne plus contacter */
function explainSkipped(item: DiscoveryItem, reason: string): void {
  const { text, clientId } = knownAs(item, leads.value) ?? {
    text: capitalize(trServer(reason)),
    clientId: null,
  };
  toast(
    tr('{name} n’est pas gardé. {why}.', { name: item.name, why: text }),
    'info',
    undefined,
    clientId ? { label: tr('Voir ce client'), to: `/clients/${clientId}` } : undefined,
  );
}

/** `reload` relit la recherche et rend ses lieux */
export function useDecisions(reload: () => Promise<DiscoveryItem[]>) {
  const last = ref<Decision | null>(null);
  /** Ce qui a été décidé ici passe devant la réponse du serveur, qui peut dater d'avant */
  const decided = shallowReactive(new Map<number, Change>());
  let timer = 0;
  let keptSome = false;

  /** Affiche un changement, et rend de quoi le retirer ; un geste plus récent sur le même lieu reste affiché */
  function show(items: readonly DiscoveryItem[], change: Change): () => void {
    const before = items.map(({ id }) => [id, decided.get(id)] as const);
    for (const { id } of items) decided.set(id, change);
    return () => {
      for (const [id, earlier] of before) {
        if (decided.get(id) !== change) continue;
        if (earlier) decided.set(id, earlier);
        else decided.delete(id);
      }
    };
  }

  // Les envois se suivent : une annulation ne double jamais sa décision
  let line: Promise<unknown> = Promise.resolve();
  function enqueue(task: () => Promise<unknown>, onFail: () => void): Promise<unknown> {
    line = line.then(task).catch((e: unknown) => {
      onFail();
      toast(errorMessage(e), 'danger');
    });
    return line;
  }

  async function send(decision: Decision): Promise<void> {
    const { path, body } = requestOf(decision);
    const answer = await api.post<DiscoveryAcceptReport | { changed: number }>(path, body);
    decision.state = 'done';
    if (!('accepted' in answer)) return;

    const { accepted, skipped } = answer;
    keptSome ||= accepted.length > 0;
    for (const { itemId, leadId } of accepted) decided.set(itemId, { status: 'accepted', leadId });
    if (decision.items.length === 1) decision.leadId = accepted[0]?.leadId ?? null;
    // Plus rien à annuler, et pas un client où mener : il n'y a plus rien à en dire
    if (last.value === decision && !decision.leadId) last.value = null;
    void refreshSummary();
    if (!skipped.length) return;

    const left = new Map(skipped.map(({ itemId, reason }) => [itemId, reason]));
    // Relus avant d'oublier ce qui s'affichait : sinon ils repasseraient un instant parmi ceux à trier
    const items = await reload();
    for (const id of left.keys()) decided.delete(id);
    const [first, ...others] = items.filter(
      ({ id, status }) => left.has(id) && status !== 'accepted',
    );
    if (others.length)
      toast(
        tr('{count} lieux n’ont pas été gardés, regarde pourquoi dans le tableau.', {
          count: others.length + 1,
        }),
        'info',
      );
    else if (first) explainSkipped(first, left.get(first.id)!);
  }

  /** Envoie la décision en attente, s'il y en a une */
  function flush(): Promise<unknown> {
    window.clearTimeout(timer);
    const decision = last.value;
    if (decision?.state !== 'waiting') return line;
    decision.state = 'sent';
    return enqueue(
      () => send(decision),
      () => {
        decision.state = 'failed';
        decision.takeBack();
        if (last.value === decision) last.value = null;
      },
    );
  }

  function decide(kind: Decision['kind'], items: DiscoveryItem[]): void {
    void flush();
    last.value = {
      kind,
      items,
      reason: NO_REASON,
      state: 'waiting',
      leadId: null,
      takeBack: show(items, { status: kind, rejectReason: null }),
    };
    timer = window.setTimeout(() => void flush(), HOLD_MS[kind]);
  }

  /** Pourquoi on les écarte : part avec la décision, ou la complète si elle est déjà partie */
  function explain(reason: RejectReasonInput): void {
    const decision = last.value;
    if (decision?.kind !== 'rejected') return;
    const { reason: before, takeBack } = decision;
    const forget = show(decision.items, { status: 'rejected', rejectReason: reason });
    decision.reason = reason;
    decision.takeBack = () => {
      forget();
      takeBack();
    };
    if (decision.state === 'waiting') return;
    void enqueue(
      async () => {
        if (decision.state !== 'failed') await send(decision);
      },
      () => {
        // Ils restent écartés, sans cette raison
        forget();
        Object.assign(decision, { reason: before, takeBack });
      },
    );
  }

  /** Remet à trier des lieux écartés */
  function restore(items: readonly DiscoveryItem[]): void {
    void flush();
    last.value = null;
    const ids = items.map(({ id }) => id);
    void enqueue(
      () => api.post('/modules/find/items/status', { ids, status: 'pending' }),
      show(items, { status: 'pending', rejectReason: null }),
    );
  }

  /** Revient avant la dernière décision et rend ce qui était décidé */
  function undo(): DiscoveryItem[] {
    const decision = last.value;
    if (!decision || (decision.kind === 'accepted' && decision.state !== 'waiting')) return [];
    window.clearTimeout(timer);
    last.value = null;
    if (decision.state === 'waiting') decision.takeBack();
    else restore(decision.items);
    return decision.items;
  }

  const applied = (item: DiscoveryItem): DiscoveryItem => {
    const own = decided.get(item.id);
    return own ? { ...item, ...own } : item;
  };

  /* ---- Partir sans rien perdre ---- */
  /** Sur téléphone, une page qu'on ne voit plus peut disparaître sans prévenir */
  const onHidden = () => document.hidden && void flush();
  /** L'onglet se ferme : une requête ordinaire serait coupée, `keepalive` la laisse finir. Deux fois la même ne gêne pas */
  function onClosing(): void {
    const decision = last.value;
    if (decision?.state !== 'waiting' && decision?.state !== 'sent') return;
    decision.state = 'sent';
    const { path, body } = requestOf(decision);
    void fetch(`/api${path}`, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json', 'x-decroche': '1' },
      body: JSON.stringify(body),
    });
  }
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', onClosing);
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', onClosing);
    void flush().then(() => {
      if (keptSome) void loadLeads();
    });
  });

  return { last, applied, decide, explain, undo, restore, flush };
}

export type Decisions = ReturnType<typeof useDecisions>;

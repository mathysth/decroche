/**
 * Keep or reject, right away on screen. A kept place becomes a client and its site is read right after: the server
 * can't undo that. So the last decision waits a few seconds before being sent, leaving time to undo or say why. It is
 * also sent at the next decision, and as soon as you leave the search or the tab.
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

/** Rejecting waits longer: the reason then goes with the decision, all at once */
const HOLD_MS = { accepted: 8000, rejected: 20_000 };
const NO_REASON: RejectReasonInput = { code: null, note: null };

export interface Decision {
  kind: 'accepted' | 'rejected';
  /** As they were before */
  items: DiscoveryItem[];
  reason: RejectReasonInput;
  /** `waiting`: nothing has been sent; `done`: the server has answered */
  state: 'waiting' | 'sent' | 'done' | 'failed';
  /** The client created, when a single place was kept */
  leadId: number | null;
  /** Puts the screen back as it was before it */
  takeBack: () => void;
}
type Change = Partial<Pick<DiscoveryItem, 'status' | 'leadId' | 'rejectReason'>>;

/** Sending a decision: address and content, the same when the tab is closed */
const requestOf = ({ kind, items, reason }: Decision) => {
  const ids = items.map(({ id }) => id);
  return kind === 'accepted'
    ? { path: '/modules/find/items/accept', body: { ids } }
    : { path: '/modules/find/items/status', body: { ids, status: 'rejected', reason } };
};

/** A place the server refused to keep: already a client, or not to be contacted */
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

/** `reload` rereads the search and returns its places */
export function useDecisions(reload: () => Promise<DiscoveryItem[]>) {
  const last = ref<Decision | null>(null);
  /** What was decided here takes precedence over the server's response, which may date from before */
  const decided = shallowReactive(new Map<number, Change>());
  let timer = 0;
  let keptSome = false;

  /** Displays a change, and returns a way to remove it; a more recent action on the same place stays displayed */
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

  // Sends happen one after another: an undo never overtakes its decision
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
    // Nothing left to undo, and no client to go to: there is nothing more to say about it
    if (last.value === decision && !decision.leadId) last.value = null;
    void refreshSummary();
    if (!skipped.length) return;

    const left = new Map(skipped.map(({ itemId, reason }) => [itemId, reason]));
    // Reread before forgetting what was displayed: otherwise they would show up again for a moment among those to sort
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

  /** Sends the pending decision, if there is one */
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

  /** Why they are being rejected: goes with the decision, or completes it if it has already been sent */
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
        // They stay rejected, without this reason
        forget();
        Object.assign(decision, { reason: before, takeBack });
      },
    );
  }

  /** Puts rejected places back up for sorting */
  function restore(items: readonly DiscoveryItem[]): void {
    void flush();
    last.value = null;
    const ids = items.map(({ id }) => id);
    void enqueue(
      () => api.post('/modules/find/items/status', { ids, status: 'pending' }),
      show(items, { status: 'pending', rejectReason: null }),
    );
  }

  /** Goes back to before the last decision and returns what was decided */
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

  /* ---- Leave without losing anything --- */
  /** On a phone, a page that is no longer visible can disappear without warning */
  const onHidden = () => document.hidden && void flush();
  /**
   * The tab is closing: an ordinary request would be cut off, `keepalive` lets it finish. Sending the same one twice
   * does no harm
   */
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

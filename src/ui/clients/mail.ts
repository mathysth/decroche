/**
 * Write to a client: a text is suggested, edited, sent from the mail app, then joins the thread. Drafts stay when
 * moving from one client to another or closing the tab, and save themselves.
 */
import { computed, ref } from 'vue';

import { tr, trServer } from '../../shared/i18n';
import {
  emailContextOf,
  isWrittenForOtherContext,
  spokeByPhone,
  type OutboxReport,
} from '../../shared/outbox';
import { safeUrl } from '../../shared/safe-url';
import {
  EMAIL_KINDS,
  EMAIL_VARIANTS,
  type EmailKind,
  type EmailVariant,
  type GeneratedText,
  type LeadDetail,
} from '../../shared/types';
import { api, errorMessage } from '../api';
import { useLead } from '../components/panel/context';
import { confirmAction, toast } from '../feedback';
import { fromLocalInput } from '../format';
import { kept, keptTexts } from '../kept';
import { upsertLead } from '../leads';
import { emailTokens } from '../modules/registry';
import type { MenuLink } from '../modules/types';
import { workday } from './dates-in-text';
import { plan } from './gestures';
import { fromWords, toWords } from './links';

/** One of the four prepared messages, or a free message (a reply, an extra note) */
export type Written = EmailKind | 'free';

export interface Draft {
  kind: Written;
  subject: string;
  /** Links are written out in words there */
  body: string;
  /** What the server kept: only what changed is saved again */
  saved: string;
  /** Links of the starting text: warn if one of them disappears */
  links: string[];
  /** Opened in the mail app, or copied for their website's form: still to be said whether it went out */
  out: { how: 'mail' | 'form'; formUrl: string | null; callBack: boolean } | null;
  /** The text before the last AI rewrite, to go back to it */
  before?: { subject: string; body: string } | null;
  /** We chose not to know whether they open it */
  untracked?: boolean;
}

/** The four messages await your approval, or go out on their own */
export function isAutomatic(lead: Pick<LeadDetail, 'autoSequenceDetail'>): boolean {
  const status = lead.autoSequenceDetail?.status;
  return status === 'pending_approval' || status === 'active';
}
/** The next message of the sequence; after it, or when they have replied, a free message */
export function nextMessage(lead: LeadDetail): Written {
  if (lead.replyAt) return 'free';
  if (lead.sequence.next) return lead.sequence.next.kind;
  const over = lead.role === 'converti' || lead.role === 'pas_interesse';
  return lead.sequence.stage === 'not_started' && !over ? 'email_after_call' : 'free';
}

/* ---- Drafts, one per message and per client ------------------------------------------------------------------------- */
const keyOf = (id: number | string, kind: Written) => `${id}/${kind}`;
const versionOf = ({ subject, body }: Draft) => `${subject}\n${body}`;
/** Typed and not yet saved, or gone without saying whether it was sent */
const isUnfinished = (draft: Draft) => !!draft.out || versionOf(draft) !== draft.saved;

interface Mails {
  drafts: Record<string, Draft>;
  /** The message open with each client */
  opened: Record<string, Written>;
  /** The addresses chosen for each client, when they have several */
  to?: Record<string, string[]>;
}
/** From one visit to the next, what was typed remains. A ready text is reread from the server. */
const mails = kept<Mails>('mails', (value) => {
  const { drafts = {}, opened = {}, to = {} } = (value ?? {}) as Partial<Mails>;
  const left = Object.fromEntries(
    Object.entries(drafts)
      .filter(([, item]) => isUnfinished(item))
      .map(([key, item]) => [key, { ...item, links: item.links ?? [] }]),
  );
  return {
    drafts: left,
    opened: Object.fromEntries(
      Object.entries(opened).filter(([id, kind]) => keyOf(id, kind) in left),
    ),
    to,
  };
});
/** Mailbox chosen to write to a client, when there are several */
const chosenBoxes = ref<Record<number, number>>({});
/** A note, or a call script, not finished yet */
export const notes = keptTexts('notes');
export const notesExcludedFromReview = keptTexts('notes-excluded-from-review');
export const scripts = keptTexts('scripts');
/** What we want to tell the AI for the next e-mail */
const asks = keptTexts('mail-asks');

/**
 * A message written elsewhere (the assistant) waits in its conversation; what had been started there stays one click
 * away
 */
export function placeDraft(id: number, text: { subject: string; body: string }): void {
  const current = mails.value.drafts[keyOf(id, 'free')];
  const body = toWords(text.body);
  mails.value.drafts[keyOf(id, 'free')] = {
    kind: 'free',
    subject: text.subject,
    body,
    saved: '',
    links: tokensIn(body).map(({ token }) => token),
    out: null,
    before: current?.body.trim() ? { subject: current.subject, body: current.body } : null,
  };
  mails.value.opened[id] = 'free';
}

/** We're writing to this client, or about them: don't leave their conversation without reason */
export function isWriting(id: number): boolean {
  const { drafts, opened } = mails.value;
  const kind = opened[id];
  const draft = kind && drafts[keyOf(id, kind)];
  return !!notes.value[id]?.trim() || id in scripts.value || (!!draft && isUnfinished(draft));
}
/** What was started for them without sending, to find it in the list */
export function unsentTo(id: number): string {
  return (notes.value[id] || unsentMail(id)?.body || '').trim();
}
/** The free message started for them, without their notes */
export function unsentMail(id: number): { subject: string; body: string } | null {
  const free = mails.value.drafts[keyOf(id, 'free')];
  return free && !free.out && free.body.trim() ? free : null;
}

/** Saves one after another, client by client */
const saving = new Map<number, Promise<boolean>>();
async function save(id: number, draft: Draft): Promise<boolean> {
  const version = versionOf(draft);
  // A free message only exists once sent; an emptied text doesn't erase the one that was ready
  if (draft.kind === 'free' || version === draft.saved || !draft.body.trim()) return true;
  try {
    const detail = await api.put<LeadDetail>(`/leads/${id}/texts/${draft.kind}`, {
      subject: draft.subject.trim() || null,
      body: fromWords(draft.body),
      language: null,
    });
    draft.saved = version;
    upsertLead(detail);
    return true;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    return false;
  }
}

/* ---- Preferred tone: the last one chosen ----------------------------------------------------------------------------- */
const TONE_KEY = 'decroche.tone';
const readTone = (): EmailVariant => {
  const stored = localStorage.getItem(TONE_KEY);
  return EMAIL_VARIANTS.find((variant) => variant === stored) ?? 'short';
};
const tone = ref<EmailVariant>(readTone());

/** Links present in a text being written */
const tokensIn = (body: string) => emailTokens.value.filter(({ words }) => body.includes(words));

interface Prepared {
  to: string;
  subject: string;
  body: string;
  result: { mode: 'manual'; mailtoUrl: string } | { mode: 'sent' } | { mode: 'dry_run' };
}

export function useMail() {
  const ctx = useLead();
  /** The input only shows once the record has been read */
  const lead = computed(() => ctx.lead.value as LeadDetail);
  const path = () => `/leads/${ctx.id.value}`;

  const textOf = (kind: Written): GeneratedText | undefined =>
    lead.value.texts.find((text) => text.kind === kind);
  const context = computed(() => emailContextOf(lead.value));

  const automatic = computed(() => isAutomatic(lead.value));
  /** What we would write to them now; during automatic sending, something other than the four messages */
  const target = computed<Written>(() => (automatic.value ? 'free' : nextMessage(lead.value)));
  const kind = computed<Written>(() => mails.value.opened[ctx.id.value] ?? target.value);
  const draftFor = (wanted: Written) => mails.value.drafts[keyOf(ctx.id.value, wanted)];
  const draft = computed(() =>
    ctx.id.value in mails.value.opened ? (draftFor(kind.value) ?? null) : null,
  );
  /** This message will go out on its own: you reread it, you don't send it */
  const locked = computed(() => automatic.value && kind.value !== 'free');
  /** First message pasted into their website's form */
  const viaForm = computed(
    () => kind.value === 'email_after_call' && lead.value.journey === 'form_first',
  );

  /* ---- To whom --- */
  /**
   * The chosen ones; otherwise the last e-mail's address, so the follow-up lands in the same place; otherwise the main
   * one
   */
  const recipients = computed<string[]>(() => {
    const { emails, events, id } = lead.value;
    const onRecord = (list: string[] = []) => list.filter((address) => emails.includes(address));
    // Automatic sending always goes to the main address
    if (locked.value) return emails.slice(0, 1);
    const chosen = onRecord(mails.value.to?.[id]);
    if (chosen.length) return chosen;
    const last = onRecord(events.find((event) => event.recipients)?.recipients?.split(', '));
    return last.length ? last : emails.slice(0, 1);
  });
  function writeTo(addresses: string[]): void {
    mails.value.to = { ...mails.value.to, [ctx.id.value]: addresses };
  }

  /* ---- From where --- */
  /** Connected mailbox this message is sent from; none: it goes from their own mail app, or their website's form */
  const from = computed(() => {
    const { sendFrom, id } = lead.value;
    if (viaForm.value) return null;
    return sendFrom.find((box) => box.id === chosenBoxes.value[id]) ?? sendFrom[0] ?? null;
  });
  function writeFrom(boxId: number): void {
    chosenBoxes.value = { ...chosenBoxes.value, [ctx.id.value]: boxId };
  }

  /* ---- Open, keep, close --------- */
  function load(wanted: Written): Draft {
    const text = textOf(wanted);
    const lastSubject = lead.value.texts
      .filter((item) => item.sentAt && item.subject)
      .sort((a, b) => b.sentAt!.localeCompare(a.sentAt!))[0]?.subject;
    const fresh: Draft = {
      kind: wanted,
      subject: text?.subject ?? (wanted === 'free' && lastSubject ? `Re: ${lastSubject}` : ''),
      body: text ? toWords(text.body) : '',
      saved: '',
      links: tokensIn(toWords(text?.body ?? '')).map(({ token }) => token),
      out: null,
    };
    fresh.saved = versionOf(fresh);
    mails.value.drafts[keyOf(ctx.id.value, wanted)] = fresh;
    return draftFor(wanted)!;
  }
  function open(wanted: Written = target.value): Draft {
    if (draft.value && draft.value.kind !== wanted) void persist();
    mails.value.opened[ctx.id.value] = wanted;
    return draftFor(wanted) ?? load(wanted);
  }
  /** To reread it: a draft left empty gives way to the ready text */
  function reopen(wanted: Written = target.value): Draft {
    const current = open(wanted);
    return current.body.trim() || current.out || !textOf(wanted) ? current : load(wanted);
  }
  /** Saves what changed; false if the server didn't reply */
  function persist(): Promise<boolean> {
    const [id, current] = [ctx.id.value, draft.value];
    if (!current) return Promise.resolve(true);
    const next = (saving.get(id) ?? Promise.resolve(true)).then(() => save(id, current));
    saving.set(id, next);
    return next;
  }
  function forgetDraft(): void {
    if (draft.value) delete mails.value.drafts[keyOf(ctx.id.value, draft.value.kind)];
    delete mails.value.opened[ctx.id.value];
  }
  async function close(): Promise<void> {
    const empty = draft.value && !draft.value.body.trim();
    if (await persist()) {
      if (empty || draft.value?.kind !== 'free') forgetDraft();
      else delete mails.value.opened[ctx.id.value];
    }
  }

  /* ---- Say what you want: a website to sell, a follow-up, “shorter”… ------------------- */
  const wish = computed({
    get: () => asks.value[ctx.id.value] ?? '',
    set: (text: string) => {
      if (text) asks.value[ctx.id.value] = text;
      else delete asks.value[ctx.id.value];
    },
  });
  const language = ref<'' | 'fr' | 'en'>('');
  /**
   * The AI reworks the open text, or writes one. Written from nothing, it is a free message: an e-mail to sell a
   * website doesn't start the sequence's follow-ups.
   */
  async function ask(instruction: string): Promise<boolean> {
    const id = ctx.id.value;
    const rewrites = !!draft.value?.body.trim();
    const current = rewrites ? draft.value! : open('free');
    // Their reply is waiting: the thread keeps its subject
    const answers = !rewrites && !!lead.value.replyAt && !!current.subject.trim();
    const done = await ctx.act('ask', async () => {
      const text = await api.post<{ subject: string; body: string }>(
        `/leads/${id}/messages/write`,
        {
          instruction: instruction.trim() || null,
          language: language.value || null,
          draft: rewrites ? { subject: current.subject, body: fromWords(current.body) } : null,
        },
      );
      const kept = mails.value.drafts[keyOf(id, current.kind)] ?? current;
      if (kept.body.trim()) kept.before = { subject: kept.subject, body: kept.body };
      if (!answers) kept.subject = text.subject;
      kept.body = toWords(text.body);
      kept.links = tokensIn(kept.body).map(({ token }) => token);
      mails.value.drafts[keyOf(id, current.kind)] = kept;
    });
    if (done) delete asks.value[id];
    if (done && id === ctx.id.value) void persist();
    return done;
  }
  function goBack(): void {
    if (!draft.value?.before) return;
    const { subject, body } = draft.value;
    Object.assign(draft.value, draft.value.before, { before: { subject, body } });
    void persist();
  }

  /* ---- The four messages of the sequence --- */
  const isEdited = (current: Draft) =>
    !!current.body.trim() &&
    (versionOf(current) !== current.saved || !!textOf(current.kind)?.edited);

  /** `again` : trois nouvelles versions ; `as` : un autre ton parmi celles qu'on a */
  async function suggest({ again = false, as = tone.value } = {}): Promise<boolean> {
    const wanted = draft.value?.kind ?? target.value;
    if (wanted === 'free') return false;
    const current = open(wanted);
    if (
      isEdited(current) &&
      !(await confirmAction({
        title: tr('Remplacer ton texte ?'),
        message: tr('Ce que tu as écrit laisse la place à la nouvelle version.'),
        confirmLabel: tr('Remplacer'),
      }))
    )
      return false;
    tone.value = as;
    localStorage.setItem(TONE_KEY, as);
    const before = versionOf(current);
    const usable = lead.value.variants.some(
      (item) => item.kind === wanted && !isWrittenForOtherContext(item.context, context.value),
    );
    const done = await ctx.act('suggest', async () => {
      if (again || !usable)
        await api.post(`${path()}/texts/${wanted}/variants`, {
          language: language.value || null,
          instruction: null,
        });
      return api.post<LeadDetail>(`${path()}/texts/${wanted}/choose`, { variant: as });
    });
    if (!done) return false;
    // Typed in the meantime, on returning to this client: that text takes precedence over the suggestion
    const latest = draftFor(wanted);
    if (latest && versionOf(latest) !== before)
      toast(tr('Ton texte est gardé. La proposition t’attend dans « Autre version ».'), 'info');
    else load(wanted);
    return true;
  }

  /** Messages not written yet, one after another */
  const preparing = ref<{ done: number; total: number } | null>(null);
  async function prepareAll(): Promise<boolean> {
    await persist();
    const missing = EMAIL_KINDS.filter((item) => !textOf(item));
    preparing.value = { done: 0, total: missing.length };
    const done = await ctx.act('prepare', async () => {
      for (const item of missing) {
        await api.post(`${path()}/texts/${item}/variants`, {
          language: language.value || null,
          instruction: null,
        });
        upsertLead(
          await api.post<LeadDetail>(`${path()}/texts/${item}/choose`, { variant: tone.value }),
        );
        preparing.value = { done: preparing.value!.done + 1, total: missing.length };
      }
    });
    preparing.value = null;
    // A draft left empty gives way to the freshly written text
    if (draft.value && !draft.value.body.trim()) load(draft.value.kind);
    return done;
  }

  /* ---- What prevents sending, or is worth rereading ------------ */
  /** A link that leads nowhere, or no address to write to */
  const problem = computed<'address' | { text: string; link?: MenuLink } | null>(() => {
    for (const { problem } of tokensIn(draft.value?.body ?? '')) {
      const found = problem?.(lead.value);
      if (found) return found;
    }
    return !recipients.value.length && !viaForm.value ? 'address' : null;
  });
  /** Written for another situation: it could mention a call that didn't happen, or the reverse */
  const stale = computed(() => {
    const text = draft.value && textOf(draft.value.kind);
    if (!text || text.sentAt || !isWrittenForOtherContext(text.context, context.value)) return '';
    if (spokeByPhone(context.value))
      return tr('Ce texte ne dit pas que vous vous êtes parlé. Relis-le ou prends-en un autre.');
    if (text.context === null || spokeByPhone(text.context))
      return tr(
        'Ce texte peut parler d’un appel qui n’a pas eu lieu. Relis-le ou prends-en un autre.',
      );
    return tr('Ce texte a été écrit pour une autre situation. Relis-le ou prends-en un autre.');
  });
  /** An expected link has disappeared from the text: what we say about it, and the words to put back */
  const lostLink = computed(() => {
    const current = draft.value;
    for (const { token, words, lost } of emailTokens.value) {
      if (!current?.links.includes(token) || current.body.includes(words)) continue;
      const text = lost?.(lead.value);
      if (text) return { text, words };
    }
    return null;
  });
  /** As they will receive it: the real links in place of the words */
  const received = computed(() => withLinks(draft.value?.body ?? '').trim());
  /** Inserts a link where it reads well: alone on its line, before the signature */
  function addLink(words: string): void {
    const current = draft.value ?? open();
    const paragraphs = current.body.trimEnd().split(/\n{2,}/);
    const signature = paragraphs.length > 1 ? paragraphs.pop() : undefined;
    current.body = [...paragraphs, words, signature].filter(Boolean).join('\n\n');
  }
  function removeLinks(): void {
    if (!draft.value) return;
    draft.value.body = emailTokens.value
      .reduce((body, { words }) => body.replaceAll(words, ''), draft.value.body)
      .replace(/[^\S\n]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n');
    draft.value.links = [];
  }

  /* ---- Send ------- */
  /** A link may only last a while: its module makes a new one if it's missing or expired */
  async function freshLinks(body: string): Promise<void> {
    for (const { prepare } of tokensIn(body)) {
      const detail = await prepare?.(lead.value);
      if (detail) upsertLead(detail);
    }
  }
  const withLinks = (text: string) =>
    emailTokens.value.reduce(
      (body, { words, value }) => body.replaceAll(words, value(lead.value) ?? words),
      text,
    );

  /** True if it went out from here; otherwise it still has to be sent elsewhere, then confirmed */
  async function send(callBack = false): Promise<boolean> {
    const current = draft.value;
    const box = from.value;
    if (!box) {
      await sendElsewhere(callBack);
      return false;
    }
    if (!current?.body.trim() || problem.value || locked.value || ctx.busy.value) return false;
    if (!(await persist())) return false;
    const to = recipients.value;
    const track = !current.untracked;
    const done = await ctx.act(
      'sent',
      async () => {
        await freshLinks(current.body);
        return current.kind === 'free'
          ? api.post<LeadDetail>(`${path()}/messages/send`, {
              subject: current.subject.trim(),
              body: withLinks(current.body).trim(),
              to,
              mailboxId: box.id,
              track,
            })
          : api.post<LeadDetail>(`${path()}/texts/${current.kind}/send`, {
              to,
              mailboxId: box.id,
              track,
            });
      },
      tr('Envoyé à {address}', { address: to.join(', ') }),
    );
    if (!done) return false;
    forgetDraft();
    if (callBack) await plan(lead.value, 'call', fromLocalInput(workday(3)));
    return true;
  }

  /** In their mail app, or to paste into their website's form: we won't know whether they open it */
  async function sendElsewhere(callBack = false): Promise<void> {
    const current = draft.value;
    if (!current?.body.trim() || problem.value || locked.value) return;
    if (!(await persist())) return;
    await ctx.act('send', async () => {
      await freshLinks(current.body);
      if (viaForm.value) {
        const message = await api.post<{ body: string; formUrl: string | null }>(
          `${path()}/texts/${current.kind}/contact-form`,
        );
        await navigator.clipboard.writeText(message.body);
        current.out = { how: 'form', formUrl: safeUrl(message.formUrl), callBack };
        return;
      }
      if (current.kind === 'free') {
        openMailto(recipients.value, current.subject, withLinks(current.body));
      } else {
        const { result } = await api.post<Prepared>(`${path()}/texts/${current.kind}/send`, {
          to: recipients.value,
        });
        if (result.mode === 'manual') window.location.href = result.mailtoUrl;
      }
      current.out = { how: 'mail', formUrl: null, callBack };
    });
  }
  function openMailto(to: string[], subject: string, body: string): void {
    const address = to.map((item) => encodeURIComponent(item).replaceAll('%40', '@')).join(',');
    const text = encodeURIComponent(body.trim().replaceAll('\n', '\r\n'));
    window.location.href = `mailto:${address}?subject=${encodeURIComponent(subject.trim())}&body=${text}`;
  }

  /** Sent: the message joins the thread */
  async function markSent(): Promise<boolean> {
    const current = draft.value;
    if (!current?.body.trim() || !(await persist())) return false;
    const callBack = !!current.out?.callBack;
    const done = await ctx.act(
      'sent',
      async () => {
        await freshLinks(current.body);
        return current.kind === 'free'
          ? api.post<LeadDetail>(`${path()}/messages`, {
              subject: current.subject.trim(),
              body: withLinks(current.body).trim(),
              to: recipients.value,
            })
          : api.post<LeadDetail>(`${path()}/texts/${current.kind}/mark-sent`, {
              to: viaForm.value ? [] : recipients.value,
            });
      },
      callBack ? undefined : tr('E-mail noté dans la conversation'),
    );
    if (!done) return false;
    forgetDraft();
    if (callBack) await plan(lead.value, 'call', fromLocalInput(workday(3)));
    return true;
  }

  async function copyMail(): Promise<void> {
    const current = draft.value;
    if (!current) return;
    await ctx.act('send', async () => {
      await freshLinks(current.body);
      await navigator.clipboard.writeText(
        tr('À : {to}\nObjet : {subject}\n\n{body}', {
          to: recipients.value.join(', '),
          subject: current.subject,
          body: withLinks(current.body),
        }),
      );
      toast(tr('E-mail copié, avec l’adresse et l’objet'));
    });
  }

  /** The four messages go out on their own, on the right dates, from a sending mailbox */
  async function letGo(): Promise<void> {
    if (!(await persist())) return;
    if (EMAIL_KINDS.some((item) => !textOf(item)) && !(await prepareAll())) return;
    const done = await ctx.act('enqueue', async () => {
      const report = await api.post<OutboxReport>('/outbox/enqueue', { ids: [ctx.id.value] });
      const refused = report.skipped[0];
      if (refused) throw new Error(trServer(refused.reason));
      return api.get<LeadDetail>(path());
    });
    if (done) forgetDraft();
  }

  /** The first e-mail went out: this client's follow-ups turn on when asked */
  async function startFollowUps(): Promise<void> {
    if (EMAIL_KINDS.some((item) => !textOf(item)) && !(await prepareAll())) return;
    const done = await ctx.act(
      'follow-ups',
      () => api.post<LeadDetail>(`/outbox/leads/${ctx.id.value}/follow-ups`),
      tr('Relances allumées'),
    );
    if (done && draft.value?.kind !== 'free') forgetDraft();
  }

  return {
    lead,
    busy: ctx.busy,
    act: ctx.act,
    draft,
    kind,
    target,
    automatic,
    locked,
    viaForm,
    recipients,
    writeTo,
    from,
    writeFrom,
    textOf,
    open,
    reopen,
    persist,
    close,
    tone,
    wish,
    language,
    ask,
    goBack,
    suggest,
    preparing,
    prepareAll,
    problem,
    stale,
    lostLink,
    received,
    addLink,
    removeLinks,
    send,
    sendElsewhere,
    markSent,
    copyMail,
    letGo,
    startFollowUps,
  };
}
export type Mail = ReturnType<typeof useMail>;

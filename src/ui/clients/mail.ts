/**
 * Écrire à un client : un texte se propose, se change, part depuis la messagerie, puis rejoint le fil. Les
 * brouillons restent quand on passe d'un client à l'autre ou qu'on ferme l'onglet, et s'enregistrent tout seuls.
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

/** Un des quatre messages préparés, ou un message libre (une réponse, un mot en plus) */
export type Written = EmailKind | 'free';

export interface Draft {
  kind: Written;
  subject: string;
  /** Les liens y sont écrits en toutes lettres */
  body: string;
  /** Ce que le serveur a gardé : on ne réenregistre que ce qui a changé */
  saved: string;
  /** Liens du texte de départ : on prévient si l'un d'eux disparaît */
  links: string[];
  /** Ouvert dans la messagerie, ou copié pour le formulaire de son site : il reste à dire si c'est parti */
  out: { how: 'mail' | 'form'; formUrl: string | null; callBack: boolean } | null;
  /** Le texte d'avant la dernière réécriture par l'IA, pour y revenir */
  before?: { subject: string; body: string } | null;
  /** On a choisi de ne pas savoir s'il l'ouvre */
  untracked?: boolean;
}

/** Les quatre messages attendent ton accord, ou partent tout seuls */
export function isAutomatic(lead: Pick<LeadDetail, 'autoSequenceDetail'>): boolean {
  const status = lead.autoSequenceDetail?.status;
  return status === 'pending_approval' || status === 'active';
}
/** Le prochain message de la suite ; après elle, ou quand il a répondu, un message libre */
export function nextMessage(lead: LeadDetail): Written {
  if (lead.replyAt) return 'free';
  if (lead.sequence.next) return lead.sequence.next.kind;
  const over = lead.role === 'compte_repris' || lead.role === 'pas_interesse';
  return lead.sequence.stage === 'not_started' && !over ? 'email_after_call' : 'free';
}

/* ---- Brouillons, un par message et par client ----------------------------------------------------------------------- */
const keyOf = (id: number | string, kind: Written) => `${id}/${kind}`;
const versionOf = ({ subject, body }: Draft) => `${subject}\n${body}`;
/** Écrit et pas encore enregistré, ou parti sans qu'on ait dit si c'était envoyé */
const isUnfinished = (draft: Draft) => !!draft.out || versionOf(draft) !== draft.saved;

interface Mails {
  drafts: Record<string, Draft>;
  /** Le message ouvert avec chaque client */
  opened: Record<string, Written>;
  /** Les adresses choisies pour chaque client, quand il en a plusieurs */
  to?: Record<string, string[]>;
}
/** D'une visite à l'autre, il reste ce qu'on a écrit. Un texte prêt se relit sur le serveur. */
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
/** Boîte choisie pour écrire à un client, quand il y en a plusieurs */
const chosenBoxes = ref<Record<number, number>>({});
/** Une note, ou un script d'appel, qu'on n'a pas fini d'écrire */
export const notes = keptTexts('notes');
export const notesExcludedFromReview = keptTexts('notes-excluded-from-review');
export const scripts = keptTexts('scripts');
/** Ce qu'on veut dire à l'IA pour le prochain e-mail */
const asks = keptTexts('mail-asks');

/** Un message écrit ailleurs (l'assistant) attend dans sa conversation ; ce qu'on y avait commencé reste à un clic */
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

/** On écrit à ce client, ou sur lui : on ne quitte pas sa conversation sans raison */
export function isWriting(id: number): boolean {
  const { drafts, opened } = mails.value;
  const kind = opened[id];
  const draft = kind && drafts[keyOf(id, kind)];
  return !!notes.value[id]?.trim() || id in scripts.value || (!!draft && isUnfinished(draft));
}
/** Ce qu'on lui a commencé sans l'envoyer, pour le retrouver dans la liste */
export function unsentTo(id: number): string {
  return (notes.value[id] || unsentMail(id)?.body || '').trim();
}
/** Le message libre commencé pour lui, sans ses notes */
export function unsentMail(id: number): { subject: string; body: string } | null {
  const free = mails.value.drafts[keyOf(id, 'free')];
  return free && !free.out && free.body.trim() ? free : null;
}

/** Enregistrements l'un après l'autre, client par client */
const saving = new Map<number, Promise<boolean>>();
async function save(id: number, draft: Draft): Promise<boolean> {
  const version = versionOf(draft);
  // Un message libre n'existe qu'une fois parti ; un texte vidé n'efface pas celui qui était prêt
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

/* ---- Le ton préféré : le dernier choisi ------------------------------------------------------------------------------ */
const TONE_KEY = 'decroche.tone';
const readTone = (): EmailVariant => {
  const stored = localStorage.getItem(TONE_KEY);
  return EMAIL_VARIANTS.find((variant) => variant === stored) ?? 'short';
};
const tone = ref<EmailVariant>(readTone());

/** Liens présents dans un texte en cours d'écriture */
const tokensIn = (body: string) => emailTokens.value.filter(({ words }) => body.includes(words));

interface Prepared {
  to: string;
  subject: string;
  body: string;
  result: { mode: 'manual'; mailtoUrl: string } | { mode: 'sent' } | { mode: 'dry_run' };
}

export function useMail() {
  const ctx = useLead();
  /** La saisie ne s'affiche qu'une fois la fiche lue */
  const lead = computed(() => ctx.lead.value as LeadDetail);
  const path = () => `/leads/${ctx.id.value}`;

  const textOf = (kind: Written): GeneratedText | undefined =>
    lead.value.texts.find((text) => text.kind === kind);
  const context = computed(() => emailContextOf(lead.value));

  const automatic = computed(() => isAutomatic(lead.value));
  /** Ce qu'on lui écrirait maintenant ; pendant les envois automatiques, autre chose que les quatre messages */
  const target = computed<Written>(() => (automatic.value ? 'free' : nextMessage(lead.value)));
  const kind = computed<Written>(() => mails.value.opened[ctx.id.value] ?? target.value);
  const draftFor = (wanted: Written) => mails.value.drafts[keyOf(ctx.id.value, wanted)];
  const draft = computed(() =>
    ctx.id.value in mails.value.opened ? (draftFor(kind.value) ?? null) : null,
  );
  /** Ce message partira tout seul : on le relit, on ne l'envoie pas */
  const locked = computed(() => automatic.value && kind.value !== 'free');
  /** Premier message collé dans le formulaire de son site */
  const viaForm = computed(
    () => kind.value === 'email_after_call' && lead.value.journey === 'form_first',
  );

  /* ---- À qui ---- */
  /** Celles choisies ; sinon l'adresse du dernier e-mail, pour que la suite arrive au même endroit ; sinon la principale */
  const recipients = computed<string[]>(() => {
    const { emails, events, id } = lead.value;
    const onRecord = (list: string[] = []) => list.filter((address) => emails.includes(address));
    // Les envois automatiques vont toujours à l'adresse principale
    if (locked.value) return emails.slice(0, 1);
    const chosen = onRecord(mails.value.to?.[id]);
    if (chosen.length) return chosen;
    const last = onRecord(events.find((event) => event.recipients)?.recipients?.split(', '));
    return last.length ? last : emails.slice(0, 1);
  });
  function writeTo(addresses: string[]): void {
    mails.value.to = { ...mails.value.to, [ctx.id.value]: addresses };
  }

  /* ---- D'où ---- */
  /** Boîte connectée d'où part ce message ; aucune : il part de sa messagerie, ou du formulaire de son site */
  const from = computed(() => {
    const { sendFrom, id } = lead.value;
    if (viaForm.value) return null;
    return sendFrom.find((box) => box.id === chosenBoxes.value[id]) ?? sendFrom[0] ?? null;
  });
  function writeFrom(boxId: number): void {
    chosenBoxes.value = { ...chosenBoxes.value, [ctx.id.value]: boxId };
  }

  /* ---- Ouvrir, garder, fermer ---- */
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
  /** Pour le relire : un brouillon resté vide laisse la place au texte prêt */
  function reopen(wanted: Written = target.value): Draft {
    const current = open(wanted);
    return current.body.trim() || current.out || !textOf(wanted) ? current : load(wanted);
  }
  /** Enregistre ce qui a changé ; faux si le serveur n'a pas répondu */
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

  /* ---- Dire ce qu'on veut : un site internet à vendre, une relance, « plus court »… ---- */
  const wish = computed({
    get: () => asks.value[ctx.id.value] ?? '',
    set: (text: string) => {
      if (text) asks.value[ctx.id.value] = text;
      else delete asks.value[ctx.id.value];
    },
  });
  const language = ref<'' | 'fr' | 'en'>('');
  /**
   * L'IA reprend le texte ouvert, ou en écrit un. Écrit depuis rien, c'est un message libre : un e-mail pour vendre un site
   * internet ne lance pas les relances de la suite.
   */
  async function ask(instruction: string): Promise<boolean> {
    const id = ctx.id.value;
    const rewrites = !!draft.value?.body.trim();
    const current = rewrites ? draft.value! : open('free');
    // Sa réponse attend : le fil garde son objet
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

  /* ---- Les quatre messages de la suite ---- */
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
    // Écrit pendant ce temps, en revenant sur ce client : ce texte passe avant la proposition
    const latest = draftFor(wanted);
    if (latest && versionOf(latest) !== before)
      toast(tr('Ton texte est gardé. La proposition t’attend dans « Autre version ».'), 'info');
    else load(wanted);
    return true;
  }

  /** Les messages pas encore écrits, l'un après l'autre */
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
    // Un brouillon resté vide laisse la place au texte tout juste écrit
    if (draft.value && !draft.value.body.trim()) load(draft.value.kind);
    return done;
  }

  /* ---- Ce qui empêche d'envoyer, ou qu'il vaut mieux relire ---- */
  /** Un lien qui ne mène nulle part, ou pas d'adresse où écrire */
  const problem = computed<'address' | { text: string; link?: MenuLink } | null>(() => {
    for (const { problem } of tokensIn(draft.value?.body ?? '')) {
      const found = problem?.(lead.value);
      if (found) return found;
    }
    return !recipients.value.length && !viaForm.value ? 'address' : null;
  });
  /** Écrit pour une autre situation : il pourrait parler d'un appel qui n'a pas eu lieu, ou l'inverse */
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
  /** Un lien attendu a disparu du texte : ce qu'on en dit, et les mots à remettre */
  const lostLink = computed(() => {
    const current = draft.value;
    for (const { token, words, lost } of emailTokens.value) {
      if (!current?.links.includes(token) || current.body.includes(words)) continue;
      const text = lost?.(lead.value);
      if (text) return { text, words };
    }
    return null;
  });
  /** Tel qu'il le recevra : les vrais liens à la place des mots */
  const received = computed(() => withLinks(draft.value?.body ?? '').trim());
  /** Pose un lien là où ça se lit bien : seul sur sa ligne, avant la signature */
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

  /* ---- Envoyer ---- */
  /** Un lien peut ne durer qu'un temps : son module en refait un s'il manque ou s'il est dépassé */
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

  /** Vrai s'il est parti d'ici ; sinon il reste à l'envoyer ailleurs, puis à le confirmer */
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

  /** Dans sa messagerie, ou à coller dans le formulaire de son site : on ne saura pas s'il l'ouvre */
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

  /** C'est parti : le message rejoint le fil */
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

  /** Les quatre messages partent tout seuls, aux bonnes dates, depuis une boîte d'envoi */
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

  /** Le premier e-mail est parti : les relances de ce client s'allument quand on le demande */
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

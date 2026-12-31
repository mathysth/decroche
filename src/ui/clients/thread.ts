/**
 * Le fil d'un client : appels, e-mails, réponses et notes, dans l'ordre où ils se sont passés. Le reste (sa page,
 * les envois automatiques, qui le suit) tient en une ligne grise : ce n'est pas ce qu'on vient chercher.
 */
import { tr, trServer } from '../../shared/i18n';
import { readStatusNote, type StatusNote } from '../../shared/status-notes';
import type { EmailOpens } from '../../shared/email-tracking';
import type { StopReason } from '../../shared/outbox';
import { isEmailKind, type CallOutcome, type LeadDetail, type LeadEvent } from '../../shared/types';
import type { IconName } from '../components/Icon.vue';
import { isModuleEcho, moduleEventLine } from '../modules/registry';
import { me } from '../session';
import { stopReasonOf } from '../stop-reason';
import { toWords } from './links';
import { dayTitle } from './words';

export interface ThreadEntry {
  key: string;
  at: string;
  kind: 'call' | 'sent' | 'received' | 'note' | 'event';
  /** Ce qui s'est passé ; pour un e-mail, son objet */
  title: string;
  /** Note prise pendant l'appel, texte de l'e-mail, ses mots à lui */
  text: string | null;
  /** Quelqu'un d'autre que moi */
  by: string | null;
  /** E-mail parti : à quelle adresse, quand il en a plusieurs */
  to?: string | null;
  /** E-mail parti de Décroche : s'il l'a ouvert */
  opens?: EmailOpens | null;
  icon?: IconName;
  /** Page de ce client où mène le titre : « page », « record »… */
  leadPage?: string;
  danger?: boolean;
  /** Personne n'a décroché */
  missed?: boolean;
  eventId?: number;
  statusNote?: StatusNote;
  /** L'IA peut lire cette note */
  includeInAi?: boolean;
  email?: boolean;
}
export interface ThreadDay {
  day: string;
  entries: ThreadEntry[];
}

const CALLS: Record<CallOutcome, string> = {
  pas_de_reponse: tr('Appel, pas de réponse'),
  rappeler: tr('Appel, à rappeler'),
  interesse: tr('Appel, intéressé'),
  pas_interesse: tr('Appel, pas intéressé'),
  autre: tr('Appel'),
};

/** Rien : la ligne du dessus (une réponse, un e-mail revenu) dit déjà pourquoi */
const STOPPED: Partial<Record<StopReason, string>> = {
  manual: tr('Envois arrêtés'),
  lead_closed: tr('Envois arrêtés'),
  do_not_contact: tr('Envois arrêtés'),
  mailbox_removed: tr('Envois arrêtés : la boîte d’envoi a été supprimée'),
};

type Said = Pick<ThreadEntry, 'title'> & Partial<ThreadEntry>;

/** Le serveur garde ses détails en français, collés par des points ; chaque morceau se traduit seul */
const partsOf = (detail: string | null) => (detail ?? '').split(' · ').filter(Boolean);

function sayEvent(event: LeadEvent): Said | null {
  const { kind, detail } = event;
  const parts = partsOf(detail);
  const words = parts.map((part) => trServer(part));
  switch (kind) {
    case 'status_note': {
      const statusNote = readStatusNote(detail);
      return statusNote
        ? { title: trServer(statusNote.label), text: statusNote.note, icon: 'edit', statusNote }
        : null;
    }
    case 'note':
      return { kind: 'note', title: tr('Note'), text: detail, icon: 'edit' };
    case 'message_sent': {
      const [subject = '', ...body] = (detail ?? '').split('\n\n');
      return { kind: 'sent', title: subject, text: body.join('\n\n') };
    }
    case 'email_sent':
      return {
        kind: 'sent',
        title: parts
          .slice(1)
          .filter((part) => !/^(?:depuis|via) /.test(part))
          .join(' · '),
      };
    case 'email_reply':
      return { kind: 'received', title: '', text: detail || tr('A répondu à ton e-mail') };
    case 'email_auto_reply':
      return { title: tr('Réponse automatique'), text: detail, icon: 'mail' };
    case 'email_unsubscribe':
      return {
        title: tr('Il ne veut plus recevoir d’e-mail'),
        text: detail,
        icon: 'ban',
        danger: true,
      };
    case 'email_bounced':
      return {
        title: tr('L’e-mail est revenu : {address} n’existe pas', { address: detail ?? '' }),
        icon: 'alert',
        danger: true,
      };
    case 'email_failed':
      return {
        title: tr('L’e-mail n’est pas parti'),
        text: words.at(-1) ?? null,
        icon: 'alert',
        danger: true,
      };
    case 'email_dry_run':
      return {
        title: tr('Essai : « {subject} » n’est pas vraiment parti', { subject: parts[1] ?? '' }),
        icon: 'mail',
      };
    case 'reply_positive':
      return { title: tr('Il a répondu : intéressé'), text: detail, icon: 'message' };
    case 'meeting_booked':
      return { title: tr('Rendez-vous pris'), text: detail, icon: 'calendar' };
    case 'meeting_held':
      return { title: tr('Rendez-vous passé'), text: detail, icon: 'calendar' };
    case 'meeting_missed':
      return { title: tr('Il n’est pas venu au rendez-vous'), text: detail, icon: 'calendar' };
    case 'reply_negative':
      return { title: tr('Il a répondu : pas intéressé'), text: detail, icon: 'message' };
    case 'no_reply':
      return { title: tr('Toujours pas de réponse'), text: detail, icon: 'clock' };
    case 'reply_handled':
      return { title: tr('Réponse réglée'), icon: 'check' };
    case 'follow_up_resumed':
      return { title: tr('Les relances reprennent'), icon: 'mail' };
    case 'sequence_queued':
      return { title: tr('Quatre e-mails préparés'), icon: 'mail' };
    case 'sequence_approved':
      return { title: tr('Les e-mails partent tout seuls'), icon: 'mail' };
    case 'sequence_finished':
      return { title: words[0] ?? tr('Tous les e-mails sont partis'), icon: 'mail' };
    case 'sequence_stopped': {
      const reason = stopReasonOf(parts[0]);
      const title = reason ? STOPPED[reason] : tr('Envois arrêtés');
      return title ? { title, icon: 'mail' } : null;
    }
    case 'assigned': {
      const name = /^À (.+)$/.exec(detail ?? '')?.[1];
      return {
        title: name ? tr('Suivi par {name}', { name }) : tr('Plus suivi par personne'),
        icon: 'user',
      };
    }
    case 'recontacted':
      return { title: tr('Recontacté : {theme}', { theme: words[0] ?? '' }), icon: 'mail' };
    case 'action_undone':
      return { title: tr('Annulé : {what}', { what: words.join(', ') }), icon: 'undo' };
    default:
      return moduleEventLine(event);
  }
}

function isEmailEvent(kind: LeadEvent['kind']): boolean {
  return (
    kind.startsWith('email_') ||
    kind.startsWith('sequence_') ||
    [
      'message_sent',
      'reply_positive',
      'reply_negative',
      'meeting_booked',
      'no_reply',
      'reply_handled',
      'follow_up_resumed',
    ].includes(kind)
  );
}

/** Une seule adresse, toujours la même : inutile de le dire */
const sentTo = (lead: LeadDetail, recipients: string | null | undefined): string | null =>
  recipients && (lead.emails.length > 1 || recipients !== lead.emails[0]) ? recipients : null;

const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) < 5 * 60_000;
const notMe = (name: string | null) => (name && name !== me.value?.name ? name : null);

export function threadOf(lead: LeadDetail): ThreadDay[] {
  const sent = lead.texts.filter((text) => isEmailKind(text.kind) && text.sentAt);
  const sentAt = sent.map((text) => text.sentAt!);
  /** Déjà dit par le message lui-même, ou par une autre ligne */
  const isEcho = (event: LeadEvent) =>
    event.kind === 'email_sent'
      ? sentAt.some((at) => near(at, event.at))
      : isModuleEcho(event, { lead, sentAt, near });

  const entries: ThreadEntry[] = [
    ...lead.calls.map((call) => ({
      key: `call-${call.id}`,
      at: call.at,
      kind: 'call' as const,
      title: CALLS[call.outcome],
      text: call.note,
      by: notMe(call.userName),
      missed: call.outcome === 'pas_de_reponse',
    })),
    ...sent.map((text) => {
      const event = lead.events.find(
        (item) => item.kind === 'email_sent' && near(text.sentAt!, item.at),
      );
      return {
        key: `text-${text.kind}`,
        at: text.sentAt!,
        kind: 'sent' as const,
        title: text.subject ?? '',
        text: toWords(text.body),
        by: notMe(event?.userName ?? null),
        to: sentTo(lead, event?.recipients),
        opens: event?.opens,
      };
    }),
    ...lead.events.flatMap((event): ThreadEntry[] => {
      const said = isEcho(event) ? null : sayEvent(event);
      if (!said) return [];
      return [
        {
          kind: 'event',
          text: null,
          ...said,
          key: `event-${event.id}`,
          at: event.at,
          by: notMe(event.userName),
          to: sentTo(lead, event.recipients),
          opens: event.opens,
          eventId: event.id,
          includeInAi: event.includeInAi,
          email: isEmailEvent(event.kind),
        },
      ];
    }),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const days: ThreadDay[] = [];
  for (const entry of entries) {
    const day = dayTitle(entry.at);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push(entry);
  }
  return days;
}

/**
 * A client's thread: calls, emails, replies and notes, in the order they happened. The rest (their page, automatic
 * sendings, who follows them) fits in one gray line: it isn't what people come looking for.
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
  /** What happened; for an email, its subject */
  title: string;
  /** Note taken during the call, text of the email, their own words */
  text: string | null;
  /** Someone other than me */
  by: string | null;
  /** Email sent: to which address, when they have several */
  to?: string | null;
  /** Email sent from Décroche: whether they opened it */
  opens?: EmailOpens | null;
  icon?: IconName;
  /** This client's page that the title leads to: “page”, “record”… */
  leadPage?: string;
  danger?: boolean;
  /** Nobody picked up */
  missed?: boolean;
  eventId?: number;
  statusNote?: StatusNote;
  /** The AI can read this note */
  includeInAi?: boolean;
  email?: boolean;
}
export interface ThreadDay {
  day: string;
  entries: ThreadEntry[];
}

const CALLS: Record<CallOutcome, string> = {
  no_answer: tr('Call, no answer'),
  call_back: tr('Call, to call back'),
  interested: tr('Call, interested'),
  not_interested: tr('Call, not interested'),
  other: tr('Phone call'),
};

/** Nothing: the line above (a reply, a bounced email) already says why */
const STOPPED: Partial<Record<StopReason, string>> = {
  manual: tr('Emails stopped'),
  lead_closed: tr('Emails stopped'),
  do_not_contact: tr('Emails stopped'),
  mailbox_removed: tr('Emails stopped: the sending mailbox was deleted'),
};

type Said = Pick<ThreadEntry, 'title'> & Partial<ThreadEntry>;

/** The server keeps its details in English, joined by dots; each piece is translated on its own */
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
          .filter((part) => !/^(?:from|via) /.test(part))
          .join(' · '),
      };
    case 'email_reply':
      return { kind: 'received', title: '', text: detail || tr('Replied to your email') };
    case 'email_auto_reply':
      return { title: tr('Automatic reply'), text: detail, icon: 'mail' };
    case 'email_unsubscribe':
      return {
        title: tr('They don’t want any more emails'),
        text: detail,
        icon: 'ban',
        danger: true,
      };
    case 'email_bounced':
      return {
        title: tr('The email bounced: {address} doesn’t exist', { address: detail ?? '' }),
        icon: 'alert',
        danger: true,
      };
    case 'email_failed':
      return {
        title: tr('The email didn’t go out'),
        text: words.at(-1) ?? null,
        icon: 'alert',
        danger: true,
      };
    case 'email_dry_run':
      return {
        title: tr('Test: “{subject}” didn’t really go out', { subject: parts[1] ?? '' }),
        icon: 'mail',
      };
    case 'reply_positive':
      return { title: tr('They replied: interested'), text: detail, icon: 'message' };
    case 'meeting_booked':
      return { title: tr('Meeting booked'), text: detail, icon: 'calendar' };
    case 'meeting_held':
      return { title: tr('Meeting held'), text: detail, icon: 'calendar' };
    case 'meeting_missed':
      return { title: tr('They didn’t show up to the meeting'), text: detail, icon: 'calendar' };
    case 'reply_negative':
      return { title: tr('They replied: not interested'), text: detail, icon: 'message' };
    case 'no_reply':
      return { title: tr('Still no reply'), text: detail, icon: 'clock' };
    case 'reply_handled':
      return { title: tr('Reply dealt with'), icon: 'check' };
    case 'follow_up_resumed':
      return { title: tr('Follow-ups are back on'), icon: 'mail' };
    case 'sequence_queued':
      return { title: tr('Four emails prepared'), icon: 'mail' };
    case 'sequence_approved':
      return { title: tr('The emails go out on their own'), icon: 'mail' };
    case 'sequence_finished':
      return { title: words[0] ?? tr('All the emails have gone out'), icon: 'mail' };
    case 'sequence_stopped': {
      const reason = stopReasonOf(parts[0]);
      const title = reason ? STOPPED[reason] : tr('Emails stopped');
      return title ? { title, icon: 'mail' } : null;
    }
    case 'assigned': {
      // “À”: written before the database was in English
      const name = /^(?:To|À) (.+)$/.exec(detail ?? '')?.[1];
      return {
        title: name
          ? tr('Looked after by {name}', { name })
          : tr('No longer looked after by anyone'),
        icon: 'user',
      };
    }
    case 'recontacted':
      return { title: tr('Contacted again: {theme}', { theme: words[0] ?? '' }), icon: 'mail' };
    case 'action_undone':
      return { title: tr('Undone: {what}', { what: words.join(', ') }), icon: 'undo' };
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

/** A single address, always the same: no need to say it */
const sentTo = (lead: LeadDetail, recipients: string | null | undefined): string | null =>
  recipients && (lead.emails.length > 1 || recipients !== lead.emails[0]) ? recipients : null;

const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) < 5 * 60_000;
const notMe = (name: string | null) => (name && name !== me.value?.name ? name : null);

export function threadOf(lead: LeadDetail): ThreadDay[] {
  const sent = lead.texts.filter((text) => isEmailKind(text.kind) && text.sentAt);
  const sentAt = sent.map((text) => text.sentAt!);
  /** Already said by the message itself, or by another line */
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
      missed: call.outcome === 'no_answer',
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

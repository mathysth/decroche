/** The answer at the top of sending: is it going out, when, and if not what is preventing it */
import type { OutboxResponse } from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';

export interface SendingState {
  title: string;
  text: string;
  /** Where to go to unblock */
  fix?: { to: string; label: string };
  /** Approval is possible: there is a mailbox to send from */
  ready: boolean;
}

/** `when`: a date said in words, “tomorrow at 9:12 am” */
export function sendingState(
  outbox: OutboxResponse,
  admin: boolean,
  when: (iso: string) => string,
): SendingState {
  const { settings, mailboxes, scheduled, pending } = outbox;
  const active = mailboxes.filter((box) => box.active);

  if (!outbox.encryptionReady || !mailboxes.length)
    return {
      title: tr('Nothing is going out yet'),
      ready: false,
      ...(!admin
        ? { text: tr('An administrator needs to add a sending mailbox first.') }
        : outbox.encryptionReady
          ? {
              text: tr('You need a sending mailbox.'),
              fix: { to: '/settings/mailboxes/new', label: tr('Add a mailbox') },
            }
          : {
              text: tr('The key that protects the mailbox passwords is missing.'),
              fix: { to: '/settings/mailboxes', label: tr('See how') },
            }),
    };
  if (settings.paused)
    return {
      title: tr('Paused'),
      text: tr('Scheduled emails are waiting. Replies are still being read.'),
      ready: active.length > 0,
    };
  if (!active.length)
    return {
      title: tr('Nothing is going out'),
      text: tr('{count:The sending mailbox is|All sending mailboxes are} paused.', {
        count: mailboxes.length,
      }),
      ...(admin && { fix: { to: '/settings/mailboxes', label: tr('See the mailboxes') } }),
      ready: false,
    };
  if (settings.dryRun) {
    const real = scheduled.filter((email) => !email.dryRun).length;
    return {
      title: tr('Test mode'),
      text: real
        ? tr(
            'What you approve doesn’t really go out, except for {count} {count:email|emails} you approved before.',
            { count: real },
          )
        : tr('What you approve goes through every step, but nothing really goes out.'),
      ready: true,
    };
  }
  const next = scheduled[0];
  return {
    title: tr('Emails go out on their own'),
    text: next?.scheduledFor
      ? tr('The next one goes out {when}, to {name}.', {
          when: when(next.scheduledFor),
          name: next.leadName,
        })
      : pending.length
        ? tr(
            'Nothing scheduled: the {count:email below is|emails below are} waiting for your approval.',
            { count: pending.length },
          )
        : tr('Nothing scheduled. The emails you prepare for a client end up here.'),
    ready: true,
  };
}

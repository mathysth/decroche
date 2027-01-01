/** Was an e-mail sent from Décroche opened: in a few words, and what can be concluded */
import type { EmailOpens, SentEmails } from '../../shared/email-tracking';
import { tr } from '../../shared/i18n';
import { ago, dayDiff, hourOf } from './words';

const when = (iso: string) =>
  dayDiff(iso) === 0 ? tr('at {hour}', { hour: hourOf(iso) }) : ago(iso);

export function opensText({ openedAt, lastOpenedAt, opens, maybeOpenedAt }: EmailOpens): string {
  if (openedAt)
    return opens > 1
      ? tr('Opened {count} times, {when}', { count: opens, when: when(lastOpenedAt ?? openedAt) })
      : tr('Opened {when}', { when: when(openedAt) });
  return maybeOpenedAt ? tr('Maybe opened') : tr('Not opened yet');
}

/** “3 e-mails sent, they opened 1” */
export function opensSummary({ sent, opened, maybe }: SentEmails): string {
  const sentText = tr('{count} {count:email|emails} sent from here', { count: sent });
  if (opened) return `${sentText}, ${tr('{count} opened', { count: opened })}`;
  return `${sentText}, ${maybe ? tr('maybe opened') : tr('never opened')}`;
}

export function aboutOpens({ openedAt, maybeOpenedAt }: EmailOpens): string {
  if (openedAt) return tr('Their mail app displayed the message.');
  return maybeOpenedAt
    ? tr('Their mail app loads images on its own, so there’s no way to know if they read it.')
    : tr('Or their mail app blocks images: they may have read it anyway.');
}

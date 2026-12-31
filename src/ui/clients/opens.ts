/** Un e-mail parti de Décroche a-t-il été ouvert : en quelques mots, et ce qu'on peut en conclure */
import type { EmailOpens, SentEmails } from '../../shared/email-tracking';
import { tr } from '../../shared/i18n';
import { ago, dayDiff, hourOf } from './words';

const when = (iso: string) =>
  dayDiff(iso) === 0 ? tr('à {hour}', { hour: hourOf(iso) }) : ago(iso);

export function opensText({ openedAt, lastOpenedAt, opens, maybeOpenedAt }: EmailOpens): string {
  if (openedAt)
    return opens > 1
      ? tr('Ouvert {count} fois, {when}', { count: opens, when: when(lastOpenedAt ?? openedAt) })
      : tr('Ouvert {when}', { when: when(openedAt) });
  return maybeOpenedAt ? tr('Peut-être ouvert') : tr('Pas encore ouvert');
}

/** « 3 e-mails envoyés, il en a ouvert 1 » */
export function opensSummary({ sent, opened, maybe }: SentEmails): string {
  const sentText = tr('{count} {count:e-mail envoyé|e-mails envoyés} d’ici', { count: sent });
  if (opened) return `${sentText}, ${tr('{count} {count:ouvert|ouverts}', { count: opened })}`;
  return `${sentText}, ${maybe ? tr('peut-être ouvert') : tr('jamais ouvert')}`;
}

export function aboutOpens({ openedAt, maybeOpenedAt }: EmailOpens): string {
  if (openedAt) return tr('Son appli mail a affiché le message.');
  return maybeOpenedAt
    ? tr('Son appli mail charge les images toute seule : on ne peut pas savoir s’il l’a lu.')
    : tr('Ou bien son appli mail bloque les images : il l’a peut-être lu quand même.');
}

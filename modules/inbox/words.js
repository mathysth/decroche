/** Comment on dit un message : de qui, à qui, quand, et s'il a été ouvert */
import { ago, date, locale, moment, t, today } from 'decroche';

export const nameOf = ({ name, address }) => name || address || t('Expéditeur inconnu');
/** À qui on a écrit : le premier, et combien d'autres */
export function recipientsOf({ to: [first, ...others] }) {
  if (!first) return t('Sans destinataire');
  return others.length
    ? t('{name} et {count} {count:autre|autres}', { name: nameOf(first), count: others.length })
    : nameOf(first);
}
export const subjectOf = (subject) => subject || t('Sans objet');

const isToday = (iso) => new Date(iso).toDateString() === new Date().toDateString();
/** À droite d'une ligne : l'heure s'il est d'aujourd'hui, le jour sinon */
export function stamp(iso) {
  if (isToday(iso))
    return new Date(iso).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  const thisYear = new Date(iso).getFullYear() === Number(today().slice(0, 4));
  return date(iso, thisYear ? 'dayMonth' : 'short');
}

/** Où en est un e-mail envoyé. `sure` : il l'a ouvert, c'est certain. */
export function openedOf(opens) {
  if (!opens)
    return {
      icon: 'eyeOff',
      text: t('Sans pixel'),
      about: t('Il est parti sans pixel : on ne peut pas savoir s’il a été ouvert.'),
      sure: false,
    };
  const { openedAt, lastOpenedAt, maybeOpenedAt } = opens;
  if (!openedAt)
    return {
      icon: 'clock',
      text: maybeOpenedAt ? t('Peut-être ouvert') : t('Pas encore ouvert'),
      about: maybeOpenedAt
        ? t('Son appli mail charge les images toute seule : on ne peut pas savoir s’il l’a lu.')
        : t('Ou bien son appli mail bloque les images : il l’a peut-être lu quand même.'),
      sure: false,
    };
  const last = lastOpenedAt ?? openedAt;
  const when = isToday(last) ? moment(last) : ago(last);
  return {
    icon: 'eye',
    text:
      opens.opens > 1
        ? t('Ouvert {count} fois, {when}', { count: opens.opens, when })
        : t('Ouvert {when}', { when }),
    about: t('Son appli mail a affiché le message.'),
    sure: true,
  };
}
/** Pour une ligne de la liste */
export function openedNote({ opens }) {
  const { icon, text, sure } = openedOf(opens);
  return { note: text, noteIcon: icon, tone: sure ? 'seen' : null };
}

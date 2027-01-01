/** How we describe a message: from whom, to whom, when, and whether it was opened */
import { ago, date, locale, moment, t, today } from 'decroche';

export const nameOf = ({ name, address }) => name || address || t('Unknown sender');
/** Whom we wrote to: the first one, and how many others */
export function recipientsOf({ to: [first, ...others] }) {
  if (!first) return t('No recipient');
  return others.length
    ? t('{name} and {count} {count:other|others}', { name: nameOf(first), count: others.length })
    : nameOf(first);
}
export const subjectOf = (subject) => subject || t('No subject');

const isToday = (iso) => new Date(iso).toDateString() === new Date().toDateString();
/** On the right of a row: the time if it is from today, the day otherwise */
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

/** Where a sent email stands. `sure`: they opened it, that is certain. */
export function openedOf(opens) {
  if (!opens)
    return {
      icon: 'eyeOff',
      text: t('No pixel'),
      about: t('It was sent without a pixel: there’s no way to know if it was opened.'),
      sure: false,
    };
  const { openedAt, lastOpenedAt, maybeOpenedAt } = opens;
  if (!openedAt)
    return {
      icon: 'clock',
      text: maybeOpenedAt ? t('Maybe opened') : t('Not opened yet'),
      about: maybeOpenedAt
        ? t('Their mail app loads images on its own, so there’s no way to know if they read it.')
        : t('Or their mail app blocks images: they may have read it anyway.'),
      sure: false,
    };
  const last = lastOpenedAt ?? openedAt;
  const when = isToday(last) ? moment(last) : ago(last);
  return {
    icon: 'eye',
    text:
      opens.opens > 1
        ? t('Opened {count} times, {when}', { count: opens.opens, when })
        : t('Opened {when}', { when }),
    about: t('Their mail app displayed the message.'),
    sure: true,
  };
}
/** For a row in the list */
export function openedNote({ opens }) {
  const { icon, text, sure } = openedOf(opens);
  return { note: text, noteIcon: icon, tone: sure ? 'seen' : null };
}

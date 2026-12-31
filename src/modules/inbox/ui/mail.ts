/** Petites aides des écrans de la boîte de réception */
import { reactive } from 'vue';

import { currentLocale, dayDiff, formatter, kept, keptTexts, now, tr } from '../../../sdk/ui';

import type { MailLine, Person } from '../shared/inbox';

export const ROOT = '/inbox';
export const API = '/modules/inbox';

/** Reçus, envoyés, et ce qui n'est pas parti */
export type View = 'inbox' | 'sent' | 'unsent';
export const viewPath = (view: View): string => (view === 'inbox' ? ROOT : `${ROOT}/${view}`);

/** Réponses commencées, gardées dans ce navigateur jusqu'à l'envoi : clé « boîte:message » */
export const drafts = keptTexts('inbox-replies');

/** Le nouvel e-mail commencé : un seul à la fois */
export const newMail = kept('inbox-new', (value) => {
  const text = (value ?? {}) as Partial<Record<'to' | 'subject' | 'body', unknown>>;
  const read = (key: 'to' | 'subject' | 'body') => {
    const { [key]: found } = text;
    return typeof found === 'string' ? found : '';
  };
  return { to: read('to'), subject: read('subject'), body: read('body') };
});
export const NEW_MAIL = `${ROOT}/new`;

/** Changé depuis l'ouverture de la page : vaut aussitôt pour tous les messages affichés de cette personne */
export const imagesChoice = reactive(new Map<string, boolean>());

export const nameOf = ({ name, address }: Person): string =>
  name || address || tr('Expéditeur inconnu');
/** À qui on a écrit : le premier, et combien d'autres */
export const recipientsOf = ({ to }: Pick<MailLine, 'to'>): string => {
  const [first, ...others] = to;
  if (!first) return tr('Sans destinataire');
  return others.length
    ? tr('{name} et {count} {count:autre|autres}', { name: nameOf(first), count: others.length })
    : nameOf(first);
};
export const subjectOf = (subject: string): string => subject || tr('Sans objet');
/** Un seul « Re: », quel que soit le nombre d'allers-retours */
export const replySubject = (subject: string): string =>
  `Re: ${subject.replace(/^\s*(re\s*:\s*)+/i, '')}`.trim();

/** À droite d'une ligne : l'heure s'il est d'aujourd'hui, le jour sinon */
export function stamp(iso: string): string {
  const fmt = formatter(currentLocale());
  if (dayDiff(iso) === 0) return fmt.time(iso);
  const thisYear = new Date(iso).getFullYear() === now.value.getFullYear();
  return fmt.date(
    iso,
    thisYear
      ? { day: 'numeric', month: 'short' }
      : { day: '2-digit', month: '2-digit', year: '2-digit' },
  );
}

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
      title: tr('Rien ne part encore'),
      ready: false,
      ...(!admin
        ? { text: tr('Un administrateur doit d’abord ajouter une boîte d’envoi.') }
        : outbox.encryptionReady
          ? {
              text: tr('Il faut une boîte d’envoi.'),
              fix: { to: '/settings/mailboxes/new', label: tr('Ajouter une boîte') },
            }
          : {
              text: tr('Il manque la clé qui protège les mots de passe des boîtes.'),
              fix: { to: '/settings/mailboxes', label: tr('Voir comment faire') },
            }),
    };
  if (settings.paused)
    return {
      title: tr('C’est en pause'),
      text: tr('Les e-mails prévus attendent. Les réponses, elles, sont toujours lues.'),
      ready: active.length > 0,
    };
  if (!active.length)
    return {
      title: tr('Rien ne part'),
      text: tr('{count:La boîte d’envoi est|Toutes les boîtes d’envoi sont} en pause.', {
        count: mailboxes.length,
      }),
      ...(admin && { fix: { to: '/settings/mailboxes', label: tr('Voir les boîtes') } }),
      ready: false,
    };
  if (settings.dryRun) {
    const real = scheduled.filter((email) => !email.dryRun).length;
    return {
      title: tr('Mode essai'),
      text: real
        ? tr(
            'Ce que tu valides ne part pas vraiment, sauf {count} {count:e-mail validé|e-mails validés} avant.',
            { count: real },
          )
        : tr('Ce que tu valides suit son chemin, mais rien ne part vraiment.'),
      ready: true,
    };
  }
  const next = scheduled[0];
  return {
    title: tr('Ça part tout seul'),
    text: next?.scheduledFor
      ? tr('Prochain départ {when}, pour {name}.', {
          when: when(next.scheduledFor),
          name: next.leadName,
        })
      : pending.length
        ? tr(
            'Rien de prévu : {count:l’e-mail ci-dessous attend|les e-mails ci-dessous attendent} ton accord.',
            { count: pending.length },
          )
        : tr('Rien de prévu. Les e-mails que tu prépares pour un client arrivent ici.'),
    ready: true,
  };
}

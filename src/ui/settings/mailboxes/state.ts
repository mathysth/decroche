/** Une boîte d'envoi en une phrase : ce qu'elle fait aujourd'hui, ou ce qui cloche */
import type { MailboxView } from '../../../shared/outbox';
import { tr, trServer, withColon } from '../../../shared/i18n';

export interface MailboxState {
  text: string;
  /** Il faut s'en occuper */
  broken: boolean;
}

const sentToday = (sent: number, cap: number): string =>
  tr('{sent} {sent:parti|partis} aujourd’hui sur {cap} au plus', { sent, cap });

/**
 * Un test raté compte jusqu'au prochain test ; la lecture des réponses, elle, repasse toutes les cinq minutes, même en
 * pause : une boîte arrêtée qu'on n'arrive plus à lire reste un problème.
 */
export function mailboxState(box: MailboxView): MailboxState {
  const { active, lastCheck, lastPoll } = box;
  const problem = (label: string, message: string | null) => ({
    text: message ? `${withColon(label)} ${trServer(message)}` : label,
    broken: true,
  });
  if (lastCheck && !lastCheck.ok)
    return active
      ? problem(tr('Le dernier test a échoué'), lastCheck.message)
      : { text: tr('En pause : le dernier test a échoué'), broken: false };
  if (lastPoll && !lastPoll.ok)
    return problem(
      active
        ? tr('On n’arrive pas à lire ses réponses')
        : tr('En pause, et on n’arrive pas à lire ses réponses'),
      lastPoll.message,
    );
  if (!active) return { text: tr('En pause'), broken: false };
  if (!lastCheck) return { text: tr('Pas encore testée'), broken: false };
  return { text: sentToday(box.sentToday, box.capToday), broken: false };
}

/** Toutes les boîtes d'un coup d'œil : celle qui cloche d'abord, sinon le total du jour */
export function mailboxesState(boxes: MailboxView[]): MailboxState & { title: string } {
  const broken = boxes.find((box) => mailboxState(box).broken);
  const [only] = boxes;
  if (broken) return { title: broken.address, ...mailboxState(broken) };
  if (boxes.length === 1) return { title: only!.address, ...mailboxState(only!) };
  const active = boxes.filter((box) => box.active);
  const total = (count: (box: MailboxView) => number) =>
    active.reduce((sum, box) => sum + count(box), 0);
  return {
    title: tr('{count} boîtes d’envoi', { count: boxes.length }),
    text: active.length
      ? sentToday(
          total((box) => box.sentToday),
          total((box) => box.capToday),
        )
      : tr('En pause'),
    broken: false,
  };
}

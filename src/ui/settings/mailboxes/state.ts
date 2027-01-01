/** A sending mailbox in one sentence: what it does today, or what is wrong */
import type { MailboxView } from '../../../shared/outbox';
import { tr, trServer, withColon } from '../../../shared/i18n';

export interface MailboxState {
  text: string;
  /** Needs attention */
  broken: boolean;
}

const sentToday = (sent: number, cap: number): string =>
  tr('{sent} sent today, out of {cap} at most', { sent, cap });

/**
 * A failed test counts until the next test; reading replies runs again every five minutes, even when paused: a stopped
 * mailbox that can no longer be read is still a problem.
 */
export function mailboxState(box: MailboxView): MailboxState {
  const { active, lastCheck, lastPoll } = box;
  const problem = (label: string, message: string | null) => ({
    text: message ? `${withColon(label)} ${trServer(message)}` : label,
    broken: true,
  });
  if (lastCheck && !lastCheck.ok)
    return active
      ? problem(tr('The last test failed'), lastCheck.message)
      : { text: tr('Paused: the last test failed'), broken: false };
  if (lastPoll && !lastPoll.ok)
    return problem(
      active ? tr('Its replies can’t be read') : tr('Paused, and its replies can’t be read'),
      lastPoll.message,
    );
  if (!active) return { text: tr('Paused'), broken: false };
  if (!lastCheck) return { text: tr('Not tested yet'), broken: false };
  return { text: sentToday(box.sentToday, box.capToday), broken: false };
}

/** All mailboxes at a glance: the one with a problem first, otherwise the day's total */
export function mailboxesState(boxes: MailboxView[]): MailboxState & { title: string } {
  const broken = boxes.find((box) => mailboxState(box).broken);
  const [only] = boxes;
  if (broken) return { title: broken.address, ...mailboxState(broken) };
  if (boxes.length === 1) return { title: only!.address, ...mailboxState(only!) };
  const active = boxes.filter((box) => box.active);
  const total = (count: (box: MailboxView) => number) =>
    active.reduce((sum, box) => sum + count(box), 0);
  return {
    title: tr('{count} sending mailboxes', { count: boxes.length }),
    text: active.length
      ? sentToday(
          total((box) => box.sentToday),
          total((box) => box.capToday),
        )
      : tr('Paused'),
    broken: false,
  };
}

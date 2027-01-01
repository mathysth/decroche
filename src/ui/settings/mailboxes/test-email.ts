/** A real e-mail to yourself, even in test mode: does it arrive, and under what name */
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { ask, toast } from '../../feedback';
import { me } from '../../session';

export async function askTestEmail(): Promise<string | null> {
  const address = await ask({
    title: tr('Send yourself an email'),
    message: tr('It really goes out, even in test mode.'),
    input: { label: tr('Your address'), value: me.value?.email ?? '' },
    confirmLabel: tr('Send'),
  });
  return address?.trim() || null;
}

/** Sent: what is needed to then ask whether it was opened */
export interface TestEmail {
  boxId: number;
  to: string;
  messageId: string;
}

export async function sendTestEmail(boxId: number, to: string): Promise<TestEmail> {
  const { messageId } = await api.post<{ messageId: string }>(
    `/outbox/mailboxes/${boxId}/test-email`,
    { to },
  );
  toast(tr('Sent to {address}. Check your spam folder too.', { address: to }));
  return { boxId, to, messageId };
}

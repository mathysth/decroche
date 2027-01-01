/** A real e-mail to yourself, even in test mode: does it arrive, and under what name */
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { ask, toast } from '../../feedback';
import { me } from '../../session';

export async function askTestEmail(): Promise<string | null> {
  const address = await ask({
    title: tr('T’envoyer un e-mail'),
    message: tr('Il part vraiment, même en mode essai.'),
    input: { label: tr('Ton adresse'), value: me.value?.email ?? '' },
    confirmLabel: tr('Envoyer'),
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
  toast(tr('Envoyé à {address}. Regarde aussi dans les spams.', { address: to }));
  return { boxId, to, messageId };
}

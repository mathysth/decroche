/**
 * Ce qui n'est pas parti : commencé ici et jamais envoyé, à valider, prévu, ou refusé. Les brouillons sont dans ce
 * navigateur, le reste vient des envois automatiques.
 */
import { computed, ref, type Ref } from 'vue';

import {
  api,
  errorMessage,
  leadName,
  leads,
  momentInText,
  richTextExcerpt,
  tr,
  trServer,
  unsentMail,
  type OutboxResponse,
  type OutgoingEmailView,
} from '../../../sdk/ui';
import type { MailLine } from '../shared/inbox';
import { API, drafts, nameOf, NEW_MAIL, newMail, replySubject, ROOT, subjectOf } from './mail';

export interface UnsentLine {
  key: string;
  to: string;
  name: string;
  photo: string | null;
  subject: string;
  note: string;
  failed?: boolean;
}

export function useUnsent(boxes: Ref<{ id: number; addresses: { address: string }[] }[] | null>) {
  const outbox = ref<OutboxResponse | null>(null);
  /** Messages reçus auxquels on a commencé à répondre, par « boîte:message » */
  const answered = ref<Record<string, MailLine>>({});
  const error = ref<string | null>(null);

  async function load(): Promise<void> {
    try {
      const byBox = (boxes.value ?? []).map(({ id }) => ({
        id,
        uids: Object.keys(drafts.value)
          .filter((key) => key.startsWith(`${id}:`))
          .map((key) => key.slice(`${id}:`.length))
          .slice(0, 100),
      }));
      const [sending, ...lines] = await Promise.all([
        api.get<OutboxResponse>('/outbox'),
        ...byBox
          .filter(({ uids }) => uids.length)
          .map(async ({ id, uids }) =>
            (await api.get<MailLine[]>(`${API}/${id}/lines?uids=${uids.join()}`)).map(
              (line) => [`${id}:${line.uid}`, line] as const,
            ),
          ),
      ]);
      outbox.value = sending;
      answered.value = Object.fromEntries(lines.flat());
      error.value = null;
    } catch (e) {
      error.value = errorMessage(e);
    }
  }

  const byId = computed(() => new Map(leads.value.map((lead) => [lead.id, lead])));
  const planned = (email: OutgoingEmailView, note: string, failed = false): UnsentLine => ({
    key: `outgoing:${email.id}`,
    to: `/clients/${email.leadId}`,
    name: email.leadName,
    photo: byId.value.get(email.leadId)?.photo ?? null,
    subject: email.subject,
    note,
    failed,
  });
  /** D'une de ses adresses, ou pas encore attribué à une boîte */
  const mine = ({ mailbox }: OutgoingEmailView): boolean =>
    !mailbox ||
    !!boxes.value?.some((box) => box.addresses.some(({ address }) => address === mailbox.address));

  const groups = computed(() => {
    const replies = Object.entries(answered.value).flatMap(([key, line]): UnsentLine[] => {
      const text = drafts.value[key];
      if (!text?.trim()) return [];
      const lead = line.leadId ? byId.value.get(line.leadId) : null;
      return [
        {
          key,
          to: `${ROOT}/${key.replace(':', '/')}`,
          name: lead ? leadName(lead) : nameOf(line.from),
          photo: lead?.photo ?? null,
          subject: replySubject(subjectOf(line.subject)),
          note: text.trim(),
        },
      ];
    });
    const messages = leads.value.flatMap((lead): UnsentLine[] => {
      const mail = unsentMail(lead.id);
      if (!mail) return [];
      return [
        {
          key: `client:${lead.id}`,
          to: `/clients/${lead.id}`,
          name: leadName(lead),
          photo: lead.photo ?? null,
          subject: subjectOf(mail.subject.trim()),
          note: richTextExcerpt(mail.body),
        },
      ];
    });
    const { to, subject, body } = newMail.value;
    const written: UnsentLine[] = [to, subject, body].some((text) => text.trim())
      ? [
          {
            key: 'new',
            to: NEW_MAIL,
            name: to.trim() || tr('Sans destinataire'),
            photo: null,
            subject: subjectOf(subject.trim()),
            note: body.trim(),
          },
        ]
      : [];
    const { pending = [], scheduled = [], recent = [] } = outbox.value ?? {};
    return [
      {
        title: tr('Échecs'),
        lines: recent
          .filter((email) => email.status === 'failed' && mine(email))
          .map((email) => planned(email, trServer(email.error) || tr('L’envoi a échoué'), true)),
      },
      { title: tr('Brouillons'), lines: [...written, ...replies, ...messages] },
      {
        title: tr('À valider'),
        lines: pending.filter(mine).map((email) => planned(email, tr('Attend ton accord'))),
      },
      {
        title: tr('Prévus'),
        lines: scheduled
          .filter(mine)
          .map((email) =>
            planned(
              email,
              !email.scheduledFor || new Date(email.scheduledFor) <= new Date()
                ? tr('Part dès que possible')
                : tr('Part {when}', { when: momentInText(email.scheduledFor) }),
            ),
          ),
      },
    ].filter(({ lines }) => lines.length);
  });
  const count = computed(() => groups.value.reduce((sum, { lines }) => sum + lines.length, 0));
  return { groups, count, ready: computed(() => !!outbox.value), error, load };
}

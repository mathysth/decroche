/**
 * Ce qui n'est pas parti : commencé ici et jamais envoyé, à valider, prévu, ou refusé. Les brouillons sont dans ce
 * navigateur, le reste vient des envois automatiques.
 */
import { computed, ref } from 'vue';
import { core, moment, t } from 'decroche';

import { replySubject } from './address.js';
import { replies, written } from './store.js';
import { nameOf, subjectOf } from './words.js';

export function useUnsent(boxes) {
  const waiting = ref(null);
  /** Commencés dans la conversation d'un client */
  const toClients = ref([]);
  /** Messages reçus auxquels on a commencé à répondre, par « boîte:message » */
  const answered = ref({});
  const error = ref('');

  async function answeredIn({ id: boxId }) {
    const uids = Object.keys(replies.value)
      .filter((key) => key.startsWith(`${boxId}:`))
      .map((key) => Number(key.split(':')[1]))
      .slice(0, 100);
    const lines = uids.length ? await core.mail.lines({ boxId, uids }) : [];
    return lines.map((line) => [`${boxId}:${line.uid}`, line]);
  }
  async function load() {
    try {
      const [emails, drafts, ...lines] = await Promise.all([
        core.mail.waiting(),
        core.ui.mailDrafts(),
        ...(boxes.value ?? []).map(answeredIn),
      ]);
      waiting.value = emails;
      toClients.value = drafts;
      answered.value = Object.fromEntries(lines.flat());
      error.value = '';
    } catch (failure) {
      error.value = failure.message;
    }
  }

  const drafts = computed(() => {
    const { to, subject, body } = written.value;
    return [
      ...([to, subject, body].some((text) => text.trim())
        ? [
            {
              key: 'new',
              to: 'new',
              name: to.trim() || t('Sans destinataire'),
              subject: subjectOf(subject.trim()),
              note: body.trim(),
            },
          ]
        : []),
      ...Object.entries(answered.value)
        .filter(([key]) => replies.value[key]?.trim())
        .map(([key, { client, from, subject }]) => ({
          key,
          to: key.replace(':', '/'),
          name: client?.name ?? nameOf(from),
          subject: replySubject(subjectOf(subject)),
          note: replies.value[key].trim(),
        })),
      ...toClients.value.map(({ clientId, clientName, subject, text }) => ({
        key: `client:${clientId}`,
        to: `/clients/${clientId}`,
        name: clientName,
        subject: subjectOf(subject),
        note: text,
      })),
    ];
  });
  const sending = (state, noteOf) =>
    (waiting.value ?? [])
      .filter((email) => email.state === state)
      .map((email) => ({
        key: `waiting:${email.id}`,
        to: `/clients/${email.clientId}`,
        name: email.clientName,
        subject: email.subject,
        note: noteOf(email),
        tone: state === 'failed' ? 'failed' : null,
      }));

  const groups = computed(() =>
    [
      {
        title: t('Échecs'),
        lines: sending('failed', ({ error }) => error || t('L’envoi a échoué')),
      },
      { title: t('Brouillons'), lines: drafts.value },
      { title: t('À valider'), lines: sending('pending', () => t('Attend ton accord')) },
      {
        title: t('Prévus'),
        lines: sending('scheduled', ({ at }) =>
          !at || new Date(at) <= new Date()
            ? t('Part dès que possible')
            : t('Part {when}', { when: moment(at) }),
        ),
      },
    ].filter(({ lines }) => lines.length),
  );
  const count = computed(() => groups.value.reduce((sum, { lines }) => sum + lines.length, 0));
  return { groups, count, ready: computed(() => !!waiting.value), error, load };
}

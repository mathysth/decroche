/**
 * Les rendez-vous, rentrés à la main : l'invitation part de Google Meet ou d'ailleurs, on recopie ici la date et le lien,
 * et l'agenda de Décroche fait foi. Chaque geste s'annule.
 */
import { ref } from 'vue';

import { tr } from '../../shared/i18n';
import { normalizeUrl } from '../../shared/normalize';
import { safeUrl } from '../../shared/safe-url';
import type { LeadDetail, LeadSummary, Meeting } from '../../shared/types';
import { api, errorMessage } from '../api';
import { ask, toast } from '../feedback';
import { leadName, upsertLead } from '../leads';
import { momentInText } from './words';

/** La fenêtre de saisie, ouverte de n'importe où. `lead` vide : on choisit le client dedans. */
export const meetingDialog = ref<{ lead: LeadSummary | null; meeting: Meeting | null } | null>(
  null,
);
export function openMeeting(lead: LeadSummary | null = null, meeting: Meeting | null = null): void {
  meetingDialog.value = { lead, meeting };
}

type Fields = Omit<Meeting, 'id'>;
async function send(method: 'post' | 'patch', path: string, body: object): Promise<LeadDetail> {
  const detail = await api[method]<LeadDetail>(path, body);
  upsertLead(detail);
  return detail;
}
const pathOf = (leadId: number, meetingId?: number) =>
  `/leads/${leadId}/meetings${meetingId ? `/${meetingId}` : ''}`;

/** On peut coller toute l'invitation : seul le lien compte. « meet.google.com/abc » devient cliquable. */
export function readPlace(text: string): string | null {
  const value = text.trim();
  const link = value.match(/https?:\/\/[^\s<>"]+/i)?.[0];
  if (link) return link;
  return (/^[\w-]+(?:\.[\w-]+)+\/\S+$/.test(value) && normalizeUrl(value)) || value || null;
}
export const linkOf = ({ place }: Meeting): string | null => safeUrl(place);
/** « Google Meet », « Zoom », l'adresse telle quelle, ou le nom du site */
export function placeText(meeting: Meeting): string {
  const link = linkOf(meeting);
  if (!link) return meeting.place ?? '';
  const { hostname } = new URL(link);
  if (hostname === 'meet.google.com') return 'Google Meet';
  if (/(?:^|\.)zoom\.us$/.test(hostname)) return 'Zoom';
  if (/(?:^|\.)teams\.(?:microsoft|live)\.com$/.test(hostname)) return 'Teams';
  return hostname.replace(/^www\./, '');
}

export async function saveMeeting(
  lead: LeadSummary,
  meeting: Meeting | null,
  fields: Fields,
): Promise<void> {
  await send(meeting ? 'patch' : 'post', pathOf(lead.id, meeting?.id), fields);
  toast(
    tr('Rendez-vous avec {name} {when}', {
      name: leadName(lead),
      when: momentInText(fields.at),
    }),
  );
}

async function attempt(gesture: () => Promise<void>): Promise<void> {
  try {
    await gesture();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
const undo = (gesture: () => Promise<unknown>) => ({
  label: tr('Annuler'),
  run: () =>
    void attempt(async () => {
      await gesture();
      toast(tr('C’est annulé'));
    }),
});

/** Il a eu lieu : ce qu'on en a retenu rejoint la conversation */
export async function meetingHeld(lead: LeadSummary, meeting: Meeting): Promise<void> {
  const summary = await ask({
    title: tr('Comment s’est passé le rendez-vous ?'),
    input: { label: tr('Ce qu’il faut retenir (facultatif)'), value: '', maxLength: 2000 },
    confirmLabel: tr('Noter le rendez-vous'),
  });
  if (summary !== null) await settle(lead, meeting, 'held', summary.trim());
}
export const meetingMissed = (lead: LeadSummary, meeting: Meeting): Promise<void> =>
  settle(lead, meeting, 'missed');
const settle = (
  lead: LeadSummary,
  meeting: Meeting,
  status: 'held' | 'missed',
  summary = '',
): Promise<void> =>
  attempt(async () => {
    const path = pathOf(lead.id, meeting.id);
    await send('patch', path, { status, summary });
    toast(
      status === 'held' ? tr('Rendez-vous noté') : tr('C’est noté, il n’est pas venu'),
      'ok',
      undefined,
      undo(() => send('patch', path, { status: 'planned' })),
    );
  });

export const removeMeeting = (lead: LeadSummary, meeting: Meeting): Promise<void> =>
  attempt(async () => {
    upsertLead(await api.delete<LeadDetail>(pathOf(lead.id, meeting.id)));
    const { at, place, contactName, note } = meeting;
    toast(
      tr('Rendez-vous retiré'),
      'ok',
      undefined,
      undo(() => send('post', pathOf(lead.id), { at, place, contactName, note })),
    );
  });

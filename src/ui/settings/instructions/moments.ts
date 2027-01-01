/** What the AI does for you, arranged by moment of work and said in our words. Modules add their steps (`ai.steps`). */
import type { AiInstruction, AiMoment, AiPromptId } from '../../../shared/ai-instructions';
import { tr, trServer } from '../../../shared/i18n';

export interface Job {
  id: AiPromptId | (string & {});
  label: string;
  text: string;
  /** A possible instruction, shown in the empty field */
  example: string;
}

interface Moment {
  key: AiMoment;
  title: string;
  jobs: Job[];
}
const MOMENTS: Moment[] = [
  {
    key: 'call',
    title: tr('When you call'),
    jobs: [
      {
        id: 'call_script',
        label: tr('The call script'),
        text: tr('What you say on the phone, from hello to answering objections.'),
        example: tr('Always offer to call back on Thursday afternoon.'),
      },
    ],
  },
  {
    key: 'write',
    title: tr('When it writes for you'),
    jobs: [
      {
        id: 'email_variants',
        label: tr('The four emails of the sequence'),
        text: tr('Three versions of the first email, of the follow-ups and of the last message.'),
        example: tr('Eight lines at most. Never mention Instagram.'),
      },
      {
        id: 'free_email',
        label: tr('The emails you ask for'),
        text: tr('A website, a follow-up, a reply: whatever you tell it to write.'),
        example: tr('For a website, always offer a ten-minute call.'),
      },
    ],
  },
  {
    key: 'search',
    title: tr('When it looks for places'),
    jobs: [],
  },
  {
    key: 'read',
    title: tr('When it reads'),
    jobs: [
      {
        id: 'extraction',
        label: tr('Reading a client’s website'),
        text: tr(
          'It builds their profile from it: what they do, their contact details, their photos.',
        ),
        example: tr('Always write down the hourly price.'),
      },
    ],
  },
  {
    key: 'review',
    title: tr('When it takes stock'),
    jobs: [],
  },
];

/** With the steps of the modules that are on; a moment where the AI does nothing is not shown */
export const momentsOf = (prompts: readonly AiInstruction[]): Moment[] =>
  MOMENTS.map((moment) => ({
    ...moment,
    jobs: [
      ...moment.jobs,
      ...prompts.flatMap(({ id, step }) =>
        step?.moment === moment.key
          ? [
              {
                id,
                label: trServer(step.label),
                text: trServer(step.text),
                example: trServer(step.example),
              },
            ]
          : [],
      ),
    ],
  })).filter(({ jobs }) => jobs.length);

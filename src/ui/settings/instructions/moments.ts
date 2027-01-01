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
    title: tr('Quand tu appelles'),
    jobs: [
      {
        id: 'call_script',
        label: tr('Le script d’appel'),
        text: tr('Ce que tu dis au téléphone, du bonjour aux réponses aux objections.'),
        example: tr('Propose toujours de rappeler le jeudi après-midi.'),
      },
    ],
  },
  {
    key: 'write',
    title: tr('Quand elle écrit pour toi'),
    jobs: [
      {
        id: 'email_variants',
        label: tr('Les quatre e-mails de la suite'),
        text: tr('Trois versions du premier e-mail, des relances et du dernier message.'),
        example: tr('Huit lignes au plus. Ne parle jamais d’Instagram.'),
      },
      {
        id: 'free_email',
        label: tr('Les e-mails que tu demandes'),
        text: tr('Un site internet, une relance, une réponse : ce que tu lui dis d’écrire.'),
        example: tr('Pour un site internet, propose toujours un appel de dix minutes.'),
      },
    ],
  },
  {
    key: 'search',
    title: tr('Quand elle cherche des lieux'),
    jobs: [],
  },
  {
    key: 'read',
    title: tr('Quand elle lit'),
    jobs: [
      {
        id: 'extraction',
        label: tr('Lire le site d’un client'),
        text: tr('Elle en tire sa fiche : ce qu’il fait, ses coordonnées, ses photos.'),
        example: tr('Note toujours le prix à l’heure.'),
      },
    ],
  },
  {
    key: 'review',
    title: tr('Quand elle fait le point'),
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

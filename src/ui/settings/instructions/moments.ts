/** Ce que l'IA fait pour toi, rangé par moment de travail et dit avec nos mots. Les modules ajoutent leurs étapes (`ai.steps`). */
import type { AiInstruction, AiMoment, AiPromptId } from '../../../shared/ai-instructions';
import { tr, trServer } from '../../../shared/i18n';

export interface Job {
  id: AiPromptId | (string & {});
  label: string;
  text: string;
  /** Une instruction possible, montrée dans le champ vide */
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

/** Avec les étapes des modules allumés ; un moment où l'IA ne fait rien ne se montre pas */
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

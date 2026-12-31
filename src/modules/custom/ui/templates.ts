/** Points de départ : des modules prêts à créer, dans la langue de l'interface. On corrige tout avant, et après. */
import { tr } from '../../../sdk/ui';

import {
  newId,
  TITLE,
  type CustomField,
  type Definition,
  type FieldType,
} from '../shared/definition';

const BLUE = 0;
const GREEN = 2;
const OCHRE = 4;
const ORANGE = 5;
const RED = 6;
const GREY = 10;

type More = Partial<Pick<CustomField, 'help' | 'required' | 'listed'>>;
const field = (type: FieldType, label: string, more: More = {}): CustomField => ({
  id: newId('f'),
  type,
  label,
  ...more,
});
const listed = (type: FieldType, label: string, more: More = {}): CustomField =>
  field(type, label, { listed: true, ...more });
const choice = (label: string, choices: readonly [string, number][]): CustomField => ({
  ...listed('choice', label),
  choices: choices.map(([name, color]) => ({ id: newId('c'), label: name, color })),
});
export const titleField = (label: string): CustomField => ({
  id: TITLE,
  type: 'text',
  label,
  required: true,
  listed: true,
});

export const emptyDefinition = (): Definition => ({
  name: '',
  singular: '',
  plural: '',
  icon: 'folder',
  category: 'follow',
  access: 'team',
  fields: [titleField(tr('Nom'))],
});

export interface Template {
  text: string;
  /** Neuf à chaque fois : deux modules tirés du même modèle ne partagent rien */
  make: () => Definition;
}
export const TEMPLATES: readonly Template[] = [
  {
    text: tr('L’avancement, les dates et le montant de chaque chantier.'),
    make: () => ({
      name: tr('Chantiers'),
      singular: tr('chantier'),
      plural: tr('chantiers'),
      icon: 'home',
      category: 'follow',
      access: 'team',
      fields: [
        titleField(tr('Nom du chantier')),
        listed('client', tr('Client')),
        choice(tr('Avancement'), [
          [tr('À planifier'), GREY],
          [tr('En cours'), BLUE],
          [tr('En attente'), OCHRE],
          [tr('Terminé'), GREEN],
        ]),
        listed('date', tr('Début')),
        field('date', tr('Fin prévue')),
        listed('amount', tr('Montant')),
        listed('person', tr('Responsable')),
        field('text', tr('Adresse du chantier')),
        field('long_text', tr('Notes')),
      ],
    }),
  },
  {
    text: tr('Ce que tes clients te signalent, et qui s’en occupe.'),
    make: () => ({
      name: tr('Demandes de support'),
      singular: tr('demande'),
      plural: tr('demandes'),
      icon: 'lifebuoy',
      category: 'follow',
      access: 'team',
      fields: [
        titleField(tr('Sujet')),
        listed('client', tr('Client')),
        choice(tr('État'), [
          [tr('Nouvelle'), RED],
          [tr('En cours'), BLUE],
          [tr('En attente du client'), OCHRE],
          [tr('Résolue'), GREEN],
        ]),
        choice(tr('Urgence'), [
          [tr('Basse'), GREY],
          [tr('Normale'), BLUE],
          [tr('Haute'), RED],
        ]),
        listed('person', tr('Suivie par')),
        listed('date', tr('Reçue le')),
        field('long_text', tr('Description')),
        field('link', tr('Lien utile')),
      ],
    }),
  },
  {
    text: tr('Ce que tu as prêté, à qui, et quand ça revient.'),
    make: () => ({
      name: tr('Matériel prêté'),
      singular: tr('prêt'),
      plural: tr('prêts'),
      icon: 'package',
      category: 'follow',
      access: 'team',
      fields: [
        titleField(tr('Matériel')),
        listed('client', tr('Client')),
        listed('date', tr('Prêté le')),
        listed('date', tr('À rendre le')),
        listed('boolean', tr('Rendu')),
        field('text', tr('Numéro de série')),
        field('amount', tr('Caution')),
        field('long_text', tr('Notes')),
      ],
    }),
  },
  {
    text: tr('Ceux qui t’envoient des clients, et ce que vous avez convenu.'),
    make: () => ({
      name: tr('Partenaires'),
      singular: tr('partenaire'),
      plural: tr('partenaires'),
      icon: 'users',
      category: 'prospect',
      access: 'team',
      fields: [
        titleField(tr('Nom')),
        choice(tr('État'), [
          [tr('À contacter'), GREY],
          [tr('En discussion'), ORANGE],
          [tr('Actif'), GREEN],
          [tr('Arrêté'), RED],
        ]),
        listed('text', tr('Contact')),
        listed('email', tr('Adresse e-mail')),
        listed('phone', tr('Téléphone')),
        field('link', tr('Site')),
        field('number', tr('Commission (%)')),
        field('long_text', tr('Ce qu’on a convenu')),
      ],
    }),
  },
  {
    text: tr('Les personnes qui veulent te rejoindre, de la candidature à la réponse.'),
    make: () => ({
      name: tr('Candidatures'),
      singular: tr('candidature'),
      plural: tr('candidatures'),
      icon: 'user',
      category: 'manage',
      access: 'own',
      fields: [
        titleField(tr('Nom')),
        listed('text', tr('Poste')),
        choice(tr('Étape'), [
          [tr('Reçue'), GREY],
          [tr('Entretien'), BLUE],
          [tr('Essai'), ORANGE],
          [tr('Acceptée'), GREEN],
          [tr('Refusée'), RED],
        ]),
        listed('date', tr('Reçue le')),
        listed('person', tr('Suivie par')),
        field('email', tr('Adresse e-mail')),
        field('phone', tr('Téléphone')),
        field('link', tr('CV en ligne')),
        field('long_text', tr('Notes')),
      ],
    }),
  },
];

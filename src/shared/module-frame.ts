/**
 * Ce que se disent la page isolée d'un module et l'application autour. L'application vérifie l'expéditeur ; la page isolée,
 * qui n'a pas d'origine, ne peut parler à personne d'autre.
 */
import type { CorePermission } from './core.js';
import type { LocaleTexts } from './i18n.js';

/** Ce que la page isolée exécute, déjà compilé */
export interface AppCode {
  js: string;
  css: string;
  /** Il n'entend que les événements qu'il a le droit de lire */
  permissions: CorePermission[];
  /** Ses traductions, `locales/en.json` */
  texts?: LocaleTexts;
}

export interface FrameContext {
  locale: 'fr' | 'en';
  /** Page demandée : `page:` suivi de sa fin d'adresse, `client` ou `found` */
  view: string;
  /** Ce qui suit la page dans l'adresse : /m/chantiers/detail/12 → ['12'] */
  rest: string[];
  query: Record<string, string>;
  client: { id: number; name: string } | null;
  /** La vue `client` a un onglet entier : elle est faite comme une page */
  tab?: boolean;
  /** L'entreprise trouvée par une recherche, avant qu'elle devienne un client, et ensuite */
  found: { id: number; clientId: number | null } | null;
  /** La vente où est le bloc `sale` */
  sale: { id: number; clientId: number | null; clientName: string } | null;
  /** La liste d'une page à deux colonnes (<Split>) */
  split?: { width: number; collapsed: boolean };
  settings: Record<string, string | number | boolean>;
  /** La personne peut changer ce module : un crayon à côté du titre y mène */
  editable: boolean;
}

export type ToFrame =
  | { type: 'start'; code: AppCode; context: FrameContext; kept: Record<string, unknown> }
  | { type: 'move'; context: FrameContext }
  /** Ce qu'il garde dans ce navigateur (`kept`) a changé dans un autre onglet */
  | { type: 'kept'; key: string; value: unknown }
  /** Un bloc dans une page : où il se dessine dans son cadre, large comme l'écran */
  | { type: 'place'; left: number; top: number; width: number }
  | { type: 'answer'; id: number; ok: true; value: unknown }
  | { type: 'answer'; id: number; ok: false; error: string }
  | { type: 'event'; name: string; clientId: number | null; data: unknown };

export type FromFrame =
  | { type: 'ready' }
  /** Dessiné une première fois sans erreur */
  | { type: 'shown' }
  | { type: 'height'; height: number }
  /** Une liste ou une fenêtre est ouverte : il lui faut tout l'écran */
  | { type: 'over'; on: boolean }
  | { type: 'error'; message: string; where: string | null }
  | { type: 'call'; id: number; method: string; input: unknown }
  /** ⌘K et les autres raccourcis de l'application */
  | { type: 'key'; key: string; meta: boolean; ctrl: boolean; shift: boolean };

/** Ce que fait l'application autour, sans passer par le serveur */
export const UI_METHODS = [
  {
    name: 'files.upload',
    about:
      'Garde un fichier choisi avec <input type="file"> ou glissé dans la page : 25 Mo au plus, n’importe quel type. Le relire, le renommer, le supprimer : core.files.',
    input: '{ file: File | Blob; name?: string /* celui du fichier sinon */; clientId?: number }',
    returns:
      '{ id: number; name: string; size: number; clientId: number | null; addedBy: { id: number; name: string } | null; addedAt: string }',
  },
  {
    name: 'ui.toast',
    about:
      'Un message court en bas de l’écran. Avec undo, il porte un bouton « Annuler » et la réponse dit si on a cliqué dessus ; action : le même bouton, avec ce mot.',
    input: '{ text: string; tone?: "ok" | "danger"; undo?: boolean; action?: string }',
    returns: 'void | boolean',
  },
  {
    name: 'ui.confirm',
    about: 'Pose une question avant ce qui ne se rattrape pas ; vrai si la personne accepte.',
    input: '{ title: string; text?: string; yes?: string; danger?: boolean }',
    returns: 'boolean',
  },
  {
    name: 'ui.go',
    about:
      'Change de page. « stats » ou « detail/12 » : une page du module ; « ./ » : la première. « ?month=2026-03 » : la même, avec ce choix dans l’adresse (à lire dans usePlace().query). « /clients/12 », « /sales » : une page de Décroche. `replace` : sans étape de plus pour « Précédent ».',
    input: '{ to: string; replace?: boolean }',
    returns: 'void',
  },
  {
    name: 'ui.open',
    about: 'Ouvre un site dans un nouvel onglet, après un clic. Demande la permission « web ».',
    input: '{ url: string }',
    returns: 'void',
  },
  {
    name: 'ui.reveal',
    about:
      'Dans le bloc `found` : déplie la partie où il est, quand il a déjà quelque chose à montrer.',
    input: '{}',
    returns: 'void',
  },
  {
    name: 'ui.pickClient',
    about: 'Fait choisir un client dans une fenêtre ; null si la personne ferme.',
    input: '{ title?: string /* « Le contrat est pour qui ? » */ }',
    returns: '{ id: number; name: string; email: string | null } | null',
  },
  {
    name: 'ui.addClient',
    about:
      'Ouvre « Ajouter un client », déjà rempli. Une fois ajouté, ou s’il est déjà connu, sa page s’ouvre. Demande « clients:write ».',
    input: '{ name?: string; email?: string }',
    returns: 'void',
  },
  {
    name: 'ui.addSale',
    about:
      'Fait noter une vente à un client dans la fenêtre de Décroche ; null si la personne ferme. `yes` : le bouton. Demande « sales:write ».',
    input: '{ clientId: number; title?: string; yes?: string }',
    returns: '{ id: number } | null',
  },
  {
    name: 'ui.addPayment',
    about:
      'Fait noter un paiement reçu pour une vente ; vrai si c’est fait. Demande « sales:write » et un administrateur.',
    input: '{ saleId: number }',
    returns: 'boolean',
  },
  {
    name: 'ui.editSeller',
    about:
      'Fait remplir les coordonnées de l’équipe, à relire avec sales.seller ; vrai si c’est fait. Demande « sales:write » et un administrateur.',
    input: '{}',
    returns: 'boolean',
  },
  {
    name: 'ui.writeEmail',
    about:
      'Ouvre la conversation d’un client avec cet e-mail prêt à relire : la personne le corrige et l’envoie elle-même. Refusé s’il ne veut plus être contacté. `email.sent` dit qu’il est parti. Demande « clients:write ».',
    input: '{ clientId: number; subject: string; body: string }',
    returns: 'void',
  },
  {
    name: 'ui.mailDrafts',
    about:
      'Les messages commencés pour des clients depuis ce navigateur, et pas encore envoyés. Demande « mail:read ».',
    input: '{}',
    returns: '{ clientId: number; clientName: string; subject: string; text: string }[]',
  },
  {
    name: 'ui.openFile',
    about:
      'Enregistre sur l’ordinateur un fichier de core.files, ou une pièce jointe de mail.get : « index » est son numéro dans files.',
    input:
      '{ id: number } | { mail: { boxId: number; folder: "inbox" | "sent"; uid: number; index: number } }',
    returns: 'void',
  },
  {
    name: 'ui.viewFile',
    about:
      'Montre en grand un fichier de core.files, ou une pièce jointe (mail, comme ui.openFile), sans l’enregistrer : PDF, images, Excel, texte. Pour les autres, propose de l’enregistrer.',
    input: '{ id?: number; mail?: …; name: string; size: number }',
    returns: 'void',
  },
  {
    name: 'ui.download',
    about: 'Enregistre un fichier texte (CSV, JSON…) sur l’ordinateur.',
    input: '{ name: string; content: string; type?: string }',
    returns: 'void',
  },
  {
    name: 'ui.copy',
    about: 'Copie un texte.',
    input: '{ text: string }',
    returns: 'void',
  },
] as const;

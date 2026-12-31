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
  /** L'entreprise trouvée par une recherche, avant qu'elle devienne un client, et ensuite */
  found: { id: number; clientId: number | null } | null;
  settings: Record<string, string | number | boolean>;
  /** La personne peut changer ce module : un crayon à côté du titre y mène */
  editable: boolean;
}

export type ToFrame =
  | { type: 'start'; code: AppCode; context: FrameContext }
  | { type: 'move'; context: FrameContext }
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
    name: 'ui.toast',
    about: 'Un message court en bas de l’écran.',
    input: '{ text: string; tone?: "ok" | "danger" }',
    returns: 'void',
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
    input: '{}',
    returns: '{ id: number; name: string } | null',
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

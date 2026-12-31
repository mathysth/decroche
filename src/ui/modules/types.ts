/**
 * Ce qu'un module peut ajouter à l'interface. Tout est facultatif sauf `id`. Rien n'est lu tant que le module
 * est éteint, et le noyau ne connaît aucun module par son nom. Côté serveur : src/server/modules/types.ts.
 */
import type { Component } from 'vue';
import type { RouteRecordRaw } from 'vue-router';

import type { AuditEntry } from '../../shared/audit';
import type { Sale } from '../../shared/sales';
import type { SpaceCategory } from '../../shared/spaces';
import type { AiTask, AppSettings, LeadDetail, LeadEvent, LeadSummary } from '../../shared/types';
import type { IconName } from '../components/Icon.vue';
import type { SectionEntry } from '../layout/layout';

export interface MenuLink {
  label: string;
  to: string;
}

/**
 * Une page dans le menu. Elle est dans `routes`, à la même adresse. Son espace de départ est la `category` du manifeste ;
 * sans elle, la page est dans « Tout ».
 */
export interface NavPage {
  /** /weather : c'est aussi sa clé pour la ranger */
  to: string;
  label: string;
  icon: IconName;
  /** L'espace où elle va, si ce n'est pas celui de son module */
  category?: SpaceCategory;
  /** Place de départ dans son espace : après cette page (clients, find, sales…), la première qui existe ; à la fin sinon */
  after?: string | readonly string[];
  /** Autres mots qui y mènent dans la recherche ⌘K */
  words?: string;
  /** Un travail y tourne : ce qu'on en dit à un lecteur d'écran, à côté de la roue. Null : rien */
  busy?: () => string | null;
  /** Faux : l'entrée n'a pas de sens pour cette personne. La page, elle, se protège côté serveur. */
  shown?: () => boolean;
}

/** D'où viennent de nouveaux clients : le bouton des listes vides, et une ligne de ⌘K. Sinon, l'import d'un fichier. */
export interface MoreClients {
  to: string;
  icon: IconName;
  /** « Trouver d'autres clients » */
  label: string;
  /** Tant qu'il n'y a personne : « Trouver mes premiers clients » */
  firstLabel: string;
  /** Dans ⌘K : « Chercher de nouveaux clients » */
  command: string;
  words?: string;
}

/** Une clé rangée sur le serveur, dans Réglages → Modèles et budget. Jamais sa valeur. */
export interface ServerKey {
  env: string;
  /** Chez qui on la demande */
  name: string;
  use: string;
  /** Où la créer */
  url?: string;
}

/** Un travail de l'IA dont le modèle se choisit */
export interface AiTaskRow {
  task: AiTask;
  label: string;
  hint: string;
}

/** Un panneau à droite de la page en cours, avec son bouton et son raccourci. Le composant émet `close`. */
export interface SidePanel {
  /** Sur le bouton : « Demander à l'assistant » */
  label: string;
  icon: IconName;
  /** Une lettre, avec ⌘ ou Ctrl. K est pris. */
  shortcut: string;
  component: Component;
  /** Page qui montre déjà la même chose en grand */
  page?: string;
}

/** Une ligne de la recherche ⌘K */
export interface Command {
  key: string;
  label: string;
  icon: IconName;
  to?: string;
  run?: () => void;
}

/** Un bloc sur la page « Établissement » d'un client. Le composant lit sa fiche avec `useLead()`. */
export interface LeadCard {
  key: string;
  label: string;
  component: Component;
  /** Place de départ : après ce bloc (contact, follow-up, photos, company, website) */
  after?: string;
  /** Court : dessiné au bas de la carte d'avant plutôt que dans la sienne */
  joins?: boolean;
}

/** Une page de plus sur chaque client : un onglet et une entrée du menu « Autres actions » */
export interface LeadPage {
  /** /clients/12/<path> */
  path: string;
  label: string;
  /** Dans le menu, si l'onglet est trop court pour être compris seul */
  menuLabel?: string;
  /** Place de départ : après cet onglet (info, record, sales, discussion, notes) ; après record sinon */
  after?: string;
  icon: IconName;
  component: Component;
}

/** Une page qui parle d'argent, à l'adresse `to` (/sales/…). Sans `category`, elle va dans l'espace Ventes. */
export interface SalesPage extends SectionEntry {
  component: Component;
  /** Devant son nom dans le menu */
  icon?: IconName;
  /** L'espace où elle va, si ce n'est pas celui de son module */
  category?: SpaceCategory;
  /** Place de départ : après cette page (deals, contracts, refusals…), la première qui existe ; à la fin sinon */
  after?: string | readonly string[];
  /** Pages ouvertes depuis elle : `path` part de son adresse. Un `:id(\\d+)` arrive en nombre. */
  children?: readonly {
    path: string;
    component: Component;
    title: string;
    /** Toujours les mêmes, à la place de ceux de l'adresse */
    props?: Record<string, unknown>;
  }[];
}

/** Une page de plus dans Réglages, à l'adresse `to` (/settings/…), dans le groupe de celle qu'elle suit (`after`) */
export type SettingsPage = Omit<SalesPage, 'icon' | 'category'>;

/** Ce qui empêche de travailler, en haut de l'application, pour un administrateur */
export interface ModuleNotice {
  text: string;
  link: string;
  to: string;
  danger?: boolean;
}

/** Une ligne grise du fil d'un client */
export interface EventLine {
  title: string;
  icon?: IconName;
  text?: string | null;
  danger?: boolean;
}

/** Une colonne de plus dans le tableau, et l'ordre qui va avec */
export interface LeadColumn {
  key: string;
  label: string;
  /** En pixels */
  width: number;
  /** Montrée tant qu'on n'a rien choisi */
  usual?: boolean;
  text: (lead: LeadSummary) => string;
  sort?: {
    /** Null : toujours à la fin */
    value: (lead: LeadSummary) => string | number | null;
    label: string;
    reversed: string;
    /** Le plus grand d'abord */
    largestFirst?: boolean;
  };
}

/**
 * Un filtre de la liste des clients : dans le menu, dans une phrase (« chez Privateaser »), dans une liste enregistrée.
 * Éteint, le module laisse ces listes intactes : son filtre est sans effet jusqu'à son retour.
 */
export interface LeadFilter {
  /** Gardée dans les listes enregistrées, avec le nom du module */
  key: string;
  /** À quel module il est, quand un module en porte d'autres ; celui qui le déclare sinon */
  owner?: string;
  label: string;
  options: () => readonly { value: number | string; label: string; dot?: string }[];
  /** Ce que ce client a, parmi les valeurs de `options` */
  values: (lead: LeadSummary) => readonly (number | string)[];
  /** Compris dans la recherche écrite : « Chez Privateaser » ; le nom seul sinon */
  say?: (name: string) => string;
  /** Dans une adresse : `/clients?competitor=7` */
  param?: string;
  /** Avant la première liste : ce qu'il faut pour `options` */
  load?: () => Promise<void>;
}

/** Un lien que l'IA ou toi posez dans un e-mail ; la vraie adresse est mise à l'envoi (voir EmailToken côté serveur) */
export interface UiEmailToken {
  /** Repère écrit dans le texte gardé : `{{lien_de_la_page}}` */
  token: string;
  /** Ce qu'on lit à la place en écrivant : « [lien de sa page] » */
  words: string;
  /** Dans l'aperçu, tant que le vrai lien n'existe pas */
  pending: string;
  menu: { label: string; icon: IconName };
  canAdd: (lead: LeadDetail) => boolean;
  /** Pourquoi l'e-mail ne peut pas partir avec ce lien */
  problem?: (lead: LeadDetail) => { text: string; link?: MenuLink } | null;
  /** Prévient quand on efface ce lien d'un texte qui l'avait */
  lost?: (lead: LeadDetail) => string | null;
  /** Avant l'envoi : refaire un lien qui manque ou qui a expiré */
  prepare?: (lead: LeadDetail) => Promise<LeadDetail | void>;
  value: (lead: LeadDetail) => string | null;
}

/** Un geste de plus dans le menu d'une vente : il ouvre une page */
export interface SaleLink {
  key: string;
  label: string;
  icon: IconName;
  adminOnly?: boolean;
  /** Ouverte avec `?from=client` ou `?from=deals`, pour savoir où revenir */
  to: string;
}

/** Ce que le journal dit d'un module. Lu même éteint : le passé reste lisible. */
export interface ModuleJournal {
  /** Nom de chaque geste : « Contrat validé » */
  actions?: Readonly<Record<string, string>>;
  /** Nom de chaque valeur (`sale.audited` côté serveur), et comment la lire */
  fields?: Readonly<
    Record<
      string,
      {
        label: string;
        /** Se lit comme ce champ d'une vente : lines, depositPercent, status… */
        like?: string;
        text?: (value: unknown) => string;
      }
    >
  >;
  /** Une phrase de plus, d'après ce qui est noté à côté (`marks`) */
  note?: (entry: AuditEntry) => string | null;
}

/** Sur une photo : une pastille, ou une phrase dans la visionneuse */
export interface PhotoMark {
  tag?: { text: string; tone: 'ok' | 'warn' | 'danger' | 'muted' };
  note?: string;
}

/**
 * Endroits de l'interface où un module pose un composant. Sur un client, le composant lit sa fiche avec `useLead()`.
 * - `lead-nav` : au bout des onglets d'un client
 * - `record-top` : en haut de sa fiche, `RecordSlotProps` et `RecordSlotEmits`
 * - `thread-entry` : dans sa conversation, sous un appel ou une note : `ThreadEntrySlotProps`
 * - `thread-end` : au bout de sa conversation : `ThreadEndSlotProps`
 * - `budget-cells`, `budget-more` : dans Réglages → Modèles et budget, une limite de plus : `BudgetSlotProps`
 * - `sale-card` : sur une vente, dans la fiche du client : `SaleSlotProps` et `SaleSlotEmits`
 * - `modules-actions` : boutons en haut de Réglages → Modules
 * - `modules-top` : au-dessus de la liste des modules, même page
 * - `record-body` : au milieu de sa fiche, pour la corriger : `v-model` du brouillon (`RecordDraft`) et `show`
 */
export type UiSlot =
  | 'lead-nav'
  | 'record-top'
  | 'record-body'
  | 'thread-entry'
  | 'thread-end'
  | 'budget-cells'
  | 'budget-more'
  | 'sale-card'
  | 'modules-actions'
  | 'modules-top'
  | 'module-actions'
  /** Posé par un module dans une de ses pages : « <module>.<nom> », décrit dans son dossier `shared/` */
  | `${string}.${string}`;

/** Phrases d'aide que le noyau affiche à côté d'un champ, si un module a quelque chose à en dire */
export type HintKey =
  | 'phones'
  | 'emails'
  | 'room-prices'
  | 'amenities'
  /** Case à cocher sous une note, et sous la note d'un refus : à quoi l'IA s'en sert */
  | 'ai-note'
  | 'ai-refusal-note';

export interface UiModule {
  /** Le même que celui du manifeste et du dossier */
  id: string;
  leadPages?: readonly LeadPage[];
  leadCards?: readonly LeadCard[];
  navPages?: readonly NavPage[];
  panel?: SidePanel;
  /** Dans ⌘K, sous les clients et les pages. `typed` : ce qui est écrit, jamais vide */
  commands?: (typed: string) => { title: string; entries: Command[] };
  salesPages?: readonly SalesPage[];
  settingsPages?: readonly SettingsPage[];
  saleLinks?: (sale: Sale) => readonly SaleLink[];
  journal?: ModuleJournal;
  /** Pages à part, à leur propre adresse. Module éteint : elles renvoient à l'accueil. */
  routes?: readonly RouteRecordRaw[];
  /** Raccourcis à côté des filtres de la liste des clients */
  listLinks?: readonly (MenuLink & { icon: IconName })[];
  slots?: Partial<Record<UiSlot, Component>>;
  /** Fonctions prêtées aux autres modules : `service('<module>.<nom>')` */
  services?: Partial<DecrocheUiServices>;
  /** Montré dans Réglages → Modules, sous le module : comment le brancher, ses réglages */
  settings?: Component;
  notices?: () => ModuleNotice[];
  /** Au démarrage, toutes les dix secondes et en revenant sur la page : relire ce qui avance tout seul, s'il y a lieu */
  refresh?: () => void;
  moreClients?: MoreClients;
  keys?: () => readonly ServerKey[];
  aiTasks?: readonly AiTaskRow[];
  /** Il note les clients (`lead.score` côté serveur) : la colonne « Score » et son tri se montrent */
  scores?: boolean;
  /** D'où vient ce client, au bas de son établissement, et sa page Google Maps si elle est connue */
  origin?: (lead: LeadDetail) => { link: MenuLink; mapsUrl: string | null } | null;
  hints?: Partial<Record<HintKey, string>>;
  columns?: readonly LeadColumn[];
  filters?: readonly LeadFilter[];
  photoMark?: (lead: LeadDetail, url: string) => PhotoMark | null;
  emailTokens?: readonly UiEmailToken[];
  /** Image ajoutée au premier e-mail automatique, pour l'aperçu */
  emailImage?: (lead: LeadDetail) => Promise<{ url: string; alt: string } | null>;
  thread?: {
    /** Ligne pour un événement du journal ; undefined : il n'est pas à ce module */
    say: (event: LeadEvent) => EventLine | null | undefined;
    /** Déjà dit par une autre ligne. `near` : deux moments à moins de cinq minutes ; `sentAt` : e-mails partis */
    isEcho?: (
      event: LeadEvent,
      context: { lead: LeadDetail; sentAt: string[]; near: (a: string, b: string) => boolean },
    ) => boolean;
  };
  /** À côté de son premier numéro */
  mainPhoneHint?: (lead: LeadDetail) => string | null;
  /** Première phrase au téléphone quand il connaît déjà ton offre. `who` : « Camille » précédé d'une espace, ou vide */
  opening?: (lead: LeadDetail, who: string) => string | null;
  /** Il est client : ce qu'on en dit à la place de « C'est un client. » */
  wonText?: (lead: LeadDetail) => string | null;
  /** Un travail tourne pour lui : sa fiche se relit toute seule jusqu'à la fin */
  isWorking?: (lead: LeadDetail) => boolean;
  /** Il vient de refuser. Renvoie la fiche si elle a changé. */
  onRefused?: (lead: LeadDetail, reason: string) => Promise<LeadDetail | null>;
  /** Une phrase de plus avant de le supprimer */
  deleteWarning?: (lead: LeadDetail) => string | null;
}

export interface RecordSlotProps {
  record: NonNullable<LeadDetail['record']>;
  /** Des changements attendent d'être enregistrés */
  dirty: boolean;
}
export interface RecordSlotEmits {
  /** Montrer un champ de la fiche */
  show: [field: string];
  /** Enregistrer, puis aller à cette adresse */
  leave: [to: string];
}

export interface ThreadEntrySlotProps {
  /** `key` : call-<id> ou event-<id> */
  entry: { key: string; text: string | null };
}
export interface ThreadEndSlotProps {
  view: 'history' | 'notes' | 'mail';
  /** Lignes affichées au-dessus */
  keys: readonly string[];
}

export interface SaleSlotProps {
  sale: Sale;
  /** Un geste est en cours sur cette vente */
  busy: boolean;
}
export interface SaleSlotEmits {
  /** À relire */
  changed: [];
}

export interface BudgetSlotProps {
  values: AppSettings;
  save: (fields: Partial<AppSettings>) => Promise<void>;
}

/** Garde les types sans rien changer : `export default defineUiModule({ … })` */
export const defineUiModule = (module: UiModule): UiModule => module;

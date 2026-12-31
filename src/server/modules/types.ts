/**
 * Ce qu'un module peut brancher côté serveur. Tout est facultatif sauf le manifeste. Le noyau appelle ces
 * points d'entrée seulement quand le module est allumé ; il ne connaît aucun module par son nom.
 */
import type { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';

import type { AiMoment, AiPromptId } from '../../shared/ai-instructions.js';
import type { ModuleEvent, ModuleHooks, ModuleListeners } from '../../shared/module-links.js';
import type {
  AssistantTable,
  LeadBlock,
  ModuleFacts,
  ModuleManifest,
} from '../../shared/modules.js';
import type { EmailContext } from '../../shared/outbox.js';
import type { LeadKind } from '../../shared/trade.js';
import type { QuoteSeller, SalePayment, SaleSchedule } from '../../shared/sales.js';
import type { EmailKind, LeadRecord, PlaceKindInfo, TextLanguage } from '../../shared/types.js';

/** Une étape jouée une seule fois par base, dans l'ordre du tableau. Publiée, elle ne change plus : on en ajoute une. */
export type ModuleMigration = string | ((database: DatabaseSync) => void);

/** Textes de base de l'IA remplaçables : ceux de « Instructions de l'IA », et les aides qui n'ont pas de réglage */
export type PromptId = AiPromptId | 'improve_request' | (string & {});

/** Un filtre de la liste des clients, pour la recherche écrite à l'IA. Même `key` que celui de l'interface (`filters`). */
export interface AiFilter {
  key: string;
  /** Ce qu'il choisit : « concurrents chez qui est le client » */
  about: string;
  /** `scope` : compte dont on ne voit que les clients ; null pour un administrateur */
  options: (scope: number | null) => { id: number | string; name: string }[];
}

/** Il vient de dire non, au téléphone, par e-mail ou d'après toi */
export interface Refusal {
  leadId: number;
  source: 'call' | 'email_reply' | 'manual';
  /** L'appel ou la ligne du journal qui l'a appris */
  callId?: number | null;
  eventId?: number | null;
  /** Ses raisons, si elles sont notées et qu'on peut les faire lire à l'IA */
  note: string | null | undefined;
}

/** Une étape de l'IA propre au module, avec ses réglages dans « Instructions de l'IA ». Lue avec `systemPrompt(id)`. */
export interface AiStep {
  /** Gardé avec tes consignes : il ne change plus */
  id: string;
  language: 'fr' | 'en';
  base: string;
  /** Les consignes tirées de tes choix s'ajoutent après */
  learnedRules?: boolean;
  /** Où la ranger dans la page : quand tu appelles, quand l'IA écrit, cherche, lit ou fait le point */
  moment: AiMoment;
  label: string;
  text: string;
  /** Une consigne possible, montrée dans le champ vide */
  example: string;
}

export interface EmailToken {
  /** Repère écrit dans le texte : `{{lien_de_la_page}}` */
  token: string;
  /** Vraie valeur, demandée au moment de l'envoi. Lève EmailNotReadyError si l'e-mail ne peut pas partir. */
  resolve: (leadId: number) => string | Promise<string>;
  /** Pour l'IA qui écrit un e-mail : ce que donne ce lien. Null : pas utilisable pour ce client. */
  about?: (leadId: number) => string | null;
}

/** Image glissée dans le premier e-mail d'une séquence automatique */
export interface EmailImage {
  url: string;
  width: number;
  height: number;
  linkUrl: string | null;
  alt: Record<TextLanguage, string>;
}

/** Ce qu'un module lit en plus sur le site d'un client, quand un champ simple (`recordFields`) ne suffit pas */
export interface RecordExtractor {
  /** Propriétés demandées à l'IA, à côté de celles du noyau ; chacune se décrit avec `.describe()` */
  schema: z.ZodRawShape;
  /** Sa réponse remise au propre : ce qui part dans la fiche. `keepPhotos` écarte les photos inventées. */
  clean: (
    output: Readonly<Record<string, unknown>>,
    tools: { keepPhotos: (urls: readonly string[], max: number) => string[] },
  ) => Partial<LeadRecord>;
}

export interface ServerModule {
  manifest: ModuleManifest;
  /** Tables du module, préfixées par son identifiant */
  migrations?: readonly ModuleMigration[];
  /** Sous /api/modules/<id>, derrière la session et la protection CSRF */
  routes?: Router;
  /** Sous /api/leads/:id/modules/<id>, une fois vérifié que le compte a accès à ce client (voir leadRouter) */
  leadRoutes?: Router;
  lead?: {
    /** Données du client pour l'interface du module : `lead.modules.<id>` */
    detail?: (leadId: number) => unknown;
    /** Valeurs simples pour la liste : `lead.facts.<id>`. Appelé pour chaque client : une lecture indexée au plus. */
    facts?: (leadId: number) => ModuleFacts | null;
    /** Avant d'afficher sa fiche : rafraîchir ce qui expire. Ne doit jamais bloquer longtemps ni lever. */
    beforeOpen?: (leadId: number) => Promise<void>;
    /** Avant de l'effacer pour de bon, 30 jours après sa suppression : retirer ce qui est gardé ailleurs */
    beforeDelete?: (leadId: number) => Promise<void>;
    /** Il est déjà client grâce à ce module : le suivi ne change plus son étape et ne le relance plus */
    isWon?: (leadId: number) => boolean;
    /** Blocs affichés sur sa fiche sans écrire d'interface */
    blocks?: (leadId: number) => LeadBlock[] | Promise<LeadBlock[]>;
    /** Il refuse. Ce qui est renvoyé (du JSON) revient à `unrefused` si le geste est annulé. Rien ici ne doit lever. */
    refused?: (refusal: Refusal) => unknown;
    unrefused?: (kept: unknown) => void;
    /** Sa note sur 100, pour la colonne « Score » et le tri. Appelé pour chaque client : une lecture indexée au plus. */
    score?: (leadId: number) => number | null;
    /** Bouton d'un de ces blocs */
    runAction?: (leadId: number, actionId: string) => void | Promise<void>;
  };
  /** Ce que le module ajoute à une vente */
  sale?: {
    /** Pour son interface : `sale.modules.<id>`. Appelé pour chaque vente : une lecture indexée au plus. */
    detail?: (saleId: number) => unknown;
    /** Dates de paiement convenues : elles disent ce qui est dû à la place du calcul simple. `asOf` : AAAA-MM-JJ */
    schedule?: (saleId: number, payments: SalePayment[], asOf: string) => SaleSchedule | null;
    /**
     * Ses valeurs, comparées avant et après chaque geste pour le journal, et ce qu'il faut noter à côté. Appelé même
     * éteint : le journal ne perd rien. Leurs noms sont dans l'interface du module (`journal`).
     */
    audited?: (saleId: number) => {
      values: Record<string, unknown>;
      marks?: Record<string, unknown>;
    } | null;
  };
  ai?: {
    /** Remplacent les textes neutres du noyau ; tes consignes et tes réécritures passent toujours après */
    prompts?: Partial<Record<PromptId, string>>;
    /** Étapes ajoutées par le module : leur texte et leurs réglages dans « Instructions de l'IA » */
    steps?: readonly AiStep[];
    /** Filtres que la recherche écrite de la liste des clients peut poser */
    filters?: readonly AiFilter[];
    /** Rôle de chaque e-mail selon la situation */
    emailBrief?: (kind: EmailKind, context: EmailContext) => string;
    /** Dernière retouche d'un e-mail proposé (un lien obligatoire oublié…) */
    finishEmail?: (body: string) => string;
    /** Consignes apprises, ajoutées après les étapes qui les lisent (`learnedRules`), et la page où elles se corrigent */
    learnedRules?: { list: () => string[]; page: string };
    /** Un appel vient de coûter à une recherche. Appelé même éteint : ce qui tourne encore se paie. */
    spent?: (cost: { searchId: number; usd: number; eur: number; webSearches: number }) => void;
    /** Ce qu'on sait du client, ajouté à ce que l'IA lit pour écrire */
    recordFacts?: (record: LeadRecord) => Record<string, unknown>;
    /** Données du module que l'assistant peut lire pour répondre */
    tables?: readonly AssistantTable[];
  };
  record?: RecordExtractor;
  search?: {
    /** Types de lieux proposés dans Réglages → Sources, et comment chaque base ouverte les appelle */
    targets?: readonly PlaceKindInfo[];
    /** Raison d'écarter une fiche d'une base ouverte avant de la vérifier */
    reject?: (candidate: { name: string; kind: string | null }) => string | null;
    /** Anciens mots enregistrés, et les types de lieux qui les remplacent */
    legacyTags?: Readonly<Record<string, readonly string[]>>;
  };
  /**
   * Types d'établissements écrits dans les réglages du module et gardés dans ses tables : le type, et où le trouver dans
   * les bases ouvertes. Relus à chaque usage : garde-les en mémoire. Ceux du manifeste sont fixes.
   */
  businessTypes?: () => readonly { kind: LeadKind; target: PlaceKindInfo }[];
  email?: {
    tokens?: readonly EmailToken[];
    image?: (leadId: number) => EmailImage | null;
  };
  /** Ordres que son interface ajoute à la liste des clients : la recherche par l'IA peut les choisir */
  sorts?: readonly { key: string; description: string }[];
  /** Colonnes ajoutées à l'export complet des clients */
  exportColumns?: readonly {
    header: string;
    value: (leadId: number) => string | number | null | undefined;
  }[];
  /** Valeurs proposées tant que rien n'est réglé */
  defaults?: { senderName?: string; seller?: Partial<QuoteSeller> };
  /** Réagit à ce que le noyau ou un autre module annonce */
  on?: ModuleListeners;
  /** Tout ce qui est annoncé, quel que soit le nom : pour le faire suivre. Sinon, `on`. */
  onAny?: (event: ModuleEvent) => void | Promise<void>;
  /** Fonctions prêtées aux autres modules. Elles tournent pour le compte en cours : vérifie ses droits comme une route. */
  services?: Partial<DecrocheServices>;
  /** Complète une valeur d'un autre module */
  hooks?: ModuleHooks;
  /** Au démarrage, base ouverte ; appelé seulement si le module est allumé */
  start?: (log: (message: string) => void) => void;
  /**
   * Au démarrage et après une restauration : la base peut contenir un travail commencé par un serveur qui n'existe plus.
   * Appelé aussi quand le module est éteint.
   */
  resume?: () => void;
  /** État lu par l'interface du module (`moduleStatus('<id>')`) : configuration présente ou non… Jamais de secret. */
  status?: () => unknown;
}

/** Garde les types sans rien changer : `export default defineServerModule({ … })` */
export function defineServerModule(module: ServerModule): ServerModule {
  return module;
}

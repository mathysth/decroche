/**
 * Consignes de rédaction : script d'appel structuré et trois propositions pour chaque e-mail. Ces textes
 * marchent pour n'importe quelle activité : ce que tu vends vient de « Mon activité », et un module peut les remplacer.
 * Modifiables depuis « Instructions de l'IA ». Fonctions pures, testées dans writer.spec.ts.
 */
import { z } from 'zod';

import { spokeByPhone, type EmailContext } from '../../../shared/outbox.js';
import {
  EMAIL_VARIANTS,
  TEXT_KIND_LABELS,
  type EmailKind,
  type EmailVariant,
  type LeadRecord,
  type TextLanguage,
} from '../../../shared/types.js';
import { sectionFacts } from '../extractor/sections.js';
import { finishEmail, moduleEmailBrief, moduleRecordFacts } from '../../modules/registry.js';

/** Règles communes à tout ce que l'IA écrit pour un client */
export const WRITING_RULES = `Style :
- Naturel, direct, chaleureux, sans jargon marketing, sans emoji, sans points d'exclamation à répétition. Phrases courtes. Vouvoiement en français.
- Ce qu'on vend, son nom et ses avantages viennent seulement du bloc « Activité de l'utilisateur ». S'il manque, reste général et n'invente ni produit, ni fonction, ni promesse. Ne cite aucun prix.
- Mentionne un détail concret tiré de la fiche du client pour montrer qu'on a regardé son site. N'invente aucun détail absent de la fiche.
- Écris dans la langue demandée (fr ou en), avec le même ton et le même contenu.`;

/** Script d'appel : une raison claire, des questions courtes, une seule réponse par objection, un petit pas à la fin */
export const CALL_SCRIPT_PROMPT = `Tu écris le script d'un appel de prospection à froid. L'utilisateur le lit à voix haute, au téléphone, en direct : chaque ligne doit pouvoir se dire telle quelle, d'une traite.

${WRITING_RULES}

Règles de l'appel :
- L'ouverture dit qui appelle (prénom), de quelle entreprise, et annonce tout de suite la raison de l'appel. Jamais de « Comment allez-vous ? » ni de « Je vous dérange ? ».
- Assume l'appel à froid et demande une permission courte, avec une durée, qui laisse le choix.
- Raison de l'appel : un détail réel de sa fiche, puis le problème probable décrit comme une scène de son quotidien, formulé comme une hypothèse (« souvent… »), jamais comme une affirmation sur lui.
- Parle de son problème, pas des fonctionnalités : la solution tient en une phrase.
- Questions ouvertes, neutres et courtes, une seule à la fois.
- Reste détaché : on trie, on ne force pas. Un « ne me rappelez plus » se respecte tout de suite.
- Objections : on accueille d'abord, sans contredire ; puis une phrase de réponse honnête ; puis une question. Jamais de pression.
- La conclusion demande un petit pas : envoyer un e-mail court, ou convenir d'un moment pour en reparler. Puis elle s'arrête.
- Pas de prix chiffré : à « C'est combien ? », dis que le prix dépend de son besoin, puis pose une question.

Forme :
- Une phrase par élément de liste, courte (quinze mots environ au plus), à l'oral.
- opener : exactement 2 variantes d'ouverture, chacune dite en 3 à 5 secondes.
- reason : 2 à 3 phrases : pourquoi lui, avec un détail de sa fiche, et le problème probable.
- discovery : 1 ou 2 questions sur sa façon de faire aujourd'hui.
- value : 2 à 4 phrases adaptées à son activité.
- objections : exactement ces 5, dans cet ordre, avec 2 à 3 phrases de réponse chacune : « Je n'ai pas le temps », « Envoyez-moi un mail », « On a déjà quelqu'un / un outil », « Pas intéressé », « C'est combien ? ».
- close : 2 à 4 phrases, au « vous » : le petit pas proposé et la demande de son adresse e-mail.`;

/**
 * Longueur maximale du corps, en mots, liens et signature non compris. Les prospects lisent en diagonale :
 * au-delà, le message n'est pas lu.
 */
export const EMAIL_MAX_WORDS: Record<EmailKind, number> = {
  email_after_call: 60,
  follow_up: 35,
  follow_up_2: 45,
  last_message: 35,
};

/** Rôle de chaque e-mail dans la séquence */
export const EMAIL_BRIEFS: Record<EmailKind, string> = {
  email_after_call:
    'E-mail envoyé juste après un appel où le client a accepté de recevoir un message. Un merci de quelques mots, ce qu’on propose en une phrase, et le petit pas suivant.',
  follow_up:
    'Relance 1, quelques jours après le premier e-mail resté sans réponse. Deux phrases, sans reproche.',
  follow_up_2:
    'Relance 2, une semaine environ après le premier e-mail. Un seul exemple concret d’usage chez lui, qui n’a pas encore été dit.',
  last_message:
    'Dernier message de la séquence, deux semaines après le premier e-mail. Dis que c’est le dernier. Aucune pression.',
};

const NEVER_SPOKE =
  'On ne s’est jamais parlé : ne parle ni d’appel, ni d’échange, et ne remercie pas. Dis qui tu es et ce que tu proposes en une phrase, puis ce que ça change pour lui.';
const CONTACT_FORM =
  'Aucun appel n’a eu lieu. Le premier message est collé dans le formulaire de contact de son site : dis qui tu es, ce que tu proposes en une phrase, et demande s’il veut en parler. Pas de mise en forme, objet très court. Les relances sont des e-mails qui rappellent ce message en quelques mots.';
const EMAIL_REQUESTED =
  'Au téléphone, le client a demandé qu’on lui écrive. Rappelle-le en quelques mots, sans dire qu’il a accepté quoi que ce soit, puis dis en une ou deux phrases ce que tu proposes.';

/** Rôle de l'e-mail selon ce qui s'est déjà passé avec ce client */
export function emailBrief(kind: EmailKind, context: EmailContext): string {
  const first = kind === 'email_after_call';
  if (context === 'after_call') return EMAIL_BRIEFS[kind];
  if (context === 'email_requested') return first ? EMAIL_REQUESTED : EMAIL_BRIEFS[kind];
  const situation = context === 'first_contact' ? NEVER_SPOKE : CONTACT_FORM;
  return first ? situation : `${EMAIL_BRIEFS[kind]} ${situation}`;
}

/** Ton de chaque proposition */
export const VARIANT_BRIEFS: Record<EmailVariant, string> = {
  short:
    'Courte et directe : la plus courte des trois, environ la moitié du maximum. Le fait, la demande, rien d’autre.',
  warm: 'Chaleureuse : une remarque simple et vraie sur son activité, une seule, sans flatterie.',
  benefit: 'Centrée sur ce que l’offre change pour CE client, tiré de sa fiche, dit en une phrase.',
};

/** Trois e-mails lus en dix secondes */
export const EMAIL_VARIANTS_PROMPT = `Tu écris trois propositions différentes d'un même e-mail de prospection, pour que l'utilisateur choisisse :
${EMAIL_VARIANTS.map((variant) => `- ${variant} : ${VARIANT_BRIEFS[variant]}`).join('\n')}

${WRITING_RULES}

Longueur, la règle la plus importante :
- Le client lit sur son téléphone et doit tout comprendre en dix secondes.
- Le nombre maximum de mots du corps est donné avec chaque e-mail. C'est un plafond, pas un objectif : plus court est mieux.
- Une seule idée et un seul bénéfice par e-mail. Des paragraphes d'une ou deux phrases, des phrases de quinze mots au plus.
- Un seul détail de sa fiche, ou aucun.
- Pas de phrase d'excuse, de transition, de résumé ni de formule de fin (« je reste disponible », « n'hésitez pas », « bien cordialement »).
- Court ne veut pas dire haché : des phrases complètes, avec un verbe.

Format :
- Chaque proposition a un objet et un corps en texte brut (pas de Markdown, pas de HTML). L'objet fait six mots au plus.
- N'invente aucune adresse web. N'en donne une que si elle est écrite dans l'activité de l'utilisateur ou dans sa consigne.
- Une consigne de l'utilisateur, quand il y en a une, prime sur le rôle de l'e-mail et le ton indiqués.
- Signe avec la signature donnée dans l'activité de l'utilisateur, sans autre coordonnée. Sans signature donnée, ne signe pas.
- Les trois propositions diffèrent par l'angle et le ton, pas en devenant plus longues.`;

const Variant = z.object({
  subject: z.string().describe('Objet court'),
  body: z.string().describe('Corps en texte brut'),
});

/** Sortie stricte : six chaînes simples (aucun champ facultatif ni union) */
export const EmailVariantsSchema = z.object({
  short: Variant,
  warm: Variant,
  benefit: Variant,
});
export type EmailVariantsOutput = z.infer<typeof EmailVariantsSchema>;

const Lines = (description: string) => z.array(z.string()).describe(description);

/** Sortie stricte du script d'appel : des listes de chaînes, aucun champ facultatif ni union */
export const CallScriptSchema = z.object({
  opener: Lines('Deux variantes d’ouverture, 3 à 5 secondes chacune'),
  reason: Lines('Raison de l’appel, une phrase par élément'),
  discovery: Lines('Une ou deux questions de découverte'),
  value: Lines('Proposition de valeur adaptée au type, une phrase par élément'),
  objections: z.array(
    z.object({
      objection: z.string().describe('Objection telle que le prospect la dit'),
      answer: Lines('Réponse, une phrase par élément'),
    }),
  ),
  close: Lines('Conclusion : le petit pas proposé, une phrase par élément'),
});

/** Message de l'utilisateur pour le script d'appel */
export function callScriptUserMessage(input: {
  record: LeadRecord;
  language: TextLanguage;
  callNotes: string[];
}): string {
  return [
    `Langue : ${input.language}`,
    'Fiche de l’établissement (JSON) :',
    JSON.stringify(recordFacts(input.record), null, 2),
    input.callNotes.length > 0
      ? `Notes des appels déjà passés (tiens-en compte, ne répète pas une ouverture déjà refusée) :\n${input.callNotes.map((note) => `- ${note}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Faits de la fiche transmis au modèle ; les modules y ajoutent ce qu'ils savent (salles, tarifs…) */
export function recordFacts(record: LeadRecord): Record<string, unknown> {
  return {
    nom: record.name,
    ville: record.city,
    pays: record.country,
    contact: record.contactName,
    description: record.description,
    site: record.website,
    ...sectionFacts(record),
    ...moduleRecordFacts(record),
  };
}

/** Message de l'utilisateur pour les propositions d'un e-mail */
export function emailVariantsUserMessage(input: {
  kind: EmailKind;
  record: LeadRecord;
  language: TextLanguage;
  callNotes: string[];
  /** E-mails déjà partis, pour ne pas se répéter */
  previous: { kind: EmailKind; subject: string | null }[];
  /** Après un appel, e-mail demandé au téléphone, premier contact ou formulaire du site */
  context: EmailContext;
  /** Consigne de l'utilisateur pour cet e-mail */
  instruction?: string | null;
}): string {
  return [
    `Langue : ${input.language}`,
    `E-mail à écrire : ${TEXT_KIND_LABELS[input.kind]}. ${(moduleEmailBrief() ?? emailBrief)(input.kind, input.context)}`,
    `Longueur : ${EMAIL_MAX_WORDS[input.kind]} mots au plus pour le corps (sans compter les liens et la signature).`,
    'Fiche de l’établissement (JSON) :',
    JSON.stringify(recordFacts(input.record), null, 2),
    input.callNotes.length > 0
      ? `${spokeByPhone(input.context) ? 'Notes des appels' : 'Notes internes, pour toi seulement (on ne s’est jamais parlé : ne mentionne ni appel, ni tentative d’appel, ni ces notes)'} :\n${input.callNotes.map((note) => `- ${note}`).join('\n')}`
      : '',
    input.previous.length > 0
      ? `Déjà envoyés (ne pas répéter) :\n${input.previous
          .map((item) => `- ${TEXT_KIND_LABELS[item.kind]} : « ${item.subject ?? ''} »`)
          .join('\n')}`
      : '',
    // La consigne passe avant les règles du parcours (ex. « ne te présente pas » l'emporte sur « présente-toi »)
    input.instruction
      ? `Consigne de l'utilisateur pour cet e-mail. Elle prime sur tout ce qui précède (rôle de l'e-mail, parcours, ton) et s'applique aux trois propositions ; seules restent l'interdiction d'inventer un fait absent de la fiche, les repères entre doubles accolades et le format :\n<consigne>\n${input.instruction}\n</consigne>`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Nettoie les propositions reçues : objet sur une ligne, dernière retouche des modules */
export function finalizeVariants(
  output: EmailVariantsOutput,
): Record<EmailVariant, { subject: string; body: string }> {
  const clean = (variant: { subject: string; body: string }) => ({
    subject: variant.subject.replace(/\s+/g, ' ').trim().slice(0, 300),
    body: finishEmail(variant.body.trim()),
  });
  return { short: clean(output.short), warm: clean(output.warm), benefit: clean(output.benefit) };
}

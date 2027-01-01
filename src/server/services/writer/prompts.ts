/**
 * Writing instructions: structured call script and three suggestions for each email. These texts work for any business:
 * what you sell comes from “My business”, and a module can replace them. Editable from “AI instructions”. Pure
 * functions, tested in writer.spec.ts.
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

/** Rules common to everything the AI writes for a client */
export const WRITING_RULES = `Style:
- Natural, direct, warm, with no marketing jargon, no emoji and no string of exclamation marks. Short sentences. In French, use “vous”.
- What is being sold, its name and its benefits come only from the “User's business” block. If it is missing, stay general and do not invent any product, feature or promise. Do not mention any price.
- Mention one concrete detail from the client's record to show that we looked at their website. Do not invent any detail that is not in the record.
- Write in the requested language (fr or en), with the same tone and the same content.`;

/** Call script: one clear reason, short questions, a single answer per objection, a small step at the end */
export const CALL_SCRIPT_PROMPT = `You write the script for a cold call. The user reads it aloud, live, on the phone: every line must be easy to say exactly as written, in one breath.

${WRITING_RULES}

Rules for the call:
- The opener says who is calling (first name) and from which company, and gives the reason for the call right away. Never “How are you?” (“Comment allez-vous ?”) or “Is this a bad time?” (“Je vous dérange ?”).
- Be upfront that this is a cold call and ask for brief permission, with a duration, in a way that leaves the client free to say no.
- Reason for the call: one real detail from their record, then the likely problem described as a scene from their daily work, worded as a hypothesis (“often…”), never as a statement about them.
- Talk about their problem, not about features: the solution fits in one sentence.
- Open, neutral, short questions, only one at a time.
- Stay detached: the goal is to find out whether it is a fit, not to push. A “don't call me again” is respected immediately.
- Objections: first acknowledge, without contradicting; then one honest sentence in answer; then a question. Never any pressure.
- The close asks for one small step: sending a short email, or agreeing on a time to talk again. Then it stops.
- No figures for prices: to “How much is it?” (“C'est combien ?”), say that the price depends on what they need, then ask a question.

Format:
- One sentence per list item, short (about fifteen words at most), in spoken language.
- opener: exactly 2 variants of the opener, each taking 3 to 5 seconds to say.
- reason: 2 to 3 sentences: why them, with a detail from their record, and the likely problem.
- discovery: 1 or 2 questions about how they do things today.
- value: 2 to 4 sentences adapted to their business.
- objections: exactly these 5, in this order, worded in the language of the script, with 2 to 3 sentences of answer each: “I don't have time”, “Send me an email”, “We already have someone / a tool”, “Not interested”, “How much is it?”.
- close: 2 to 4 sentences, speaking directly to the client (“vous” in French): the small step you suggest and the request for their email address.`;

/**
 * Maximum length of the body, in words, links and signature not included. Leads skim: beyond that, the message isn't
 * read.
 */
export const EMAIL_MAX_WORDS: Record<EmailKind, number> = {
  email_after_call: 60,
  follow_up: 35,
  follow_up_2: 45,
  last_message: 35,
};

/** Role of each email in the sequence */
export const EMAIL_BRIEFS: Record<EmailKind, string> = {
  email_after_call:
    'Email sent right after a call in which the client agreed to receive a message. A thank you in a few words, what we offer in one sentence, and the small next step.',
  follow_up:
    'Follow-up 1, a few days after the first email went unanswered. Two sentences, no reproach.',
  follow_up_2:
    'Follow-up 2, about a week after the first email. A single concrete example of how they could use it, one that has not been mentioned yet.',
  last_message:
    'Last message of the sequence, two weeks after the first email. Say that it is the last one. No pressure.',
};

const NEVER_SPOKE =
  'We have never spoken: do not mention a call or a conversation, and do not thank them. Say who you are and what you offer in one sentence, then what it changes for them.';
const CONTACT_FORM =
  'No call took place. The first message is pasted into the contact form on their website: say who you are, what you offer in one sentence, and ask if they would like to talk about it. No formatting, very short subject. The follow-ups are emails that recall this message in a few words.';
const EMAIL_REQUESTED =
  'On the phone, the client asked us to write to them. Recall that in a few words, without saying that they agreed to anything, then say in one or two sentences what you offer.';

/** Role of the email depending on what has already happened with this client */
export function emailBrief(kind: EmailKind, context: EmailContext): string {
  const first = kind === 'email_after_call';
  if (context === 'after_call') return EMAIL_BRIEFS[kind];
  if (context === 'email_requested') return first ? EMAIL_REQUESTED : EMAIL_BRIEFS[kind];
  const situation = context === 'first_contact' ? NEVER_SPOKE : CONTACT_FORM;
  return first ? situation : `${EMAIL_BRIEFS[kind]} ${situation}`;
}

/** Tone of each suggestion */
export const VARIANT_BRIEFS: Record<EmailVariant, string> = {
  short:
    'Short and direct: the shortest of the three, about half the maximum. The fact, the request, nothing else.',
  warm: 'Warm: one simple, true remark about their business, only one, without flattery.',
  benefit:
    'Focused on what the offer changes for THIS client, based on their record, said in one sentence.',
};

/** Three emails read in ten seconds */
export const EMAIL_VARIANTS_PROMPT = `You write three different suggestions for the same prospecting email, for the user to choose from:
${EMAIL_VARIANTS.map((variant) => `- ${variant}: ${VARIANT_BRIEFS[variant]}`).join('\n')}

${WRITING_RULES}

Length, the most important rule:
- The client reads on their phone and must understand everything in ten seconds.
- The maximum number of words for the body is given with each email. It is a cap, not a target: shorter is better.
- One idea and one benefit per email. Paragraphs of one or two sentences, sentences of fifteen words at most.
- One detail from their record at most, or none.
- No apology, transition, summary or closing phrase (“I remain available”, “don't hesitate to”, “kind regards”; in French, “je reste disponible”, “n'hésitez pas”, “bien cordialement”).
- Short does not mean choppy: complete sentences, with a verb.

Format:
- Each suggestion has a subject and a plain text body (no Markdown, no HTML). The subject is six words at most.
- Do not invent any web address. Give one only if it is written in the user's business or in their instruction.
- When the user gives an instruction, it takes priority over the role of the email and the tone indicated.
- Sign with the signature given in the user's business, with no other contact details. If no signature is given, do not sign.
- The three suggestions differ in angle and tone, not by getting longer.`;

const Variant = z.object({
  subject: z.string().describe('Short subject'),
  body: z.string().describe('Plain text body'),
});

/** Strict output: six plain strings (no optional field or union) */
export const EmailVariantsSchema = z.object({
  short: Variant,
  warm: Variant,
  benefit: Variant,
});
export type EmailVariantsOutput = z.infer<typeof EmailVariantsSchema>;

const Lines = (description: string) => z.array(z.string()).describe(description);

/** Strict output of the call script: lists of strings, no optional field or union */
export const CallScriptSchema = z.object({
  opener: Lines('Two variants of the opener, 3 to 5 seconds each'),
  reason: Lines('Reason for the call, one sentence per item'),
  discovery: Lines('One or two discovery questions'),
  value: Lines('Value proposition adapted to the type of business, one sentence per item'),
  objections: z.array(
    z.object({
      objection: z.string().describe('Objection as the client would say it'),
      answer: Lines('Answer, one sentence per item'),
    }),
  ),
  close: Lines('Close: the small step you suggest, one sentence per item'),
});

/** User message for the call script */
export function callScriptUserMessage(input: {
  record: LeadRecord;
  language: TextLanguage;
  callNotes: string[];
}): string {
  return [
    `Language: ${input.language}`,
    'Business record (JSON):',
    JSON.stringify(recordFacts(input.record), null, 2),
    input.callNotes.length > 0
      ? `Call notes so far (take them into account, do not repeat an opener they already turned down):\n${input.callNotes.map((note) => `- ${note}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Record facts passed to the model; modules add what they know (rooms, pricing…) */
export function recordFacts(record: LeadRecord): Record<string, unknown> {
  return {
    name: record.name,
    city: record.city,
    country: record.country,
    contact: record.contactName,
    description: record.description,
    website: record.website,
    ...sectionFacts(record),
    ...moduleRecordFacts(record),
  };
}

/** User message for the suggestions for an email */
export function emailVariantsUserMessage(input: {
  kind: EmailKind;
  record: LeadRecord;
  language: TextLanguage;
  callNotes: string[];
  /** Emails already sent, to avoid repeating ourselves */
  previous: { kind: EmailKind; subject: string | null }[];
  /** After a call, email requested on the phone, first contact or website form */
  context: EmailContext;
  /** User's instruction for this email */
  instruction?: string | null;
}): string {
  return [
    `Language: ${input.language}`,
    `Email to write: ${TEXT_KIND_LABELS[input.kind]}. ${(moduleEmailBrief() ?? emailBrief)(input.kind, input.context)}`,
    `Length: ${EMAIL_MAX_WORDS[input.kind]} words at most for the body (not counting the links and the signature).`,
    'Business record (JSON):',
    JSON.stringify(recordFacts(input.record), null, 2),
    input.callNotes.length > 0
      ? `${spokeByPhone(input.context) ? 'Call notes' : 'Internal notes, for you only (we have never spoken: do not mention a call, an attempted call or these notes)'}:\n${input.callNotes.map((note) => `- ${note}`).join('\n')}`
      : '',
    input.previous.length > 0
      ? `Already sent (do not repeat):
${input.previous
  .map((item) => `- ${TEXT_KIND_LABELS[item.kind]}: “${item.subject ?? ''}”`)
  .join('\n')}`
      : '',
    // The instruction takes priority over the journey rules (e.g. “don't introduce yourself” overrides “introduce
    // yourself”)
    input.instruction
      ? `The user's instruction for this email. It takes priority over everything above (role of the email, journey, tone) and applies to all three suggestions; the only rules that still hold are the ban on inventing a fact that is not in the record, the placeholders in double curly braces, and the format:\n<instruction>\n${input.instruction}\n</instruction>`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Cleans up the suggestions received: subject on one line, final touch from the modules */
export function finalizeVariants(
  output: EmailVariantsOutput,
): Record<EmailVariant, { subject: string; body: string }> {
  const clean = (variant: { subject: string; body: string }) => ({
    subject: variant.subject.replace(/\s+/g, ' ').trim().slice(0, 300),
    body: finishEmail(variant.body.trim()),
  });
  return { short: clean(output.short), warm: clean(output.warm), benefit: clean(output.benefit) };
}

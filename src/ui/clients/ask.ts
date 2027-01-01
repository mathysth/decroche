/**
 * The search understands a sentence: “interested with a website to call back”, “venues in Lyon no news for 10 days”,
 * “call back Alma Monday at 10 am”. Known words, no AI: the answer is instant and predictable.
 *
 * What is understood becomes a filter whenever possible: the sentence can then be kept as a list. The rest (“late”,
 * “tomorrow”) is only used for searching. Pure functions, tested in ask.spec.ts.
 */
import type { Locale } from '../../shared/base';

import { tr, withColon } from '../../shared/i18n';
import { splitPhones } from '../../shared/phones';
import { phoneDigits } from '../../shared/search';
import { kindPlural, leadKinds } from '../../shared/trade';
import type { StatusRole } from '../../shared/statuses';
import type { LeadSummary } from '../../shared/types';
import {
  EMPTY_FILTERS,
  EVERY_FIELD,
  productFieldKey,
  type ProductFieldFilter,
  type ViewFilters,
} from '../../shared/views';
import { LINK_FILTER_LABELS, TODO_FILTER_LABELS } from '../filter-labels';
import { cityOf, matchesView, productFieldState } from '../lead-views';
import { hostOf } from '../leads';
import type { LeadFilter } from '../modules/types';
import type { Step } from '../pipeline';
import { todosOf } from '../stages';
import { dateIn, daysBetween, numberIn, plain, workday } from './dates-in-text';

interface SoldProduct {
  id: number;
  name: string;
  fields: readonly { id: string; label: string }[];
}
export interface AskContext {
  leads: readonly LeadSummary[];
  steps: readonly Step[];
  statuses: readonly { key: string; label: string; role: StatusRole }[];
  tags: readonly { id: number; label: string }[];
  /** Filters of the enabled modules */
  modules: readonly Pick<LeadFilter & { id: string }, 'id' | 'options' | 'say'>[];
  products: readonly SoldProduct[];
  /** Accounts a client can be assigned to (empty for a non-admin account) */
  people: readonly { id: number; name: string }[];
  me: number | null;
  locale: Locale;
  now: Date;
}

/** An order to carry out: “Call back Alma Monday at 10 am”, “Mirabel interested” */
export type Order =
  | { kind: 'call' | 'email'; lead: LeadSummary; at: Date }
  | { kind: 'step'; lead: LeadSummary; step: Step };

type Test = (lead: LeadSummary) => boolean;
export interface Asked {
  /** What was understood; `words`: the words to remove from the sentence to take it out */
  parts: { label: string; words: string }[];
  filters: ViewFilters;
  tests: Test[];
  /** Remaining words, searched in names, cities, notes… */
  words: string[];
  /** All the words that mean something, understood or not */
  spoken: string[];
  orders: Order[];
}

/* ---- The known words --------------------------------------------------------------------------------------------- */
type Meaning =
  | 'silent'
  | 'noAnswer'
  | 'lost'
  | 'interested'
  | 'fresh'
  | 'sent'
  | 'notSent'
  | 'meeting'
  | 'won'
  | 'contacted'
  | 'withoutSite'
  | 'withSite'
  | 'late'
  | 'callback'
  | 'toCall'
  | 'toWrite'
  | 'replied'
  | 'waiting'
  | 'today'
  | 'tomorrow'
  | 'week'
  | `kind:${string}`
  | 'mine'
  | 'nobody';

/** “with a website”: their own. Read before the “Website” product. */
const OWN_SITE: Record<Locale, [RegExp, Meaning][]> = {
  fr: [
    [
      /\b(?:(?:n )?(?:a|ont) )?(?:sans|aucun|pas(?: encore)?(?: de| d)?)(?: (?:un|leur|son|propre))* sites?(?: internet| web)?\b/,
      'withoutSite',
    ],
    [/\b(?:avec|ont|a) (?:un|leur|son)(?: propre)? sites?(?: internet| web)?\b/, 'withSite'],
  ],
  en: [
    [
      /\b(?:without|no|(?:do|does|has|have) ?n(?: t|ot)(?: have| got)?)(?: (?:an?|any|their|its|own|yet))* (?:web ?)?sites?\b/,
      'withoutSite',
    ],
    [/\b(?:with|have|has) (?:a|their(?: own)?) (?:web ?)?sites?\b/, 'withSite'],
  ],
};

/** In the order they are searched: “not interested” before “interested”, “no news” before “new” */
const MEANINGS: Record<Locale, [RegExp, Meaning][]> = {
  fr: [
    [/\bsans nouvelles?(?: depuis (\d+|une?|deux|trois|quatre) (jour|semaine|moi)s?)?\b/, 'silent'],
    [/\b(?:pas de|sans|aucune) reponses?\b/, 'noAnswer'],
    [/\b(?:pas|plus) interesse(?:e?s?)\b|\bperdus?\b/, 'lost'],
    [/\binteress\w*/, 'interested'],
    [
      /\bjamais (?:ete )?(?:appel|contact)\w*|\ba contacter\b|\bnouveaux?\b|\bnouvelles?\b/,
      'fresh',
    ],
    [
      /\bliens? (?:pas|non)(?: encore)? envoyes?\b|\b(?:sans|pas de|pas encore de) liens? envoyes?\b/,
      'notSent',
    ],
    [/\bliens? envoyes?\b/, 'sent'],
    [/\b(?:avec )?(?:un |des )?(?:rendez vous|rdv|meets?|visios?)(?: prevus?)?\b/, 'meeting'],
    [/\b(?:deja clients?|clients? convertis?|convertis?|signes?|(?:qui )?(?:a|ont) paye)\b/, 'won'],
    [/\b(?:(?:avec|ont) )?sites?(?: internet| web)?\b/, 'withSite'],
    [/\b(?:en )?retards?\b/, 'late'],
    [/\b(?:a|(?:que )?je dois|qu il faut) rappeler\b|\brappels? prevus?\b/, 'callback'],
    [/\b(?:a|(?:que )?je dois|qu il faut) appeler\b/, 'toCall'],
    [/\ba (?:qui )?ecrire\b|\b(?:e ?)?mails? a envoyer\b|\ba relancer\b/, 'toWrite'],
    [
      /\b(?:qui )?(?:a|ont) (?:deja )?repondu\b|\brepondu\b|\ba (?:qui )?repondre\b|\breponses?(?: recues?)?\b/,
      'replied',
    ],
    [/\b(?:deja )?contactes?\b/, 'contacted'],
    [/\ben attente\b/, 'waiting'],
    [/\baujourd ?hui\b|\ba faire\b/, 'today'],
    [/\bdemain\b/, 'tomorrow'],
    [/\bcette semaine\b/, 'week'],
    [/\ba moi\b|\bmes clients\b/, 'mine'],
    [/\ba personne\b|\bnon attribues?\b/, 'nobody'],
  ],
  en: [
    [
      /\b(?:no news|not heard|silent|quiet)(?: (?:since|for|in|from))?(?: (\d+|an?|one|two|three|four) (day|week|month)s?)?\b/,
      'silent',
    ],
    [/\bno (?:answers?|response)\b|\bdid ?n t (?:answer|pick up)\b/, 'noAnswer'],
    [/\bnot interested\b|\blost\b/, 'lost'],
    [/\binterested\b/, 'interested'],
    [/\bnever (?:been )?(?:called|contacted)\b|\bnot called yet\b|\bnew\b/, 'fresh'],
    [/\blinks? not(?: yet)? sent\b|\bno links? sent\b/, 'notSent'],
    [/\blinks? sent\b/, 'sent'],
    [/\b(?:with )?(?:an? )?(?:meetings?|appointments?)(?: planned)?\b/, 'meeting'],
    [/\b(?:signed|won|converted|paid|already (?:a )?(?:client|customer)s?)\b/, 'won'],
    [/\b(?:(?:with|have|has) )?(?:web ?)?sites?\b/, 'withSite'],
    [/\b(?:late|overdue)\b/, 'late'],
    [/\bto call back\b|\bcall ?backs?\b/, 'callback'],
    [/\bto call\b/, 'toCall'],
    [/\bto (?:e ?mail|write(?: to)?)\b|\be ?mails? to send\b|\bfollow ups?\b/, 'toWrite'],
    [/\b(?:who )?(?:has |have )?replied\b|\bto reply(?: to)?\b|\brepl(?:y|ies)\b/, 'replied'],
    [/\bcontacted\b/, 'contacted'],
    [/\bwaiting\b/, 'waiting'],
    [/\btoday\b|\bto do\b/, 'today'],
    [/\btomorrow\b/, 'tomorrow'],
    [/\bthis week\b/, 'week'],
    [/\bmine\b|\bmy clients\b/, 'mine'],
    [/\bunassigned\b/, 'nobody'],
  ],
};

/** “studios”, “venues”: the words for each business type, provided by its module */
const kindMeanings = (locale: Locale): [RegExp, Meaning][] =>
  leadKinds().flatMap(({ id, words }): [RegExp, Meaning][] =>
    words ? [[new RegExp(`\\b(?:${words[locale]})\\b`), `kind:${id}`]] : [],
  );

/**
 * Where a sold product stands: “sites live”, “videos to do”. It is done when the fields the Products page gives it (the
 * site link) are filled in: a product created tomorrow is searched the same way.
 */
const DONE: Record<Locale, string> = {
  fr: 'faite?s?|finie?s?|terminee?s?|livree?s?|remplie?s?|prete?s?|up|en ligne',
  en: 'done|finished|delivered|filled(?: in)?|ready|live|up|online',
};
const STATES: Record<
  Locale,
  { done: string; left: string; link: string; with: string; without: string; its: string }
> = {
  fr: {
    done: DONE.fr,
    left: `(?:pas|non|jamais)(?: encore)? (?:${DONE.fr})|a (?:faire|finir|livrer|remplir)|en cours|vides?`,
    link: 'internet|qui|que|j ai|on a|est|sont|deja|encore',
    with: 'avec|qui a|qui ont',
    without: 'sans|pas de|pas',
    its: 'leurs?|son|sa|ses|les?|la|l|une?|d',
  },
  en: {
    done: DONE.en,
    left: `not(?: yet)? (?:${DONE.en})|to (?:do|build|make|finish|deliver|fill)|in progress|empty|missing`,
    link: 'that|which|is|are|i|we|have|has|been|already|still',
    with: 'with|that have|that has',
    without: 'without|no',
    its: 'their|its|the|an?',
  },
};

/** Filler words: they are used neither to filter nor to search */
const FILLER: Record<Locale, RegExp> = {
  fr: /\b(?:les?|la|l|une?|des?|du|d|qui|que|qu|je|mes|mon|ma|a|au|aux|en|et|ou|chez|pour|dans|sur|avec|sont|est|tous?|toutes?|clients?|prospects?|montre|donne|moi|trouve|cherche|liste|passer?|mettre|mets)\b/g,
  en: /\b(?:the|an?|of|my|me|who|that|which|with|and|or|in|at|for|to|on|is|are|all|clients?|customers?|prospects?|show|find|list|from|move|mark|as)\b/g,
};

/** A word of the sentence still being typed: “inter” doesn't search for a name yet */
const VOCABULARY: Record<Locale, string[]> = {
  fr: 'interesses repondu rappeler appeler ecrire relancer nouvelles nouveaux retard contactes signes perdus aujourd demain semaine depuis jours jamais sites sans avec attente ligne faits finis livres remplis vides'.split(
    ' ',
  ),
  en: 'interested replied never called contacted signed lost today tomorrow website without waiting overdue call back email week this since days live online done delivered filled empty'.split(
    ' ',
  ),
};

/* ---- Read the sentence --------------------------------------------------------------------------------------------- */
interface Criterion {
  label: string;
  filter?: Partial<ViewFilters>;
  test?: Test;
}

/** Same text, a single space between words, and one character per accented letter */
const tidy = (query: string) => query.normalize('NFC').replace(/\s+/g, ' ');
const escaped = (word: string) => word.replace(/[^\p{L}\p{N} ]/gu, '.');
/** “châteaux” finds “château” */
const singular = (word: string) => (word.length > 3 ? word.replace(/[sx]$/, '') : word);
const wordsOf = (text: string) => text.split(/[^\p{L}\p{N}@.]+/u).filter((word) => word.length > 1);

/** Where this product stands in the sentence: “sites live”, “website not done yet”, “without site link” */
function productStates(
  text: string,
  { id, name, fields }: SoldProduct,
  locale: Locale,
): (ProductFieldFilter & { words: string })[] {
  if (!fields.length) return [];
  const { done, left, link, with: having, without: not, its } = STATES[locale];
  const words = (label: string) =>
    plain(label)
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((word) => `${singular(word)}[sx]?`);
  const state = `(?: (?:${link}))* (?:(?<left>${left})|(?:${done}))`;
  // “site” is enough for “Website” when saying where it stands
  const [first, ...rest] = words(name);
  const named = `${first}${rest.map((word) => `(?: ${word}`).join('')}${')?'.repeat(rest.length)}`;
  const patterns = [
    {
      fieldId: fields.length === 1 ? fields[0]!.id : EVERY_FIELD,
      pattern: `${named}${state}`,
    },
    // “website without site link”: the product named first doesn't also ask for all websites
    ...fields.map((field) => ({
      fieldId: field.id,
      pattern: `(?:${named} )?(?:(?:${having}) |(?<not>(?:${not}) ))?(?:(?:${its}) )*${words(field.label).join(' ')}(?:${state})?`,
    })),
    // “website without link”: with the product first, the field's first word is enough if it points to only one
    ...fields.flatMap((field) => {
      const start = words(field.label)[0];
      if (!start || fields.some((other) => other !== field && words(other.label)[0] === start))
        return [];
      return {
        fieldId: field.id,
        pattern: `${named} (?:(?:${having})|(?<not>${not})) (?:(?:${its}) )*${start}(?:${state})?`,
      };
    }),
  ];
  let unread = text;
  return patterns.flatMap(({ fieldId, pattern }) => {
    const found = unread.match(
      new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'u'),
    );
    if (!found) return [];
    unread = unread.replace(found[0], ' | ');
    const filled = !found.groups?.left && !found.groups?.not;
    return [{ productId: id, fieldId, filled, words: found[0] }];
  });
}

function criterionFor(
  meaning: Meaning,
  found: RegExpMatchArray,
  context: AskContext,
): Criterion | null {
  const { now } = context;
  const step = (key: string, label?: string): Criterion | null => {
    const match = context.steps.find((item) => item.key === key);
    return match ? { label: label ?? match.label, filter: { statuses: match.statuses } } : null;
  };
  const dated = (label: string, days: (diff: number) => boolean): Criterion => ({
    label,
    test: (lead) =>
      todosOf(lead, now).some((todo) => !!todo.at && days(daysBetween(now, new Date(todo.at)))),
  });

  if (meaning.startsWith('kind:')) {
    const id = meaning.slice('kind:'.length);
    return { label: kindPlural(id), filter: { activities: [id] } };
  }
  switch (meaning as Exclude<Meaning, `kind:${string}`>) {
    case 'silent': {
      const [count, unit] = [found[1] ? numberIn(found[1]) : 5, found[2] ?? 'day'];
      const days = count * (/^(?:sem|week)/.test(unit) ? 7 : /^mo/.test(unit) ? 30 : 1);
      return {
        label: tr('Sans nouvelles depuis {days} jours', { days }),
        // A lost or signed client isn't waiting to hear from us
        test: (lead) =>
          !!lead.lastContactAt &&
          !['pas_interesse', 'ne_plus_contacter', 'converti'].includes(lead.role) &&
          daysBetween(new Date(lead.lastContactAt), now) >= days,
      };
    }
    case 'noAnswer':
      return {
        label: tr('Pas de réponse'),
        filter: {
          statuses: context.statuses
            .filter((status) => status.role === 'pas_de_reponse')
            .map((status) => status.key),
        },
      };
    case 'lost':
    case 'interested':
    case 'won':
    case 'contacted':
      return step(meaning);
    case 'sent':
      return { label: LINK_FILTER_LABELS.sent, filter: { link: 'sent' } };
    case 'notSent':
      return { label: LINK_FILTER_LABELS.not_sent, filter: { link: 'not_sent' } };
    case 'meeting':
      return { label: TODO_FILTER_LABELS.meeting, filter: { todos: ['meeting'] } };
    case 'fresh':
      return step('new', tr('Jamais appelé'));
    case 'withSite':
      return { label: tr('Avec un site'), filter: { website: 'with' } };
    case 'withoutSite':
      return { label: tr('Sans site'), filter: { website: 'without' } };
    case 'late':
      return dated(tr('En retard'), (diff) => diff < 0);
    case 'tomorrow':
      return dated(tr('Demain'), (diff) => diff === 1);
    case 'week':
      return dated(tr('Cette semaine'), (diff) => diff <= 7);
    case 'today':
      return { label: tr('À faire aujourd’hui'), filter: { segment: 'today' } };
    case 'callback':
      return { label: tr('À rappeler'), filter: { todos: ['callback'] } };
    case 'toCall':
      return { label: tr('À appeler'), filter: { segment: 'to_call' } };
    case 'toWrite':
      return { label: tr('E-mail à envoyer'), filter: { todos: ['email'] } };
    case 'replied':
      return { label: tr('A répondu'), filter: { segment: 'replied' } };
    case 'waiting':
      return { label: tr('En attente'), filter: { segment: 'waiting' } };
    case 'mine':
      return context.me === null
        ? null
        : { label: tr('À moi'), filter: { assignees: [String(context.me)] } };
    case 'nobody':
      return { label: tr('À personne'), filter: { assignees: ['none'] } };
  }
}

/** The combined filters; false if the two say different things for the same slot (“replied” and “to do”) */
function merged(filters: ViewFilters, added: Partial<ViewFilters>): ViewFilters | null {
  const result: Record<string, unknown> = { ...filters };
  for (const [key, value] of Object.entries(added)) {
    if (key === 'modules') {
      const own = { ...filters.modules };
      for (const [id, values] of Object.entries(added.modules ?? {}))
        own[id] = [...new Set([...(own[id] ?? []), ...values])];
      result[key] = own;
      continue;
    }
    const current = result[key];
    if (Array.isArray(current)) result[key] = [...new Set([...current, ...(value as unknown[])])];
    else if (current && current !== value) return null;
    else result[key] = value;
  }
  return result as ViewFilters;
}

/** Text a client is recognized by: their name, city, site, address, the person we talk to */
const identities = new WeakMap<LeadSummary, string>();
function identityOf(lead: LeadSummary): string {
  let text = identities.get(lead);
  if (text === undefined) {
    const { name, city, website, email, contactName, contactNames } = lead;
    const people = Object.values(contactNames);
    text = plain([name, city, hostOf(website), email, contactName, ...people].join(' '));
    identities.set(lead, text);
  }
  return text;
}
const numbersOf = (lead: LeadSummary) => splitPhones(lead.phone ?? '').map(phoneDigits);
/** A number, whole or partial: the server searches it as is */
const isNumber = (text: string) => /^[+\d][\d\s.()-]*$/.test(text) && phoneDigits(text).length > 2;

export function ask(query: string, context: AskContext): Asked {
  const { locale, now } = context;
  let left = ` ${plain(tidy(query))} `;
  const asked: Asked = {
    parts: [],
    filters: EMPTY_FILTERS,
    tests: [],
    words: [],
    spoken: wordsOf(left.replace(FILLER[locale], ' ')),
    orders: [],
  };
  const number = tidy(query).trim();
  if (isNumber(number)) return { ...asked, words: [number], spoken: [number] };
  const planned = planning(left, context);
  if (planned) return { ...asked, ...planned, spoken: planned.words };

  const take = (criterion: Criterion, words: string) => {
    // “|”: the words on either side don't join up
    left = left.replace(words, ' | ');
    if (asked.parts.some((part) => part.label === criterion.label)) return;
    asked.parts.push({ label: criterion.label, words: words.trim() });
    const { filter, test } = criterion;
    if (test) asked.tests.push(test);
    if (!filter) return;
    const filters = merged(asked.filters, filter);
    if (filters) asked.filters = filters;
    else {
      const alone = { ...EMPTY_FILTERS, ...filter };
      asked.tests.push((lead) => matchesView(lead, alone, now));
    }
  };

  const understand = (meanings: [RegExp, Meaning][]) => {
    for (const [pattern, meaning] of meanings) {
      const found = left.match(pattern);
      const criterion = found && criterionFor(meaning, found, context);
      if (criterion) take(criterion, found[0]);
    }
  };

  // All products read the same sentence: “links done” applies to each of those that have a link
  const sold = context.products.flatMap((product) =>
    productStates(left, product, locale).map((found) => ({ product, ...found })),
  );
  for (const { product, words, ...found } of sold) {
    const key = productFieldKey(found);
    const label = `${withColon(product.name)} ${productFieldState(product.fields, key)}`;
    take({ label, filter: { productFields: [key] } }, words);
  }
  understand(OWN_SITE[locale]);

  // The team's words first: a status, a tag or a product may contain a known word
  const known = <T>(items: readonly T[], name: (item: T) => string, make: (item: T) => Criterion) =>
    items
      .map((item) => ({ item, phrase: singular(plain(name(item)).trim()) }))
      .filter(({ phrase }) => phrase.length > 1 && left.includes(phrase))
      .sort((a, b) => b.phrase.length - a.phrase.length)
      .forEach(({ item, phrase }) => {
        const found = left.match(
          new RegExp(`(?<![\\p{L}\\p{N}])${escaped(phrase)}[sx]?(?![\\p{L}\\p{N}])`, 'u'),
        );
        if (found) take(make(item), found[0]);
      });
  known(
    context.statuses.filter((status) => status.role === 'libre'),
    (status) => status.label,
    (status) => ({ label: status.label, filter: { statuses: [status.key] } }),
  );
  known(
    context.tags,
    (tag) => tag.label,
    (tag) => ({ label: tag.label, filter: { tags: [tag.id] } }),
  );
  for (const { id, options, say } of context.modules)
    known(
      options(),
      (option) => option.label,
      ({ value, label }) => ({
        label: say?.(label) ?? label,
        filter: { modules: { [id]: [value] } },
      }),
    );
  known(
    context.products,
    (product) => product.name,
    (product) => ({ label: product.name, filter: { products: [product.id] } }),
  );

  understand([...MEANINGS[locale], ...kindMeanings(locale)]);

  // “Lyon” also finds “Lyon 3e Arrondissement”
  const cities = new Map<string, { label: string; values: string[] }>();
  for (const value of new Set(context.leads.map(cityOf))) {
    const label = value.replace(/\s*\d.*$/, '') || value;
    const key = plain(label).trim();
    const city = cities.get(key) ?? { label, values: [] };
    cities.set(key, { ...city, values: [...city.values, value] });
  }
  known(
    [...cities.values()].filter(({ label }) => label.length > 2),
    ({ label }) => label,
    ({ label, values }) => ({ label, filter: { cities: values.slice(0, 200) } }),
  );
  known(
    context.people,
    (person) => person.name.split(' ')[0]!,
    (person) => ({
      label: tr('Suivi par {name}', { name: person.name }),
      filter: { assignees: [String(person.id)] },
    }),
  );
  // “video” is enough for “Presentation video”
  for (const word of wordsOf(left.replace(FILLER[locale], ' '))) {
    const named = context.products.filter(
      ({ name }) => word.length > 3 && wordsOf(plain(name)).map(singular).includes(singular(word)),
    );
    if (named.length)
      take(
        {
          label: named.map(({ name }) => name).join(', '),
          filter: { products: named.map(({ id }) => id) },
        },
        word,
      );
  }

  asked.words = wordsOf(left.replace(FILLER[locale], ' '));
  const last = asked.words.at(-1);
  if (last && (asked.parts.length || asked.words.length > 1) && !/\s$/.test(query)) {
    const own = [...context.products.map(({ name }) => name), ...context.tags.map((t) => t.label)];
    const vocabulary = [...VOCABULARY[locale], ...own.flatMap((name) => wordsOf(plain(name)))];
    if (vocabulary.some((word) => word !== last && word.startsWith(last))) asked.words.pop();
  }

  asked.orders = moving(asked, context);
  return asked;
}

/** The sentence without one of the understood criteria */
export function without(query: string, words: string): string {
  const text = tidy(query);
  const at = plain(text).indexOf(words);
  return at < 0 ? text : tidy(text.slice(0, at) + text.slice(at + words.length)).trim();
}

/* ---- Find the clients --------------------------------------------------------------------------------------------- */
/**
 * Those the sentence describes, and those with its words in their name or city: “studio lyon” finds the studios in Lyon
 * and “Le Studio de Lyon”. `found`: found by the server, which also searches the records.
 */
export function matching(
  { filters, tests, words, spoken }: Asked,
  leads: readonly LeadSummary[],
  { now, found, query }: { now: Date; found: ReadonlySet<number>; query: string },
): LeadSummary[] {
  if (!spoken.length && !tests.length && filters === EMPTY_FILTERS) return [...leads];
  // “+33 6 12” and “06 12” are the same number; too short, a number isn't one
  const typed = phoneDigits(query);
  const digits = typed.length > 3 ? typed.replace(/^0/, '') : '';
  const has = (text: string, all: readonly string[]) =>
    all.every((word) => text.includes(singular(word)));
  const isDescribed = (lead: LeadSummary) =>
    (words.length === 0 ||
      found.has(lead.id) ||
      has(`${identityOf(lead)} ${plain(lead.lastNote ?? '')}`, words)) &&
    tests.every((test) => test(lead)) &&
    matchesView(lead, filters, now);
  const list = leads.filter(
    (lead) =>
      (digits && numbersOf(lead).some((phone) => phone.includes(digits))) ||
      (spoken.length > 0 && has(identityOf(lead), spoken)) ||
      isDescribed(lead),
  );
  // A name typed in full goes ahead of everyone
  const name = plain(tidy(query)).trim();
  const isNamed = (lead: LeadSummary) => name.length > 1 && plain(lead.name ?? '').includes(name);
  return [...list.filter(isNamed), ...list.filter((lead) => !isNamed(lead))];
}

/* ---- Orders: “call back Alma Monday at 10 am”, “write to Vauban tomorrow”, “Mirabel interested” ---------------------- */
const VERBS: Record<Locale, { call: RegExp; write: RegExp }> = {
  fr: {
    call: /(?<!\ba )\b(?:r?appeler|r?appelle|rappel)\b/,
    write:
      /(?<!\ba )(?:\b(?:ecrire|ecris|envoyer|envoie)\b(?: (?:un )?(?:e ?)?mail)?|^(?:e ?)?mail\b)/,
  },
  en: {
    call: /(?<!\bto )\b(?:call|phone|ring)\b(?: back)?/,
    write: /(?<!\bto )(?:\b(?:write(?: to)?|send)\b(?: an?)?(?: e ?mail)?|^e ?mail\b)/,
  },
};
const MAX_ORDERS = 3;

/** Clients these words point to: every word is at the start of a word of their name */
function named(words: readonly string[], leads: readonly LeadSummary[]): LeadSummary[] {
  if (!words.some((word) => word.length > 2)) return [];
  const phrase = words.join(' ');
  return leads
    .map((lead) => ({ lead, name: plain(lead.name ?? '') }))
    .filter(({ name }) => {
      const own = wordsOf(name);
      return words.every((word) => own.some((part) => part.startsWith(word)));
    })
    .sort(
      (a, b) =>
        Number(b.name === phrase) - Number(a.name === phrase) ||
        Number(b.name.startsWith(phrase)) - Number(a.name.startsWith(phrase)) ||
        a.name.length - b.name.length,
    )
    .map(({ lead }) => lead);
}

/** “Call back Alma Monday at 10 am”; with no date, tomorrow at 10 am. Null: no client by that name, or no verb */
function planning(
  text: string,
  { leads, locale, now }: AskContext,
): { words: string[]; orders: Order[] } | null {
  const verbs = VERBS[locale];
  const write = verbs.write.test(text);
  if (!write && !verbs.call.test(text)) return null;
  // “call Alma back”: the verb surrounds the name
  const said = text
    .replace(verbs.write, ' ')
    .replace(verbs.call, ' ')
    .replace(locale === 'en' && !write ? /\bback\b/ : '', ' ');
  const { at, rest } = dateIn(said, locale, now);
  const words = wordsOf(rest.replace(FILLER[locale], ' '));
  const people = named(words, leads).slice(0, MAX_ORDERS);
  if (!people.length) return null;
  return {
    words,
    orders: people.map((lead) => ({
      kind: write ? 'email' : 'call',
      lead,
      at: at ?? new Date(workday(1, undefined, now)),
    })),
  };
}

/** A name and a stage, nothing else: “Mirabel interested”. With a city or a tag as well, it's a search. */
function moving({ parts, filters, words }: Asked, { leads, steps }: AskContext): Order[] {
  const wanted = filters.statuses;
  if (parts.length !== 1 || !wanted.length || !words.length) return [];
  const step = steps.find(
    ({ key, statuses }) =>
      key !== 'new' &&
      statuses.length === wanted.length &&
      statuses.every((status) => wanted.includes(status)),
  );
  const people = step ? named(words, leads) : [];
  if (!step || people.length > MAX_ORDERS) return [];
  return people
    .filter((lead) => !step.statuses.includes(lead.status))
    .map((lead) => ({ kind: 'step', lead, step }));
}

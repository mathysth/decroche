/** Le web, pour un module : lire des pages publiques, faire chercher l'IA, retrouver une entreprise au registre */
import { z } from 'zod';

import { hostOf, normalizeUrl } from '../../shared/normalize.js';
import { companyByNumber } from '../routes/company.js';
import { webAgentCall } from '../services/ai/index.js';
import { modelFor } from '../services/ai/settings.js';
import { assertBudgetAvailable } from '../services/budget/index.js';
import { findCompany } from '../services/company/index.js';
import { fetchHtml } from '../services/scraper/fetcher.js';
import { selectInternalLinks } from '../services/scraper/links.js';
import { parsePage } from '../services/scraper/page.js';
import { objectSchema, withBusiness } from './ai.js';
import { defineMethod, type CoreMethod } from './method.js';

const Url = z
  .string()
  .max(1000)
  .transform((text, context) => {
    const url = normalizeUrl(text);
    if (url) return url;
    context.addIssue({ code: 'custom', message: 'cette adresse n’est pas valable' });
    return z.NEVER;
  });
const Words = z.array(z.string().max(40)).max(60).default([]);

const COMPANY =
  '{ siren: string; siret: string | null; name: string; legalForm: string | null; createdOn: string | null; closed: boolean; address: string | null; headcount: string | null; headcountYear: string | null; openSites: number | null; accounts: { closedOn: string; revenue: number | null; netIncome: number | null }[] /* en euros */; fetchedAt: string }';

export const web: CoreMethod[] = [
  defineMethod({
    name: 'web.read',
    about:
      'Lit une page publique, et celles du même site dont le lien contient un de tes mots. Le texte seulement, sans rien exécuter : un site qui s’affiche en JavaScript peut être presque vide.',
    permission: 'web',
    input: z.object({
      url: Url,
      pages: z.number().int().min(1).max(8).default(1).describe('pages au plus'),
      words: Words.describe('« tarif », « contact » : les liens à suivre'),
      first: Words.describe('ceux à suivre d’abord'),
    }),
    returns:
      '{ url: string; text: string; links: { url: string; text: string }[] /* de la première page */ }[]',
    run: async ({ url, pages, words, first }) => {
      const home = await fetchHtml(url);
      const { text, anchors } = parsePage(home.body.toString('utf8'), home.url, true);
      const links = anchors.slice(0, 300).flatMap(({ href, text: label }) => {
        const target = URL.canParse(href, home.url) ? new URL(href, home.url) : null;
        return target && /^https?:$/.test(target.protocol)
          ? [{ url: target.href, text: label.slice(0, 200) }]
          : [];
      });
      const read = [{ url: home.url, text, links }];
      if (pages === 1) return read;
      for (const link of selectInternalLinks(home.url, anchors, pages - 1, {
        keywords: [...first, ...words],
        priority: first,
      }))
        try {
          const page = await fetchHtml(link);
          const { text } = parsePage(page.body.toString('utf8'), page.url, false);
          read.push({ url: page.url, text, links: [] });
        } catch {
          // Page secondaire illisible : les autres suffisent
        }
      return read;
    },
  }),
  defineMethod({
    name: 'ai.search',
    about:
      'Fait chercher l’IA sur le web, une à trois minutes : dans server.js, lancé par core.server.start. `urls` : les pages qu’elle a vraiment ouvertes ou vues, pour écarter une source inventée. Même budget que ai.write, et plus cher.',
    permission: 'ai',
    input: z.object({
      prompt: z.string().trim().min(1).max(20_000),
      system: z.string().max(10_000).optional(),
      business: z.boolean().default(false).describe('lui dire aussi ce que vend l’équipe'),
      schema: z
        .record(z.string(), z.unknown())
        .describe('{ type: "object", properties: { … }, required: [ … ] }'),
      searches: z.number().int().min(1).max(10).default(5),
    }),
    returns: '{ data: any /* conforme au schéma */; urls: string[] }',
    run: async ({ prompt, system, business, schema, searches }, { moduleId }) => {
      const shape = objectSchema(schema, 'ai.search');
      const { data, seenUrls } = await webAgentCall({
        ...modelFor('discoverySearch'),
        system: withBusiness(system ?? 'Cherche sur le web et réponds avec des faits.', business),
        user: `${prompt}\n\nQuand tu as fini, appelle submit une seule fois.`,
        effort: 'medium',
        webSearch: { maxUses: searches },
        webFetch: { maxUses: searches, maxContentTokens: 8_000 },
        submitTool: {
          name: 'submit',
          description: 'Rend la réponse.',
          inputSchema: { ...schema, type: 'object' },
        },
        parse: (input) => shape.parse(input),
        searchId: null,
        purpose: `module:${moduleId}`,
        beforeRequest: assertBudgetAvailable,
      });
      return { data, urls: seenUrls };
    },
  }),
  defineMethod({
    name: 'companies.find',
    about:
      'Cherche une entreprise au registre français, d’après son site et son nom. `company` : trouvée sans doute possible ; sinon `candidates`, à faire choisir.',
    permission: 'web',
    input: z.object({
      name: z.string().trim().min(1).max(200),
      website: Url.nullable().default(null),
    }),
    returns: `{ company: ${COMPANY} | null; candidates: { siren: string; name: string; city: string | null; createdOn: string | null; headcount: string | null; closed: boolean; onSite: boolean }[] }`,
    run: ({ name, website }) => {
      // Le nom du site compte aussi : l'entreprise de « Desk » peut s'appeler « Desk Community »
      const domain = hostOf(website)?.split('.').slice(0, -1).join('');
      return findCompany({ names: [name, ...(domain ? [domain] : [])], website });
    },
  }),
  defineMethod({
    name: 'companies.get',
    about: 'Une entreprise française d’après son SIRET ou son SIREN, avec ses comptes publiés.',
    permission: 'web',
    input: z.object({ number: z.string().max(40) }),
    returns: COMPANY,
    run: (input) => companyByNumber(input),
  }),
];

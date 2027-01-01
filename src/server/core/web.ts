/** The web, for a module: read public pages, have the AI search, find a company in the register */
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
    context.addIssue({ code: 'custom', message: 'this address isn’t valid' });
    return z.NEVER;
  });
const Words = z.array(z.string().max(40)).max(60).default([]);

const COMPANY =
  '{ siren: string; siret: string | null; name: string; legalForm: string | null; createdOn: string | null; closed: boolean; address: string | null; headcount: string | null; headcountYear: string | null; openSites: number | null; accounts: { closedOn: string; revenue: number | null; netIncome: number | null }[] /* in euros */; fetchedAt: string }';

export const web: CoreMethod[] = [
  defineMethod({
    name: 'web.read',
    about:
      'Read a public page, and those of the same site whose link contains one of your words. Text only, without running anything: a site rendered in JavaScript can be almost empty.',
    permission: 'web',
    input: z.object({
      url: Url,
      pages: z.number().int().min(1).max(8).default(1).describe('pages at most'),
      words: Words.describe('“pricing”, “contact”: the links to follow'),
      first: Words.describe('those to follow first'),
    }),
    returns:
      '{ url: string; text: string; links: { url: string; text: string }[] /* from the first page */ }[]',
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
          // Unreadable secondary page: the others are enough
        }
      return read;
    },
  }),
  defineMethod({
    name: 'ai.search',
    about:
      'Have AI search the web, for one to three minutes: in server.js, started with core.server.start. `urls`: the pages it really opened or saw, to rule out a made-up source. Same budget as ai.write, and more expensive.',
    permission: 'ai',
    input: z.object({
      prompt: z.string().trim().min(1).max(20_000),
      system: z.string().max(10_000).optional(),
      business: z.boolean().default(false).describe('also tell it what the team sells'),
      schema: z
        .record(z.string(), z.unknown())
        .describe('{ type: "object", properties: { … }, required: [ … ] }'),
      searches: z.number().int().min(1).max(10).default(5),
    }),
    returns: '{ data: any /* follows the schema */; urls: string[] }',
    run: async ({ prompt, system, business, schema, searches }, { moduleId }) => {
      const shape = objectSchema(schema, 'ai.search');
      const { data, seenUrls } = await webAgentCall({
        ...modelFor('discoverySearch'),
        system: withBusiness(system ?? 'Search the web and answer with facts.', business),
        user: `${prompt}\n\nWhen you are done, call submit exactly once.`,
        effort: 'medium',
        webSearch: { maxUses: searches },
        webFetch: { maxUses: searches, maxContentTokens: 8_000 },
        submitTool: {
          name: 'submit',
          description: 'Returns the answer.',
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
      'Look up a company in the French register, from its website and name. `company`: found beyond doubt; otherwise `candidates`, for the person to choose from.',
    permission: 'web',
    input: z.object({
      name: z.string().trim().min(1).max(200),
      website: Url.nullable().default(null),
    }),
    returns: `{ company: ${COMPANY} | null; candidates: { siren: string; name: string; city: string | null; createdOn: string | null; headcount: string | null; closed: boolean; onSite: boolean }[] }`,
    run: ({ name, website }) => {
      // The site name counts too: the company behind “Desk” may be called “Desk Community”
      const domain = hostOf(website)?.split('.').slice(0, -1).join('');
      return findCompany({ names: [name, ...(domain ? [domain] : [])], website });
    },
  }),
  defineMethod({
    name: 'companies.get',
    about: 'A French company from its SIRET or SIREN, with its published accounts.',
    permission: 'web',
    input: z.object({ number: z.string().max(40) }),
    returns: COMPANY,
    run: (input) => companyByNumber(input),
  }),
];

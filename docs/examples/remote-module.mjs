/**
 * A complete remote module, with no dependency: `MODULE_SECRET=… node remote-module.mjs`
 * Add http://127.0.0.1:4872 in Settings → Modules, copy the secret it shows, and start again with it.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const secret = process.env.MODULE_SECRET ?? '';
/** Notes by client id. Use a real database: this one is lost when the process stops. */
const visits = new Map();
/** People who asked for a visit on your website, for example: new clients for a search */
const requests = [
  { id: 'r-1', name: 'Garage Martin', city: 'Lyon', website: 'https://garage-martin.example' },
  { id: 'r-2', name: 'Boulangerie Petit', city: 'Nantes', website: null },
];

const manifest = {
  id: 'visits',
  name: 'Visites',
  description:
    'Compte les visites faites chez chaque client, et propose ceux qui en ont demandé une.',
  version: '1.0.0',
  permissions: ['lead:read', 'lead:blocks', 'events', 'leads:supply'],
};

/** The time, the path and the body are all signed: a copied request is useless elsewhere, and later */
function isFromDecroche(request, path, body) {
  const timestamp = String(request.headers['x-decroche-timestamp'] ?? '');
  if (!secret || !(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300)) return false;
  const digest = createHmac('sha256', secret).update(`${timestamp}.${path}.${body}`).digest('hex');
  const expected = Buffer.from(`sha256=${digest}`);
  const received = Buffer.from(String(request.headers['x-decroche-signature'] ?? ''));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

const routes = {
  '/lead/blocks': ({ leadId, lead }) => ({
    blocks: [
      {
        id: 'visits',
        title: 'Visites',
        items: [
          { type: 'field', label: 'Déjà faites', value: String(visits.get(leadId) ?? 0) },
          ...(lead?.city ? [{ type: 'badge', text: lead.city }] : []),
        ],
        actions: [{ id: 'add', label: 'Noter une visite' }],
      },
    ],
  }),
  '/lead/action': ({ leadId, action }) => {
    if (action === 'add') visits.set(leadId, (visits.get(leadId) ?? 0) + 1);
    return {};
  },
  '/events': ({ name, leadId }) => {
    if (name === 'lead.deleted') visits.delete(leadId);
    return {};
  },
  '/leads/search': ({ queries, city, limit }) => ({
    records: requests
      .filter((one) => one.city.toLowerCase() === city.toLowerCase())
      .filter((one) => queries.some((word) => one.name.toLowerCase().includes(word.toLowerCase())))
      .slice(0, limit)
      .map(({ id, name, city: town, website }) => ({ externalId: id, name, city: town, website })),
  }),
};

createServer(async (request, response) => {
  const answer = (status, content) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(content));
  };
  try {
    const path = request.url ?? '/';
    if (request.method === 'GET' && path === '/manifest') return answer(200, manifest);

    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');
    if (!isFromDecroche(request, path, body)) return answer(401, { error: 'Bad signature' });
    const route = Object.hasOwn(routes, path) ? routes[path] : null;
    return route ? answer(200, route(JSON.parse(body))) : answer(404, { error: 'Not found' });
  } catch (error) {
    console.error(error);
    return answer(500, { error: 'Failed' });
  }
}).listen(Number(process.env.PORT ?? 4872), '127.0.0.1');

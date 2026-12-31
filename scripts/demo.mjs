/* global fetch */
/**
 * Fills an empty instance with made-up clients, for screenshots or to look around:
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… node scripts/demo.mjs [http://localhost:4310] [--fr]
 * Goes through the API like the interface does, and refuses an instance that already has clients.
 */
const french = process.argv.includes('--fr');
const base = process.argv.slice(2).find((arg) => arg.startsWith('http')) ?? 'http://localhost:4310';
const say = (en, fr) => (french ? fr : en);

let cookie = '';
async function call(method, path, body) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-decroche': '1', origin: base, cookie },
    body: body && JSON.stringify(body),
  });
  const session = response.headers.getSetCookie()[0];
  if (session) cookie = session.split(';')[0];
  const answer = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${answer.message}`);
  return answer;
}

/** `days` from now, at `hour`, never on a weekend */
function at(days, hour) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  while ([0, 6].includes(date.getDay())) date.setDate(date.getDate() + (days < 0 ? -1 : 1));
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}
const day = (days) => at(days, 12).slice(0, 10);

// Numbers reserved for fiction by the French regulator, and .example addresses
const clients = [
  {
    name: 'Atelier Morel',
    city: 'Lyon',
    note: say('Wants online orders before the summer.', 'Veut vendre en ligne avant l’été.'),
    calls: ['interesse'],
    meeting: { days: 1, hour: 10 },
    sale: { label: say('Online shop', 'Boutique en ligne'), cents: 240000, monthly: 9000 },
  },
  {
    name: 'Boulangerie Lenoir',
    city: 'Nantes',
    note: say('Call back after the morning rush.', 'Rappeler après le coup de feu du matin.'),
    calls: ['pas_de_reponse', 'rappeler'],
  },
  {
    name: 'Cabinet Vasseur',
    city: 'Lille',
    note: say('Happy with the quote, signs on Friday.', 'Le devis lui va, il signe vendredi.'),
    calls: ['interesse'],
    sale: { label: say('Website', 'Site internet'), cents: 180000, monthly: 7500, status: 'sold' },
    paid: 90000,
  },
  {
    name: 'Fleurs du Canal',
    city: 'Strasbourg',
    note: say('Her site has not changed since 2017.', 'Son site n’a pas bougé depuis 2017.'),
    calls: ['interesse'],
    meeting: { days: 3, hour: 15 },
  },
  { name: 'Garage Delmas', city: 'Toulouse', calls: ['pas_de_reponse'] },
  {
    name: 'Librairie Ombrelle',
    city: 'Rennes',
    calls: ['interesse'],
    sale: { label: say('Redesign', 'Refonte'), cents: 320000, status: 'delivered' },
    paid: 320000,
  },
  { name: 'Menuiserie Aubry', city: 'Annecy', calls: ['rappeler'] },
  { name: 'Ostéo Belleville', city: 'Paris', calls: [] },
  { name: 'Pépinière du Lac', city: 'Aix-les-Bains', calls: [] },
  { name: 'Studio Pilates Nord', city: 'Lille', calls: ['pas_interesse'] },
  { name: 'Traiteur Marguerite', city: 'Bordeaux', calls: [] },
  { name: 'Vélos Garance', city: 'Grenoble', calls: ['rappeler'] },
];

const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '-');

await call('POST', '/auth/login', {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
});
const leads = async () => {
  const answer = await call('GET', '/leads');
  return Array.isArray(answer) ? answer : answer.leads;
};
if ((await leads()).length)
  throw new Error('This instance already has clients: nothing was added.');

await call('POST', '/import/rows', {
  autoCollect: false,
  rows: clients.map(({ name, city }, index) => ({
    name,
    city,
    website: `https://${slug(name)}.example`,
    email: `contact@${slug(name)}.example`,
    phone: `01 99 00 ${String(10 + index * 3)} ${String(24 + index * 5)}`,
  })),
});
const ids = new Map((await leads()).map(({ id, name }) => [name, id]));

for (const { name, note, calls, meeting, sale, paid } of clients) {
  const id = ids.get(name);
  for (const outcome of calls)
    await call('POST', `/leads/${id}/calls`, {
      outcome,
      callbackAt: outcome === 'rappeler' ? at(name.length % 2, 11) : null,
    });
  if (note) await call('POST', `/leads/${id}/notes`, { text: note });
  if (meeting)
    await call('POST', `/leads/${id}/meetings`, {
      at: at(meeting.days, meeting.hour),
      note: say('Show the first draft', 'Montrer la première version'),
    });
  if (!sale) continue;
  const line = (label, amountCents, billing) => ({
    productId: null,
    label,
    description: '',
    amountCents,
    billing,
  });
  const created = await call('POST', '/sales', {
    leadId: id,
    status: sale.status ?? 'proposed',
    soldOn: sale.status ? day(-6) : null,
    notes: '',
    depositPercent: 50,
    lines: [
      line(sale.label, sale.cents, 'once'),
      ...(sale.monthly ? [line(say('Maintenance', 'Maintenance'), sale.monthly, 'monthly')] : []),
    ],
  });
  if (paid)
    await call('POST', `/sales/${created.id}/payments`, {
      amountCents: paid,
      recurring: false,
      paidOn: day(-2),
      note: '',
    });
}
console.log(`${clients.length} clients added to ${base}`);

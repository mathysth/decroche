/**
 * Sous /api/modules/inbox. Chaque route passe par `ownMailboxes`, `inOwnMailbox` ou `sendOwnReply` : une boîte qui n'est pas
 * à la personne connectée répond « introuvable », même à un administrateur.
 */
import {
  createRouter,
  formatter,
  languageOf,
  ownMailboxes,
  parseBody,
  parseId,
  sendOwnReply,
  STATS_TIME_ZONE,
  z,
} from '../../../sdk/server.js';
import type { Person } from '../shared/inbox.js';
import { setShowsImages } from './images.js';
import {
  conversationOf,
  listMail,
  mailFile,
  mailLines,
  markMail,
  openMail,
  originOf,
} from './mail.js';

export const routes = createRouter();
routes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

routes.get('/mailboxes', (_req, res) => {
  res.json(ownMailboxes());
});

/** Montrer ou non les images du web de cette personne, sur tous ses messages */
routes.put('/images', (req, res) => {
  const { address, shown } = parseBody(
    z.object({ address: z.string().trim().toLowerCase().min(1).max(320), shown: z.boolean() }),
    req.body,
  );
  setShowsImages(address, shown);
  res.json({ ok: true });
});

const Folder = z.object({ folder: z.enum(['inbox', 'sent']).default('inbox') });
const Query = Folder.extend({
  search: z.string().trim().max(200).default(''),
  unread: z.literal('1').optional(),
  opened: z.enum(['yes', 'no']).optional(),
  before: z.coerce.number().int().positive().optional(),
});
routes.get('/:box/messages', async (req, res) => {
  const { folder, search, unread, opened, before } = parseBody(Query, req.query);
  res.json(
    await listMail(parseId(req.params.box), {
      folder,
      search,
      unread: !!unread,
      opened: opened ?? null,
      before: before ?? null,
    }),
  );
});

/** Ceux auxquels on a commencé à répondre : /1/lines?uids=12,48 */
routes.get('/:box/lines', async (req, res) => {
  const { uids } = parseBody(
    z.object({
      uids: z
        .string()
        .transform((text) => text.split(',').map(Number))
        .pipe(z.array(z.number().int().positive()).min(1).max(100)),
    }),
    req.query,
  );
  res.json(await mailLines(parseId(req.params.box), uids));
});

routes.get('/:box/messages/:uid', async (req, res) => {
  const { folder } = parseBody(Folder, req.query);
  res.json(await openMail(parseId(req.params.box), folder, parseId(req.params.uid)));
});

routes.get('/:box/messages/:uid/conversation', async (req, res) => {
  const { folder } = parseBody(Folder, req.query);
  res.json(await conversationOf(parseId(req.params.box), folder, parseId(req.params.uid)));
});

/** Toujours enregistré, jamais ouvert dans la page : une pièce jointe peut contenir n'importe quoi */
routes.get('/:box/messages/:uid/files/:index', async (req, res) => {
  const { index } = parseBody(z.object({ index: z.coerce.number().int().min(0) }), req.params);
  const { folder } = parseBody(Folder, req.query);
  const { name, content } = await mailFile(
    parseId(req.params.box),
    folder,
    parseId(req.params.uid),
    index,
  );
  res.attachment(name).type('application/octet-stream').send(content);
});

routes.patch('/:box/messages/:uid', async (req, res) => {
  const marks = parseBody(
    z.object({ seen: z.boolean().optional(), answered: z.literal(true).optional() }),
    req.body,
  );
  await markMail(parseId(req.params.box), parseId(req.params.uid), marks);
  res.json({ ok: true });
});

/** « Le 30 décembre 2026 à 14:05, Léa Martin <lea@…> a écrit : », dans la langue de la réponse */
function introOf(at: string, { name, address }: Person, english: boolean): string {
  const when = formatter(english ? 'en' : 'fr').date(at, {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: STATS_TIME_ZONE,
  });
  const who = name ? `${name} <${address}>` : address;
  return english ? `On ${when}, ${who} wrote:` : `Le ${when}, ${who} a écrit :`;
}

const QUOTE_MAX = 20_000;
/** Répond à quelqu'un qui n'est pas un client. À un client, l'écran passe par sa conversation. */
routes.post('/:box/messages/:uid/reply', async (req, res) => {
  const box = parseId(req.params.box);
  const uid = parseId(req.params.uid);
  const { from, subject, body, track } = parseBody(
    z.object({
      from: z.number().int().positive(),
      subject: z.string().trim().max(300),
      body: z.string().trim().min(1).max(20_000),
      track: z.boolean().default(true),
    }),
    req.body,
  );
  const origin = await originOf(box, uid);
  await sendOwnReply({
    from,
    to: origin.replyTo,
    subject,
    body,
    inReplyTo: origin.inReplyTo,
    references: origin.references,
    track,
    quote: origin.text
      ? {
          intro: introOf(origin.at, origin.from, languageOf(body) === 'en'),
          text: origin.text.slice(0, QUOTE_MAX),
        }
      : null,
  });
  // Parti : ne pas savoir le marquer ne doit pas faire croire à un échec
  await markMail(box, uid, { answered: true }).catch(() => undefined);
  res.json({ ok: true });
});

/**
 * Why a found place or an imported line isn't up for sorting: already a client, already rejected, not to be contacted.
 * The server writes it with a number; we restate it in plain speech, and the number is used to link to it. Pure, tested
 * in known.spec.ts.
 */
import { blockedBy, quoted, tr, trServer } from '../../../../sdk/ui';
import type { DiscoveryItem } from '../../shared/types';

export interface Known {
  /** Without a final period */
  text: string;
  /** The client we already have, if it is one of yours */
  clientId: number | null;
}

/** How the server recognised it: “same website (alma.fr)” */
const SAME: Record<string, string> = {
  website: tr('Already one of our clients, with the same website'),
  email: tr('Already one of our clients, with the same email'),
  'phone number': tr('Already one of our clients, with the same number'),
};

/** `clients`: yours. The server also gives the number of a client followed by someone else, which doesn't open. */
export function knownAs(
  { status, statusReason }: Pick<DiscoveryItem, 'status' | 'statusReason'>,
  clients: readonly { id: number }[] = [],
): Known | null {
  const reason = statusReason ?? '';
  if (status === 'blocked') {
    const why = blockedBy(reason.replace(/^Do not contact: /, ''));
    return {
      text: why ? tr('We no longer contact them: {why}', { why }) : tr('We no longer contact them'),
      clientId: null,
    };
  }
  if (status !== 'duplicate') return null;

  const twin = /^Same business as “(.*)” in this search$/.exec(reason)?.[1];
  if (twin) return { text: tr('Same place as {name}', { name: quoted(twin) }), clientId: null };
  if (reason.startsWith('Already rejected'))
    return { text: tr('Already rejected in another search'), clientId: null };

  const id = /^Already in [^(]*\(no\. (\d+)|, client no\. (\d+)$/.exec(reason);
  const way = /(?:^|, )same (website|email|phone number) \(/.exec(reason)?.[1];
  if (!id && !way) return { text: trServer(reason) || tr('We already know them'), clientId: null };
  const number = Number(id?.[1] ?? id?.[2]);
  return {
    text: (way && SAME[way]) || tr('Already one of our clients'),
    clientId: clients.some((client) => client.id === number) ? number : null,
  };
}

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

/** How the server recognised it: “same site (alma.fr)” */
const SAME: Record<string, string> = {
  site: tr('On l’a déjà parmi nos clients, avec le même site'),
  'e-mail': tr('On l’a déjà parmi nos clients, avec le même e-mail'),
  téléphone: tr('On l’a déjà parmi nos clients, avec le même numéro'),
};

/** `clients`: yours. The server also gives the number of a client followed by someone else, which doesn't open. */
export function knownAs(
  { status, statusReason }: Pick<DiscoveryItem, 'status' | 'statusReason'>,
  clients: readonly { id: number }[] = [],
): Known | null {
  const reason = statusReason ?? '';
  if (status === 'blocked') {
    const why = blockedBy(reason.replace(/^Ne plus contacter : /, ''));
    return {
      text: why ? tr('On ne le contacte plus : {why}', { why }) : tr('On ne le contacte plus'),
      clientId: null,
    };
  }
  if (status !== 'duplicate') return null;

  const twin = /^Même établissement que « (.*) » dans cette recherche$/.exec(reason)?.[1];
  if (twin)
    return { text: tr('C’est le même lieu que {name}', { name: quoted(twin) }), clientId: null };
  if (reason.startsWith('Déjà écarté'))
    return { text: tr('On l’a déjà écarté dans une autre recherche'), clientId: null };

  const id = /^Déjà dans [^(]*\(n° (\d+)|, prospect n° (\d+)$/.exec(reason);
  const way = /(?:^|, )même (site|e-mail|téléphone) \(/.exec(reason)?.[1];
  if (!id && !way) return { text: trServer(reason) || tr('On le connaît déjà'), clientId: null };
  const number = Number(id?.[1] ?? id?.[2]);
  return {
    text: (way && SAME[way]) || tr('On l’a déjà parmi nos clients'),
    clientId: clients.some((client) => client.id === number) ? number : null,
  };
}

/**
 * Pourquoi un lieu trouvé ou une ligne importée n'est pas à trier : déjà client, déjà écarté, à ne plus
 * contacter. Le serveur l'écrit avec un numéro ; on le redit comme on parle, et le numéro sert à y mener. Pur, testé dans
 * known.spec.ts.
 */
import { blockedBy, quoted, tr, trServer } from '../../../../sdk/ui';
import type { DiscoveryItem } from '../../shared/types';

export interface Known {
  /** Sans point final */
  text: string;
  /** Le client qu'on a déjà, s'il fait partie des tiens */
  clientId: number | null;
}

/** À quoi le serveur l'a reconnu : « même site (alma.fr) » */
const SAME: Record<string, string> = {
  site: tr('On l’a déjà parmi nos clients, avec le même site'),
  'e-mail': tr('On l’a déjà parmi nos clients, avec le même e-mail'),
  téléphone: tr('On l’a déjà parmi nos clients, avec le même numéro'),
};

/** `clients` : les tiens. Le serveur donne aussi le numéro d'un client suivi par quelqu'un d'autre, qui ne s'ouvre pas. */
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

/**
 * Garde-fous des requêtes sortantes : http(s) seulement, ports web, jamais d'adresse privée, locale ou réservée (pas de
 * SSRF vers le réseau local ou le VPS). Les fonctions pures sont testées dans url-safety.spec.ts.
 */
import { lookup } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

const IPV4_BLOCKED: readonly [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

function isBlockedIpv4(ip: string): boolean {
  const value = ipv4ToInt(ip);
  return IPV4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
}

/** Développe une IPv6 en 8 groupes de 16 bits */
function expandIpv6(ip: string): number[] | null {
  let address = ip.toLowerCase().split('%')[0]!;
  // Fin en notation IPv4 (::ffff:192.168.0.1)
  const v4 = address.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]!);
    address = address.replace(v4[1]!, `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`);
  }
  const [head, tail] = address.split('::') as [string, string | undefined];
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = 8 - headParts.length - tailParts.length;
  if (address.includes('::') ? missing < 0 : missing !== 0) return null;
  const parts = [
    ...headParts,
    ...Array<string>(address.includes('::') ? missing : 0).fill('0'),
    ...tailParts,
  ];
  return parts.map((part) => parseInt(part || '0', 16));
}

/** Adresse IP privée, locale, de lien local, multicast ou réservée */
export function isPrivateIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version !== 6) return true;
  const groups = expandIpv6(ip);
  if (!groups) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  // :: et ::1
  if (groups.slice(0, 7).every((g) => g === 0) && (g7 === 0 || g7 === 1)) return true;
  // IPv4 mappée (::ffff:a.b.c.d) ou compatible (::a.b.c.d)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) {
    return isBlockedIpv4(`${g6 >> 8}.${g6 & 0xff}.${g7 >> 8}.${g7 & 0xff}`);
  }
  // NAT64 (64:ff9b::/96) : l'IPv4 embarquée décide ; le reste du préfixe est pour un réseau local
  if (g0 === 0x64 && g1 === 0xff9b)
    return (
      groups.slice(2, 6).some((g) => g !== 0) ||
      isBlockedIpv4(`${g6 >> 8}.${g6 & 0xff}.${g7 >> 8}.${g7 & 0xff}`)
    );
  if (g0 === 0x2002) return true; // 6to4 : une IPv4 cachée dedans, privée ou non
  if (g0 === 0x2001 && g1 === 0) return true; // Teredo, pareil
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 adresses locales uniques
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 lien local
  if ((g0 & 0xffc0) === 0xfec0) return true; // fec0::/10 anciennes adresses de site
  if ((g0 & 0xff00) === 0xff00) return true; // multicast
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // documentation
  return false;
}

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

/** Vérifie la forme de l'URL (schéma, port, hôte) sans résolution DNS ; renvoie l'URL analysée */
export function checkUrlShape(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError(`Adresse invalide : ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new UnsafeUrlError(`Schéma refusé : ${url.protocol}`);
  if (url.username || url.password) throw new UnsafeUrlError('Identifiants dans l’URL refusés');
  if (!ALLOWED_PORTS.has(url.port)) throw new UnsafeUrlError(`Port refusé : ${url.port}`);
  // « localhost. » désigne la même machine que « localhost »
  const host = url.hostname
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '')
    .toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new UnsafeUrlError(`Hôte refusé : ${host}`);
  }
  if (isIP(host) && isPrivateIp(host)) throw new UnsafeUrlError(`Adresse privée refusée : ${host}`);
  if (!isIP(host) && !host.includes('.')) throw new UnsafeUrlError(`Hôte refusé : ${host}`);
  return url;
}

/**
 * Vérifie l'URL puis résout son hôte : refuse si l'une des adresses est privée. La connexion elle-même
 * repasse par `publicLookup`, pour un DNS qui changerait de réponse entre-temps.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const url = checkUrlShape(raw);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return url;
  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError(`Domaine introuvable : ${host}`);
  }
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateIp(address))) {
    throw new UnsafeUrlError(`Le domaine ${host} pointe vers une adresse privée`);
  }
  return url;
}

/**
 * Résolution DNS des connexions sortantes : l'adresse vérifiée est celle à laquelle on se connecte, un domaine
 * qui répond d'abord une adresse publique puis une privée est refusé.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true, verbatim: true }).then(
    (addresses) => {
      const first = addresses[0];
      if (!first || addresses.some(({ address }) => isPrivateIp(address)))
        callback(new UnsafeUrlError(`Le domaine ${hostname} pointe vers une adresse privée`), '');
      else if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    },
    (error: NodeJS.ErrnoException) => callback(error, ''),
  );
};

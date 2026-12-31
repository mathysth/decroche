/** Les contrôles automatiques d'un candidat (site, registre, téléphone, e-mail), dits en une phrase */
import type { IconName } from '../../../../sdk/components';
import { tr, trServer, withColon } from '../../../../sdk/ui';
import type {
  CompanyCheck,
  DiscoveryVerdict,
  EmailCheck,
  PhoneCheck,
  WebsiteCheck,
} from '../../shared/types';

export type Tone = 'ok' | 'warn' | 'danger' | 'none';

/** Un petit repère par ton : jamais la couleur seule */
export const TONE_ICONS: Record<Tone, IconName> = {
  ok: 'check',
  warn: 'help',
  danger: 'x',
  none: 'info',
};

export const VERDICTS: Record<DiscoveryVerdict, { tone: Tone; label: string }> = {
  yes: { tone: 'ok', label: tr('Oui') },
  no: { tone: 'danger', label: tr('Non') },
  unclear: { tone: 'warn', label: tr('Pas sûr') },
};

export interface CheckLine {
  tone: Tone;
  text: string;
}
const NOT_YET: CheckLine = { tone: 'none', text: tr('Pas encore contrôlé') };

/** « Numéro invalide : trop court », sans les deux points quand le serveur ne dit pas pourquoi */
const because = (text: string, detail: string | null) => {
  const why = trServer(detail);
  return why ? `${withColon(text)} ${why}` : text;
};

export function websiteLine(check: WebsiteCheck | undefined): CheckLine {
  switch (check?.status) {
    case 'ok':
      return { tone: 'ok', text: trServer(check.detail) ?? tr('Son site répond') };
    case 'unreachable':
      return { tone: 'danger', text: because(tr('Son site ne répond pas'), check.detail) };
    case 'skipped':
      return { tone: 'none', text: tr('Page de réseau social, je ne la teste pas') };
    case 'none':
      return { tone: 'none', text: tr('Pas de site') };
    default:
      return NOT_YET;
  }
}

export function phoneLine(check: PhoneCheck | undefined): CheckLine {
  switch (check?.status) {
    case 'valid':
      return {
        tone: check.detail ? 'warn' : 'ok',
        text: trServer(check.detail) ?? tr('Numéro valide'),
      };
    case 'invalid':
      return { tone: 'danger', text: because(tr('Numéro invalide'), check.detail) };
    default:
      return check ? { tone: 'none', text: tr('Pas de numéro') } : NOT_YET;
  }
}

export function emailLine(check: EmailCheck | undefined): CheckLine {
  switch (check?.status) {
    case 'valid':
      return { tone: 'ok', text: tr('Son domaine reçoit bien des e-mails') };
    case 'no_mx':
    case 'invalid':
      return { tone: 'danger', text: because(tr('Adresse invalide'), check.detail) };
    case 'unknown':
      return { tone: 'warn', text: tr('Adresse pas confirmée, son serveur n’a pas répondu') };
    default:
      return check ? { tone: 'none', text: tr('Pas d’e-mail') } : NOT_YET;
  }
}

export function companyLine(check: CompanyCheck | undefined): CheckLine {
  const byName = check?.method === 'name_city';
  switch (check?.status) {
    case 'active':
      return byName
        ? {
            tone: 'warn',
            text: tr('Entreprise ouverte au registre, trouvée par son nom et sa ville'),
          }
        : { tone: 'ok', text: tr('Entreprise ouverte au registre') };
    case 'closed':
      return byName
        ? { tone: 'warn', text: tr('Une entreprise du même nom est fermée au registre') }
        : { tone: 'danger', text: tr('Entreprise fermée au registre') };
    case 'unknown':
      return { tone: 'warn', text: tr('Au registre, sans savoir si elle est ouverte') };
    case 'not_found':
      return { tone: 'none', text: trServer(check.detail) ?? tr('Pas trouvée au registre') };
    case 'skipped':
      return { tone: 'none', text: tr('Hors de France, pas de registre à consulter') };
    case 'error':
      return { tone: 'warn', text: trServer(check.detail) ?? tr('Le registre ne répond pas') };
    default:
      return NOT_YET;
  }
}

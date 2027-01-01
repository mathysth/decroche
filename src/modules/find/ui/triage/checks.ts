/** A candidate's automatic checks (site, register, phone, email), said in one sentence */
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

/** A small mark for each tone: never color alone */
export const TONE_ICONS: Record<Tone, IconName> = {
  ok: 'check',
  warn: 'help',
  danger: 'x',
  none: 'info',
};

export const VERDICTS: Record<DiscoveryVerdict, { tone: Tone; label: string }> = {
  yes: { tone: 'ok', label: tr('Yes') },
  no: { tone: 'danger', label: tr('No') },
  unclear: { tone: 'warn', label: tr('Not sure') },
};

export interface CheckLine {
  tone: Tone;
  text: string;
}
const NOT_YET: CheckLine = { tone: 'none', text: tr('Not checked yet') };

/** “Invalid number: too short”, without the colon when the server doesn't say why */
const because = (text: string, detail: string | null) => {
  const why = trServer(detail);
  return why ? `${withColon(text)} ${why}` : text;
};

export function websiteLine(check: WebsiteCheck | undefined): CheckLine {
  switch (check?.status) {
    case 'ok':
      return { tone: 'ok', text: trServer(check.detail) ?? tr('Their website works') };
    case 'unreachable':
      return { tone: 'danger', text: because(tr('Their website doesn’t respond'), check.detail) };
    case 'skipped':
      return { tone: 'none', text: tr('Social media page, I don’t test those') };
    case 'none':
      return { tone: 'none', text: tr('No website') };
    default:
      return NOT_YET;
  }
}

export function phoneLine(check: PhoneCheck | undefined): CheckLine {
  switch (check?.status) {
    case 'valid':
      return {
        tone: check.detail ? 'warn' : 'ok',
        text: trServer(check.detail) ?? tr('Valid number'),
      };
    case 'invalid':
      return { tone: 'danger', text: because(tr('Invalid phone number'), check.detail) };
    default:
      return check ? { tone: 'none', text: tr('No number') } : NOT_YET;
  }
}

export function emailLine(check: EmailCheck | undefined): CheckLine {
  switch (check?.status) {
    case 'valid':
      return { tone: 'ok', text: tr('Their domain can receive email') };
    case 'no_mx':
    case 'invalid':
      return { tone: 'danger', text: because(tr('Invalid address'), check.detail) };
    case 'unknown':
      return { tone: 'warn', text: tr('Address not confirmed, their server didn’t answer') };
    default:
      return check ? { tone: 'none', text: tr('No email') } : NOT_YET;
  }
}

export function companyLine(check: CompanyCheck | undefined): CheckLine {
  const byName = check?.method === 'name_city';
  switch (check?.status) {
    case 'active':
      return byName
        ? {
            tone: 'warn',
            text: tr('Company active in the register, found by its name and city'),
          }
        : { tone: 'ok', text: tr('Company active in the register') };
    case 'closed':
      return byName
        ? { tone: 'warn', text: tr('A company with the same name is closed in the register') }
        : { tone: 'danger', text: tr('Company closed in the register') };
    case 'unknown':
      return {
        tone: 'warn',
        text: tr('In the register, but it doesn’t say whether it’s still active'),
      };
    case 'not_found':
      return { tone: 'none', text: trServer(check.detail) ?? tr('Not found in the register') };
    case 'skipped':
      return { tone: 'none', text: tr('Outside France, no register to check') };
    case 'error':
      return { tone: 'warn', text: trServer(check.detail) ?? tr('The register isn’t answering') };
    default:
      return NOT_YET;
  }
}

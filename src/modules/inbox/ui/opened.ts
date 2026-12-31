/** Où en est un e-mail envoyé, dit de la même façon dans la liste, le fil et le message ouvert */
import type { IconName } from '../../../sdk/components';
import { aboutOpens, opensText, tr, type EmailOpens } from '../../../sdk/ui';

export interface Opened {
  icon: IconName;
  text: string;
  about: string;
  /** Ouvert, c'est sûr */
  sure: boolean;
}

export function openedOf(opens: EmailOpens | null): Opened {
  if (!opens)
    return {
      icon: 'eyeOff',
      text: tr('Sans pixel'),
      about: tr('Il est parti sans pixel : on ne peut pas savoir s’il a été ouvert.'),
      sure: false,
    };
  return {
    icon: opens.openedAt ? 'eye' : 'clock',
    text: opensText(opens),
    about: aboutOpens(opens),
    sure: !!opens.openedAt,
  };
}

/** Pour une ligne de la liste */
export function openedNote({ opens }: { opens: EmailOpens | null }) {
  const { icon, text, sure } = openedOf(opens);
  return { note: text, noteIcon: icon, tone: sure ? ('seen' as const) : null };
}

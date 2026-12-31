/** Les modules faits dans l'interface, tels que le serveur les donne au démarrage et après chaque changement */
import { computed } from 'vue';

import { isIcon, type IconName } from '../../../sdk/components';
import {
  currentLocale,
  dotOf,
  formatter,
  isSingular,
  moduleStatus,
  STATUS_PALETTE,
  tr,
  type SpaceCategory,
} from '../../../sdk/ui';

import type {
  Choice,
  CustomModule,
  CustomStatus,
  Definition,
  FieldType,
} from '../shared/definition';

export const API = '/modules/custom';
/** Oui, non et la virgule d'un export suivent la langue de l'interface */
export const LANG = `lang=${currentLocale()}`;
export const NEW_PAGE = '/custom/new';
export const pageOf = (id: string): string => `/custom/${id}`;
export const editPageOf = (id: string): string => `/custom/${id}/edit`;

const status = computed(() => moduleStatus<CustomStatus>('custom'));
export const customModules = computed<CustomModule[]>(() => status.value?.modules ?? []);
export const customModule = (id: string): CustomModule | undefined =>
  customModules.value.find((module) => module.id === id);
export const aiReady = computed(() => status.value?.ai ?? false);

/** Un modèle reçu peut nommer une icône que cette version n'a pas */
export const iconOf = (name: string): IconName => (isIcon(name) ? name : 'folder');
export const colorOf = (choice: Pick<Choice, 'color'>): string =>
  dotOf(STATUS_PALETTE[choice.color] ?? STATUS_PALETTE[0]!);

const fmt = formatter(currentLocale());
export const dayText = (day: string): string =>
  fmt.date(`${day}T12:00:00Z`, 'short', { timeZone: 'UTC' });
export const numberText = (value: number): string =>
  fmt.number(value, { maximumFractionDigits: 6 });
/** « 12 chantiers », avec les mots du module */
export const countText = (
  { singular, plural }: Pick<Definition, 'singular' | 'plural'>,
  count: number,
): string => `${numberText(count)} ${isSingular(count) ? singular : plural}`;

export const TYPES: Record<FieldType, { label: string; icon: IconName }> = {
  text: { label: tr('Texte court'), icon: 'edit' },
  long_text: { label: tr('Texte long'), icon: 'note' },
  number: { label: tr('Nombre'), icon: 'listOrdered' },
  amount: { label: tr('Montant'), icon: 'euro' },
  date: { label: tr('Date'), icon: 'calendar' },
  boolean: { label: tr('Oui ou non'), icon: 'check' },
  choice: { label: tr('Choix dans une liste'), icon: 'list' },
  link: { label: tr('Lien'), icon: 'link' },
  email: { label: tr('Adresse e-mail'), icon: 'mail' },
  phone: { label: tr('Numéro de téléphone'), icon: 'phone' },
  client: { label: tr('Un de tes clients'), icon: 'briefcase' },
  person: { label: tr('Quelqu’un de l’équipe'), icon: 'user' },
};

export const CATEGORY_NAMES: Record<SpaceCategory, string> = {
  prospect: tr('Prospection'),
  follow: tr('Suivi'),
  sell: tr('Ventes'),
  manage: tr('Pilotage'),
};

export function download(path: string): void {
  Object.assign(document.createElement('a'), { href: `/api${path}`, download: '' }).click();
}
